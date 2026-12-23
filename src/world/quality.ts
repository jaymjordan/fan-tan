import { isPhoneDevice } from "./memory"

export type Quality = "low" | "medium" | "high"

const KEY = "lantern-days-quality"

export function pickQuality(input: {
  coarse: boolean
  cores: number
  memory: number
  phone?: boolean
}): Quality {
  if (input.phone) return "low"
  if (input.coarse && (input.memory <= 3 || input.cores <= 4)) return "low"
  return "medium"
}

export function autoQuality(): Quality {
  const coarse = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches
  const cores = typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 4 : 4
  const memory = typeof navigator !== "undefined" ? ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4) : 8
  return pickQuality({ coarse, cores, memory, phone: isPhoneDevice() })
}

export function loadQuality(): Quality {
  // Phones always start on Low. iPhone Safari hides deviceMemory, and a saved Medium
  // setting would bring back the shadow maps, bloom targets, and crash.
  if (isPhoneDevice()) return "low"
  try {
    const saved = localStorage.getItem(KEY)
    if (saved === "low" || saved === "medium" || saved === "high") return saved
  } catch {
    /* private mode */
  }
  return autoQuality()
}

export function storeQuality(quality: Quality): void {
  try {
    localStorage.setItem(KEY, quality)
  } catch {
    /* ignore */
  }
}

export function nextQuality(quality: Quality): Quality {
  if (quality === "high") return "medium"
  if (quality === "medium") return "low"
  return "high"
}

export function pixelCap(quality: Quality): number {
  return quality === "low" ? 1.25 : quality === "medium" ? 2 : 3
}

/** Lower render resolution once when sustained frame pacing is poor. */
export class AdaptivePixelRatio {
  private warmup = 3
  private seconds = 0
  private frames = 0
  private reduced = false

  cap(quality: Quality): number {
    return pixelCap(quality) * (this.reduced && quality !== "low" ? 0.8 : 1)
  }

  reset(): void {
    this.warmup = 3
    this.seconds = 0
    this.frames = 0
    this.reduced = false
  }

  observe(frameSeconds: number, active: boolean, quality: Quality): boolean {
    if (!active || quality === "low" || !Number.isFinite(frameSeconds) || frameSeconds <= 0 || frameSeconds > 0.1) {
      this.seconds = 0
      this.frames = 0
      return false
    }
    if (this.reduced) return false
    if (this.warmup > 0) {
      this.warmup -= frameSeconds
      return false
    }
    this.seconds += frameSeconds
    this.frames++
    if (this.seconds < 4) return false
    const slow = this.frames >= 60 && this.frames / this.seconds < 47
    this.seconds = 0
    this.frames = 0
    this.reduced = slow
    return slow
  }
}
