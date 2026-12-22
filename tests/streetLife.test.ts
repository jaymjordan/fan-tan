import { describe, expect, it } from "vitest"
import { createStreetLife } from "../src/world/streetLife"
import {
  FISGARD_CENTRE,
  NAMED_STREET_LIFE_PLACES,
  buildPath,
  closestDistance,
  followSpeed,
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
})
