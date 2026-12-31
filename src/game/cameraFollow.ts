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

/**
 * Pulls the maximum camera distance in toward 3.2 m inside narrow corridors
 * so looking straight down an alley feels intimate instead of tunnel-zoomed.
 */
export function computeCorridorCamLimit(baseCamDist: number, tightness: number): number {
  return lerp(baseCamDist, Math.min(baseCamDist, 3.2), clamp01(tightness))
}

/**
 * Probes candidate headings around `refYaw` to locate the most open corridor
 * axis (combined forward + rear clearance). Returns null in dead-end alcoves
 * so tight corners do not force the camera to spin.
 */
export function findCorridorHeading(
  px: number,
  py: number,
  pz: number,
  refYaw: number,
  isBlocked: BlockedProbe,
): { yaw: number; clearance: number } | null {
  const offsets = [0, 0.18, -0.18, 0.36, -0.36, 0.58, -0.58, 0.85, -0.85, 1.12, -1.12]
  let bestYaw = refYaw
  let bestClearance = -Infinity
  let bestScore = -Infinity

  for (const offset of offsets) {
    const candidate = refYaw + offset
    const fwdClear = probeCameraDistance(px, py, pz, candidate, 4.2, isBlocked)
    const rearClear = probeCameraDistance(px, py, pz, candidate + Math.PI, 4.2, isBlocked)
    const clearance = fwdClear + rearClear
    const score = clearance - Math.abs(offset) * 0.45
    if (score > bestScore) {
      bestScore = score
      bestClearance = clearance
      bestYaw = candidate
    }
  }

  if (bestClearance < 4.0) return null
  return { yaw: bestYaw, clearance: bestClearance }
}

export interface TightCameraShoulderOffset {
  offsetX: number
  offsetZ: number
  extraHeight: number
}

/**
 * Applies a subtle over-the-shoulder lateral offset and lift when the camera
 * is pulled closer than 1.85 m in a tight space, keeping tall characters clear.
 */
export function computeTightCameraShoulderOffset(
  px: number,
  py: number,
  pz: number,
  camA: number,
  camDist: number,
  tightness: number,
  isBlocked: BlockedProbe,
): TightCameraShoulderOffset {
  if (camDist >= 1.85 || tightness <= 0.25) {
    return { offsetX: 0, offsetZ: 0, extraHeight: 0 }
  }
  const closeT = (1 - smoothstep(camDist, 0.75, 1.85)) * clamp01(tightness)
  const shift = 0.30 * closeT
  const camX = px + Math.sin(camA) * camDist
  const camZ = pz + Math.cos(camA) * camDist
  const rightX = Math.cos(camA)
  const rightZ = -Math.sin(camA)
  const probeRadius = 0.22

  let offsetX = 0
  let offsetZ = 0
  if (!isBlocked(camX + rightX * shift, camZ + rightZ * shift, probeRadius, py)) {
    offsetX = rightX * shift
    offsetZ = rightZ * shift
  } else if (!isBlocked(camX - rightX * shift, camZ - rightZ * shift, probeRadius, py)) {
    offsetX = -rightX * shift
    offsetZ = -rightZ * shift
  }

  return { offsetX, offsetZ, extraHeight: 0.24 * closeT }
}
