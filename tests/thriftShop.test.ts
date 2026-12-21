// @ts-expect-error node:fs used in Vitest only
import fs from "node:fs"
// @ts-expect-error node:path used in Vitest only
import path from "node:path"
import { describe, expect, it } from "vitest"
import { SPOTS, zoneAt } from "../src/world/city"
import {
  THRIFT_DETAIL_EXCLUDES,
  THRIFT_ENTRANCE,
  THRIFT_FOOTPRINT,
  THRIFT_OSM_ID,
  THRIFT_SIGN_TEXT,
  THRIFT_STREET_SHOT,
  nearThriftFootprint,
  pointInThriftFootprint,
} from "../src/world/thriftShop"
import { VictoriaWorld, type VictoriaMapData } from "../src/world/victoriaMap"

describe("Store Street thrift shop facade", () => {
  it("matches the OSM 1810 Store Street footprint and keeps signs generic", () => {
    const raw = JSON.parse(
      // @ts-expect-error process used in Vitest only
      fs.readFileSync(path.resolve(process.cwd(), "public/map/map_data.json"), "utf8"),
    ) as { buildings: Array<{ osm_id: string; addr?: string; footprint: [number, number][][] }> }
    const building = raw.buildings.find((b) => b.osm_id === THRIFT_OSM_ID)
    expect(building).toBeTruthy()
    expect(building?.addr).toBe("1810 Store Street")
    expect(building?.footprint[0]).toEqual(THRIFT_FOOTPRINT)
    const signBlob = Object.values(THRIFT_SIGN_TEXT).join(" ")
    expect(signBlob).toMatch(/THRIFT/)
    expect(signBlob).not.toMatch(/value\s*village/i)
    expect(signBlob).not.toMatch(/—/)
  })

  it("places the outdoor entrance and street shot outside the solid footprint", () => {
    expect(pointInThriftFootprint(THRIFT_ENTRANCE.x, THRIFT_ENTRANCE.z)).toBe(false)
    expect(nearThriftFootprint(THRIFT_ENTRANCE.x, THRIFT_ENTRANCE.z, 2.4)).toBe(true)
    expect(pointInThriftFootprint(THRIFT_STREET_SHOT.x, THRIFT_STREET_SHOT.z)).toBe(false)
    expect(pointInThriftFootprint(-220.41, -119.63)).toBe(true)

    const mapData = JSON.parse(
      // @ts-expect-error process used in Vitest only
      fs.readFileSync(path.resolve(process.cwd(), "public/map/map_data.json"), "utf8"),
    ) as VictoriaMapData
    const world = new VictoriaWorld()
    world.setMapData(mapData)
    expect(world.buildingBlocked(THRIFT_ENTRANCE.x, THRIFT_ENTRANCE.z, 0.32)).toBe(false)
    expect(world.buildingBlocked(-220.41, -119.63, 0.32)).toBe(true)
    expect(world.buildingBlocked(THRIFT_STREET_SHOT.x, THRIFT_STREET_SHOT.z, 0.32)).toBe(false)
  })

  it("keeps the interior quest spots and adds a walkable outdoor door marker", () => {
    const door = SPOTS.find((spot) => spot.id === "thrift_door")
    expect(door).toBeTruthy()
    expect(door?.x).toBeCloseTo(THRIFT_ENTRANCE.x, 2)
    expect(door?.z).toBeCloseTo(THRIFT_ENTRANCE.z, 2)
    expect(door?.decorative).toBe(true)
    expect(SPOTS.find((spot) => spot.id === "village_clerk")).toBeTruthy()
    expect(SPOTS.find((spot) => spot.id === "village_rack")).toBeTruthy()
    expect(SPOTS.find((spot) => spot.id === "village_tag")).toBeTruthy()
    expect(SPOTS.find((spot) => spot.id === "village_exit")).toBeTruthy()
    expect(zoneAt(THRIFT_ENTRANCE.x, THRIFT_ENTRANCE.z).id).toBe("thrift")
    expect(THRIFT_DETAIL_EXCLUDES[0]).toBe("roof_vents|-232.91|-115.14")
  })
})
