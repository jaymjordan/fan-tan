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

export interface StreetTrafficController {
  group: THREE.Group
  setQuality(quality: Quality): void
  setHidden(hidden: boolean): void
  update(dt: number, px: number, pz: number, nightWeight: number, duskWeight: number): void
  debugVehicles(): TrafficDebugVehicle[]
}

type VehicleRoute = {
  id: string
  path: SampledPath
  pingPong: boolean
  laneHalf: number
}

type TrafficVehicle = {
  kind: VehicleKind
  route: VehicleRoute
  group: THREE.Group
  wheels: THREE.Object3D[]
  headMat: THREE.MeshBasicMaterial
  tailMat: THREE.MeshBasicMaterial
  dist: number
  cruise: number
  speed: number
  length: number
  wheelRadius: number
}

const ROAD_Y = -0.15
const VEHICLE_COLOURS = ["#324152", "#6e3535", "#3a4c3e", "#5b554e", "#3d4a62", "#6a5344", "#2f3d38", "#704848"]
const VAN_COLOURS = ["#d8d2c4", "#4a5560", "#6b5a48", "#c5c0b4"]
const BUS_COLOUR = "#3f6b58"

type SharedVehicleAssets = {
  wheel: THREE.CylinderGeometry
  busWheel: THREE.CylinderGeometry
  light: THREE.PlaneGeometry
  wheelMat: THREE.MeshStandardMaterial
  cabinMat: THREE.MeshStandardMaterial
  glassMat: THREE.MeshStandardMaterial
}

function makeSharedAssets(): SharedVehicleAssets {
  const wheel = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 10)
  wheel.rotateZ(Math.PI / 2)
  const busWheel = new THREE.CylinderGeometry(0.42, 0.42, 0.26, 10)
  busWheel.rotateZ(Math.PI / 2)
  return {
    wheel,
    busWheel,
    light: new THREE.PlaneGeometry(0.28, 0.14),
    wheelMat: new THREE.MeshStandardMaterial({ color: "#181a1e", roughness: 0.85 }),
    cabinMat: new THREE.MeshStandardMaterial({ color: "#1c2430", roughness: 0.2, metalness: 0.5 }),
    glassMat: new THREE.MeshStandardMaterial({ color: "#243140", roughness: 0.18, metalness: 0.42 }),
  }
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
  const geo = bus ? assets.busWheel : assets.wheel
  for (const wx of xs) {
    for (const wz of zs) {
      const pivot = new THREE.Group()
      pivot.position.set(wx, y, wz)
      const mesh = new THREE.Mesh(geo, assets.wheelMat)
      pivot.add(mesh)
      group.add(pivot)
      wheels.push(pivot)
    }
  }
  return wheels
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
  length: number
  wheelRadius: number
} {
  const group = new THREE.Group()
  const bodyMat = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.42, metalness: 0.35 })
  const headMat = new THREE.MeshBasicMaterial({ color: "#fff4d8" })
  const tailMat = new THREE.MeshBasicMaterial({ color: "#ff3b30" })

  let length = 4.1
  let wheelRadius = 0.32
  let wheels: THREE.Object3D[] = []

  if (kind === "sedan") {
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.58, 4.1), bodyMat)
    body.position.y = 0.52
    body.castShadow = true
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.52, 2.05), assets.cabinMat)
    cabin.position.set(0, 1.05, -0.15)
    cabin.castShadow = true
    group.add(body, cabin)
    wheels = addWheels(group, assets, [-0.84, 0.84], [-1.25, 1.25], 0.32, false)
    length = 4.1
  } else if (kind === "hatchback") {
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.56, 3.55), bodyMat)
    body.position.y = 0.5
    body.castShadow = true
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.58, 1.85), assets.cabinMat)
    cabin.position.set(0, 1.04, -0.28)
    cabin.castShadow = true
    group.add(body, cabin)
    wheels = addWheels(group, assets, [-0.8, 0.8], [-1.05, 1.05], 0.32, false)
    length = 3.55
  } else if (kind === "wagon") {
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.58, 4.45), bodyMat)
    body.position.y = 0.52
    body.castShadow = true
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.56, 2.7), assets.cabinMat)
    cabin.position.set(0, 1.08, -0.35)
    cabin.castShadow = true
    group.add(body, cabin)
    wheels = addWheels(group, assets, [-0.86, 0.86], [-1.4, 1.35], 0.32, false)
    length = 4.45
  } else if (kind === "pickup") {
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.72, 2.15), bodyMat)
    cab.position.set(0, 0.62, 0.85)
    cab.castShadow = true
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.5, 1.35), assets.cabinMat)
    cabin.position.set(0, 1.16, 0.95)
    const bed = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.42, 2.15), bodyMat)
    bed.position.set(0, 0.48, -1.15)
    bed.castShadow = true
    group.add(cab, cabin, bed)
    wheels = addWheels(group, assets, [-0.86, 0.86], [-1.45, 1.25], 0.32, false)
    length = 4.7
  } else if (kind === "van") {
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.92, 1.35, 4.85), bodyMat)
    body.position.y = 0.92
    body.castShadow = true
    const glass = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.48, 0.08), assets.glassMat)
    glass.position.set(0, 1.28, 2.4)
    group.add(body, glass)
    wheels = addWheels(group, assets, [-0.9, 0.9], [-1.5, 1.45], 0.32, false)
    length = 4.85
  } else {
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.35, 2.15, 9.4), bodyMat)
    body.position.y = 1.35
    body.castShadow = true
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.18, 9.42), assets.cabinMat)
    stripe.position.y = 1.55
    for (const wz of [-3.2, -1.6, 0, 1.6, 3.1]) {
      const winL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.62, 1.05), assets.glassMat)
      winL.position.set(-1.18, 1.85, wz)
      const winR = winL.clone()
      winR.position.x = 1.18
      group.add(winL, winR)
    }
    group.add(body, stripe)
    wheels = addWheels(group, assets, [-1.05, 1.05], [-3.1, 2.9], 0.42, true)
    length = 9.4
    wheelRadius = 0.42
  }

  const nose = length * 0.5
  const lightGeo = assets.light
  const lightXs = kind === "bus" ? [-0.82, 0.82] : [-0.62, 0.62]
  const lightY = kind === "bus" ? 0.78 : 0.56
  for (const lx of lightXs) {
    const head = new THREE.Mesh(lightGeo, headMat)
    head.position.set(lx, lightY, nose + 0.01)
    group.add(head)
    const tail = new THREE.Mesh(lightGeo, tailMat)
    tail.position.set(lx, lightY + 0.02, -nose - 0.01)
    tail.rotation.y = Math.PI
    group.add(tail)
  }

  return { group, wheels, headMat, tailMat, length, wheelRadius }
}

function makeRoute(id: string, centre: readonly PathPoint[], laneOffset: number, reverse: boolean, pingPong: boolean): VehicleRoute {
  const directed = reverse ? reversePoints(centre) : [...centre]
  const lane = offsetPath(directed, laneOffset)
  return { id, path: buildPath(lane, false), pingPong, laneHalf: 2.5 }
}

function buildRoutes(): VehicleRoute[] {
  return [
    makeRoute("douglas-nb", DOUGLAS_CENTRE, 3.7, true, true),
    makeRoute("douglas-sb", DOUGLAS_CENTRE, 3.7, false, true),
    makeRoute("government-nb", GOVERNMENT_CENTRE, 2.6, true, true),
    makeRoute("government-sb", GOVERNMENT_CENTRE, 2.6, false, true),
    makeRoute("fisgard-wb", FISGARD_CENTRE, 2.4, true, true),
    makeRoute("fisgard-eb", FISGARD_CENTRE, 2.4, false, true),
    makeRoute("store-nb", STORE_CENTRE, 2.3, true, true),
    makeRoute("store-sb", STORE_CENTRE, 2.3, false, true),
    makeRoute("pandora-wb", PANDORA_CENTRE, 2.2, false, true),
    makeRoute("herald-wb", HERALD_CENTRE, 2.3, true, true),
    makeRoute("herald-eb", HERALD_CENTRE, 2.3, false, true),
    makeRoute("johnson-eb", JOHNSON_CENTRE, 2.4, false, true),
    makeRoute("wharf-nb", WHARF_CENTRE, 2.3, true, true),
    makeRoute("wharf-sb", WHARF_CENTRE, 2.3, false, true),
    makeRoute("wharf-harbour-nb", WHARF_HARBOUR_CENTRE, 2.3, true, true),
    makeRoute("wharf-harbour-sb", WHARF_HARBOUR_CENTRE, 2.3, false, true),
    makeRoute("fort-eb", FORT_CENTRE, 2.4, false, true),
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
  if (kind === "bus") return 6.4 + (index % 3) * 0.25
  if (kind === "van") return 7.1 + (index % 4) * 0.2
  return 7.6 + (index % 5) * 0.28
}

/**
 * Ambient downtown traffic on Victoria road lanes.
 * Road surface is at y = -0.15 in the OSM world frame.
 */
export function createStreetTraffic(quality: Quality = "medium"): StreetTrafficController {
  const group = new THREE.Group()
  const assets = makeSharedAssets()
  const routes = buildRoutes()
  const high = streetLifeCounts("high")
  const maxVehicles = high.cars + high.vans + high.buses
  const vehicles: TrafficVehicle[] = []

  const vansLeft = { n: high.vans }
  const busesLeft = { n: high.buses }
  const carsLeft = { n: high.cars }

  for (let i = 0; i < maxVehicles; i++) {
    const kind = kindForIndex(i, vansLeft, busesLeft, carsLeft)
    if (!kind) break
    const route = routes[i % routes.length]
    const colour = kind === "bus" ? BUS_COLOUR : kind === "van" ? VAN_COLOURS[i % VAN_COLOURS.length] : VEHICLE_COLOURS[i % VEHICLE_COLOURS.length]
    const built = buildVehicleMesh(kind, colour, assets)
    const onRoute = Math.floor(i / routes.length)
    const slots = Math.ceil(maxVehicles / routes.length)
    const anchor = routeAnchor(route.id)
    const seeded = anchor ? closestDistance(route.path, anchor[0], anchor[1]) : route.path.total * 0.35
    const stagger = 12 + (i % 5) * 7 + (onRoute * route.path.total) / slots
    const dist = ((seeded + stagger) % route.path.total + route.path.total) % route.path.total
    const sample = samplePath(route.path, dist)
    built.group.position.set(sample.x, ROAD_Y, sample.z)
    built.group.rotation.y = sample.yaw
    group.add(built.group)
    vehicles.push({
      kind,
      route,
      group: built.group,
      wheels: built.wheels,
      headMat: built.headMat,
      tailMat: built.tailMat,
      dist,
      cruise: cruiseFor(kind, i),
      speed: cruiseFor(kind, i),
      length: built.length,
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
    update(dt, px, pz, nightWeight, duskWeight) {
      if (hidden) return
      const lightGlow = Math.max(0.22, Math.min(1, nightWeight + duskWeight * 0.75))
      const cull = streetLifeCullDistance(activeQuality)
      const byRoute = new Map<string, TrafficVehicle[]>()
      for (const vehicle of vehicles) {
        if (!vehicle.group.userData.qualityVisible) continue
        const list = byRoute.get(vehicle.route.id) ?? []
        list.push(vehicle)
        byRoute.set(vehicle.route.id, list)
      }

      for (const list of byRoute.values()) {
        list.sort((a, b) => a.dist - b.dist)
        for (let i = 0; i < list.length; i++) {
          const vehicle = list[i]
          const ahead = list[(i + 1) % list.length]
          let gap = ahead.dist - vehicle.dist
          if (ahead === vehicle) gap = vehicle.route.path.total
          else if (gap < 0) gap += vehicle.route.path.total
          const minGap = vehicle.length + 3.4
          let cruise = followSpeed(gap, minGap, vehicle.cruise)

          const sample = samplePath(vehicle.route.path, vehicle.dist)
          const along = (px - sample.x) * sample.tx + (pz - sample.z) * sample.tz
          const lateral = Math.abs((px - sample.x) * -sample.tz + (pz - sample.z) * sample.tx)
          cruise = Math.min(cruise, yieldToPlayer(along, lateral, vehicle.route.laneHalf, cruise))
          vehicle.speed += (cruise - vehicle.speed) * Math.min(1, dt * 3.2)
        }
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
