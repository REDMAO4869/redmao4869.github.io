// Rebuild the small homepage point cloud with Node 24: node scripts/sample-brain.mjs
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
const bytes = await readFile(new URL("brain-display.glb", models));
const { scene } = await new GLTFLoader().parseAsync(bytes.buffer, "");
const box = new Box3().setFromObject(scene);
const center = box.getCenter(new Vector3());
const scale = 2 / Math.max(...box.getSize(new Vector3()).toArray());

// Rasterize a lateral depth field for the finer Research Line scan.
// Store the frontmost surface along +X; zero denotes an empty pixel.
const width = 180, height = 144;
const depth = new Uint8Array(width * height);
function sampleSurface(geometry) {
  const { index, attributes } = geometry;
  const point = new Vector3();
  const projected = Array.from({ length: attributes.position.count }, (_, i) => {
    point.fromBufferAttribute(attributes.position, i).sub(center).multiplyScalar(scale);
    return { x: (1 - point.z) * width / 2, y: (height - point.y * width) / 2, z: point.x };
  });
  for (let i = 0; i < index.count; i += 3) {
    const a = projected[index.getX(i)], b = projected[index.getX(i + 1)], c = projected[index.getX(i + 2)];
    const bx = b.x - a.x, by = b.y - a.y, cx = c.x - a.x, cy = c.y - a.y;
    const det = bx * cy - by * cx;
    if (!det) continue;
    const x0 = Math.ceil(Math.min(a.x, b.x, c.x)), x1 = Math.min(width - 1, Math.max(a.x, b.x, c.x));
    const y0 = Math.ceil(Math.min(a.y, b.y, c.y)), y1 = Math.min(height - 1, Math.max(a.y, b.y, c.y));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const u = ((x - a.x) * cy - (y - a.y) * cx) / det;
        const v = ((y - a.y) * bx - (x - a.x) * by) / det;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const z = a.z * (1 - u - v) + b.z * u + c.z * v;
        const k = y * width + x;
        depth[k] = Math.max(depth[k], Math.round(128 + 156 * z));
      }
    }
  }
}

// Average vertices within a voxel so tightly folded cortex doesn't become
// solid text. Curvature supplies the contrast between folds and ridges.
const cells = new Map();
const position = new Vector3();
// Leave a little more room between rows for the tall, upright digits.
const spacing = new Vector3(2 / 34, 2 / 28, 2 / 34);
scene.traverse(mesh => {
  if (!mesh.isMesh) return;
  sampleSurface(mesh.geometry);
  const { position: vertices, _curvature } = mesh.geometry.attributes;
  for (let i = 0; i < vertices.count; i++) {
    position.fromBufferAttribute(vertices, i).applyMatrix4(mesh.matrixWorld).sub(center).multiplyScalar(scale);
    const grid = position.clone().divide(spacing).round().toArray();
    const key = grid.join(",");
    if (!cells.has(key)) cells.set(key, { grid, sum: new Vector3(), fold: 0, count: 0, sides: [0, 0, 0] });
    const cell = cells.get(key);
    cell.sum.add(position);
    cell.fold += _curvature?.getX(i) ?? 0;
    cell.count++;
  }
});

// Collect the outside layer from six directions, including the stem and
// cerebellum, without projecting the interior through the front of the brain.
const surface = new Set();
for (let axis = 0; axis < 3; axis++) {
  const columns = new Map();
  for (const cell of cells.values()) {
    const key = cell.grid.filter((_, i) => i !== axis).join(",");
    if (!columns.has(key)) columns.set(key, [cell, cell]);
    const ends = columns.get(key);
    if (cell.grid[axis] < ends[0].grid[axis]) ends[0] = cell;
    if (cell.grid[axis] > ends[1].grid[axis]) ends[1] = cell;
  }
  for (const [first, last] of columns.values()) {
    first.sides[axis] = -127;
    last.sides[axis] = first === last ? Math.sign(last.grid[axis]) * 127 : 127;
    surface.add(first).add(last);
  }
}

// Signed normalized bytes: xyz, curvature, and the exposed sides on each axis.
const points = [];
for (const { sum, count, fold, grid, sides } of surface) {
  const cellCenter = new Vector3(...grid).multiply(spacing);
  const coords = sum.divideScalar(count).lerp(cellCenter, 0.55).multiplyScalar(127).round().toArray();
  points.push(...coords, Math.round(127 * Math.max(-1, Math.min(1, 3 * fold / count))), ...sides);
}
await writeFile(new URL("brain-digits.bin", models), new Int8Array(points));
await writeFile(new URL("brain-depth.bin", models), depth);
console.log(surface.size, "surface points");
