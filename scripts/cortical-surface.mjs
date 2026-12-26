import * as THREE from "three";

// Regions follow the weights of the local atlas. Connections, pulses and
// activities are illustrative, not observations from an experiment.
export const lobes = [
  { ink: "#00a787", site: new THREE.Vector3(.42, .10, .67), feature: [23, 78] },
  { ink: "#703ec9", site: new THREE.Vector3(.49, .41, .21), feature: [76, 42] },
  { ink: "#009ad9", site: new THREE.Vector3(.43, .41, -.43), feature: [86, 81] },
  { ink: "#2151bc", site: new THREE.Vector3(.57, -.22, .07), feature: [42, 124] },
  { ink: "#aa49b9", site: new THREE.Vector3(.33, -.15, -.81), feature: [33, 169] },
  { ink: "#006077", site: new THREE.Vector3(.34, -.51, -.43), feature: [85, 188] }
];

export async function cortexGeometry() {
  const response = await fetch(new URL("../assets/models/brain-surface.bin", import.meta.url));
  if (!response.ok) throw new Error("Missing cortical surface");
  const bytes = new Int8Array(await response.arrayBuffer());
  if (!bytes.length || bytes.length % 10) throw new Error("Invalid cortical surface");
  const points = new THREE.InterleavedBuffer(bytes, 10);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.InterleavedBufferAttribute(points, 3, 0, true));
  geometry.setAttribute("normal", new THREE.InterleavedBufferAttribute(points, 3, 3, true));
  geometry.setAttribute("label", new THREE.InterleavedBufferAttribute(points, 4, 6, false));
  return geometry;
}
