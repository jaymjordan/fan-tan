import * as THREE from "three"
import { worldTextureCap } from "./memory"
import type { LampPoint, NightMatEntry } from "./streetProps"

/** OSM relation for the historic Empress Hotel at 721 Government Street. */
export const EMPRESS_OSM_ID = "r1371841"

/** OSM way for the low west courtyard pavilion in front of the north wing. */
export const EMPRESS_PAVILION_OSM_ID = "w670116695"

/** Nominal OSM roof height (metres) used for culling the generic extrusion. */
export const EMPRESS_HEIGHT = 35.4

/**
 * Exact outer ring of r1371841 from public/map/map_data.json
 * (Three.js metres, +X east, +Z south).
 */
export const EMPRESS_FOOTPRINT: [number, number][] = [
  [58.92, 790.29], [49.63, 809.35], [20.33, 796.38], [17.19, 819.1],
  [20.36, 819.84], [12.21, 874.29], [5.01, 873.26], [4.24, 879.02],
  [-2.03, 878.1], [-7.82, 916.34], [-24.06, 913.89], [-20.3, 889.07],
  [-34.26, 886.96], [-34.9, 891.18], [-39.65, 890.47], [-40.96, 899.13],
  [-46.23, 898.34], [-44.91, 889.68], [-49.89, 888.92], [-49.28, 884.88],
  [-54.72, 884.06], [-46.65, 830.89], [-41.63, 831.64], [-41.03, 827.73],
  [-25.87, 829.84], [-26.39, 833.59], [-12.21, 835.56], [-11.94, 833.59],
  [-8.61, 834.06], [-6.23, 817.0], [-16.0, 815.65], [-17.05, 823.18],
  [-40.36, 819.96], [-39.48, 813.58], [-41.74, 813.27], [-40.4, 803.65],
  [-38.18, 803.95], [-37.29, 797.49], [-13.86, 800.71], [-14.74, 807.11],
  [-5.9, 808.31], [-5.14, 802.79], [-12.31, 795.29], [-11.24, 787.11],
  [-14.28, 786.71], [-13.3, 779.27], [-6.24, 780.19], [2.43, 762.94],
]

/** Exact outer ring of the west courtyard pavilion (w670116695). */
export const EMPRESS_PAVILION_FOOTPRINT: [number, number][] = [
  [-45.19, 799.94], [-45.84, 803.94], [-40.13, 804.87], [-40.87, 809.41],
  [-46.63, 808.48], [-47.43, 813.37], [-58.69, 811.55], [-56.49, 798.11],
]

/** Adjacent Victoria Conference Centre (r1371838): never cull its triangles. */
export const CONFERENCE_CENTRE_FOOTPRINT: [number, number][] = [
  [72.93, 888.37], [73.73, 890.47], [73.77, 892.77], [73.08, 894.86],
  [71.71, 896.64], [69.82, 897.87], [64.68, 931.09], [54.25, 929.5],
  [54.83, 925.69], [46.33, 924.39], [47.12, 919.28], [51.21, 919.9],
  [54.96, 895.57], [45.97, 894.19], [45.52, 897.09], [32.62, 895.12],
  [33.07, 892.2], [23.49, 890.73], [19.76, 914.94], [25.0, 915.74],
  [24.22, 920.85], [14.5, 919.36], [21.18, 877.51], [17.65, 876.99],
  [17.91, 875.18], [12.21, 874.29], [20.55, 818.73], [70.46, 826.59],
  [72.46, 814.01], [60.91, 808.39], [65.24, 799.41], [80.16, 806.51],
  [81.91, 808.58], [82.83, 810.47], [82.93, 812.62], [71.48, 886.64],
]

/** Adjacent rear conservatory (r9311605): keep intact during culling. */
const CONSERVATORY_FOOTPRINT: [number, number][] = [
  [15.55, 886.8], [15.18, 889.19], [2.87, 887.31], [3.34, 884.3],
  [-2.81, 883.36], [-2.03, 878.1], [4.24, 879.02], [4.58, 876.48],
  [16.94, 878.29], [16.57, 880.79], [20.56, 881.37], [19.6, 887.41],
]

/**
 * Midpoint of the main west facade edge (indices 20 -> 21, 53.78 m wide).
 * Local +X points east (into the hotel), local -X points west (Inner Harbour),
 * and local +Z runs south along the main facade.
 */
export const EMPRESS_FRONT_CENTRE: [number, number] = [
  (-54.72 + -46.65) * 0.5,
  (884.06 + 830.89) * 0.5,
]

export const EMPRESS_YAW = Math.atan2(-54.72 - -46.65, 884.06 - 830.89)

/** Front lawn / Government Street view framing the entire main west facade. */
export const EMPRESS_FRONT_SHOT = {
  x: -104.0,
  z: 849.5,
  yaw: Math.atan2(EMPRESS_FRONT_CENTRE[0] - -104.0, EMPRESS_FRONT_CENTRE[1] - 849.5),
  camDist: 10.5,
}

/** Wide Inner Harbour panorama showing the main block, north wing, and courtyard pavilion. */
export const EMPRESS_HARBOUR_SHOT = {
  x: -175.0,
  z: 822.0,
  yaw: Math.atan2(-32.0 - -175.0, 842.0 - 822.0),
  camDist: 10.0,
}

export type EmpressLayer = {
  group: THREE.Group
  windowMats: THREE.MeshStandardMaterial[]
  nightMats: NightMatEntry[]
  lampPoints: LampPoint[]
  flagMesh: THREE.Mesh | null
}

function pointInRing(x: number, z: number, ring: [number, number][]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i]
    const [xj, zj] = ring[j]
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi || 1e-9) + xi) {
      inside = !inside
    }
  }
  return inside
}

function distSqToRing(px: number, pz: number, ring: [number, number][]): number {
  let best = Infinity
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i]
    const [bx, bz] = ring[(i + 1) % ring.length]
    const vx = bx - ax
    const vz = bz - az
    const lenSq = vx * vx + vz * vz
    const t = lenSq < 1e-9 ? 0 : Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq))
    const cx = ax + t * vx
    const cz = az + t * vz
    const dSq = (px - cx) * (px - cx) + (pz - cz) * (pz - cz)
    if (dSq < best) best = dSq
  }
  return best
}

export function pointInEmpressFootprint(x: number, z: number): boolean {
  return pointInRing(x, z, EMPRESS_FOOTPRINT) || pointInRing(x, z, EMPRESS_PAVILION_FOOTPRINT)
}

export function pointInConferenceCentre(x: number, z: number): boolean {
  return pointInRing(x, z, CONFERENCE_CENTRE_FOOTPRINT)
}

export function nearEmpressFootprint(x: number, z: number, margin = 0.65): boolean {
  if (pointInConferenceCentre(x, z) || pointInRing(x, z, CONSERVATORY_FOOTPRINT)) {
    return false
  }
  if (pointInEmpressFootprint(x, z)) return true
  const mSq = margin * margin
  return (
    distSqToRing(x, z, EMPRESS_FOOTPRINT) <= mSq ||
    distSqToRing(x, z, EMPRESS_PAVILION_FOOTPRINT) <= mSq
  )
}

type IndexableMesh = THREE.Mesh & {
  geometry: THREE.BufferGeometry & {
    index: { array: ArrayLike<number> } | null
    clearGroups?: () => void
  }
}

function cullNodeTriangles(
  node: THREE.Object3D,
  predicate: (cx: number, cy: number, cz: number) => boolean,
): number {
  node.updateMatrixWorld()
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  let removed = 0
  node.traverse((obj) => {
    const mesh = obj as IndexableMesh
    if (!(obj instanceof THREE.Mesh) || !mesh.geometry.index) return
    const geometry = mesh.geometry
    const pos = geometry.attributes.position
    const idx = geometry.index!.array
    const matrix = obj.matrixWorld
    const keep: number[] = []
    for (let t = 0; t < idx.length; t += 3) {
      a.set(pos.getX(idx[t]), pos.getY(idx[t]), pos.getZ(idx[t])).applyMatrix4(matrix)
      b.set(pos.getX(idx[t + 1]), pos.getY(idx[t + 1]), pos.getZ(idx[t + 1])).applyMatrix4(matrix)
      c.set(pos.getX(idx[t + 2]), pos.getY(idx[t + 2]), pos.getZ(idx[t + 2])).applyMatrix4(matrix)
      const cx = (a.x + b.x + c.x) / 3
      const cy = (a.y + b.y + c.y) / 3
      const cz = (a.z + b.z + c.z) / 3
      if (predicate(cx, cy, cz)) {
        removed++
      } else {
        keep.push(idx[t], idx[t + 1], idx[t + 2])
      }
    }
    if (keep.length !== idx.length) {
      const Arr = pos.count > 65535 ? Uint32Array : Uint16Array
      geometry.setIndex(new THREE.BufferAttribute(new Arr(keep), 1))
      geometry.clearGroups?.()
    }
  })
  return removed
}

/**
 * Remove the generic OSM building extrusion triangles belonging to the Empress
 * Hotel (r1371841) and its west courtyard pavilion (w670116695) from
 * `buildings_merged` while keeping the adjacent Victoria Conference Centre intact.
 */
export function cullEmpressBuilding(mapRoot: THREE.Object3D, nodeName = "buildings_merged"): number {
  const root = mapRoot.getObjectByName(nodeName)
  if (!root) return 0
  return cullNodeTriangles(root, (cx, cy, cz) => {
    if (cy < -0.5 || cy > 49.0) return false
    return nearEmpressFootprint(cx, cz, 0.55)
  })
}

/**
 * Remove the auto-generated generic roof triangles above the Empress Hotel
 * from `public/details/roofs.glb` so they never poke through the slate roofs.
 */
export function cullEmpressRoofs(roofsRoot: THREE.Object3D): number {
  return cullNodeTriangles(roofsRoot, (cx, cy, cz) => {
    if (cy < 30.0 || cy > 55.0) return false
    return nearEmpressFootprint(cx, cz, 1.5)
  })
}

/** Phone-safe procedural canvas texture helper capped at 512 px (256 px on phones). */
function texSize(): number {
  const cap = worldTextureCap()
  return cap !== null ? Math.min(256, cap) : 512
}

function makeBrickTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null
  const size = texSize()
  const canvas = document.createElement("canvas")
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext("2d")
  if (!ctx) return null
  // Soft muted mortar base for heritage Victoria red-brown brick
  ctx.fillStyle = "#b9a696"
  ctx.fillRect(0, 0, size, size)
  const rows = 24
  const cols = 12
  const bh = size / rows
  const bw = size / cols
  const mortar = Math.max(1, Math.round(size / 384))
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : bw * 0.5
    for (let c = -1; c <= cols; c++) {
      const hash = ((r * 37 + c * 91) * 17) & 255
      const red = 166 + (hash % 18) - 9
      const grn = 108 + ((hash >> 2) % 14) - 7
      const blu = 88 + ((hash >> 4) % 12) - 6
      ctx.fillStyle = `rgb(${red},${grn},${blu})`
      ctx.fillRect(c * bw + offset + mortar, r * bh + mortar, bw - mortar * 2, bh - mortar * 2)
    }
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.repeat.copy(new THREE.Vector2(6, 3))
  tex.needsUpdate = true
  return tex
}

function makeLimestoneTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null
  const size = texSize()
  const canvas = document.createElement("canvas")
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext("2d")
  if (!ctx) return null
  ctx.fillStyle = "#ddd6c8"
  ctx.fillRect(0, 0, size, size)
  const rows = 8
  const cols = 4
  const bh = size / rows
  const bw = size / cols
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : bw * 0.5
    for (let c = -1; c <= cols; c++) {
      const hash = ((r * 23 + c * 61) * 13) & 255
      const d = (hash % 14) - 7
      ctx.fillStyle = `rgb(${219 + d},${213 + d},${200 + d})`
      ctx.fillRect(c * bw + offset + 1, r * bh + 1, bw - 2, bh - 2)
    }
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.repeat.copy(new THREE.Vector2(2, 1.5))
  tex.needsUpdate = true
  return tex
}

function makeSlateTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null
  const size = texSize()
  const canvas = document.createElement("canvas")
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext("2d")
  if (!ctx) return null
  ctx.fillStyle = "#313c4b"
  ctx.fillRect(0, 0, size, size)
  const rows = 16
  const cols = 12
  const sh = size / rows
  const sw = size / cols
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : sw * 0.5
    for (let c = -1; c <= cols; c++) {
      const hash = ((r * 29 + c * 53) * 19) & 255
      const d = (hash % 14) - 7
      ctx.fillStyle = `rgb(${58 + d},${70 + d},${86 + d})`
      ctx.fillRect(c * sw + offset + 1, r * sh + 1, sw - 2, sh - 1.5)
    }
  }
  // Subtle standing-seam lines for crisp Chateausque sheen
  ctx.fillStyle = "rgba(26, 33, 44, 0.35)"
  for (let c = 0; c < cols; c += 2) {
    ctx.fillRect(c * sw, 0, 1.5, size)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.repeat.copy(new THREE.Vector2(2, 2))
  tex.needsUpdate = true
  return tex
}

function makeFlagTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null
  const canvas = document.createElement("canvas")
  canvas.width = 128
  canvas.height = 64
  const ctx = canvas.getContext("2d")
  if (!ctx) return null
  // Stylized red-white-red vertical Canadian banner with simple crimson emblem
  ctx.fillStyle = "#c8232c"
  ctx.fillRect(0, 0, 32, 64)
  ctx.fillRect(96, 0, 32, 64)
  ctx.fillStyle = "#f4f1ea"
  ctx.fillRect(32, 0, 64, 64)
  ctx.fillStyle = "#c8232c"
  ctx.beginPath()
  ctx.moveTo(64, 14)
  ctx.lineTo(74, 29)
  ctx.lineTo(80, 27)
  ctx.lineTo(74, 38)
  ctx.lineTo(77, 42)
  ctx.lineTo(66, 42)
  ctx.lineTo(66, 51)
  ctx.lineTo(62, 51)
  ctx.lineTo(62, 42)
  ctx.lineTo(51, 42)
  ctx.lineTo(54, 38)
  ctx.lineTo(48, 27)
  ctx.lineTo(54, 29)
  ctx.closePath()
  ctx.fill()
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

/** Build a solid rectangular hipped roof frustum using a 4-sided extruded-like BufferGeometry. */
function buildHippedRoofGeometry(
  baseX: number,
  baseZ: number,
  topX: number,
  topZ: number,
  height: number,
): THREE.BufferGeometry {
  const hx0 = baseX * 0.5
  const hz0 = baseZ * 0.5
  const hx1 = topX * 0.5
  const hz1 = topZ * 0.5
  // Base corners (y=0): 0=(-,-), 1=(+,-), 2=(+,+), 3=(-,+)
  // Top corners  (y=h): 4=(-,-), 5=(+,-), 6=(+,+), 7=(-,+)
  const v = [
    -hx0, 0, -hz0,
    hx0, 0, -hz0,
    hx0, 0, hz0,
    -hx0, 0, hz0,
    -hx1, height, -hz1,
    hx1, height, -hz1,
    hx1, height, hz1,
    -hx1, height, hz1,
  ]
  const indices: number[] = []
  const uvs: number[] = []
  const pos: number[] = []
  const addQuad = (a: number, b: number, c: number, d: number, su: number, sv: number) => {
    const base = pos.length / 3
    for (const idx of [a, b, c, d]) {
      pos.push(v[idx * 3], v[idx * 3 + 1], v[idx * 3 + 2])
    }
    uvs.push(0, 0, su, 0, su, sv, 0, sv)
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
  // North (-Z), East (+X), South (+Z), West (-X), Top (+Y)
  addQuad(1, 0, 4, 5, baseX / 6, height / 6)
  addQuad(2, 1, 5, 6, baseZ / 6, height / 6)
  addQuad(3, 2, 6, 7, baseX / 6, height / 6)
  addQuad(0, 3, 7, 4, baseZ / 6, height / 6)
  addQuad(4, 7, 6, 5, Math.max(0.1, topX / 6), Math.max(0.1, topZ / 6))
  const geo = new THREE.BufferGeometry()
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

/** Build a Tudor-arched pale limestone spandrel face spanning one veranda bay. */
function buildTudorArchSpandrel(bayWidth: number, bayHeight: number, archWidth: number, archHeight: number, depth: number): THREE.ExtrudeGeometry {
  const hw = bayWidth * 0.5
  const aw = archWidth * 0.5
  const shape = new THREE.Shape()
  shape.moveTo(-hw, 0)
  shape.lineTo(-aw, 0)
  shape.lineTo(-aw, archHeight * 0.62)
  shape.quadraticCurveTo(-aw, archHeight, 0, archHeight)
  shape.quadraticCurveTo(aw, archHeight, aw, archHeight * 0.62)
  shape.lineTo(aw, 0)
  shape.lineTo(hw, 0)
  shape.lineTo(hw, bayHeight)
  shape.lineTo(-hw, bayHeight)
  shape.closePath()
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false })
}

/** Build a pointed limestone dormer gable prism facing local -X (depth along X, width along Z). */
function buildDormerGableGeometry(widthZ: number, gableH: number, depthX: number): THREE.ExtrudeGeometry {
  const hw = widthZ * 0.5
  const shape = new THREE.Shape()
  shape.moveTo(-hw, 0)
  shape.lineTo(hw, 0)
  shape.lineTo(0, gableH)
  shape.closePath()
  const geo = new THREE.ExtrudeGeometry(shape, { depth: depthX, bevelEnabled: false })
  geo.rotateY(Math.PI * 0.5)
  geo.translate(-depthX * 0.5, 0, 0)
  return geo
}

function addMesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  castShadow = true,
  receiveShadow = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat)
  mesh.position.set(x, y, z)
  mesh.castShadow = castShadow
  mesh.receiveShadow = receiveShadow
  parent.add(mesh)
  return mesh
}

/**
 * Create Victoria's historic Empress Hotel landmark (r1371841 + w670116695).
 * Strictly omits corporate branding/trademarks while capturing the red-brown
 * brick, pale limestone trim, 5-bay Tudor-arched veranda, steep slate roofs,
 * twin turret cupolas, Gothic limestone dormers, north tower, and courtyard
 * pavilion.
 */
export function createEmpressHotel(): EmpressLayer {
  const group = new THREE.Group()
  ;(group as unknown as { name: string }).name = "empress_hotel_landmark"
  group.position.set(EMPRESS_FRONT_CENTRE[0], 0, EMPRESS_FRONT_CENTRE[1])
  group.rotation.y = EMPRESS_YAW

  const brickTex = makeBrickTexture()
  const stoneTex = makeLimestoneTexture()
  const slateTex = makeSlateTexture()
  const flagTex = makeFlagTexture()

  const brickMat = new THREE.MeshStandardMaterial({
    color: brickTex ? "#ffffff" : "#9c5c48",
    map: brickTex,
    roughness: 0.87,
    metalness: 0.02,
  })
  const stoneMat = new THREE.MeshStandardMaterial({
    color: stoneTex ? "#ffffff" : "#ded7ca",
    map: stoneTex,
    roughness: 0.78,
    metalness: 0.04,
  })
  const stoneTrimMat = new THREE.MeshStandardMaterial({
    color: "#e6e0d3",
    roughness: 0.74,
    metalness: 0.04,
  })
  const stoneDarkMat = new THREE.MeshStandardMaterial({
    color: "#b7afa0",
    roughness: 0.84,
    metalness: 0.03,
  })
  const slateMat = new THREE.MeshStandardMaterial({
    color: slateTex ? "#c6d0de" : "#344152",
    map: slateTex,
    roughness: 0.78,
    metalness: 0.06,
  })
  const copperSlateMat = new THREE.MeshStandardMaterial({
    color: "#3d5653",
    roughness: 0.44,
    metalness: 0.28,
  })
  const ironMat = new THREE.MeshStandardMaterial({
    color: "#1e2329",
    roughness: 0.42,
    metalness: 0.68,
  })
  const canopyMat = new THREE.MeshStandardMaterial({
    color: "#a48e76",
    roughness: 0.82,
    metalness: 0.02,
  })
  const windowGlassMat = new THREE.MeshStandardMaterial({
    color: "#222936",
    emissive: new THREE.Color("#ffd08a"),
    emissiveIntensity: 0.08,
    roughness: 0.22,
    metalness: 0.35,
  })
  ;(windowGlassMat as THREE.MeshStandardMaterial & { userData?: Record<string, unknown> }).userData = { nightWindows: true }

  const verandaGlowMat = new THREE.MeshStandardMaterial({
    color: "#574636",
    emissive: new THREE.Color("#ffbf6b"),
    emissiveIntensity: 0.16,
    roughness: 0.35,
    metalness: 0.12,
  })
  const uplightBandMat = new THREE.MeshStandardMaterial({
    color: "#dfd4c1",
    emissive: new THREE.Color("#ffaa55"),
    emissiveIntensity: 0.06,
    roughness: 0.72,
    metalness: 0.05,
  })
  const lampGlobeMat = new THREE.MeshStandardMaterial({
    color: "#fff4d9",
    emissive: new THREE.Color("#ffd285"),
    emissiveIntensity: 0.55,
    roughness: 0.2,
    metalness: 0.05,
  })
  const hedgeMat = new THREE.MeshStandardMaterial({ color: "#2d4c2c", roughness: 0.92, metalness: 0.0 })
  const flowerRedMat = new THREE.MeshStandardMaterial({ color: "#9c2f41", roughness: 0.85, metalness: 0.0 })
  const flowerGoldMat = new THREE.MeshStandardMaterial({ color: "#cf8b45", roughness: 0.85, metalness: 0.0 })
  const walkMat = new THREE.MeshStandardMaterial({ color: "#8c8982", roughness: 0.88, metalness: 0.02 })
  const flagMat = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    map: flagTex,
    roughness: 0.72,
    metalness: 0.0,
    side: THREE.DoubleSide,
  })

  const windowMats = [windowGlassMat]
  const nightMats: NightMatEntry[] = [
    { mat: verandaGlowMat, maxIntensity: 0.92 },
    { mat: uplightBandMat, maxIntensity: 0.38 },
    { mat: lampGlobeMat, maxIntensity: 1.8 },
  ]

  // Shared lightweight reusable geometries
  const winPaneGeo = new THREE.BoxGeometry(0.14, 1.85, 1.05)
  const winSillGeo = new THREE.BoxGeometry(0.28, 0.16, 1.32)
  const winLintelGeo = new THREE.BoxGeometry(0.26, 0.22, 1.36)
  const bayWinPaneGeo = new THREE.BoxGeometry(0.16, 2.0, 0.92)
  const pairedWinPaneGeo = new THREE.BoxGeometry(0.14, 1.85, 0.84)
  const pairedWinFrameGeo = new THREE.BoxGeometry(0.24, 0.2, 2.15)
  const dormerWallGeo = new THREE.BoxGeometry(2.6, 2.55, 2.55)
  const dormerGableGeo = buildDormerGableGeometry(2.85, 2.35, 2.8)
  const dormerRoofCapGeo = new THREE.BoxGeometry(3.0, 0.16, 2.78)
  const dormerWinGeo = new THREE.BoxGeometry(0.14, 1.35, 0.72)
  const finialStemGeo = new THREE.CylinderGeometry(0.05, 0.11, 2.1, 6)
  const finialOrbGeo = new THREE.SphereGeometry(0.2, 8, 6)
  const quoinGeo = new THREE.BoxGeometry(0.75, 0.78, 0.75)
  const dentilGeo = new THREE.BoxGeometry(0.32, 0.28, 0.24)
  const chimneyBodyGeo = new THREE.BoxGeometry(2.05, 10.6, 3.05)
  const chimneyCapGeo = new THREE.BoxGeometry(2.45, 0.45, 3.45)
  const lampPoleGeo = new THREE.CylinderGeometry(0.055, 0.095, 3.1, 6)
  const lampBaseGeo = new THREE.CylinderGeometry(0.18, 0.24, 0.55, 8)
  const lampGlobeGeo = new THREE.SphereGeometry(0.22, 10, 8)

  const addWindow = (x: number, y: number, z: number, face: "W" | "E" | "N" | "S", paired = false) => {
    const winGrp = new THREE.Group()
    winGrp.position.set(x, y, z)
    if (face === "E") winGrp.rotation.y = Math.PI
    else if (face === "N") winGrp.rotation.y = -Math.PI * 0.5
    else if (face === "S") winGrp.rotation.y = Math.PI * 0.5

    if (paired) {
      // Twin rectangular sash windows with clean limestone surround and slim centre mullion
      addMesh(winGrp, pairedWinPaneGeo, windowGlassMat, -0.02, 0, -0.5, false, false)
      addMesh(winGrp, pairedWinPaneGeo, windowGlassMat, -0.02, 0, 0.5, false, false)
      addMesh(winGrp, pairedWinFrameGeo, stoneTrimMat, -0.05, 1.01, 0, false, true)
      addMesh(winGrp, pairedWinFrameGeo, stoneTrimMat, -0.05, -0.99, 0, false, true)
      addMesh(winGrp, new THREE.BoxGeometry(0.16, 1.88, 0.12), stoneTrimMat, -0.03, 0, 0, false, false)
      addMesh(winGrp, new THREE.BoxGeometry(0.18, 1.88, 0.1), stoneTrimMat, -0.03, 0, -0.98, false, false)
      addMesh(winGrp, new THREE.BoxGeometry(0.18, 1.88, 0.1), stoneTrimMat, -0.03, 0, 0.98, false, false)
      addMesh(winGrp, new THREE.BoxGeometry(0.16, 0.08, 1.9), ironMat, -0.04, 0.12, 0, false, false)
    } else {
      addMesh(winGrp, winPaneGeo, windowGlassMat, -0.02, 0, 0, false, false)
      addMesh(winGrp, winLintelGeo, stoneTrimMat, -0.04, 1.02, 0, false, true)
      addMesh(winGrp, winSillGeo, stoneTrimMat, -0.05, -1.0, 0, false, true)
      addMesh(winGrp, new THREE.BoxGeometry(0.16, 0.08, 1.05), ironMat, -0.04, 0.12, 0, false, false)
    }
    group.add(winGrp)
  }

  /** Pointed limestone Gothic/Tudor dormer facing west (-X), east (+X), north (-Z), or south (+Z). */
  const addDormer = (x: number, y: number, z: number, face: "W" | "E" | "N" | "S", scale = 1.0) => {
    const d = new THREE.Group()
    d.position.set(x, y, z)
    d.scale.set(scale, scale, scale)
    if (face === "E") d.rotation.y = Math.PI
    else if (face === "N") d.rotation.y = -Math.PI * 0.5
    else if (face === "S") d.rotation.y = Math.PI * 0.5

    addMesh(d, dormerWallGeo, stoneMat, 0.3, 1.25, 0, true, true)
    // Stepped gable peak facing -X
    addMesh(d, dormerGableGeo, stoneTrimMat, 0.15, 2.5, 0, true, true)
    // Sloped slate gable cheeks forming a crisp A-frame peak hugging the limestone gable
    const leftSlope = addMesh(d, dormerRoofCapGeo, slateMat, 0.22, 3.7, -0.74, true, true)
    leftSlope.rotation.x = -1.02
    const rightSlope = addMesh(d, dormerRoofCapGeo, slateMat, 0.22, 3.7, 0.74, true, true)
    rightSlope.rotation.x = 1.02
    // Twin dormer windows
    addMesh(d, dormerWinGeo, windowGlassMat, -1.02, 1.35, -0.5, false, false)
    addMesh(d, dormerWinGeo, windowGlassMat, -1.02, 1.35, 0.5, false, false)
    addMesh(d, new THREE.BoxGeometry(0.18, 0.16, 1.9), stoneTrimMat, -1.06, 0.58, 0, false, false)
    // Tiny vertical attic slit window in gable peak
    addMesh(d, new THREE.BoxGeometry(0.12, 0.72, 0.34), ironMat, -1.25, 3.25, 0, false, false)
    // Gable apex finial
    addMesh(d, new THREE.CylinderGeometry(0.04, 0.08, 0.85, 6), stoneTrimMat, -1.18, 5.1, 0, false, false)
    group.add(d)
  }

  const addFinial = (x: number, y: number, z: number, scale = 1.0) => {
    const f = new THREE.Group()
    f.position.set(x, y, z)
    f.scale.set(scale, scale, scale)
    addMesh(f, finialStemGeo, ironMat, 0, 1.05, 0, false, false)
    addMesh(f, finialOrbGeo, ironMat, 0, 0.25, 0, false, false)
    addMesh(f, new THREE.BoxGeometry(0.65, 0.08, 0.08), ironMat, 0, 1.55, 0, false, false)
    addMesh(f, new THREE.BoxGeometry(0.08, 0.08, 0.65), ironMat, 0, 1.55, 0, false, false)
    group.add(f)
  }

  const addCornerQuoins = (x: number, z: number, yStart: number, yEnd: number) => {
    for (let y = yStart + 0.5; y < yEnd - 0.3; y += 1.45) {
      addMesh(group, quoinGeo, stoneTrimMat, x, y, z, false, true)
    }
  }

  /** Helper to create a complete brick-and-limestone wing block with steep slate hipped roof. */
  const addWingBlock = (
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    wallH: number,
    roofH: number,
    topXFactor = 0.25,
    topZFactor = 0.72,
    groundH = 5.8,
  ) => {
    const cx = (x0 + x1) * 0.5
    const cz = (z0 + z1) * 0.5
    const wx = x1 - x0
    const wz = z1 - z0
    // Stone plinth & ground storey
    addMesh(group, new THREE.BoxGeometry(wx + 0.3, groundH, wz + 0.3), stoneMat, cx, groundH * 0.5, cz)
    // Upper red-brown brick body
    const upperH = wallH - groundH
    addMesh(group, new THREE.BoxGeometry(wx, upperH, wz), brickMat, cx, groundH + upperH * 0.5, cz)
    // Horizontal limestone belt courses & heavy cornice
    addMesh(group, new THREE.BoxGeometry(wx + 0.5, 0.45, wz + 0.5), stoneTrimMat, cx, groundH, cz)
    addMesh(group, new THREE.BoxGeometry(wx + 0.42, 0.32, wz + 0.42), stoneTrimMat, cx, wallH - 3.6, cz)
    addMesh(group, new THREE.BoxGeometry(wx + 1.05, 0.85, wz + 1.05), stoneTrimMat, cx, wallH + 0.2, cz)
    addMesh(group, new THREE.BoxGeometry(wx + 0.55, 1.05, wz + 0.55), stoneDarkMat, cx, wallH + 1.05, cz)
    // Steep dark blue-grey slate hipped roof
    const roofBaseX = wx + 0.7
    const roofBaseZ = wz + 0.7
    const roofTopX = wx * topXFactor
    const roofTopZ = wz * topZFactor
    const roofGeo = buildHippedRoofGeometry(roofBaseX, roofBaseZ, roofTopX, roofTopZ, roofH)
    addMesh(group, roofGeo, slateMat, cx, wallH + 1.45, cz)
    // Ornamental dark iron cresting along roof ridge
    if (roofTopZ > roofTopX && roofTopZ > 2.0) {
      addMesh(group, new THREE.BoxGeometry(0.18, 0.55, roofTopZ), ironMat, cx, wallH + 1.45 + roofH + 0.25, cz, false, false)
    } else if (roofTopX > 2.0) {
      addMesh(group, new THREE.BoxGeometry(roofTopX, 0.55, 0.18), ironMat, cx, wallH + 1.45 + roofH + 0.25, cz, false, false)
    }
  }

  // ---------------------------------------------------------------------------
  // 1. TWO PROJECTING MAIN WEST CORNER PAVILIONS (South & North)
  // ---------------------------------------------------------------------------
  const pavilionConfigs = [
    { z0: -26.9, z1: -13.1, side: "N" as const },
    { z0: 13.1, z1: 26.9, side: "S" as const },
  ]
  const pavWallH = 21.8
  const pavRoofH = 12.2
  for (const pav of pavilionConfigs) {
    const zMid = (pav.z0 + pav.z1) * 0.5
    addWingBlock(0, 15.2, pav.z0, pav.z1, pavWallH, pavRoofH, 0.14, 0.18, 6.2)

    // Warm architectural uplight band beneath cornice
    addMesh(group, new THREE.BoxGeometry(0.28, 0.5, 13.8), uplightBandMat, -0.35, 21.1, zMid, false, false)
    addMesh(group, new THREE.BoxGeometry(0.28, 0.55, 13.8), uplightBandMat, -0.32, 6.45, zMid, false, false)

    // Corner limestone quoins on projecting front corners
    addCornerQuoins(-0.08, pav.z0 + 0.05, 6.2, pavWallH)
    addCornerQuoins(-0.08, pav.z1 - 0.05, 6.2, pavWallH)

    // Dentils beneath cornice
    for (let dz = pav.z0 + 0.6; dz <= pav.z1 - 0.6; dz += 1.05) {
      addMesh(group, dentilGeo, stoneTrimMat, -0.45, pavWallH - 0.3, dz, false, false)
    }

    // Iconic full-height vertical 3-window pale limestone bay-window stack
    addMesh(group, new THREE.BoxGeometry(1.1, 22.8, 5.4), stoneMat, -0.32, 11.4, zMid, true, true)
    // Heavy bay cornice cap
    addMesh(group, new THREE.BoxGeometry(1.45, 0.65, 5.95), stoneTrimMat, -0.4, 22.85, zMid)
    const floorYs = [3.2, 8.8, 12.6, 16.4, 19.6]
    for (let fi = 0; fi < floorYs.length; fi++) {
      const fy = floorYs[fi]
      const hScale = fi === 0 ? 1.38 : 1.0
      // 3-pane vertical stack windows inside limestone bay
      for (const bz of [-1.45, 0, 1.45]) {
        const pane = addMesh(group, bayWinPaneGeo, windowGlassMat, -0.9, fy, zMid + bz, false, false)
        pane.scale.y = hScale
      }
      // Flanking single brick-framed windows on left & right of bay
      for (const fz of [-4.65, 4.65]) {
        addWindow(-0.05, fy, zMid + fz, "W", false)
      }
    }

    // Outer north/south return windows
    const outerFace = pav.side
    const outerZ = pav.side === "N" ? pav.z0 - 0.05 : pav.z1 + 0.05
    for (const fy of floorYs) {
      for (const wx of [3.2, 7.6, 11.8]) {
        addWindow(wx, fy, outerZ, outerFace, false)
      }
    }

    // Pointed limestone Gothic dormer on west slope & outer flank slope
    addDormer(0.65, 22.8, zMid, "W", 1.12)
    addDormer(7.6, 22.8, pav.side === "N" ? pav.z0 + 0.85 : pav.z1 - 0.85, outerFace, 0.96)

    // Tall finial spire crowning each pyramidal corner pavilion roof
    addFinial(7.6, pavWallH + 1.45 + pavRoofH - 0.15, zMid, 1.18)
  }

  // ---------------------------------------------------------------------------
  // 2. RECESSED CENTRAL WING + 5-BAY LIMESTONE VERANDA ARCADE (Zero Brand Text)
  // ---------------------------------------------------------------------------
  addWingBlock(2.8, 34.8, -13.1, 13.1, 21.4, 8.2, 0.70, 0.88, 6.8)
  // Subtle warm brick uplight strip above veranda & under main cornice
  addMesh(group, new THREE.BoxGeometry(0.28, 0.48, 25.4), uplightBandMat, 2.55, 20.8, 0, false, false)
  addMesh(group, new THREE.BoxGeometry(0.28, 0.55, 25.4), uplightBandMat, 2.55, 8.1, 0, false, false)

  // Dentils across recessed central cornice
  for (let dz = -12.4; dz <= 12.4; dz += 1.05) {
    addMesh(group, dentilGeo, stoneTrimMat, 2.35, 21.1, dz, false, false)
  }

  // 4 vertical bays of paired windows across 3 upper storeys (floors 2, 3, 4)
  const centralWinZs = [-9.6, -3.2, 3.2, 9.6]
  const centralFloorYs = [10.6, 14.3, 18.0]
  for (const fy of centralFloorYs) {
    for (const wz of centralWinZs) {
      addWindow(2.75, fy, wz, "W", true)
    }
  }

  // 5-bay pale cream limestone veranda / tea-room arcade spanning the recessed court
  const verWidth = 26.2
  const verBayW = verWidth / 5
  const verH = 6.9
  const archSpandrelGeo = buildTudorArchSpandrel(verBayW, 5.2, verBayW * 0.76, 3.9, 0.85)
  archSpandrelGeo.rotateY(Math.PI * 0.5)
  // Arcade floor slab & interior warm glowing wall backplane
  addMesh(group, new THREE.BoxGeometry(3.4, 0.7, verWidth + 0.4), stoneDarkMat, 1.25, 0.35, 0)
  addMesh(group, new THREE.BoxGeometry(0.45, verH - 0.5, verWidth - 0.4), stoneMat, 2.85, verH * 0.5, 0)
  // Upper terrace roof deck + carved frieze (strictly NO brand text)
  addMesh(group, new THREE.BoxGeometry(3.75, 1.45, verWidth + 0.5), stoneTrimMat, 1.2, verH - 0.72, 0)
  // Decorative carved moulding band above the arches
  addMesh(group, new THREE.BoxGeometry(3.9, 0.32, verWidth + 0.65), stoneMat, 1.2, verH + 0.05, 0)
  addMesh(group, new THREE.BoxGeometry(0.28, 0.4, verWidth + 0.5), uplightBandMat, -0.58, verH - 0.4, 0, false, false)
  // Upper terrace stone balustrade parapet
  addMesh(group, new THREE.BoxGeometry(0.35, 0.9, verWidth + 0.3), stoneTrimMat, -0.42, verH + 0.65, 0)
  addMesh(group, new THREE.BoxGeometry(0.48, 0.22, verWidth + 0.45), stoneMat, -0.42, verH + 1.15, 0)
  // Decorative central crest pediment above middle bay (purely architectural, no text)
  addMesh(group, new THREE.BoxGeometry(0.5, 0.85, 4.2), stoneTrimMat, -0.42, verH + 1.38, 0)
  addMesh(group, new THREE.BoxGeometry(0.62, 0.26, 4.5), stoneMat, -0.42, verH + 1.88, 0)

  // 5 Tudor arches, warm glowing interior glazing, and arched awnings
  for (let i = 0; i < 5; i++) {
    const bz = -verWidth * 0.5 + (i + 0.5) * verBayW
    // Limestone arch spandrel facing west
    addMesh(group, archSpandrelGeo, stoneMat, -0.58, 0.5, bz, true, true)
    // Recessed warm amber glowing lobby/tea-room window opening
    addMesh(group, new THREE.BoxGeometry(0.2, 3.85, verBayW * 0.72), verandaGlowMat, 2.55, 2.45, bz, false, false)
    // Subtle dark mullion bars inside each arch
    addMesh(group, new THREE.BoxGeometry(0.24, 3.8, 0.12), ironMat, 2.48, 2.45, bz - 0.75, false, false)
    addMesh(group, new THREE.BoxGeometry(0.24, 3.8, 0.12), ironMat, 2.48, 2.45, bz + 0.75, false, false)
    // Warm beige retractable-style arched canopy lunettes visible in daytime photo
    addMesh(group, new THREE.BoxGeometry(0.95, 1.3, verBayW * 0.7), canopyMat, 0.35, 3.7, bz, true, true)
  }

  // Grand central pale-granite steps leading from the middle veranda arch to the lawn walk
  for (let s = 0; s < 5; s++) {
    const sx = -0.8 - s * 0.62
    const sh = 0.7 - s * 0.13
    addMesh(group, new THREE.BoxGeometry(0.68, sh, 6.8 + s * 0.35), stoneDarkMat, sx, sh * 0.5, 0, false, true)
  }
  // Low flanking terrace wing walls + front lawn terrace apron
  addMesh(group, new THREE.BoxGeometry(3.2, 0.32, verWidth + 24.0), walkMat, -2.15, 0.16, 0, false, true)

  // 5 pointed pale-limestone Gothic/Tudor dormer gables on the central slate mansard roof
  for (const dz of [-9.8, -4.9, 0, 4.9, 9.8]) {
    addDormer(3.55, 22.35, dz, "W", 0.94)
  }

  // ---------------------------------------------------------------------------
  // 3. TWIN ROUNDED TURRET CUPOLAS & TWIN TALL LIMESTONE CHIMNEYS
  // ---------------------------------------------------------------------------
  for (const sz of [-13.15, 13.15]) {
    // Cylindrical brick & limestone turret drum tucked between central wing and corner pavilions
    addMesh(group, new THREE.CylinderGeometry(1.78, 1.85, 7.6, 12), brickMat, 2.45, 24.0, sz, true, true)
    addMesh(group, new THREE.CylinderGeometry(1.98, 1.98, 0.52, 12), stoneTrimMat, 2.45, 21.8, sz, false, true)
    addMesh(group, new THREE.CylinderGeometry(2.08, 1.96, 0.65, 12), stoneTrimMat, 2.45, 27.6, sz, false, true)
    // Conical copper-slate turret dome + finial
    addMesh(group, new THREE.ConeGeometry(2.12, 3.2, 12), copperSlateMat, 2.45, 29.45, sz, true, true)
    addFinial(2.45, 30.8, sz, 0.72)

    // Tall twin pale-limestone double-flue chimneys right behind the cupolas
    addMesh(group, chimneyBodyGeo, stoneMat, 7.2, 28.4, sz, true, true)
    addMesh(group, chimneyCapGeo, stoneTrimMat, 7.2, 33.85, sz, true, true)
    // Subtle flue pots on chimney crown
    addMesh(group, new THREE.CylinderGeometry(0.24, 0.28, 0.7, 6), brickMat, 7.2, 34.35, sz - 0.85, false, false)
    addMesh(group, new THREE.CylinderGeometry(0.24, 0.28, 0.7, 6), brickMat, 7.2, 34.35, sz + 0.85, false, false)
  }

  // Central tall white flagpole flying the red-white-red geometric banner
  const poleX = 11.5
  const poleBaseY = 30.7
  addMesh(group, new THREE.CylinderGeometry(0.08, 0.14, 12.6, 8), stoneTrimMat, poleX, poleBaseY + 6.3, 0, true, false)
  addMesh(group, new THREE.SphereGeometry(0.18, 8, 6), ironMat, poleX, poleBaseY + 12.7, 0, false, false)
  const flagGeo = new THREE.PlaneGeometry(4.4, 2.2)
  const flagMesh = new THREE.Mesh(flagGeo, flagMat)
  flagMesh.position.set(poleX - 0.1, poleBaseY + 11.1, 2.2)
  flagMesh.rotation.y = Math.PI * 0.5 + 0.14
  flagMesh.castShadow = true
  flagMesh.receiveShadow = false
  group.add(flagMesh)

  // ---------------------------------------------------------------------------
  // 4. REAR MAIN BLOCK, SOUTH WING & EAST MASSING (Strictly clear of r1371838)
  // ---------------------------------------------------------------------------
  addWingBlock(15.0, 35.0, -27.2, 26.7, 21.2, 7.6, 0.2, 0.72, 5.6)
  // East rear wing staying west of Victoria Conference Centre (x <= 63.8)
  addWingBlock(34.8, 63.6, -47.5, 6.8, 19.6, 6.8, 0.28, 0.78, 5.2)
  // South-west return & entrance projection
  addWingBlock(5.5, 20.6, 26.7, 31.0, 20.8, 6.8, 0.25, 0.65, 5.4)
  addWingBlock(10.5, 15.9, 30.8, 39.7, 19.2, 5.8, 0.25, 0.6, 5.2)
  // South-east wing (visible on the right of the wide harbour panoramas)
  addWingBlock(34.8, 51.2, 13.0, 51.6, 20.4, 7.8, 0.18, 0.78, 5.6)
  for (const fy of [9.6, 13.4, 17.2]) {
    for (const wz of [19.0, 26.0, 33.0, 40.0, 47.0]) {
      addWindow(34.75, fy, wz, "W", false)
    }
    for (const wx of [12.0, 19.0, 26.0]) {
      addWindow(wx, fy, 26.75, "S", false)
    }
  }
  addDormer(35.8, 21.4, 24.0, "W", 0.9)
  addDormer(35.8, 21.4, 34.0, "W", 0.9)
  addDormer(35.8, 21.4, 44.0, "W", 0.9)

  // ---------------------------------------------------------------------------
  // 5. NORTH WING, TALL NORTH CHATEAU TOWER & FAR-NORTH WING
  // ---------------------------------------------------------------------------
  // Bridge behind north courtyard connecting main block to mid-north wing
  addWingBlock(20.4, 37.9, -46.7, -27.2, 20.4, 7.4, 0.24, 0.68, 5.4)
  // Mid-north connector wing facing the Inner Harbour behind the courtyard pavilion
  addWingBlock(4.3, 28.0, -61.5, -38.6, 20.2, 8.2, 0.2, 0.7, 5.8)
  // Slight central projecting bay on mid-north wing
  addWingBlock(2.1, 4.5, -54.8, -45.0, 20.2, 6.2, 0.18, 0.35, 5.8)
  for (const fy of [9.5, 13.2, 16.9]) {
    for (const wz of [-58.5, -52.5, -47.0, -41.5]) {
      const wx = wz > -54.8 && wz < -45.0 ? 2.05 : 4.25
      addWindow(wx, fy, wz, "W", false)
    }
  }
  for (const dz of [-57.0, -50.0, -43.0]) {
    addDormer(5.4, 21.2, dz, "W", 0.92)
  }

  // Prominent tall North Chateau Tower Pavilion (left skyline anchor in photos 2, 3, 4)
  addWingBlock(25.3, 43.0, -83.0, -61.5, 22.8, 12.6, 0.12, 0.14, 6.2)
  addFinial(34.15, 22.8 + 1.45 + 12.6 - 0.15, -72.25, 1.15)
  addDormer(26.1, 23.8, -72.25, "W", 1.05)
  addDormer(34.15, 23.8, -82.1, "N", 1.0)
  for (const fy of [9.6, 13.4, 17.2, 20.2]) {
    for (const wz of [-78.5, -72.25, -66.0]) {
      addWindow(25.25, fy, wz, "W", false)
    }
  }

  // Far-north wing extending east behind the tall tower
  addWingBlock(42.5, 62.5, -88.0, -64.0, 20.0, 7.6, 0.24, 0.72, 5.4)
  addWingBlock(62.0, 91.5, -81.5, -63.0, 19.6, 7.2, 0.72, 0.22, 5.4)

  // ---------------------------------------------------------------------------
  // 6. LOW WEST COURTYARD PAVILION (w670116695)
  // ---------------------------------------------------------------------------
  // Pale dressed limestone tea-lobby / entrance pavilion sitting in front of north wing
  addMesh(group, new THREE.BoxGeometry(11.6, 5.4, 13.7), stoneMat, -9.0, 2.7, -51.0, true, true)
  addMesh(group, new THREE.BoxGeometry(12.2, 0.55, 14.3), stoneTrimMat, -9.0, 5.45, -51.0, true, true)
  // Connector neck linking courtyard pavilion back into the mid-north wing
  addMesh(group, new THREE.BoxGeometry(7.6, 4.9, 4.8), stoneMat, 0.4, 2.45, -51.2, true, true)
  // Crisp hipped copper-slate pavilion roof + bronze finial
  const pavRoofGeo = buildHippedRoofGeometry(12.6, 14.7, 1.4, 2.2, 4.1)
  addMesh(group, pavRoofGeo, copperSlateMat, -9.0, 5.72, -51.0, true, true)
  addFinial(-9.0, 9.7, -51.0, 0.55)
  // Glowing warm arched windows around the courtyard pavilion
  for (const pz of [-54.8, -51.0, -47.2]) {
    addMesh(group, new THREE.BoxGeometry(0.18, 2.85, 2.15), verandaGlowMat, -14.84, 2.2, pz, false, false)
  }
  for (const px of [-12.0, -6.2]) {
    addMesh(group, new THREE.BoxGeometry(2.15, 2.85, 0.18), verandaGlowMat, px, 2.2, -57.9, false, false)
    addMesh(group, new THREE.BoxGeometry(2.15, 2.85, 0.18), verandaGlowMat, px, 2.2, -44.1, false, false)
  }

  // ---------------------------------------------------------------------------
  // 7. FRONT WALKWAY, MANICURED HEDGE/FLOWER BEDS & VICTORIAN GLOBE LAMPS
  // ---------------------------------------------------------------------------
  addMesh(group, new THREE.BoxGeometry(18.5, 0.06, 5.4), walkMat, -12.8, 0.03, 0, false, true)
  for (const sz of [-3.3, 3.3]) {
    addMesh(group, new THREE.BoxGeometry(17.5, 0.65, 1.1), hedgeMat, -12.6, 0.32, sz, true, true)
    // Floral garden accent strips beside the central entry path
    addMesh(group, new THREE.BoxGeometry(16.8, 0.28, 0.72), sz < 0 ? flowerRedMat : flowerGoldMat, -12.6, 0.14, sz + Math.sign(sz) * 0.95, false, true)
  }

  // Victorian dark-iron globe lamp posts aligned cleanly on veranda piers (never blocking arch centres)
  const localLamps: [number, number][] = [
    [-4.1, -13.1],
    [-4.1, -7.86],
    [-4.1, -2.62],
    [-4.1, 2.62],
    [-4.1, 7.86],
    [-4.1, 13.1],
    [-16.4, -55.2],
    [-16.4, -46.8],
  ]
  const cosY = Math.cos(EMPRESS_YAW)
  const sinY = Math.sin(EMPRESS_YAW)
  const lampPoints: LampPoint[] = []
  for (const [lx, lz] of localLamps) {
    addMesh(group, lampBaseGeo, ironMat, lx, 0.28, lz, true, true)
    addMesh(group, lampPoleGeo, ironMat, lx, 1.85, lz, true, true)
    addMesh(group, lampGlobeGeo, lampGlobeMat, lx, 3.55, lz, false, false)
    // Transform local (lx, 3.55, lz) to world coordinates for the shared light pool
    const wx = EMPRESS_FRONT_CENTRE[0] + lx * cosY + lz * sinY
    const wz = EMPRESS_FRONT_CENTRE[1] - lx * sinY + lz * cosY
    lampPoints.push({ x: wx, y: 3.55, z: wz })
  }

  return {
    group,
    windowMats,
    nightMats,
    lampPoints,
    flagMesh,
  }
}
