import * as THREE from "three"
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js"
import type { LampPoint, NightMatEntry, PropBox, PropCircle, StreetPropsController } from "./streetProps"

type PointLightTuple = [number, number, number, string, string?]
type ExcludeTuple = [string, number, number, number, string]

export type BusPackManifest = {
  version: string
  files: Record<string, { bytes: number; nodes: string[]; triangles: number; drawCalls: number }>
  colliders: { circles?: PropCircle[]; boxes?: PropBox[] }
  pointLightPositions?: PointLightTuple[]
  nightMaterials?: { nightLights?: string[]; alwaysOn?: string[] }
  excludeInstances?: {
    props?: ExcludeTuple[]
    details?: ExcludeTuple[]
  }
}

export type BusPackExcludes = {
  props: Set<string>
  propXZ: Set<string>
  details: Set<string>
}

export function buildBusPackExcludes(manifest: BusPackManifest | null): BusPackExcludes {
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

export const BUS_PACK_BASE = "/bus_pack_v1"

export async function fetchBusPackManifest(): Promise<BusPackManifest | null> {
  try {
    const res = await fetch(`${BUS_PACK_BASE}/bus_pack_v1_manifest.json`)
    if (!res.ok) return null
    return (await res.json()) as BusPackManifest
  } catch (err) {
    console.warn("Failed to load bus_pack_v1_manifest.json:", err)
    return null
  }
}

/**
 * Loads `bus_pack_v1.glb` (Chatham St bus stop shelter, stop pole and the parked,
 * walkable double-decker) at (0,0,0) scale 1 as a static child of `cityGroup`.
 * Hidden walk meshes (userData.hidden) are set invisible and are NOT added to
 * victoriaWorld walk meshes: the bus floor comes from busFloorY in busPackGeometry.ts.
 * bp_glow_warm / bp_sign / bp_headlight / bp_taillight follow the night ramp; bp_led
 * (the DOWNTOWN destination board) stays lit.
 */
export async function loadBusPack(opts: {
  cityGroup: THREE.Group
  manifestPromise: Promise<BusPackManifest | null>
  onPropsAttach: (attach: (ctrl: StreetPropsController) => void) => void
  onCollidersReady: (circles: PropCircle[], boxes: PropBox[]) => void
}): Promise<THREE.Object3D | null> {
  const { cityGroup, manifestPromise, onPropsAttach, onCollidersReady } = opts
  const manifest = await manifestPromise
  if (!manifest) return null

  onCollidersReady([...(manifest.colliders.circles ?? [])], [...(manifest.colliders.boxes ?? [])])
  const lampPoints: LampPoint[] = (manifest.pointLightPositions ?? []).map(([x, y, z, color]) => ({ x, y, z, color }))
  const alwaysOn = new Set(manifest.nightMaterials?.alwaysOn ?? ["bp_led"])

  try {
    const gltf = await new GLTFLoader().loadAsync(`${BUS_PACK_BASE}/bus_pack_v1.glb`)
    const root = gltf.scene
    root.position.set(0, 0, 0)
    root.rotation.set(0, 0, 0)
    root.scale.set(1, 1, 1)
    const nightMats: NightMatEntry[] = []
    const seen = new Set<THREE.MeshStandardMaterial>()
    const hidden: THREE.Object3D[] = []
    root.traverse((obj) => {
      const ud = (obj as unknown as { userData?: Record<string, unknown> }).userData
      if (ud?.hidden === true || ud?.walkMesh === true) {
        hidden.push(obj)
        return
      }
      if (!(obj instanceof THREE.Mesh)) return
      obj.castShadow = true
      obj.receiveShadow = true
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
      for (const rawMat of mats) {
        if (!rawMat) continue
        const mat = rawMat as THREE.MeshStandardMaterial & { name?: string; userData?: Record<string, unknown> }
        if (seen.has(mat)) continue
        seen.add(mat)
        const name = (mat.name ?? "").toLowerCase()
        if (alwaysOn.has(name)) {
          mat.emissiveIntensity = 1.3
          continue
        }
        if (mat.userData?.nightLights === true) {
          nightMats.push({ mat, maxIntensity: name === "bp_sign" ? 1.2 : name === "bp_headlight" ? 2.0 : 1.6 })
        }
      }
    })
    for (const obj of hidden) obj.visible = false
    root.updateMatrixWorld()
    root.traverse((obj) => {
      obj.matrixAutoUpdate = false
    })
    cityGroup.add(root)
    onPropsAttach((ctrl) => {
      if (nightMats.length) ctrl.addNightMats(nightMats)
      if (lampPoints.length) ctrl.addLampPoints(lampPoints)
    })
    return root
  } catch (err) {
    console.warn("Failed to load bus_pack_v1.glb:", err)
    return null
  }
}
