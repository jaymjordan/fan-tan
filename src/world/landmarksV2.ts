import * as THREE from "three"
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js"
import type { LampPoint, NightMatEntry, PropBox, PropChunk, PropCircle, StreetPropsController } from "./streetProps"

type ExcludeTuple = [string, number, number, number, string]
type PointLightTuple = [number, number, number, string]

export type LandmarksV2Manifest = {
  files: {
    landmarks?: { file: string }
    streetscape?: { file: string }
  }
  cull: unknown
  replaced_osm_ids: string[]
  landmarks: Record<
    string,
    {
      colliders?: { circles?: PropCircle[]; boxes?: PropBox[] }
      pointLightPositions?: PointLightTuple[]
    }
  >
  streetscape?: {
    colliders?: { circles?: PropCircle[]; boxes?: PropBox[] }
    pointLightPositions?: PointLightTuple[]
  }
  excludeInstances?: {
    props?: ExcludeTuple[]
    details?: ExcludeTuple[]
  }
}

export type LandmarksV2Excludes = {
  props: Set<string>
  propXZ: Set<string>
  details: Set<string>
}

export function buildLandmarksV2Excludes(manifest: LandmarksV2Manifest | null): LandmarksV2Excludes {
  const props = new Set<string>()
  const propXZ = new Set<string>()
  const details = new Set<string>()
  for (const [type, x, z] of manifest?.excludeInstances?.props ?? []) {
    props.add(`${type}|${x.toFixed(2)}|${z.toFixed(2)}`)
    propXZ.add(`${x.toFixed(2)}|${z.toFixed(2)}`)
  }
  for (const [type, x, z] of manifest?.excludeInstances?.details ?? []) {
    details.add(`${type}|${x.toFixed(2)}|${z.toFixed(2)}`)
  }
  return { props, propXZ, details }
}

export async function fetchLandmarksV2Manifest(): Promise<LandmarksV2Manifest | null> {
  try {
    const res = await fetch("/landmarks_v2/landmarks_v2_manifest.json")
    if (!res.ok) return null
    return (await res.json()) as LandmarksV2Manifest
  } catch (err) {
    console.warn("Failed to load landmarks_v2_manifest.json:", err)
    return null
  }
}

/**
 * Loads `landmarks_v2.glb` (11 hero Chinatown/Store/Herald facades) and
 * `chinatown_streetscape_v2.glb` at (0,0,0) scale 1 as static children of `cityGroup`,
 * wiring drawDistance culling, colliders, PointLight candidates, lv2_glass nightWindows,
 * and lv2_glow_warm / lv2_glow_cool / lv2_sign nightLights.
 */
export async function loadLandmarksV2(opts: {
  cityGroup: THREE.Group
  windowMats: THREE.MeshStandardMaterial[]
  manifestPromise: Promise<LandmarksV2Manifest | null>
  hideNodes?: string[]
  onWindowsUpdated?: () => void
  onPropsAttach: (attach: (ctrl: StreetPropsController) => void) => void
  onCollidersReady: (circles: PropCircle[], boxes: PropBox[]) => void
}): Promise<void> {
  const { cityGroup, windowMats, manifestPromise, hideNodes = [], onWindowsUpdated, onPropsAttach, onCollidersReady } = opts
  const manifest = await manifestPromise
  if (!manifest) return

  const hideSet = new Set(hideNodes)
  const circles: PropCircle[] = []
  const boxes: PropBox[] = []
  const lampPoints: LampPoint[] = []

  for (const [key, lm] of Object.entries(manifest.landmarks ?? {})) {
    if (hideSet.has(key)) continue
    if (lm.colliders?.circles) circles.push(...lm.colliders.circles)
    if (lm.colliders?.boxes) boxes.push(...lm.colliders.boxes)
    for (const [x, y, z, color] of lm.pointLightPositions ?? []) {
      lampPoints.push({ x, y, z, color })
    }
  }
  if (manifest.streetscape?.colliders?.circles) circles.push(...manifest.streetscape.colliders.circles)
  if (manifest.streetscape?.colliders?.boxes) boxes.push(...manifest.streetscape.colliders.boxes)
  for (const [x, y, z, color] of manifest.streetscape?.pointLightPositions ?? []) {
    lampPoints.push({ x, y, z, color })
  }
  onCollidersReady(circles, boxes)

  const loader = new GLTFLoader()
  const glbFiles = ["/landmarks_v2/landmarks_v2.glb", "/landmarks_v2/chinatown_streetscape_v2.glb"]
  const nightMats: NightMatEntry[] = []
  const seenNight = new Set<THREE.MeshStandardMaterial>()
  const cullChunks: PropChunk[] = []
  let windowsAdded = false

  const box = new THREE.Box3()
  const center = new THREE.Vector3()
  const size = new THREE.Vector3()

  await Promise.all(
    glbFiles.map(async (url) => {
      try {
        const gltf = await loader.loadAsync(url)
        const root = gltf.scene
        root.position.set(0, 0, 0)
        root.rotation.set(0, 0, 0)
        root.scale.set(1, 1, 1)
        root.matrixAutoUpdate = false
        root.updateMatrix()
        root.updateMatrixWorld()

        root.traverse((obj) => {
          obj.matrixAutoUpdate = false
          obj.updateMatrix()

          const objName = (obj as unknown as { name?: string }).name ?? ""
          if (hideSet.has(objName)) {
            obj.visible = false
            return
          }

          const ud = (obj as unknown as { userData?: Record<string, unknown> }).userData
          const drawDist = typeof ud?.drawDistance === "number" ? ud.drawDistance : 0
          if (drawDist > 0 && obj !== root) {
            box.setFromObject(obj)
            if (box.max.x >= box.min.x) {
              center.set(
                (box.min.x + box.max.x) * 0.5,
                (box.min.y + box.max.y) * 0.5,
                (box.min.z + box.max.z) * 0.5,
              )
              box.getSize(size)
              const radius = Math.max(8, Math.hypot(size.x, size.y, size.z) * 0.5 + 4)
              cullChunks.push({
                meshes: [obj],
                cx: center.x,
                cy: center.y,
                cz: center.z,
                radius,
                drawDistance: drawDist,
              })
            }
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

            if (mat.userData?.nightLights === true && !seenNight.has(mat)) {
              seenNight.add(mat)
              const maxIntensity = matName === "lv2_sign" ? 1.4 : 1.6
              nightMats.push({ mat, maxIntensity })
            }

            if (mat.userData?.nightWindows === true && !windowMats.includes(mat)) {
              mat.emissive.setRGB(1, 1, 1)
              mat.emissiveIntensity = 0
              windowMats.push(mat)
              windowsAdded = true
            }
          }
        })

        cityGroup.add(root)
      } catch (err) {
        console.warn(`Failed to load ${url}:`, err)
      }
    }),
  )

  if (windowsAdded) onWindowsUpdated?.()
  onPropsAttach((ctrl) => {
    if (cullChunks.length) ctrl.addChunks(cullChunks)
    if (nightMats.length) ctrl.addNightMats(nightMats)
    if (lampPoints.length) ctrl.addLampPoints(lampPoints)
  })
}
