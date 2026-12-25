import * as THREE from "three"
import type { Quality } from "./quality"
import {
  DOUGLAS_CENTRE,
  FISGARD_CENTRE,
  FORT_CENTRE,
  GOVERNMENT_CENTRE,
  HERALD_CENTRE,
  JOHNSON_CENTRE,
  PANDORA_CENTRE,
  STORE_CENTRE,
  WHARF_CENTRE,
  WHARF_HARBOUR_CENTRE,
  buildPath,
  closestDistance,
  followSpeed,
  lerpAngle,
  offsetPath,
  pointInOrientedBox,
  reversePoints,
  routeAnchor,
  samplePath,
  streetLifeCounts,
  streetLifeCullDistance,
  yieldToPlayer,
  type PathPoint,
  type SampledPath,
} from "./streetPaths"

export type VehicleKind = "sedan" | "hatchback" | "wagon" | "pickup" | "van" | "bus"

export type TrafficDebugVehicle = {
  kind: VehicleKind
  routeId: string
  x: number
  z: number
  speed: number
  dist: number
}

export type VehicleObstacle = {
  x: number
  z: number
  yaw: number
  halfWidth: number
  halfLength: number
}

export interface StreetTrafficController {
  group: THREE.Group
  setQuality(quality: Quality): void
  setHidden(hidden: boolean): void
  blocked(x: number, z: number, radius?: number): boolean
  pushOut(x: number, z: number, radius?: number): { x: number; z: number } | null
  getVehicleObstacles(): VehicleObstacle[]
  update(
    dt: number,
    px: number,
    pz: number,
    nightWeight: number,
    duskWeight: number,
    obstacleBlocked?: (x: number, z: number, r: number) => boolean,
  ): void
  debugVehicles(): TrafficDebugVehicle[]
}

type VehicleRoute = {
  id: string
  path: SampledPath
  pingPong: boolean
  laneHalf: number
  busAllowed: boolean
}

type TrafficVehicle = {
  index: number
  kind: VehicleKind
  route: VehicleRoute
  group: THREE.Group
  wheels: THREE.Object3D[]
  headMat: THREE.MeshBasicMaterial
  tailMat: THREE.MeshBasicMaterial
  routeHeaderMat: THREE.MeshBasicMaterial | null
  interiorGlowMat: THREE.MeshBasicMaterial | null
  dist: number
  cruise: number
  speed: number
  length: number
  halfWidth: number
  wheelRadius: number
}

const ROAD_Y = -0.15
const VEHICLE_COLOURS = [
  "#2f4257",
  "#7b3435",
  "#385242",
  "#5a595c",
  "#3d4c68",
  "#6e513e",
  "#2a4540",
  "#8c7b64",
  "#c4c7cb",
]
const VAN_COLOURS = ["#dfd9cc", "#4b5a68", "#6d5f4f", "#c9c4b8"]
const BUS_UPPER_COLOUR = "#ebe7de"
const BUS_LOWER_COLOUR = "#243b55"
const BUS_STRIPE_COLOUR = "#2d7a64"

type SharedVehicleAssets = {
  wheelTyre: THREE.CylinderGeometry
  wheelRim: THREE.CylinderGeometry
  wheelHub: THREE.CylinderGeometry
  busTyre: THREE.CylinderGeometry
  busRim: THREE.CylinderGeometry
  light: THREE.PlaneGeometry
  plate: THREE.PlaneGeometry
  mirror: THREE.BoxGeometry
  shadowTex: THREE.CanvasTexture | null
  shadowGeo: THREE.PlaneGeometry
  shadowMat: THREE.MeshBasicMaterial
  tyreMat: THREE.MeshStandardMaterial
  rimMat: THREE.MeshStandardMaterial
  trimMat: THREE.MeshStandardMaterial
  chromeMat: THREE.MeshStandardMaterial
  glassMat: THREE.MeshStandardMaterial
  plateMat: THREE.MeshStandardMaterial
  bedMat: THREE.MeshStandardMaterial
  busUpperMat: THREE.MeshStandardMaterial
  busLowerMat: THREE.MeshStandardMaterial
  busStripeMat: THREE.MeshStandardMaterial
  markerMat: THREE.MeshBasicMaterial
  profiles: Record<Exclude<VehicleKind, "bus">, { body: THREE.BufferGeometry; cabin: THREE.BufferGeometry }>
}

function createVehicleShadowTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null
  const canvas = document.createElement("canvas")
  canvas.width = 64
  canvas.height = 64
  const ctx = canvas.getContext("2d")
  if (!ctx) return null
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30)
  g.addColorStop(0, "rgba(10, 12, 16, 0.62)")
  g.addColorStop(0.65, "rgba(10, 12, 16, 0.28)")
  g.addColorStop(1, "rgba(10, 12, 16, 0)")
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(canvas)
}

/** Extrudes a 2D side silhouette (x = forward, y = up) into a centred +Z-forward Three.js geometry. */
function extrudeSideProfile(
  points: readonly [number, number][],
  width: number,
  bevel = 0.055,
): THREE.BufferGeometry {
  const shape = new THREE.Shape()
  shape.moveTo(points[0][0], points[0][1])
  for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1])
  shape.closePath()
  const innerWidth = Math.max(0.1, width - bevel * 2)
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: innerWidth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel * 0.8,
    bevelSegments: bevel > 0 ? 2 : 0,
    curveSegments: 4,
  })
  geom.translate(0, 0, -innerWidth * 0.5)
  geom.rotateY(-Math.PI / 2)
  geom.computeVertexNormals()
  return geom
}

function buildProfiles(): SharedVehicleAssets["profiles"] {
  return {
    sedan: {
      body: extrudeSideProfile(
        [
          [-2.02, 0.3],
          [2.02, 0.3],
          [2.06, 0.52],
          [1.96, 0.72],
          [1.1, 0.88],
          [0.52, 1.34],
          [-0.68, 1.34],
          [-1.32, 0.92],
          [-1.98, 0.82],
          [-2.08, 0.56],
        ],
        1.78,
        0.055,
      ),
      cabin: extrudeSideProfile(
        [
          [-1.22, 0.92],
          [1.02, 0.9],
          [0.48, 1.29],
          [-0.64, 1.29],
        ],
        1.56,
        0.025,
      ),
    },
    hatchback: {
      body: extrudeSideProfile(
        [
          [-1.72, 0.3],
          [1.76, 0.3],
          [1.82, 0.52],
          [1.68, 0.74],
          [0.95, 0.88],
          [0.36, 1.38],
          [-1.2, 1.38],
          [-1.66, 0.92],
          [-1.78, 0.56],
        ],
        1.72,
        0.055,
      ),
      cabin: extrudeSideProfile(
        [
          [-1.56, 0.92],
          [0.88, 0.9],
          [0.33, 1.33],
          [-1.16, 1.33],
        ],
        1.52,
        0.025,
      ),
    },
    wagon: {
      body: extrudeSideProfile(
        [
          [-2.18, 0.3],
          [2.16, 0.3],
          [2.2, 0.54],
          [2.08, 0.74],
          [1.2, 0.9],
          [0.62, 1.39],
          [-1.78, 1.39],
          [-2.12, 0.94],
          [-2.22, 0.56],
        ],
        1.8,
        0.055,
      ),
      cabin: extrudeSideProfile(
        [
          [-2.02, 0.92],
          [1.12, 0.91],
          [0.58, 1.34],
          [-1.72, 1.34],
        ],
        1.58,
        0.025,
      ),
    },
    pickup: {
      body: extrudeSideProfile(
        [
          [-2.32, 0.34],
          [2.26, 0.34],
          [2.32, 0.62],
          [2.24, 0.9],
          [1.22, 1.0],
          [0.82, 1.56],
          [-0.22, 1.56],
          [-0.28, 1.02],
          [-2.26, 0.98],
          [-2.36, 0.64],
        ],
        1.88,
        0.055,
      ),
      cabin: extrudeSideProfile(
        [
          [-0.18, 1.02],
          [1.16, 1.02],
          [0.78, 1.5],
          [-0.18, 1.5],
        ],
        1.64,
        0.025,
      ),
    },
    van: {
      body: extrudeSideProfile(
        [
          [-2.4, 0.32],
          [2.36, 0.32],
          [2.44, 0.62],
          [2.34, 1.02],
          [1.68, 1.66],
          [1.46, 1.88],
          [-2.28, 1.88],
          [-2.42, 1.64],
          [-2.44, 0.6],
        ],
        1.94,
        0.06,
      ),
      cabin: extrudeSideProfile(
        [
          [0.92, 1.08],
          [2.22, 1.08],
          [1.64, 1.62],
          [0.92, 1.62],
        ],
        1.78,
        0.025,
      ),
    },
  }
}

function makeSharedAssets(): SharedVehicleAssets {
  const wheelTyre = new THREE.CylinderGeometry(0.33, 0.33, 0.22, 14)
  wheelTyre.rotateZ(Math.PI / 2)
  const wheelRim = new THREE.CylinderGeometry(0.2, 0.2, 0.235, 10)
  wheelRim.rotateZ(Math.PI / 2)
  const wheelHub = new THREE.CylinderGeometry(0.065, 0.065, 0.25, 8)
  wheelHub.rotateZ(Math.PI / 2)
  const busTyre = new THREE.CylinderGeometry(0.44, 0.44, 0.28, 14)
  busTyre.rotateZ(Math.PI / 2)
  const busRim = new THREE.CylinderGeometry(0.25, 0.25, 0.295, 10)
  busRim.rotateZ(Math.PI / 2)
  const shadowTex = createVehicleShadowTexture()
  return {
    wheelTyre,
    wheelRim,
    wheelHub,
    busTyre,
    busRim,
    light: new THREE.PlaneGeometry(0.34, 0.14),
    plate: new THREE.PlaneGeometry(0.36, 0.16),
    mirror: new THREE.BoxGeometry(0.18, 0.1, 0.1),
    shadowTex,
    shadowGeo: new THREE.PlaneGeometry(1, 1),
    shadowMat: new THREE.MeshBasicMaterial({
      map: shadowTex,
      color: "#090b0f",
      transparent: true,
      opacity: shadowTex ? 0.72 : 0.28,
      depthWrite: false,
    }),
    tyreMat: new THREE.MeshStandardMaterial({ color: "#1a1c20", roughness: 0.88, metalness: 0.04 }),
    rimMat: new THREE.MeshStandardMaterial({ color: "#aeb6bf", roughness: 0.28, metalness: 0.78 }),
    trimMat: new THREE.MeshStandardMaterial({ color: "#20242a", roughness: 0.62, metalness: 0.22 }),
    chromeMat: new THREE.MeshStandardMaterial({ color: "#cfd6dd", roughness: 0.22, metalness: 0.86 }),
    glassMat: new THREE.MeshStandardMaterial({ color: "#182736", roughness: 0.14, metalness: 0.6 }),
    plateMat: new THREE.MeshStandardMaterial({ color: "#f0eee6", roughness: 0.55, metalness: 0.05 }),
    bedMat: new THREE.MeshStandardMaterial({ color: "#262a2e", roughness: 0.85, metalness: 0.08 }),
    busUpperMat: new THREE.MeshStandardMaterial({ color: BUS_UPPER_COLOUR, roughness: 0.36, metalness: 0.2 }),
    busLowerMat: new THREE.MeshStandardMaterial({ color: BUS_LOWER_COLOUR, roughness: 0.38, metalness: 0.28 }),
    busStripeMat: new THREE.MeshStandardMaterial({ color: BUS_STRIPE_COLOUR, roughness: 0.35, metalness: 0.22 }),
    markerMat: new THREE.MeshBasicMaterial({ color: "#ffae3d" }),
    profiles: buildProfiles(),
  }
}

function addContactShadow(group: THREE.Group, assets: SharedVehicleAssets, width: number, length: number): void {
  const shadow = new THREE.Mesh(assets.shadowGeo, assets.shadowMat)
  shadow.rotation.x = -Math.PI / 2
  shadow.position.set(0, 0.03, 0)
  shadow.scale.set(width + 0.65, length + 0.75, 1)
  group.add(shadow)
}

function addWheels(
  group: THREE.Group,
  assets: SharedVehicleAssets,
  xs: number[],
  zs: number[],
  y: number,
  bus: boolean,
): THREE.Object3D[] {
  const wheels: THREE.Object3D[] = []
  const tyreGeo = bus ? assets.busTyre : assets.wheelTyre
  const rimGeo = bus ? assets.busRim : assets.wheelRim
  for (const wx of xs) {
    for (const wz of zs) {
      const pivot = new THREE.Group()
      pivot.position.set(wx, y, wz)
      pivot.add(new THREE.Mesh(tyreGeo, assets.tyreMat))
      pivot.add(new THREE.Mesh(rimGeo, assets.rimMat))
      pivot.add(new THREE.Mesh(assets.wheelHub, assets.chromeMat))
      group.add(pivot)
      wheels.push(pivot)
    }
  }
  return wheels
}

function addMirrors(group: THREE.Group, assets: SharedVehicleAssets, xOffset: number, y: number, z: number): void {
  for (const side of [-1, 1]) {
    const m = new THREE.Mesh(assets.mirror, assets.trimMat)
    m.position.set(side * xOffset, y, z)
    group.add(m)
  }
}

function addBumpersAndGrille(
  group: THREE.Group,
  assets: SharedVehicleAssets,
  width: number,
  length: number,
  y = 0.36,
): void {
  const half = length * 0.5
  const front = new THREE.Mesh(new THREE.BoxGeometry(width + 0.06, 0.2, 0.22), assets.trimMat)
  front.position.set(0, y, half - 0.02)
  const rear = new THREE.Mesh(new THREE.BoxGeometry(width + 0.06, 0.2, 0.22), assets.trimMat)
  rear.position.set(0, y, -half + 0.02)
  const grille = new THREE.Mesh(new THREE.BoxGeometry(width * 0.48, 0.16, 0.06), assets.trimMat)
  grille.position.set(0, y + 0.24, half + 0.03)
  const grilleBar = new THREE.Mesh(new THREE.BoxGeometry(width * 0.44, 0.035, 0.07), assets.chromeMat)
  grilleBar.position.set(0, y + 0.25, half + 0.035)
  const plateRear = new THREE.Mesh(assets.plate, assets.plateMat)
  plateRear.position.set(0, y + 0.24, -half - 0.04)
  plateRear.rotation.y = Math.PI
  group.add(front, rear, grille, grilleBar, plateRear)
}

function buildVehicleMesh(
  kind: VehicleKind,
  colour: string,
  assets: SharedVehicleAssets,
): {
  group: THREE.Group
  wheels: THREE.Object3D[]
  headMat: THREE.MeshBasicMaterial
  tailMat: THREE.MeshBasicMaterial
  routeHeaderMat: THREE.MeshBasicMaterial | null
  interiorGlowMat: THREE.MeshBasicMaterial | null
  length: number
  halfWidth: number
  wheelRadius: number
} {
  const group = new THREE.Group()
  const bodyMat = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.32, metalness: 0.42 })
  const headMat = new THREE.MeshBasicMaterial({ color: "#fff4d8" })
  const tailMat = new THREE.MeshBasicMaterial({ color: "#ff3b30" })
  let routeHeaderMat: THREE.MeshBasicMaterial | null = null
  let interiorGlowMat: THREE.MeshBasicMaterial | null = null

  let length = 4.16
  let halfWidth = 0.94
  let wheelRadius = 0.33
  let wheels: THREE.Object3D[] = []

  if (kind !== "bus") {
    const profile = assets.profiles[kind]
    const body = new THREE.Mesh(profile.body, bodyMat)
    body.castShadow = true
    body.receiveShadow = true
    const cabin = new THREE.Mesh(profile.cabin, assets.glassMat)
    group.add(body, cabin)

    if (kind === "sedan") {
      length = 4.18
      halfWidth = 0.95
      wheels = addWheels(group, assets, [-0.86, 0.86], [-1.26, 1.28], 0.33, false)
      addMirrors(group, assets, 0.98, 0.95, 0.62)
      addBumpersAndGrille(group, assets, 1.78, length)
      // Slim painted B-pillar divider so windows read cleanly
      const bPillar = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.39, 0.1), bodyMat)
      bPillar.position.set(0, 1.11, -0.05)
      group.add(bPillar)
    } else if (kind === "hatchback") {
      length = 3.64
      halfWidth = 0.92
      wheels = addWheels(group, assets, [-0.82, 0.82], [-1.08, 1.12], 0.33, false)
      addMirrors(group, assets, 0.95, 0.95, 0.52)
      addBumpersAndGrille(group, assets, 1.72, length)
      const bPillar = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.42, 0.1), bodyMat)
      bPillar.position.set(0, 1.14, -0.15)
      group.add(bPillar)
    } else if (kind === "wagon") {
      length = 4.46
      halfWidth = 0.96
      wheels = addWheels(group, assets, [-0.87, 0.87], [-1.38, 1.34], 0.33, false)
      addMirrors(group, assets, 0.99, 0.96, 0.68)
      addBumpersAndGrille(group, assets, 1.8, length)
      for (const sx of [-0.66, 0.66]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 2.05), assets.trimMat)
        rail.position.set(sx, 1.47, -0.58)
        group.add(rail)
      }
      for (const sz of [-0.15, -1.08]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.42, 0.1), bodyMat)
        pillar.position.set(0, 1.14, sz)
        group.add(pillar)
      }
    } else if (kind === "pickup") {
      length = 4.72
      halfWidth = 1.0
      wheels = addWheels(group, assets, [-0.9, 0.9], [-1.42, 1.32], 0.35, false)
      addMirrors(group, assets, 1.04, 1.08, 0.84)
      addBumpersAndGrille(group, assets, 1.88, length, 0.4)
      const liner = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.12, 1.9), assets.bedMat)
      liner.position.set(0, 0.99, -1.26)
      const railL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 1.95), assets.trimMat)
      railL.position.set(-0.84, 1.05, -1.26)
      const railR = railL.clone()
      railR.position.x = 0.84
      group.add(liner, railL, railR)
    } else {
      // van
      length = 4.92
      halfWidth = 1.02
      wheels = addWheels(group, assets, [-0.92, 0.92], [-1.52, 1.46], 0.35, false)
      addMirrors(group, assets, 1.07, 1.15, 1.36)
      addBumpersAndGrille(group, assets, 1.94, length, 0.38)
      // Side door panel seam and rear glass
      const rub = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.1, 4.4), assets.trimMat)
      rub.position.set(0, 0.62, -0.04)
      const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.48, 0.06), assets.glassMat)
      rearGlass.position.set(0, 1.46, -2.42)
      const sidePanel = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.46, 2.7), assets.glassMat)
      sidePanel.position.set(0, 1.38, -0.65)
      group.add(rub, rearGlass, sidePanel)
    }

    addContactShadow(group, assets, halfWidth * 2, length)
    const nose = length * 0.5
    const lightXs = [-halfWidth + 0.34, halfWidth - 0.34]
    const lightY = kind === "pickup" || kind === "van" ? 0.68 : 0.6
    for (const lx of lightXs) {
      const head = new THREE.Mesh(assets.light, headMat)
      head.position.set(lx, lightY, nose + 0.025)
      const tail = new THREE.Mesh(assets.light, tailMat)
      tail.position.set(lx, lightY + 0.04, -nose - 0.025)
      tail.rotation.y = Math.PI
      group.add(head, tail)
    }
  } else {
    // Sculpted coastal Victoria transit bus (no corporate logos or brand text)
    length = 9.5
    halfWidth = 1.22
    wheelRadius = 0.44
    routeHeaderMat = new THREE.MeshBasicMaterial({ color: "#ffbf54" })
    interiorGlowMat = new THREE.MeshBasicMaterial({ color: "#ffe1ad" })

    const lowerHull = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.88, 9.42), assets.busLowerMat)
    lowerHull.position.y = 0.78
    lowerHull.castShadow = true
    lowerHull.receiveShadow = true

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.41, 0.16, 9.44), assets.busStripeMat)
    stripe.position.y = 1.24

    const upperHull = new THREE.Mesh(new THREE.BoxGeometry(2.36, 1.46, 9.38), assets.busUpperMat)
    upperHull.position.y = 2.02
    upperHull.castShadow = true
    upperHull.receiveShadow = true

    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.14, 9.1), assets.busUpperMat)
    roofCap.position.y = 2.8
    const hvacFront = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.24, 1.85), assets.busUpperMat)
    hvacFront.position.set(0, 2.94, 1.65)
    const hvacRear = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.22, 1.55), assets.trimMat)
    hvacRear.position.set(0, 2.93, -2.35)

    // Continuous recessed dark window band + subtle pillars + warm cabin strip
    const sideGlassL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.92, 8.2), assets.glassMat)
    sideGlassL.position.set(-1.18, 1.88, -0.05)
    const sideGlassR = sideGlassL.clone()
    sideGlassR.position.x = 1.18

    const cabinStrip = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.22, 7.6), interiorGlowMat)
    cabinStrip.position.set(0, 2.18, -0.05)

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.16, 1.08, 0.08), assets.glassMat)
    windshield.position.set(0, 1.72, 4.68)
    windshield.rotation.x = -0.06

    const routeSign = new THREE.Mesh(new THREE.PlaneGeometry(1.38, 0.22), routeHeaderMat)
    routeSign.position.set(0, 2.48, 4.71)

    const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.72, 0.07), assets.glassMat)
    rearGlass.position.set(0, 2.02, -4.7)

    // Vertical window mullions along both sides
    for (const wz of [-3.4, -2.0, -0.6, 0.8, 2.2, 3.55]) {
      const mullionL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.96, 0.14), assets.busLowerMat)
      mullionL.position.set(-1.19, 1.88, wz)
      const mullionR = mullionL.clone()
      mullionR.position.x = 1.19
      group.add(mullionL, mullionR)
    }

    // Folding front passenger doors (right/kerb side)
    const doorRecess = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.98, 1.02), assets.trimMat)
    doorRecess.position.set(-1.185, 1.38, 3.92)
    const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.48, 0.78), assets.glassMat)
    doorGlass.position.set(-1.19, 1.56, 3.92)

    // Bumpers and transit mirrors
    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.26, 0.24), assets.trimMat)
    frontBumper.position.set(0, 0.44, 4.68)
    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.26, 0.24), assets.trimMat)
    rearBumper.position.set(0, 0.44, -4.68)
    const plateRear = new THREE.Mesh(assets.plate, assets.plateMat)
    plateRear.position.set(0, 0.76, -4.72)
    plateRear.rotation.y = Math.PI
    for (const side of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.12), assets.trimMat)
      m.position.set(side * 1.3, 1.88, 4.55)
      const marker = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.08), assets.markerMat)
      marker.position.set(side * 0.92, 2.66, 4.71)
      group.add(m, marker)
    }

    group.add(
      lowerHull,
      stripe,
      upperHull,
      roofCap,
      hvacFront,
      hvacRear,
      sideGlassL,
      sideGlassR,
      cabinStrip,
      windshield,
      routeSign,
      rearGlass,
      doorRecess,
      doorGlass,
      frontBumper,
      rearBumper,
      plateRear,
    )
    wheels = addWheels(group, assets, [-1.1, 1.1], [-3.0, 2.75], 0.44, true)
    addContactShadow(group, assets, 2.45, length)

    for (const lx of [-0.88, 0.88]) {
      const head = new THREE.Mesh(assets.light, headMat)
      head.position.set(lx, 0.76, 4.72)
      const tail = new THREE.Mesh(assets.light, tailMat)
      tail.position.set(lx, 0.82, -4.72)
      tail.rotation.y = Math.PI
      group.add(head, tail)
    }
  }

  return { group, wheels, headMat, tailMat, routeHeaderMat, interiorGlowMat, length, halfWidth, wheelRadius }
}

function makeRoute(
  id: string,
  centre: readonly PathPoint[],
  laneOffset: number,
  reverse: boolean,
  pingPong: boolean,
  busAllowed: boolean,
): VehicleRoute {
  const directed = reverse ? reversePoints(centre) : [...centre]
  const lane = offsetPath(directed, laneOffset)
  return { id, path: buildPath(lane, false), pingPong, laneHalf: 2.35, busAllowed }
}

function buildRoutes(): VehicleRoute[] {
  return [
    makeRoute("douglas-nb", DOUGLAS_CENTRE, 3.5, true, true, true),
    makeRoute("douglas-sb", DOUGLAS_CENTRE, 3.5, false, true, true),
    makeRoute("government-nb", GOVERNMENT_CENTRE, 2.3, true, true, true),
    makeRoute("government-sb", GOVERNMENT_CENTRE, 2.3, false, true, true),
    makeRoute("fisgard-wb", FISGARD_CENTRE, 2.1, true, true, false),
    makeRoute("fisgard-eb", FISGARD_CENTRE, 2.1, false, true, false),
    makeRoute("store-nb", STORE_CENTRE, 2.0, true, true, false),
    makeRoute("store-sb", STORE_CENTRE, 2.0, false, true, false),
    makeRoute("pandora-wb", PANDORA_CENTRE, 2.0, false, true, true),
    makeRoute("herald-wb", HERALD_CENTRE, 1.8, true, true, false),
    makeRoute("herald-eb", HERALD_CENTRE, 1.8, false, true, false),
    makeRoute("johnson-eb", JOHNSON_CENTRE, 2.1, false, true, false),
    makeRoute("wharf-nb", WHARF_CENTRE, 1.9, true, true, false),
    makeRoute("wharf-sb", WHARF_CENTRE, 1.9, false, true, false),
    makeRoute("wharf-harbour-nb", WHARF_HARBOUR_CENTRE, 2.0, true, true, true),
    makeRoute("wharf-harbour-sb", WHARF_HARBOUR_CENTRE, 2.0, false, true, true),
    makeRoute("fort-eb", FORT_CENTRE, 2.0, false, true, true),
  ]
}

const KIND_CYCLE: VehicleKind[] = ["sedan", "hatchback", "wagon", "pickup", "van", "sedan", "hatchback", "bus"]

function kindForIndex(index: number, vansLeft: { n: number }, busesLeft: { n: number }, carsLeft: { n: number }): VehicleKind | null {
  const wanted = KIND_CYCLE[index % KIND_CYCLE.length]
  if (wanted === "van" && vansLeft.n > 0) {
    vansLeft.n--
    return "van"
  }
  if (wanted === "bus" && busesLeft.n > 0) {
    busesLeft.n--
    return "bus"
  }
  if (carsLeft.n > 0) {
    carsLeft.n--
    return wanted === "van" || wanted === "bus" ? "sedan" : wanted
  }
  if (vansLeft.n > 0) {
    vansLeft.n--
    return "van"
  }
  if (busesLeft.n > 0) {
    busesLeft.n--
    return "bus"
  }
  return null
}

function cruiseFor(kind: VehicleKind, index: number): number {
  if (kind === "bus") return 6.2 + (index % 3) * 0.25
  if (kind === "van") return 7.0 + (index % 4) * 0.2
  return 7.5 + (index % 5) * 0.28
}

/**
 * Ambient downtown traffic on verified Victoria OSM road lanes.
 * Road surface is at y = -0.15 in the OSM world frame.
 */
export function createStreetTraffic(quality: Quality = "medium"): StreetTrafficController {
  const group = new THREE.Group()
  const assets = makeSharedAssets()
  const routes = buildRoutes()
  const busRoutes = routes.filter((r) => r.busAllowed)
  const high = streetLifeCounts("high")
  const maxVehicles = high.cars + high.vans + high.buses
  const vehicles: TrafficVehicle[] = []

  const vansLeft = { n: high.vans }
  const busesLeft = { n: high.buses }
  const carsLeft = { n: high.cars }

  let busCursor = 0
  for (let i = 0; i < maxVehicles; i++) {
    const kind = kindForIndex(i, vansLeft, busesLeft, carsLeft)
    if (!kind) break
    const route = kind === "bus" ? busRoutes[busCursor++ % busRoutes.length] : routes[i % routes.length]
    const colour =
      kind === "bus"
        ? BUS_LOWER_COLOUR
        : kind === "van"
          ? VAN_COLOURS[i % VAN_COLOURS.length]
          : VEHICLE_COLOURS[i % VEHICLE_COLOURS.length]
    const built = buildVehicleMesh(kind, colour, assets)
    const onRoute = Math.floor(i / routes.length)
    const slots = Math.ceil(maxVehicles / routes.length)
    const anchor = routeAnchor(route.id)
    const seeded = anchor ? closestDistance(route.path, anchor[0], anchor[1]) : route.path.total * 0.35
    const stagger = 14 + (i % 5) * 8 + (onRoute * route.path.total) / slots
    const dist = ((seeded + stagger) % route.path.total + route.path.total) % route.path.total
    const sample = samplePath(route.path, dist)
    built.group.position.set(sample.x, ROAD_Y, sample.z)
    built.group.rotation.y = sample.yaw
    group.add(built.group)
    vehicles.push({
      index: i,
      kind,
      route,
      group: built.group,
      wheels: built.wheels,
      headMat: built.headMat,
      tailMat: built.tailMat,
      routeHeaderMat: built.routeHeaderMat,
      interiorGlowMat: built.interiorGlowMat,
      dist,
      cruise: cruiseFor(kind, i),
      speed: cruiseFor(kind, i),
      length: built.length,
      halfWidth: built.halfWidth,
      wheelRadius: built.wheelRadius,
    })
  }

  let activeQuality = quality
  let hidden = false

  const applyQualityVisibility = (): void => {
    const counts = streetLifeCounts(activeQuality)
    let cars = 0
    let vans = 0
    let buses = 0
    for (const vehicle of vehicles) {
      let show = false
      if (vehicle.kind === "van") {
        show = vans < counts.vans
        if (show) vans++
      } else if (vehicle.kind === "bus") {
        show = buses < counts.buses
        if (show) buses++
      } else {
        show = cars < counts.cars
        if (show) cars++
      }
      vehicle.group.userData.qualityVisible = show
      vehicle.group.visible = show && !hidden
    }
  }

  applyQualityVisibility()

  return {
    group,
    setQuality(next) {
      activeQuality = next
      applyQualityVisibility()
    },
    setHidden(next) {
      hidden = next
      group.visible = !next
      applyQualityVisibility()
    },
    blocked(x, z, radius = 0.3) {
      if (hidden) return false
      for (const vehicle of vehicles) {
        if (!vehicle.group.userData.qualityVisible) continue
        const halfL = vehicle.length * 0.5
        if (
          pointInOrientedBox(
            x,
            z,
            vehicle.group.position.x,
            vehicle.group.position.z,
            vehicle.group.rotation.y,
            vehicle.halfWidth,
            halfL,
            radius,
          )
        ) {
          return true
        }
      }
      return false
    },
    pushOut(x, z, radius = 0.3) {
      if (hidden) return null
      for (const vehicle of vehicles) {
        if (!vehicle.group.userData.qualityVisible) continue
        const cx = vehicle.group.position.x
        const cz = vehicle.group.position.z
        const yaw = vehicle.group.rotation.y
        const halfL = vehicle.length * 0.5
        const sinY = Math.sin(yaw)
        const cosY = Math.cos(yaw)
        const dx = x - cx
        const dz = z - cz
        const fwd = dx * sinY + dz * cosY
        const right = dx * cosY - dz * sinY
        const limitW = vehicle.halfWidth + radius + 0.08
        const limitL = halfL + radius + 0.08
        if (Math.abs(right) < limitW && Math.abs(fwd) < limitL) {
          const pushRight = right >= 0 ? limitW : -limitW
          const pushFwd = fwd >= 0 ? limitL : -limitL
          if (Math.abs(pushRight - right) <= Math.abs(pushFwd - fwd)) {
            return { x: cx + sinY * fwd + cosY * pushRight, z: cz + cosY * fwd - sinY * pushRight }
          }
          return { x: cx + sinY * pushFwd + cosY * right, z: cz + cosY * pushFwd - sinY * right }
        }
      }
      return null
    },
    getVehicleObstacles() {
      if (hidden) return []
      return vehicles
        .filter((v) => v.group.userData.qualityVisible)
        .map((v) => ({
          x: v.group.position.x,
          z: v.group.position.z,
          yaw: v.group.rotation.y,
          halfWidth: v.halfWidth,
          halfLength: v.length * 0.5,
        }))
    },
    debugVehicles() {
      return vehicles
        .filter((vehicle) => vehicle.group.userData.qualityVisible)
        .map((vehicle) => ({
          kind: vehicle.kind,
          routeId: vehicle.route.id,
          x: vehicle.group.position.x,
          z: vehicle.group.position.z,
          speed: vehicle.speed,
          dist: vehicle.dist,
        }))
    },
    update(dt, px, pz, nightWeight, duskWeight, obstacleBlocked) {
      if (hidden) return
      const lightGlow = Math.max(0.22, Math.min(1, nightWeight + duskWeight * 0.75))
      const cull = streetLifeCullDistance(activeQuality)
      const active: TrafficVehicle[] = []
      const byRoute = new Map<string, TrafficVehicle[]>()
      for (const vehicle of vehicles) {
        if (!vehicle.group.userData.qualityVisible) continue
        active.push(vehicle)
        const list = byRoute.get(vehicle.route.id) ?? []
        list.push(vehicle)
        byRoute.set(vehicle.route.id, list)
      }

      const targetSpeed = new Map<TrafficVehicle, number>()
      for (const list of byRoute.values()) {
        list.sort((a, b) => a.dist - b.dist)
        for (let i = 0; i < list.length; i++) {
          const vehicle = list[i]
          const ahead = list[(i + 1) % list.length]
          let gap = ahead.dist - vehicle.dist
          if (ahead === vehicle) gap = vehicle.route.path.total
          else if (gap < 0) gap += vehicle.route.path.total
          const minGap = vehicle.length * 0.5 + ahead.length * 0.5 + 3.8
          let cruise = followSpeed(gap, minGap, vehicle.cruise)

          const sample = samplePath(vehicle.route.path, vehicle.dist)
          const along = (px - sample.x) * sample.tx + (pz - sample.z) * sample.tz
          const lateral = Math.abs((px - sample.x) * -sample.tz + (pz - sample.z) * sample.tx)
          const yieldWidth = Math.max(vehicle.route.laneHalf, vehicle.halfWidth + 0.85)
          cruise = Math.min(cruise, yieldToPlayer(along, lateral, yieldWidth, cruise, vehicle.length * 0.5))

          if (obstacleBlocked && cruise > 0.05) {
            const probeDist = vehicle.length * 0.5 + 2.4
            if (obstacleBlocked(sample.x + sample.tx * probeDist, sample.z + sample.tz * probeDist, vehicle.halfWidth * 0.85)) {
              cruise = 0
            }
          }
          targetSpeed.set(vehicle, cruise)
        }
      }

      // Cross-route intersection avoidance with deterministic priority tie-break
      for (const vehicle of active) {
        let cruise = targetSpeed.get(vehicle) ?? vehicle.cruise
        const vx = vehicle.group.position.x
        const vz = vehicle.group.position.z
        const sample = samplePath(vehicle.route.path, vehicle.dist)
        const halfL = vehicle.length * 0.5

        for (const other of active) {
          if (other === vehicle || other.route === vehicle.route) continue
          const dx = other.group.position.x - vx
          const dz = other.group.position.z - vz
          if (dx * dx + dz * dz > 484) continue
          const along = dx * sample.tx + dz * sample.tz
          const otherHalfL = other.length * 0.5
          const maxAlong = halfL + otherHalfL + 4.4
          if (along <= 0 || along > maxAlong) continue
          const lateral = Math.abs(dx * -sample.tz + dz * sample.tx)
          if (lateral > vehicle.halfWidth + other.halfWidth + 0.85) continue

          // Deterministic tie-break so two perpendicular cars never deadlock indefinitely
          const bothSlow = vehicle.speed < 0.8 && other.speed < 0.8
          if (bothSlow && vehicle.index < other.index) continue
          const bumperGap = along - halfL - otherHalfL
          cruise = Math.min(cruise, followSpeed(bumperGap, 4.2, vehicle.cruise))
        }

        vehicle.speed += (cruise - vehicle.speed) * Math.min(1, dt * 3.4)
      }

      for (const vehicle of vehicles) {
        if (!vehicle.group.userData.qualityVisible) {
          vehicle.group.visible = false
          continue
        }
        vehicle.dist = wrapLoop(vehicle.dist + vehicle.speed * dt, vehicle.route.path.total)

        const sample = samplePath(vehicle.route.path, vehicle.dist)
        vehicle.group.position.set(sample.x, ROAD_Y, sample.z)
        vehicle.group.rotation.y = lerpAngle(vehicle.group.rotation.y, sample.yaw, 1 - Math.exp(-dt * 7))
        const spin = (vehicle.speed * dt) / vehicle.wheelRadius
        for (const wheel of vehicle.wheels) wheel.rotation.x += spin

        const braking = vehicle.speed < vehicle.cruise * 0.55
        vehicle.headMat.color.setRGB(lightGlow, lightGlow * 0.96, lightGlow * 0.85)
        const tail = braking ? Math.min(1, lightGlow + 0.35) : lightGlow
        vehicle.tailMat.color.setRGB(tail, 0.12 * tail, 0.1 * tail)
        if (vehicle.routeHeaderMat) {
          const amber = Math.max(0.55, lightGlow)
          vehicle.routeHeaderMat.color.setRGB(amber, amber * 0.72, amber * 0.25)
        }
        if (vehicle.interiorGlowMat) {
          const warm = 0.24 + lightGlow * 0.62
          vehicle.interiorGlowMat.color.setRGB(warm, warm * 0.86, warm * 0.64)
        }

        const dx = vehicle.group.position.x - px
        const dz = vehicle.group.position.z - pz
        vehicle.group.visible = dx * dx + dz * dz < cull * cull
      }
    },
  }
}

function wrapLoop(dist: number, total: number): number {
  if (total <= 1e-6) return 0
  return dist % total
}
