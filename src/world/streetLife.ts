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

export interface StreetLifeController {
  group: THREE.Group
  setQuality(quality: Quality): void
  setHidden(hidden: boolean): void
  update(
    dt: number,
    px: number,
    pz: number,
    nightWeight: number,
    duskWeight: number,
    rainBlend: number,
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
}

const SIDEWALK_Y = 0
const ROAD_Y = -0.15

const COAT_COLOURS = ["#3d4c5c", "#6b3a38", "#3f5348", "#5a4a3c", "#2f3a4a", "#6a5348", "#445066", "#704850"]
const PANTS_COLOURS = ["#2a3140", "#3a342c", "#243044", "#3c3834"]
const SKIN_COLOURS = ["#f0cbb6", "#e5ba9e", "#d8a888", "#c99578", "#f2c8b4"]
const HAIR_COLOURS = ["#2b2421", "#5a4638", "#1a191c", "#8a7048", "#c4b49a"]
const SCARF_COLOURS = ["#8e3430", "#c4a05a", "#3d6a58", "#6a4a68"]

type SharedLifeAssets = {
  head: THREE.SphereGeometry
  torso: THREE.BoxGeometry
  limb: THREE.BoxGeometry
  beanie: THREE.SphereGeometry
  scarf: THREE.TorusGeometry
  pack: THREE.BoxGeometry
  umbrella: THREE.ConeGeometry
  umbrellaStick: THREE.CylinderGeometry
  bikeWheel: THREE.TorusGeometry
  scooterWheel: THREE.CylinderGeometry
  skateWheel: THREE.CylinderGeometry
  skinMats: THREE.MeshStandardMaterial[]
  coatMats: THREE.MeshStandardMaterial[]
  pantsMats: THREE.MeshStandardMaterial[]
  hairMats: THREE.MeshStandardMaterial[]
  scarfMats: THREE.MeshStandardMaterial[]
  metal: THREE.MeshStandardMaterial
  rubber: THREE.MeshStandardMaterial
  wood: THREE.MeshStandardMaterial
  helmet: THREE.MeshStandardMaterial
}

function mat(colour: string, roughness = 0.72): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: colour, roughness, metalness: 0.04 })
}

function makeSharedLifeAssets(): SharedLifeAssets {
  const bikeWheel = new THREE.TorusGeometry(0.32, 0.035, 6, 12)
  bikeWheel.rotateY(Math.PI / 2)
  const scooterWheel = new THREE.CylinderGeometry(0.09, 0.09, 0.05, 8)
  scooterWheel.rotateZ(Math.PI / 2)
  const skateWheel = new THREE.CylinderGeometry(0.035, 0.035, 0.04, 8)
  skateWheel.rotateZ(Math.PI / 2)
  return {
    head: new THREE.SphereGeometry(0.13, 8, 6),
    torso: new THREE.BoxGeometry(0.34, 0.46, 0.2),
    limb: new THREE.BoxGeometry(0.09, 0.38, 0.09),
    beanie: new THREE.SphereGeometry(0.135, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55),
    scarf: new THREE.TorusGeometry(0.11, 0.028, 6, 12),
    pack: new THREE.BoxGeometry(0.22, 0.28, 0.12),
    umbrella: new THREE.ConeGeometry(0.42, 0.16, 8),
    umbrellaStick: new THREE.CylinderGeometry(0.012, 0.012, 0.7, 6),
    bikeWheel,
    scooterWheel,
    skateWheel,
    skinMats: SKIN_COLOURS.map((c) => mat(c, 0.62)),
    coatMats: COAT_COLOURS.map((c) => mat(c, 0.78)),
    pantsMats: PANTS_COLOURS.map((c) => mat(c, 0.82)),
    hairMats: HAIR_COLOURS.map((c) => mat(c, 0.7)),
    scarfMats: SCARF_COLOURS.map((c) => mat(c, 0.74)),
    metal: mat("#4a5158", 0.38),
    rubber: mat("#1a1c20", 0.88),
    wood: mat("#8a6238", 0.7),
    helmet: mat("#d8d2c4", 0.45),
  }
}

function addLimb(parent: THREE.Object3D, geo: THREE.BufferGeometry, material: THREE.Material, x: number, y: number): THREE.Group {
  const pivot = new THREE.Group()
  pivot.position.set(x, y, 0)
  const mesh = new THREE.Mesh(geo, material)
  mesh.position.y = -0.18
  mesh.castShadow = true
  pivot.add(mesh)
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
  const torso = new THREE.Mesh(assets.torso, coat)
  torso.position.y = 1.08
  torso.castShadow = true
  const head = new THREE.Mesh(assets.head, skin)
  head.position.y = 1.44
  head.castShadow = true
  const hairCap = new THREE.Mesh(assets.head, hair)
  hairCap.position.y = 1.5
  hairCap.scale.set(1.02, 0.72, 1.02)
  root.add(torso, head, hairCap)

  if (index % 3 !== 1) {
    const beanie = new THREE.Mesh(assets.beanie, assets.coatMats[(index + 3) % assets.coatMats.length])
    beanie.position.y = 1.52
    root.add(beanie)
  }
  if (index % 2 === 0) {
    const scarf = new THREE.Mesh(assets.scarf, assets.scarfMats[index % assets.scarfMats.length])
    scarf.rotation.x = Math.PI / 2
    scarf.position.y = 1.28
    root.add(scarf)
  }
  if (index % 4 === 0) {
    const pack = new THREE.Mesh(assets.pack, assets.pantsMats[(index + 1) % assets.pantsMats.length])
    pack.position.set(0, 1.1, -0.16)
    root.add(pack)
  }

  const armL = addLimb(root, assets.limb, coat, -0.22, 1.26)
  const armR = addLimb(root, assets.limb, coat, 0.22, 1.26)
  const legL = addLimb(root, assets.limb, pants, -0.09, 0.84)
  const legR = addLimb(root, assets.limb, pants, 0.09, 0.84)

  if (pose === "ride") {
    torso.rotation.x = 0.28
    armL.rotation.x = -0.85
    armR.rotation.x = -0.85
  } else if (pose === "stand") {
    armL.rotation.x = -1.05
    armR.rotation.x = -1.05
  } else if (pose === "skate") {
    torso.rotation.x = 0.12
    armL.rotation.z = 0.35
    armR.rotation.z = -0.35
  }

  const umbrella = new THREE.Group()
  const canopy = new THREE.Mesh(assets.umbrella, assets.coatMats[(index + 2) % assets.coatMats.length])
  canopy.position.y = 0.62
  const stick = new THREE.Mesh(assets.umbrellaStick, assets.metal)
  stick.position.y = 0.28
  umbrella.add(canopy, stick)
  umbrella.position.set(0.18, 1.22, 0.04)
  umbrella.visible = false
  root.add(umbrella)

  return { root, rig: { armL, armR, legL, legR, torso }, umbrella }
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
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.92), assets.metal)
  frame.position.set(0, 0.52, 0)
  const stem = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.42, 0.05), assets.metal)
  stem.position.set(0, 0.72, 0.38)
  const bars = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.04, 0.04), assets.metal)
  bars.position.set(0, 0.92, 0.4)
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.22), assets.rubber)
  seat.position.set(0, 0.78, -0.18)
  group.add(frame, stem, bars, seat)

  const wheels: THREE.Object3D[] = []
  for (const wz of [-0.42, 0.42]) {
    const pivot = new THREE.Group()
    pivot.position.set(0, 0.32, wz)
    pivot.add(new THREE.Mesh(assets.bikeWheel, assets.rubber))
    group.add(pivot)
    wheels.push(pivot)
  }

  const person = buildPerson(assets, index, "ride")
  person.root.position.y = 0.18
  const helmet = new THREE.Mesh(assets.head, assets.helmet)
  helmet.position.y = 1.5
  helmet.scale.set(1.12, 0.7, 1.12)
  person.root.add(helmet)
  group.add(person.root)

  const headMat = new THREE.MeshBasicMaterial({ color: "#fff4d8" })
  const tailMat = new THREE.MeshBasicMaterial({ color: "#ff3b30" })
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), headMat)
  head.position.set(0, 0.78, 0.5)
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 5), tailMat)
  tail.position.set(0, 0.62, -0.5)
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
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.78), assets.wood)
  deck.position.y = 0.08
  deck.castShadow = true
  group.add(deck)
  const wheels: THREE.Object3D[] = []
  for (const wx of [-0.08, 0.08]) {
    for (const wz of [-0.26, 0.26]) {
      const pivot = new THREE.Group()
      pivot.position.set(wx, 0.035, wz)
      pivot.add(new THREE.Mesh(assets.skateWheel, assets.rubber))
      group.add(pivot)
      wheels.push(pivot)
    }
  }
  const person = buildPerson(assets, index, "skate")
  person.root.position.y = 0.08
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
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.72), assets.metal)
  deck.position.y = 0.1
  const stem = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.78, 0.04), assets.metal)
  stem.position.set(0, 0.5, 0.3)
  const bars = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.035, 0.035), assets.metal)
  bars.position.set(0, 0.9, 0.3)
  group.add(deck, stem, bars)
  const wheels: THREE.Object3D[] = []
  for (const wz of [-0.28, 0.3]) {
    const pivot = new THREE.Group()
    pivot.position.set(0, 0.09, wz)
    pivot.add(new THREE.Mesh(assets.scooterWheel, assets.rubber))
    group.add(pivot)
    wheels.push(pivot)
  }
  const person = buildPerson(assets, index, "stand")
  person.root.position.y = 0.1
  group.add(person.root)

  const headMat = new THREE.MeshBasicMaterial({ color: "#f4fbff" })
  const tailMat = new THREE.MeshBasicMaterial({ color: "#ff3b30" })
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 5), headMat)
  head.position.set(0, 0.86, 0.34)
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.04), tailMat)
  tail.position.set(0, 0.12, -0.36)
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
    sidewalkRoute("pandora-bike", PANDORA_CENTRE, 3.4, ROAD_Y),
    sidewalkRoute("wharf-bike", WHARF_CENTRE, 2.8, ROAD_Y),
    sidewalkRoute("wharf-harbour-bike", WHARF_HARBOUR_CENTRE, 2.8, ROAD_Y),
    sidewalkRoute("government-bike", GOVERNMENT_CENTRE, 3.1, ROAD_Y),
    sidewalkRoute("fort-bike", FORT_CENTRE, 2.8, ROAD_Y),
    sidewalkRoute("store-bike", STORE_CENTRE, 2.7, ROAD_Y),
    sidewalkRoute("fisgard-bike", FISGARD_CORE, 3.0, ROAD_Y),
    sidewalkRoute("fisgard-bike-b", FISGARD_CORE, -3.0, ROAD_Y),
  ]
  const scooter: LifeRoute[] = [
    sidewalkRoute("pandora-scooter", PANDORA_CENTRE, -3.2, ROAD_Y),
    sidewalkRoute("government-scooter", GOVERNMENT_CENTRE, -3.0, ROAD_Y),
    sidewalkRoute("fisgard-scooter", FISGARD_CORE, -2.8, ROAD_Y),
    sidewalkRoute("government-scooter-b", GOVERNMENT_CENTRE, 3.0, ROAD_Y),
    sidewalkRoute("store-scooter", STORE_CENTRE, -2.6, ROAD_Y),
    sidewalkRoute("wharf-scooter", WHARF_CENTRE, -2.7, ROAD_Y),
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
  return { bike, scooter, skater, pedestrian: walk, jogger: walk }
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

function animateAgent(agent: LifeAgent, dt: number, rainBlend: number, lightGlow: number, blink: number): void {
  const moving = agent.cruise
  agent.phase += dt * (agent.kind === "jogger" ? 8.4 : agent.kind === "bike" ? 7.2 : agent.kind === "skater" ? 5.6 : 4.4)
  const swing = Math.sin(agent.phase)
  if (agent.kind === "bike") {
    agent.rig.legL.rotation.x = swing * 0.7
    agent.rig.legR.rotation.x = -swing * 0.7
    agent.rig.armL.rotation.x = -0.85
    agent.rig.armR.rotation.x = -0.85
  } else if (agent.kind === "scooter") {
    agent.rig.legL.rotation.x = 0.04
    agent.rig.legR.rotation.x = -0.02
    agent.rig.torso.position.y = 1.08 + Math.abs(swing) * 0.012
  } else if (agent.kind === "skater") {
    const kick = Math.max(0, Math.sin(agent.phase * 0.55))
    agent.rig.legL.rotation.x = swing * 0.18
    agent.rig.legR.rotation.x = -kick * 0.95
    agent.group.rotation.z = Math.sin(agent.phase * 0.7) * 0.12
  } else {
    const amp = agent.kind === "jogger" ? 0.62 : 0.42
    agent.rig.legL.rotation.x = swing * amp
    agent.rig.legR.rotation.x = -swing * amp
    agent.rig.armL.rotation.x = -swing * amp * 0.75
    agent.rig.armR.rotation.x = swing * amp * 0.75
    agent.rig.torso.position.y = 1.08 + Math.abs(swing) * (agent.kind === "jogger" ? 0.03 : 0.018)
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
        avoidRadius: route.narrow ? 1.35 : kind === "pedestrian" || kind === "jogger" ? 1.7 : 2.1,
        avoidShift: route.narrow ? 0.38 : 0.85,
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
    update(dt, px, pz, nightWeight, duskWeight, rainBlend) {
      if (hidden) return
      lastPx = px
      lastPz = pz
      blinkClock += dt
      const blink = 0.5 + 0.5 * Math.sin(blinkClock * 7.5)
      const lightGlow = Math.max(0.18, Math.min(1, nightWeight + duskWeight * 0.8))
      const cull = streetLifeCullDistance(activeQuality)
      const skinCap = maxSkinnedCrowdCount(activeQuality)
      const candidates: Array<{ agent: LifeAgent; dist: number; speed: number }> = []

      for (const agent of agents) {
        if (!agent.group.userData.qualityVisible) {
          agent.group.visible = false
          continue
        }

        const probe = samplePath(agent.route.path, agent.dist)
        const steered = steerAroundPlayer(
          probe.x,
          probe.z,
          probe.tx * agent.dir,
          probe.tz * agent.dir,
          px,
          pz,
          agent.avoidRadius,
          agent.avoidShift,
        )
        const speed = agent.cruise * (steered.slowed ? 0.35 : 1)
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
        const placed = steerAroundPlayer(
          sample.x,
          sample.z,
          sample.tx * agent.dir,
          sample.tz * agent.dir,
          px,
          pz,
          agent.avoidRadius,
          agent.avoidShift,
        )
        const yaw = agent.dir === 1 ? sample.yaw : sample.yaw + Math.PI
        agent.group.position.set(placed.x, agent.route.y, placed.z)
        agent.group.rotation.y = lerpAngle(agent.group.rotation.y, yaw, 1 - Math.exp(-dt * 8))
        if (agent.kind !== "skater") agent.group.rotation.z = 0
        animateAgent(agent, dt, rainBlend, lightGlow, blink)

        const dx = placed.x - px
        const dz = placed.z - pz
        const distToPlayer = Math.hypot(dx, dz)
        agent.group.visible = dx * dx + dz * dz < cull * cull
        candidates.push({ agent, dist: distToPlayer, speed })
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
