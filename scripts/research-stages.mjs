import * as THREE from "three";
import { digitGLSL } from "./binary-brain.mjs";

// Regions follow the weights of the local atlas. Connections, pulses and
// activities are illustrative, not observations from an experiment.
const lobes = [
  { ink: "#00a787", site: new THREE.Vector3(.42, .10, .67), feature: [23, 78] },
  { ink: "#703ec9", site: new THREE.Vector3(.49, .41, .21), feature: [76, 42] },
  { ink: "#009ad9", site: new THREE.Vector3(.43, .41, -.43), feature: [86, 81] },
  { ink: "#2151bc", site: new THREE.Vector3(.57, -.22, .07), feature: [42, 124] },
  { ink: "#aa49b9", site: new THREE.Vector3(.33, -.15, -.81), feature: [33, 169] },
  { ink: "#006077", site: new THREE.Vector3(.34, -.51, -.43), feature: [85, 188] }
];
const featureRate = .41, featureStagger = .31;

async function cortexGeometry() {
  const response = await fetch(new URL("../assets/models/brain-surface.bin", import.meta.url));
  if (!response.ok) throw new Error("Missing cortical surface");
  const bytes = new Int8Array(await response.arrayBuffer());
  if (!bytes.length || bytes.length % 10) throw new Error("Invalid cortical surface");
  const points = new THREE.InterleavedBuffer(bytes, 10);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.InterleavedBufferAttribute(points, 3, 0, true));
  geometry.setAttribute("normal", new THREE.InterleavedBufferAttribute(points, 3, 3, true));
  geometry.setAttribute("label", new THREE.InterleavedBufferAttribute(points, 4, 6, false));
  // Prefer a central, front-facing signal in each screen-sized cell of the resting
  // profile. The selection stays attached to the brain when the head turns.
  const position = geometry.getAttribute("position");
  const cells = new Map();
  const signals = new Uint8Array(position.count);
  for (let i = 0; i < position.count; i++) {
    const depth = position.getX(i);
    if (depth < .14) continue;
    const u = (.24 * depth - position.getZ(i)) * 9.6;
    const v = (position.getY(i) + depth * .06) * 8.6;
    const x = Math.round(u), y = Math.round(v);
    const key = y * 32 + x;
    const score = depth - (u - x) ** 2 - (v - y) ** 2;
    if (!cells.has(key) || score > cells.get(key).score) cells.set(key, { i, score });
  }
  for (const { i } of cells.values()) signals[i] = 1;
  geometry.setAttribute("signal", new THREE.BufferAttribute(signals, 1));
  return geometry;
}

const cortexVertex = `
  uniform vec3 stage, cursor, ink[6];
  uniform float time, scale, beat;
  uniform vec2 center;
  uniform sampler2D regionMap;
  uniform float radius;
  uniform mat3 view;
  attribute vec4 label;
  attribute float signal;
  varying vec4 tint;
  varying float pixel, glyph;

  bool differentRegion(vec2 uv, float region) {
    float id = texture2D(regionMap, uv).r;
    return id > .01 && abs(id - region) > .05;
  }

  void main() {
    vec3 p = view * position;
    vec3 n = view * normal;
    float seed = fract(dot(position, vec3(21.75, 81.9, 14.2)));
    float fly = clamp((1. - dot(stage, stage)) * 2., 0., 1.);
    float ridge = smoothstep(1., 10., label.x);
    float nearSide = smoothstep(-.20, .76, p.z);
    float light = .5 + .5 * dot(n, normalize(vec3(-.32,-.84,.45)));
    float key = .21 * light + .4 * nearSide + .39 * ridge;
    float band = position.y - .24 * position.z + .54 * sin(time * 1.48 + .28);
    float scan = exp(-109. * band * band);
    int region = int(label.y);
    vec3 blue = vec3(.05,.24,.76);
    vec3 aqua = vec3(.0,.68,.67);
    vec3 base = mix(aqua, blue, smoothstep(-.93, .52, p.x));
    base = mix(base, vec3(.36,.23,.73), smoothstep(.15,1.,p.x + .58 * p.y));
    vec3 color = mix(base, ink[region], stage.y);

    // Disperse subgroups only in transit; hold the anatomical labels together.
    float phase = label.z * 2.4;
    float drift = sin(phase + time * 2.);
    p.xy *= 1. + .016 * scan * (1. - stage.y);
    p.xy = p.xy * radius + center;
    p.xy += fly * vec2(23. * cos(phase), 20. * drift);
    vec2 d = p.xy - cursor.xy;
    float focus = cursor.z * exp(-dot(d, d) / 1300.);
    p.xy += .18 * focus * d;
    float r = length(p.xy - vec2(235.,68.)) + 6. * p.z;
    float t = (r - 73. * beat) / 7.;
    float field = min(1., exp(-t * t) * (1. - beat) + exp(-r * .07));
    // Pulse the destination label as its feature packet reaches the surface.
    float arrival = cos(6.283185 * (time * ${featureRate} + ${featureStagger} * label.y - .05));
    float response = .45 * smoothstep(.73, 1., arrival) * stage.y;
    float energy = max(max(focus, response), max(scan * stage.x, field * stage.z));

    vec3 rgb = color * (.67 + .39 * key);
    rgb = mix(rgb, vec3(.0,.69,.62), field * stage.z);
    float alpha = .31 + .45 * key + .23 * seed + .24 * stage.y;
    float depth = smoothstep(-.06, .45, p.z);
    float visibility = .20 + .80 * depth + .09 * scan * stage.x;
    visibility = mix(visibility, smoothstep(-.10, .23, p.z), stage.y);
    tint = vec4(rgb, min(1., (alpha + .5 * energy) * visibility));
    float size = (1.78 + .67 * seed + .46 * nearSide + 1.73 * energy + .81 * stage.y + .38 * stage.z) * radius / 131.;
    // A few sparse binary signals are visible inside the transparent head.
    float inside = smoothstep(.70, .96, stage.z);
    float bit = signal * inside;
    glyph = bit > .5 ? mod(floor(seed * 107. + time * .47), 2.) : -1.;
    tint.a *= mix(1., .038 + .33 * smoothstep(.44, .9, seed) + .52 * energy, inside);
    tint.a = mix(tint.a, .35 + .25 * seed + .34 * energy, bit);
    size = mix(size, 6.8, bit);
    gl_PointSize = max(1., scale * size * (1. - .27 * fly));
    pixel = 1. / gl_PointSize;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
    // Reserve zero for the background so only internal borders get a gap.
    float id = (label.y + 1.) / 8.;
    #ifdef REGION_MASK
      gl_PointSize = 8.;
      tint = vec4(id, 0., 0., 1.);
    #else
      if (stage.y > .55) {
        vec2 uv = .5 + .5 * gl_Position.xy;
        vec2 edge = vec2(2.65) / vec2(340., 240.);
        if (differentRegion(uv, id) || differentRegion(uv + vec2(edge.x,0.), id)
            || differentRegion(uv - vec2(edge.x,0.), id)
            || differentRegion(uv + vec2(0.,edge.y), id)
            || differentRegion(uv - vec2(0.,edge.y), id)) {
          tint.a *= 1. - smoothstep(.55, .93, stage.y);
        }
      }
    #endif
  }
`;

const cortexFragment = `
  varying vec4 tint;
  varying float pixel, glyph;
  ${digitGLSL}
  void main() {
    float d = length(gl_PointCoord - .5);
    float mask = 1. - smoothstep(.5 - pixel * .75, .5 + pixel * .25, d);
    if (glyph >= 0.) mask = digitCoverage(glyph, pixel);
    if (mask < .04) discard;
    gl_FragColor = vec4(tint.rgb, tint.a * mask);
  }
`;

// Horizontal sections of an illustrative head: y, profile, brow/cheek
// plane, back of skull and half width. Distribute samples by surface area.
function headGeometry() {
  const rings = [
    [26, 203, 203, 205, 1], [28, 187, 187, 223, 16],
    [33, 169, 169, 240, 32], [41, 155, 155, 255, 42],
    [53, 143, 143, 267, 52], [68, 134, 134, 276, 58],
    [84, 129, 129, 282, 62], [99, 126, 126, 284, 64],
    [110, 124, 126, 284, 65], [120, 127, 132, 282, 65],
    [126, 128, 133, 280, 64], [135, 124, 132, 277, 63],
    [144, 120, 132, 273, 62], [153, 117, 133, 267, 61],
    [157, 118, 134, 265, 60], [161, 124, 135, 262, 59],
    [163, 131, 136, 260, 58], [169, 132, 137, 257, 57],
    [174, 130, 139, 256, 55], [177, 135, 140, 255, 54],
    [181, 132, 141, 254, 52], [185, 137, 144, 254, 51],
    [189, 139, 145, 254, 49], [197, 137, 146, 255, 47],
    [204, 140, 149, 256, 44], [210, 148, 153, 258, 41],
    [214, 166, 166, 259, 40], [217, 179, 179, 259, 40],
    [225, 183, 183, 262, 41], [240, 182, 182, 268, 46]
  ];
  const points = [];
  let row = 1;
  for (let i = 0, y = 26; y < 240; i++) {
    while (rings[row][0] < y) row++;
    const low = rings[row - 1], high = rings[row];
    const f = (y - low[0]) / (high[0] - low[0]);
    const [, nose, front, back, radius] = low.map((v, k) => v + (high[k] - v) * f);
    const half = (back - front) / 2;
    const angle = i * 2.39996323;
    const c = Math.cos(angle);
    const z = radius * Math.sin(angle);
    let x = (front + back) / 2 - c * half;
    if (c > 0) {
      x += (nose - front) * Math.pow(c, 36);
      const eye = (Math.abs(z) - 26) / 14;
      x += 6 * Math.exp(-eye * eye - ((y - 124) ** 2) / 64);
    }
    points.push(x - 204, y - 120, z);
    const slope = (high[1] - low[1]) / (high[0] - low[0]);
    y += 12.7 / (Math.PI * (radius + half) * Math.hypot(1, .58 * slope));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  return geometry;
}

const headVertex = `
  uniform vec3 stage;
  uniform float scale, time, headYaw;
  varying vec4 tint;
  void main() {
    vec3 p = position;
    p.x = position.x * cos(headYaw) + position.z * sin(headYaw);
    p.z = position.z * cos(headYaw) - position.x * sin(headYaw);
    float seed = fract(dot(position, vec3(12.7, 53.9, 8.1)));
    float jaw = smoothstep(-24., 18., p.y);
    float rim = 1. - smoothstep(0., 17., abs(p.z));
    float profile = smoothstep(.5, 1., -position.x / 79.) * jaw
      * (1. - smoothstep(0., 17., abs(position.z)));
    float edge = max(rim, profile);
    float visible = smoothstep(-11., 18., p.z);
    float scan = pow(.5 + .5 * sin(p.y * .052 + time * 1.94), 12.);
    float alpha = .85 * edge + visible * (.03 + .285 * jaw + .16 * scan);
    alpha *= (.22 + 1.0 * seed) * (1. - smoothstep(39., 118., p.y)) * smoothstep(.58, 1., stage.z);
    vec3 ink = mix(vec3(.0,.38,.52), vec3(.10,.22,.49), smoothstep(-75., 42., p.x + .53 * p.y));
    tint = vec4(ink, alpha);
    gl_PointSize = scale * (1.03 + .95 * edge + 1.54 * seed * seed);
    p.x += .58 * cos(seed * 41.);
    p.y += .06 * p.z + .72 * sin(seed * 23.);
    p.y -= (1. - stage.z) * position.y * .2;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p + vec3(204., 120., 0.), 1.);
  }
`;

const headFragment = `
  varying vec4 tint;
  void main() {
    float coverage = 1. - smoothstep(.29, .54, length(gl_PointCoord - .5));
    gl_FragColor = vec4(tint.rgb, tint.a * coverage);
  }
`;

function dot(ctx, x, y, r, fill) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 2 * Math.PI);
  ctx.fillStyle = fill;
  ctx.fill();
}

const cyan = "#009da9", blue = "#1767d6", indigo = "#3b39b6";

// Match the rotating cortex and the small displacement under the pointer.
function projectSite(site, view, cursor, centerX, radius) {
  const v = site.clone().applyMatrix3(view);
  v.x = centerX + radius * v.x;
  v.y = 122 + radius * v.y;
  const d = (v.x - cursor.x) ** 2 + (v.y - cursor.y) ** 2;
  const focus = cursor.z * Math.exp(-d / 1300);
  v.x += .18 * focus * (v.x - cursor.x);
  v.y += .18 * focus * (v.y - cursor.y);
  return v;
}

// Surface sites in local coordinates. A signal fans out through the sites
// in depth order, following the camera instead of a fixed schematic.
const sites = [
  [-.83,.04,.46], [-.64,-.21,.54], [-.51,-.45,.39],
  [-.43,-.06,.62], [-.31,.26,.66], [-.2,-.27,.66],
  [.07,-.5,.57], [.12,-.08,.74], [.21,.21,.72],
  [.41,-.28,.61], [.68,-.37,.4], [.61,.04,.57], [.84,.13,.41]
].map(([x,y,z]) => new THREE.Vector3(z,-y,-x));
const routes = [[0,3,5,6,9,12],[1,2,5,7,11,12],[1,3,4,8,7,9,10]];
function network(ctx, time, beat, cursor, view) {
  const alpha = ctx.globalAlpha;
  const nodes = sites.map(site => projectSite(site, view, cursor, 168, 130));
  for (const [i, path] of routes.entries()) {
    const phase = (time * 2.45 + 1.35 * i) % (path.length + .4);
    const ink = [indigo, "#00698c", blue][i];
    for (let k = 1; k < path.length; k++) {
      const a = nodes[path[k-1]], b = nodes[path[k]];
      const strength = THREE.MathUtils.smoothstep(Math.min(a.z,b.z), -.18, .24);
      if (!strength) continue;
      const t = phase - k + 1;
      const u = (a.x + b.x) * .5, v = (a.y + b.y) * .5 - (i === 2 ? -10 : 14);
      const bright = Math.max(0, Math.min(1, 1.4 - Math.abs(t - .5)));
      ctx.beginPath();
      ctx.moveTo(a.x,a.y);
      ctx.quadraticCurveTo(u,v,b.x,b.y);
      ctx.globalAlpha = alpha * strength * (.21 + .79 * bright);
      ctx.lineWidth = 2.45;
      ctx.strokeStyle = "#fff";
      ctx.stroke();
      ctx.lineWidth = .95;
      ctx.strokeStyle = ink;
      ctx.stroke();
      if (t < 0 || t > 1.22) continue;
      for (let j = 0; j <= 9; j++) {
        const p = t - j * .024, q = 1 - p;
        if (p < 0 || p > 1) continue;
        const x = q*q*a.x + 2*p*q*u + p*p*b.x;
        const y = q*q*a.y + 2*p*q*v + p*p*b.y;
        ctx.globalAlpha = alpha * strength * (1 - j * .1);
        if (!j) dot(ctx, x, y, 4.2, "#fff");
        dot(ctx, x, y, !j ? 2.7 : 1.85 - .13 * j, ink);
      }
    }
  }
}

// The same color identifies a cluster in feature space and its cortical destination.
const clusters = lobes.map((_, i) => Array.from({ length: 113 }, (_, j) => {
  const u = Math.cos(j * 31 + i) * Math.sin(j * 491);
  const x = u * (16 + 4 * Math.sin(i * 2));
  const y = Math.sin(j * 89) * Math.cos(j * 2) * 9 + Math.sin(u * 3 + i) * 7;
  const z = Math.cos(j * 73) * Math.sin(j * 37) * 10;
  return [x, y, z];
}));

function features(ctx, time, beat, cursor, view) {
  const alpha = ctx.globalAlpha;
  for (const [i, { ink: color, feature: [cx, cy], site }] of lobes.entries()) {
    const x = cx + 3 * Math.sin(time * .76 + i * 2);
    const y = cy + 3 * Math.cos(time * .84 + i * 3);
    const { x: endX, y: endY } = projectSite(site, view, cursor, 216, 108);
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(x + 38, y, endX - 42, endY, endX, endY);
    ctx.strokeStyle = color + "62";
    ctx.lineWidth = .75;
    ctx.stroke();
    for (let k = 0; k < 6; k++) {
      const t = (time * featureRate + featureStagger * i + 1 - .034 * k) % 1, s = 1 - t;
      const u = s*s*s*x + 3*t*s*s*(x + 38) + 3*t*t*s*(endX - 42) + t*t*t*endX;
      const v = y + (endY - y) * t*t*(3 - 2*t);
      ctx.globalAlpha = alpha * (1 - k / 6);
      dot(ctx, u, v, 1.9 - .18 * k, color);
    }

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(2.37 * i + .34 * Math.sin(time * .6 + i));
    const angle = time * .9 + i, sin = Math.sin(angle), cos = Math.cos(angle);
    ctx.fillStyle = color;
    for (const [u, v, w] of clusters[i]) {
      const front = .5 + (v * sin + w * cos) / 34;
      ctx.globalAlpha = alpha * (.32 + .67 * front);
      const size = 1.30 + front;
      dot(ctx, u, v * cos - w * sin, size * .61, color);
    }
    ctx.restore();
  }
}

function control(ctx, time, beat) {
  const alpha = ctx.globalAlpha;
  const palette = [cyan, blue, indigo];
  // A packet travels over the brow, through the coil and into the cortex.
  for (const [i, color] of palette.entries()) {
    const y = 74 + i * 43;
    const phase = (beat + i / 3 + .36) % 1;
    ctx.beginPath();
    for (let j = 0; j <= 187; j++) {
      const f = j / 187, x = f * 86;
      const u = f * (i + 2) - 2 * beat;
      const d = u - Math.round(u);
      const pulse = Math.sin(14 * d) * Math.exp(-34 * d * d) * Math.sin(f * Math.PI);
      ctx.lineTo(6 + x, y + pulse * 20);
    }
    ctx.globalAlpha = alpha * .85;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.36;
    ctx.stroke();
    for (let j = 0; j < 70; j++) {
      const p = j / 70, q = 1 - p;
      const x = 92 * q**3 + 3 * p * q*q * 112 + 3 * p*p * q * 105 + p**3 * 259;
      const v = y * (q**3 + 3 * p * q*q) - 36 * p*p * q + p**3 * 31;
      const hot = Math.max(0, 1 - Math.abs(phase - p) * 11);
      ctx.globalAlpha = alpha * (.34 + .66 * hot);
      dot(ctx, x, v, .71 + 1.05 * hot, color);
    }
  }

  // A sparse field sweeps out over the scalp as the pulse arrives.
  for (let j = 0; j < 260; j++) {
    const angle = 1.16 - j * .015;
    const layer = Math.sin(21 * j) * Math.cos(19 * j);
    const x = 204 + (94 + 7 * layer) * Math.cos(angle);
    const y = 113 + (98 + 6 * layer) * Math.sin(angle);
    const wave = .5 + .5 * Math.cos(5 * angle - beat * 2 * Math.PI + 3 * layer);
    const activity = Math.pow(wave, 3) * Math.min(1, 2 * Math.abs(angle + 1.08));
    ctx.globalAlpha = alpha * (.05 + .52 * activity);
    dot(ctx, x, y, .65 + .86 * activity, cyan);
  }

  // Two windings tangent to the skull.
  ctx.save();
  ctx.translate(259, 31);
  ctx.rotate(.53);
  ctx.scale(.79, .79);
  for (const side of [-1, 1]) {
    for (let band = 0; band < 4; band++) {
      const r = 12 + 2.55 * band;
      for (let j = 0; j < 34; j++) {
        const angle = j * Math.PI / 17;
        const front = Math.sin(angle);
        const hot = Math.pow(.5 + .5 * Math.cos(angle - side * 2 * Math.PI * beat), 6);
        ctx.globalAlpha = alpha * (.63 + .37 * hot);
        dot(ctx, 21 * side + r * Math.cos(angle), .5 * r * front, 1 + .3 * hot,
          hot > .65 ? cyan : front < 0 ? blue : indigo);
      }
    }
  }
  ctx.restore();

  const tx = 235, ty = 68;
  for (let j = -3; j <= 3; j++) {
    for (let k = 0; k <= 14; k++) {
      const t = k / 14;
      const width = j * (1 - t) * (4 + Math.sin(t * Math.PI));
      const power = Math.max(0, 1 - Math.abs(beat - .69 - .31 * t) * 8);
      ctx.globalAlpha = alpha * (.29 + .71 * power);
      dot(ctx, 259 + (tx - 259) * t + width,
        31 + (ty - 31) * t + .45 * width, .75 + power * .8, cyan);
    }
  }
  ctx.globalAlpha = alpha;
  const r = 2.6 + 2 * Math.exp(-beat * 13);
  dot(ctx, tx, ty, r + 1.6, "#fff");
  dot(ctx, tx, ty, r, cyan);
}

export async function mountStages(root) {
  const frame = root.querySelector(".stage-art");
  const ctx = document.createElement("canvas").getContext("2d");
  const cortex = await cortexGeometry();
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
  frame.append(renderer.domElement, ctx.canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(0, 340, 0, 240, 1, 800);
  camera.position.z = 400;
  const weights = new THREE.Vector3(1, 0, 0);
  const cursor = new THREE.Vector3(170, 120, 0);
  const target = new THREE.Vector2(170, 120);
  const center = new THREE.Vector2();
  const view = new THREE.Matrix3();
  const rotation = new THREE.Matrix4(), angles = new THREE.Euler();
  const regionMap = new THREE.WebGLRenderTarget(340, 240, {
    minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter
  });
  const uniforms = {
    regionMap: { value: regionMap.texture },
    center: { value: center }, radius: { value: 1 }, view: { value: view },
    ink: { value: lobes.map(l => new THREE.Color(l.ink).convertLinearToSRGB()) },
    cursor: { value: cursor }, headYaw: { value: 0 }, beat: { value: 0 },
    stage: { value: weights }, scale: { value: 1 }, time: { value: 0 }
  };
  function surface(geometry, vertexShader, fragmentShader) {
    const material = new THREE.ShaderMaterial({
      uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false
    });
    const mesh = new THREE.Points(geometry, material);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  }
  const head = surface(headGeometry(), headVertex, headFragment);
  const brain = surface(cortex, cortexVertex, cortexFragment);
  // A depth pass with wider points resolves the nearest region between dots.
  const mask = new THREE.ShaderMaterial({
    uniforms, vertexShader: cortexVertex, defines: { REGION_MASK: 1 },
    fragmentShader: `
      varying vec4 tint;
      void main() {
        if (length(gl_PointCoord - .5) > .5) discard;
        gl_FragColor = tint;
      }
    `
  });
  const overlays = [network, features, control];

  const start = weights.clone(), end = weights.clone();
  let current = 0, transition = 1, time = 0;

  function draw() {
    uniforms.time.value = time;
    uniforms.beat.value = (time * 1.12 + .36) % 1;
    const { x: m, y: a, z: c } = weights;
    center.set(168 * m + 216 * a + 205 * c, 122 - 32 * c);
    uniforms.radius.value = 130 * m + 108 * a + 66 * c;
    const headYaw = .24 + .20 * Math.sin(time * .6) + cursor.z * (cursor.x - 170) * .0012;
    uniforms.headYaw.value = headYaw;
    const yaw = (.55 * m + .19 * a) * Math.sin(.79 * time - .53) + headYaw * c;
    const tilt = .11 * Math.cos(.75 * time) - .17 * m + .03 * c;
    const follow = cursor.z * (1 - c - .46 * a);
    angles.set(tilt + (cursor.y - 120) * .0016 * follow,
      -Math.PI / 2 + yaw + (cursor.x - 170) * .0037 * follow, .1, "ZXY");
    view.setFromMatrix4(rotation.makeRotationFromEuler(angles));
    // Our orthographic camera uses top-left coordinates.
    for (const i of [1, 4, 7]) view.elements[i] *= -1;
    if (a > .55) {
      scene.overrideMaterial = mask;
      head.visible = false;
      renderer.setRenderTarget(regionMap);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      scene.overrideMaterial = null;
    }
    head.visible = weights.z > .58;
    renderer.render(scene, camera);
    ctx.clearRect(0, 0, 340, 240);
    overlays.forEach((paint, index) => {
      const strength = weights.getComponent(index);
      if (strength <= .46) return;
      ctx.save();
      ctx.globalAlpha = THREE.MathUtils.smoothstep(strength, .46, .98);
      paint(ctx, time, uniforms.beat.value, cursor, view);
      ctx.restore();
    });
  }

  function resize() {
    if (!frame.clientWidth) return;
    // Keep even the smallest points antialiased on standard-density screens.
    const scale = frame.clientWidth / 340 * 2;
    const w = Math.round(340 * scale), h = Math.round(240 * scale);
    uniforms.scale.value = scale;
    renderer.setSize(w, h, false);
    ctx.canvas.width = w;
    ctx.canvas.height = h;
    ctx.setTransform(w / 340, 0, 0, h / 240, 0, 0);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    draw();
  }

  let tracking = false;
  function point(event) {
    const rect = frame.getBoundingClientRect();
    target.x = (event.clientX - rect.left) * 340 / rect.width;
    target.y = (event.clientY - rect.top) * 240 / rect.height;
    tracking = true;
  }
  function leave() { tracking = false; }
  function release(event) { if (event.pointerType !== "mouse") leave(); }
  frame.addEventListener("pointerup", release);
  frame.addEventListener("pointermove", point);
  frame.addEventListener("pointerdown", point);
  frame.addEventListener("pointerleave", leave);
  frame.addEventListener("pointercancel", leave);

  const observer = new ResizeObserver(resize);
  observer.observe(frame);
  renderer.domElement.addEventListener("webglcontextrestored", resize);
  resize();
  return {
    get interacting() { return tracking; },
    select(index, immediate) {
      if (index === current && !immediate) return;
      // Keep the current blend when another row is selected mid-transition.
      start.copy(weights);
      end.set(0, 0, 0).setComponent(index, 1);
      current = index;
      transition = immediate ? 1 : 0;
      if (immediate) {
        weights.copy(end);
        draw();
      }
    },
    advance(dt) {
      time += dt;
      cursor.x = THREE.MathUtils.damp(cursor.x, target.x, 12, dt);
      cursor.y = THREE.MathUtils.damp(cursor.y, target.y, 12, dt);
      cursor.z = THREE.MathUtils.damp(cursor.z, tracking ? 1 : 0, 7, dt);
      if (transition < 1) {
        transition = Math.min(1, transition + dt / 1.05);
        weights.lerpVectors(start, end, THREE.MathUtils.smoothstep(transition, 0, 1));
      }
      draw();
    },
    dispose() {
      observer.disconnect();
      renderer.domElement.removeEventListener("webglcontextrestored", resize);
      frame.removeEventListener("pointerup", release);
      frame.removeEventListener("pointermove", point);
      frame.removeEventListener("pointerdown", point);
      frame.removeEventListener("pointerleave", leave);
      frame.removeEventListener("pointercancel", leave);
      for (const object of [head, brain]) {
        object.geometry.dispose();
        object.material.dispose();
      }
      mask.dispose();
      regionMap.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      ctx.canvas.remove();
    }
  };
}
