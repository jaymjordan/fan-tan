export type ControlFeel = "gentle" | "standard" | "fast"

const KEY = "lantern-days-control-feel-v2"

export const WALK_SPEED = 2.6
export const JOG_SPEED = 4.2
export const RUN_SPEED = 6.5
export const HERO_CLIP_NATURAL_SPEED = 1.5

export const CONTROL_FEELS: Record<ControlFeel, {
  label: string
  speed: number
  look: number
  follow: number
  recenter: number
  acceleration: number
  braking: number
}> = {
  gentle: { label: "Walk", speed: WALK_SPEED, look: 0.0016, follow: 2.0, recenter: 1.0, acceleration: 8, braking: 12 },
  standard: { label: "Jog", speed: JOG_SPEED, look: 0.0025, follow: 2.4, recenter: 1.4, acceleration: 11, braking: 14 },
  fast: { label: "Fast", speed: 5.2, look: 0.0035, follow: 2.8, recenter: 1.8, acceleration: 14, braking: 16 },
}

export function loadControlFeel(): ControlFeel {
  try {
    const value = localStorage.getItem(KEY)
    if (value === "gentle" || value === "standard" || value === "fast") return value
  } catch { /* private browsing */ }
  return "standard"
}

export function storeControlFeel(value: ControlFeel): void {
  try { localStorage.setItem(KEY, value) } catch { /* private browsing */ }
}

export function nextControlFeel(value: ControlFeel): ControlFeel {
  return value === "gentle" ? "standard" : value === "standard" ? "fast" : "gentle"
}

/** Matches hero animation timeScale to ground speed: timeScale = speed / clipNaturalSpeed. */
export function heroTimeScaleForSpeed(speedMps: number, clipNaturalSpeed = HERO_CLIP_NATURAL_SPEED): number {
  if (speedMps < 0.08) return 1
  return Math.max(0.6, Math.min(2.6, speedMps / Math.max(0.1, clipNaturalSpeed)))
}

export type DogGaitPick = {
  clip: "idle" | "walk" | "trot" | "run"
  timeScale: number
}

/**
 * Selects Biscuit's gait clip and playback timeScale from his ground speed (m/s).
 * If only a walk clip exists, scales it and clamps timeScale to 0.6..2.2.
 */
export function dogGaitForSpeed(speedMps: number, hasTrot: boolean, hasRun: boolean): DogGaitPick {
  if (speedMps < 0.15) return { clip: "idle", timeScale: 1 }
  if (hasRun && speedMps >= 4.0) {
    return { clip: "run", timeScale: Math.max(0.7, Math.min(1.8, speedMps / 4.8)) }
  }
  if (hasTrot && speedMps >= 1.8) {
    return { clip: "trot", timeScale: Math.max(0.7, Math.min(1.8, speedMps / 2.9)) }
  }
  return { clip: "walk", timeScale: Math.max(0.6, Math.min(2.2, speedMps / 1.45)) }
}

/**
 * Computes Biscuit's heel target on the hero's right side:
 * hero + right * 0.65 m - forward * 0.15 m.
 * Falls back behind her if the right-side heel spot is blocked.
 */
export function computeHeelTarget(
  heroX: number,
  heroZ: number,
  heroYaw: number,
  isBlocked: (x: number, z: number, radius: number) => boolean,
): { x: number; z: number; yaw: number; mode: "heel" | "behind" } {
  const fwdX = Math.sin(heroYaw)
  const fwdZ = Math.cos(heroYaw)
  // Forward (+Z at yaw=0) x Up (+Y) = Right (-X at yaw=0)
  const rightX = -fwdZ
  const rightZ = fwdX

  const heelX = heroX + rightX * 0.65 - fwdX * 0.15
  const heelZ = heroZ + rightZ * 0.65 - fwdZ * 0.15
  if (!isBlocked(heelX, heelZ, 0.24)) {
    return { x: heelX, z: heelZ, yaw: heroYaw, mode: "heel" }
  }

  const behindX = heroX - fwdX * 0.85
  const behindZ = heroZ - fwdZ * 0.85
  if (!isBlocked(behindX, behindZ, 0.24)) {
    return { x: behindX, z: behindZ, yaw: heroYaw, mode: "behind" }
  }

  return { x: heroX, z: heroZ, yaw: heroYaw, mode: "behind" }
}

/** Critically-damped 2D spring step (smooth catch-up without overshoot or jitter). */
export function stepSpring2D(
  x: number,
  z: number,
  vx: number,
  vz: number,
  tx: number,
  tz: number,
  omega: number,
  dt: number,
): { x: number; z: number; vx: number; vz: number } {
  if (dt <= 0) return { x, z, vx, vz }
  const exp = Math.exp(-omega * dt)
  const dx = x - tx
  const dz = z - tz
  const tempX = (vx + omega * dx) * dt
  const tempZ = (vz + omega * dz) * dt
  return {
    x: tx + (dx + tempX) * exp,
    z: tz + (dz + tempZ) * exp,
    vx: (vx - omega * tempX) * exp,
    vz: (vz - omega * tempZ) * exp,
  }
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

/**
 * Calms lateral strafe sensitivity and gently steadies walk pace inside narrow
 * alleys so small adjustments do not ping-pong between brick walls.
 */
export function scaleCorridorInput(
  fwd: number,
  strafe: number,
  tightness: number,
  sprinting: boolean,
): { fwd: number; strafe: number; speedScale: number } {
  const t = Math.max(0, Math.min(1, tightness))
  const strafeScale = 1 - 0.48 * t
  const speedScale = sprinting ? 1 : 1 - 0.15 * t
  return { fwd, strafe: strafe * strafeScale, speedScale }
}
