import type * as THREE from "three"
import type { Save } from "../content/types"
import type { WorldAssetHandle } from "../world/assets"

export type InteractTarget = {
  id: string
  label: string
  x: number
  z: number
  maxDist?: number
  /** Lower number wins ties at similar distance; default 0. */
  priority?: number
  onInteract: () => void
  onHoldInteract?: () => void
}

export type CameraOverride = (dt: number, camera: THREE.PerspectiveCamera, cameraLook: THREE.Vector3) => void

export type AmbienceState = {
  rainStrength: number
  indoors: boolean
  ridingBus: boolean
  watchingRain: boolean
}

export type GamePluginContext = {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  root: HTMLElement
  worldAssets: WorldAssetHandle
  getSave(): Save | null
  getHeroPose(): { x: number; y: number; z: number; yaw: number }
  setHeroPose(x: number, y: number, z: number, yaw: number): void
  setDogPose(x: number, y: number, z: number, yaw: number): void
  setHeroLocked(locked: boolean): void
  setHeroSeated(seated: boolean): void
  setCameraOverride(fn: CameraOverride | null): void
  setHudHidden(hidden: boolean): void
  setRainBoost(boost: boolean): void
  registerInteractable(provider: () => InteractTarget | null): void
  registerFrameHook(fn: (dt: number, now: number) => void): void
  registerKeyHook(fn: (event: KeyboardEvent) => boolean): void
  say(speaker: string | undefined, text: string): void
  choose(speaker: string | undefined, text: string, options: { label: string; onPick: () => void }[]): void
  toast(text: string): void
  persist(): void
  sync(): void
}

export function selectNearestInteractable(
  providers: (() => InteractTarget | null)[],
  px: number,
  pz: number,
): { target: InteractTarget; dist: number } | null {
  let best: { target: InteractTarget; dist: number } | null = null
  for (const provider of providers) {
    const item = provider()
    if (!item) continue
    const dist = Math.hypot(item.x - px, item.z - pz)
    const maxDist = item.maxDist ?? 2.8
    if (dist > maxDist) continue
    const score = dist + (item.priority ?? 0) * 0.25
    const bestScore = best ? best.dist + (best.target.priority ?? 0) * 0.25 : Number.POSITIVE_INFINITY
    if (score < bestScore) {
      best = { target: item, dist }
    }
  }
  return best
}
