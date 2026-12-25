// @ts-expect-error node:fs used in Vitest only
import fs from "node:fs"
// @ts-expect-error node:path used in Vitest only
import path from "node:path"
import * as THREE from "three"
import { describe, expect, it } from "vitest"
import {
  DOUGLAS_BUS_KERB_OFFSET,
  DOUGLAS_SHOT,
  DOUGLAS_SIDEWALK_TOP_Y,
  DOUGLAS_TARGET_HALF_WIDTH,
  adjustDouglasBusKerbLane,
  computeDouglasSidewalkSpans,
  createDouglasSidewalks,
  type MapStreetLike,
} from "../src/world/douglasSidewalks"

describe("widened Douglas Street sidewalks", () => {
  it("generates contiguous sidewalk spans across downtown Douglas blocks without closing intersections", () => {
    const raw = JSON.parse(
      // @ts-expect-error process used in Vitest only
      fs.readFileSync(path.resolve(process.cwd(), "public/map/map_data.json"), "utf8"),
    ) as { streets: MapStreetLike[] }

    const spans = computeDouglasSidewalkSpans(raw.streets)
    expect(spans.length).toBeGreaterThanOrEqual(10)

    const layer = createDouglasSidewalks(raw.streets)
    expect(layer.walkMeshes).toHaveLength(1)
    expect(layer.spanCount).toBe(spans.length)

    // Raycast down at DOUGLAS_SHOT (previously -0.15 m road asphalt) -> now widened sidewalk at y ~ 0.001
    layer.group.updateMatrixWorld()
    const rc = new THREE.Raycaster()
    const raySet = rc as unknown as { set(o: THREE.Vector3, d: THREE.Vector3): void }
    raySet.set(new THREE.Vector3(DOUGLAS_SHOT.x, 5, DOUGLAS_SHOT.z), new THREE.Vector3(0, -1, 0))
    const hit = rc.intersectObject(layer.walkMeshes[0], false)
    expect(hit.length).toBeGreaterThan(0)
    expect(5 - hit[0].distance).toBeCloseTo(DOUGLAS_SIDEWALK_TOP_Y, 2)

    // Cross-street intersections must stay clear of widened sidewalk geometry
    for (const [ix, iz] of [
      [212.17, -3.84], // Fisgard & Douglas
      [211.16, 150.86], // Pandora & Douglas
      [195.76, 241.92], // Yates / Johnson & Douglas
    ] as [number, number][]) {
      raySet.set(new THREE.Vector3(ix, 5, iz), new THREE.Vector3(0, -1, 0))
      expect(rc.intersectObject(layer.walkMeshes[0], false).length, `${ix},${iz}`).toBe(0)
    }

    // Check widened sidewalk width adds > 3 m compared to target half-width
    const first = spans[0]
    const widthAdded = Math.hypot(
      first.outer[0][0] - first.inner[0][0],
      first.outer[0][1] - first.inner[0][1],
    )
    expect(widthAdded).toBeGreaterThan(3.0)
    expect(DOUGLAS_TARGET_HALF_WIDTH).toBe(7.4)
  })

  it("pulls the downtown Douglas Street bus kerb lane cleanly inside the new kerb", () => {
    const centre: [number, number][] = [
      [211.0, 100.0],
      [211.0, -50.0],
    ]
    const kerb: [number, number][] = [
      [220.8, 50.0], // 9.8 m east of centre
      [201.1, -25.0], // 9.9 m west of centre
      [-578.0, -2675.0], // Uptown (outside downtown Douglas corridor, must remain unchanged)
    ]
    const adjusted = adjustDouglasBusKerbLane(centre, kerb)
    expect(adjusted[0][0]).toBeCloseTo(211.0 + DOUGLAS_BUS_KERB_OFFSET, 3)
    expect(adjusted[1][0]).toBeCloseTo(211.0 - DOUGLAS_BUS_KERB_OFFSET, 3)
    expect(adjusted[2]).toEqual(kerb[2])
  })

  it("handles real map_data.json bus_paths where kerb arrays are denser than centre arrays", () => {
    const raw = JSON.parse(
      // @ts-expect-error process used in Vitest only
      fs.readFileSync(path.resolve(process.cwd(), "public/map/map_data.json"), "utf8"),
    ) as { bus_paths: Array<{ id: string; points: [number, number][]; points_kerb_lane: [number, number][] }> }

    for (const bp of raw.bus_paths) {
      expect(bp.points.length).not.toBe(bp.points_kerb_lane.length)
      const adjusted = adjustDouglasBusKerbLane(bp.points, bp.points_kerb_lane)
      const firstDowntown = adjusted.find(([x, z]) => z >= -380 && z <= 800 && x >= 85 && x <= 240)
      expect(firstDowntown, bp.id).toBeTruthy()
      let best = Infinity
      for (let i = 1; i < bp.points.length; i++) {
        const [ax, az] = bp.points[i - 1]
        const [bx, bz] = bp.points[i]
        const vx = bx - ax
        const vz = bz - az
        const l2 = vx * vx + vz * vz || 1e-9
        const t = Math.max(0, Math.min(1, ((firstDowntown![0] - ax) * vx + (firstDowntown![1] - az) * vz) / l2))
        best = Math.min(best, Math.hypot(firstDowntown![0] - (ax + t * vx), firstDowntown![1] - (az + t * vz)))
      }
      expect(best, bp.id).toBeLessThanOrEqual(DOUGLAS_BUS_KERB_OFFSET + 0.05)
    }
  })
})
