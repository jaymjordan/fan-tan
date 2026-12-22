import type { Quality } from "./quality"

export type PathPoint = readonly [number, number]

export type SampledPath = {
  points: PathPoint[]
  cum: number[]
  total: number
  loop: boolean
}

export type PathSample = {
  x: number
  z: number
  tx: number
  tz: number
  yaw: number
}

export type StreetLifeCounts = {
  cars: number
  vans: number
  buses: number
  bikes: number
  skaters: number
  scooters: number
  pedestrians: number
  joggers: number
}

export type OutdoorHideInput = {
  inHomeInterior: boolean
  inActiveRoom: boolean
  indoors: boolean
  ridingBus: boolean
  insideBus: boolean
}

const COUNTS: Record<Quality, StreetLifeCounts> = {
  low: { cars: 12, vans: 3, buses: 1, bikes: 6, skaters: 4, scooters: 4, pedestrians: 16, joggers: 4 },
  medium: { cars: 20, vans: 5, buses: 2, bikes: 10, skaters: 6, scooters: 6, pedestrians: 28, joggers: 6 },
  high: { cars: 28, vans: 7, buses: 3, bikes: 14, skaters: 8, scooters: 8, pedestrians: 40, joggers: 8 },
}

export function streetLifeCounts(quality: Quality): StreetLifeCounts {
  return COUNTS[quality]
}

export function streetLifeCullDistance(quality: Quality): number {
  if (quality === "low") return 78
  if (quality === "medium") return 112
  return 148
}

export function outdoorStreetLifeActive(input: OutdoorHideInput): boolean {
  if (input.inHomeInterior || input.inActiveRoom || input.indoors) return false
  if (input.ridingBus || input.insideBus) return false
  return true
}

export function wrapDistance(dist: number, total: number): number {
  if (total <= 1e-6) return 0
  const wrapped = dist % total
  return wrapped < 0 ? wrapped + total : wrapped
}

export function buildPath(points: readonly PathPoint[], loop = false): SampledPath {
  const cleaned: PathPoint[] = []
  for (const point of points) {
    const prev = cleaned[cleaned.length - 1]
    if (!prev || Math.hypot(point[0] - prev[0], point[1] - prev[1]) > 0.04) cleaned.push(point)
  }
  if (cleaned.length < 2) {
    const fallback: PathPoint = cleaned[0] ?? [0, 0]
    return { points: [fallback, [fallback[0], fallback[1] + 1]], cum: [0, 1], total: 1, loop: false }
  }
  if (loop) {
    const first = cleaned[0]
    const last = cleaned[cleaned.length - 1]
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) > 0.2) cleaned.push(first)
  }
  const cum = [0]
  for (let i = 1; i < cleaned.length; i++) {
    const a = cleaned[i - 1]
    const b = cleaned[i]
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]))
  }
  return { points: cleaned, cum, total: cum[cum.length - 1], loop }
}

export function samplePath(path: SampledPath, dist: number): PathSample {
  const total = path.total
  let d = path.loop ? wrapDistance(dist, total) : Math.max(0, Math.min(total, dist))
  let i = 1
  while (i < path.cum.length - 1 && path.cum[i] < d) i++
  const d0 = path.cum[i - 1]
  const d1 = path.cum[i]
  const span = Math.max(1e-6, d1 - d0)
  const t = (d - d0) / span
  const a = path.points[i - 1]
  const b = path.points[i]
  const tx = (b[0] - a[0]) / span
  const tz = (b[1] - a[1]) / span
  return {
    x: a[0] + (b[0] - a[0]) * t,
    z: a[1] + (b[1] - a[1]) * t,
    tx,
    tz,
    yaw: Math.atan2(tx, tz),
  }
}

export function offsetPath(points: readonly PathPoint[], offset: number): PathPoint[] {
  if (points.length < 2) return points.map((p) => [p[0], p[1]])
  const out: PathPoint[] = []
  for (let i = 0; i < points.length; i++) {
    const prev = points[Math.max(0, i - 1)]
    const next = points[Math.min(points.length - 1, i + 1)]
    let tx = next[0] - prev[0]
    let tz = next[1] - prev[1]
    const len = Math.hypot(tx, tz) || 1
    tx /= len
    tz /= len
    out.push([points[i][0] - tz * offset, points[i][1] + tx * offset])
  }
  return out
}

export function reversePoints(points: readonly PathPoint[]): PathPoint[] {
  return [...points].reverse()
}

/** Scale cruise speed so a follower keeps a gap and never piles into the vehicle ahead. */
export function followSpeed(gap: number, minGap: number, cruise: number): number {
  if (gap >= minGap) return cruise
  if (gap <= minGap * 0.42) return 0
  const t = (gap - minGap * 0.42) / (minGap * 0.58)
  return cruise * Math.max(0, Math.min(1, t))
}

/** Slow or stop when the player is standing in the lane ahead. */
export function yieldToPlayer(alongAhead: number, lateral: number, laneHalf: number, cruise: number): number {
  if (lateral > laneHalf || alongAhead <= 0 || alongAhead > 12) return cruise
  if (alongAhead < 3.4) return 0
  return cruise * ((alongAhead - 3.4) / 8.6)
}

/**
 * Sidestep away from the player so walkers, skaters, and scooters never pin
 * anyone in Fan Tan Alley, Dragon Alley, or other tight kerbs.
 */
export function steerAroundPlayer(
  x: number,
  z: number,
  tx: number,
  tz: number,
  px: number,
  pz: number,
  radius: number,
  maxShift: number,
): { x: number; z: number; slowed: boolean } {
  const dx = x - px
  const dz = z - pz
  const dist = Math.hypot(dx, dz)
  if (dist >= radius || dist < 1e-4) return { x, z, slowed: false }
  const nx = -tz
  const nz = tx
  const side = dx * nx + dz * nz >= 0 ? 1 : -1
  const push = (1 - dist / radius) * maxShift
  return { x: x + nx * side * push, z: z + nz * side * push, slowed: dist < radius * 0.55 }
}

export function closestDistance(path: SampledPath, x: number, z: number): number {
  let best = 0
  let bestDist = Infinity
  const steps = 48
  for (let i = 0; i <= steps; i++) {
    const dist = (i / steps) * path.total
    const sample = samplePath(path, dist)
    const gap = Math.hypot(sample.x - x, sample.z - z)
    if (gap < bestDist) {
      bestDist = gap
      best = dist
    }
  }
  return best
}

export function routeAnchor(id: string): PathPoint | null {
  if (id.includes("harbour") || id.includes("causeway")) return [-118, 848]
  if (id.includes("store")) return [-168, -20]
  if (id.includes("fisgard")) return [4, 0]
  if (id.includes("government")) return [18, 8]
  if (id.includes("market")) return [-110, 148]
  if (id.includes("centennial")) return [116, 70]
  if (id.includes("pandora")) return [-20, 96]
  if (id.includes("fan-tan")) return [-43, 40]
  if (id.includes("dragon")) return [-80, -40]
  if (id.includes("wharf")) return [-186, 160]
  if (id.includes("douglas")) return [210, 20]
  if (id.includes("herald")) return [-40, -92]
  if (id.includes("fort")) return [20, 512]
  if (id.includes("johnson")) return [40, 214]
  return null
}

export function lerpAngle(from: number, to: number, t: number): number {
  let delta = to - from
  while (delta > Math.PI) delta -= Math.PI * 2
  while (delta < -Math.PI) delta += Math.PI * 2
  return from + delta * t
}

/** Downtown Victoria centre lines in OSM world metres. +X east, +Z south. */
export const DOUGLAS_CENTRE: PathPoint[] = [
  [207.32, -192.41],
  [209.82, -98.21],
  [212.17, -3.84],
  [214.84, 88.6],
  [211.16, 150.86],
  [195.76, 241.92],
]

export const GOVERNMENT_CENTRE: PathPoint[] = [
  [13.46, -187.95],
  [16.38, -93.9],
  [18.67, -0.73],
  [21.09, 89.41],
  [19.12, 124.05],
  [15.51, 149.91],
]

export const FISGARD_CENTRE: PathPoint[] = [
  [-168.86, 3.31],
  [-78.67, 1.72],
  [-44.06, 1.11],
  [18.67, -0.73],
  [51.26, -1.08],
]

export const FISGARD_CORE: PathPoint[] = [
  [-88.0, 1.9],
  [-44.06, 1.11],
  [-6.0, 0.1],
  [18.67, -0.73],
  [42.0, -0.95],
]

export const STORE_CENTRE: PathPoint[] = [
  [-174.08, -183.19],
  [-171.44, -81.9],
  [-168.86, 3.31],
  [-168.09, 41.05],
  [-167.84, 52.05],
  [-172.41, 98.36],
]

export const PANDORA_CENTRE: PathPoint[] = [
  [73.25, 117.64],
  [21.14, 96.52],
  [-42.37, 95.89],
  [-133.22, 97.48],
  [-172.41, 98.36],
]

export const HERALD_CENTRE: PathPoint[] = [
  [-171.61, -89.71],
  [-79.45, -91.76],
  [16.38, -93.9],
  [31.35, -94.15],
]

export const JOHNSON_CENTRE: PathPoint[] = [
  [-26.94, 203.4],
  [6.35, 208.82],
  [98.27, 225.09],
  [195.76, 241.92],
]

export const WHARF_CENTRE: PathPoint[] = [
  [-172.41, 98.36],
  [-177.83, 114.03],
  [-196.91, 163.0],
  [-216.92, 279.39],
]

export const WHARF_HARBOUR_CENTRE: PathPoint[] = [
  [-182.86, 426.27],
  [-176.09, 506.43],
  [-171.45, 570.6],
  [-155.71, 637.98],
  [-145.35, 671.23],
  [-114.34, 695.56],
  [-93.23, 848.61],
]

export const FORT_CENTRE: PathPoint[] = [
  [-38.4, 500.17],
  [20.4, 512.4],
  [82.5, 526.1],
  [147.5, 529.21],
]

export const FAN_TAN_CENTRE: PathPoint[] = [
  [-42.37, 95.89],
  [-42.52, 89.13],
  [-42.63, 84.04],
  [-42.92, 65.46],
  [-43.78, 12.55],
  [-44.06, 1.11],
]

export const DRAGON_ALLEY_CENTRE: PathPoint[] = [
  [-81.53, -83.47],
  [-81.13, -66.78],
  [-79.0, -61.95],
  [-79.32, -24.94],
  [-78.9, -7.76],
  [-78.86, -6.04],
]

export const MARKET_SQUARE_LOOP: PathPoint[] = [
  [-128.4, 136.2],
  [-108.6, 132.8],
  [-96.4, 148.6],
  [-112.2, 164.8],
  [-128.4, 136.2],
]

export const CENTENNIAL_SQUARE_LOOP: PathPoint[] = [
  [102.4, 58.6],
  [128.8, 59.4],
  [130.2, 84.6],
  [103.1, 83.8],
  [102.4, 58.6],
]

export const HARBOUR_PROMENADE: PathPoint[] = [
  [-139.17, 741.59],
  [-110.35, 754.25],
  [-103.12, 775.83],
  [-111.9, 832.83],
  [-117.23, 863.52],
  [-126.1, 923.49],
]

export const HARBOUR_CAUSEWAY: PathPoint[] = [
  [-223.29, 503.39],
  [-248.86, 569.13],
  [-230.64, 596.0],
  [-194.91, 698.6],
  [-199.41, 699.05],
  [-226.04, 722.15],
]

export const NAMED_STREET_LIFE_PLACES = [
  "Douglas Street",
  "Government Street",
  "Fisgard Street",
  "Store Street",
  "Pandora Avenue",
  "Herald Street",
  "Johnson Street",
  "Wharf Street",
  "Fort Street",
  "Fan Tan Alley",
  "Dragon Alley",
  "Market Square",
  "Centennial Square",
  "Inner Harbour",
] as const
