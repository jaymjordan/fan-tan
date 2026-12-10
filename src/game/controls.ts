export type ControlFeel = "gentle" | "standard" | "fast"

const KEY = "lantern-days-control-feel"

export const CONTROL_FEELS: Record<ControlFeel, {
  label: string
  speed: number
  look: number
  follow: number
  recenter: number
  acceleration: number
  braking: number
}> = {
  gentle: { label: "Gentle", speed: 1.4, look: 0.0014, follow: 1.7, recenter: 0.9, acceleration: 6, braking: 10 },
  standard: { label: "Standard", speed: 2.0, look: 0.0025, follow: 2.2, recenter: 1.4, acceleration: 9, braking: 12 },
  fast: { label: "Fast", speed: 2.8, look: 0.0035, follow: 2.8, recenter: 1.8, acceleration: 12, braking: 15 },
}

export function loadControlFeel(): ControlFeel {
  try {
    const value = localStorage.getItem(KEY)
    if (value === "gentle" || value === "standard" || value === "fast") return value
  } catch { /* private browsing */ }
  return "gentle"
}

export function storeControlFeel(value: ControlFeel): void {
  try { localStorage.setItem(KEY, value) } catch { /* private browsing */ }
}

export function nextControlFeel(value: ControlFeel): ControlFeel {
  return value === "gentle" ? "standard" : value === "standard" ? "fast" : "gentle"
}

/** Exponential approach gives a similar feel at 30, 60, or 120 frames per second. */
export function easeVelocity(current: number, target: number, dt: number, rate: number): number {
  return current + (target - current) * (1 - Math.exp(-Math.max(0, dt) * rate))
}

/** A closer starting view keeps the player and street legible on a narrow screen. */
export function initialCameraDistance(playWidth: number): number {
  return playWidth < 700 ? 7.5 : 9.5
}

/** Keep camera-relative sideways and backward input on a straight course. */
export function shouldFollowCamera(forward: number, strafe: number, moving: boolean, looking: boolean, lookOffset: number): boolean {
  if (looking || Math.abs(lookOffset) > 0.02) return false
  return !moving || (forward > 0.95 && Math.abs(strafe) < 0.1)
}

/** Camera-relative ground axes in right-handed Three.js coordinates (screen right = forward x up). */
export function cameraAxes(camA: number): { lookX: number; lookZ: number; rightX: number; rightZ: number } {
  const lookX = -Math.sin(camA)
  const lookZ = -Math.cos(camA)
  return { lookX, lookZ, rightX: -lookZ, rightZ: lookX }
}
