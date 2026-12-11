import * as THREE from "three"
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js"
import type { LampPoint, NightMatEntry, PropBox, PropCircle, StreetPropsController } from "./streetProps"
import type { VictoriaWorld } from "./victoriaMap"

type ExcludeTuple = [string, number, number, number, string] // [type, x, z, y, landmark]
type PointLightTuple = [number, number, number, string] // [x, y, z, colourHex]

export type LandmarksMeta = {
  landmarks: Record<
    string,
    {
      name: string
      file: string
      colliders?: {
        circles?: PropCircle[]
        boxes?: PropBox[]
      }
      pointLightPositions?: PointLightTuple[]
    }
  >
  excludeInstances?: {
    props?: ExcludeTuple[]
    details?: ExcludeTuple[]
  }
}

export type LandmarkExcludes = {
  props: Set<string>
  propXZ: Set<string>
  details: Set<string>
}

export function buildExcludeSets(meta: LandmarksMeta): LandmarkExcludes {
  const props = new Set<string>()
  const propXZ = new Set<string>()
  const details = new Set<string>()
  for (const [type, x, z] of meta.excludeInstances?.props ?? []) {
    props.add(`${type}|${x.toFixed(2)}|${z.toFixed(2)}`)
    propXZ.add(`${x.toFixed(2)}|${z.toFixed(2)}`)
  }
  for (const [type, x, z] of meta.excludeInstances?.details ?? []) {
    details.add(`${type}|${x.toFixed(2)}|${z.toFixed(2)}`)
  }
  return { props, propXZ, details }
}

export async function fetchLandmarksMeta(): Promise<{ meta: LandmarksMeta; excludes: LandmarkExcludes } | null> {
  try {
    const res = await fetch("/landmarks/landmarks_meta.json")
    if (!res.ok) return null
    const meta = (await res.json()) as LandmarksMeta
    return { meta, excludes: buildExcludeSets(meta) }
  } catch (err) {
    console.warn("Failed to load landmarks_meta.json:", err)
    return null
  }
}

/**
 * Loads the hand-built landmarks (Gate of Harmonious Interest, Fan Tan Alley,
 * Market Square) at (0,0,0) scale 1 as static children of `cityGroup`, registers
 * `fan_tan_floor` for ground snapping, adds colliders, night materials, and
 * PointLight candidates.
 */
export async function loadLandmarks(opts: {
  cityGroup: THREE.Group
  victoriaWorld: VictoriaWorld
  windowMats: THREE.MeshStandardMaterial[]
  metaPromise: Promise<{ meta: LandmarksMeta; excludes: LandmarkExcludes } | null>
  onWindowsUpdated?: () => void
  onPropsAttach: (attach: (ctrl: StreetPropsController) => void) => void
  onCollidersReady: (circles: PropCircle[], boxes: PropBox[]) => void
}): Promise<void> {
  const { cityGroup, victoriaWorld, windowMats, metaPromise, onWindowsUpdated, onPropsAttach, onCollidersReady } = opts

  const loadedMeta = await metaPromise
  if (!loadedMeta) return
  const { meta } = loadedMeta

  const circles: PropCircle[] = []
  const boxes: PropBox[] = []
  const lampPoints: LampPoint[] = []
  for (const lm of Object.values(meta.landmarks)) {
    if (lm.colliders?.circles) circles.push(...lm.colliders.circles)
    if (lm.colliders?.boxes) boxes.push(...lm.colliders.boxes)
    if (lm.pointLightPositions) {
      for (const [x, y, z, color] of lm.pointLightPositions) {
        lampPoints.push({ x, y, z, color })
      }
    }
  }
  onCollidersReady(circles, boxes)

  const loader = new GLTFLoader()
  const nightMats: NightMatEntry[] = []
  const seenNight = new Set<THREE.MeshStandardMaterial>()
  let windowsAdded = false

  const files = Object.values(meta.landmarks).map((lm) => lm.file)
  await Promise.all(
    files.map(async (file) => {
      try {
        const gltf = await loader.loadAsync(`/landmarks/${file}`)
        const root = gltf.scene
        root.position.set(0, 0, 0)
        root.rotation.set(0, 0, 0)
        root.scale.set(1, 1, 1)
        root.matrixAutoUpdate = false
        root.updateMatrix()

        root.traverse((obj) => {
          obj.matrixAutoUpdate = false
          obj.updateMatrix()
          if (!(obj instanceof THREE.Mesh)) return

          const nodeName = ((obj as unknown as { name?: string }).name ?? "").toLowerCase()
          const parentName = ((obj.parent as unknown as { name?: string } | null)?.name ?? "").toLowerCase()
          const ud = (obj as unknown as { userData?: Record<string, unknown> }).userData
          const pUd = (obj.parent as unknown as { userData?: Record<string, unknown> } | null)?.userData
          const castFlag = ud?.castShadow !== undefined ? ud.castShadow : pUd?.castShadow
          obj.castShadow = castFlag === true
          obj.receiveShadow = true

          if (file === "fan_tan_alley.glb" && (nodeName === "fan_tan_floor" || parentName === "fan_tan_floor")) {
            victoriaWorld.addWalkMesh(obj)
          }

          const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
          for (const rawMat of mats) {
            if (!rawMat) continue
            const mat = rawMat as THREE.MeshStandardMaterial & { name?: string; userData?: Record<string, unknown> }
            const matName = (mat.name ?? "").toLowerCase()

            if (matName === "lm_water") {
              mat.transparent = true
              mat.depthWrite = false
              mat.needsUpdate = true
            }

            if (mat.userData?.nightLights === true && !seenNight.has(mat)) {
              seenNight.add(mat)
              const maxIntensity = matName === "lm_glow_red" ? 1.0 : 1.6
              nightMats.push({ mat, maxIntensity })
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
      } catch (err) {
        console.warn(`Failed to load landmark ${file}:`, err)
      }
    }),
  )

  if (windowsAdded) onWindowsUpdated?.()
  onPropsAttach((ctrl) => {
    if (nightMats.length) ctrl.addNightMats(nightMats)
    if (lampPoints.length) ctrl.addLampPoints(lampPoints)
  })
}
