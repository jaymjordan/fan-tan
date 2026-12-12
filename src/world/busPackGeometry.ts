/**
 * bus_pack_v1: the parked double-decker at the Chatham St story stop, as plain numbers.
 * Generated with bus_pack_v1_manifest.json (busLocalFrame). No three.js import, so city.ts,
 * victoriaMap.ts and Vitest can all use it. Do not hand-edit the numbers.
 *
 * Bus-local frame: a = metres forward (front = +a), b = metres to the bus right (kerb side = +b).
 * world (x, z) = CENTRE + a * FORWARD + b * RIGHT.
 */

export type BusLevel = "all" | "lower" | "upper"
export type BusLocalBox = readonly [a0: number, a1: number, b0: number, b1: number, level: BusLevel]

export const BUS_PACK = {
  centre: { x: -23.938, z: -193.263 },
  forward: { x: -0.999131, z: 0.041678 },
  right: { x: -0.041678, z: -0.999131 },
  yaw: -3.099903,
  halfLength: 5.75,
  halfWidth: 1.275,
  innerHalfWidth: 1.18,
  lowerFloorY: 0.1,
  cabFloorY: 0.32,
  upperFloorY: 2.12,
  levelSplitY: 1.2,
  door: { a0: 3.95, a1: 5.25 },
  plateOuterB: 1.8,
  stairs: { a0: 0.9, a1: 3.9, b0: -1.18, b1: -0.38 },
  cab: { a0: 3.95, b1: -0.25 },
} as const

export const BUS_LOCAL_COLLIDERS: readonly BusLocalBox[] = [
  [-5.75, 5.75, -1.275, -1.18, "all"], // shell left (road side) wall,
  [-5.75, 3.95, 1.18, 1.275, "all"], // shell right (kerb side) wall, behind the door,
  [5.25, 5.75, 1.18, 1.275, "all"], // shell right wall, ahead of the door,
  [5.55, 5.75, -1.275, 1.275, "all"], // shell front,
  [-5.75, -5.6, -1.275, 1.275, "all"], // shell rear,
  [5.7, 6.08, 1.28, 1.59, "all"], // kerb-side mirror,
  [5.7, 6.08, -1.59, -1.28, "all"], // road-side mirror,
  [0.9, 3.95, -0.38, -0.32, "all"], // stair partition / upper balustrade,
  [3.95, 5.55, -1.18, -0.25, "lower"], // driver's cab,
  [2.59, 3.91, 0.62, 1.18, "lower"], // front wheel housing + luggage shelf,
  [-4.95, 2.55, 0.48, 1.18, "lower"], // lower seats, kerb side,
  [-4.95, -0.1, -1.18, -0.48, "lower"], // lower seats, road side,
  [-5.6, -4.95, -1.18, 1.18, "lower"], // lower rear bench,
  [3.95, 4.01, 0.86, 1.18, "lower"], // folded door leaf (rear jamb),
  [5.19, 5.25, 0.86, 1.18, "lower"], // folded door leaf (front jamb),
  [3.95, 5.25, 1.18, 1.275, "upper"], // no door upstairs (closes the shell gap above the doorway),
  [0.84, 0.9, -1.18, -0.38, "upper"], // stairwell rear guard,
  [-4.95, 4.1, 0.48, 1.18, "upper"], // upper seats, kerb side,
  [-4.95, 0.0, -1.18, -0.48, "upper"], // upper seats, road side,
  [-5.6, -4.95, -1.18, 1.18, "upper"], // upper rear bench,
  [4.82, 5.55, -1.18, -0.3, "upper"], // upper front seats, road side,
  [4.82, 5.55, 0.3, 1.18, "upper"], // upper front seats, kerb side,
  [5.43, 5.55, -0.3, 0.3, "upper"], // front ledge under the panoramic window,
  [3.57, 3.63, 0.47, 0.53, "lower"], // grab pole,
  [1.47, 1.53, 0.47, 0.53, "lower"], // grab pole,
  [-1.63, -1.57, 0.47, 0.53, "lower"], // grab pole,
  [-3.93, -3.87, 0.47, 0.53, "lower"], // grab pole,
  [-1.63, -1.57, -0.53, -0.47, "lower"], // grab pole,
  [-3.93, -3.87, -0.53, -0.47, "lower"], // grab pole,
  [4.07, 4.13, -0.3, -0.24, "lower"], // grab pole,
  [1.97, 2.03, 0.47, 0.53, "upper"], // grab pole,
  [-1.63, -1.57, 0.47, 0.53, "upper"], // grab pole,
  [-3.93, -3.87, 0.47, 0.53, "upper"], // grab pole,
  [3.92, 3.98, -0.38, -0.32, "upper"], // grab pole,
  [-1.63, -1.57, -0.53, -0.47, "upper"], // grab pole,
]

let enabled = true

/** ?bus_pack=0 turns the whole pack off (no floors, no interior colliders). */
export function setBusPackEnabled(on: boolean): void {
  enabled = on
}

export function busPackEnabled(): boolean {
  return enabled
}

export function busLocal(x: number, z: number): { a: number; b: number } {
  const dx = x - BUS_PACK.centre.x
  const dz = z - BUS_PACK.centre.z
  return {
    a: dx * BUS_PACK.forward.x + dz * BUS_PACK.forward.z,
    b: dx * BUS_PACK.right.x + dz * BUS_PACK.right.z,
  }
}

export function busWorld(a: number, b: number): { x: number; z: number } {
  return {
    x: BUS_PACK.centre.x + a * BUS_PACK.forward.x + b * BUS_PACK.right.x,
    z: BUS_PACK.centre.z + a * BUS_PACK.forward.z + b * BUS_PACK.right.z,
  }
}

function inFootprint(a: number, b: number): boolean {
  return Math.abs(a) <= BUS_PACK.halfLength && Math.abs(b) <= BUS_PACK.halfWidth
}

function onPlate(a: number, b: number): boolean {
  return a >= BUS_PACK.door.a0 && a <= BUS_PACK.door.a1 && b >= BUS_PACK.innerHalfWidth && b <= BUS_PACK.plateOuterB
}

/** True inside the bus body or on the deployed boarding plate (where busFloorY owns the surface). */
export function insideBusPack(x: number, z: number): boolean {
  if (!enabled) return false
  const { a, b } = busLocal(x, z)
  return inFootprint(a, b) || onPlate(a, b)
}

/**
 * Floor height inside the bus. Same contract as the old helper: returns 0 outside the bus.
 * currentY picks the deck when (x, z) is under the upper floor, so the lower deck never snaps upstairs.
 */
export function busFloorY(x: number, z: number, currentY = 0): number {
  if (!enabled) return 0
  const { a, b } = busLocal(x, z)
  const plate = onPlate(a, b)
  if (!plate && !inFootprint(a, b)) return 0
  const P = BUS_PACK
  if (plate && b > P.innerHalfWidth) {
    const t = Math.min(1, Math.max(0, (b - P.innerHalfWidth) / (P.plateOuterB - P.innerHalfWidth)))
    return P.lowerFloorY * (1 - t)
  }
  const s = P.stairs
  if (a >= s.a0 && a <= s.a1 && b >= s.b0 && b <= s.b1) {
    return P.lowerFloorY + ((a - s.a0) / (s.a1 - s.a0)) * (P.upperFloorY - P.lowerFloorY)
  }
  if (currentY >= P.levelSplitY) return P.upperFloorY
  if (a >= P.cab.a0 && b <= P.cab.b1) return P.cabFloorY
  return P.lowerFloorY
}

function levelActive(level: BusLevel, y: number): boolean {
  if (level === "all") return true
  if (level === "lower") return y < 1.6
  return y >= 1.3
}

/** Shell walls (with the door gap), cab, seats, poles, stair partition and deck-specific guards. */
export function busInteriorBlocked(x: number, z: number, y: number, radius = 0.32): boolean {
  if (!enabled) return false
  const { a, b } = busLocal(x, z)
  if (Math.abs(a) > BUS_PACK.halfLength + 0.6 + radius || Math.abs(b) > BUS_PACK.halfWidth + 0.6 + radius) return false
  const r2 = radius * radius
  for (const [a0, a1, b0, b1, level] of BUS_LOCAL_COLLIDERS) {
    if (!levelActive(level, y)) continue
    const ca = Math.max(a0, Math.min(a, a1))
    const cb = Math.max(b0, Math.min(b, b1))
    const da = a - ca
    const db = b - cb
    if (da * da + db * db < r2) return true
  }
  return false
}

/** Spot gating for the two decks: "upper" spots need feet on the upper deck, "lower" spots need feet below it. */
export function spotLevelOk(level: "lower" | "upper" | undefined, feetY: number): boolean {
  if (!level) return true
  return level === "upper" ? feetY >= BUS_PACK.levelSplitY : feetY < BUS_PACK.levelSplitY
}
