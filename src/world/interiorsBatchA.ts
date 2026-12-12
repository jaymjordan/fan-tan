import * as THREE from "three"
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js"
import { PropColliderHash, type LampPoint, type PropBox, type PropCircle } from "./streetProps"

type PointLightTuple = [number, number, number, string]

export type InteriorARoomKey = "pace" | "claremont" | "ballet"

export type InteriorARoomSpec = {
  roomKey: string
  map: InteriorARoomKey
  file: string
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
  colliders: {
    circles: PropCircle[]
    boxes: PropBox[]
  }
  pointLightPositions: PointLightTuple[]
  workLight?: {
    glow: [number, number, number]
    light?: { colour?: string; distance?: number; decay?: number }
  }
}

export type InteriorsAManifest = {
  rooms: Record<InteriorARoomKey, InteriorARoomSpec>
}

export async function fetchInteriorsAManifest(): Promise<InteriorsAManifest | null> {
  try {
    const res = await fetch("/interiors_batch_a_v1/interiors_batch_a_v1_manifest.json")
    if (!res.ok) return null
    return (await res.json()) as InteriorsAManifest
  } catch (err) {
    console.warn("Failed to load interiors_batch_a_v1_manifest.json:", err)
    return null
  }
}

function hash01(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123
  return x - Math.floor(x)
}

/** Deterministic, photosensitivity-safe (<= 3 Hz) work light factor in [0, 1]. */
function computeWorkLightLevel(nowSec: number, activeDay: number | null, flags: Record<string, boolean>): number {
  if (activeDay === 3) {
    const period = 3.6
    const cycle = Math.floor(nowSec / period)
    const localT = nowSec - cycle * period
    const triggerAt = 0.8 + hash01(cycle + 3) * (period - 1.5)
    const dipCount = hash01(cycle + 19) > 0.5 ? 2 : 1
    for (let i = 0; i < dipCount; i++) {
      const start = triggerAt + i * 0.38
      const dur = 0.08 + hash01(cycle * 5 + i) * 0.06
      const dt = localT - start
      if (dt >= 0 && dt <= dur) {
        return 1 - Math.sin((dt / dur) * Math.PI) * 0.82
      }
    }
    return 1
  }
  if (activeDay === 6 && flags["d6.rehearse"] && !flags["d6.light"]) {
    const period = 4.0
    const localT = nowSec % period
    for (let i = 0; i < 2; i++) {
      const start = 1.0 + i * 0.42
      const dur = 0.14
      const dt = localT - start
      if (dt >= 0 && dt <= dur) {
        return 1 - Math.sin((dt / dur) * Math.PI) * 0.9
      }
    }
    return 1
  }
  return 1
}

export class RoomInteriorController {
  readonly key: InteriorARoomKey
  readonly map: InteriorARoomKey
  readonly bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
  readonly group = new THREE.Group()
  readonly colliders: PropColliderHash
  readonly lampPoints: LampPoint[]
  private readonly spec: InteriorARoomSpec
  private readonly daylightWindowMats: THREE.MeshStandardMaterial[] = []
  private readonly dayGatedNodes: { obj: THREE.Object3D; showOnDays?: number[]; showFromDay?: number }[] = []
  private workLightMat: THREE.MeshStandardMaterial | null = null
  private workLightPoint: THREE.PointLight | null = null
  private loaded = false
  private loadingPromise: Promise<void> | null = null
  private lastDay: number | null = null

  constructor(key: InteriorARoomKey, spec: InteriorARoomSpec, scene: THREE.Scene) {
    this.key = key
    this.map = spec.map
    this.spec = spec
    this.bounds = spec.bounds
    this.group.visible = false
    scene.add(this.group)

    this.colliders = new PropColliderHash(spec.colliders.circles ?? [], spec.colliders.boxes ?? [])
    this.lampPoints = (spec.pointLightPositions ?? []).map(([x, y, z, color]) => ({ x, y, z, color }))

    if (spec.workLight) {
      const [gx, gy, gz] = spec.workLight.glow
      const light = new THREE.PointLight(
        spec.workLight.light?.colour ?? "#ffc98a",
        2.6,
        spec.workLight.light?.distance ?? 9,
        spec.workLight.light?.decay ?? 2,
      )
      light.castShadow = false
      light.position.set(gx, gy - 0.05, gz)
      this.group.add(light)
      this.workLightPoint = light
    }
  }

  contains(x: number, z: number): boolean {
    return x >= this.bounds.minX && x <= this.bounds.maxX && z >= this.bounds.minZ && z <= this.bounds.maxZ
  }

  blocked(x: number, z: number, radius = 0.3): boolean {
    if (
      x < this.bounds.minX + radius ||
      x > this.bounds.maxX - radius ||
      z < this.bounds.minZ + radius ||
      z > this.bounds.maxZ - radius
    ) {
      return true
    }
    return this.colliders.blocked(x, z, radius)
  }

  surfaceAt(x: number, z: number): { walkable: boolean; y: number } {
    return { walkable: this.contains(x, z), y: 0 }
  }

  slide(x: number, z: number, dx: number, dz: number, radius = 0.3): { x: number; z: number; y: number } {
    let nx = x
    let nz = z
    if (!this.blocked(x + dx, z, radius)) nx = x + dx
    if (!this.blocked(nx, z + dz, radius)) nz = z + dz
    return { x: nx, z: nz, y: 0 }
  }

  setActiveDay(day: number | null): void {
    this.lastDay = day
    for (const entry of this.dayGatedNodes) {
      if (entry.showOnDays) {
        entry.obj.visible = day !== null && entry.showOnDays.includes(day)
      } else if (entry.showFromDay !== undefined) {
        entry.obj.visible = day !== null && day >= entry.showFromDay
      }
    }
  }

  async ensureLoaded(): Promise<void> {
    if (this.loaded) return
    if (this.loadingPromise) return this.loadingPromise

    this.loadingPromise = (async () => {
      try {
        const gltf = await new GLTFLoader().loadAsync(`/interiors_batch_a_v1/${this.spec.file}`)
        const root = gltf.scene
        root.position.set(0, 0, 0)
        root.rotation.set(0, 0, 0)
        root.scale.set(1, 1, 1)
        root.matrixAutoUpdate = false
        root.updateMatrix()

        root.traverse((obj) => {
          obj.matrixAutoUpdate = false
          obj.updateMatrix()

          const ud = (obj as unknown as { userData?: Record<string, unknown> }).userData
          if (Array.isArray(ud?.showOnDays)) {
            this.dayGatedNodes.push({ obj, showOnDays: ud.showOnDays as number[] })
          } else if (typeof ud?.showFromDay === "number") {
            this.dayGatedNodes.push({ obj, showFromDay: ud.showFromDay })
          }

          if (!(obj instanceof THREE.Mesh)) return

          const pUd = (obj.parent as unknown as { userData?: Record<string, unknown> } | null)?.userData
          const castFlag = ud?.castShadow !== undefined ? ud.castShadow : pUd?.castShadow
          obj.castShadow = castFlag === true
          obj.receiveShadow = true

          const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
          for (const rawMat of mats) {
            if (!rawMat) continue
            const mat = rawMat as THREE.MeshStandardMaterial & { name?: string; userData?: Record<string, unknown> }
            const matName = (mat.name ?? "").toLowerCase()

            if (mat.userData?.workLight === true || matName === "pace_work_light_glow") {
              this.workLightMat = mat
              continue
            }
            if (
              mat.userData?.alwaysOn === true ||
              matName === "ia_glow_warm" ||
              matName === "ia_glow_strip" ||
              matName === "ia_sign"
            ) {
              mat.emissiveIntensity = 1.4
              continue
            }
            if (mat.userData?.daylightWindow === true || matName === "ia_window") {
              if (!this.daylightWindowMats.includes(mat)) this.daylightWindowMats.push(mat)
              continue
            }
            if (mat.userData?.mirror === true || matName === "ia_mirror") {
              mat.metalness = 1
              mat.roughness = 0.035
              mat.needsUpdate = true
            }
          }
        })

        this.group.add(root)
        this.loaded = true
        this.setActiveDay(this.lastDay)
      } catch (err) {
        console.warn(`Failed to load ${this.spec.file}:`, err)
      }
    })()

    return this.loadingPromise
  }

  update(nowSec: number, activeDay: number | null, flags: Record<string, boolean>, daylightLevel: number): void {
    const winEmissive = 0.08 + (1.0 - 0.08) * Math.max(0, Math.min(1, daylightLevel))
    for (const mat of this.daylightWindowMats) {
      mat.emissiveIntensity = winEmissive
    }
    if (this.workLightPoint || this.workLightMat) {
      const level = computeWorkLightLevel(nowSec, activeDay, flags)
      if (this.workLightMat) {
        this.workLightMat.emissiveIntensity = 0.2 + (2.4 - 0.2) * level
      }
      if (this.workLightPoint) {
        this.workLightPoint.intensity = 0.15 + (3.0 - 0.15) * level
      }
    }
  }
}
