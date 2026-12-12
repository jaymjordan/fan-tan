import { describe, expect, it } from "vitest"
import { ROOMS, SPOTS, ZONES, busFloorY, busInteriorBlocked, spotById } from "../src/world/city"
import { BUS_PACK, busWorld, insideBusPack, setBusPackEnabled, spotLevelOk } from "../src/world/busPackGeometry"

type P = { a: number; b: number }
const L = (a: number, b: number): P => ({ a, b })

/** Walks bus-local waypoints in 5 cm steps with the same rules as VictoriaWorld.slide plus the bus hook. */
function walk(points: P[], radius: number, startY = 0): { ok: boolean; y: number; at?: { x: number; z: number } } {
  let y = startY
  for (let i = 1; i < points.length; i++) {
    const p0 = busWorld(points[i - 1].a, points[i - 1].b)
    const p1 = busWorld(points[i].a, points[i].b)
    const n = Math.max(1, Math.ceil(Math.hypot(p1.x - p0.x, p1.z - p0.z) / 0.05))
    for (let k = 1; k <= n; k++) {
      const x = p0.x + ((p1.x - p0.x) * k) / n
      const z = p0.z + ((p1.z - p0.z) * k) / n
      if (busInteriorBlocked(x, z, y, radius)) return { ok: false, y, at: { x, z } }
      const ny = insideBusPack(x, z) ? busFloorY(x, z, y) : 0
      if (Math.abs(ny - y) > 0.3) return { ok: false, y, at: { x, z } }
      y = ny
    }
  }
  return { ok: true, y }
}

const BOARD_AND_CLIMB = [
  L(4.6, 3.2), L(4.6, 1.6), L(4.6, 0.5), L(4.3, 0.15), L(3.0, 0.12), L(2.4, 0.08), L(0.45, 0.08),
  L(0.45, -0.78), L(0.95, -0.78), L(3.9, -0.78), L(4.38, -0.78), L(4.38, 0.08), L(2.0, 0.08), L(-4.5, 0.08),
]

describe("bus_pack_v1 parked double-decker on Chatham St", () => {
  it("is walkable from the sidewalk through the front door, up the stairs, to the upper deck", () => {
    for (const r of [0.32, 0.24]) {
      const res = walk(BOARD_AND_CLIMB, r)
      expect(res.ok, `radius ${r} blocked at ${JSON.stringify(res.at)}`).toBe(true)
      expect(res.y).toBeCloseTo(BUS_PACK.upperFloorY, 2)
    }
  })

  it("keeps lower-deck feet on the lower deck and upper-deck feet upstairs", () => {
    const aisle = busWorld(-2.5, 0.08)
    expect(busFloorY(aisle.x, aisle.z, 0)).toBeCloseTo(BUS_PACK.lowerFloorY, 2)
    expect(busFloorY(aisle.x, aisle.z, BUS_PACK.upperFloorY)).toBeCloseTo(BUS_PACK.upperFloorY, 2)
  })

  it("blocks the shell walls and the driver's cab", () => {
    const side = busWorld(-2.0, -1.3)
    expect(busInteriorBlocked(side.x, side.z, 0.1, 0.32)).toBe(true)
    const cab = busWorld(4.8, -0.8)
    expect(busInteriorBlocked(cab.x, cab.z, 0.1, 0.32)).toBe(true)
  })

  it("places the story hooks on the right deck and the room in the aisle", () => {
    expect(spotById("bus_window")?.level).toBe("upper")
    expect(spotLevelOk("upper", BUS_PACK.lowerFloorY)).toBe(false)
    expect(spotLevelOk("upper", BUS_PACK.upperFloorY)).toBe(true)
    expect(busInteriorBlocked(ROOMS.bus.x, ROOMS.bus.y, BUS_PACK.lowerFloorY, 0.32)).toBe(false)
    for (const id of ["chin_bus", "bus_routes"]) {
      const s = SPOTS.find((spot) => spot.id === id)!
      expect(insideBusPack(s.x, s.z)).toBe(false)
    }
    const zone = ZONES.find((z) => z.id === "bus")!
    expect(ROOMS.bus.x).toBeGreaterThan(zone.minX)
    expect(ROOMS.bus.x).toBeLessThan(zone.maxX)
  })

  it("turns the bus floor and interior off with ?bus_pack=0", () => {
    const aisle = busWorld(-2.5, 0.08)
    setBusPackEnabled(false)
    try {
      expect(insideBusPack(aisle.x, aisle.z)).toBe(false)
      expect(busFloorY(aisle.x, aisle.z, 0)).toBe(0)
    } finally {
      setBusPackEnabled(true)
    }
  })
})
