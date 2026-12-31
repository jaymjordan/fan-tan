import * as THREE from "three"
import { labelTexture } from "./textures"
import { foodCourtBlocked } from "./foodCourt"
import { adjustDouglasBusKerbLane, type MapStreetLike } from "./douglasSidewalks"
import type { PropColliderHash } from "./streetProps"
import type { HomeInteriorController } from "./home"
import { busFloorY, busInteriorBlocked, insideBusPack } from "./busPackGeometry"

export type MapSpawn = {
  id: string
  pos: [number, number, number]
  yaw: number | null
  stop_name?: string
  routes?: string[]
}

export type MapLandmark = {
  name: string
  pos: [number, number, number]
  osm_id?: string
}

export type MapBusPath = {
  id: string
  points: [number, number][]
  points_kerb_lane: [number, number][]
}

export type MapBuilding = {
  osm_id: string
  height_m: number
  min_height_m: number
  rendered_in_glb?: boolean
  centre?: [number, number]
  footprint: [number, number][]
  holes?: [number, number][][]
}

export type VictoriaMapData = {
  meta: {
    attribution: string
    core_bounds_xz?: { min_x: number; max_x: number; min_z: number; max_z: number }
  }
  landmarks: MapLandmark[]
  spawn_points: MapSpawn[]
  bus_paths: MapBusPath[]
  buildings: MapBuilding[]
  streets?: MapStreetLike[]
}

type BuildingCollider = {
  osmId: string
  minX: number
  minZ: number
  maxX: number
  maxZ: number
  ring: [number, number][]
}

export type ColliderCarve = {
  osmIds: string[]
  polygons: Record<string, [number, number][]>
}

export type RoomLike = {
  contains(x: number, z: number): boolean
  blocked(x: number, z: number, radius?: number): boolean
  surfaceAt(x: number, z: number): { walkable: boolean; y: number }
  slide(x: number, z: number, dx: number, dz: number, radius?: number): { x: number; z: number; y: number }
}

const WHEEL_RADIUS = 0.499
const BUS_SPEED = 11.0
const BUS_RIDE_SPEED = 48.0
const STOP_DWELL = 14.0

function buildColliders(buildings: MapBuilding[]): BuildingCollider[] {
  const out: BuildingCollider[] = []
  for (const b of buildings) {
    if ((b.min_height_m ?? 0) > 2.5 || !b.footprint || !b.footprint.length) continue
    const ring = Array.isArray((b.footprint[0] as unknown[])?.[0])
      ? (b.footprint[0] as unknown as [number, number][])
      : b.footprint
    if (!ring || ring.length < 3) continue
    let minX = Infinity
    let minZ = Infinity
    let maxX = -Infinity
    let maxZ = -Infinity
    for (const [x, z] of ring) {
      if (x < minX) minX = x
      if (z < minZ) minZ = z
      if (x > maxX) maxX = x
      if (z > maxZ) maxZ = z
    }
    out.push({ osmId: b.osm_id ?? "", minX, minZ, maxX, maxZ, ring })
  }
  return out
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

export class VictoriaWorld {
  colliders: BuildingCollider[] = []
  bounds = { min_x: -641, max_x: 543, min_z: -348, max_z: 1209 }
  walkMeshes: THREE.Object3D[] = []
  private extraWalkMeshes: THREE.Object3D[] = []
  waterMeshes: THREE.Object3D[] = []
  private propColliders: PropColliderHash | null = null
  private colliderCarve: ColliderCarve | null = null
  private homeInterior: HomeInteriorController | null = null
  private inHomeInterior = false
  private activeRoom: RoomLike | null = null
  private dynamicColliders: Array<(x: number, z: number, radius: number, feetY: number) => boolean> = []
  private raycaster = new THREE.Raycaster()
  private rayOrigin = new THREE.Vector3()
  private rayDir = new THREE.Vector3(0, -1, 0)
  private colliderGrid = new Map<number, BuildingCollider[]>()
  private surfaceCache = new Map<number, { walkable: boolean; y: number }>()

  private rebuildColliderGrid(): void {
    this.colliderGrid.clear()
    for (const b of this.colliders) {
      const x0 = Math.floor(b.minX / 24)
      const x1 = Math.floor(b.maxX / 24)
      const z0 = Math.floor(b.minZ / 24)
      const z1 = Math.floor(b.maxZ / 24)
      for (let gx = x0; gx <= x1; gx++) {
        for (let gz = z0; gz <= z1; gz++) {
          const k = (gx + 2048) * 4096 + (gz + 2048)
          let list = this.colliderGrid.get(k)
          if (!list) {
            list = []
            this.colliderGrid.set(k, list)
          }
          list.push(b)
        }
      }
    }
  }

  setMapData(data: VictoriaMapData): void {
    this.colliders = buildColliders(data.buildings ?? [])
    this.rebuildColliderGrid()
    this.surfaceCache.clear()
    if (data.meta?.core_bounds_xz) this.bounds = data.meta.core_bounds_xz
  }

  setPropColliders(hash: PropColliderHash): void {
    this.propColliders = hash
  }

  setColliderCarve(carve: ColliderCarve | null): void {
    this.colliderCarve = carve
  }

  /** Registers dynamic collision predicates (traffic, street life, NPCs) skipped by camera probes. */
  setDynamicColliders(fns: Array<(x: number, z: number, radius: number, feetY: number) => boolean>): void {
    this.dynamicColliders = fns
  }

  setHomeInterior(ctrl: HomeInteriorController | null): void {
    this.homeInterior = ctrl
  }

  setInHomeInterior(active: boolean): void {
    this.inHomeInterior = active
  }

  isInHomeInterior(): boolean {
    return this.inHomeInterior
  }

  getHomeInterior(): HomeInteriorController | null {
    return this.homeInterior
  }

  setActiveRoom(room: RoomLike | null): void {
    this.activeRoom = room
  }

  getActiveRoom(): RoomLike | null {
    return this.activeRoom
  }

  addWalkMesh(mesh: THREE.Object3D): void {
    if (!this.extraWalkMeshes.includes(mesh)) this.extraWalkMeshes.push(mesh)
    if (!this.walkMeshes.includes(mesh)) this.walkMeshes.push(mesh)
    this.surfaceCache.clear()
  }

  setGlbRoot(root: THREE.Object3D): void {
    this.walkMeshes = [...this.extraWalkMeshes]
    this.waterMeshes = []
    this.surfaceCache.clear()
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return
      const name = (obj as unknown as { name?: string }).name?.toLowerCase() ?? ""
      const parentName = (obj.parent as unknown as { name?: string } | null)?.name?.toLowerCase() ?? ""
      const matName = ((obj.material as { name?: string } | undefined)?.name ?? "").toLowerCase()
      const tag = `${name} ${parentName} ${matName}`
      if (tag.includes("water")) {
        obj.castShadow = false
        this.waterMeshes.push(obj)
      } else if (
        tag.includes("road") ||
        tag.includes("sidewalk") ||
        tag.includes("bridge") ||
        tag.includes("park") ||
        tag.includes("green") ||
        tag.includes("corridor")
      ) {
        obj.castShadow = false
        this.walkMeshes.push(obj)
      }
    })
  }

  buildingBlocked(x: number, z: number, radius = 0.3): boolean {
    if (foodCourtBlocked(x, z, radius)) return true
    if (this.propColliders?.blocked(x, z, radius)) return true
    const rSq = radius * radius
    const x0 = Math.floor((x - radius) / 24)
    const x1 = Math.floor((x + radius) / 24)
    const z0 = Math.floor((z - radius) / 24)
    const z1 = Math.floor((z + radius) / 24)
    const seen = x0 === x1 && z0 === z1 ? null : new Set<BuildingCollider>()
    for (let gx = x0; gx <= x1; gx++) {
      for (let gz = z0; gz <= z1; gz++) {
        const list = this.colliderGrid.get((gx + 2048) * 4096 + (gz + 2048))
        if (!list) continue
        for (const b of list) {
          if (seen) {
            if (seen.has(b)) continue
            seen.add(b)
          }
          if (x < b.minX - radius || x > b.maxX + radius || z < b.minZ - radius || z > b.maxZ + radius) continue
          if (this.colliderCarve && this.colliderCarve.osmIds.includes(b.osmId)) {
            let carved = false
            for (const poly of Object.values(this.colliderCarve.polygons)) {
              if (pointInRing(x, z, poly)) {
                carved = true
                break
              }
            }
            if (carved) continue
          }
          const ring = b.ring
          if (pointInRing(x, z, ring)) return true
          for (let i = 0; i < ring.length; i++) {
            const [ax, az] = ring[i]
            const [bx, bz] = ring[(i + 1) % ring.length]
            if (distSqToSegment(x, z, ax, az, bx, bz) < rSq) return true
          }
        }
      }
    }
    return false
  }

  surfaceAt(x: number, z: number, feetY = 0): { walkable: boolean; y: number } {
    if (this.inHomeInterior && this.homeInterior) {
      return this.homeInterior.surfaceAt(x, z, feetY)
    }
    if (this.activeRoom && this.activeRoom.contains(x, z)) {
      return this.activeRoom.surfaceAt(x, z)
    }
    if (insideBusPack(x, z)) return { walkable: true, y: busFloorY(x, z, feetY) }
    // Allow walking at the Uptown bus stop & Food Court hall (north of core_bounds_xz)
    if (x >= -616 && x <= -578 && z >= -2688 && z <= -2662) {
      return { walkable: true, y: 0 }
    }
    if (x < this.bounds.min_x + 0.5 || x > this.bounds.max_x - 0.5 || z < this.bounds.min_z + 0.5 || z > this.bounds.max_z - 0.5) {
      return { walkable: false, y: 0 }
    }
    if (!this.walkMeshes.length && !this.waterMeshes.length) return { walkable: true, y: 0 }
    const cacheKey = (Math.round(x * 2) + 32768) * 65536 + (Math.round(z * 2) + 32768)
    const cached = this.surfaceCache.get(cacheKey)
    if (cached) return cached
    this.rayOrigin.set(x, 5, z)
    ;(this.raycaster as unknown as { set(o: THREE.Vector3, d: THREE.Vector3): void }).set(this.rayOrigin, this.rayDir)
    const waterHits = this.waterMeshes.length ? this.raycaster.intersectObjects(this.waterMeshes, false) : []
    const walkHits = this.walkMeshes.length ? this.raycaster.intersectObjects(this.walkMeshes, false) : []
    const waterDist = waterHits.length ? waterHits[0].distance : Infinity
    const walkDist = walkHits.length ? walkHits[0].distance : Infinity
    let res: { walkable: boolean; y: number }
    if (waterDist < walkDist) res = { walkable: false, y: -0.9 }
    else if (!walkHits.length) res = { walkable: false, y: 0 }
    else res = { walkable: true, y: 5 - walkDist }
    if (this.surfaceCache.size > 16384) this.surfaceCache.clear()
    this.surfaceCache.set(cacheKey, res)
    return res
  }

  blocked(x: number, z: number, radius = 0.3, feetY = 0, includeDynamic = true): boolean {
    if (this.inHomeInterior && this.homeInterior) {
      return this.homeInterior.blocked(x, z, radius, feetY)
    }
    if (this.activeRoom && this.activeRoom.contains(x, z)) {
      return this.activeRoom.blocked(x, z, radius)
    }
    if (this.buildingBlocked(x, z, radius)) return true
    if (busInteriorBlocked(x, z, feetY, radius)) return true
    if (includeDynamic) {
      for (const fn of this.dynamicColliders) {
        if (fn(x, z, radius, feetY)) return true
      }
    }
    return !this.surfaceAt(x, z, feetY).walkable
  }

  slide(x: number, z: number, dx: number, dz: number, radius = 0.3, feetY = 0): { x: number; z: number; y: number } {
    if (this.inHomeInterior && this.homeInterior) {
      return this.homeInterior.slide(x, z, dx, dz, radius, feetY)
    }
    if (this.activeRoom && this.activeRoom.contains(x, z)) {
      return this.activeRoom.slide(x, z, dx, dz, radius)
    }
    let nx = x
    let nz = z
    const len = Math.hypot(dx, dz)
    if (len >= 1e-7) {
      if (!this.blocked(x + dx, z + dz, radius, feetY, true)) {
        nx = x + dx
        nz = z + dz
      } else {
        const ux = dx / len
        const uz = dz / len
        const angles = [0.14, -0.14, 0.30, -0.30, 0.48, -0.48, 0.68, -0.68, 0.90, -0.90, 1.12, -1.12, 1.32, -1.32, 1.44, -1.44]
        const scales = [1, 0.5, 0.25]
        let sweepMoved = false
        let sweepX = x
        let sweepZ = z
        let sweepAbsTheta = Infinity
        for (const scale of scales) {
          let bestProj = -Infinity
          let bestAbsTheta = Infinity
          let bestX = x
          let bestZ = z
          for (const theta of angles) {
            const cosT = Math.cos(theta)
            const sinT = Math.sin(theta)
            const rx = ux * cosT - uz * sinT
            const rz = ux * sinT + uz * cosT
            const step = len * cosT * scale
            const cx = x + rx * step
            const cz = z + rz * step
            if (!this.blocked(cx, cz, radius, feetY, true)) {
              const proj = step * cosT
              const absT = Math.abs(theta)
              if (proj > bestProj + 1e-9 || (Math.abs(proj - bestProj) <= 1e-9 && absT < bestAbsTheta)) {
                bestProj = proj
                bestAbsTheta = absT
                bestX = cx
                bestZ = cz
                sweepMoved = true
              }
            }
          }
          if (sweepMoved) {
            sweepX = bestX
            sweepZ = bestZ
            sweepAbsTheta = bestAbsTheta
            break
          }
        }
        let moved = false
        // Prefer asymmetric corner-slip over extreme (>= 1.0 rad) wall deflections so tilted
        // ledges like Fan Tan Alley's z=68 jog never drag players into a dead-end pocket.
        if (!sweepMoved || sweepAbsTheta >= 1.0) {
          const px = -uz
          const pz = ux
          const lookAhead = Math.max(len, 0.14)
          for (const probeShift of [0.18, 0.36, 0.56, 0.78]) {
            const leftOpen = !this.blocked(x + px * probeShift + ux * lookAhead, z + pz * probeShift + uz * lookAhead, radius, feetY, true)
            const rightOpen = !this.blocked(x - px * probeShift + ux * lookAhead, z - pz * probeShift + uz * lookAhead, radius, feetY, true)
            if (leftOpen !== rightOpen) {
              const side = leftOpen ? 1 : -1
              const slip = len * 0.65
              for (const backOff of [0, 0.015]) {
                const cx = x + side * px * slip - ux * backOff
                const cz = z + side * pz * slip - uz * backOff
                if (!this.blocked(cx, cz, radius, feetY, true)) {
                  nx = cx
                  nz = cz
                  moved = true
                  break
                }
              }
              if (moved) break
            }
          }
        }
        if (!moved && sweepMoved) {
          nx = sweepX
          nz = sweepZ
          moved = true
        }
        if (!moved) {
          if (!this.blocked(x + dx, z, radius, feetY, true)) nx = x + dx
          if (!this.blocked(nx, z + dz, radius, feetY, true)) nz = z + dz
        }
      }
    }
    const surf = this.surfaceAt(nx, nz, feetY)
    return { x: nx, z: nz, y: surf.walkable ? surf.y : 0 }
  }
}

export type BusState = {
  x: number
  y: number
  z: number
  yaw: number
  leg: "north" | "south"
  dwelling: boolean
  doorsOpen: number
}

export type BusController = {
  update(dt: number): void
  getState(): BusState
  getDoorWorldPos(out: THREE.Vector3): THREE.Vector3
  getSeatWorldPose(): {
    heroPos: THREE.Vector3
    dogPos: THREE.Vector3
    yaw: number
    camPos: THREE.Vector3
    camLook: THREE.Vector3
  }
  startRide(onArrive: (arrivedLeg: "north" | "south") => void): boolean
  snapToStart(): void
  snapToStop(leg: "north" | "south"): void
}

export function createDouglasBusController(bus: THREE.Object3D, paths: MapBusPath[]): BusController | null {
  const northData = paths.find((p) => p.id === "douglas_to_uptown")
  const southData = paths.find((p) => p.id === "uptown_to_downtown")
  if (!northData?.points_kerb_lane?.length) return null

  const makeCurve = (pts: [number, number][]) =>
    new THREE.CatmullRomCurve3(
      pts.map(([x, z]) => new THREE.Vector3(x, -0.15, z)),
      false,
      "centripetal",
    )

  const northKerb = adjustDouglasBusKerbLane(northData.points ?? [], northData.points_kerb_lane)
  const southKerb = southData?.points_kerb_lane?.length
    ? adjustDouglasBusKerbLane(southData.points ?? [], southData.points_kerb_lane)
    : null
  const northCurve = makeCurve(northKerb)
  const southCurve = southKerb?.length ? makeCurve(southKerb) : null
  const wheels: THREE.Object3D[] = []
  let doorFrontA: THREE.Object3D | null = null
  let doorFrontB: THREE.Object3D | null = null
  bus.traverse((obj) => {
    const nm = (obj as unknown as { name?: string }).name ?? ""
    if (nm.startsWith("wheel_")) wheels.push(obj)
    else if (nm === "door_front_a") doorFrontA = obj
    else if (nm === "door_front_b") doorFrontB = obj
  })

  let leg: "north" | "south" = "north"
  let dist = 0
  let dwell = STOP_DWELL
  let doorsOpen = 1
  let riding = false
  let onArriveCb: ((arrivedLeg: "north" | "south") => void) | null = null
  const northLen = Math.max(1, northCurve.getLength())
  const southLen = southCurve ? Math.max(1, southCurve.getLength()) : 1
  const pos = new THREE.Vector3()
  const ahead = new THREE.Vector3()

  const applyPose = (curve: THREE.CatmullRomCurve3, len: number, d: number) => {
    const u = Math.max(0, Math.min(1, d / len))
    const uAhead = Math.min(1, u + 0.004)
    curve.getPointAt(u, pos)
    if (u < 0.995) {
      curve.getPointAt(uAhead, ahead)
    } else {
      curve.getPointAt(Math.max(0, u - 0.004), ahead)
      ahead.sub(pos).multiplyScalar(-1).add(pos)
    }
    bus.position.set(pos.x, -0.15, pos.z)
    bus.lookAt(ahead.x, -0.15, ahead.z)
    bus.updateMatrixWorld()
  }

  const updateDoors = (dt: number, wantOpen: boolean) => {
    const target = wantOpen ? 1 : 0
    doorsOpen += (target - doorsOpen) * (1 - Math.exp(-dt * 6))
    if (doorFrontA) (doorFrontA as THREE.Object3D).position.z = 0.57 + doorsOpen * 0.48
    if (doorFrontB) (doorFrontB as THREE.Object3D).position.z = -0.57 - doorsOpen * 0.48
  }

  const toWorld = (lx: number, ly: number, lz: number, out = new THREE.Vector3()): THREE.Vector3 => {
    bus.updateMatrixWorld()
    return bus.localToWorld(out.set(lx, ly, lz))
  }

  applyPose(northCurve, northLen, 0)
  updateDoors(1, true)

  return {
    update(dt: number) {
      const activeLen = leg === "north" ? northLen : southLen
      if (dwell > 0 && !riding) {
        dwell = Math.max(0, dwell - dt)
        updateDoors(dt, true)
        return
      }
      updateDoors(dt, false)
      const speed = riding ? BUS_RIDE_SPEED : BUS_SPEED
      const step = speed * dt
      dist += step
      for (const w of wheels) w.rotation.x += step / WHEEL_RADIUS
      if (dist >= activeLen) {
        const finishedLeg = leg
        dist = 0
        dwell = STOP_DWELL
        if (southCurve) leg = leg === "north" ? "south" : "north"
        const arrivedCurve = leg === "north" ? northCurve : (southCurve ?? northCurve)
        const arrivedLen = leg === "north" ? northLen : southLen
        applyPose(arrivedCurve, arrivedLen, 0)
        if (riding) {
          riding = false
          const cb = onArriveCb
          onArriveCb = null
          cb?.(finishedLeg)
        }
        return
      }
      const nextCurve = leg === "north" ? northCurve : (southCurve ?? northCurve)
      const nextLen = leg === "north" ? northLen : southLen
      applyPose(nextCurve, nextLen, dist)
    },
    getState(): BusState {
      return {
        x: bus.position.x,
        y: bus.position.y,
        z: bus.position.z,
        yaw: bus.rotation.y,
        leg,
        dwelling: dwell > 0 && !riding,
        doorsOpen,
      }
    },
    getDoorWorldPos(out: THREE.Vector3): THREE.Vector3 {
      return toWorld(-1.65, 0, 1.85, out)
    },
    getSeatWorldPose() {
      return {
        heroPos: toWorld(-0.78, 0.48, -1.2),
        dogPos: toWorld(-0.78, 0.48, -0.35),
        yaw: bus.rotation.y - Math.PI / 2,
        camPos: toWorld(-0.2, 2.05, -1.65),
        camLook: toWorld(-3.5, 1.65, 1.2),
      }
    },
    startRide(onArrive: (arrivedLeg: "north" | "south") => void): boolean {
      if (riding || dwell <= 0) return false
      riding = true
      dwell = 0
      onArriveCb = onArrive
      return true
    },
    snapToStart() {
      this.snapToStop("north")
    },
    snapToStop(targetLeg: "north" | "south") {
      riding = false
      onArriveCb = null
      leg = targetLeg === "south" && southCurve ? "south" : "north"
      dist = 0
      dwell = STOP_DWELL
      doorsOpen = 1
      const c = leg === "north" ? northCurve : (southCurve ?? northCurve)
      const len = leg === "north" ? northLen : southLen
      applyPose(c, len, 0)
      updateDoors(1, true)
    },
  }
}

export function createBusStopMarker(pos: [number, number, number]): THREE.Group {
  const group = new THREE.Group()
  const postMat = new THREE.MeshStandardMaterial({ color: "#1f4d40", roughness: 0.45, metalness: 0.35 })
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 2.4, 12), postMat)
  post.position.y = 1.2
  post.castShadow = true
  group.add(post)

  const signTex = labelTexture("Douglas Bus Stop · 30 Uptown", "#1f4d40", "#f8eed6")
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 0.42, 0.06),
    new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.4 }),
  )
  sign.position.y = 2.35
  sign.castShadow = true
  group.add(sign)

  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 12, 10),
    new THREE.MeshStandardMaterial({ color: "#f0d78a", emissive: "#f0d78a", emissiveIntensity: 0.85, roughness: 0.3 }),
  )
  beacon.position.y = 2.7
  group.add(beacon)

  group.position.set(pos[0], pos[1], pos[2])
  return group
}

export function createLandmarkLabels(landmarks: MapLandmark[]): THREE.Group {
  const group = new THREE.Group()
  for (const lm of landmarks) {
    const tex = labelTexture(lm.name, "rgba(18, 22, 28, 0.86)", "#f7eedb")
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })
    const sprite = new THREE.Sprite(mat)
    sprite.position.set(lm.pos[0], (lm.pos[1] ?? 0) + 9, lm.pos[2])
    sprite.scale.set(14, 3.6, 1)
    group.add(sprite)
  }
  return group
}

export function createFanTanPlaceholder(spawns: MapSpawn[]): THREE.Group {
  const group = new THREE.Group()
  for (const id of ["fan_tan_alley_entrance_fisgard", "fan_tan_alley_entrance_pandora"]) {
    const sp = spawns.find((s) => s.id === id)
    if (!sp) continue
    const marker = new THREE.Group()
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.05, 2.1, 10),
      new THREE.MeshStandardMaterial({ color: "#8d2f2a", roughness: 0.55 }),
    )
    post.position.y = 1.05
    marker.add(post)
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 0.38, 0.06),
      new THREE.MeshStandardMaterial({ map: labelTexture("Fan Tan Alley (Coming Soon)", "#8d2f2a", "#f8e7c8"), roughness: 0.45 }),
    )
    sign.position.y = 2.15
    marker.add(sign)
    marker.position.set(sp.pos[0], sp.pos[1], sp.pos[2])
    if (typeof sp.yaw === "number") marker.rotation.y = sp.yaw
    group.add(marker)
  }
  return group
}

function extractOuterRing(footprint: [number, number][] | undefined): [number, number][] | null {
  if (!footprint || !footprint.length) return null
  const ring = Array.isArray((footprint[0] as unknown[])?.[0])
    ? (footprint[0] as unknown as [number, number][])
    : footprint
  return ring && ring.length >= 3 ? ring : null
}

function pointInsidePolygonWithHoles(
  x: number,
  z: number,
  ring: [number, number][],
  holes?: [number, number][][],
): boolean {
  if (!pointInRing(x, z, ring)) return false
  if (holes) {
    for (const h of holes) {
      if (h.length >= 3 && pointInRing(x, z, h)) return false
    }
  }
  return true
}

function polygonsOverlap(
  ringA: [number, number][],
  holesA: [number, number][][] | undefined,
  centreA: [number, number],
  ringB: [number, number][],
  centreB: [number, number],
): boolean {
  if (pointInsidePolygonWithHoles(centreB[0], centreB[1], ringA, holesA)) return true
  if (pointInRing(centreA[0], centreA[1], ringB)) return true
  for (const [bx, bz] of ringB) {
    if (pointInsidePolygonWithHoles(bx, bz, ringA, holesA)) return true
  }
  for (const [ax, az] of ringA) {
    if (pointInRing(ax, az, ringB)) return true
  }
  return false
}

/**
 * Extrude ground-floor podiums for OSM buildings where `rendered_in_glb` is false
 * but upper `building:part` storeys (`min_height_m > 0`) are not already supported
 * by a ground-level rendered building part directly underneath them.
 */
export function createMissingBuildingBases(buildings: MapBuilding[]): THREE.Group {
  const group = new THREE.Group()
  const floatingParts = buildings.filter((b) => b.rendered_in_glb !== false && (b.min_height_m ?? 0) > 0 && b.centre)
  if (!floatingParts.length) return group

  const groundParts: Array<{ centre: [number, number]; ring: [number, number][] }> = []
  for (const b of buildings) {
    if (b.rendered_in_glb === false || (b.min_height_m ?? 0) > 0.1 || !b.centre) continue
    const ring = extractOuterRing(b.footprint)
    if (ring) groundParts.push({ centre: b.centre, ring })
  }

  const baseMat = new THREE.MeshStandardMaterial({
    color: "#6d4e42",
    roughness: 0.88,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
  })

  for (const u of buildings) {
    if (u.rendered_in_glb !== false || (u.min_height_m ?? 0) > 0 || !u.centre) continue
    const ring = extractOuterRing(u.footprint)
    if (!ring) continue

    const above = floatingParts.filter((b) => {
      if (Math.hypot(b.centre![0] - u.centre![0], b.centre![1] - u.centre![1]) > 80) return false
      const bRing = extractOuterRing(b.footprint)
      if (!bRing) return pointInsidePolygonWithHoles(b.centre![0], b.centre![1], ring, u.holes)
      return polygonsOverlap(ring, u.holes, u.centre!, bRing, b.centre!)
    })
    if (!above.length) continue

    // Skip buildings (such as the BC Parliament Buildings) whose upper parts already sit on rendered ground walls
    const unsupported = above.filter(
      (a) =>
        !groundParts.some(
          (g) =>
            Math.hypot(g.centre[0] - a.centre![0], g.centre[1] - a.centre![1]) <= 80 &&
            pointInRing(a.centre![0], a.centre![1], g.ring),
        ),
    )
    if (!unsupported.length) continue

    const minFloatingY = unsupported.reduce((m, b) => Math.min(m, b.min_height_m), Infinity)
    const topY = (Number.isFinite(minFloatingY) ? minFloatingY : u.height_m ?? 3.5) + 0.06
    const depth = topY + 0.15

    const shape = new THREE.Shape()
    shape.moveTo(ring[0][0], -ring[0][1])
    for (let i = 1; i < ring.length; i++) {
      shape.lineTo(ring[i][0], -ring[i][1])
    }
    shape.closePath()

    if (u.holes?.length) {
      const shapeHoles = (shape as unknown as { holes: THREE.Shape[] }).holes
      for (const holeRing of u.holes) {
        if (holeRing.length < 3) continue
        const holePath = new THREE.Shape()
        holePath.moveTo(holeRing[0][0], -holeRing[0][1])
        for (let i = 1; i < holeRing.length; i++) {
          holePath.lineTo(holeRing[i][0], -holeRing[i][1])
        }
        holePath.closePath()
        shapeHoles.push(holePath)
      }
    }

    const geom = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false })
    const mesh = new THREE.Mesh(geom, baseMat)
    ;(mesh as unknown as { name: string }).name = `missing_base_${u.osm_id}`
    mesh.rotation.x = -Math.PI / 2
    mesh.position.y = -0.15
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.matrixAutoUpdate = false
    mesh.updateMatrix()
    group.add(mesh)
  }
  return group
}
