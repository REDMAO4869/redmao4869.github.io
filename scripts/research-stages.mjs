import * as THREE from "three";

const palette = ["#4582ce", "#ec8276", "#27b7ae", "#e6af42", "#9e77c9", "#6abc78"];

// Bend each illustrated tile into a shallow relief. Small turns keep the
// lateral anatomy visible and move the cortical highlights with the surface.
const vertexShader = `
  varying vec2 point;
  void main() {
    point = vec2(uv.x, 1. - uv.y);
    vec2 offset = (point - vec2(.50, .43)) * vec2(2., 2.45);
    float dome = max(0., 1. - dot(offset, offset));
    vec3 surface = vec3(position.xy, .32 * dome * dome - .1);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(surface, 1.);
  }
`;

const fragmentShader = `
  uniform sampler2D artwork;
  uniform float time;
  varying vec2 point;

  float ring(float radius, float wave) {
    return 1. - smoothstep(.003, .014, abs(radius - wave));
  }

  void main() {
    // The source is a horizontal strip of three square, white-backed tiles.
    vec2 uv = vec2((float(STAGE) + clamp(point.x, .005, .995)) / 3., 1. - point.y);
    vec3 color = texture2D(artwork, uv, -.45).rgb;
    float alpha = 1. - smoothstep(.97, 1., min(color.r, min(color.g, color.b)));
    #if STAGE == 0
      color.g += (color.b - color.g) * .25;
      color *= 1. - .22 * smoothstep(.33, .7, color.b - color.r);
      vec2 a = vec2(.182, .472), b = vec2(.359, .402), c = vec2(.530, .32);
      vec2 d = vec2(.689, .394), e = vec2(.817, .501);
      float phase = mod(time * 1.55, 4.);
      vec2 start = phase < 1. ? a : phase < 2. ? b : phase < 3. ? c : d;
      vec2 end = phase < 1. ? b : phase < 2. ? c : phase < 3. ? d : e;
      float light = distance(point, mix(start, end, fract(phase)));
      color = mix(color, vec3(.05, .8, .78), .55 * (1. - smoothstep(.01, .072, light)));
      color = mix(color, vec3(1.), 1. - smoothstep(.012, .024, light));
    #else
      #if STAGE == 1
        float phase = mod(time / 1.8, 3.);
        vec2 target = phase < 1. ? vec2(.198, .393) :
          phase < 2. ? vec2(.601, .302) : vec2(.514, .563);
        float pulse = fract(phase);
      #else
        color.r += (color.b - color.r) * .36;
        vec2 target = vec2(.54, .251);
        float pulse = fract(time / 1.8);
      #endif
      float radius = distance(point, target);
      color = mix(color, vec3(.16, .32, .65), .48 * ring(radius, .07 + .12 * pulse) * (1. - pulse));
      float signal = ring(radius, .062) * .74 + ring(radius, .07 + .13 * pulse) * (1. - pulse);
      color = mix(color, vec3(1.), max(1. - smoothstep(.019, .031, radius), min(1., signal)));
    #endif
    gl_FragColor = vec4(color, alpha);
  }
`;

function dot(ctx, x, y, radius, color) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

const layers = [4, 6, 5, 3].map(count => Array.from({ length: count }, (_, j) => ({
  row: j - (count - 1) / 2
})));
const layerColors = ["#f58ba5", "#ed5a98", "#d43383", "#9e235f"];
const routes = [
  [0, 1, 3, 2], [2, 4, 2, 0], [1, 0, 1, 1], [3, 5, 4, 2],
  [1, 3, 1, 0], [0, 2, 0, 1], [3, 4, 2, 2], [2, 2, 3, 1]
];
const interval = 1.15;

function wire(path, a, b) {
  path.moveTo(a.x, a.y);
  path.bezierCurveTo(a.x + 13, a.y, b.x - 13, b.y, b.x, b.y);
}

// Connectivity stays fixed as the perspective changes, including long skips.
const edges = [];
for (let i = 0; i < layers.length - 1; i++) {
  for (const [j, a] of layers[i].entries()) {
    for (const [k, b] of layers[i + 1].entries()) {
      if (Math.abs(a.row - b.row) <= 1.5 || routes.some(r => r[i] === j && r[i + 1] === k)) {
        edges.push([a, b]);
      }
    }
  }
}

// A short bright trail travels along the same curve as the underlying link.
function trace(ctx, path, left, right, progress, color, width = 2.3) {
  const x = left + (right - left) * progress;
  const light = ctx.createLinearGradient(x - 21, 0, x + 3, 0);
  light.addColorStop(0, color + "00");
  light.addColorStop(.65, color + "a6");
  light.addColorStop(.88, color);
  light.addColorStop(1, color + "00");
  ctx.strokeStyle = light;
  ctx.lineWidth = width;
  ctx.stroke(path);
}

function network(ctx, t) {
  // A gentle change of perspective keeps the layers ordered and separated.
  for (const [i, layer] of layers.entries()) {
    const sway = t * 1.15 - i * .86;
    for (const node of layer) {
      const { row } = node;
      node.x = 223 + i * 33 + 2.2 * row * Math.sin(sway) + 1.8 * Math.cos(sway + row);
      node.y = 56 + row * 15.8 + 2.7 * Math.sin(sway + row * .64);
      node.activity = 0;
    }
  }

  const wireColor = ctx.createLinearGradient(layers[0][0].x, 0, layers.at(-1)[0].x, 0);
  layerColors.forEach((color, i) => wireColor.addColorStop(i / (layerColors.length - 1), color + "70"));
  ctx.strokeStyle = wireColor;
  ctx.lineWidth = .85;
  const wires = new Path2D();
  for (const [a, b] of edges) wire(wires, a, b);
  ctx.stroke(wires);

  // Follow individual paths, with slightly offset departures and local firing.
  for (const [k, route] of routes.entries()) {
    const offset = k * interval + .19 * Math.sin(k * 2.2);
    const position = (t * 1.8 + offset) % (routes.length * interval) - .5;
    if (position > 4) continue;
    for (let i = 0; i < route.length; i++) {
      const a = layers[i][route[i]];
      const age = position - i;
      const delay = age * (age < 0 ? 5 : 2.3);
      a.activity = Math.max(a.activity, Math.exp(-delay * delay));
      if (i === route.length - 1 || age < -.15 || age > 2) continue;
      const b = layers[i + 1][route[i + 1]];
      const path = new Path2D();
      wire(path, a, b);
      trace(ctx, path, a.x, b.x, age, layerColors[i], 2.8);
    }
  }

  for (const [i, layer] of layers.entries()) {
    const color = layerColors[i];
    for (const { x, y, activity } of layer) {
      const r = 3.9 + 1.65 * activity;
      if (activity > .01) {
        ctx.globalAlpha = activity * .24;
        dot(ctx, x, y, r + 3.1, color);
        ctx.globalAlpha = 1;
      }
      const fill = ctx.createRadialGradient(x - 1.3, y - 1.5, .1, x, y, r);
      fill.addColorStop(0, "#fff");
      fill.addColorStop(.85, color);
      dot(ctx, x, y, r + .85, "#fff");
      dot(ctx, x, y, r, fill);
    }
  }
}

function clusters(ctx, t) {
  for (let k = 0; k < 6; k++) {
    const phase = k * Math.PI / 3;
    const cx = 68 + Math.cos(phase + 0.25 * Math.sin(t)) * 37;
    const cy = 56 + Math.sin(phase + 0.25 * Math.sin(t)) * 29;
    const active = Math.max(0, Math.cos(t * 1.6 - phase)) ** 8;
    for (let i = 0; i < 35; i++) {
      const angle = i * 2.4 + phase + t * 0.23;
      const r = (i / 35) ** 0.64 * (16 + 6 * Math.sin(i * 5.3));
      ctx.globalAlpha = 0.94 - 0.55 * i / 35;
      dot(ctx, cx + r * Math.cos(angle), cy + r * Math.sin(angle), 2.2 - i / 37 + 0.6 * active, palette[k]);
    }
    ctx.globalAlpha = 1;
  }
}

function stimulation(ctx, t) {
  const phase = t / 1.8 % 1;
  for (let i = 0; i < 3; i++) {
    const y = 27 + i * 29;
    const color = ["#238fa7", "#456bc1", "#9365ba"][i];
    const spacing = 114 / (i + 2);
    const signal = x => {
      const u = (x % spacing - spacing / 2) / 5;
      return y + 16 * Math.sin(u * 2.4) * Math.exp(-u * u / 1.8);
    };
    ctx.beginPath();
    for (let x = 0; x <= 114; x++) ctx.lineTo(11 + x, signal(x));
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.9;
    ctx.stroke();
    const x = phase * 114;
    dot(ctx, x + 11, signal(x), 4.3, "#fff");
    dot(ctx, x + 11, signal(x), 3.2, color);
  }
}

function convergence(ctx, t) {
  const colors = ["#208ec4", "#08b6ab", "#087d87", "#39bca8", "#467cc6"];
  for (const [i, color] of colors.entries()) {
    const offset = (i - 2) * 9.5;
    const ripple = 8 * Math.sin(t * 2.8 - i * .76);
    const path = new Path2D();
    path.moveTo(133, 56 + offset + ripple * .4);
    path.bezierCurveTo(153, 56 + offset + ripple, 162, 56 - ripple, 193, 56);
    ctx.strokeStyle = color + "84";
    ctx.lineWidth = 1.35;
    ctx.stroke(path);
    trace(ctx, path, 133, 193, (t * 1.18 + i * .54) % 1.6 - .1, color, 2.6);
  }
  ctx.strokeStyle = "#158e94";
  ctx.lineWidth = 1.9;
  ctx.stroke(new Path2D("M188 50L196 56L188 62"));
}

function mapping(ctx, t) {
  // Weave the feature colors into separate atlas regions.
  const targets = [1, 4, 0, 2, 5, 3];
  for (const [i, j] of targets.entries()) {
    const color = palette[i];
    const from = 56 + (i - 2.5) * 7;
    const to = 56 + (j - 2.5) * 9;
    const path = new Path2D();
    const bend = 7 * Math.sin(t * 1.9 + i);
    path.moveTo(135, from);
    path.bezierCurveTo(162 + bend, from, 172 + bend, to, 201, to);
    ctx.strokeStyle = color + "a0";
    ctx.lineWidth = 1.4;
    ctx.stroke(path);
    const progress = (t / 1.8 + j / targets.length) % 1 * 1.6 - .1;
    trace(ctx, path, 135, 201, progress, color, 3);
    const arrival = (progress - 1) * 7;
    dot(ctx, 201, to, 2 + Math.exp(-arrival * arrival) * 1.5, color);
  }
}

function wavefronts(ctx, t) {
  const phase = t / 1.8 % 1;
  for (let i = 0; i < 6; i++) {
    const distance = (i + phase * 6) % 6;
    const envelope = Math.sin(distance * Math.PI / 6);
    const y = 9 + distance * 3.4;
    ctx.beginPath();
    ctx.ellipse(127 + distance * 11, 56, y * .58, y, 0, -1.06, 1.06);
    ctx.strokeStyle = i % 2 ? "#966bc3" : "#476ac4";
    ctx.globalAlpha = envelope * (i % 2 ? .6 : .97);
    ctx.lineWidth = i % 2 ? 1.7 : 2.9;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

const connectors = [convergence, mapping, wavefronts];

export async function mountStages(root) {
  const image = new Image();
  image.src = new URL("../assets/research-concepts.webp", import.meta.url).href;
  await image.decode();
  const artwork = new THREE.Texture(image);
  artwork.needsUpdate = true;
  const surface = document.createElement("canvas");
  const gl = surface.getContext("webgl2", { alpha: true, antialias: true, powerPreference: "low-power" });
  const renderer = gl && new THREE.WebGLRenderer({ canvas: surface, context: gl, alpha: true });
  if (renderer) {
    surface.setAttribute("aria-hidden", "true");
    root.append(surface);
  }

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(0, 340, 0, -1, 1, 500);
  camera.position.z = 250;
  const geometry = new THREE.PlaneGeometry(1, 1, 32, 32);
  const time = { value: 0 };
  const diagrams = [network, clusters, stimulation];
  const rows = [...root.querySelectorAll(".stage-art")].map((canvas, index) => {
    const material = new THREE.ShaderMaterial({
      defines: { STAGE: index },
      uniforms: { time, artwork: { value: artwork } },
      transparent: true,
      vertexShader, fragmentShader
    });
    const tile = new THREE.Mesh(geometry, material);
    const size = index === 2 ? 106 : 126;
    tile.scale.setScalar(size);
    tile.position.x = index === 0 ? 68 : 272;
    scene.add(tile);
    return { tile, ctx: canvas.getContext("2d") };
  });

  function draw(t) {
    time.value = t;
    rows.forEach(({ tile, ctx }, i) => {
      const turn = i === 2 ? .13 : .34;
      tile.rotation.y = turn * Math.sin(t * .85 + i * 2);
      tile.rotation.x = .055 * Math.sin(t * 1.1 + i);
      ctx.clearRect(0, 0, 340, 112);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      diagrams[i](ctx, t);
      connectors[i](ctx, t);
      if (!renderer) {
        const side = image.naturalHeight;
        const size = tile.scale.x;
        ctx.drawImage(image, i * side, 0, side, side, tile.position.x - size / 2, 56 - size / 2, size, size);
      }
    });
    renderer?.render(scene, camera);
  }

  function resize() {
    const width = root.clientWidth;
    if (!width) return;
    const ratio = 340 / width;
    const density = Math.min(window.devicePixelRatio || 1, 2);
    renderer?.setPixelRatio(density);
    renderer?.setSize(width, root.clientHeight, false);
    camera.bottom = -root.clientHeight * ratio;
    camera.updateProjectionMatrix();
    rows.forEach(({ tile, ctx }) => {
      const canvas = ctx.canvas;
      tile.position.y = -(canvas.offsetTop + canvas.clientHeight / 2) * ratio;
      canvas.width = Math.round(width * density);
      canvas.height = Math.round(112 * width * density / 340);
      ctx.setTransform(canvas.width / 340, 0, 0, canvas.height / 112, 0, 0);
    });
    draw(time.value);
  }

  const observer = new ResizeObserver(resize);
  observer.observe(root);
  surface.addEventListener("webglcontextrestored", resize);
  resize();
  return {
    advance(dt) {
      draw(time.value + dt);
    },
    dispose() {
      observer.disconnect();
      rows.forEach(({ tile }) => tile.material.dispose());
      geometry.dispose();
      artwork.dispose();
      renderer?.dispose();
    }
  };
}
