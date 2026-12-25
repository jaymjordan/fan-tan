// @ts-expect-error node:fs used in Vitest only
import fs from "node:fs"
// @ts-expect-error node:path used in Vitest only
import path from "node:path"
import * as THREE from "three"
import { describe, expect, it } from "vitest"
import {
  CARILLON_CENTRE,
  CARILLON_DETAIL_EXCLUDES,
  CARILLON_FOOTPRINT,
  CARILLON_OSM_ID,
  CARILLON_SHOT,
  createCarillonTower,
  cullCarillonBuilding,
  nearCarillonFootprint,
  pointInCarillonFootprint,
} from "../src/world/carillonTower"
import { VictoriaWorld, type VictoriaMapData } from "../src/world/victoriaMap"

describe("Netherlands Centennial Carillon tower", () => {
  it("matches the exact OSM w105561306 footprint next to the Royal BC Museum", () => {
    const raw = JSON.parse(
      // @ts-expect-error process used in Vitest only
      fs.readFileSync(path.resolve(process.cwd(), "public/map/map_data.json"), "utf8"),
    ) as { buildings: Array<{ osm_id: string; name?: string; height_m?: number; footprint: [number, number][][] }> }
    const building = raw.buildings.find((b) => b.osm_id === CARILLON_OSM_ID)
    expect(building).toBeTruthy()
    expect(building?.name).toBe("The Netherlands Centennial Carillon")
    expect(building?.footprint[0]).toEqual(CARILLON_FOOTPRINT)
    expect(building?.height_m).toBe(27)
    expect(CARILLON_DETAIL_EXCLUDES).toContain("roof_hvac_large|-81.50|997.29")
  })

  it("keeps the shot stand point clear outside the solid footprint", () => {
    expect(pointInCarillonFootprint(CARILLON_CENTRE[0], CARILLON_CENTRE[1])).toBe(true)
    expect(pointInCarillonFootprint(CARILLON_SHOT.x, CARILLON_SHOT.z)).toBe(false)
    expect(nearCarillonFootprint(CARILLON_CENTRE[0], CARILLON_CENTRE[1], 0.5)).toBe(true)
    expect(nearCarillonFootprint(CARILLON_SHOT.x, CARILLON_SHOT.z, 0.85)).toBe(false)

    const mapData = JSON.parse(
      // @ts-expect-error process used in Vitest only
      fs.readFileSync(path.resolve(process.cwd(), "public/map/map_data.json"), "utf8"),
    ) as VictoriaMapData
    const world = new VictoriaWorld()
    world.setMapData(mapData)
    expect(world.buildingBlocked(CARILLON_CENTRE[0], CARILLON_CENTRE[1], 0.32)).toBe(true)
    expect(world.buildingBlocked(CARILLON_SHOT.x, CARILLON_SHOT.z, 0.32)).toBe(false)
  })

  it("builds a ~27.5 m open-shaft carillon with windows, night lighting, and culls only its OSM extrusion", () => {
    const layer = createCarillonTower()
    expect(layer.windowMats.length).toBeGreaterThanOrEqual(2)
    expect(layer.nightMats.length).toBeGreaterThanOrEqual(2)
    expect(layer.lampPoints.length).toBeGreaterThanOrEqual(4)
    const box = new THREE.Box3().setFromObject(layer.group)
    expect(box.max.y).toBeGreaterThan(26.5)
    expect(box.max.y).toBeLessThan(28.5)

    // Mock buildings_merged with one triangle inside the Carillon and one near BC Archives
    const root = new THREE.Group()
    const merged = new THREE.Group()
    ;(merged as unknown as { name: string }).name = "buildings_merged"
    const geom = new THREE.BufferGeometry()
    const positions = new Float32Array([
      // Inside Carillon at y = 10
      CARILLON_CENTRE[0] - 1, 10, CARILLON_CENTRE[1] - 1,
      CARILLON_CENTRE[0] + 1, 10, CARILLON_CENTRE[1] - 1,
      CARILLON_CENTRE[0], 12, CARILLON_CENTRE[1] + 1,
      // Nearby BC Archives at z = 1048 (must survive)
      -80, 5, 1047,
      -76, 5, 1047,
      -78, 7, 1049,
    ])
    geom.setAttribute("position", new THREE.BufferAttribute(positions, 3))
    geom.setIndex([0, 1, 2, 3, 4, 5])
    const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial())
    merged.add(mesh)
    root.add(merged)

    const removed = cullCarillonBuilding(root)
    expect(removed).toBe(1)
    expect((geom as unknown as { index: { count: number } }).index.count).toBe(3)
  })
})
