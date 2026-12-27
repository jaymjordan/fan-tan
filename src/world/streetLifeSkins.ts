import * as THREE from "three"
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js"
import { buildProceduralHeroClips } from "./heroAnims"
import { disposeObject3D, isPhoneDevice, loadGameGltf } from "./memory"
import type { Quality } from "./quality"

export type CrowdSkinKind = "bike" | "skater" | "scooter" | "pedestrian" | "jogger"

/**
 * Smallest indoor-only Mixamo GLBs (no aprons, zero overlap with outdoor named NPCs).
 * Phones stay capped to 4 unique base models, sharing geometry and 1024 px textures across clones.
 */
export const PHONE_CROWD_MODELS = [
  "/npcs/ren.glb",
  "/npcs/alvarez.glb",
  "/npcs/pell.glb",
  "/npcs/sam.glb",
] as const

export const DESKTOP_CROWD_MODELS = [
  "/npcs/ren.glb",
  "/npcs/alvarez.glb",
  "/npcs/pell.glb",
  "/npcs/sam.glb",
  "/npcs/jules.glb",
  "/npcs/clerk.glb",
] as const

export function crowdModelPool(quality: Quality, phone = isPhoneDevice()): readonly string[] {
  return phone || quality === "low" ? PHONE_CROWD_MODELS : DESKTOP_CROWD_MODELS
}

export function maxSkinnedCrowdCount(quality: Quality, phone = isPhoneDevice()): number {
  // Keep phones on lightweight procedural street-life figures so no extra Mixamo GLBs stack
  // on top of the hero, dog, and nearby story NPCs on iPhone Safari.
  if (phone) return 0
  if (quality === "low") return 8
  if (quality === "medium") return 16
  return 28
}

export function pickCrowdModelUrl(index: number, quality: Quality, phone = isPhoneDevice()): string {
  const pool = crowdModelPool(quality, phone)
  const safe = ((index % pool.length) + pool.length) % pool.length
  return pool[safe]
}

export type SkinnedCrowdHandle = {
  model: THREE.Group
  url: string
  update(dt: number, movingSpeed: number, withinMixerDist: boolean): void
  release(): void
}

type CachedGltf = {
  scene: THREE.Group
  animations: THREE.AnimationClip[]
}

/**
 * Shared loader and reference-counted cache for skinned ambient street-life Mixamo GLBs.
 * Base GLBs are disposed automatically once zero nearby street-life clones reference them.
 */
export class CrowdSkinPool {
  private readonly cache = new Map<string, Promise<CachedGltf>>()
  private readonly refCount = new Map<string, number>()
  private totalActive = 0

  activeCount(): number {
    return this.totalActive
  }

  cachedModelCount(): number {
    return this.cache.size
  }

  async acquire(
    url: string,
    kind: CrowdSkinKind,
    phaseOffset: number,
  ): Promise<SkinnedCrowdHandle | null> {
    if (typeof window === "undefined") return null
    let pending = this.cache.get(url)
    if (!pending) {
      pending = loadGameGltf(url)
      this.cache.set(url, pending)
    }

    let gltf: CachedGltf
    try {
      gltf = await pending
    } catch {
      this.cache.delete(url)
      return null
    }

    const model = SkeletonUtils.clone(gltf.scene)
    model.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true
        obj.receiveShadow = true
        obj.frustumCulled = false
      }
    })

    const mixer = new THREE.AnimationMixer(model)
    const clipMap = new Map<string, THREE.AnimationClip>()
    for (const clip of gltf.animations) {
      clipMap.set(clip.name, clip)
    }
    const procedural = buildProceduralHeroClips(model)
    const idleClip = clipMap.get("idle") ?? (procedural.idle.tracks.length ? procedural.idle : null)
    const walkClip = clipMap.get("walk") ?? null
    const sitClip = clipMap.get("sit") ?? (procedural.sit.tracks.length ? procedural.sit : null)

    const idleAction = idleClip ? mixer.clipAction(idleClip) : null
    const walkAction = walkClip ? mixer.clipAction(walkClip) : null
    const sitAction = sitClip ? mixer.clipAction(sitClip) : null

    idleAction?.setLoop(THREE.LoopRepeat, Infinity)
    walkAction?.setLoop(THREE.LoopRepeat, Infinity)
    sitAction?.setLoop(THREE.LoopRepeat, Infinity)

    let activeAction: THREE.AnimationAction | null = null
    let state: "idle" | "walk" | "sit" = "idle"

    const crossfadeTo = (next: THREE.AnimationAction | null, nextState: "idle" | "walk" | "sit", timeScale = 1) => {
      if (!next) return
      if (activeAction === next && state === nextState) {
        next.setEffectiveTimeScale(timeScale)
        return
      }
      next.enabled = true
      next.paused = false
      next.reset().setEffectiveTimeScale(timeScale).setEffectiveWeight(1).play()
      if (activeAction && activeAction !== next) {
        activeAction.crossFadeTo(next, 0.22, false)
      }
      activeAction = next
      state = nextState
    }

    if (kind === "bike") {
      model.position.set(0, 0.24, -0.14)
      if (sitAction) {
        sitAction.play()
        activeAction = sitAction
        state = "sit"
      } else if (idleAction) {
        idleAction.play()
        activeAction = idleAction
        state = "idle"
      }
    } else if (kind === "skater") {
      model.position.set(0, 0.1, 0)
      model.rotation.y = 0.55
      if (idleAction) {
        idleAction.play()
        activeAction = idleAction
        state = "idle"
      }
    } else if (kind === "scooter") {
      model.position.set(0, 0.11, -0.04)
      if (idleAction) {
        idleAction.play()
        activeAction = idleAction
        state = "idle"
      }
    } else {
      const startScale = kind === "jogger" ? 1.65 : 0.95
      const starter = walkAction ?? idleAction
      if (starter) {
        starter.setEffectiveTimeScale(startScale)
        starter.play()
        const dur = starter.getClip().duration || 1
        starter.time = ((phaseOffset % dur) + dur) % dur
        activeAction = starter
        state = starter === walkAction ? "walk" : "idle"
      }
    }

    // Evaluate frame 0 immediately so the clone never flashes in its rest A-pose
    mixer.update(0)

    this.refCount.set(url, (this.refCount.get(url) ?? 0) + 1)
    this.totalActive += 1
    let released = false

    return {
      model,
      url,
      update(dt: number, movingSpeed: number, withinMixerDist: boolean) {
        if (released || !withinMixerDist) return
        if (kind === "pedestrian" || kind === "jogger") {
          if (movingSpeed < 0.25) {
            crossfadeTo(idleAction, "idle", 1)
          } else {
            const scale = kind === "jogger" ? 1.65 : Math.max(0.75, Math.min(1.25, movingSpeed / 1.25))
            crossfadeTo(walkAction ?? idleAction, walkAction ? "walk" : "idle", scale)
          }
        }
        mixer.update(dt)
      },
      release: () => {
        if (released) return
        released = true
        model.parent?.remove(model)
        this.totalActive = Math.max(0, this.totalActive - 1)
        const nextCount = Math.max(0, (this.refCount.get(url) ?? 1) - 1)
        if (nextCount === 0) {
          this.refCount.delete(url)
          const cached = this.cache.get(url)
          this.cache.delete(url)
          if (cached) {
            void cached
              .then((loaded) => disposeObject3D(loaded.scene))
              .catch(() => {
                /* load already failed */
              })
          }
        } else {
          this.refCount.set(url, nextCount)
        }
      },
    }
  }
}
