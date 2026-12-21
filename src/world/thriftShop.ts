import * as THREE from "three"
import type { LampPoint, NightMatEntry } from "./streetProps"

/** OSM way for 1810 Store Street, the downtown thrift shop footprint. */
export const THRIFT_OSM_ID = "w95049935"

/**
 * Outer ring from map_data.json. three.js metres, +X east, +Z south.
 * Store Street is the east edge; Herald Street is the north edge.
 */
export const THRIFT_FOOTPRINT: [number, number][] = [
  [-187.25, -150.09],
  [-185.7, -94.26],
  [-188.51, -90.91],
  [-253.49, -89.11],
  [-255.11, -148.21],
]

export const THRIFT_WALL_HEIGHT = 5.55
export const THRIFT_PARAPET_HEIGHT = 6.22
export const THRIFT_BASE_Y = -0.15

/** Sidewalk stand point just outside the Store Street doors. */
export const THRIFT_ENTRANCE = { x: -184.52, z: -122.18 }

/** Across Store Street, looking west at the shop front, matching the grey-wall view. */
export const THRIFT_STREET_SHOT = {
  x: -164.4,
  z: -122.2,
  yaw: -Math.PI / 2,
  camDist: 9.2,
}

export const THRIFT_DETAIL_EXCLUDES = ["roof_vents|-232.91|-115.14"] as const

export const THRIFT_SIGN_TEXT = {
  fascia: "STORE ST. THRIFT",
  shop: "THRIFT SHOP",
  donations: "DONATIONS",
  hours: "OPEN DAILY",
} as const

type EdgeFrame = {
  ax: number
  az: number
  bx: number
  bz: number
  length: number
  tx: number
  tz: number
  nx: number
  nz: number
  yaw: number
}

export type ThriftShopLayer = {
  group: THREE.Group
  windowMats: THREE.MeshStandardMaterial[]
  signMats: THREE.MeshStandardMaterial[]
  nightMats: NightMatEntry[]
  lampPoints: LampPoint[]
}

function centroidOf(ring: [number, number][]): [number, number] {
  let x = 0
  let z = 0
  for (const [px, pz] of ring) {
    x += px
    z += pz
  }
  return [x / ring.length, z / ring.length]
}

export function pointInThriftFootprint(x: number, z: number, ring: [number, number][] = THRIFT_FOOTPRINT): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i]
    const [xj, zj] = ring[j]
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi || 1e-9) + xi) inside = !inside
  }
  return inside
}

function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax
  const vz = bz - az
  const lenSq = vx * vx + vz * vz
  if (lenSq < 1e-9) return Math.hypot(px - ax, pz - az)
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq))
  return Math.hypot(px - (ax + t * vx), pz - (az + t * vz))
}

export function nearThriftFootprint(x: number, z: number, pad = 0.85): boolean {
  if (pointInThriftFootprint(x, z)) return true
  for (let i = 0; i < THRIFT_FOOTPRINT.length; i++) {
    const [ax, az] = THRIFT_FOOTPRINT[i]
    const [bx, bz] = THRIFT_FOOTPRINT[(i + 1) % THRIFT_FOOTPRINT.length]
    if (distToSegment(x, z, ax, az, bx, bz) <= pad) return true
  }
  return false
}

function edgeFrame(ring: [number, number][], index: number, centre: [number, number]): EdgeFrame {
  const [ax, az] = ring[index]
  const [bx, bz] = ring[(index + 1) % ring.length]
  const dx = bx - ax
  const dz = bz - az
  const length = Math.hypot(dx, dz) || 1
  const tx = dx / length
  const tz = dz / length
  let nx = tz
  let nz = -tx
  const mx = (ax + bx) * 0.5
  const mz = (az + bz) * 0.5
  if ((mx + nx - centre[0]) ** 2 + (mz + nz - centre[1]) ** 2 < (mx - nx - centre[0]) ** 2 + (mz - nz - centre[1]) ** 2) {
    nx = -nx
    nz = -nz
  }
  return { ax, az, bx, bz, length, tx, tz, nx, nz, yaw: Math.atan2(nx, nz) }
}

function pointOnEdge(edge: EdgeFrame, along: number, outward: number, y: number): THREE.Vector3 {
  return new THREE.Vector3(edge.ax + edge.tx * along + edge.nx * outward, y, edge.az + edge.tz * along + edge.nz * outward)
}

function makeCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("Canvas is unavailable")
  draw(ctx, width, height)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  texture.needsUpdate = true
  return texture
}

function signTexture(text: string, bg: string, fg: string, accent: string): THREE.CanvasTexture {
  return makeCanvasTexture(1024, 256, (ctx, w, h) => {
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = accent
    ctx.fillRect(0, 0, w, 18)
    ctx.fillRect(0, h - 18, w, 18)
    ctx.strokeStyle = fg
    ctx.lineWidth = 10
    ctx.strokeRect(16, 16, w - 32, h - 32)
    ctx.fillStyle = fg
    ctx.font = "700 92px Georgia, 'Iowan Old Style', serif"
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.fillText(text, w / 2, h / 2 + 4)
  })
}

function stuccoTexture(base: string, band: string): THREE.CanvasTexture {
  return makeCanvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = base
    ctx.fillRect(0, 0, w, h)
    for (let y = 0; y < h; y += 64) {
      ctx.fillStyle = band
      ctx.fillRect(0, y, w, 10)
    }
    for (let i = 0; i < 1800; i++) {
      const shade = 180 + ((i * 17) % 50)
      ctx.fillStyle = `rgba(${shade},${shade - 8},${shade - 18},0.08)`
      ctx.fillRect((i * 73) % w, (i * 41) % h, 2, 2)
    }
  })
}

function brickTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = "#6d4034"
    ctx.fillRect(0, 0, w, h)
    const rows = 16
    const rh = h / rows
    for (let row = 0; row < rows; row++) {
      const offset = row % 2 ? 24 : 0
      for (let x = -48; x < w; x += 48) {
        const tone = 118 + ((row * 13 + x) % 28)
        ctx.fillStyle = `rgb(${tone + 28}, ${tone - 8}, ${tone - 18})`
        ctx.fillRect(x + offset + 2, row * rh + 2, 44, rh - 4)
      }
    }
  })
}

function stripeAwningTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    for (let x = 0; x < w; x += 32) {
      ctx.fillStyle = x % 64 === 0 ? "#1f6b4a" : "#f0d7a4"
      ctx.fillRect(x, 0, 32, h)
    }
    ctx.fillStyle = "rgba(40, 24, 16, 0.12)"
    ctx.fillRect(0, h - 18, w, 18)
  })
}

function addMesh(
  group: THREE.Group,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  yaw = 0,
  castShadow = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(x, y, z)
  mesh.rotation.y = yaw
  mesh.castShadow = castShadow
  mesh.receiveShadow = true
  group.add(mesh)
  return mesh
}

function addBox(
  group: THREE.Group,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  yaw = 0,
  castShadow = true,
): THREE.Mesh {
  return addMesh(group, new THREE.BoxGeometry(sx, sy, sz), material, x, y, z, yaw, castShadow)
}

function addOrientedBox(
  group: THREE.Group,
  material: THREE.Material,
  edge: EdgeFrame,
  along: number,
  outward: number,
  y: number,
  alongSize: number,
  height: number,
  depth: number,
): THREE.Mesh {
  const p = pointOnEdge(edge, along, outward, y)
  const mesh = addBox(group, material, p.x, p.y, p.z, alongSize, height, depth, edge.yaw)
  return mesh
}

function extrudeRing(ring: [number, number][], height: number, y0: number): THREE.BufferGeometry {
  const shape = new THREE.Shape()
  shape.moveTo(ring[0][0], -ring[0][1])
  for (let i = 1; i < ring.length; i++) shape.lineTo(ring[i][0], -ring[i][1])
  shape.closePath()
  const geom = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false })
  geom.rotateX(-Math.PI / 2)
  geom.translate(0, y0, 0)
  return geom
}

function insetRing(ring: [number, number][], dist: number): [number, number][] {
  const [cx, cz] = centroidOf(ring)
  return ring.map(([x, z]) => {
    const dx = x - cx
    const dz = z - cz
    const len = Math.hypot(dx, dz) || 1
    return [x - (dx / len) * dist, z - (dz / len) * dist] as [number, number]
  })
}

function addMannequin(group: THREE.Group, x: number, y: number, z: number, yaw: number, cloth: THREE.Material, skin: THREE.Material): void {
  addBox(group, cloth, x, y + 0.72, z, 0.38, 0.92, 0.22, yaw, false)
  addMesh(group, new THREE.SphereGeometry(0.13, 8, 6), skin, x, y + 1.28, z, yaw, false)
  addBox(group, cloth, x, y + 0.22, z, 0.16, 0.42, 0.16, yaw, false)
}

function addRack(group: THREE.Group, x: number, y: number, z: number, yaw: number, metal: THREE.Material, garments: THREE.Material[]): void {
  addBox(group, metal, x, y + 1.15, z, 1.35, 0.04, 0.04, yaw, false)
  addBox(group, metal, x - Math.cos(yaw) * 0.62, y + 0.58, z + Math.sin(yaw) * 0.62, 0.04, 1.15, 0.04, yaw, false)
  addBox(group, metal, x + Math.cos(yaw) * 0.62, y + 0.58, z - Math.sin(yaw) * 0.62, 0.04, 1.15, 0.04, yaw, false)
  garments.forEach((mat, i) => {
    const ox = (i - 1.5) * 0.22
    addBox(group, mat, x + Math.cos(yaw) * ox, y + 0.78, z - Math.sin(yaw) * ox, 0.16, 0.62, 0.08, yaw, false)
  })
}

function addSconce(
  group: THREE.Group,
  edge: EdgeFrame,
  along: number,
  y: number,
  metal: THREE.Material,
  glow: THREE.Material,
  lamps: LampPoint[],
): void {
  const arm = pointOnEdge(edge, along, 0.18, y)
  addOrientedBox(group, metal, edge, along, 0.12, y, 0.12, 0.28, 0.16)
  const bulb = pointOnEdge(edge, along, 0.28, y - 0.08)
  addMesh(group, new THREE.SphereGeometry(0.08, 8, 6), glow, bulb.x, bulb.y, bulb.z, 0, false)
  lamps.push({ x: arm.x + edge.nx * 0.35, y: y - 0.05, z: arm.z + edge.nz * 0.35, color: "#ffc27a" })
}

type Opening = { along: number; width: number; y0: number; y1: number }

function addFrame(
  group: THREE.Group,
  material: THREE.Material,
  edge: EdgeFrame,
  along: number,
  y: number,
  width: number,
  height: number,
  outward = 0.14,
): void {
  const bar = 0.1
  addOrientedBox(group, material, edge, along - width * 0.5, outward, y, bar, height, 0.1)
  addOrientedBox(group, material, edge, along + width * 0.5, outward, y, bar, height, 0.1)
  addOrientedBox(group, material, edge, along, outward, y + height * 0.5, width, bar, 0.1)
  addOrientedBox(group, material, edge, along, outward, y - height * 0.5, width, bar, 0.1)
}

function addWallSpan(
  group: THREE.Group,
  material: THREE.Material,
  edge: EdgeFrame,
  along0: number,
  along1: number,
  y0: number,
  y1: number,
  outward = 0.04,
  depth = 0.18,
): void {
  const width = along1 - along0
  const height = y1 - y0
  if (width < 0.08 || height < 0.08) return
  addOrientedBox(group, material, edge, (along0 + along1) * 0.5, outward, (y0 + y1) * 0.5, width, height, depth)
}

function dressStreetFace(
  group: THREE.Group,
  edge: EdgeFrame,
  mats: {
    stucco: THREE.Material
    brick: THREE.Material
    trim: THREE.Material
    dark: THREE.Material
    glass: THREE.Material
    interior: THREE.Material
    metal: THREE.Material
    glow: THREE.Material
    awning: THREE.Material
    door: THREE.Material
    garments: THREE.Material[]
    skin: THREE.Material
  },
  opts: {
    windows: number
    entranceAlong?: number
    donationAlong?: number
    fascia?: THREE.Material
    shopSign?: THREE.Material
    donationSign?: THREE.Material
  },
  lamps: LampPoint[],
): void {
  const wallTop = THRIFT_WALL_HEIGHT
  const openings: Opening[] = []
  const windowAlongs: number[] = []
  const usable = edge.length - 3.2
  const bay = usable / Math.max(1, opts.windows)
  for (let i = 0; i < opts.windows; i++) {
    const along = 1.6 + bay * (i + 0.5)
    if (opts.entranceAlong !== undefined && Math.abs(along - opts.entranceAlong) < 2.5) continue
    if (opts.donationAlong !== undefined && Math.abs(along - opts.donationAlong) < 2.7) continue
    windowAlongs.push(along)
    openings.push({ along, width: 3.15, y0: 0.52, y1: 3.08 })
  }
  if (opts.entranceAlong !== undefined) openings.push({ along: opts.entranceAlong, width: 3.2, y0: 0.02, y1: 2.92 })
  if (opts.donationAlong !== undefined) openings.push({ along: opts.donationAlong, width: 3.5, y0: 0.02, y1: 2.72 })
  openings.sort((a, b) => a.along - b.along)

  addOrientedBox(group, mats.trim, edge, edge.length * 0.5, 0.12, THRIFT_WALL_HEIGHT + 0.08, edge.length + 0.18, 0.22, 0.28)
  addOrientedBox(group, mats.trim, edge, edge.length * 0.5, 0.16, THRIFT_PARAPET_HEIGHT - 0.08, edge.length + 0.28, 0.18, 0.34)
  addWallSpan(group, mats.stucco, edge, 0, edge.length, 3.18, wallTop)
  addWallSpan(group, mats.stucco, edge, 0, edge.length, wallTop, THRIFT_PARAPET_HEIGHT, 0.06, 0.2)

  let cursor = 0
  for (const opening of openings) {
    const left = opening.along - opening.width * 0.5
    const right = opening.along + opening.width * 0.5
    addWallSpan(group, mats.brick, edge, cursor, left, THRIFT_BASE_Y, 0.86)
    addWallSpan(group, mats.stucco, edge, cursor, left, 0.86, 3.18)
    addWallSpan(group, mats.stucco, edge, left, right, opening.y1, 3.18)
    if (opening.y0 > 0.08) addWallSpan(group, mats.brick, edge, left, right, THRIFT_BASE_Y, opening.y0)
    cursor = right
  }
  addWallSpan(group, mats.brick, edge, cursor, edge.length, THRIFT_BASE_Y, 0.86)
  addWallSpan(group, mats.stucco, edge, cursor, edge.length, 0.86, 3.18)

  const pilasterCount = Math.max(3, Math.round(edge.length / 7.2))
  for (let i = 0; i <= pilasterCount; i++) {
    const along = (edge.length * i) / pilasterCount
    addOrientedBox(group, mats.brick, edge, along, 0.14, THRIFT_BASE_Y + (wallTop - THRIFT_BASE_Y) * 0.5, 0.42, wallTop - THRIFT_BASE_Y + 0.1, 0.28)
  }

  windowAlongs.forEach((along, i) => {
    addFrame(group, mats.dark, edge, along, 1.8, 3.12, 2.52, 0.14)
    addOrientedBox(group, mats.interior, edge, along, -0.42, 1.8, 2.9, 2.3, 0.04)
    addOrientedBox(group, mats.glass, edge, along, 0.1, 1.8, 2.95, 2.34, 0.02)
    addOrientedBox(group, mats.trim, edge, along, 0.18, 3.14, 3.28, 0.12, 0.16)
    const interior = pointOnEdge(edge, along, -0.28, 0)
    if (i % 2 === 0) {
      addMannequin(group, interior.x, 0.12, interior.z, edge.yaw, mats.garments[i % mats.garments.length], mats.skin)
    } else {
      addRack(group, interior.x, 0.12, interior.z, edge.yaw, mats.metal, mats.garments)
    }
    addSconce(group, edge, along - 1.7, 3.35, mats.metal, mats.glow, lamps)
  })

  if (opts.entranceAlong !== undefined) {
    const along = opts.entranceAlong
    addFrame(group, mats.dark, edge, along, 1.4, 3.05, 2.7, 0.14)
    addOrientedBox(group, mats.door, edge, along - 0.62, 0.16, 1.28, 1.15, 2.45, 0.05)
    addOrientedBox(group, mats.door, edge, along + 0.62, 0.16, 1.28, 1.15, 2.45, 0.05)
    addOrientedBox(group, mats.metal, edge, along, 0.24, 1.28, 0.08, 2.45, 0.08)
    addOrientedBox(group, mats.glass, edge, along, 0.18, 2.72, 2.7, 0.42, 0.05)
    addOrientedBox(group, mats.awning, edge, along, 1.15, 2.92, 4.6, 0.16, 2.1)
    for (let stripe = -5; stripe <= 5; stripe++) {
      const stripeMat = stripe % 2 === 0 ? mats.awning : mats.trim
      addOrientedBox(group, stripeMat, edge, along + stripe * 0.4, 1.18, 2.96, 0.38, 0.1, 2.05)
    }
    addOrientedBox(group, mats.trim, edge, along, 1.95, 2.78, 4.5, 0.18, 0.12)
    addOrientedBox(group, mats.glow, edge, along, 0.85, 2.82, 3.6, 0.05, 1.4)
    if (opts.shopSign) addOrientedBox(group, opts.shopSign, edge, along, 0.26, 3.55, 3.4, 0.55, 0.08)
    addSconce(group, edge, along - 1.85, 2.7, mats.metal, mats.glow, lamps)
    addSconce(group, edge, along + 1.85, 2.7, mats.metal, mats.glow, lamps)
  }

  if (opts.donationAlong !== undefined) {
    const along = opts.donationAlong
    addOrientedBox(group, mats.interior, edge, along, -0.55, 1.4, 3.1, 2.5, 0.08)
    addFrame(group, mats.dark, edge, along, 1.4, 3.2, 2.55, 0.14)
    addOrientedBox(group, mats.metal, edge, along, 0.08, 1.05, 2.05, 1.55, 0.12)
    addOrientedBox(group, mats.dark, edge, along, 0.16, 1.55, 1.5, 0.18, 0.06)
    addOrientedBox(group, mats.awning, edge, along, 0.85, 2.85, 3.6, 0.1, 1.5)
    if (opts.donationSign) addOrientedBox(group, opts.donationSign, edge, along, 0.26, 3.15, 2.6, 0.48, 0.08)
    addSconce(group, edge, along, 2.55, mats.metal, mats.glow, lamps)
  }

  if (opts.fascia) {
    addOrientedBox(group, opts.fascia, edge, edge.length * 0.5, 0.28, 4.55, Math.min(12.5, edge.length * 0.42), 1.05, 0.1)
  }
}

/**
 * Hide the blank v2 map extrusion for the thrift shop footprint.
 * Sidewalks stay untouched; only `buildings_merged` triangles are removed.
 */
export function cullThriftShopBuilding(mapRoot: THREE.Object3D, nodeName = "buildings_merged"): number {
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
      const drop = cy > -0.25 && cy < 4.2 && nearThriftFootprint(cx, cz, 0.7)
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

export function createThriftShop(): ThriftShopLayer {
  const group = new THREE.Group()
  const windowMats: THREE.MeshStandardMaterial[] = []
  const signMats: THREE.MeshStandardMaterial[] = []
  const nightMats: NightMatEntry[] = []
  const lampPoints: LampPoint[] = []

  const stuccoMap = stuccoTexture("#d8c7ad", "#cbb79a")
  stuccoMap.wrapS = THREE.RepeatWrapping
  stuccoMap.wrapT = THREE.RepeatWrapping
  const brickMap = brickTexture()
  brickMap.wrapS = THREE.RepeatWrapping
  brickMap.wrapT = THREE.RepeatWrapping
  const awningMap = stripeAwningTexture()
  awningMap.wrapS = THREE.RepeatWrapping
  awningMap.wrapT = THREE.RepeatWrapping

  const stucco = new THREE.MeshStandardMaterial({ map: stuccoMap, color: "#e6d3b8", roughness: 0.86, metalness: 0.02 })
  const brick = new THREE.MeshStandardMaterial({ map: brickMap, color: "#b56a52", roughness: 0.82, metalness: 0.03 })
  const trim = new THREE.MeshStandardMaterial({ color: "#efe4cf", roughness: 0.62, metalness: 0.04 })
  const dark = new THREE.MeshStandardMaterial({ color: "#2b3136", roughness: 0.55, metalness: 0.18 })
  const metal = new THREE.MeshStandardMaterial({ color: "#6d655c", roughness: 0.38, metalness: 0.55 })
  const roof = new THREE.MeshStandardMaterial({ color: "#5c6166", roughness: 0.9, metalness: 0.04 })
  const interior = new THREE.MeshStandardMaterial({
    color: "#f6d7a4",
    emissive: "#ffb15a",
    emissiveIntensity: 0.42,
    roughness: 0.62,
  })
  ;(interior as THREE.MeshStandardMaterial & { userData: Record<string, unknown> }).userData = { nightWindows: true }
  windowMats.push(interior)

  const glass = new THREE.MeshStandardMaterial({
    color: "#d7e4ea",
    roughness: 0.08,
    metalness: 0.08,
    transparent: true,
    opacity: 0.05,
    emissive: "#ffc98a",
    emissiveIntensity: 0.12,
  })
  glass.depthWrite = false
  ;(glass as THREE.MeshStandardMaterial & { userData: Record<string, unknown> }).userData = { nightWindows: true }
  windowMats.push(glass)

  const door = new THREE.MeshStandardMaterial({
    color: "#c5d7de",
    roughness: 0.1,
    metalness: 0.12,
    transparent: true,
    opacity: 0.28,
    emissive: "#ffd7a0",
    emissiveIntensity: 0.16,
  })
  ;(door as THREE.MeshStandardMaterial & { userData: Record<string, unknown> }).userData = { nightWindows: true }
  windowMats.push(door)

  const glow = new THREE.MeshStandardMaterial({
    color: "#ffe1b0",
    emissive: "#ffbf73",
    emissiveIntensity: 0.4,
    roughness: 0.35,
  })
  nightMats.push({ mat: glow, maxIntensity: 1.55 })

  const awning = new THREE.MeshStandardMaterial({ map: awningMap, color: "#2f7a52", roughness: 0.7, metalness: 0.02 })
  const skin = new THREE.MeshStandardMaterial({ color: "#d7b39a", roughness: 0.7 })
  const garments = [
    new THREE.MeshStandardMaterial({ color: "#7a3d4a", roughness: 0.8 }),
    new THREE.MeshStandardMaterial({ color: "#2f4d6b", roughness: 0.8 }),
    new THREE.MeshStandardMaterial({ color: "#c4a46a", roughness: 0.8 }),
    new THREE.MeshStandardMaterial({ color: "#3f6a4e", roughness: 0.8 }),
  ]

  const fasciaMap = signTexture(THRIFT_SIGN_TEXT.fascia, "#1f3d34", "#f6e7c4", "#d7a441")
  const shopMap = signTexture(THRIFT_SIGN_TEXT.shop, "#7a2f2a", "#f8ecd2", "#e0b15a")
  const donationMap = signTexture(THRIFT_SIGN_TEXT.donations, "#23485a", "#f4e6c8", "#7eb0c4")
  const hoursMap = signTexture(THRIFT_SIGN_TEXT.hours, "#2c3338", "#f0d7a4", "#c9843a")

  const makeSignMat = (map: THREE.CanvasTexture): THREE.MeshStandardMaterial => {
    const mat = new THREE.MeshStandardMaterial({
      map,
      emissive: "#ffffff",
      emissiveMap: map,
      emissiveIntensity: 0.12,
      roughness: 0.45,
    })
    signMats.push(mat)
    nightMats.push({ mat, maxIntensity: 1.35 })
    return mat
  }
  const fasciaMat = makeSignMat(fasciaMap)
  const shopMat = makeSignMat(shopMap)
  const donationMat = makeSignMat(donationMap)
  const hoursMat = makeSignMat(hoursMap)

  const centre = centroidOf(THRIFT_FOOTPRINT)
  const core = insetRing(THRIFT_FOOTPRINT, 1.15)
  const coreMesh = new THREE.Mesh(extrudeRing(core, THRIFT_WALL_HEIGHT - THRIFT_BASE_Y - 0.08, THRIFT_BASE_Y), interior)
  coreMesh.castShadow = true
  coreMesh.receiveShadow = true
  group.add(coreMesh)

  const roofMesh = new THREE.Mesh(extrudeRing(THRIFT_FOOTPRINT, 0.16, THRIFT_WALL_HEIGHT), roof)
  roofMesh.castShadow = true
  roofMesh.receiveShadow = true
  group.add(roofMesh)

  const edges = THRIFT_FOOTPRINT.map((_, i) => edgeFrame(THRIFT_FOOTPRINT, i, centre))
  const storeSt = edges[0]
  const northCut = edges[1]
  const herald = edges[2]
  const west = edges[3]
  const south = edges[4]

  const shared = { stucco, brick, trim, dark, glass, interior, metal, glow, awning, door, garments, skin }

  dressStreetFace(group, storeSt, shared, {
    windows: 8,
    entranceAlong: storeSt.length * 0.5,
    donationAlong: storeSt.length * 0.16,
    fascia: fasciaMat,
    shopSign: shopMat,
    donationSign: donationMat,
  }, lampPoints)

  dressStreetFace(group, herald, shared, {
    windows: 8,
    entranceAlong: herald.length * 0.5,
    fascia: fasciaMat,
    shopSign: hoursMat,
  }, lampPoints)

  dressStreetFace(group, south, shared, { windows: 7 }, lampPoints)
  dressStreetFace(group, west, shared, {
    windows: 4,
    donationAlong: west.length * 0.35,
    donationSign: donationMat,
  }, lampPoints)
  dressStreetFace(group, northCut, shared, { windows: 1 }, lampPoints)

  const hvac = pointOnEdge(south, south.length * 0.42, -8.5, THRIFT_WALL_HEIGHT + 0.55)
  addBox(group, metal, hvac.x, hvac.y, hvac.z, 2.4, 0.9, 1.6, 0)
  addBox(group, dark, hvac.x + 3.2, THRIFT_WALL_HEIGHT + 0.38, hvac.z - 2.4, 1.1, 0.55, 1.1, 0)

  return { group, windowMats, signMats, nightMats, lampPoints }
}

export function loadThriftShop(opts: {
  cityGroup: THREE.Group
  windowMats: THREE.MeshStandardMaterial[]
  signMats: THREE.MeshStandardMaterial[]
  onPropsAttach: (attach: (ctrl: { addNightMats: (mats: NightMatEntry[]) => void; addLampPoints: (pts: LampPoint[]) => void }) => void) => void
  onWindowsUpdated?: () => void
}): ThriftShopLayer {
  const layer = createThriftShop()
  for (const mat of layer.windowMats) {
    mat.emissive.setRGB(1, 0.78, 0.48)
    if (!opts.windowMats.includes(mat)) opts.windowMats.push(mat)
  }
  for (const mat of layer.signMats) {
    if (!opts.signMats.includes(mat)) opts.signMats.push(mat)
  }
  opts.cityGroup.add(layer.group)
  opts.onPropsAttach((ctrl) => {
    ctrl.addNightMats(layer.nightMats)
    ctrl.addLampPoints(layer.lampPoints)
  })
  queueMicrotask(() => opts.onWindowsUpdated?.())
  return layer
}
