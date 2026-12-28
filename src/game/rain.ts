/**
 * Victoria December rain scheduling.
 * Rainy story days stay wet. Other days and Public Victoria get occasional showers.
 * `?rain=1` forces rain on. `?rain=0` keeps it off.
 */

export const RAINY_STORY_DAYS = [7, 9, 14] as const

export type RainForce = "on" | "off" | null

export type RainScheduleInput = {
  force: RainForce
  storyDay: number | null
  elapsedSec: number
  watchingRain?: boolean
  pluginBoost?: boolean
  debugOverride?: boolean | null
}

export type ShowerCycle = {
  drySec: number
  fadeInSec: number
  wetSec: number
  fadeOutSec: number
}

/** Gentle December cycle: a dry stretch, then a short shower that fades in and out. */
export const DEFAULT_SHOWER_CYCLE: ShowerCycle = {
  drySec: 72,
  fadeInSec: 8,
  wetSec: 26,
  fadeOutSec: 10,
}

export function rainForceFromSearch(search: string): RainForce {
  const raw = search.startsWith("?") ? search.slice(1) : search
  const value = new URLSearchParams(raw).get("rain")
  if (value === "1") return "on"
  if (value === "0") return "off"
  return null
}

export function isRainyStoryDay(day: number | null | undefined): boolean {
  return day === 7 || day === 9 || day === 14
}

export function showerCycleLength(cycle: ShowerCycle = DEFAULT_SHOWER_CYCLE): number {
  return cycle.drySec + cycle.fadeInSec + cycle.wetSec + cycle.fadeOutSec
}

/** Occasional shower strength in 0..1, fading in and out across a repeating cycle. */
export function occasionalShowerStrength(
  elapsedSec: number,
  cycle: ShowerCycle = DEFAULT_SHOWER_CYCLE,
): number {
  const length = showerCycleLength(cycle)
  if (length <= 0) return 0
  const t = ((elapsedSec % length) + length) % length
  if (t < cycle.drySec) return 0
  const fadeInEnd = cycle.drySec + cycle.fadeInSec
  if (t < fadeInEnd) {
    if (cycle.fadeInSec <= 0) return 1
    return (t - cycle.drySec) / cycle.fadeInSec
  }
  const wetEnd = fadeInEnd + cycle.wetSec
  if (t < wetEnd) return 1
  if (cycle.fadeOutSec <= 0) return 0
  return Math.max(0, 1 - (t - wetEnd) / cycle.fadeOutSec)
}

/**
 * Target rain strength for the current frame.
 * URL force wins, then rain-watch / plugin boost, then debug toggle, then story day, then showers.
 */
export function rainTargetStrength(input: RainScheduleInput): number {
  if (input.watchingRain || input.pluginBoost) return 1
  if (input.force === "off") return 0
  if (input.force === "on") return 1
  if (input.debugOverride === true) return 1
  if (input.debugOverride === false) return 0
  if (isRainyStoryDay(input.storyDay)) return 1
  return occasionalShowerStrength(input.elapsedSec)
}

export function rainIsActive(strength: number, threshold = 0.08): boolean {
  return strength > threshold
}
