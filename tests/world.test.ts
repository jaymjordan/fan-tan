import { describe, expect, it } from "vitest"
import { ROOMS } from "../src/content/maps"
import { SCRIPTS } from "../src/content/scripts"
import { APARTMENT_START, DOG_HOME, blocked, SPOTS, zoneAt } from "../src/world/city"

function reachable(ax: number, az: number, bx: number, bz: number): boolean {
  const step = 1
  const key = (x: number, z: number) => `${Math.round(x)},${Math.round(z)}`
  const goal = key(bx, bz)
  const seen = new Set<string>([key(ax, az)])
  const queue: [number, number][] = [[ax, az]]
  const dirs = [
    [step, 0],
    [-step, 0],
    [0, step],
    [0, -step],
  ]
  let guard = 0
  while (queue.length && guard++ < 40000) {
    const [x, z] = queue.shift()!
    if (key(x, z) === goal || Math.hypot(x - bx, z - bz) < 2.2) return true
    for (const [dx, dz] of dirs) {
      const nx = x + dx
      const nz = z + dz
      const id = key(nx, nz)
      if (seen.has(id) || blocked(nx, nz, 0.32)) continue
      seen.add(id)
      queue.push([nx, nz])
    }
  }
  return false
}

describe("3d victoria", () => {
  it("keeps story spots and doorways walkable", () => {
    expect(blocked(APARTMENT_START.x, APARTMENT_START.y, 0.32)).toBe(false)
    expect(blocked(DOG_HOME.x, DOG_HOME.y, 0.32)).toBe(false)
    for (const room of Object.values(ROOMS)) {
      expect(blocked(room.x, room.y, 0.32), `${room.map} ${room.x},${room.y}`).toBe(false)
    }
    for (const spot of SPOTS) {
      expect(blocked(spot.x, spot.z, 0.2), spot.id).toBe(false)
      if (!spot.decorative) expect(SCRIPTS[spot.script ?? spot.id], spot.id).toBeTruthy()
    }
    expect(zoneAt(APARTMENT_START.x, APARTMENT_START.y).id).toBe("apartment")
    expect(zoneAt(0, 48).name).toMatch(/Pandora/)
    expect(zoneAt(ROOMS.harbour.x, ROOMS.harbour.y).name).toMatch(/Harbour/)
  })

  it("can walk from home to the alley, the harbour, school, and the malls", () => {
    const home = APARTMENT_START
    expect(reachable(home.x, home.y, ROOMS.studioIn.x, ROOMS.studioIn.y)).toBe(true)
    expect(reachable(home.x, home.y, ROOMS.harbour.x, ROOMS.harbour.y)).toBe(true)
    expect(reachable(home.x, home.y, ROOMS.school.x, ROOMS.school.y)).toBe(true)
    expect(reachable(home.x, home.y, ROOMS.pace.x, ROOMS.pace.y)).toBe(true)
    expect(reachable(home.x, home.y, ROOMS.mayfair.x, ROOMS.mayfair.y)).toBe(true)
    expect(reachable(home.x, home.y, ROOMS.uptown.x, ROOMS.uptown.y)).toBe(true)
    expect(reachable(home.x, home.y, ROOMS.village.x, ROOMS.village.y)).toBe(true)
    expect(reachable(home.x, home.y, ROOMS.ballet.x, ROOMS.ballet.y)).toBe(true)
    expect(reachable(home.x, home.y, 31, 20)).toBe(true)
    for (let z = 26; z <= 33; z += 1) {
      expect(blocked(6.6, z, 0.32), `Dragon Alley z=${z}`).toBe(false)
    }
    for (let z = 39; z <= 47; z += 1) {
      expect(blocked(0, z, 0.32), `Fan Tan Alley z=${z}`).toBe(false)
    }
    expect(blocked(12.5, 36.0, 0.32), "Gate on Fisgard St").toBe(false)
  })
})
