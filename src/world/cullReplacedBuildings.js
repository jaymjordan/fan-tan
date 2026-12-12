// landmarks_v2: hide the v2 map buildings that landmarks_v2.glb replaces.
// The v2 map merges every building into one mesh ("buildings_merged", one child mesh per facade material),
// so buildings cannot be hidden by name. This removes the triangles that belong to the replaced OSM
// footprints listed in landmarks_v2_manifest.json ("cull"). Run it once after the map GLB loads and
// before the meshes are frozen (matrixAutoUpdate false) or merged further.
// Usage:
//   import { cullReplacedBuildings } from './cullReplacedBuildings.js';
//   const removed = cullReplacedBuildings(mapScene, manifest.cull); // expect 907 triangles
import * as THREE from 'three';

function inPoly(poly, x, z) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
function bboxOf(poly) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const [x, z] of poly) { a = Math.min(a, x); b = Math.min(b, z); c = Math.max(c, x); d = Math.max(d, z); }
  return [a, b, c, d];
}
function makeTester(list) {
  const items = list.map((p) => ({ p, bb: bboxOf(p) }));
  return (x, z) => items.some(({ p, bb }) => x >= bb[0] && x <= bb[2] && z >= bb[1] && z <= bb[3] && inPoly(p, x, z));
}

export function cullReplacedBuildings(mapRoot, cull, nodeName = 'buildings_merged') {
  const P = cull.params;
  const ids = Object.keys(cull.footprints);
  const inFoot = makeTester(ids.map((k) => cull.footprints[k]));
  const inBuf = makeTester(ids.map((k) => cull.footprintsBuffered[k]));
  const inShr = makeTester(ids.map((k) => cull.footprintsShrunk[k]));
  const inKeep = makeTester(cull.keepFootprints.map((k) => k.footprint));
  const root = mapRoot.getObjectByName(nodeName);
  if (!root) throw new Error('cullReplacedBuildings: node ' + nodeName + ' not found');
  root.updateMatrixWorld(true);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  let removed = 0;
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry.index) return;
    const g = o.geometry, pos = g.attributes.position, idx = g.index.array, M = o.matrixWorld;
    const keep = [];
    for (let t = 0; t < idx.length; t += 3) {
      a.fromBufferAttribute(pos, idx[t]).applyMatrix4(M);
      b.fromBufferAttribute(pos, idx[t + 1]).applyMatrix4(M);
      c.fromBufferAttribute(pos, idx[t + 2]).applyMatrix4(M);
      n.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a));
      const len = n.length() || 1; n.divideScalar(len);
      const cx = (a.x + b.x + c.x) / 3, cz = (a.z + b.z + c.z) / 3;
      let drop = false;
      if (Math.abs(n.y) > P.horizontalNormalY) {
        drop = inBuf(cx, cz) && !inKeep(cx, cz);
      } else {
        const h = Math.hypot(n.x, n.z) || 1;
        const px = cx - (P.wallInset_m * n.x) / h, pz = cz - (P.wallInset_m * n.z) / h;
        drop = inFoot(px, pz) || (inShr(cx, cz) && !inKeep(cx, cz));
      }
      if (drop) removed++; else keep.push(idx[t], idx[t + 1], idx[t + 2]);
    }
    if (keep.length !== idx.length) {
      const Arr = pos.count > 65535 ? Uint32Array : Uint16Array;
      g.setIndex(new THREE.BufferAttribute(new Arr(keep), 1));
      g.clearGroups();
    }
  });
  return removed;
}
