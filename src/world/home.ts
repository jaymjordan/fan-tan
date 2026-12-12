import * as THREE from "three"
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js"
import type { LampPoint, NightMatEntry, PropBox, StreetPropsController } from "./streetProps"
import type { VictoriaWorld } from "./victoriaMap"

export type Box3D = [number, number, number, number, number, number, number, string] // [x, z, halfX, halfZ, yaw, yMin, yMax, tag]
type ExcludeTuple = [string, number, number, number, string]
type PointLightTuple = [number, number, number, string, string?]

export type HomeDoorTrigger = {
  centre: [number, number, number]
  radius: number
  action: string
  spawn?: string
}

export type HomeSpawnPoint = {
  scene: "interior" | "world"
  pos: [number, number, number]
  yaw: number
}

export type HomeInteractableDef = {
  kind: string
  label?: string
  centre: { local: [number, number, number]; world: [number, number, number] }
  approach?: { local: [number, number, number]; world: [number, number, number] }
  lieDown?: { local: [number, number, number]; world: [number, number, number] }
  lieDownYaw?: number
}

export type HomeMeta = {
  files: {
    exterior: {
      file: string
      groundRaycastNodes: string[]
      colliders: { boxes: PropBox[] }
      pointLightPositions: PointLightTuple[]
      nightLights: string[]
      nightWindows: string[]
    }
    interior: {
      file: string
      walkMeshes: string[]
      cutawayNodes: string[]
      colliders: { boxes3d: Box3D[] }
      lightCandidates: PointLightTuple[]
      nightLights: string[]
      alwaysOn: string[]
      nightWindows: string[]
      rooms: {
        courtyard: {
          centreWorld: [number, number, number]
        }
      }
    }
  }
  doors: {
    east_alley_gate: {
      interiorNode: string
      closedYaw: number
      openYawDelta: number
      trigger: HomeDoorTrigger
      interiorTrigger: HomeDoorTrigger
      collider: PropBox
    }
    east_glass_doors: {
      nodes: string[]
      closedYaw: number
      openYawDelta: Record<string, number>
      trigger: HomeDoorTrigger
      collider: PropBox
      blocksWhenClosed?: boolean
    }
    west_breezeway_door: {
      interiorNode: string
      closedYaw: number
      openYawDelta: number
      trigger: HomeDoorTrigger
      interiorTrigger: HomeDoorTrigger
    }
  }
  interactables: Record<string, HomeInteractableDef>
  spawnPoints: Record<string, HomeSpawnPoint>
  excludeInstances?: {
    props?: ExcludeTuple[]
    details?: ExcludeTuple[]
  }
}

export async function fetchHomeMeta(): Promise<HomeMeta | null> {
  try {
    const res = await fetch("/home/home_meta.json")
    if (!res.ok) return null
    return (await res.json()) as HomeMeta
  } catch (err) {
    console.warn("Failed to load home_meta.json:", err)
    return null
  }
}

export function buildHomeDetailExcludes(meta: HomeMeta | null): Set<string> {
  const out = new Set<string>()
  for (const [type, x, z] of meta?.excludeInstances?.details ?? []) {
    out.add(`${type}|${x.toFixed(2)}|${z.toFixed(2)}`)
  }
  return out
}

function testBox2D(x: number, z: number, bx: number, bz: number, halfX: number, halfZ: number, yaw: number, radius: number): boolean {
  const vx = x - bx
  const vz = z - bz
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  const lx = vx * cos - vz * sin
  const lz = vx * sin + vz * cos
  const cx = Math.max(-halfX, Math.min(halfX, lx))
  const cz = Math.max(-halfZ, Math.min(halfZ, lz))
  const ex = lx - cx
  const ez = lz - cz
  return ex * ex + ez * ez < radius * radius
}

export function testBox3DBlocked(x: number, z: number, feetY: number, radius: number, boxes3d: Box3D[]): boolean {
  for (const [bx, bz, halfX, halfZ, yaw, yMin, yMax] of boxes3d) {
    if (feetY < yMin - 0.3 || feetY >= yMax) continue
    if (testBox2D(x, z, bx, bz, halfX, halfZ, yaw, radius)) return true
  }
  return false
}

export class HomeInteriorController {
  readonly group = new THREE.Group()
  readonly walkMeshes: THREE.Object3D[] = []
  readonly cutawayMeshes: THREE.Object3D[] = []
  readonly nightMats: NightMatEntry[] = []
  readonly alwaysOnMats: THREE.MeshStandardMaterial[] = []
  readonly windowMats: THREE.MeshStandardMaterial[] = []
  readonly lightCandidates: LampPoint[] = []
  private readonly raycaster = new THREE.Raycaster()
  private readonly rayOrigin = new THREE.Vector3()
  private readonly rayDir = new THREE.Vector3(0, -1, 0)
  private boxes3d: Box3D[] = []
  private doorLeft: THREE.Object3D | null = null
  private doorRight: THREE.Object3D | null = null
  private doorClosedYaw = 0.0278
  private doorLeftOpenDelta = 1.6
  private doorRightOpenDelta = -1.6
  private frenchDoorsOpen = false
  private frenchDoorsProgress = 0
  private frenchDoorsCollider: PropBox | null = null
  readonly meta: HomeMeta
  private loaded = false
  private loadingPromise: Promise<void> | null = null

  constructor(meta: HomeMeta, scene: THREE.Scene) {
    this.meta = meta
    this.group.visible = false
    scene.add(this.group)
    this.boxes3d = meta.files.interior.colliders.boxes3d ?? []
    this.frenchDoorsCollider = meta.doors.east_glass_doors.collider ?? null
    this.doorClosedYaw = meta.doors.east_glass_doors.closedYaw
    this.doorLeftOpenDelta = meta.doors.east_glass_doors.openYawDelta.home_door_east_left ?? 1.6
    this.doorRightOpenDelta = meta.doors.east_glass_doors.openYawDelta.home_door_east_right ?? -1.6
    for (const [x, y, z, color] of meta.files.interior.lightCandidates ?? []) {
      this.lightCandidates.push({ x, y, z, color })
    }
  }

  async ensureLoaded(onWindowsUpdated?: () => void, propsCtrl?: StreetPropsController | null): Promise<void> {
    if (this.loaded) return
    if (this.loadingPromise) return this.loadingPromise

    this.loadingPromise = (async () => {
      const gltf = await new GLTFLoader().loadAsync(`/home/${this.meta.files.interior.file}`)
      const root = gltf.scene
      root.position.set(0, 0, 0)
      root.rotation.set(0, 0, 0)
      root.scale.set(1, 1, 1)
      root.matrixAutoUpdate = false
      root.updateMatrix()

      const walkSet = new Set(this.meta.files.interior.walkMeshes.map((n) => n.toLowerCase()))
      const cutawaySet = new Set(this.meta.files.interior.cutawayNodes.map((n) => n.toLowerCase()))
      const seenNight = new Set<THREE.MeshStandardMaterial>()

      root.traverse((obj) => {
        const name = ((obj as unknown as { name?: string }).name ?? "").toLowerCase()
        const parentName = ((obj.parent as unknown as { name?: string } | null)?.name ?? "").toLowerCase()

        if (name === "home_door_east_left") this.doorLeft = obj
        else if (name === "home_door_east_right") this.doorRight = obj
        else {
          obj.matrixAutoUpdate = false
          obj.updateMatrix()
        }

        if (cutawaySet.has(name)) {
          this.cutawayMeshes.push(obj)
        }

        if (!(obj instanceof THREE.Mesh)) return

        const ud = (obj as unknown as { userData?: Record<string, unknown> }).userData
        const pUd = (obj.parent as unknown as { userData?: Record<string, unknown> } | null)?.userData
        const castFlag = ud?.castShadow !== undefined ? ud.castShadow : pUd?.castShadow
        obj.castShadow = castFlag === true
        obj.receiveShadow = true

        if (walkSet.has(name) || walkSet.has(parentName)) {
          this.walkMeshes.push(obj)
        }

        const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
        for (const rawMat of mats) {
          if (!rawMat) continue
          const mat = rawMat as THREE.MeshStandardMaterial & { name?: string; userData?: Record<string, unknown> }
          const matName = (mat.name ?? "").toLowerCase()
          if (matName === "home_fireplace") {
            mat.emissiveIntensity = 1.6
            if (!this.alwaysOnMats.includes(mat)) this.alwaysOnMats.push(mat)
            continue
          }
          if (mat.userData?.nightLights === true && !seenNight.has(mat)) {
            seenNight.add(mat)
            this.nightMats.push({ mat, maxIntensity: 1.4 })
          }
          if (mat.userData?.nightWindows === true && !this.windowMats.includes(mat)) {
            mat.emissive.setRGB(1, 1, 1)
            mat.emissiveIntensity = 0.04
            this.windowMats.push(mat)
          }
        }
      })

      this.group.add(root)
      this.loaded = true
      if (propsCtrl && this.nightMats.length) {
        propsCtrl.addNightMats(this.nightMats)
      }
      onWindowsUpdated?.()
    })()

    return this.loadingPromise
  }

  setCutawayVisible(visible: boolean): void {
    for (const obj of this.cutawayMeshes) obj.visible = visible
  }

  areFrenchDoorsOpen(): boolean {
    return this.frenchDoorsOpen
  }

  toggleFrenchDoors(forceOpen?: boolean): boolean {
    this.frenchDoorsOpen = forceOpen !== undefined ? forceOpen : !this.frenchDoorsOpen
    return this.frenchDoorsOpen
  }

  updateDoors(dt: number, now: number): void {
    const target = this.frenchDoorsOpen ? 1 : 0
    this.frenchDoorsProgress += (target - this.frenchDoorsProgress) * (1 - Math.exp(-dt * 10))
    if (this.doorLeft) {
      this.doorLeft.rotation.y = this.doorClosedYaw + this.doorLeftOpenDelta * this.frenchDoorsProgress
    }
    if (this.doorRight) {
      this.doorRight.rotation.y = this.doorClosedYaw + this.doorRightOpenDelta * this.frenchDoorsProgress
    }
    for (const mat of this.alwaysOnMats) {
      mat.emissiveIntensity = 1.45 + Math.sin(now * 0.011) * 0.18 + Math.sin(now * 0.027) * 0.1
    }
  }

  surfaceAt(x: number, z: number, feetY = 0): { walkable: boolean; y: number } {
    if (!this.walkMeshes.length) return { walkable: true, y: feetY }
    const startY = feetY + 0.85
    this.rayOrigin.set(x, startY, z)
    ;(this.raycaster as unknown as { set(o: THREE.Vector3, d: THREE.Vector3): void; far: number }).set(
      this.rayOrigin,
      this.rayDir,
    )
    ;(this.raycaster as unknown as { far: number }).far = 2.6
    const hits = this.raycaster.intersectObjects(this.walkMeshes, false)
    if (!hits.length) return { walkable: false, y: feetY }
    return { walkable: true, y: startY - hits[0].distance }
  }

  blocked(x: number, z: number, radius = 0.3, feetY = 0): boolean {
    if (testBox3DBlocked(x, z, feetY, radius, this.boxes3d)) return true
    if (!this.frenchDoorsOpen && this.frenchDoorsCollider && feetY < 2.3) {
      const [bx, bz, hx, hz, yaw] = this.frenchDoorsCollider
      if (testBox2D(x, z, bx, bz, hx, hz, yaw, radius)) return true
    }
    return !this.surfaceAt(x, z, feetY).walkable
  }

  slide(x: number, z: number, dx: number, dz: number, radius = 0.3, feetY = 0): { x: number; z: number; y: number } {
    let nx = x
    let nz = z
    if (!this.blocked(x + dx, z, radius, feetY)) nx = x + dx
    if (!this.blocked(nx, z + dz, radius, feetY)) nz = z + dz
    const surf = this.surfaceAt(nx, nz, feetY)
    return { x: nx, z: nz, y: surf.walkable ? surf.y : feetY }
  }
}

/**
 * Loads `chatham_101_exterior.glb` into the downtown city scene, adds `home_ext_ground`
 * to `victoriaWorld.walkMeshes`, registers exterior colliders + PointLights, and
 * creates the lazy-loaded `HomeInteriorController`.
 */
export async function loadHomeLayer(opts: {
  scene: THREE.Scene
  cityGroup: THREE.Group
  victoriaWorld: VictoriaWorld
  windowMats: THREE.MeshStandardMaterial[]
  metaPromise: Promise<HomeMeta | null>
  onWindowsUpdated?: () => void
  onPropsAttach: (attach: (ctrl: StreetPropsController) => void) => void
  onCollidersReady: (boxes: PropBox[]) => void
}): Promise<HomeInteriorController | null> {
  const { scene, cityGroup, victoriaWorld, windowMats, metaPromise, onWindowsUpdated, onPropsAttach, onCollidersReady } = opts
  const meta = await metaPromise
  if (!meta) return null

  const ext = meta.files.exterior
  if (ext.colliders?.boxes?.length) {
    onCollidersReady(ext.colliders.boxes)
  }

  const lampPoints: LampPoint[] = (ext.pointLightPositions ?? []).map(([x, y, z, color]) => ({ x, y, z, color }))
  const nightMats: NightMatEntry[] = []
  const seenNight = new Set<THREE.MeshStandardMaterial>()
  let windowsAdded = false

  try {
    const gltf = await new GLTFLoader().loadAsync(`/home/${ext.file}`)
    const root = gltf.scene
    root.position.set(0, 0, 0)
    root.rotation.set(0, 0, 0)
    root.scale.set(1, 1, 1)
    root.matrixAutoUpdate = false
    root.updateMatrix()

    const walkSet = new Set(ext.groundRaycastNodes.map((n) => n.toLowerCase()))

    root.traverse((obj) => {
      obj.matrixAutoUpdate = false
      obj.updateMatrix()
      if (!(obj instanceof THREE.Mesh)) return

      const name = ((obj as unknown as { name?: string }).name ?? "").toLowerCase()
      const parentName = ((obj.parent as unknown as { name?: string } | null)?.name ?? "").toLowerCase()
      const ud = (obj as unknown as { userData?: Record<string, unknown> }).userData
      const pUd = (obj.parent as unknown as { userData?: Record<string, unknown> } | null)?.userData
      const castFlag = ud?.castShadow !== undefined ? ud.castShadow : pUd?.castShadow
      obj.castShadow = castFlag === true
      obj.receiveShadow = true

      if (walkSet.has(name) || walkSet.has(parentName)) {
        victoriaWorld.addWalkMesh(obj)
      }

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
      for (const rawMat of mats) {
        if (!rawMat) continue
        const mat = rawMat as THREE.MeshStandardMaterial & { name?: string; userData?: Record<string, unknown> }
        if (mat.userData?.nightLights === true && !seenNight.has(mat)) {
          seenNight.add(mat)
          nightMats.push({ mat, maxIntensity: 1.4 })
        }
        if (mat.userData?.nightWindows === true && !windowMats.includes(mat)) {
          mat.emissive.setRGB(1, 1, 1)
          mat.emissiveIntensity = 0.04
          windowMats.push(mat)
          windowsAdded = true
        }
      }
    })

    cityGroup.add(root)
    if (windowsAdded) onWindowsUpdated?.()
    onPropsAttach((ctrl) => {
      if (nightMats.length) ctrl.addNightMats(nightMats)
      if (lampPoints.length) ctrl.addLampPoints(lampPoints)
    })
  } catch (err) {
    console.warn("Failed to load home exterior:", err)
  }

  const interior = new HomeInteriorController(meta, scene)
  victoriaWorld.setHomeInterior(interior)
  return interior
}
