import * as THREE from "three"
import { shouldLoadNpc, shouldUnloadNpc } from "./memory"
import type { Quality } from "./quality"
import {
  CrowdSkinPool,
  maxSkinnedCrowdCount,
  pickCrowdModelUrl,
  type SkinnedCrowdHandle,
} from "./streetLifeSkins"
import {
  CENTENNIAL_SQUARE_LOOP,
  DRAGON_ALLEY_CENTRE,
  FAN_TAN_CENTRE,
  FISGARD_CENTRE,
  FISGARD_CORE,
  FORT_CENTRE,
  GOVERNMENT_CENTRE,
  HARBOUR_CAUSEWAY,
  HARBOUR_PROMENADE,
  HERALD_CENTRE,
  MARKET_SQUARE_LOOP,
  PANDORA_CENTRE,
  STORE_CENTRE,
  WHARF_CENTRE,
  WHARF_HARBOUR_CENTRE,
  buildPath,
  lerpAngle,
  closestDistance,
  offsetPath,
  routeAnchor,
  samplePath,
  steerAroundPlayer,
  streetLifeCounts,
  streetLifeCullDistance,
  type PathPoint,
  type SampledPath,
} from "./streetPaths"

export type StreetLifeKind = "bike" | "skater" | "scooter" | "pedestrian" | "jogger"

export type StreetLifeDebugAgent = {
  kind: StreetLifeKind
  routeId: string
  x: number
  z: number
}

export type StreetLifeUpdateOpts = {
  obstacleBlocked?: (x: number, z: number, r: number) => boolean
  vehicleBlocked?: (x: number, z: number, r: number) => boolean
}

export interface StreetLifeController {
  group: THREE.Group
  setQuality(quality: Quality): void
  setHidden(hidden: boolean): void
  blocked(x: number, z: number, radius?: number): boolean
  update(
    dt: number,
    px: number,
    pz: number,
    nightWeight: number,
    duskWeight: number,
    rainBlend: number,
    opts?: StreetLifeUpdateOpts,
  ): void
  debugAgents(): StreetLifeDebugAgent[]
}

type LifeRoute = {
  id: string
  path: SampledPath
  y: number
  narrow: boolean
  sidewalk: boolean
}

type LimbRig = {
  armL: THREE.Object3D
  armR: THREE.Object3D
  legL: THREE.Object3D
  legR: THREE.Object3D
  torso: THREE.Object3D
  headPivot: THREE.Object3D
}

type LifeAgent = {
  index: number
  kind: StreetLifeKind
  route: LifeRoute
  group: THREE.Group
  fallbackRoot: THREE.Group
  skinMount: THREE.Group
  skin: SkinnedCrowdHandle | null
  skinLoading: boolean
  rig: LimbRig
  wheels: THREE.Object3D[]
  umbrella: THREE.Object3D | null
  headMat: THREE.MeshBasicMaterial | null
  tailMat: THREE.MeshBasicMaterial | null
  dist: number
  dir: 1 | -1
  cruise: number
  phase: number
  avoidRadius: number
  avoidShift: number
  bodyRadius: number
  lateralOffset: number
  pauseTimer: number
}

const SIDEWALK_Y = 0
const ROAD_Y = -0.15

const COAT_COLOURS = ["#344b60", "#763638", "#355548", "#5e493b", "#2a3548", "#6d5244", "#44546d", "#7a4654", "#8a6842"]
const PANTS_COLOURS = ["#262f3e", "#3a352d", "#203048", "#3d3a36", "#2f333a"]
const SKIN_COLOURS = ["#f0cbb6", "#e5ba9e", "#d8a888", "#c99578", "#f2c8b4", "#a9785c"]
const HAIR_COLOURS = ["#2b2421", "#5a4638", "#1a191c", "#8a7048", "#c4b49a", "#6e422e"]
const SCARF_COLOURS = ["#9e3530", "#c99e4e", "#356c58", "#6d486e", "#355070"]
const SHOE_COLOURS = ["#24201e", "#4b3528", "#2d3238", "#3a2e25"]

type SharedLifeAssets = {
  head: THREE.SphereGeometry
  neck: THREE.CylinderGeometry
  torso: THREE.CapsuleGeometry
  coatSkirt: THREE.CylinderGeometry
  arm: THREE.CapsuleGeometry
  hand: THREE.SphereGeometry
  leg: THREE.CapsuleGeometry
  boot: THREE.BoxGeometry
  beanie: THREE.SphereGeometry
  beanieCuff: THREE.TorusGeometry
  bobHair: THREE.CylinderGeometry
  ponytail: THREE.CapsuleGeometry
  scarf: THREE.TorusGeometry
  scarfTail: THREE.BoxGeometry
  pack: THREE.BoxGeometry
  umbrella: THREE.ConeGeometry
  umbrellaStick: THREE.CylinderGeometry
  bikeTyre: THREE.TorusGeometry
  bikeRim: THREE.TorusGeometry
  scooterWheel: THREE.CylinderGeometry
  skateWheel: THREE.CylinderGeometry
  shadowGeo: THREE.CircleGeometry
  shadowMat: THREE.MeshBasicMaterial
  skinMats: THREE.MeshStandardMaterial[]
  coatMats: THREE.MeshStandardMaterial[]
  pantsMats: THREE.MeshStandardMaterial[]
  hairMats: THREE.MeshStandardMaterial[]
  scarfMats: THREE.MeshStandardMaterial[]
  shoeMats: THREE.MeshStandardMaterial[]
  metal: THREE.MeshStandardMaterial
  alloy: THREE.MeshStandardMaterial
  rubber: THREE.MeshStandardMaterial
  wood: THREE.MeshStandardMaterial
  helmet: THREE.MeshStandardMaterial
}

function mat(colour: string, roughness = 0.72, metalness = 0.04): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: colour, roughness, metalness })
}

function createPersonShadowTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null
  const canvas = document.createElement("canvas")
  canvas.width = 64
  canvas.height = 64
  const ctx = canvas.getContext("2d")
  if (!ctx) return null
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30)
  g.addColorStop(0, "rgba(12, 14, 18, 0.56)")
  g.addColorStop(1, "rgba(12, 14, 18, 0)")
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(canvas)
}

function makeSharedLifeAssets(): SharedLifeAssets {
  const bikeTyre = new THREE.TorusGeometry(0.32, 0.032, 8, 16)
  bikeTyre.rotateY(Math.PI / 2)
  const bikeRim = new THREE.TorusGeometry(0.285, 0.012, 6, 16)
  bikeRim.rotateY(Math.PI / 2)
  const scooterWheel = new THREE.CylinderGeometry(0.09, 0.09, 0.055, 10)
  scooterWheel.rotateZ(Math.PI / 2)
  const skateWheel = new THREE.CylinderGeometry(0.035, 0.035, 0.04, 8)
  skateWheel.rotateZ(Math.PI / 2)
  const shadowTex = createPersonShadowTexture()
  return {
    head: new THREE.SphereGeometry(0.112, 12, 10),
    neck: new THREE.CylinderGeometry(0.048, 0.055, 0.09, 8),
    torso: new THREE.CapsuleGeometry(0.155, 0.34, 6, 10),
    coatSkirt: new THREE.CylinderGeometry(0.18, 0.215, 0.28, 10),
    arm: new THREE.CapsuleGeometry(0.052, 0.34, 5, 8),
    hand: new THREE.SphereGeometry(0.042, 7, 6),
    leg: new THREE.CapsuleGeometry(0.078, 0.54, 5, 8),
    boot: new THREE.BoxGeometry(0.11, 0.09, 0.23),
    beanie: new THREE.SphereGeometry(0.122, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
    beanieCuff: new THREE.TorusGeometry(0.116, 0.022, 6, 12),
    bobHair: new THREE.CylinderGeometry(0.116, 0.128, 0.13, 10),
    ponytail: new THREE.CapsuleGeometry(0.036, 0.09, 4, 6),
    scarf: new THREE.TorusGeometry(0.092, 0.03, 6, 12),
    scarfTail: new THREE.BoxGeometry(0.055, 0.18, 0.022),
    pack: new THREE.BoxGeometry(0.24, 0.32, 0.13),
    umbrella: new THREE.ConeGeometry(0.46, 0.17, 10),
    umbrellaStick: new THREE.CylinderGeometry(0.012, 0.012, 0.74, 6),
    bikeTyre,
    bikeRim,
    scooterWheel,
    skateWheel,
    shadowGeo: new THREE.CircleGeometry(0.46, 14),
    shadowMat: new THREE.MeshBasicMaterial({
      map: shadowTex,
      color: "#090b0f",
      transparent: true,
      opacity: shadowTex ? 0.62 : 0.22,
      depthWrite: false,
    }),
    skinMats: SKIN_COLOURS.map((c) => mat(c, 0.62)),
    coatMats: COAT_COLOURS.map((c) => mat(c, 0.76)),
    pantsMats: PANTS_COLOURS.map((c) => mat(c, 0.82)),
    hairMats: HAIR_COLOURS.map((c) => mat(c, 0.68)),
    scarfMats: SCARF_COLOURS.map((c) => mat(c, 0.76)),
    shoeMats: SHOE_COLOURS.map((c) => mat(c, 0.58)),
    metal: mat("#3a424c", 0.36, 0.58),
    alloy: mat("#b6bec6", 0.28, 0.75),
    rubber: mat("#181a1e", 0.88),
    wood: mat("#8a6238", 0.7),
    helmet: mat("#d6d0c4", 0.42),
  }
}

function addShadowDisc(parent: THREE.Object3D, assets: SharedLifeAssets, scale = 1): void {
  const disc = new THREE.Mesh(assets.shadowGeo, assets.shadowMat)
  disc.rotation.x = -Math.PI / 2
  disc.position.y = 0.022
  disc.scale.set(scale, scale, 1)
  parent.add(disc)
}

function addArm(
  parent: THREE.Object3D,
  assets: SharedLifeAssets,
  coatMat: THREE.Material,
  skinMat: THREE.Material,
  x: number,
  y: number,
): THREE.Group {
  const pivot = new THREE.Group()
  pivot.position.set(x, y, 0)
  const arm = new THREE.Mesh(assets.arm, coatMat)
  arm.position.y = -0.22
  arm.castShadow = true
  const hand = new THREE.Mesh(assets.hand, skinMat)
  hand.position.y = -0.45
  pivot.add(arm, hand)
  parent.add(pivot)
  return pivot
}

function addLeg(
  parent: THREE.Object3D,
  assets: SharedLifeAssets,
  pantsMat: THREE.Material,
  shoeMat: THREE.Material,
  x: number,
  y: number,
): THREE.Group {
  const pivot = new THREE.Group()
  pivot.position.set(x, y, 0)
  const leg = new THREE.Mesh(assets.leg, pantsMat)
  // Top cap extends up to y = +0.02 inside the hips/pelvis so there is never a gap
  leg.position.y = -0.33
  leg.castShadow = true
  const boot = new THREE.Mesh(assets.boot, shoeMat)
  boot.position.set(0, -0.71, 0.045)
  boot.castShadow = true
  pivot.add(leg, boot)
  parent.add(pivot)
  return pivot
}

function buildPerson(
  assets: SharedLifeAssets,
  index: number,
  pose: "walk" | "ride" | "stand" | "skate",
): { root: THREE.Group; rig: LimbRig; umbrella: THREE.Group } {
  const root = new THREE.Group()
  const skin = assets.skinMats[index % assets.skinMats.length]
  const coat = assets.coatMats[index % assets.coatMats.length]
  const pants = assets.pantsMats[index % assets.pantsMats.length]
  const hair = assets.hairMats[index % assets.hairMats.length]
  const shoe = assets.shoeMats[index % assets.shoeMats.length]

  const torso = new THREE.Group()
  torso.position.y = 1.01
  const chest = new THREE.Mesh(assets.torso, coat)
  chest.scale.set(1.18, 1.0, 0.82)
  chest.castShadow = true
  torso.add(chest)

  // Solid pelvis bridge overlapping both torso bottom and thigh tops (zero gap in stride)
  const pelvis = new THREE.Mesh(assets.coatSkirt, pants)
  pelvis.position.y = -0.22
  pelvis.scale.set(0.95, 0.65, 0.72)
  torso.add(pelvis)

  // Longer winter coat hem on ~half of pedestrians
  if (index % 2 === 0 && pose !== "ride") {
    const skirt = new THREE.Mesh(assets.coatSkirt, coat)
    skirt.position.y = -0.2
    skirt.scale.set(1.06, 1.0, 0.82)
    skirt.castShadow = true
    torso.add(skirt)
  }

  if (index % 3 === 0) {
    const scarfMat = assets.scarfMats[index % assets.scarfMats.length]
    const scarf = new THREE.Mesh(assets.scarf, scarfMat)
    scarf.rotation.x = Math.PI / 2
    scarf.position.y = 0.27
    const tail = new THREE.Mesh(assets.scarfTail, scarfMat)
    tail.position.set(0.055, 0.16, 0.105)
    torso.add(scarf, tail)
  }

  if (index % 4 === 0) {
    const pack = new THREE.Mesh(assets.pack, assets.pantsMats[(index + 1) % assets.pantsMats.length])
    pack.position.set(0, 0.06, -0.155)
    pack.castShadow = true
    torso.add(pack)
  }

  const headPivot = new THREE.Group()
  headPivot.position.y = 0.35
  const neck = new THREE.Mesh(assets.neck, skin)
  neck.position.y = -0.02
  const head = new THREE.Mesh(assets.head, skin)
  head.position.y = 0.095
  head.scale.set(0.92, 1.05, 0.95)
  head.castShadow = true
  headPivot.add(neck, head)

  const hairCap = new THREE.Mesh(assets.head, hair)
  hairCap.position.set(0, 0.13, -0.015)
  hairCap.scale.set(0.98, 0.82, 1.02)
  headPivot.add(hairCap)

  if (index % 3 === 1) {
    const bob = new THREE.Mesh(assets.bobHair, hair)
    bob.position.set(0, 0.065, -0.02)
    headPivot.add(bob)
  } else if (index % 5 === 2) {
    const tail = new THREE.Mesh(assets.ponytail, hair)
    tail.position.set(0, 0.085, -0.098)
    tail.rotation.x = 0.28
    headPivot.add(tail)
  }

  if (index % 3 === 0) {
    const beanieMat = assets.coatMats[(index + 3) % assets.coatMats.length]
    const beanie = new THREE.Mesh(assets.beanie, beanieMat)
    beanie.position.y = 0.125
    const cuff = new THREE.Mesh(assets.beanieCuff, beanieMat)
    cuff.rotation.x = Math.PI / 2
    cuff.position.y = 0.13
    headPivot.add(beanie, cuff)
  }

  torso.add(headPivot)
  root.add(torso)

  const armL = addArm(root, assets, coat, skin, -0.225, 1.21)
  const armR = addArm(root, assets, coat, skin, 0.225, 1.21)
  const legL = addLeg(root, assets, pants, shoe, -0.09, 0.76)
  const legR = addLeg(root, assets, pants, shoe, 0.09, 0.76)

  // Subtle realistic height variation (1.60 m to 1.72 m, matching the hero scale)
  const heightScale = 0.94 + (index % 5) * 0.02
  root.scale.set(heightScale, heightScale, heightScale)

  if (pose === "ride") {
    torso.rotation.x = 0.32
    headPivot.rotation.x = -0.24
    armL.rotation.x = -0.82
    armR.rotation.x = -0.82
  } else if (pose === "stand") {
    armL.rotation.x = -0.95
    armR.rotation.x = -0.95
  } else if (pose === "skate") {
    torso.rotation.x = 0.14
    armL.rotation.z = 0.36
    armR.rotation.z = -0.36
  }

  const umbrella = new THREE.Group()
  const canopy = new THREE.Mesh(assets.umbrella, assets.coatMats[(index + 2) % assets.coatMats.length])
  canopy.position.y = 0.68
  const stick = new THREE.Mesh(assets.umbrellaStick, assets.metal)
  stick.position.y = 0.31
  umbrella.add(canopy, stick)
  umbrella.position.set(0.18, 1.22, 0.04)
  umbrella.visible = false
  root.add(umbrella)

  return { root, rig: { armL, armR, legL, legR, torso, headPivot }, umbrella }
}

function buildBike(assets: SharedLifeAssets, index: number): {
  group: THREE.Group
  personRoot: THREE.Group
  rig: LimbRig
  wheels: THREE.Object3D[]
  umbrella: THREE.Group
  headMat: THREE.MeshBasicMaterial
  tailMat: THREE.MeshBasicMaterial
} {
  const group = new THREE.Group()
  addShadowDisc(group, assets, 1.25)

  const frameMat = assets.coatMats[(index + 4) % assets.coatMats.length]
  const topTube = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.54, 6), frameMat)
  topTube.rotation.x = Math.PI / 2
  topTube.position.set(0, 0.72, 0.05)
  const downTube = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.62, 6), frameMat)
  downTube.rotation.x = -0.78
  downTube.position.set(0, 0.5, 0.12)
  const seatTube = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.54, 6), frameMat)
  seatTube.rotation.x = 0.25
  seatTube.position.set(0, 0.56, -0.14)
  const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.58, 6), assets.metal)
  fork.rotation.x = -0.32
  fork.position.set(0, 0.62, 0.38)
  const bars = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.48, 6), assets.alloy)
  bars.rotation.z = Math.PI / 2
  bars.position.set(0, 0.94, 0.32)
  const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.055, 0.24), assets.rubber)
  saddle.position.set(0, 0.84, -0.2)
  const rack = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.34), assets.metal)
  rack.position.set(0, 0.69, -0.44)
  group.add(topTube, downTube, seatTube, fork, bars, saddle, rack)

  const wheels: THREE.Object3D[] = []
  for (const wz of [-0.46, 0.46]) {
    const pivot = new THREE.Group()
    pivot.position.set(0, 0.32, wz)
    pivot.add(new THREE.Mesh(assets.bikeTyre, assets.rubber))
    pivot.add(new THREE.Mesh(assets.bikeRim, assets.alloy))
    group.add(pivot)
    wheels.push(pivot)
  }

  const person = buildPerson(assets, index, "ride")
  person.root.position.y = 0.2
  const helmet = new THREE.Mesh(assets.beanie, assets.helmet)
  helmet.position.y = 0.125
  helmet.scale.set(1.12, 0.92, 1.12)
  person.rig.headPivot.add(helmet)
  group.add(person.root)

  const headMat = new THREE.MeshBasicMaterial({ color: "#fff4d8" })
  const tailMat = new THREE.MeshBasicMaterial({ color: "#ff3b30" })
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), headMat)
  head.position.set(0, 0.92, 0.39)
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 5), tailMat)
  tail.position.set(0, 0.68, -0.62)
  group.add(head, tail)

  return { group, personRoot: person.root, rig: person.rig, wheels, umbrella: person.umbrella, headMat, tailMat }
}

function buildSkater(assets: SharedLifeAssets, index: number): {
  group: THREE.Group
  personRoot: THREE.Group
  rig: LimbRig
  wheels: THREE.Object3D[]
  umbrella: THREE.Group
} {
  const group = new THREE.Group()
  addShadowDisc(group, assets, 0.98)
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.036, 0.78), assets.wood)
  deck.position.y = 0.085
  deck.castShadow = true
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.012, 0.72), assets.rubber)
  grip.position.y = 0.105
  group.add(deck, grip)
  const wheels: THREE.Object3D[] = []
  for (const wx of [-0.085, 0.085]) {
    for (const wz of [-0.26, 0.26]) {
      const pivot = new THREE.Group()
      pivot.position.set(wx, 0.035, wz)
      pivot.add(new THREE.Mesh(assets.skateWheel, assets.rubber))
      group.add(pivot)
      wheels.push(pivot)
    }
  }
  const person = buildPerson(assets, index, "skate")
  person.root.position.y = 0.1
  group.add(person.root)
  return { group, personRoot: person.root, rig: person.rig, wheels, umbrella: person.umbrella }
}

function buildScooter(assets: SharedLifeAssets, index: number): {
  group: THREE.Group
  personRoot: THREE.Group
  rig: LimbRig
  wheels: THREE.Object3D[]
  umbrella: THREE.Group
  headMat: THREE.MeshBasicMaterial
  tailMat: THREE.MeshBasicMaterial
} {
  const group = new THREE.Group()
  addShadowDisc(group, assets, 1.0)
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.76), assets.metal)
  deck.position.y = 0.11
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 0.88, 6), assets.metal)
  stem.rotation.x = -0.14
  stem.position.set(0, 0.54, 0.28)
  const bars = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.44, 6), assets.alloy)
  bars.rotation.z = Math.PI / 2
  bars.position.set(0, 0.96, 0.22)
  group.add(deck, stem, bars)
  const wheels: THREE.Object3D[] = []
  for (const wz of [-0.3, 0.34]) {
    const pivot = new THREE.Group()
    pivot.position.set(0, 0.09, wz)
    pivot.add(new THREE.Mesh(assets.scooterWheel, assets.rubber))
    group.add(pivot)
    wheels.push(pivot)
  }
  const person = buildPerson(assets, index, "stand")
  person.root.position.y = 0.11
  group.add(person.root)

  const headMat = new THREE.MeshBasicMaterial({ color: "#f4fbff" })
  const tailMat = new THREE.MeshBasicMaterial({ color: "#ff3b30" })
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.036, 6, 5), headMat)
  head.position.set(0, 0.94, 0.28)
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.04), tailMat)
  tail.position.set(0, 0.13, -0.39)
  group.add(head, tail)
  return { group, personRoot: person.root, rig: person.rig, wheels, umbrella: person.umbrella, headMat, tailMat }
}

function sidewalkRoute(id: string, centre: readonly PathPoint[], offset: number, y = SIDEWALK_Y, narrow = false): LifeRoute {
  return { id, path: buildPath(offsetPath(centre, offset), false), y, narrow, sidewalk: y >= -0.02 }
}

function loopRoute(id: string, points: readonly PathPoint[], y = SIDEWALK_Y): LifeRoute {
  return { id, path: buildPath(points, true), y, narrow: false, sidewalk: true }
}

function buildLifeRoutes(): Record<StreetLifeKind, LifeRoute[]> {
  const bike: LifeRoute[] = [
    sidewalkRoute("pandora-bike", PANDORA_CENTRE, 3.0, ROAD_Y),
    sidewalkRoute("wharf-bike", WHARF_CENTRE, 2.4, ROAD_Y),
    sidewalkRoute("wharf-harbour-bike", WHARF_HARBOUR_CENTRE, 2.4, ROAD_Y),
    sidewalkRoute("government-bike", GOVERNMENT_CENTRE, 2.8, ROAD_Y),
    sidewalkRoute("fort-bike", FORT_CENTRE, 2.6, ROAD_Y),
    sidewalkRoute("store-bike", STORE_CENTRE, 2.5, ROAD_Y),
    sidewalkRoute("fisgard-bike", FISGARD_CORE, 2.8, ROAD_Y),
    sidewalkRoute("fisgard-bike-b", FISGARD_CORE, -2.8, ROAD_Y),
  ]
  const scooter: LifeRoute[] = [
    sidewalkRoute("pandora-scooter", PANDORA_CENTRE, -2.9, ROAD_Y),
    sidewalkRoute("government-scooter", GOVERNMENT_CENTRE, -2.7, ROAD_Y),
    sidewalkRoute("fisgard-scooter", FISGARD_CORE, -2.6, ROAD_Y),
    sidewalkRoute("government-scooter-b", GOVERNMENT_CENTRE, 2.7, ROAD_Y),
    sidewalkRoute("store-scooter", STORE_CENTRE, -2.4, ROAD_Y),
    sidewalkRoute("wharf-scooter", WHARF_CENTRE, -2.3, ROAD_Y),
  ]
  const skater: LifeRoute[] = [
    sidewalkRoute("store-skate", STORE_CENTRE, 5.4),
    sidewalkRoute("fisgard-skate", FISGARD_CORE, 6.2),
    sidewalkRoute("government-skate", GOVERNMENT_CENTRE, 7.0),
    loopRoute("market-skate", MARKET_SQUARE_LOOP),
    loopRoute("centennial-skate", CENTENNIAL_SQUARE_LOOP),
    sidewalkRoute("harbour-skate", HARBOUR_PROMENADE, 0),
    sidewalkRoute("causeway-skate", HARBOUR_CAUSEWAY, 0),
  ]
  const walk: LifeRoute[] = [
    sidewalkRoute("fisgard-walk-n", FISGARD_CORE, 6.4),
    sidewalkRoute("fisgard-walk-s", FISGARD_CORE, -6.4),
    sidewalkRoute("fisgard-walk-n-b", FISGARD_CORE, 6.4),
    sidewalkRoute("fisgard-walk-s-b", FISGARD_CORE, -6.4),
    sidewalkRoute("fisgard-walk-n2", FISGARD_CENTRE, 6.4),
    sidewalkRoute("store-walk-e", STORE_CENTRE, 5.6),
    sidewalkRoute("store-walk-w", STORE_CENTRE, -5.6),
    sidewalkRoute("store-walk-core", STORE_CENTRE, 5.6),
    sidewalkRoute("government-walk-e", GOVERNMENT_CENTRE, 7.2),
    sidewalkRoute("government-walk-w", GOVERNMENT_CENTRE, -7.2),
    sidewalkRoute("government-walk-core", GOVERNMENT_CENTRE, 7.2),
    sidewalkRoute("pandora-walk", PANDORA_CENTRE, 6.6),
    sidewalkRoute("herald-walk", HERALD_CENTRE, 6.0),
    sidewalkRoute("fan-tan-walk", FAN_TAN_CENTRE, 0, SIDEWALK_Y, true),
    sidewalkRoute("dragon-walk", DRAGON_ALLEY_CENTRE, 0, SIDEWALK_Y, true),
    loopRoute("market-walk", MARKET_SQUARE_LOOP),
    loopRoute("centennial-walk", CENTENNIAL_SQUARE_LOOP),
    sidewalkRoute("harbour-walk", HARBOUR_PROMENADE, 1.2),
    sidewalkRoute("causeway-walk", HARBOUR_CAUSEWAY, 1.0),
  ]
  return { bike, scooter, skater, pedestrian: walk, jogger: walk.filter((r) => !r.narrow) }
}

function wrapSeed(dist: number, total: number): number {
  if (total <= 1e-6) return 0
  const wrapped = dist % total
  return wrapped < 0 ? wrapped + total : wrapped
}

function cruiseFor(kind: StreetLifeKind, index: number): number {
  if (kind === "bike") return 4.6 + (index % 3) * 0.25
  if (kind === "scooter") return 5.4 + (index % 3) * 0.3
  if (kind === "skater") return 3.3 + (index % 3) * 0.2
  if (kind === "jogger") return 2.7 + (index % 3) * 0.15
  return 1.15 + (index % 4) * 0.08
}

function bodyRadiusFor(kind: StreetLifeKind): number {
  if (kind === "bike") return 0.52
  if (kind === "scooter" || kind === "skater") return 0.44
  return 0.36
}

function animateAgent(agent: LifeAgent, dt: number, rainBlend: number, lightGlow: number, blink: number, paused: boolean): void {
  const moving = paused ? 0 : agent.cruise
  if (!paused) {
    agent.phase += dt * (agent.kind === "jogger" ? 8.4 : agent.kind === "bike" ? 7.2 : agent.kind === "skater" ? 5.6 : 4.4)
  }
  const swing = paused ? 0 : Math.sin(agent.phase)
  if (agent.kind === "bike") {
    agent.rig.legL.rotation.x = swing * 0.65
    agent.rig.legR.rotation.x = -swing * 0.65
    agent.rig.armL.rotation.x = -0.82
    agent.rig.armR.rotation.x = -0.82
  } else if (agent.kind === "scooter") {
    agent.rig.legL.rotation.x = 0.04
    agent.rig.legR.rotation.x = -0.02
    agent.rig.torso.position.y = 1.01 + Math.abs(swing) * 0.012
  } else if (agent.kind === "skater") {
    const kick = paused ? 0 : Math.max(0, Math.sin(agent.phase * 0.55))
    agent.rig.legL.rotation.x = swing * 0.16
    agent.rig.legR.rotation.x = -kick * 0.9
    agent.group.rotation.z = paused ? 0 : Math.sin(agent.phase * 0.7) * 0.1
  } else {
    const amp = agent.kind === "jogger" ? 0.6 : 0.4
    agent.rig.legL.rotation.x = swing * amp
    agent.rig.legR.rotation.x = -swing * amp
    agent.rig.armL.rotation.x = -swing * amp * 0.72
    agent.rig.armR.rotation.x = swing * amp * 0.72
    agent.rig.torso.position.y = 1.01 + Math.abs(swing) * (agent.kind === "jogger" ? 0.028 : 0.016)
    agent.rig.torso.rotation.y = swing * 0.06
  }

  if (agent.umbrella) agent.umbrella.visible = rainBlend > 0.35 && agent.kind !== "bike" && agent.kind !== "scooter"
  if (agent.headMat) {
    agent.headMat.color.setRGB(lightGlow, lightGlow * 0.97, lightGlow * 0.88)
  }
  if (agent.tailMat) {
    const glow = agent.kind === "bike" ? lightGlow * (0.45 + 0.55 * blink) : lightGlow
    agent.tailMat.color.setRGB(glow, 0.12 * glow, 0.1 * glow)
  }

  const spin = (moving * dt) / (agent.kind === "scooter" ? 0.09 : agent.kind === "skater" ? 0.035 : 0.32)
  for (const wheel of agent.wheels) wheel.rotation.x += spin * agent.dir
}

const SIDE_OFFSETS = [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8]

/**
 * Ambient cyclists, skateboarders, e-scooter riders, walkers, and joggers
 * on Victoria sidewalks, bike corridors, alleys, plazas, and the harbour.
 */
export function createStreetLife(quality: Quality = "medium"): StreetLifeController {
  const group = new THREE.Group()
  const assets = makeSharedLifeAssets()
  const skinPool = new CrowdSkinPool()
  const routes = buildLifeRoutes()
  const high = streetLifeCounts("high")
  const agents: LifeAgent[] = []
  let globalIndex = 0

  const spawnKind = (kind: StreetLifeKind, count: number): void => {
    const pool = routes[kind]
    for (let i = 0; i < count; i++) {
      const idx = globalIndex++
      const route = pool[i % pool.length]
      const slots = Math.max(1, Math.ceil(count / pool.length))
      const onRoute = Math.floor(i / pool.length)
      const anchor = routeAnchor(route.id)
      const seeded = anchor ? closestDistance(route.path, anchor[0], anchor[1]) : route.path.total * 0.4
      const stagger = 8 + (i % 6) * 5.5 + onRoute * (route.path.total / slots)
      const dist = wrapSeed(seeded + stagger, route.path.total)
      let groupMesh: THREE.Group
      let fallbackRoot: THREE.Group
      let rig: LimbRig
      let wheels: THREE.Object3D[]
      let umbrella: THREE.Group
      let headMat: THREE.MeshBasicMaterial | null = null
      let tailMat: THREE.MeshBasicMaterial | null = null
      if (kind === "bike") {
        const bike = buildBike(assets, i + 3)
        groupMesh = bike.group
        fallbackRoot = bike.personRoot
        rig = bike.rig
        wheels = bike.wheels
        umbrella = bike.umbrella
        headMat = bike.headMat
        tailMat = bike.tailMat
      } else if (kind === "scooter") {
        const scooter = buildScooter(assets, i + 7)
        groupMesh = scooter.group
        fallbackRoot = scooter.personRoot
        rig = scooter.rig
        wheels = scooter.wheels
        umbrella = scooter.umbrella
        headMat = scooter.headMat
        tailMat = scooter.tailMat
      } else if (kind === "skater") {
        const skater = buildSkater(assets, i + 11)
        groupMesh = skater.group
        fallbackRoot = skater.personRoot
        rig = skater.rig
        wheels = skater.wheels
        umbrella = skater.umbrella
      } else {
        const person = buildPerson(assets, i + (kind === "jogger" ? 17 : 1), "walk")
        groupMesh = new THREE.Group()
        addShadowDisc(groupMesh, assets, 0.92)
        fallbackRoot = person.root
        groupMesh.add(person.root)
        rig = person.rig
        wheels = []
        umbrella = person.umbrella
      }
      // Reparent umbrella onto agent root so it remains visible when the skinned Mixamo mesh replaces fallbackRoot
      if (umbrella.parent !== groupMesh) {
        const uy = kind === "bike" ? 1.4 : 1.28
        umbrella.position.set(0.24, uy, 0.06)
        groupMesh.add(umbrella)
      }
      const skinMount = new THREE.Group()
      groupMesh.add(skinMount)

      const sample = samplePath(route.path, dist)
      groupMesh.position.set(sample.x, route.y, sample.z)
      groupMesh.rotation.y = sample.yaw
      group.add(groupMesh)
      agents.push({
        index: idx,
        kind,
        route,
        group: groupMesh,
        fallbackRoot,
        skinMount,
        skin: null,
        skinLoading: false,
        rig,
        wheels,
        umbrella,
        headMat,
        tailMat,
        dist,
        dir: i % 2 === 0 ? 1 : -1,
        cruise: cruiseFor(kind, i),
        phase: i * 0.7,
        avoidRadius: route.narrow ? 1.85 : kind === "pedestrian" || kind === "jogger" ? 1.7 : 2.1,
        avoidShift: route.narrow ? 0.48 : 0.85,
        bodyRadius: route.narrow ? 0.24 : bodyRadiusFor(kind),
        lateralOffset: 0,
        pauseTimer: 0,
      })
    }
  }

  spawnKind("bike", high.bikes)
  spawnKind("scooter", high.scooters)
  spawnKind("skater", high.skaters)
  spawnKind("pedestrian", high.pedestrians)
  spawnKind("jogger", high.joggers)

  let activeQuality = quality
  let hidden = false
  let blinkClock = 0
  let lastPx = 0
  let lastPz = 0

  const releaseAgentSkin = (agent: LifeAgent): void => {
    if (agent.skin) {
      agent.skin.release()
      agent.skin = null
    }
    agent.fallbackRoot.visible = true
  }

  const applyQualityVisibility = (): void => {
    const counts = streetLifeCounts(activeQuality)
    const skinCap = maxSkinnedCrowdCount(activeQuality)
    const seen: Record<StreetLifeKind, number> = { bike: 0, scooter: 0, skater: 0, pedestrian: 0, jogger: 0 }
    const limit: Record<StreetLifeKind, number> = {
      bike: counts.bikes,
      scooter: counts.scooters,
      skater: counts.skaters,
      pedestrian: counts.pedestrians,
      jogger: counts.joggers,
    }
    let skinsKept = 0
    for (const agent of agents) {
      const show = seen[agent.kind] < limit[agent.kind]
      if (show) seen[agent.kind]++
      agent.group.userData.qualityVisible = show
      agent.group.visible = show && !hidden
      if (!show || hidden) {
        releaseAgentSkin(agent)
      } else if (agent.skin) {
        if (skinsKept >= skinCap) releaseAgentSkin(agent)
        else skinsKept += 1
      }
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
      for (const agent of agents) {
        if (!agent.group.userData.qualityVisible) continue
        const dx = x - agent.group.position.x
        const dz = z - agent.group.position.z
        const hitR = agent.bodyRadius + radius
        if (dx * dx + dz * dz < hitR * hitR) return true
      }
      return false
    },
    debugAgents() {
      return agents
        .filter((agent) => agent.group.userData.qualityVisible)
        .map((agent) => ({
          kind: agent.kind,
          routeId: agent.route.id,
          x: agent.group.position.x,
          z: agent.group.position.z,
        }))
    },
    update(dt, px, pz, nightWeight, duskWeight, rainBlend, opts) {
      if (hidden) return
      lastPx = px
      lastPz = pz
      blinkClock += dt
      const blink = 0.5 + 0.5 * Math.sin(blinkClock * 7.5)
      const lightGlow = Math.max(0.18, Math.min(1, nightWeight + duskWeight * 0.8))
      const cull = streetLifeCullDistance(activeQuality)
      const obstacleBlocked = opts?.obstacleBlocked
      const vehicleBlocked = opts?.vehicleBlocked
      const skinCap = maxSkinnedCrowdCount(activeQuality)
      const candidates: Array<{ agent: LifeAgent; dist: number; speed: number }> = []
      const active: LifeAgent[] = []
      for (const a of agents) {
        if (a.group.userData.qualityVisible) active.push(a)
        else a.group.visible = false
      }

      for (const agent of active) {
        const probe = samplePath(agent.route.path, agent.dist)
        const dirTx = probe.tx * agent.dir
        const dirTz = probe.tz * agent.dir
        const nx = -dirTz
        const nz = dirTx

        const steered = steerAroundPlayer(
          probe.x + nx * agent.lateralOffset,
          probe.z + nz * agent.lateralOffset,
          dirTx,
          dirTz,
          px,
          pz,
          agent.avoidRadius,
          agent.avoidShift,
        )

        let desiredOffset = agent.lateralOffset
        let paused = false

        // Pairwise separation from nearby street-life agents
        for (const other of active) {
          if (other === agent) continue
          const dx = agent.group.position.x - other.group.position.x
          const dz = agent.group.position.z - other.group.position.z
          const d2 = dx * dx + dz * dz
          if (d2 > 2.56 || d2 < 1e-6) continue
          const push = (1.6 - Math.sqrt(d2)) * 0.25
          desiredOffset += (dx * nx + dz * nz >= 0 ? 1 : -1) * push
        }

        // Static building/prop avoidance + vehicle yielding on lookahead
        const lookDist = agent.dist + agent.dir * (agent.kind === "bike" || agent.kind === "scooter" ? 2.2 : 1.45)
        const ahead = samplePath(agent.route.path, lookDist)
        if (vehicleBlocked) {
          const vx = ahead.x + nx * desiredOffset
          const vz = ahead.z + nz * desiredOffset
          if (vehicleBlocked(vx, vz, agent.bodyRadius + 0.55)) {
            paused = true
          }
        }
        if (obstacleBlocked && !paused) {
          const checkClear = (lat: number) =>
            !obstacleBlocked(ahead.x + nx * lat, ahead.z + nz * lat, agent.bodyRadius)
          if (!checkClear(desiredOffset)) {
            let found: number | null = null
            for (const candidate of SIDE_OFFSETS) {
              const lat = agent.route.narrow ? candidate * 0.35 : candidate
              if (checkClear(lat)) {
                found = lat
                break
              }
            }
            if (found !== null) {
              desiredOffset = found
            } else {
              // Fully blocked ahead: reverse smoothly instead of clipping through a wall/bench
              agent.pauseTimer += dt
              paused = true
              if (agent.pauseTimer > 0.35 && !agent.route.path.loop) {
                agent.dir = agent.dir === 1 ? -1 : 1
                agent.pauseTimer = 0
              }
            }
          } else {
            agent.pauseTimer = 0
            // Gently relax lateral offset back toward route centre when clear
            if (checkClear(0)) desiredOffset *= 0.85
          }
        }

        desiredOffset = Math.max(agent.route.narrow ? -0.52 : -1.8, Math.min(agent.route.narrow ? 0.52 : 1.8, desiredOffset))
        agent.lateralOffset += (desiredOffset - agent.lateralOffset) * (1 - Math.exp(-dt * 5.2))

        const speed = paused ? 0 : agent.cruise * (steered.slowed ? 0.35 : 1)
        agent.dist += agent.dir * speed * dt
        if (agent.route.path.loop) {
          if (agent.dist > agent.route.path.total) agent.dist -= agent.route.path.total
          if (agent.dist < 0) agent.dist += agent.route.path.total
        } else if (agent.dist > agent.route.path.total) {
          agent.dist = agent.route.path.total
          agent.dir = -1
        } else if (agent.dist < 0) {
          agent.dist = 0
          agent.dir = 1
        }

        const sample = samplePath(agent.route.path, agent.dist)
        const sTx = sample.tx * agent.dir
        const sTz = sample.tz * agent.dir
        const sNx = -sTz
        const sNz = sTx
        const basePlaced = steerAroundPlayer(
          sample.x + sNx * agent.lateralOffset,
          sample.z + sNz * agent.lateralOffset,
          sTx,
          sTz,
          px,
          pz,
          agent.avoidRadius,
          agent.avoidShift,
        )
        let fx = basePlaced.x
        let fz = basePlaced.z
        if (obstacleBlocked && obstacleBlocked(fx, fz, agent.bodyRadius)) {
          const rx = sample.x + sNx * agent.lateralOffset
          const rz = sample.z + sNz * agent.lateralOffset
          const shiftX = basePlaced.x - rx
          const shiftZ = basePlaced.z - rz
          const fallbacks: Array<[number, number]> = [
            [rx + shiftX * 0.5, rz + shiftZ * 0.5],
            [rx + shiftX * 0.25, rz + shiftZ * 0.25],
            [rx - shiftX, rz - shiftZ],
            [rx - shiftX * 0.5, rz - shiftZ * 0.5],
            [rx, rz],
          ]
          let resolved = false
          for (const [cx, cz] of fallbacks) {
            if (!obstacleBlocked(cx, cz, agent.bodyRadius)) {
              fx = cx
              fz = cz
              resolved = true
              break
            }
          }
          if (!resolved) {
            // Never push into a building or prop while sidestepping the player
            fx = agent.group.position.x
            fz = agent.group.position.z
            paused = true
          }
        }
        const yaw = agent.dir === 1 ? sample.yaw : sample.yaw + Math.PI
        agent.group.position.set(fx, agent.route.y, fz)
        agent.group.rotation.y = lerpAngle(agent.group.rotation.y, yaw, 1 - Math.exp(-dt * 8))
        if (agent.kind !== "skater") agent.group.rotation.z = 0
        animateAgent(agent, dt, rainBlend, lightGlow, blink, paused)

        const dx = fx - px
        const dz = fz - pz
        const distToPlayer = Math.hypot(dx, dz)
        agent.group.visible = dx * dx + dz * dz < cull * cull
        candidates.push({ agent, dist: distToPlayer, speed: paused ? 0 : speed })
      }

      // Allocate skinned Mixamo GLBs strictly closest-first so foreground pedestrians are always skinned
      candidates.sort((a, b) => a.dist - b.dist)
      const wantSkin = new Set<LifeAgent>()
      for (let i = 0; i < candidates.length && i < skinCap; i++) {
        if (shouldLoadNpc(candidates[i].dist)) wantSkin.add(candidates[i].agent)
      }
      for (const { agent, dist } of candidates) {
        if (agent.skin && (!wantSkin.has(agent) || shouldUnloadNpc(dist))) {
          releaseAgentSkin(agent)
        }
      }
      for (const { agent, dist, speed } of candidates) {
        if (!agent.skin && !agent.skinLoading && wantSkin.has(agent) && skinPool.activeCount() < skinCap) {
          agent.skinLoading = true
          const url = pickCrowdModelUrl(agent.index, activeQuality)
          void skinPool
            .acquire(url, agent.kind, agent.phase)
            .then((handle) => {
              if (!handle) return
              const liveDist = Math.hypot(agent.group.position.x - lastPx, agent.group.position.z - lastPz)
              if (
                hidden ||
                !agent.group.userData.qualityVisible ||
                shouldUnloadNpc(liveDist) ||
                skinPool.activeCount() > maxSkinnedCrowdCount(activeQuality)
              ) {
                handle.release()
                return
              }
              agent.skin = handle
              agent.skinMount.add(handle.model)
              agent.fallbackRoot.visible = false
            })
            .finally(() => {
              agent.skinLoading = false
            })
        }
        if (agent.skin) {
          agent.skin.update(dt, speed, dist <= 40)
        }
      }
    },
  }
}
