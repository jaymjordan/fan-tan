import * as THREE from "three"
import type { LampPoint, NightMatEntry } from "./streetProps"

/**
 * Iconic Johnson Street "Blue Bridge" (Victoria's steel-blue bascule landmark)
 * spanning the Inner Harbour mouth along the OSM bridge deck (`way/575705020`).
 *
 * Pure procedural shared geometry and materials (zero external textures, zero
 * tiny shadow casters) so phone Safari memory stays flat.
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
 * Since dx = +90.91 and dz = -18.25, atan2(-dz, dx) = atan2(18.25, 90.91) > 0.
 */
export const BLUE_BRIDGE_YAW = Math.atan2(
  -(BLUE_BRIDGE_EAST[1] - BLUE_BRIDGE_WEST[1]),
  BLUE_BRIDGE_EAST[0] - BLUE_BRIDGE_WEST[0],
)

/** Open east approach vantage framing the full blue steel truss over the Inner Harbour. */
export const BLUE_BRIDGE_SHOT = {
  x: -252.0,
  z: 120.0,
  yaw: Math.atan2(BLUE_BRIDGE_CENTRE[0] - -252.0, BLUE_BRIDGE_CENTRE[1] - 120.0),
  camDist: 10.5,
}

export type BlueBridgeLayer = {
  group: THREE.Group
  nightMats: NightMatEntry[]
  lampPoints: LampPoint[]
}

const DECK_Y = -0.15
const TRUSS_HALF_Z = 7.3
const TRUSS_HEIGHT = 7.4
const PIER_TOP_Y = -0.35
const PIER_BOTTOM_Y = -2.5

/** Unnamed 10.5 m OSM operator/pier blocks (w718208752, w718208753) sitting inside the truss lines. */
const BLUE_BRIDGE_CULL_BOXES = [
  { minX: -316.0, maxX: -306.0, minZ: 100.0, maxZ: 105.2 },
  { minX: -314.2, maxX: -303.4, minZ: 116.4, maxZ: 125.6 },
] as const

/**
 * Remove the two generic grey/glass OSM bridge-house extrusions (`w718208752`, `w718208753`)
 * from `buildings_merged` so they do not clip through the iconic steel-blue bascule trusses.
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

export function createBlueBridge(): BlueBridgeLayer {
  const group = new THREE.Group()
  ;(group as unknown as { name: string }).name = "johnson_street_blue_bridge"
  group.position.set(BLUE_BRIDGE_CENTRE[0], 0, BLUE_BRIDGE_CENTRE[1])
  group.rotation.y = BLUE_BRIDGE_YAW

  const nightMats: NightMatEntry[] = []
  const lampPoints: LampPoint[] = []

  // Shared materials (Victoria Bridge Blue steel, navy gussets, concrete piers)
  const blueSteel = new THREE.MeshStandardMaterial({
    color: "#1d6fa5",
    roughness: 0.38,
    metalness: 0.58,
  })
  const darkBlueSteel = new THREE.MeshStandardMaterial({
    color: "#124568",
    roughness: 0.46,
    metalness: 0.62,
  })
  const paleBlueSteel = new THREE.MeshStandardMaterial({
    color: "#4d9cd0",
    roughness: 0.35,
    metalness: 0.52,
  })
  const concreteMat = new THREE.MeshStandardMaterial({
    color: "#8e8c84",
    roughness: 0.88,
    metalness: 0.05,
  })
  const timberMat = new THREE.MeshStandardMaterial({
    color: "#7b654d",
    roughness: 0.85,
  })
  const lampPoleMat = new THREE.MeshStandardMaterial({
    color: "#183349",
    roughness: 0.45,
    metalness: 0.65,
  })
  const lampGlobeMat = new THREE.MeshStandardMaterial({
    color: "#fff1c7",
    emissive: "#ffca6b",
    emissiveIntensity: 0.85,
    roughness: 0.2,
  })
  nightMats.push({ mat: lampGlobeMat, maxIntensity: 1.85 })

  const redBeaconMat = new THREE.MeshStandardMaterial({
    color: "#ff5a4f",
    emissive: "#ff3326",
    emissiveIntensity: 0.9,
    roughness: 0.25,
  })
  const greenBeaconMat = new THREE.MeshStandardMaterial({
    color: "#4ce69e",
    emissive: "#22cc77",
    emissiveIntensity: 0.9,
    roughness: 0.25,
  })
  nightMats.push({ mat: redBeaconMat, maxIntensity: 1.9 })
  nightMats.push({ mat: greenBeaconMat, maxIntensity: 1.9 })

  // Shared geometries
  const halfLen = BLUE_BRIDGE_LENGTH * 0.5
  const chordGeo = new THREE.BoxGeometry(BLUE_BRIDGE_LENGTH, 0.52, 0.48)
  const topChordGeo = new THREE.BoxGeometry(BLUE_BRIDGE_LENGTH - 10, 0.46, 0.42)
  const railGeo = new THREE.BoxGeometry(BLUE_BRIDGE_LENGTH, 0.12, 0.12)
  const postGeo = new THREE.BoxGeometry(0.42, TRUSS_HEIGHT, 0.42)
  const thinPostGeo = new THREE.BoxGeometry(0.24, 1.25, 0.24)
  const crossBeamGeo = new THREE.BoxGeometry(0.42, 0.36, TRUSS_HALF_Z * 2 + 0.3)
  const diagLen = Math.hypot(7.6, TRUSS_HEIGHT - 0.6)
  const diagGeo = new THREE.BoxGeometry(diagLen, 0.24, 0.22)
  const pierHeight = PIER_TOP_Y - PIER_BOTTOM_Y
  const pierGeo = new THREE.BoxGeometry(4.2, pierHeight, TRUSS_HALF_Z * 2 + 3.4)
  const pierCapGeo = new THREE.BoxGeometry(5.0, 0.48, TRUSS_HALF_Z * 2 + 4.2)
  const counterweightTowerGeo = new THREE.BoxGeometry(1.15, 11.4, 0.95)
  const wheelGeo = new THREE.TorusGeometry(3.6, 0.34, 8, 28)
  const spokeGeo = new THREE.BoxGeometry(7.0, 0.26, 0.26)
  const wheelHubGeo = new THREE.CylinderGeometry(0.7, 0.7, 0.65, 12)
  const poleGeo = new THREE.CylinderGeometry(0.06, 0.085, 3.3, 8)
  const globeGeo = new THREE.SphereGeometry(0.22, 10, 8)
  const walkwayGeo = new THREE.BoxGeometry(BLUE_BRIDGE_LENGTH, 0.14, 1.3)
  const lookoutGeo = new THREE.BoxGeometry(6.8, 0.18, 2.2)

  // Concrete harbour piers & end abutments descending into water_inner_harbour
  for (const px of [-44, -32, -13, 9, 32, 44]) {
    const pier = new THREE.Mesh(pierGeo, concreteMat)
    pier.position.set(px, (PIER_TOP_Y + PIER_BOTTOM_Y) * 0.5, 0)
    group.add(pier)
    const cap = new THREE.Mesh(pierCapGeo, concreteMat)
    cap.position.set(px, PIER_TOP_Y + 0.1, 0)
    group.add(cap)
  }

  // Twin side trusses, timber walkways, railings, and pedestrian lookouts
  const diagAngle = Math.atan2(TRUSS_HEIGHT - 0.6, 7.6)
  const bayCount = 10
  const baySpan = (BLUE_BRIDGE_LENGTH - 12) / bayCount
  const startX = -halfLen + 6

  for (const side of [-1, 1] as const) {
    const z = side * TRUSS_HALF_Z

    // Bottom girder chord & steel sidewalk edge beam
    const botChord = new THREE.Mesh(chordGeo, blueSteel)
    botChord.position.set(0, DECK_Y + 0.25, z)
    group.add(botChord)

    // Raised upper truss chord
    const topChord = new THREE.Mesh(topChordGeo, blueSteel)
    topChord.position.set(0, DECK_Y + TRUSS_HEIGHT, z)
    group.add(topChord)

    // Side walkway strip slightly inside truss
    const walk = new THREE.Mesh(walkwayGeo, timberMat)
    walk.position.set(0, DECK_Y + 0.08, z - side * 0.85)
    group.add(walk)

    // Safety railings
    const topRail = new THREE.Mesh(railGeo, paleBlueSteel)
    topRail.position.set(0, DECK_Y + 1.28, z - side * 0.22)
    group.add(topRail)
    const midRail = new THREE.Mesh(railGeo, darkBlueSteel)
    midRail.position.set(0, DECK_Y + 0.72, z - side * 0.22)
    group.add(midRail)

    // Vertical truss posts & diagonal X-bracing bays
    for (let i = 0; i <= bayCount; i++) {
      const x = startX + i * baySpan
      const post = new THREE.Mesh(postGeo, blueSteel)
      post.position.set(x, DECK_Y + TRUSS_HEIGHT * 0.5, z)
      group.add(post)

      const railPost = new THREE.Mesh(thinPostGeo, darkBlueSteel)
      railPost.position.set(x + baySpan * 0.5, DECK_Y + 0.68, z - side * 0.22)
      if (i < bayCount) group.add(railPost)

      if (i < bayCount) {
        const cx = x + baySpan * 0.5
        const d1 = new THREE.Mesh(diagGeo, i % 2 === 0 ? paleBlueSteel : blueSteel)
        d1.position.set(cx, DECK_Y + TRUSS_HEIGHT * 0.5 + 0.1, z)
        d1.rotation.z = diagAngle
        group.add(d1)
        const d2 = new THREE.Mesh(diagGeo, darkBlueSteel)
        d2.position.set(cx, DECK_Y + TRUSS_HEIGHT * 0.5 + 0.1, z)
        d2.rotation.z = -diagAngle
        group.add(d2)
      }
    }

    // Sweeping outer steel bascule ring / arch silhouette (inspired by historic & modern Blue Bridge)
    const wheel = new THREE.Mesh(wheelGeo, blueSteel)
    wheel.position.set(-2, DECK_Y + 4.3, z + side * 0.48)
    group.add(wheel)
    for (let s = 0; s < 4; s++) {
      const spoke = new THREE.Mesh(spokeGeo, darkBlueSteel)
      spoke.position.set(-2, DECK_Y + 4.3, z + side * 0.48)
      spoke.rotation.z = (s * Math.PI) / 4
      group.add(spoke)
    }
    const hub = new THREE.Mesh(wheelHubGeo, paleBlueSteel)
    hub.rotation.x = Math.PI / 2
    hub.position.set(-2, DECK_Y + 4.3, z + side * 0.55)
    group.add(hub)

    // Twin counterweight lift tower legs flanking the main bascule leaf
    for (const tx of [-12.5, 8.5]) {
      const tower = new THREE.Mesh(counterweightTowerGeo, darkBlueSteel)
      tower.position.set(tx, DECK_Y + 5.7, z + side * 0.25)
      group.add(tower)
      const capBeam = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.7, 1.35), paleBlueSteel)
      capBeam.position.set(tx, DECK_Y + 11.4, z + side * 0.25)
      group.add(capBeam)
    }

    // Pedestrian mid-span lookout balcony
    const lookout = new THREE.Mesh(lookoutGeo, timberMat)
    lookout.position.set(-2, DECK_Y + 0.08, z + side * 1.15)
    group.add(lookout)
    const lookoutRail = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.15, 0.12), paleBlueSteel)
    lookoutRail.position.set(-2, DECK_Y + 0.65, z + side * 2.2)
    group.add(lookoutRail)

    // Heritage bridge lampposts with warm night globes
    for (let lx = -halfLen + 8; lx <= halfLen - 8; lx += 16) {
      const pole = new THREE.Mesh(poleGeo, lampPoleMat)
      pole.position.set(lx, DECK_Y + 1.75, z - side * 0.35)
      group.add(pole)
      const globe = new THREE.Mesh(globeGeo, lampGlobeMat)
      globe.position.set(lx, DECK_Y + 3.5, z - side * 0.35)
      group.add(globe)

      const cosY = Math.cos(BLUE_BRIDGE_YAW)
      const sinY = Math.sin(BLUE_BRIDGE_YAW)
      const lz = z - side * 0.35
      lampPoints.push({
        x: BLUE_BRIDGE_CENTRE[0] + lx * cosY + lz * sinY,
        y: DECK_Y + 3.5,
        z: BLUE_BRIDGE_CENTRE[1] - lx * sinY + lz * cosY,
        color: "#ffd280",
      })
    }
  }

  // Overhead blue steel cross-bracing portals (clear height 7.4 m above road)
  for (let i = 0; i <= bayCount; i += 2) {
    const x = startX + i * baySpan
    const beam = new THREE.Mesh(crossBeamGeo, blueSteel)
    beam.position.set(x, DECK_Y + TRUSS_HEIGHT, 0)
    group.add(beam)
  }

  // Twin upper bascule tower tie-beams
  for (const tx of [-12.5, 8.5]) {
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.65, TRUSS_HALF_Z * 2 + 0.9), paleBlueSteel)
    tie.position.set(tx, DECK_Y + 11.2, 0)
    group.add(tie)
  }

  // Red & green marine channel navigation beacons beneath the centre span
  const navGeo = new THREE.SphereGeometry(0.28, 10, 8)
  const navRed = new THREE.Mesh(navGeo, redBeaconMat)
  navRed.position.set(-2, DECK_Y - 0.18, TRUSS_HALF_Z + 0.3)
  group.add(navRed)
  const navGreen = new THREE.Mesh(navGeo, greenBeaconMat)
  navGreen.position.set(-2, DECK_Y - 0.18, -(TRUSS_HALF_Z + 0.3))
  group.add(navGreen)

  return { group, nightMats, lampPoints }
}
