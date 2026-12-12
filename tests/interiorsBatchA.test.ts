import { describe, expect, it } from "vitest"
import manifest from "../public/interiors_batch_a_v1/interiors_batch_a_v1_manifest.json"
import { RIDE, ROOMS, SPOTS, zoneAt } from "../src/world/city"

type Room = (typeof manifest.rooms)[keyof typeof manifest.rooms]
const ROOM_KEYS = ["pace", "claremont", "ballet"] as const
const PREFIX: Record<(typeof ROOM_KEYS)[number], string> = { pace: "pace_", claremont: "school_", ballet: "ballet_" }
const RADIUS = 0.32

function blockedIn(room: Room, x: number, z: number, r = RADIUS): boolean {
  const b = room.bounds
  if (x < b.minX + r || x > b.maxX - r || z < b.minZ + r || z > b.maxZ - r) return true
  for (const [cx, cz, cr] of room.colliders.circles) if ((x - cx) ** 2 + (z - cz) ** 2 < (r + cr) ** 2) return true
  for (const [bx, bz, hx, hz] of room.colliders.boxes) {
    const dx = Math.max(Math.abs(x - bx) - hx, 0)
    const dz = Math.max(Math.abs(z - bz) - hz, 0)
    if (dx * dx + dz * dz < r * r) return true
  }
  return false
}

function reachableIn(room: Room, ax: number, az: number, bx: number, bz: number, step = 0.1): boolean {
  const key = (x: number, z: number) => Math.round(x / step) + "," + Math.round(z / step)
  const goal = key(bx, bz)
  const seen = new Set([key(ax, az)])
  const queue: [number, number][] = [[ax, az]]
  for (let head = 0; head < queue.length && head < 200000; head++) {
    const [x, z] = queue[head]
    if (key(x, z) === goal || Math.hypot(x - bx, z - bz) < step) return true
    for (const [dx, dz] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
      const nx = x + dx
      const nz = z + dz
      const id = key(nx, nz)
      if (seen.has(id) || blockedIn(room, nx, nz)) continue
      seen.add(id)
      queue.push([nx, nz])
    }
  }
  return false
}

describe("interiors batch A (PACE, Claremont, Ballet)", () => {
  it("matches city.ts ROOMS, RIDE and ZONES to the manifest", () => {
    for (const k of ROOM_KEYS) {
      const room = manifest.rooms[k]
      const spawn = ROOMS[room.roomKey as "pace" | "school" | "ballet"]
      expect(spawn.map).toBe(room.spawn.map)
      expect(spawn.x).toBeCloseTo(room.spawn.x, 3)
      expect(spawn.y).toBeCloseTo(room.spawn.y, 3)
      expect(RIDE[room.roomKey as "pace" | "school" | "ballet"]).toEqual(spawn)
      expect(blockedIn(room, spawn.x, spawn.y), k + " spawn").toBe(false)
      expect(zoneAt(spawn.x, spawn.y).id).toBe(room.zone.id)
    }
  })

  it("puts every room spot on the walk floor, clear of colliders, and reachable from the spawn", () => {
    for (const k of ROOM_KEYS) {
      const room = manifest.rooms[k]
      const spots = SPOTS.filter((s) => s.id.startsWith(PREFIX[k]))
      expect(spots.length).toBe(room.spots.length)
      for (const spot of spots) {
        const m = room.spots.find((s) => s.id === spot.id)
        expect(m, spot.id).toBeTruthy()
        expect(spot.x).toBeCloseTo(m!.x, 3)
        expect(spot.z).toBeCloseTo(m!.z, 3)
        expect(blockedIn(room, spot.x, spot.z), spot.id).toBe(false)
        expect(reachableIn(room, room.spawn.x, room.spawn.y, spot.x, spot.z), spot.id).toBe(true)
        expect(zoneAt(spot.x, spot.z).id, spot.id).toBe(room.zone.id)
      }
      const exit = spots.find((s) => s.id.endsWith("_exit"))!
      expect(Math.hypot(exit.x - room.spawn.x, exit.z - room.spawn.y)).toBeGreaterThan(exit.radius)
    }
  })

  it("keeps the rooms off the downtown map", () => {
    const max = manifest.lot.downtownGlbBounds.max
    for (const k of ROOM_KEYS) {
      const b = manifest.rooms[k].bounds
      const gap = Math.hypot(Math.max(0, b.minX - max[0]), Math.max(0, b.minZ - max[2]))
      expect(gap, k).toBeGreaterThan(3000)
    }
  })
})
