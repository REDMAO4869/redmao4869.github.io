// Rebuild the Research Line point cloud with Node 24: node scripts/sample-constellation.mjs
import { readFile, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { Box3, Vector3 } from "../assets/vendor/three-0.160.1/three.module.min.js";

// Resolve the browser import map for the same vendored loader used by the site.
registerHooks({
  resolve(id, context, next) {
    if (id === "three") id = new URL("../assets/vendor/three-0.160.1/three.module.min.js", import.meta.url).href;
    return next(id, context);
  }
});
const { GLTFLoader } = await import("../assets/vendor/three-0.160.1/loaders/GLTFLoader.js");
const models = new URL("../assets/models/", import.meta.url);
const bytes = await readFile(new URL("brain-atlas.glb", models));
const { scene } = await new GLTFLoader().parseAsync(bytes.buffer, "");

// Use the atlas's own lobe weights, not duplicate meshes or hit-test proxies.
const surfaces = scene.children.filter(m => ["unified-cortex", "cerebellum", "brain-stem"].includes(m.name));
const box = new Box3();
for (const mesh of surfaces) box.expandByObject(mesh);
const center = box.getCenter(new Vector3());
const scale = 2 / Math.max(...box.getSize(new Vector3()).toArray());

// Each sample retains a surface normal so it can be shaded as the view turns.
// Bin nearby vertices to avoid filling high-curvature areas with solid colour.
const cells = new Map();
const grid = 22;
const p = new Vector3(), n = new Vector3();
for (const mesh of surfaces) {
  const { position, normal, _region_weights: weights, _region_weight4: last } = mesh.geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i).sub(center).multiplyScalar(scale);
    n.fromBufferAttribute(normal, i);
    const voxel = p.clone().multiplyScalar(grid).round();
    const key = voxel.toArray().join(",");
    if (!cells.has(key)) {
      let region = 5;
      if (weights) {
        const w = [weights.getX(i), weights.getY(i), weights.getZ(i), weights.getW(i), last.getX(i)];
        region = w.indexOf(Math.max(...w));
      }
      cells.set(key, {
        center: voxel.divideScalar(grid), sum: new Vector3(),
        normal: new Vector3(), count: 0, region
      });
    }
    const cell = cells.get(key);
    cell.sum.add(p);
    cell.normal.add(n);
    cell.count++;
  }
}

const points = [...cells.values()];
for (const cell of points) {
  cell.sum.divideScalar(cell.count).lerp(cell.center, .92);
  cell.normal.normalize();
  cell.exposure = 0;
}

// Project from a set of evenly distributed views. Discard points that are
// always hidden, and store the exposure of the remaining folds for contrast.
const size = 104, views = 24;
const depth = new Float32Array(size * size);
const indices = new Uint16Array(points.length);
const heights = new Float32Array(points.length);
for (let k = 0; k < views; k++) {
  const z = new Vector3().setFromSphericalCoords(1, Math.acos(1 - (2 * k + 1) / views), k * 2.39996323);
  const x = new Vector3(0, 1, 0).cross(z).normalize();
  const y = new Vector3().crossVectors(z, x);
  depth.fill(-2);
  for (const [i, {sum}] of points.entries()) {
    const u = size / 2 + Math.round(sum.dot(x) * grid);
    const v = size / 2 + Math.round(sum.dot(y) * grid);
    const id = v * size + u;
    indices[i] = id;
    heights[i] = sum.dot(z);
    depth[id] = Math.max(depth[id], heights[i]);
  }
  for (const [i, cell] of points.entries()) {
    const id = indices[i];
    const highest = Math.max(depth[id], depth[id - 1], depth[id + 1], depth[id - size], depth[id + size]);
    if (highest - heights[i] < .079) cell.exposure++;
  }
}

// Two levels of illustrative subdivisions. The original lobe is retained
// separately: these small clusters are not a named functional parcellation.
const visible = points.filter(cell => cell.exposure);
function partition(count) {
  let origin = visible[0].sum;
  const best = new Float32Array(visible.length).fill(Infinity);
  const groups = new Uint8Array(visible.length);
  for (let k = 0; k < count; k++) {
    let farthest = 0;
    for (let i = 0; i < visible.length; i++) {
      const d = visible[i].sum.distanceToSquared(origin);
      if (d < best[i]) {
        best[i] = d;
        groups[i] = k;
      }
      if (best[i] > best[farthest]) farthest = i;
    }
    origin = visible[farthest].sum;
  }
  return groups;
}
const coarse = partition(36), fine = partition(110);
const records = [];
for (const [i, {sum, normal, exposure, region}] of visible.entries()) {
  for (const v of [sum, normal]) records.push(...v.multiplyScalar(127).round().toArray());
  records.push(exposure, region, coarse[i], fine[i]);
}
await writeFile(new URL("brain-surface.bin", models), new Int8Array(records));
console.log(visible.length, "surface samples");
