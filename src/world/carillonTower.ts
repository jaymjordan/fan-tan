import * as THREE from "three"
import type { LampPoint, NightMatEntry } from "./streetProps"

/** OSM way for The Netherlands Centennial Carillon next to the Royal BC Museum. */
export const CARILLON_OSM_ID = "w105561306"

/**
 * Exact outer ring from map_data.json (three.js metres, +X east, +Z south).
 * Forms a 5.11 m x 5.11 m square rotated ~6 degrees east of true north.
 */
export const CARILLON_FOOTPRINT: [number, number][] = [
  [-80.05, 994.19],
  [-79.52, 999.27],
  [-84.6, 999.81],
  [-85.13, 994.72],
]

export const CARILLON_CENTRE: [number, number] = [
  (CARILLON_FOOTPRINT[0][0] + CARILLON_FOOTPRINT[1][0] + CARILLON_FOOTPRINT[2][0] + CARILLON_FOOTPRINT[3][0]) * 0.25,
  (CARILLON_FOOTPRINT[0][1] + CARILLON_FOOTPRINT[1][1] + CARILLON_FOOTPRINT[2][1] + CARILLON_FOOTPRINT[3][1]) * 0.25,
]

/** Local +Z aligns along corner 0 -> corner 1 of the OSM footprint. */
export const CARILLON_YAW = Math.atan2(
  CARILLON_FOOTPRINT[1][0] - CARILLON_FOOTPRINT[0][0],
  CARILLON_FOOTPRINT[1][1] - CARILLON_FOOTPRINT[0][1],
)

export const CARILLON_HEIGHT = 27.55

/** Exclude the auto-generated rooftop HVAC box that sat on top of the old extrusion. */
export const CARILLON_DETAIL_EXCLUDES = ["roof_hvac_large|-81.50|997.29"] as const

/** Open plaza stand point northwest of the tower for framing the full height. */
export const CARILLON_SHOT = {
  x: -106.0,
  z: 970.5,
  yaw: Math.atan2(CARILLON_CENTRE[0] - -106.0, CARILLON_CENTRE[1] - 970.5),
  camDist: 9.5,
}

export type CarillonLayer = {
  group: THREE.Group
  windowMats: THREE.MeshStandardMaterial[]
  nightMats: NightMatEntry[]
  lampPoints: LampPoint[]
}

export function pointInCarillonFootprint(x: number, z: number): boolean {
  let inside = false
  for (let i = 0, j = CARILLON_FOOTPRINT.length - 1; i < CARILLON_FOOTPRINT.length; j = i++) {
    const [xi, zi] = CARILLON_FOOTPRINT[i]
    const [xj, zj] = CARILLON_FOOTPRINT[j]
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi || 1e-9) + xi) {
      inside = !inside
    }
  }
  return inside
}

function distSqToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax
  const vz = bz - az
  const lenSq = vx * vx + vz * vz
  if (lenSq < 1e-9) return (px - ax) * (px - ax) + (pz - az) * (pz - az)
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq))
  const cx = ax + t * vx
  const cz = az + t * vz
  return (px - cx) * (px - cx) + (pz - cz) * (pz - cz)
}

export function nearCarillonFootprint(x: number, z: number, margin = 0.85): boolean {
  if (pointInCarillonFootprint(x, z)) return true
  const mSq = margin * margin
  for (let i = 0; i < CARILLON_FOOTPRINT.length; i++) {
    const [ax, az] = CARILLON_FOOTPRINT[i]
    const [bx, bz] = CARILLON_FOOTPRINT[(i + 1) % CARILLON_FOOTPRINT.length]
    if (distSqToSegment(x, z, ax, az, bx, bz) <= mSq) return true
  }
  return false
}

/**
 * Remove the generic grey/glass OSM extrusion triangles for the Carillon footprint
 * from `buildings_merged` in `victoria_downtown_merged.glb`.
 */
export function cullCarillonBuilding(mapRoot: THREE.Object3D, nodeName = "buildings_merged"): number {
  const root = mapRoot.getObjectByName(nodeName)
  if (!root) return 0
  root.updateMatrixWorld()
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  let removed = 0
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh & {
      geometry: THREE.BufferGeometry & {
        index: { array: ArrayLike<number> } | null
      }
    }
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
      const drop = cy > -0.25 && cy < 29.0 && nearCarillonFootprint(cx, cz, 0.85)
      if (drop) removed++
      else keep.push(idx[t], idx[t + 1], idx[t + 2])
    }
    if (keep.length !== idx.length) {
      const Arr = pos.count > 65535 ? Uint32Array : Uint16Array
      geometry.setIndex(new THREE.BufferAttribute(new Arr(keep), 1))
    }
  })
  return removed
}

function makeConcreteTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null
  const canvas = document.createElement("canvas")
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext("2d")
  if (!ctx) return null
  ctx.fillStyle = "#e7e3d9"
  ctx.fillRect(0, 0, 256, 256)
  // Subtle architectural precast panel seams
  ctx.fillStyle = "rgba(155, 148, 134, 0.22)"
  for (let y = 0; y < 256; y += 64) {
    ctx.fillRect(0, y, 256, 2)
  }
  for (let i = 0; i < 900; i++) {
    const shade = 205 + ((i * 19) % 36)
    ctx.fillStyle = `rgba(${shade}, ${shade - 4}, ${shade - 10}, 0.12)`
    ctx.fillRect((i * 73) % 256, (i * 41) % 256, 2, 2)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function addBox(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  ry = 0,
  rx = 0,
  rz = 0,
  castShadow = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat)
  mesh.position.set(x, y, z)
  mesh.rotation.set(rx, ry, rz)
  mesh.castShadow = castShadow
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

function buildBellGeometry(): THREE.BufferGeometry {
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 0.34),
    new THREE.Vector2(0.11, 0.33),
    new THREE.Vector2(0.16, 0.24),
    new THREE.Vector2(0.18, 0.1),
    new THREE.Vector2(0.24, -0.06),
    new THREE.Vector2(0.32, -0.18),
    new THREE.Vector2(0.29, -0.2),
    new THREE.Vector2(0.2, -0.08),
    new THREE.Vector2(0.14, 0.12),
    new THREE.Vector2(0.001, 0.28),
  ]
  const geo = new THREE.LatheGeometry(profile, 12)
  geo.computeVertexNormals()
  return geo
}

/**
 * Hand-built procedural model of The Netherlands Centennial Carillon:
 * - 12 slender tapered off-white precast concrete perimeter columns (3 bays per face)
 * - Open-air lower shaft with mid-height tie collar and central spiral staircase
 * - Suspended playing cabin / clavier chamber with glowing recessed windows
 * - 6-row honeycomb louvred concrete belfry screen housing 24 tiered bronze bells
 * - Delicate crown parapet railing between protruding pier pinnacles
 */
export function createCarillonTower(): CarillonLayer {
  const group = new THREE.Group()
  const tower = new THREE.Group()
  tower.position.set(CARILLON_CENTRE[0], 0, CARILLON_CENTRE[1])
  tower.rotation.y = CARILLON_YAW
  group.add(tower)

  const windowMats: THREE.MeshStandardMaterial[] = []
  const nightMats: NightMatEntry[] = []
  const lampPoints: LampPoint[] = []

  const concreteTex = makeConcreteTexture()
  const concrete = new THREE.MeshStandardMaterial({
    map: concreteTex,
    color: "#ebe7dd",
    roughness: 0.78,
    metalness: 0.02,
  })
  const concreteShade = new THREE.MeshStandardMaterial({
    color: "#bcb5a6",
    roughness: 0.84,
    metalness: 0.02,
  })
  const darkRecess = new THREE.MeshStandardMaterial({
    color: "#393632",
    roughness: 0.9,
    metalness: 0.08,
  })
  const steel = new THREE.MeshStandardMaterial({
    color: "#43464a",
    roughness: 0.45,
    metalness: 0.65,
  })
  const bronzeFrame = new THREE.MeshStandardMaterial({
    color: "#5b5145",
    roughness: 0.5,
    metalness: 0.52,
  })
  const bellBronze = new THREE.MeshStandardMaterial({
    color: "#6d5638",
    roughness: 0.38,
    metalness: 0.72,
  })
  const bellPatina = new THREE.MeshStandardMaterial({
    color: "#526656",
    roughness: 0.52,
    metalness: 0.55,
  })
  const railGlass = new THREE.MeshStandardMaterial({
    color: "#cfe0e8",
    roughness: 0.14,
    metalness: 0.12,
    transparent: true,
    opacity: 0.35,
  })
  railGlass.depthWrite = false

  const cabinGlow = new THREE.MeshStandardMaterial({
    color: "#f7dfb6",
    emissive: "#ffc578",
    emissiveIntensity: 0.38,
    roughness: 0.55,
  })
  ;(cabinGlow as THREE.MeshStandardMaterial & { userData: Record<string, unknown> }).userData = { nightWindows: true }
  windowMats.push(cabinGlow)

  const cabinGlass = new THREE.MeshStandardMaterial({
    color: "#a8bbc4",
    roughness: 0.12,
    metalness: 0.25,
    transparent: true,
    opacity: 0.42,
    emissive: "#ffd596",
    emissiveIntensity: 0.12,
  })
  cabinGlass.depthWrite = false
  ;(cabinGlass as THREE.MeshStandardMaterial & { userData: Record<string, unknown> }).userData = { nightWindows: true }
  windowMats.push(cabinGlass)

  const uplightGlow = new THREE.MeshStandardMaterial({
    color: "#ffe6bd",
    emissive: "#ffc674",
    emissiveIntensity: 0.32,
    roughness: 0.3,
  })
  nightMats.push({ mat: uplightGlow, maxIntensity: 1.5 })

  const belfryAccent = new THREE.MeshStandardMaterial({
    color: "#ffd9a2",
    emissive: "#ffbe6b",
    emissiveIntensity: 0.2,
    roughness: 0.4,
  })
  nightMats.push({ mat: belfryAccent, maxIntensity: 1.2 })

  // 1. Stone plinth & concrete base
  addBox(tower, new THREE.BoxGeometry(5.26, 0.72, 5.26), concreteShade, 0, 0.2, 0)
  addBox(tower, new THREE.BoxGeometry(4.92, 0.18, 4.92), concrete, 0, 0.62, 0)

  // 2. 12 slender tapered precast concrete perimeter columns (4 corners + 2 intermediates per face)
  const half = 2.3
  const bayStop = 0.766
  const pierCoords: Array<[number, number, number, boolean]> = [
    // Corners
    [-half, -half, -Math.PI * 0.75, true],
    [half, -half, Math.PI * 0.75, true],
    [half, half, Math.PI * 0.25, true],
    [-half, half, -Math.PI * 0.25, true],
    // North face (-Z)
    [-bayStop, -half, Math.PI, false],
    [bayStop, -half, Math.PI, false],
    // South face (+Z)
    [-bayStop, half, 0, false],
    [bayStop, half, 0, false],
    // East face (+X)
    [half, -bayStop, Math.PI * 0.5, false],
    [half, bayStop, Math.PI * 0.5, false],
    // West face (-X)
    [-half, -bayStop, -Math.PI * 0.5, false],
    [-half, bayStop, -Math.PI * 0.5, false],
  ]

  // Shared tapered rib geometries: slender lower half + tapered upper half rising to pinnacle
  const cornerLowerGeo = new THREE.BoxGeometry(0.42, 10.6, 0.42)
  const cornerMidGeo = new THREE.BoxGeometry(0.36, 9.2, 0.36)
  const cornerTopGeo = new THREE.BoxGeometry(0.28, 7.6, 0.28)
  const midLowerGeo = new THREE.BoxGeometry(0.34, 10.6, 0.44)
  const midMidGeo = new THREE.BoxGeometry(0.29, 9.2, 0.38)
  const midTopGeo = new THREE.BoxGeometry(0.23, 7.6, 0.31)
  const finGeo = new THREE.CylinderGeometry(0.08, 0.16, 12.0, 4)
  const finUpperGeo = new THREE.CylinderGeometry(0.05, 0.14, 14.5, 4)

  for (const [px, pz, outYaw, isCorner] of pierCoords) {
    const colGroup = new THREE.Group()
    colGroup.position.set(px, 0, pz)
    colGroup.rotation.y = outYaw
    addBox(colGroup, isCorner ? cornerLowerGeo : midLowerGeo, concrete, 0, 5.8, 0)
    addBox(colGroup, isCorner ? cornerMidGeo : midMidGeo, concrete, 0, 15.6, 0)
    addBox(colGroup, isCorner ? cornerTopGeo : midTopGeo, concrete, 0, 23.75, 0)
    // Outward sculpted V-rib fin catching directional sunlight
    addBox(colGroup, finGeo, concrete, 0, 6.6, 0.22, Math.PI / 4)
    addBox(colGroup, finUpperGeo, concrete, 0, 19.6, 0.18, Math.PI / 4)
    tower.add(colGroup)
  }

  // 3. Mid-height structural tie collar beam (y = 7.8 m) + central open spiral staircase
  const beamSpanGeo = new THREE.BoxGeometry(4.78, 0.38, 0.36)
  for (const [bx, bz, ry] of [
    [0, -half, 0],
    [0, half, 0],
    [-half, 0, Math.PI / 2],
    [half, 0, Math.PI / 2],
  ] as [number, number, number][]) {
    addBox(tower, beamSpanGeo, concrete, bx, 7.85, bz, ry)
  }
  addBox(tower, new THREE.BoxGeometry(4.35, 0.28, 0.28), concreteShade, 0, 7.85, 0, 0)
  addBox(tower, new THREE.BoxGeometry(0.28, 0.28, 4.35), concreteShade, 0, 7.85, 0, 0)

  // Central spiral staircase rising inside the open shaft to the playing cabin floor
  addBox(tower, new THREE.CylinderGeometry(0.18, 0.21, 15.0, 10), steel, 0, 8.0, 0)
  const treadGeo = new THREE.BoxGeometry(0.78, 0.065, 0.24)
  const postGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.92, 5)
  const treadCount = 46
  for (let i = 0; i < treadCount; i++) {
    const angle = i * 0.54
    const y = 0.8 + i * 0.315
    const treadPivot = new THREE.Group()
    treadPivot.position.set(0, y, 0)
    treadPivot.rotation.y = angle
    addBox(treadPivot, treadGeo, steel, 0.48, 0, 0, 0, 0, 0, false)
    addBox(treadPivot, postGeo, bronzeFrame, 0.83, 0.46, 0, 0, 0, 0, false)
    tower.add(treadPivot)
  }

  // 4. Suspended playing cabin / clavier chamber (y = 15.0..20.2 m)
  addBox(tower, new THREE.BoxGeometry(4.02, 0.38, 4.02), concreteShade, 0, 14.95, 0)
  addBox(tower, new THREE.BoxGeometry(4.56, 0.54, 4.56), concrete, 0, 15.38, 0)
  addBox(tower, new THREE.BoxGeometry(3.48, 4.18, 3.48), cabinGlow, 0, 17.78, 0, 0, 0, 0, false)
  addBox(tower, new THREE.BoxGeometry(4.56, 0.4, 4.56), concrete, 0, 20.12, 0)

  const winFrameTopGeo = new THREE.BoxGeometry(1.22, 0.14, 0.18)
  const winMullionGeo = new THREE.BoxGeometry(0.08, 4.15, 0.16)
  const winGlassGeo = new THREE.PlaneGeometry(1.16, 3.92)
  const bayOffsets = [-bayStop * 2, 0, bayStop * 2]
  const faces: Array<[number, number, number]> = [
    [0, -1, Math.PI],
    [0, 1, 0],
    [1, 0, Math.PI * 0.5],
    [-1, 0, -Math.PI * 0.5],
  ]

  for (const [fx, fz, fYaw] of faces) {
    const faceGroup = new THREE.Group()
    faceGroup.position.set(fx * 1.98, 0, fz * 1.98)
    faceGroup.rotation.y = fYaw
    for (const bx of bayOffsets) {
      addBox(faceGroup, winFrameTopGeo, bronzeFrame, bx, 19.78, 0.04, 0, 0, 0, false)
      addBox(faceGroup, winFrameTopGeo, bronzeFrame, bx, 15.72, 0.04, 0, 0, 0, false)
      addBox(faceGroup, winMullionGeo, bronzeFrame, bx - 0.56, 17.75, 0.04, 0, 0, 0, false)
      addBox(faceGroup, winMullionGeo, bronzeFrame, bx + 0.56, 17.75, 0.04, 0, 0, 0, false)
      addBox(faceGroup, winMullionGeo, bronzeFrame, bx, 17.75, 0.04, 0, 0, 0, false)
      const gMesh = new THREE.Mesh(winGlassGeo, cabinGlass)
      gMesh.position.set(bx, 17.75, 0.08)
      faceGroup.add(gMesh)
    }
    tower.add(faceGroup)
  }

  // 5. Upper belfry: 6-row honeycomb acoustic louvre screen + 24 tiered bronze bells
  const rowCount = 6
  const rowStart = 20.68
  const rowStep = 1.0
  const hoodGeo = new THREE.BoxGeometry(1.36, 0.22, 0.72)
  const baffleBackGeo = new THREE.BoxGeometry(1.32, 0.66, 0.24)
  const cheekGeo = new THREE.BoxGeometry(0.14, 0.96, 0.64)

  for (const [fx, fz, fYaw] of faces) {
    const belfryFace = new THREE.Group()
    belfryFace.position.set(fx * (half - 0.14), 0, fz * (half - 0.14))
    belfryFace.rotation.y = fYaw
    for (let r = 0; r < rowCount; r++) {
      const y = rowStart + r * rowStep
      for (const bx of bayOffsets) {
        // Sloped concrete hood projecting outward creating the deep honeycomb shadow pockets
        addBox(belfryFace, hoodGeo, concrete, bx, y + 0.26, 0.08, 0, 0.34, 0)
        // Lower shaded concrete sill slab inside the cell
        addBox(belfryFace, hoodGeo, concreteShade, bx, y - 0.28, -0.02, 0, 0.12, 0, false)
        // Side cheek ribs closing each honeycomb cell
        addBox(belfryFace, cheekGeo, concreteShade, bx - 0.63, y, -0.04, 0, 0, 0, false)
        addBox(belfryFace, cheekGeo, concreteShade, bx + 0.63, y, -0.04, 0, 0, 0, false)
        // Deep dark shadow recess behind every cell
        addBox(belfryFace, baffleBackGeo, darkRecess, bx, y - 0.02, -0.26, 0, 0, 0, false)
      }
    }
    tower.add(belfryFace)
  }

  // Tiered bronze carillon bells mounted on dark steel beams inside the belfry
  const bellGeo = buildBellGeometry()
  const beamGeo = new THREE.BoxGeometry(3.55, 0.16, 0.16)
  for (const tierY of [21.35, 23.15, 24.9]) {
    addBox(tower, beamGeo, steel, 0, tierY, -0.75, 0, 0, 0, false)
    addBox(tower, beamGeo, steel, 0, tierY, 0.75, 0, 0, 0, false)
  }
  // 4 bass bells (lower tier)
  for (const [bx, bz] of [
    [-0.78, -0.75],
    [0.78, -0.75],
    [-0.78, 0.75],
    [0.78, 0.75],
  ] as [number, number][]) {
    const bell = new THREE.Mesh(bellGeo, bellBronze)
    bell.position.set(bx, 20.95, bz)
    bell.scale.set(1.35, 1.35, 1.35)
    tower.add(bell)
  }
  // 8 medium bells (middle tier)
  for (let i = 0; i < 4; i++) {
    for (const bz of [-0.75, 0.75]) {
      const bell = new THREE.Mesh(bellGeo, i % 2 === 0 ? bellBronze : bellPatina)
      bell.position.set(-1.12 + i * 0.75, 22.8, bz)
      bell.scale.set(0.9, 0.9, 0.9)
      tower.add(bell)
    }
  }
  // 12 treble bells (upper tier)
  for (let i = 0; i < 6; i++) {
    for (const bz of [-0.75, 0.75]) {
      const bell = new THREE.Mesh(bellGeo, bellPatina)
      bell.position.set(-1.2 + i * 0.48, 24.6, bz)
      bell.scale.set(0.62, 0.62, 0.62)
      tower.add(bell)
    }
  }

  // Subtle warm accent strip inside the belfry for dusk/night illumination
  addBox(tower, new THREE.CylinderGeometry(0.9, 0.9, 0.14, 10), belfryAccent, 0, 21.05, 0, 0, 0, 0, false)

  // 6. Crown slab + delicate rooftop parapet rail between the protruding pier pinnacles
  addBox(tower, new THREE.BoxGeometry(4.78, 0.34, 4.78), concrete, 0, 26.55, 0)
  const railGeo = new THREE.PlaneGeometry(4.55, 0.62)
  const topBarGeo = new THREE.BoxGeometry(4.62, 0.06, 0.06)
  for (const [rx, rz, ry] of [
    [0, -half, Math.PI],
    [0, half, 0],
    [half, 0, Math.PI * 0.5],
    [-half, 0, -Math.PI * 0.5],
  ] as [number, number, number][]) {
    const pane = new THREE.Mesh(railGeo, railGlass)
    pane.position.set(rx, 27.0, rz)
    pane.rotation.y = ry
    tower.add(pane)
    addBox(tower, topBarGeo, steel, rx, 27.32, rz, ry, 0, 0, false)
  }

  // 7. Architectural base uplights & candidate PointLight pool entries
  const fixtureGeo = new THREE.CylinderGeometry(0.14, 0.18, 0.1, 8)
  const localCorners: [number, number][] = [
    [-2.0, -2.0],
    [2.0, -2.0],
    [2.0, 2.0],
    [-2.0, 2.0],
  ]
  const sinY = Math.sin(CARILLON_YAW)
  const cosY = Math.cos(CARILLON_YAW)
  for (const [lx, lz] of localCorners) {
    addBox(tower, fixtureGeo, uplightGlow, lx, 0.74, lz, 0, 0, 0, false)
    const wx = CARILLON_CENTRE[0] + lx * cosY + lz * sinY
    const wz = CARILLON_CENTRE[1] - lx * sinY + lz * cosY
    lampPoints.push({ x: wx, y: 1.6, z: wz, color: "#ffc982" })
  }
  lampPoints.push({ x: CARILLON_CENTRE[0], y: 18.0, z: CARILLON_CENTRE[1], color: "#ffcb88" })

  return { group, windowMats, nightMats, lampPoints }
}

export function loadCarillonTower(opts: {
  cityGroup: THREE.Group
  windowMats: THREE.MeshStandardMaterial[]
  onPropsAttach: (attach: (ctrl: { addNightMats: (mats: NightMatEntry[]) => void; addLampPoints: (pts: LampPoint[]) => void }) => void) => void
  onWindowsUpdated?: () => void
}): CarillonLayer {
  const layer = createCarillonTower()
  for (const mat of layer.windowMats) {
    mat.emissive.setRGB(1, 0.8, 0.52)
    if (!opts.windowMats.includes(mat)) opts.windowMats.push(mat)
  }
  opts.cityGroup.add(layer.group)
  opts.onPropsAttach((ctrl) => {
    ctrl.addNightMats(layer.nightMats)
    ctrl.addLampPoints(layer.lampPoints)
  })
  queueMicrotask(() => opts.onWindowsUpdated?.())
  return layer
}
