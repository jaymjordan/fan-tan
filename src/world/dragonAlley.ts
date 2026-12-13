import * as THREE from "three"
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js"
import type { LampPoint, NightMatEntry, PropBox, PropChunk, PropCircle, StreetPropsController } from "./streetProps"
import type { ColliderCarve, VictoriaWorld } from "./victoriaMap"

/** Dragon Alley asset folder under public/ (v2 drop-in; the v1 folder can be deleted once v2 is live). */
export const DRAGON_ALLEY_DIR = "/dragon_alley_v2"
export const DRAGON_ALLEY_MANIFEST = `${DRAGON_ALLEY_DIR}/dragon_alley_v2_manifest.json`
export const DRAGON_ALLEY_GLB = `${DRAGON_ALLEY_DIR}/dragon_alley_v2.glb`

type ExcludeTuple = [string, number, number, number, string]
type PointLightTuple = [number, number, number, string]

export type DragonAlleyManifest = {
  cull: {
    expectedRemovedTriangles?: number
  }
  colliders?: {
    circles?: PropCircle[]
    boxes?: PropBox[]
  }
  colliderCarve?: ColliderCarve
  pointLightPositions?: PointLightTuple[]
  stutterLampLight?: PointLightTuple
  studioDoor?: {
    doorCentre: [number, number]
    stepPad: [number, number]
  }
  interior?: {
    file: string
    pointLightPositions?: PointLightTuple[]
  }
  excludeInstances?: {
    props?: ExcludeTuple[]
    details?: ExcludeTuple[]
  }
}

export type DragonAlleyExcludes = {
  props: Set<string>
  propXZ: Set<string>
  details: Set<string>
}

export type DragonAlleyController = {
  ensureStudioLoaded(onWindowsUpdated?: () => void): Promise<void>
  /** Call on studio entry: hides the exterior impostor card at once so nothing flashes while the room appears. */
  enterStudio(): void
  update(
    nowSec: number,
    heroX: number,
    heroZ: number,
    nightWeight: number,
    flags: Record<string, boolean>,
    onWindowsUpdated?: () => void,
  ): void
}

export function buildDragonAlleyExcludes(manifest: DragonAlleyManifest | null): DragonAlleyExcludes {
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

export async function fetchDragonAlleyManifest(): Promise<DragonAlleyManifest | null> {
  try {
    const res = await fetch(DRAGON_ALLEY_MANIFEST)
    if (!res.ok) return null
    return (await res.json()) as DragonAlleyManifest
  } catch (err) {
    console.warn(`Failed to load ${DRAGON_ALLEY_MANIFEST}:`, err)
    return null
  }
}

function hash01(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123
  return x - Math.floor(x)
}

/**
 * Deterministic, photosensitivity-safe stutter curve in [0, 1] (1 = steady, <1 = dip).
 * Produces clusters of 2-3 soft dips (<= 3 Hz) every 2.5-6 s (or 1.6-3.8 s when urgent).
 */
export function computeStutterFactor(nowSec: number, urgent: boolean): number {
  const period = urgent ? 2.6 : 4.2
  const cycle = Math.floor(nowSec / period)
  const localT = nowSec - cycle * period
  const triggerAt = 0.6 + hash01(cycle + 1) * (period - 1.4)
  const dipCount = hash01(cycle + 17) > 0.45 ? 3 : 2
  const spacing = 0.36 // <= ~2.8 Hz, gentle for photosensitivity
  for (let i = 0; i < dipCount; i++) {
    const start = triggerAt + i * spacing
    const dur = 0.06 + hash01(cycle * 7 + i) * 0.06 // 60-120 ms
    const dt = localT - start
    if (dt >= 0 && dt <= dur) {
      const u = Math.sin((dt / dur) * Math.PI)
      return 1 - u * 0.85
    }
  }
  return 1
}

/**
 * Loads `dragon_alley_v2.glb`, registers walk floors, colliders, collider carve,
 * PointLights, alwaysOn studio glow, preloaded `studio_okada_interior_v1.glb`, and
 * the deterministic stuttering lamp.
 */
export async function loadDragonAlley(opts: {
  scene: THREE.Scene
  cityGroup: THREE.Group
  victoriaWorld: VictoriaWorld
  windowMats: THREE.MeshStandardMaterial[]
  manifestPromise: Promise<DragonAlleyManifest | null>
  onWindowsUpdated?: () => void
  onPropsAttach: (attach: (ctrl: StreetPropsController) => void) => void
  onCollidersReady: (circles: PropCircle[], boxes: PropBox[]) => void
}): Promise<DragonAlleyController | null> {
  const { scene, cityGroup, victoriaWorld, windowMats, manifestPromise, onWindowsUpdated, onPropsAttach, onCollidersReady } = opts
  const manifest = await manifestPromise
  if (!manifest) return null

  if (manifest.colliderCarve) {
    victoriaWorld.setColliderCarve(manifest.colliderCarve)
  }

  const circles = manifest.colliders?.circles ?? []
  const boxes = manifest.colliders?.boxes ?? []
  if (circles.length || boxes.length) {
    onCollidersReady(circles, boxes)
  }

  const lampPoints: LampPoint[] = (manifest.pointLightPositions ?? []).map(([x, y, z, color]) => ({ x, y, z, color }))
  const nightMats: NightMatEntry[] = []
  const seenNight = new Set<THREE.MeshStandardMaterial>()
  const cullChunks: PropChunk[] = []
  let windowsAdded = false
  let stutterMat: THREE.MeshStandardMaterial | null = null
  let studioImpostor: THREE.Object3D | null = null
  let attachedPropsCtrl: StreetPropsController | null = null

  const sl = manifest.stutterLampLight ?? [-77.366, 3.05, -61.584, "#ffc27a"]
  const stutterLight = new THREE.PointLight(sl[3] || "#ffc27a", 0.35, 7, 2)
  stutterLight.castShadow = false
  stutterLight.position.set(sl[0], sl[1] - 0.05, sl[2])
  scene.add(stutterLight)

  const box = new THREE.Box3()
  const center = new THREE.Vector3()
  const size = new THREE.Vector3()

  function processLoadedRoot(root: THREE.Group, defaultDrawDist = 0): void {
    root.position.set(0, 0, 0)
    root.rotation.set(0, 0, 0)
    root.scale.set(1, 1, 1)
    root.matrixAutoUpdate = false
    root.updateMatrix()
    root.updateMatrixWorld()

    root.traverse((obj) => {
      obj.matrixAutoUpdate = false
      obj.updateMatrix()

      const ud = (obj as unknown as { userData?: Record<string, unknown> }).userData
      if (ud?.hideWhenInteriorLoaded === true || ((obj as unknown as { name?: string }).name ?? "") === "studio_okada_impostor") {
        studioImpostor = obj
      }

      const rawDist = typeof ud?.drawDistance === "number" ? ud.drawDistance : defaultDrawDist
      if (rawDist > 0 && obj !== root) {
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
            drawDistance: rawDist,
          })
        }
      }

      if (!(obj instanceof THREE.Mesh)) return

      const pUd = (obj.parent as unknown as { userData?: Record<string, unknown> } | null)?.userData
      const castFlag = ud?.castShadow !== undefined ? ud.castShadow : pUd?.castShadow
      obj.castShadow = castFlag === true
      obj.receiveShadow = true

      if (ud?.walkMesh === true || pUd?.walkMesh === true) {
        victoriaWorld.addWalkMesh(obj)
      }
      if (ud?.hidden === true || pUd?.hidden === true) {
        obj.visible = false
      }

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
      for (const rawMat of mats) {
        if (!rawMat) continue
        const mat = rawMat as THREE.MeshStandardMaterial & { name?: string; userData?: Record<string, unknown> }
        const matName = (mat.name ?? "").toLowerCase()

        if (mat.userData?.stutterLamp === true || matName === "da_stutter_lamp_glow") {
          stutterMat = mat
          continue
        }
        if (mat.userData?.alwaysOn === true || matName === "da_studio_glow") {
          continue
        }
        if (mat.userData?.nightLights === true && !seenNight.has(mat)) {
          seenNight.add(mat)
          const maxIntensity = matName === "da_sign" ? 1.4 : 1.6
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
  }

  const loader = new GLTFLoader()
  try {
    const gltf = await loader.loadAsync(DRAGON_ALLEY_GLB)
    processLoadedRoot(gltf.scene, 0)
  } catch (err) {
    console.warn(`Failed to load ${DRAGON_ALLEY_GLB}:`, err)
  }

  let studioLoaded = false
  let studioLoading: Promise<void> | null = null
  let interiorLampPointsAdded = false
  function addInteriorLampPoints(ctrl: StreetPropsController): void {
    if (interiorLampPointsAdded) return
    interiorLampPointsAdded = true
    const intPts: LampPoint[] = (manifest?.interior?.pointLightPositions ?? []).map(([x, y, z, color]) => ({ x, y, z, color }))
    if (intPts.length) ctrl.addLampPoints(intPts)
  }

  if (windowsAdded) onWindowsUpdated?.()
  onPropsAttach((ctrl) => {
    attachedPropsCtrl = ctrl
    if (cullChunks.length) ctrl.addChunks(cullChunks)
    if (nightMats.length) ctrl.addNightMats(nightMats)
    if (lampPoints.length) ctrl.addLampPoints(lampPoints)
    if (studioLoaded) addInteriorLampPoints(ctrl)
  })

  let d8LampSteadyUntil = -1
  let sawD8Lamp = false

  async function ensureStudioLoaded(onWinUpd?: () => void): Promise<void> {
    if (studioLoaded) return
    if (studioLoading) return studioLoading
    const file = manifest?.interior?.file ?? "studio_okada_interior_v1.glb"
    studioLoading = (async () => {
      try {
        const beforeChunks = cullChunks.length
        const beforeNight = nightMats.length
        windowsAdded = false
        const gltf = await loader.loadAsync(`${DRAGON_ALLEY_DIR}/${file}`)
        processLoadedRoot(gltf.scene, 60)
        if (studioImpostor) studioImpostor.visible = false
        if (attachedPropsCtrl) {
          if (cullChunks.length > beforeChunks) attachedPropsCtrl.addChunks(cullChunks.slice(beforeChunks))
          if (nightMats.length > beforeNight) attachedPropsCtrl.addNightMats(nightMats.slice(beforeNight))
          addInteriorLampPoints(attachedPropsCtrl)
        }
        if (windowsAdded) onWinUpd?.()
        studioLoaded = true
      } catch (err) {
        studioLoading = null
        console.warn("Failed to load studio_okada_interior_v1.glb:", err)
      }
    })()
    return studioLoading
  }

  // The interior is only about 491 KB: preload it right away instead of waiting for the 60 m proximity check,
  // so stepping through the Voice Studio door never shows an empty (grey) room while it downloads.
  void ensureStudioLoaded(onWindowsUpdated)

  const doorX = manifest.studioDoor?.doorCentre[0] ?? -74.751
  const doorZ = manifest.studioDoor?.doorCentre[1] ?? -61.032

  return {
    ensureStudioLoaded,
    enterStudio() {
      if (studioImpostor) (studioImpostor as THREE.Object3D).visible = false
      void ensureStudioLoaded(onWindowsUpdated)
    },
    update(nowSec, heroX, heroZ, nightWeight, flags, onWinUpd) {
      if (!studioLoaded && !studioLoading) {
        const dx = heroX - doorX
        const dz = heroZ - doorZ
        if (dx * dx + dz * dz < 60 * 60) {
          void ensureStudioLoaded(onWinUpd)
        }
      }

      if (flags["d8.lamp"] && !sawD8Lamp) {
        sawD8Lamp = true
        d8LampSteadyUntil = nowSec + 4.0
      } else if (!flags["d8.lamp"]) {
        sawD8Lamp = false
      }

      const base = 0.35 + (1.0 - 0.35) * Math.max(0, Math.min(1, nightWeight))
      const urgent = !!flags["d1.lesson"] && !flags["d1.clue"]
      const steady = nowSec < d8LampSteadyUntil
      const stutter = steady ? 1 : computeStutterFactor(nowSec, urgent)
      const level = base * stutter

      if (stutterMat) {
        stutterMat.emissiveIntensity = 0.15 + (2.2 - 0.15) * level
      }
      stutterLight.intensity = 0.1 + (3.0 - 0.1) * level
    },
  }
}
