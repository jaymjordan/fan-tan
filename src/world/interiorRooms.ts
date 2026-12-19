import * as THREE from "three"
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js"
import { PropColliderHash, type LampPoint, type PropBox, type PropCircle } from "./streetProps"

/**
 * Off-map interior rooms (interiors_batch_a_v1 and interiors_batch_b_v1).
 *
 * Each pack ships one manifest with a rooms map. Every room loads at (0, 0, 0) in the map_data.json world frame on
 * the interiors lot (x 4500, z 4500 to 4800), has a flat floor at y = 0, and carries its own 2D colliders, so a
 * controller can collide and walk from the manifest alone while its GLB is still streaming in.
 */

export type InteriorPackId = "a" | "b"

export const INTERIOR_PACKS: Record<InteriorPackId, { base: string; manifest: string; param: string }> = {
  a: { base: "/interiors_batch_a_v1/", manifest: "interiors_batch_a_v1_manifest.json", param: "interiors_a" },
  b: { base: "/interiors_batch_b_v1/", manifest: "interiors_batch_b_v1_manifest.json", param: "interiors_b" },
}

export type InteriorRoomEntry = {
  file: string
  roomKey: string
  map: string
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
  spawn: { map: string; x: number; y: number; facing: string }
  colliders: { circles: number[][]; boxes: number[][] }
  pointLightPositions: (number | string)[][]
}

export type InteriorsManifest = {
  version: string
  rooms: Record<string, InteriorRoomEntry>
}

/** The parts of the save that drive day-gated room nodes. */
export type InteriorStoryState = {
  activeDay: number | null
  flags: Record<string, boolean>
  outfits: string[]
}

export async function fetchInteriorsManifest(pack: InteriorPackId): Promise<InteriorsManifest | null> {
  const p = INTERIOR_PACKS[pack]
  try {
    const res = await fetch(p.base + p.manifest)
    if (!res.ok) return null
    return (await res.json()) as InteriorsManifest
  } catch (err) {
    console.warn("Failed to load " + p.manifest + ":", err)
    return null
  }
}

type GatedNode = { obj: THREE.Object3D; ud: Record<string, unknown> }

/** True when a node with this userData should be visible for the current story state. */
export function storyNodeVisible(ud: Record<string, unknown>, state: InteriorStoryState): boolean {
  const day = state.activeDay ?? 0
  const onDays = ud.showOnDays as number[] | undefined
  if (Array.isArray(onDays) && !onDays.includes(day)) return false
  const fromDay = ud.showFromDay as number | undefined
  if (typeof fromDay === "number" && day < fromDay) return false
  const whenFlag = ud.showWhenFlag as string | undefined
  if (typeof whenFlag === "string" && !state.flags[whenFlag]) return false
  const showOutfit = ud.showWhenOutfit as string | undefined
  if (typeof showOutfit === "string" && !state.outfits.includes(showOutfit)) return false
  const hideOutfit = ud.hideWhenOutfit as string | undefined
  if (typeof hideOutfit === "string" && state.outfits.includes(hideOutfit)) return false
  return true
}

/** One interior room: collision, floor and lamp points from the manifest, the GLB on demand. */
export class RoomInteriorController {
  readonly key: string
  readonly map: string
  readonly bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
  readonly group: THREE.Group
  readonly colliders: PropColliderHash
  readonly lampPoints: LampPoint[]
  private readonly url: string
  private loading: Promise<void> | null = null
  private readonly gated: GatedNode[] = []
  private readonly windowMats: THREE.MeshStandardMaterial[] = []
  private story: InteriorStoryState | null = null

  constructor(key: string, room: InteriorRoomEntry, base: string) {
    this.key = key
    this.map = room.map
    this.bounds = { ...room.bounds }
    this.url = base + room.file
    this.group = new THREE.Group()
    this.group.visible = false
    this.colliders = new PropColliderHash(
      room.colliders.circles.map((c) => [c[0], c[1], c[2]] as PropCircle),
      room.colliders.boxes.map((b) => [b[0], b[1], b[2], b[3], b[4] ?? 0] as PropBox),
    )
    this.lampPoints = room.pointLightPositions.map(([x, y, z, color]) => ({
      x: Number(x),
      y: Number(y),
      z: Number(z),
      color: typeof color === "string" ? color : undefined,
    }))
  }

  contains(x: number, z: number): boolean {
    const b = this.bounds
    return x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ
  }

  blocked(x: number, z: number, radius = 0.3): boolean {
    const b = this.bounds
    if (x < b.minX + radius || x > b.maxX - radius || z < b.minZ + radius || z > b.maxZ - radius) return true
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

  /** Show or hide day-gated and flag-gated nodes (call on entering the room and when flags change). */
  applyStory(state: InteriorStoryState): void {
    this.story = state
    for (const g of this.gated) g.obj.visible = storyNodeVisible(g.ud, state)
  }

  /** Drive the daylight window panes from the clock: about 1 by day, 0.35 at dusk, 0.08 to 0.15 at night. */
  setDaylight(intensity: number): void {
    for (const m of this.windowMats) m.emissiveIntensity = intensity
  }

  ensureLoaded(): Promise<void> {
    if (this.loading) return this.loading
    this.loading = (async () => {
      const loader = new GLTFLoader()
      const gltf = await loader.loadAsync(this.url)
      const root = gltf.scene
      root.matrixAutoUpdate = false
      root.updateMatrix()
      root.traverse((obj) => {
        obj.matrixAutoUpdate = false
        obj.updateMatrix()
        const ud = obj.userData ?? {}
        const pud = obj.parent?.userData ?? {}
        const named = (obj as THREE.Object3D & { name?: string }).name ?? ""
        if (this.key === "village" && named === "village_cardigan") {
          obj.visible = false
        } else if (
          ud.showOnDays !== undefined ||
          ud.showFromDay !== undefined ||
          ud.showWhenFlag !== undefined ||
          ud.showWhenOutfit !== undefined ||
          ud.hideWhenOutfit !== undefined
        ) {
          this.gated.push({ obj, ud })
        }
        if (!(obj instanceof THREE.Mesh)) return
        const cast = ud.castShadow !== undefined ? ud.castShadow : pud.castShadow
        obj.castShadow = cast === true
        obj.receiveShadow = true
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
        for (const raw of mats) {
          if (!raw) continue
          const mat = raw as THREE.MeshStandardMaterial & { userData?: Record<string, unknown> }
          if (mat.userData?.alwaysOn === true) mat.emissiveIntensity = 1.4
          if (mat.userData?.daylightWindow === true && !this.windowMats.includes(mat)) this.windowMats.push(mat)
        }
      })
      this.group.add(root)
      if (this.key === "village") {
        await this.loadVillageClothesAddons(loader)
      }
      if (this.story) this.applyStory(this.story)
    })()
    return this.loading
  }

  private async loadVillageClothesAddons(loader: GLTFLoader): Promise<void> {
    const addons: Array<{
      url: string
      pos: [number, number, number]
      rotY: number
      gateKind?: "cardigan" | "bag"
    }> = [
      { url: "/value_village_clothes_v1/garments/quest/quest_wool_cardigan.glb", pos: [4490.45, 1.92, 4799.8], rotY: Math.PI / 2, gateKind: "cardigan" },
      { url: "/value_village_clothes_v1/bundles/bundle_endcap_folded_knits.glb", pos: [4490.02, 0.0, 4799.8], rotY: 0 },
      { url: "/value_village_clothes_v1/garments/quest/quest_thrift_bag_bundle.glb", pos: [4507.4, 1.04, 4793.6], rotY: -0.35, gateKind: "bag" },
      { url: "/value_village_clothes_v1/bundles/bundle_aisle3_long_rack_section.glb", pos: [4494.5, 1.5, 4801.4], rotY: 0 },
      { url: "/value_village_clothes_v1/bundles/bundle_womens_mixed_rack_section.glb", pos: [4495.0, 1.5, 4798.4], rotY: 0 },
      { url: "/value_village_clothes_v1/bundles/bundle_mens_mixed_rack_section.glb", pos: [4498.5, 1.5, 4801.4], rotY: 0 },
    ]
    await Promise.all(
      addons.map(async (item) => {
        try {
          const gltf = await loader.loadAsync(item.url)
          const scene = gltf.scene
          scene.position.set(item.pos[0], item.pos[1], item.pos[2])
          scene.rotation.y = item.rotY
          scene.matrixAutoUpdate = false
          scene.updateMatrix()
          let cardiganRegistered = false
          scene.traverse((obj) => {
            obj.matrixAutoUpdate = false
            obj.updateMatrix()
            const ud = obj.userData ?? {}
            const named = (obj as THREE.Object3D & { name?: string }).name ?? ""
            if (item.gateKind === "cardigan" && (named === "village_cardigan" || ud.hideWhenOutfit !== undefined)) {
              this.gated.push({ obj, ud: { hideWhenOutfit: "wool", ...ud } })
              cardiganRegistered = true
            }
            if (obj instanceof THREE.Mesh) {
              obj.castShadow = true
              obj.receiveShadow = true
            }
          })
          if (item.gateKind === "cardigan" && !cardiganRegistered) {
            this.gated.push({ obj: scene, ud: { hideWhenOutfit: "wool" } })
          }
          if (item.gateKind === "bag") {
            const ud = { ...(scene.userData ?? {}), showWhenOutfit: "wool" }
            scene.userData = ud
            this.gated.push({ obj: scene, ud })
          }
          this.group.add(scene)
        } catch (err) {
          console.warn(`Failed to load ${item.url}:`, err)
        }
      }),
    )
  }
}

export function createRoomControllers(manifest: InteriorsManifest, pack: InteriorPackId): RoomInteriorController[] {
  return Object.entries(manifest.rooms).map(([key, room]) => new RoomInteriorController(key, room, INTERIOR_PACKS[pack].base))
}
