function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function smoothstep(x: number, lo: number, hi: number): number {
  if (hi <= lo) return x >= hi ? 1 : 0
  const t = clamp01((x - lo) / (hi - lo))
  return t * t * (3 - 2 * t)
}

export type BlockedProbe = (x: number, z: number, radius: number, y: number) => boolean

/**
 * Shortest signed angular difference in [-PI, PI] from `from` to `to`.
 */
export function shortestAngleDelta(from: number, to: number): number {
  let d = (to - from + Math.PI) % (Math.PI * 2)
  if (d < 0) d += Math.PI * 2
  return d - Math.PI
}

/**
 * Marches from 0.45 m to `maxDist` in 0.15 m steps to find the closest
 * unobstructed camera distance, refining hits with binary search and a
 * 0.18 m wall standoff margin (clamped to at least 0.55 m).
 */
export function probeCameraDistance(
  px: number,
  py: number,
  pz: number,
  camAngle: number,
  maxDist: number,
  isBlocked: BlockedProbe,
): number {
  const minDist = 0.55
  const start = 0.45
  const step = 0.15
  const margin = 0.18
  const probeRadius = 0.28
  const sinA = Math.sin(camAngle)
  const cosA = Math.cos(camAngle)
  const limit = Math.max(start, maxDist)

  let prevClear = start
  for (let d = start; d <= limit + 1e-6; d += step) {
    const sampleD = Math.min(d, limit)
    const tx = px + sinA * sampleD
    const tz = pz + cosA * sampleD
    if (isBlocked(tx, tz, probeRadius, py)) {
      let lo = prevClear
      let hi = sampleD
      for (let n = 0; n < 5; n++) {
        const mid = (lo + hi) * 0.5
        if (isBlocked(px + sinA * mid, pz + cosA * mid, probeRadius, py)) {
          hi = mid
        } else {
          lo = mid
        }
      }
      return Math.max(minDist, lo - margin)
    }
    prevClear = sampleD
    if (sampleD >= limit) break
  }

  return Math.max(minDist, limit)
}

/**
 * Computes a [0, 1] tightness factor from cramped rear distance and
 * lateral wall clearance (~1.35 m left/right perpendicular to `yaw`).
 */
export function computeCameraTightness(
  px: number,
  py: number,
  pz: number,
  yaw: number,
  safeDist: number,
  isBlocked: BlockedProbe,
): number {
  const distTight = 1 - smoothstep(safeDist, 1.2, 3.2)
  const sideDist = 1.35
  const probeRadius = 0.28
  const sideX = Math.cos(yaw)
  const sideZ = -Math.sin(yaw)
  const leftBlocked = isBlocked(px - sideX * sideDist, pz - sideZ * sideDist, probeRadius, py)
  const rightBlocked = isBlocked(px + sideX * sideDist, pz + sideZ * sideDist, probeRadius, py)
  const sideTight = (leftBlocked ? 0.5 : 0) + (rightBlocked ? 0.5 : 0)
  return clamp01(Math.max(distTight, sideTight))
}

export interface FollowCameraPose {
  cameraHeight: number
  lookDistance: number
  lookHeight: number
}

/**
 * Computes camera height, forward look distance, and look height,
 * blending from an open-street angle to a low behind-the-back angle in tight spaces.
 */
export function computeFollowCameraPose(
  py: number,
  camDist: number,
  tightness: number,
  isHarbourShot: boolean,
): FollowCameraPose {
  const openT = smoothstep(camDist, 3.0, 7.2)
  const openCameraHeight = py + lerp(1.98, 3.1, openT)
  const tightCameraHeight = py + 1.42
  const cameraHeight = lerp(openCameraHeight, tightCameraHeight, tightness)

  const openLookDist = lerp(0.9, 3.8, openT)
  const lookDistance = lerp(openLookDist, 3.2, tightness)

  const openLookHeight = py + lerp(1.28, 1.65, openT)
  const tightLookHeight = py + 1.48
  const lookHeight = isHarbourShot ? py + 2.05 : lerp(openLookHeight, tightLookHeight, tightness)

  return { cameraHeight, lookDistance, lookHeight }
}
