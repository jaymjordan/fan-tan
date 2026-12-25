// @ts-expect-error node:fs used in Vitest only
import fs from "node:fs"
// @ts-expect-error node:path used in Vitest only
import path from "node:path"
import { describe, expect, it } from "vitest"
import { createStreetLife } from "../src/world/streetLife"
import {
  DOUGLAS_CENTRE,
  FISGARD_CENTRE,
  FORT_CENTRE,
  GOVERNMENT_CENTRE,
  HERALD_CENTRE,
  JOHNSON_CENTRE,
  NAMED_STREET_LIFE_PLACES,
  PANDORA_CENTRE,
  STORE_CENTRE,
  WHARF_CENTRE,
  WHARF_HARBOUR_CENTRE,
  buildPath,
  closestDistance,
  followSpeed,
  offsetPath,
  outdoorStreetLifeActive,
  routeAnchor,
  samplePath,
  steerAroundPlayer,
  streetLifeCounts,
  yieldToPlayer,
} from "../src/world/streetPaths"
import { createStreetTraffic } from "../src/world/traffic"

describe("ambient street life", () => {
  it("scales cars, bikes, skaters, scooters, and walkers by quality tier", () => {
    const low = streetLifeCounts("low")
    const medium = streetLifeCounts("medium")
    const high = streetLifeCounts("high")
    expect(low.cars).toBeLessThan(medium.cars)
    expect(medium.cars).toBeLessThan(high.cars)
    expect(low.pedestrians + low.joggers).toBeLessThan(high.pedestrians + high.joggers)
    expect(low.bikes).toBeGreaterThan(0)
    expect(low.skaters).toBeGreaterThan(0)
    expect(low.scooters).toBeGreaterThan(0)
    expect(high.vans).toBeGreaterThan(medium.vans)
    expect(high.buses).toBeGreaterThan(0)
  })

  it("spawns mixed downtown traffic and hides it indoors", () => {
    const traffic = createStreetTraffic("medium")
    const vehicles = traffic.debugVehicles()
    const kinds = new Set(vehicles.map((vehicle) => vehicle.kind))
    expect(vehicles.length).toBe(streetLifeCounts("medium").cars + streetLifeCounts("medium").vans + streetLifeCounts("medium").buses)
    expect(kinds.has("sedan") || kinds.has("hatchback") || kinds.has("wagon") || kinds.has("pickup")).toBe(true)
    expect(kinds.has("van")).toBe(true)
    expect(kinds.has("bus")).toBe(true)
    expect(vehicles.some((vehicle) => vehicle.routeId.startsWith("douglas"))).toBe(true)
    expect(vehicles.some((vehicle) => vehicle.routeId.startsWith("fisgard"))).toBe(true)
    expect(vehicles.some((vehicle) => vehicle.routeId.startsWith("government"))).toBe(true)

    traffic.setQuality("low")
    expect(traffic.debugVehicles().length).toBe(
      streetLifeCounts("low").cars + streetLifeCounts("low").vans + streetLifeCounts("low").buses,
    )

    traffic.setHidden(true)
    expect(traffic.group.visible).toBe(false)
    const before = traffic.debugVehicles().map((vehicle) => vehicle.dist)
    traffic.update(0.2, 20, 0, 0.8, 0.4)
    expect(traffic.debugVehicles().map((vehicle) => vehicle.dist)).toEqual(before)
  })

  it("spawns cyclists, skateboarders, scooters, and pedestrians on named Victoria routes", () => {
    const life = createStreetLife("high")
    const agents = life.debugAgents()
    const kinds = new Set(agents.map((agent) => agent.kind))
    expect(kinds.has("bike")).toBe(true)
    expect(kinds.has("skater")).toBe(true)
    expect(kinds.has("scooter")).toBe(true)
    expect(kinds.has("pedestrian")).toBe(true)
    expect(kinds.has("jogger")).toBe(true)
    expect(agents.some((agent) => agent.routeId.includes("fisgard"))).toBe(true)
    expect(agents.some((agent) => agent.routeId.includes("store"))).toBe(true)
    expect(agents.some((agent) => agent.routeId.includes("fan-tan"))).toBe(true)
    expect(agents.some((agent) => agent.routeId.includes("dragon"))).toBe(true)
    expect(agents.some((agent) => agent.routeId.includes("harbour") || agent.routeId.includes("causeway"))).toBe(true)
    expect(NAMED_STREET_LIFE_PLACES).toContain("Inner Harbour")
    expect(NAMED_STREET_LIFE_PLACES).toContain("Centennial Square")

    life.setQuality("low")
    const low = streetLifeCounts("low")
    expect(life.debugAgents().length).toBe(low.bikes + low.scooters + low.skaters + low.pedestrians + low.joggers)

    life.setHidden(true)
    expect(life.group.visible).toBe(false)
  })

  it("keeps following vehicles spaced and yields near the player", () => {
    expect(followSpeed(12, 8, 8)).toBe(8)
    expect(followSpeed(2, 8, 8)).toBe(0)
    expect(followSpeed(6, 8, 8)).toBeGreaterThan(0)
    expect(followSpeed(6, 8, 8)).toBeLessThan(8)
    expect(yieldToPlayer(2, 0.4, 2.5, 8)).toBe(0)
    expect(yieldToPlayer(8, 0.4, 2.5, 8)).toBeGreaterThan(0)
    expect(yieldToPlayer(8, 0.4, 2.5, 8)).toBeLessThan(8)
    expect(yieldToPlayer(8, 4, 2.5, 8)).toBe(8)

    const traffic = createStreetTraffic("high")
    for (let i = 0; i < 40; i++) traffic.update(0.05, 400, 400, 0, 0)
    const byRoute = new Map<string, number[]>()
    for (const vehicle of traffic.debugVehicles()) {
      const list = byRoute.get(vehicle.routeId) ?? []
      list.push(vehicle.dist)
      byRoute.set(vehicle.routeId, list)
    }
    for (const dists of byRoute.values()) {
      if (dists.length < 2) continue
      dists.sort((a, b) => a - b)
      for (let i = 1; i < dists.length; i++) {
        expect(dists[i] - dists[i - 1]).toBeGreaterThan(2.4)
      }
    }
  })

  it("steers walkers around the player in tight alleys", () => {
    const steered = steerAroundPlayer(0, 0.4, 0, 1, 0, 0, 1.35, 0.38)
    expect(steered.slowed).toBe(true)
    expect(Math.hypot(steered.x, steered.z)).toBeGreaterThan(0.4)
    const clear = steerAroundPlayer(4, 4, 0, 1, 0, 0, 1.35, 0.38)
    expect(clear.x).toBe(4)
    expect(clear.z).toBe(4)
    expect(clear.slowed).toBe(false)
  })

  it("hides outdoor street life in interiors, the story bus, and off-map rooms", () => {
    expect(
      outdoorStreetLifeActive({
        inHomeInterior: false,
        inActiveRoom: false,
        indoors: false,
        ridingBus: false,
        insideBus: false,
      }),
    ).toBe(true)
    expect(
      outdoorStreetLifeActive({
        inHomeInterior: true,
        inActiveRoom: false,
        indoors: true,
        ridingBus: false,
        insideBus: false,
      }),
    ).toBe(false)
    expect(
      outdoorStreetLifeActive({
        inHomeInterior: false,
        inActiveRoom: true,
        indoors: true,
        ridingBus: false,
        insideBus: false,
      }),
    ).toBe(false)
    expect(
      outdoorStreetLifeActive({
        inHomeInterior: false,
        inActiveRoom: false,
        indoors: false,
        ridingBus: true,
        insideBus: false,
      }),
    ).toBe(false)
    expect(
      outdoorStreetLifeActive({
        inHomeInterior: false,
        inActiveRoom: false,
        indoors: false,
        ridingBus: false,
        insideBus: true,
      }),
    ).toBe(false)
  })

  it("samples Fisgard Street along the OSM centre line", () => {
    const path = buildPath(FISGARD_CENTRE)
    const start = samplePath(path, 0)
    const mid = samplePath(path, path.total * 0.5)
    expect(start.x).toBeCloseTo(-168.86, 1)
    expect(mid.z).toBeGreaterThan(-4)
    expect(mid.z).toBeLessThan(5)
    expect(path.total).toBeGreaterThan(200)
    expect(routeAnchor("fisgard-walk-s")).toEqual([4, 0])
    const nearGate = closestDistance(path, 4, 0)
    const sample = samplePath(path, nearGate)
    expect(Math.hypot(sample.x - 4, sample.z)).toBeLessThan(8)
  })

  it("keeps every traffic route strictly inside OSM vehicle carriageways and out of buildings", () => {
    const raw = JSON.parse(
      // @ts-expect-error process used in Vitest only
      fs.readFileSync(path.resolve(process.cwd(), "public/map/map_data.json"), "utf8"),
    ) as {
      streets: Array<{ highway: string; width_m?: number; points: [number, number][] }>
      buildings: Array<{ min_height_m?: number; footprint: [number, number][][] }>
    }
    const vehicleHighways = new Set([
      "primary",
      "secondary",
      "tertiary",
      "residential",
      "unclassified",
      "living_street",
      "primary_link",
      "secondary_link",
    ])
    const roads = raw.streets.filter((s) => vehicleHighways.has(s.highway))
    const buildings = raw.buildings
      .filter((b) => (b.min_height_m ?? 0) <= 2.5 && b.footprint?.[0]?.length >= 3)
      .map((b) => b.footprint[0])
    const inPoly = (x: number, z: number, ring: [number, number][]) => {
      let inside = false
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, zi] = ring[i]
        const [xj, zj] = ring[j]
        if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi || 1e-9) + xi) inside = !inside
      }
      return inside
    }
    const roadEdgeClearance = (x: number, z: number): number => {
      let best = Infinity
      for (const r of roads) {
        const hw = (r.width_m ?? 8) * 0.5
        for (let i = 1; i < r.points.length; i++) {
          const [ax, az] = r.points[i - 1]
          const [bx, bz] = r.points[i]
          const vx = bx - ax
          const vz = bz - az
          const l2 = vx * vx + vz * vz || 1e-9
          const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / l2))
          const d = Math.hypot(x - (ax + t * vx), z - (az + t * vz))
          if (d - hw < best) best = d - hw
        }
      }
      return best
    }

    const routes = [
      { id: "douglas", pts: DOUGLAS_CENTRE, offset: 3.5 },
      { id: "government", pts: GOVERNMENT_CENTRE, offset: 2.3 },
      { id: "fisgard", pts: FISGARD_CENTRE, offset: 2.1 },
      { id: "store", pts: STORE_CENTRE, offset: 2.0 },
      { id: "pandora", pts: PANDORA_CENTRE, offset: 2.0 },
      { id: "herald", pts: HERALD_CENTRE, offset: 1.8 },
      { id: "johnson", pts: JOHNSON_CENTRE, offset: 2.1 },
      { id: "wharf", pts: WHARF_CENTRE, offset: 1.9 },
      { id: "wharf-harbour", pts: WHARF_HARBOUR_CENTRE, offset: 2.0 },
      { id: "fort", pts: FORT_CENTRE, offset: 2.0 },
    ]
    for (const r of routes) {
      for (const sign of [-1, 1]) {
        const p = buildPath(offsetPath(r.pts, r.offset * sign), false)
        for (let d = 0; d <= p.total; d += 4) {
          const s = samplePath(p, d)
          expect(roadEdgeClearance(s.x, s.z), `${r.id} (${sign}) at ${s.x.toFixed(1)},${s.z.toFixed(1)}`).toBeLessThan(-0.3)
          expect(buildings.some((ring) => inPoly(s.x, s.z, ring)), `${r.id} hits building`).toBe(false)
        }
      }
    }
  })

  it("treats vehicles and street-life agents as solid and yields before a bus bumper hits the player", () => {
    // Player standing 1 m ahead of a 9.4 m bus front bumper (alongAhead = 5.7, frontOffset = 4.7)
    expect(yieldToPlayer(5.7, 0.4, 2.35, 6.2, 4.7)).toBe(0)
    expect(yieldToPlayer(12.0, 0.4, 2.35, 6.2, 4.7)).toBeGreaterThan(0)
    expect(yieldToPlayer(12.0, 0.4, 2.35, 6.2, 4.7)).toBeLessThan(6.2)

    const traffic = createStreetTraffic("high")
    const v = traffic.debugVehicles()[0]
    expect(traffic.blocked(v.x, v.z, 0.3)).toBe(true)
    expect(traffic.blocked(v.x + 8, v.z + 8, 0.3)).toBe(false)
    const pushed = traffic.pushOut(v.x, v.z, 0.3)
    expect(pushed).not.toBeNull()
    expect(traffic.blocked(pushed!.x, pushed!.z, 0.3)).toBe(false)
    traffic.setHidden(true)
    expect(traffic.blocked(v.x, v.z, 0.3)).toBe(false)

    const life = createStreetLife("high")
    const a = life.debugAgents()[0]
    expect(life.blocked(a.x, a.z, 0.3)).toBe(true)
    expect(life.blocked(a.x + 6, a.z + 6, 0.3)).toBe(false)
    const beforeX = a.x
    const beforeZ = a.z
    // Block everywhere on the route so the agent refuses to walk through the obstacle
    life.update(0.2, 500, 500, 0, 0, 0, { obstacleBlocked: () => true })
    const after = life.debugAgents()[0]
    expect(Math.hypot(after.x - beforeX, after.z - beforeZ)).toBeLessThan(0.05)
    life.setHidden(true)
    expect(life.blocked(after.x, after.z, 0.3)).toBe(false)
  })
})
