import { describe, expect, it } from "vitest"
import manifest from "../public/interiors_batch_b_v1/interiors_batch_b_v1_manifest.json"
import { RIDE, ROOMS, SPOTS, zoneAt } from "../src/world/city"
import { RoomInteriorController, storyNodeVisible, type InteriorRoomEntry } from "../src/world/interiorRooms"

type Room = (typeof manifest.rooms)[keyof typeof manifest.rooms]
const ROOM_KEYS = ["mayfair", "uptown", "village"] as const
const RADII = [0.32, 0.24]

function blockedIn(room: Room, x: number, z: number, r: number): boolean {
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

function reachableIn(room: Room, ax: number, az: number, bx: number, bz: number, r: number, step = 0.1): boolean {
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
      if (seen.has(id) || blockedIn(room, nx, nz, r)) continue
      seen.add(id)
      queue.push([nx, nz])
    }
  }
  return false
}

describe("interiors batch B (Mayfair, Uptown, Value Village)", () => {
  it("matches city.ts ROOMS, RIDE and ZONES to the manifest", () => {
    for (const k of ROOM_KEYS) {
      const room = manifest.rooms[k]
      const spawn = ROOMS[k]
      expect(spawn.map).toBe(room.spawn.map)
      expect(spawn.x).toBeCloseTo(room.spawn.x, 3)
      expect(spawn.y).toBeCloseTo(room.spawn.y, 3)
      expect(spawn.facing).toBe(room.spawn.facing)
      expect(RIDE[k]).toEqual(spawn)
      for (const r of RADII) expect(blockedIn(room, spawn.x, spawn.y, r), k + " spawn r=" + r).toBe(false)
      expect(zoneAt(spawn.x, spawn.y).id).toBe(room.zone.id)
    }
  })

  it("puts every story spot on the walk floor, clear of colliders, and reachable from the spawn at r 0.32 and 0.24", () => {
    for (const k of ROOM_KEYS) {
      const room = manifest.rooms[k]
      const spots = SPOTS.filter((s) => s.id.startsWith(k + "_"))
      expect(spots.length).toBe(room.spots.length)
      for (const spot of spots) {
        const m = room.spots.find((s) => s.id === spot.id)
        expect(m, spot.id).toBeTruthy()
        expect(spot.x).toBeCloseTo(m!.x, 3)
        expect(spot.z).toBeCloseTo(m!.z, 3)
        expect(spot.radius).toBe(m!.radius)
        for (const r of RADII) {
          expect(blockedIn(room, spot.x, spot.z, r), spot.id + " r=" + r).toBe(false)
          expect(reachableIn(room, room.spawn.x, room.spawn.y, spot.x, spot.z, r), spot.id + " r=" + r).toBe(true)
        }
        expect(zoneAt(spot.x, spot.z).id, spot.id).toBe(room.zone.id)
      }
      const exit = spots.find((s) => s.id.endsWith("_exit"))!
      expect(Math.hypot(exit.x - room.spawn.x, exit.z - room.spawn.y)).toBeGreaterThan(exit.radius)
    }
  })

  it("keeps the rooms on the interiors lot, clear of Batch A, each other and the downtown map", () => {
    const max = manifest.lot.downtownGlbBounds.max
    const rects = [
      ...Object.values(manifest.lot.batchARooms),
      ...ROOM_KEYS.map((k) => {
        const b = manifest.rooms[k].bounds
        return [b.minX, b.maxX, b.minZ, b.maxZ]
      }),
    ]
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const [a0, a1, a2, a3] = rects[i]
        const [b0, b1, b2, b3] = rects[j]
        const apart = a1 + 0.3 < b0 - 0.3 || b1 + 0.3 < a0 - 0.3 || a3 + 0.3 < b2 - 0.3 || b3 + 0.3 < a2 - 0.3
        expect(apart, "rooms " + i + " and " + j).toBe(true)
      }
    }
    for (const k of ROOM_KEYS) {
      const b = manifest.rooms[k].bounds
      const gap = Math.hypot(Math.max(0, b.minX - max[0]), Math.max(0, b.minZ - max[2]))
      expect(gap, k).toBeGreaterThan(3000)
    }
  })

  it("collides, walks and gates story nodes through RoomInteriorController", () => {
    const village = new RoomInteriorController("village", manifest.rooms.village as unknown as InteriorRoomEntry, "/interiors_batch_b_v1/")
    const spawn = manifest.rooms.village.spawn
    expect(village.contains(spawn.x, spawn.y)).toBe(true)
    expect(village.blocked(spawn.x, spawn.y, 0.32)).toBe(false)
    expect(village.surfaceAt(spawn.x, spawn.y)).toEqual({ walkable: true, y: 0 })
    expect(village.blocked(4502.0, 4801.4, 0.32)).toBe(true)
    expect(village.contains(0, 0)).toBe(false)
    const moved = village.slide(spawn.x, spawn.y, -0.2, 0, 0.32)
    expect(moved.x).toBeCloseTo(spawn.x - 0.2, 5)
    expect(village.lampPoints.length).toBe(manifest.rooms.village.pointLightPositions.length)
    const state = { activeDay: 9, flags: {} as Record<string, boolean>, outfits: [] as string[] }
    expect(storyNodeVisible({ hideWhenOutfit: "wool" }, state)).toBe(true)
    expect(storyNodeVisible({ hideWhenOutfit: "wool" }, { ...state, outfits: ["wool"] })).toBe(false)
    expect(storyNodeVisible({ showWhenFlag: "d5.pretzel" }, state)).toBe(false)
    expect(storyNodeVisible({ showWhenFlag: "d5.pretzel" }, { ...state, flags: { "d5.pretzel": true } })).toBe(true)
    expect(storyNodeVisible({ showOnDays: [10] }, state)).toBe(false)
    expect(storyNodeVisible({ showFromDay: 13 }, { ...state, activeDay: 13 })).toBe(true)
  })
})
