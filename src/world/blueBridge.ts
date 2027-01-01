import * as THREE from "three"
import type { LampPoint, NightMatEntry } from "./streetProps"

/**
 * New 2018 Johnson Street Bridge ("Blue Bridge") in downtown Victoria BC.
 * Matches the real single-leaf rolling-bascule drawbridge along OSM `way/575705020`:
 * - Twin sculpted satin-white steel rolling-ring trusses with tapered curved upper
 *   chords and graduated angled Warren-truss web struts (zero overhead crossbeams).
 * - Vivid electric-blue LED architectural uplighting glowing inside the truss webs
 *   and rolling rings at dusk and night.
 * - Cantilevered outer pedestrian promenade and cycle track with cable railings,
 *   plus the cantilevered zinc-silver & tinted-glass operator control house.
 *
 * Pure procedural geometry and shared materials (zero external textures) so
 * iPhone Safari GPU memory stays flat.
 */
export const BLUE_BRIDGE_EAST: [number, number] = [-289.32, 105.75]
export const BLUE_BRIDGE_WEST: [number, number] = [-380.23, 124.0]
export const BLUE_BRIDGE_CENTRE: [number, number] = [
  (BLUE_BRIDGE_EAST[0] + BLUE_BRIDGE_WEST[0]) * 0.5,
  (BLUE_BRIDGE_EAST[1] + BLUE_BRIDGE_WEST[1]) * 0.5,
]
export const BLUE_BRIDGE_LENGTH = Math.hypot(
  BLUE_BRIDGE_EAST[0] - BLUE_BRIDGE_WEST[0],
  BLUE_BRIDGE_EAST[1] - BLUE_BRIDGE_WEST[1],
)
/**
 * Local +X runs west -> east (from BLUE_BRIDGE_WEST to BLUE_BRIDGE_EAST).
 * Under Three.js Y rotation, local (1, 0, 0) maps to (cos y, 0, -sin y).
 */
export const BLUE_BRIDGE_YAW = Math.atan2(
  -(BLUE_BRIDGE_EAST[1] - BLUE_BRIDGE_WEST[1]),
  BLUE_BRIDGE_EAST[0] - BLUE_BRIDGE_WEST[0],
)

/** Open three-quarter harbour approach vantage framing the white rolling-ring profile. */
export const BLUE_BRIDGE_SHOT = {
  x: -252.0,
  z: 124.0,
  yaw: Math.atan2(BLUE_BRIDGE_CENTRE[0] - -252.0, BLUE_BRIDGE_CENTRE[1] - 124.0),
  camDist: 10.5,
}

export type BlueBridgeLayer = {
  group: THREE.Group
  nightMats: NightMatEntry[]
  lampPoints: LampPoint[]
}

const DECK_Y = -0.15
const RIB_HALF_Z = 6.2
const PIER_TOP_Y = -0.25
const PIER_BOTTOM_Y = -2.6

/** Unnamed 10.5 m OSM operator/pier blocks (w718208752, w718208753) sitting inside the truss lines. */
const BLUE_BRIDGE_CULL_BOXES = [
  { minX: -316.0, maxX: -306.0, minZ: 100.0, maxZ: 105.2 },
  { minX: -314.2, maxX: -303.4, minZ: 116.4, maxZ: 125.6 },
] as const

/**
 * Remove the two generic grey/glass OSM bridge-house extrusions (`w718208752`, `w718208753`)
 * from `buildings_merged` so they do not clip through the rolling-ring trusses or control house.
 */
export function cullBlueBridgeBuildings(mapRoot: THREE.Object3D, nodeName = "buildings_merged"): number {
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
      const drop =
        cy > -0.35 &&
        cy < 12.0 &&
        BLUE_BRIDGE_CULL_BOXES.some(
          (box) => cx >= box.minX && cx <= box.maxX && cz >= box.minZ && cz <= box.maxZ,
        )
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

export interface JohnsonRingRibOptions {
  spanLen: number
  ringRadius: number
  maxHeight: number
  ribThickness: number
  whiteMat: THREE.MeshStandardMaterial
  innerBlueGlowMat: THREE.MeshStandardMaterial
  ledStripMat: THREE.MeshStandardMaterial
  gearMat: THREE.MeshStandardMaterial
}

function cubicBezier(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const mt = 1 - t
  return mt * mt * mt * p0 + 3 * mt * mt * t * p1 + 3 * mt * t * t * p2 + t * t * t * p3
}

/**
 * Builds one iconic sculpted 2018 Johnson Street Bridge longitudinal rib in local XY:
 * - Hinge / rolling-ring centre at x = 0, deck plane at y = 0, leaf extends to x = spanLen.
 * - Zero overhead crossbeams; designed to be mounted in pairs flanking the roadway.
 * - Reused both by the downtown Victoria open-world landmark and the Blue Bridge Dash minigame.
 */
export function buildJohnsonRingRib(opts: JohnsonRingRibOptions): THREE.Group {
  const { spanLen, ringRadius, maxHeight, ribThickness, whiteMat, innerBlueGlowMat, ledStripMat, gearMat } = opts
  const group = new THREE.Group()
  const halfT = ribThickness * 0.5

  // Sample the signature curved upper chord & inner soffit from rolling crest down to tapered tip
  const outerPts: Array<[number, number]> = []
  const innerPts: Array<[number, number]> = []
  const samples = 22

  // 1) Rolling ring back curve (curving around from lower rear rack up over the crest)
  for (let i = 0; i <= 12; i++) {
    const u = i / 12
    const ang = -Math.PI * 0.58 - u * Math.PI * 0.94 // sweeps bottom-rear -> left -> top crest
    const rx = Math.cos(ang) * ringRadius
    const ry = 1.65 + Math.sin(ang) * (maxHeight - 1.65)
    outerPts.push([rx, ry])
    const innerR = ringRadius * 0.64
    const innerH = maxHeight - Math.max(1.55, ribThickness * 1.45) - 1.65
    innerPts.push([Math.cos(ang) * innerR, 1.65 + Math.sin(ang) * innerH])
  }

  // 2) Graceful tapering curved upper chord from crest (x ~ 0) out to deck tip (x = spanLen)
  const x0 = outerPts[outerPts.length - 1][0]
  const y0 = outerPts[outerPts.length - 1][1]
  const x1 = spanLen * 0.24
  const y1 = maxHeight * 0.94
  const x2 = spanLen * 0.62
  const y2 = maxHeight * 0.48
  const x3 = spanLen
  const y3 = 0.72

  const chordYAt = (xTarget: number): { outerY: number; innerY: number; thick: number } => {
    const t = Math.max(0, Math.min(1, (xTarget - x0) / Math.max(0.01, x3 - x0)))
    const oy = cubicBezier(y0, y1, y2, y3, t)
    const thick = (1.62 - 0.96 * t) * Math.max(0.85, maxHeight / 13.5)
    return { outerY: oy, innerY: Math.max(0.32, oy - thick), thick }
  }

  for (let i = 1; i <= samples; i++) {
    const t = i / samples
    const px = cubicBezier(x0, x1, x2, x3, t)
    const py = cubicBezier(y0, y1, y2, y3, t)
    outerPts.push([px, py])
    const thick = (1.62 - 0.96 * t) * Math.max(0.85, maxHeight / 13.5)
    innerPts.push([px, Math.max(0.28, py - thick)])
  }

  const archShape = new THREE.Shape()
  archShape.moveTo(outerPts[0][0], outerPts[0][1])
  for (let i = 1; i < outerPts.length; i++) {
    archShape.lineTo(outerPts[i][0], outerPts[i][1])
  }
  for (let i = innerPts.length - 1; i >= 0; i--) {
    archShape.lineTo(innerPts[i][0], innerPts[i][1])
  }
  archShape.closePath()

  const archGeo = new THREE.ExtrudeGeometry(archShape, {
    depth: ribThickness,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.07,
    bevelSegments: 2,
  })
  const archMesh = new THREE.Mesh(archGeo, whiteMat)
  archMesh.position.z = -halfT
  group.add(archMesh)

  // Electric-blue inner architectural glow band hugging the entire inner soffit
  const glowShape = new THREE.Shape()
  glowShape.moveTo(innerPts[0][0], innerPts[0][1])
  for (let i = 1; i < innerPts.length; i++) {
    glowShape.lineTo(innerPts[i][0], innerPts[i][1])
  }
  for (let i = innerPts.length - 1; i >= 0; i--) {
    glowShape.lineTo(innerPts[i][0], innerPts[i][1] - 0.24)
  }
  glowShape.closePath()
  const glowGeo = new THREE.ExtrudeGeometry(glowShape, {
    depth: ribThickness * 0.62,
    bevelEnabled: false,
  })
  const glowMesh = new THREE.Mesh(glowGeo, ledStripMat)
  glowMesh.position.z = -ribThickness * 0.31
  group.add(glowMesh)

  // Horizontal tapered lower deck chord
  const lowerChord = new THREE.Mesh(
    new THREE.BoxGeometry(spanLen + 2.4, 0.78, ribThickness * 1.08),
    whiteMat,
  )
  lowerChord.position.set(spanLen * 0.5 - 0.8, 0.32, 0)
  group.add(lowerChord)

  // Inner blue uplight ribbon along the top of the lower deck chord
  const lowerLed = new THREE.Mesh(
    new THREE.BoxGeometry(spanLen - 1.2, 0.16, ribThickness * 0.52),
    innerBlueGlowMat,
  )
  lowerLed.position.set(spanLen * 0.5, 0.74, 0)
  group.add(lowerLed)

  // 5 alternating sculpted angled Warren-truss web struts carving the signature openings
  const strutFrac = [
    [0.09, 0.23],
    [0.24, 0.42],
    [0.42, 0.59],
    [0.59, 0.75],
    [0.75, 0.90],
  ] as const

  for (let i = 0; i < strutFrac.length; i++) {
    const [fa, fb] = strutFrac[i]
    const ax = fa * spanLen
    const bx = fb * spanLen
    const topIsB = i % 2 === 0
    const botX = topIsB ? ax : bx
    const topX = topIsB ? bx : ax
    const botY = 0.55
    const topY = chordYAt(topX).innerY + 0.18
    const dx = topX - botX
    const dy = topY - botY
    const len = Math.hypot(dx, dy)
    if (len < 0.4) continue

    const strutW = 0.88 - i * 0.08
    const strut = new THREE.Mesh(
      new THREE.BoxGeometry(strutW, len, ribThickness * 0.86),
      whiteMat,
    )
    strut.position.set((botX + topX) * 0.5, (botY + topY) * 0.5, 0)
    strut.rotation.z = -Math.atan2(dx, dy)
    group.add(strut)

    // Electric-blue LED inner face strip along each strut
    const strutLed = new THREE.Mesh(
      new THREE.BoxGeometry(strutW * 0.42, len * 0.88, ribThickness * 0.92),
      innerBlueGlowMat,
    )
    strutLed.position.copy(strut.position)
    strutLed.rotation.z = strut.rotation.z
    group.add(strutLed)
  }

  // Dark steel toothed rolling-ring gear rack curving along the back-bottom of the ring
  const toothCount = 14
  const toothGeo = new THREE.BoxGeometry(0.46, 0.34, ribThickness * 1.18)
  const rimGeo = new THREE.BoxGeometry(0.85, 0.38, ribThickness * 1.06)
  for (let i = 0; i < toothCount; i++) {
    const u = i / (toothCount - 1)
    const ang = -Math.PI * 0.52 - u * Math.PI * 0.62
    const rx = Math.cos(ang) * (ringRadius + 0.18)
    const ry = 1.65 + Math.sin(ang) * (ringRadius + 0.18) * 0.72
    const rim = new THREE.Mesh(rimGeo, gearMat)
    rim.position.set(rx, Math.max(-1.6, ry), 0)
    rim.rotation.z = ang + Math.PI * 0.5
    group.add(rim)
    const tooth = new THREE.Mesh(toothGeo, gearMat)
    tooth.position.set(rx + Math.cos(ang) * 0.24, Math.max(-1.75, ry + Math.sin(ang) * 0.22), 0)
    tooth.rotation.z = ang + Math.PI * 0.5
    group.add(tooth)
  }

  return group
}

/**
 * Builds the modern cantilevered silver-zinc & green-tinted glass operator control house
 * perched beside the west rolling-ring pier of the 2018 Johnson Street Bridge.
 */
function buildOperatorControlHouse(
  zincMat: THREE.MeshStandardMaterial,
  glassMat: THREE.MeshStandardMaterial,
  darkFrameMat: THREE.MeshStandardMaterial,
): THREE.Group {
  const house = new THREE.Group()
  // Main cantilevered shell
  const body = new THREE.Mesh(new THREE.BoxGeometry(9.2, 3.3, 3.6), zincMat)
  house.add(body)
  // Panoramic green-tinted channel-facing windows (east + south faces)
  const winFront = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.25, 2.9), glassMat)
  winFront.position.set(4.58, 0.15, 0)
  house.add(winFront)
  const winSide = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.25, 0.14), glassMat)
  winSide.position.set(1.5, 0.15, 1.78)
  house.add(winSide)
  const winNorth = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.1, 0.14), glassMat)
  winNorth.position.set(1.9, 0.15, -1.78)
  house.add(winNorth)
  // Sleek dark mullions & roof parapet trim
  const roof = new THREE.Mesh(new THREE.BoxGeometry(9.8, 0.28, 4.1), darkFrameMat)
  roof.position.y = 1.72
  house.add(roof)
  const floorTrim = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.34, 3.8), darkFrameMat)
  floorTrim.position.y = -1.72
  house.add(floorTrim)
  for (const mx of [-0.5, 1.5, 3.5]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.35, 3.74), darkFrameMat)
    m.position.set(mx, 0.15, 0)
    house.add(m)
  }
  return house
}

export function createBlueBridge(): BlueBridgeLayer {
  const group = new THREE.Group()
  ;(group as unknown as { name: string }).name = "johnson_street_blue_bridge"
  group.position.set(BLUE_BRIDGE_CENTRE[0], 0, BLUE_BRIDGE_CENTRE[1])
  group.rotation.y = BLUE_BRIDGE_YAW

  const nightMats: NightMatEntry[] = []
  const lampPoints: LampPoint[] = []

  // Satin-white structural steel (softly uplit blue at dusk/night)
  const whiteSteelMat = new THREE.MeshStandardMaterial({
    color: "#eef2f6",
    emissive: "#0b4fd6",
    emissiveIntensity: 0,
    roughness: 0.34,
    metalness: 0.36,
    side: THREE.DoubleSide,
  })
  nightMats.push({ mat: whiteSteelMat, maxIntensity: 0.58 })

  // Recessed royal-blue architectural uplighting inside truss webs
  const innerBlueGlowMat = new THREE.MeshStandardMaterial({
    color: "#e2edf8",
    emissive: "#0d74ff",
    emissiveIntensity: 0,
    roughness: 0.28,
    metalness: 0.22,
  })
  nightMats.push({ mat: innerBlueGlowMat, maxIntensity: 2.0 })

  // Bright electric-blue LED strip tracing the underside of the rolling ring & sweeping arch
  const ledStripMat = new THREE.MeshStandardMaterial({
    color: "#cfe6ff",
    emissive: "#1a8cff",
    emissiveIntensity: 0,
    roughness: 0.2,
    side: THREE.DoubleSide,
  })
  nightMats.push({ mat: ledStripMat, maxIntensity: 2.65 })

  const gearMat = new THREE.MeshStandardMaterial({
    color: "#222831",
    roughness: 0.56,
    metalness: 0.68,
  })
  const concreteMat = new THREE.MeshStandardMaterial({
    color: "#8f8d84",
    roughness: 0.9,
    metalness: 0.04,
  })
  const deckWalkMat = new THREE.MeshStandardMaterial({
    color: "#d9d6cc",
    roughness: 0.8,
  })
  const railMat = new THREE.MeshStandardMaterial({
    color: "#434c56",
    roughness: 0.45,
    metalness: 0.62,
  })
  const zincMat = new THREE.MeshStandardMaterial({
    color: "#9aa3ab",
    roughness: 0.46,
    metalness: 0.44,
  })
  const glassMat = new THREE.MeshStandardMaterial({
    color: "#4e7a80",
    emissive: "#ffe4b5",
    emissiveIntensity: 0,
    roughness: 0.16,
    metalness: 0.62,
  })
  nightMats.push({ mat: glassMat, maxIntensity: 0.72 })

  const bollardGlowMat = new THREE.MeshStandardMaterial({
    color: "#fff4d6",
    emissive: "#ffd580",
    emissiveIntensity: 0.2,
    roughness: 0.2,
  })
  nightMats.push({ mat: bollardGlowMat, maxIntensity: 1.85 })

  const redBeaconMat = new THREE.MeshStandardMaterial({
    color: "#ff5a4f",
    emissive: "#ff3326",
    emissiveIntensity: 0.8,
    roughness: 0.25,
  })
  const greenBeaconMat = new THREE.MeshStandardMaterial({
    color: "#4ce69e",
    emissive: "#22cc77",
    emissiveIntensity: 0.8,
    roughness: 0.25,
  })
  nightMats.push({ mat: redBeaconMat, maxIntensity: 1.95 })
  nightMats.push({ mat: greenBeaconMat, maxIntensity: 1.95 })

  // Heavy chamfered concrete bascule pier & fender wall beneath the west rolling rings
  const mainPier = new THREE.Mesh(
    new THREE.BoxGeometry(14.5, PIER_TOP_Y - PIER_BOTTOM_Y + 0.5, RIB_HALF_Z * 2 + 6.4),
    concreteMat,
  )
  mainPier.position.set(-14.0, (PIER_TOP_Y + PIER_BOTTOM_Y) * 0.5 - 0.1, 0)
  group.add(mainPier)

  // Low harbour fender apron beside the west rolling pier (visible in reference photos)
  const fender = new THREE.Mesh(new THREE.BoxGeometry(18.0, 2.2, 2.4), concreteMat)
  fender.position.set(-22.0, -1.25, RIB_HALF_Z + 5.8)
  group.add(fender)

  // East rest pier & approach piers
  const pierGeo = new THREE.BoxGeometry(4.4, PIER_TOP_Y - PIER_BOTTOM_Y, RIB_HALF_Z * 2 + 4.4)
  for (const px of [-42, 32, 44]) {
    const p = new THREE.Mesh(pierGeo, concreteMat)
    p.position.set(px, (PIER_TOP_Y + PIER_BOTTOM_Y) * 0.5, 0)
    group.add(p)
  }

  // Twin iconic sculpted white steel rolling-ring tapered trusses (NO overhead crossbeams!)
  const ribSpan = 46.0
  const ribX = -14.0
  for (const side of [-1, 1] as const) {
    const rib = buildJohnsonRingRib({
      spanLen: ribSpan,
      ringRadius: 6.2,
      maxHeight: 13.6,
      ribThickness: 1.15,
      whiteMat: whiteSteelMat,
      innerBlueGlowMat,
      ledStripMat,
      gearMat,
    })
    rib.position.set(ribX, DECK_Y + 0.05, side * RIB_HALF_Z)
    group.add(rib)

    // Register electric-blue night uplight points along each rib so Victoria glows at night
    const cosY = Math.cos(BLUE_BRIDGE_YAW)
    const sinY = Math.sin(BLUE_BRIDGE_YAW)
    for (const u of [0.06, 0.25, 0.48, 0.72]) {
      const lx = ribX + u * ribSpan
      const lz = side * (RIB_HALF_Z - side * 0.35)
      lampPoints.push({
        x: BLUE_BRIDGE_CENTRE[0] + lx * cosY + lz * sinY,
        y: DECK_Y + 4.8 * (1 - u * 0.6),
        z: BLUE_BRIDGE_CENTRE[1] - lx * sinY + lz * cosY,
        color: "#1a88ff",
      })
    }
  }

  // Cantilevered outer pedestrian promenade (+Z south) & two-way cycle track (-Z north)
  const walkGeo = new THREE.BoxGeometry(BLUE_BRIDGE_LENGTH, 0.24, 2.35)
  const bracketGeo = new THREE.BoxGeometry(0.32, 0.26, 2.65)
  const railPostGeo = new THREE.BoxGeometry(0.08, 1.22, 0.08)
  const railBarGeo = new THREE.BoxGeometry(BLUE_BRIDGE_LENGTH, 0.08, 0.08)
  const poleGeo = new THREE.CylinderGeometry(0.055, 0.075, 4.2, 6)
  const fixtureGeo = new THREE.BoxGeometry(0.45, 0.14, 0.24)
  const halfLen = BLUE_BRIDGE_LENGTH * 0.5

  for (const side of [-1, 1] as const) {
    const walkZ = side * (RIB_HALF_Z + 2.15)
    const walk = new THREE.Mesh(walkGeo, deckWalkMat)
    walk.position.set(0, DECK_Y + 0.06, walkZ)
    group.add(walk)

    const outerZ = side * (RIB_HALF_Z + 3.28)
    for (const ry of [0.46, 0.86, 1.24]) {
      const rail = new THREE.Mesh(railBarGeo, railMat)
      rail.position.set(0, DECK_Y + ry, outerZ)
      group.add(rail)
    }

    for (let lx = -halfLen + 3; lx <= halfLen - 3; lx += 4.5) {
      const post = new THREE.Mesh(railPostGeo, railMat)
      post.position.set(lx, DECK_Y + 0.68, outerZ)
      group.add(post)
      // Angled white steel cantilever outrigger brackets underneath walkway
      const br = new THREE.Mesh(bracketGeo, whiteSteelMat)
      br.position.set(lx, DECK_Y - 0.36, side * (RIB_HALF_Z + 1.5))
      br.rotation.x = side * 0.34
      group.add(br)
    }

    // Sleek modern streetlamps spaced sparsely along outer edges
    for (let lx = -halfLen + 14; lx <= halfLen - 14; lx += 22) {
      const pole = new THREE.Mesh(poleGeo, railMat)
      pole.position.set(lx, DECK_Y + 2.18, outerZ - side * 0.12)
      group.add(pole)
      const head = new THREE.Mesh(fixtureGeo, bollardGlowMat)
      head.position.set(lx, DECK_Y + 4.3, outerZ - side * 0.32)
      group.add(head)
    }
  }

  // Modern cantilevered operator control house on south side beside the rolling ring
  const controlHouse = buildOperatorControlHouse(zincMat, glassMat, railMat)
  controlHouse.position.set(-16.5, DECK_Y + 4.2, RIB_HALF_Z + 4.1)
  group.add(controlHouse)

  // Red & white striped drawbridge crossing gate arms (resting upright at east & west ends)
  const gateArmGeo = new THREE.BoxGeometry(0.14, 5.2, 0.14)
  const gateRedMat = new THREE.MeshStandardMaterial({ color: "#d93829", roughness: 0.4 })
  const gatePostGeo = new THREE.BoxGeometry(0.28, 1.35, 0.28)
  for (const gx of [ribX - 3.6, ribX + ribSpan + 1.6]) {
    for (const side of [-1, 1] as const) {
      const gp = new THREE.Mesh(gatePostGeo, railMat)
      gp.position.set(gx, DECK_Y + 0.65, side * (RIB_HALF_Z - 0.5))
      group.add(gp)
      const arm = new THREE.Mesh(gateArmGeo, gateRedMat)
      arm.position.set(gx, DECK_Y + 3.5, side * (RIB_HALF_Z - 0.5))
      group.add(arm)
    }
  }

  // Marine channel red & green beacons beneath the centre span
  const navGeo = new THREE.SphereGeometry(0.28, 10, 8)
  const navRed = new THREE.Mesh(navGeo, redBeaconMat)
  navRed.position.set(9, DECK_Y - 0.22, RIB_HALF_Z + 0.4)
  group.add(navRed)
  const navGreen = new THREE.Mesh(navGeo, greenBeaconMat)
  navGreen.position.set(9, DECK_Y - 0.22, -(RIB_HALF_Z + 0.4))
  group.add(navGreen)

  return { group, nightMats, lampPoints }
}
