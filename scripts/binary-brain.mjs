import * as THREE from "three";

const dataURL = new URL("../assets/models/brain-digits.bin", import.meta.url);
const inks = ["#853e9e", "#2053ae", "#00847d"];
let sample;
const stride = 7; // xyz, curvature and exposed sides, from sample-brain.mjs

// Points follow the anatomy, but their glyphs stay upright in screen space.
const vertexShader = `
  uniform float size;
  uniform float time;
  uniform vec3 ink[3];
  attribute float fold;
  attribute vec3 sides;
  varying vec4 tint;
  varying float bit;
  varying float pixel;

  void main() {
    vec3 view = normalize(vec3(modelViewMatrix[0].z, modelViewMatrix[1].z, modelViewMatrix[2].z));
    vec3 exposed = max(sides * view, 0.);
    float facing = length(exposed);
    vec3 seed = fract(sin(vec3(31.1, 17.3, 43.7) * dot(position, vec3(7.9, 53.7, 29.1))) * 913.13);
    float wave = sin(dot(position, vec3(3., 4., -5.)) + time * 1.6);
    float nearSide = smoothstep(-0.04, 0.64, dot(view, position));
    float relief = smoothstep(-1., -0.1, fold);
    float alpha = (0.04 + 0.96 * pow(facing, 1.45)) * (0.48 + 0.52 * nearSide);
    alpha *= (0.78 + 0.22 * relief) * (0.95 + 0.17 * wave + 0.16 * seed.y);
    // Anchor the gradient to the anatomy, with small variations between digits.
    float tone = dot(position, vec3(0.16, 0.72, 0.82)) + (seed.x - 0.5) * 0.32;
    vec3 color = mix(ink[0], ink[1], smoothstep(-0.7, 0., tone));
    color = mix(color, ink[2], smoothstep(0., 0.7, tone));
    tint = vec4(color, min(alpha, 1.));
    bit = mod(floor(seed.z * 12. + time * (0.29 + 0.34 * seed.y)), 2.);
    gl_PointSize = size * (0.73 + 0.27 * nearSide);
    pixel = 1. / gl_PointSize;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }
`;

// Signed distances to the digit strokes keep the small type crisp at any DPR.
export const digitGLSL = `
  float segment(vec2 p, vec2 a, vec2 b) {
    vec2 line = b - a;
    return length(p - a - line * clamp(dot(p - a, line) / dot(line, line), 0., 1.));
  }

  float digitCoverage(float bit, float pixel) {
    vec2 p = gl_PointCoord - 0.5;
    float d;
    if (bit < 0.5) {
      vec2 q = abs(p) - vec2(0.045, 0.15);
      d = abs(length(max(q, 0.)) + min(max(q.x, q.y), 0.) - 0.145);
    } else {
      d = segment(p, vec2(0.015, -0.295), vec2(0.015, 0.295));
      d = min(d, segment(p, vec2(-0.15, -0.17), vec2(0.015, -0.295)));
      d = min(d, segment(p, vec2(-0.16, 0.295), vec2(0.18, 0.295)));
    }
    return 1. - smoothstep(0.077 - pixel * 0.52, 0.077 + pixel * 0.52, d);
  }
`;

const fragmentShader = `
  varying vec4 tint;
  varying float bit;
  varying float pixel;
  ${digitGLSL}
  void main() {
    gl_FragColor = vec4(tint.rgb, digitCoverage(bit, pixel) * tint.a);
  }
`;

async function loadSample() {
  const response = await fetch(dataURL);
  if (!response.ok) throw new Error("Brain sample unavailable: " + response.status);
  const data = new Int8Array(await response.arrayBuffer());
  if (!data.length || data.length % stride) throw new Error("Invalid brain sample");
  return data;
}

// Both renderers share the download but own their GPU resources independently.
export async function createBrainGeometry() {
  const data = await (sample ??= loadSample());
  const points = new THREE.InterleavedBuffer(data, stride);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.InterleavedBufferAttribute(points, 3, 0, true));
  geometry.setAttribute("fold", new THREE.InterleavedBufferAttribute(points, 1, 3, true));
  geometry.setAttribute("sides", new THREE.InterleavedBufferAttribute(points, 3, 4, true));
  return geometry;
}

function createBinaryBrain(geometry, colors) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      size: { value: 1 },
      ink: { value: colors.map(hex => new THREE.Color(hex).convertLinearToSRGB()) }
    },
    vertexShader, fragmentShader, transparent: true, depthWrite: false
  });
  return new THREE.Points(geometry, material);
}

export async function mountBrain(canvas) {
  const geometry = await createBrainGeometry();
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, powerPreference: "low-power" });
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 8);
  camera.position.z = 3;
  const mono = new URLSearchParams(location.search).get("brain") === "mono";
  const brain = createBinaryBrain(geometry, mono ? ["#191919", "#0b0b0b", "#191919"] : inks);
  const { material } = brain;
  scene.add(brain);

  let yaw = -1.77, pitch = 0.18, drag, visible = false;
  let swayX = 0, swayY = 0;
  function orient() {
    brain.rotation.set(pitch + swayX, yaw + swayY, 0.10);
    // Tilting the long axis upright needs a little more vertical room.
    camera.zoom = 1 - 0.14 * THREE.MathUtils.smoothstep(Math.abs(brain.rotation.x), 0.15, 0.58);
    camera.updateProjectionMatrix();
  }

  function draw() {
    if (visible) renderer.render(scene, camera);
  }

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    const density = Math.min(window.devicePixelRatio || 1, 3);
    const unit = Math.min(w / 2.15, h / 1.86);
    renderer.setSize(Math.round(w * density), Math.round(h * density), false);
    camera.right = w / (2 * unit);
    camera.left = -camera.right;
    camera.top = h / (2 * unit);
    camera.bottom = -camera.top;
    material.uniforms.size.value = density * Math.max(4.8, unit * 0.074);
    orient();
    draw();
  }

  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    draw();
  });
  observer.observe(canvas);
  const sizing = new ResizeObserver(resize);
  sizing.observe(canvas);

  function start(event) {
    if (!event.isPrimary || event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    yaw = brain.rotation.y;
    pitch = brain.rotation.x;
    swayX = swayY = 0;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, yaw, pitch };
  }
  function move(event) {
    if (event.pointerId !== drag?.id) return;
    yaw = drag.yaw + (event.clientX - drag.x) * 4 / canvas.clientWidth;
    pitch = THREE.MathUtils.clamp(drag.pitch + (event.clientY - drag.y) * 2 / canvas.clientHeight, -0.65, 0.65);
    orient();
    draw();
  }
  function release() { drag = null; }
  canvas.addEventListener("pointerdown", start);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("lostpointercapture", release);
  canvas.addEventListener("webglcontextrestored", resize);
  resize();
  canvas.classList.remove("brain-model-hidden");

  return {
    advance(delta, pointer) {
      if (!visible || drag) return;
      material.uniforms.time.value += delta;
      const time = material.uniforms.time.value;
      yaw += delta * 0.22;
      swayX = THREE.MathUtils.damp(swayX, 0.045 * pointer.y + 0.06 * Math.sin(time * 0.4), 5, delta);
      swayY = THREE.MathUtils.damp(swayY, pointer.x * 0.08, 5, delta);
      orient();
      draw();
    },
    dispose() {
      observer.disconnect();
      sizing.disconnect();
      canvas.removeEventListener("pointerdown", start);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("lostpointercapture", release);
      canvas.removeEventListener("webglcontextrestored", resize);
      geometry.dispose();
      material.dispose();
      renderer.dispose();
    }
  };
}
