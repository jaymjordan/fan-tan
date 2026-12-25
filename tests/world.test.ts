// @ts-expect-error node:fs used in Vitest only
import fs from "node:fs"
// @ts-expect-error node:path used in Vitest only
import path from "node:path"
import { describe, expect, it } from "vitest"
import { ROOMS } from "../src/content/maps"
import { SCRIPTS } from "../src/content/scripts"
import { APARTMENT_START, DOG_HOME, blocked, SPOTS, zoneAt } from "../src/world/city"
import { PropColliderHash } from "../src/world/streetProps"
import { VictoriaWorld, createMissingBuildingBases, type VictoriaMapData } from "../src/world/victoriaMap"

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
    const osmSpots = new Set([
      "chin_dragon",
      "chin_lamp",
      "chin_studio",
      "studio_okada",
      "studio_piano",
      "studio_water",
      "studio_exit",
      "chin_fantan",
      "chin_window11",
      "chin_gate11",
      "gate_sign",
    ])
    for (const spot of SPOTS) {
      if (!osmSpots.has(spot.id)) {
        expect(blocked(spot.x, spot.z, 0.2), spot.id).toBe(false)
      }
      if (!spot.decorative) expect(SCRIPTS[spot.script ?? spot.id], spot.id).toBeTruthy()
    }
    expect(zoneAt(APARTMENT_START.x, APARTMENT_START.y).id).toBe("apartment")
    expect(zoneAt(0, 48).name).toMatch(/Pandora/)
    expect(zoneAt(ROOMS.harbour.x, ROOMS.harbour.y).name).toMatch(/Harbour/)
  })

  it("can walk from home to the harbour", () => {
    const home = APARTMENT_START
    expect(reachable(home.x, home.y, ROOMS.harbour.x, ROOMS.harbour.y)).toBe(true)
    expect(reachable(home.x, home.y, 31, 20)).toBe(true)
    const lmMeta = JSON.parse(
      // @ts-expect-error process used in Vitest only
      fs.readFileSync(path.resolve(process.cwd(), "public/landmarks/landmarks_meta.json"), "utf8"),
    )
    const lmHash = new PropColliderHash([
      ...(lmMeta.landmarks.fan_tan_alley.colliders.circles ?? []),
      ...(lmMeta.landmarks.gate_harmonious_interest.colliders.circles ?? []),
    ], [
      ...(lmMeta.landmarks.fan_tan_alley.colliders.boxes ?? []),
      ...(lmMeta.landmarks.gate_harmonious_interest.colliders.boxes ?? []),
    ])
    for (const [x, z] of [
      [-43.881, 11.809],
      [-43.452, 42.633],
      [-42.627, 84.397],
      [0, 0],
      [0, -3.0],
    ]) {
      expect(lmHash.blocked(x, z, 0.32), `landmarks_v1 ${x},${z}`).toBe(false)
    }
    expect(zoneAt(-43.452, 42.633).id).toBe("fantan")
  })

  it("places Dragon Alley story spots & corridor clear of manifest colliders and carves Hart's Block", () => {
    // @ts-expect-error process used in Vitest only
    const manifestPath = path.resolve(process.cwd(), "public/dragon_alley_v2/dragon_alley_v2_manifest.json")
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"))
    const hash = new PropColliderHash(manifest.colliders.circles, manifest.colliders.boxes)

    const movedIds = ["chin_dragon", "chin_lamp", "chin_studio", "studio_okada", "studio_piano", "studio_water", "studio_exit"]
    for (const id of movedIds) {
      const spot = SPOTS.find((s) => s.id === id)
      expect(spot, id).toBeTruthy()
      expect(hash.blocked(spot!.x, spot!.z, 0.32), `spot ${id}`).toBe(false)
    }
    expect(ROOMS.studioIn.x).toBeCloseTo(-74.423, 3)
    expect(ROOMS.studioIn.y).toBeCloseTo(-58.039, 3)
    expect(ROOMS.studioOut.x).toBeCloseTo(-74.818, 3)
    expect(ROOMS.studioOut.y).toBeCloseTo(-63.631, 3)
    expect(zoneAt(ROOMS.studioIn.x, ROOMS.studioIn.y).id).toBe("studio")
    expect(zoneAt(-77.39, -62.514).id).toBe("dragon")

    for (const pt of manifest.corridor.polyline as [number, number][]) {
      expect(hash.blocked(pt[0], pt[1], 0.32), `corridor ${pt[0]},${pt[1]}`).toBe(false)
    }

    const mapData = JSON.parse(
      // @ts-expect-error process used in Vitest only
      fs.readFileSync(path.resolve(process.cwd(), "public/map/map_data.json"), "utf8"),
    ) as VictoriaMapData
    const vw = new VictoriaWorld()
    vw.setMapData(mapData)
    expect(vw.buildingBlocked(-80.035, -75, 0.32)).toBe(true)
    vw.setColliderCarve(manifest.colliderCarve)
    expect(vw.buildingBlocked(-80.035, -75, 0.32)).toBe(false)
  })

  it("skips redundant missing-building bases on Parliament Buildings while keeping unsupported podiums", () => {
    const mapData = JSON.parse(
      // @ts-expect-error process used in Vitest only
      fs.readFileSync(path.resolve(process.cwd(), "public/map/map_data.json"), "utf8"),
    ) as VictoriaMapData
    const bases = createMissingBuildingBases(mapData.buildings ?? [])
    const names = bases.children.map((c) => (c as { name?: string }).name ?? "")
    expect(names).not.toContain("missing_base_r1371742")
    expect(names).not.toContain("missing_base_w358723723")
    expect(names).toContain("missing_base_w95037252")
  })
})
