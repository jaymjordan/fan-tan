import * as THREE from "three"
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js"

/** Phone character maps stay at 1024 so a 2048 source drops to about a quarter of the GPU memory. */
export const PHONE_CHARACTER_TEXTURE_MAX = 1024
/** City, landmark, bus, and interior maps are already 1024 or smaller. 512 keeps the downtown set playable on a phone. */
export const PHONE_WORLD_TEXTURE_MAX = 512
export const NPC_LOAD_DISTANCE = 65
export const NPC_UNLOAD_DISTANCE = 90
/** Tighter phone NPC streaming bounds and resident cap to prevent iPhone Safari Jetsam reloads. */
export const PHONE_NPC_LOAD_DISTANCE = 38
export const PHONE_NPC_UNLOAD_DISTANCE = 55
export const PHONE_MAX_RESIDENT_NPCS = 2

/** Auxiliary PBR maps (normal/roughness/metalness/AO/etc.) cap at half the albedo cap (min 256). */
export function auxTextureCap(maxSize: number): number {
  return Math.min(maxSize, Math.max(256, maxSize >> 1))
}

export type DeviceHints = {
  userAgent: string
  coarsePointer: boolean
  maxTouchPoints: number
  screenWidth: number
  screenHeight: number
  mobileHint?: boolean
}

const TEXTURE_KEYS = [
  "map",
  "normalMap",
  "roughnessMap",
  "metalnessMap",
  "aoMap",
  "emissiveMap",
  "bumpMap",
  "alphaMap",
  "lightMap",
  "displacementMap",
] as const

type GameTexture = THREE.CanvasTexture & {
  image?: { width?: number; height?: number; close?: () => void } | null
  flipY?: boolean
  magFilter?: number
  minFilter?: number
  offset?: { copy(value: unknown): void }
  repeat?: { copy(value: unknown): void }
  dispose?: () => void
}

const loader = new GLTFLoader()
const downscaled = new WeakMap<THREE.CanvasTexture, THREE.CanvasTexture>()

/** True for iPhone, iPod, Android phones, and other short-side touch screens at most 500 CSS pixels. */
export function isPhoneDevice(hints: DeviceHints = readDeviceHints()): boolean {
  const ua = hints.userAgent
  if (/iPhone|iPod/i.test(ua)) return true
  if (/Android/i.test(ua) && /Mobile/i.test(ua)) return true
  if (hints.mobileHint) return true
  const shortSide = Math.min(hints.screenWidth, hints.screenHeight)
  return hints.coarsePointer && hints.maxTouchPoints > 0 && shortSide > 0 && shortSide <= 500
}

export function readDeviceHints(): DeviceHints {
  const nav = typeof navigator !== "undefined" ? navigator : null
  const uaData = nav as (Navigator & { userAgentData?: { mobile?: boolean } }) | null
  const coarse =
    typeof matchMedia !== "undefined" ? matchMedia("(pointer: coarse)").matches : false
  const width =
    typeof screen !== "undefined"
      ? screen.width
      : typeof window !== "undefined"
        ? window.innerWidth
        : 0
  const height =
    typeof screen !== "undefined"
      ? screen.height
      : typeof window !== "undefined"
        ? window.innerHeight
        : 0
  return {
    userAgent: nav?.userAgent ?? "",
    coarsePointer: coarse,
    maxTouchPoints: nav?.maxTouchPoints ?? 0,
    screenWidth: width,
    screenHeight: height,
    mobileHint: uaData?.userAgentData?.mobile === true,
  }
}

export function isCharacterAssetUrl(url: string): boolean {
  return (
    url.includes("/npcs/") ||
    url.includes("/characters/") ||
    url.includes("hero_animated") ||
    url.includes("dog_animated") ||
    url.includes("/models/hero.glb")
  )
}

/** Desktop keeps source maps. Phones cap characters at 1024 and world maps at 512. */
export function textureCapForUrl(url: string, phone = isPhoneDevice()): number | null {
  if (!phone) return null
  return isCharacterAssetUrl(url) ? PHONE_CHARACTER_TEXTURE_MAX : PHONE_WORLD_TEXTURE_MAX
}

export function worldTextureCap(phone = isPhoneDevice()): number | null {
  return phone ? PHONE_WORLD_TEXTURE_MAX : null
}

export function fittedTextureSize(
  width: number,
  height: number,
  maxSize: number,
): { width: number; height: number } {
  const longest = Math.max(width, height)
  if (longest <= maxSize) return { width, height }
  const scale = maxSize / longest
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

/** GPU bytes for an RGBA map, including a full mip chain. */
export function gpuTextureBytes(width: number, height: number, mipmaps = true): number {
  const base = width * height * 4
  return mipmaps ? Math.round(base * (4 / 3)) : base
}

export function shouldLoadNpc(distanceM: number): boolean {
  return distanceM <= NPC_LOAD_DISTANCE
}

export function shouldUnloadNpc(distanceM: number): boolean {
  return distanceM > NPC_UNLOAD_DISTANCE
}

function textureSize(tex: GameTexture): { width: number; height: number } | null {
  const image = tex.image
  if (!image?.width || !image.height) return null
  return { width: image.width, height: image.height }
}

function releaseTextureImage(tex: GameTexture): void {
  const image = tex.image
  if (image && typeof image.close === "function") image.close()
  tex.image = null
}

export function downscaleTexture(tex: THREE.CanvasTexture, maxSize: number): THREE.CanvasTexture {
  const cached = downscaled.get(tex)
  if (cached) return cached
  const source = tex as GameTexture
  const size = textureSize(source)
  if (!size || Math.max(size.width, size.height) <= maxSize) return tex
  if (typeof document === "undefined") return tex
  const nextSize = fittedTextureSize(size.width, size.height, maxSize)
  const canvas = document.createElement("canvas")
  canvas.width = nextSize.width
  canvas.height = nextSize.height
  const ctx = canvas.getContext("2d")
  if (!ctx) return tex
  ctx.drawImage(source.image as CanvasImageSource, 0, 0, nextSize.width, nextSize.height)
  const next = new THREE.CanvasTexture(canvas) as GameTexture
  next.colorSpace = source.colorSpace
  next.flipY = source.flipY
  next.wrapS = source.wrapS
  next.wrapT = source.wrapT
  if (typeof source.magFilter === "number") next.magFilter = source.magFilter
  if (typeof source.minFilter === "number") next.minFilter = source.minFilter
  next.anisotropy = source.anisotropy
  if (source.offset && next.offset) next.offset.copy(source.offset)
  if (source.repeat && next.repeat) next.repeat.copy(source.repeat)
  next.needsUpdate = true
  downscaled.set(tex, next)
  return next
}

export function releaseTexture(tex: THREE.CanvasTexture): void {
  const source = tex as GameTexture
  releaseTextureImage(source)
  source.dispose?.()
}

export function prepareModelTextures(root: THREE.Object3D, maxSize: number | null): void {
  if (!maxSize) return
  const auxCap = auxTextureCap(maxSize)
  const originals = new Set<THREE.CanvasTexture>()
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (!mesh.material) return
    const raw = mesh.material as THREE.Material | THREE.Material[]
    const mats = Array.isArray(raw) ? raw : [raw]
    for (const mat of mats) {
      if (!mat) continue
      const slots = mat as unknown as Record<string, THREE.CanvasTexture | null>
      for (const key of TEXTURE_KEYS) {
        const tex = slots[key]
        if (!tex) continue
        const cap = key === "map" || key === "emissiveMap" ? maxSize : auxCap
        const next = downscaleTexture(tex, cap)
        if (next !== tex) originals.add(tex)
        slots[key] = next
      }
      mat.needsUpdate = true
    }
  })
  for (const tex of originals) releaseTexture(tex)
}

let phoneLoadChain: Promise<unknown> = Promise.resolve()

export async function loadGameGltf(
  url: string,
): Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }> {
  if (!isPhoneDevice()) {
    const gltf = await loader.loadAsync(url)
    prepareModelTextures(gltf.scene, textureCapForUrl(url, false))
    return gltf
  }
  // Serialize GLB decodes on phones so full-size embedded ImageBitmaps are downscaled
  // and closed one asset at a time instead of spiking Jetsam memory simultaneously.
  const run = async () => {
    const gltf = await loader.loadAsync(url)
    prepareModelTextures(gltf.scene, textureCapForUrl(url, true))
    await new Promise((resolve) => setTimeout(resolve, 0))
    return gltf
  }
  const job = phoneLoadChain.then(run, run)
  phoneLoadChain = job.then(
    () => undefined,
    () => undefined,
  )
  return job
}

export function disposeObject3D(root: THREE.Object3D): void {
  const seenTex = new Set<THREE.CanvasTexture>()
  const seenMat = new Set<THREE.Material>()
  const seenGeo = new Set<THREE.BufferGeometry>()
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (mesh.geometry && !seenGeo.has(mesh.geometry)) {
      seenGeo.add(mesh.geometry)
      mesh.geometry.dispose?.()
    }
    if (!mesh.material) return
    const raw = mesh.material as THREE.Material | THREE.Material[]
    const mats = Array.isArray(raw) ? raw : [raw]
    for (const mat of mats) {
      if (!mat || seenMat.has(mat)) continue
      seenMat.add(mat)
      const slots = mat as unknown as Record<string, GameTexture | null>
      for (const key of TEXTURE_KEYS) {
        const tex = slots[key]
        if (!tex || seenTex.has(tex)) continue
        seenTex.add(tex)
        releaseTextureImage(tex)
        tex.dispose?.()
      }
      mat.dispose?.()
    }
  })
}
