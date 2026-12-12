// dragon_alley_v1: hide the merged-map triangles that dragon_alley_v1.glb replaces.
// Run it once, right AFTER cullReplacedBuildings(mapRoot, landmarksV2Manifest.cull) and before the
// map meshes are frozen or merged further.
// Rule 1 (footprints): 532-536 Fisgard (OSM w105829525) is rebuilt as "fisgard_532_536", so its
//   walls and roof go, using the same test as landmarks_v2 (On Hing next door is kept).
// Rule 2 (faceBands): the alley-facing walls of the six small buildings in the middle of the block
//   (and the courtyard faces of 543 and 537) are re-skinned by "dragon_alley_walls". Any triangle
//   whose world XZ centroid falls inside a band polygon is dropped.
// Usage:
//   import { cullDragonAlley } from './cullDragonAlley.js';
//   const removed = cullDragonAlley(mapScene, manifest.cull); // expect manifest.cull.expectedRemovedTriangles (235)
// © OpenStreetMap contributors (ODbL)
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

export function cullDragonAlley(mapRoot, cull, nodeName = 'buildings_merged') {
  const P = cull.params;
  const ids = Object.keys(cull.footprints);
  const inFoot = makeTester(ids.map((k) => cull.footprints[k]));
  const inBuf = makeTester(ids.map((k) => cull.footprintsBuffered[k]));
  const inShr = makeTester(ids.map((k) => cull.footprintsShrunk[k]));
  const inKeep = makeTester(cull.keepFootprints.map((k) => k.footprint));
  const inBand = makeTester(cull.faceBands.map((f) => f.band));
  const root = mapRoot.getObjectByName(nodeName);
  if (!root) throw new Error('cullDragonAlley: node ' + nodeName + ' not found');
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
      let drop;
      if (Math.abs(n.y) > P.horizontalNormalY) {
        drop = inBuf(cx, cz) && !inKeep(cx, cz);
      } else {
        const h = Math.hypot(n.x, n.z) || 1;
        const px = cx - (P.wallInset_m * n.x) / h, pz = cz - (P.wallInset_m * n.z) / h;
        drop = inFoot(px, pz) || (inShr(cx, cz) && !inKeep(cx, cz));
      }
      if (!drop) drop = inBand(cx, cz);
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
