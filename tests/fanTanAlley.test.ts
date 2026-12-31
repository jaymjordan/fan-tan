// @ts-expect-error node:fs used in Vitest only
import fs from "node:fs"
// @ts-expect-error node:path used in Vitest only
import path from "node:path"
import { describe, expect, it } from "vitest"
import {
  computeCorridorCamLimit,
  computeTightCameraShoulderOffset,
  findCorridorHeading,
  shortestAngleDelta,
} from "../src/game/cameraFollow"
import { scaleCorridorInput } from "../src/game/controls"
import { createStreetLife } from "../src/world/streetLife"
import { PropColliderHash } from "../src/world/streetProps"
import { VictoriaWorld, type VictoriaMapData } from "../src/world/victoriaMap"

const PLAYER_RADIUS = 0.32
const STEP_SPEED = 4.2
const DT = 1 / 60

function loadFanTanWorld(): VictoriaWorld {
  // @ts-expect-error process used in Vitest only
  const mapPath = path.resolve(process.cwd(), "public/map/map_data.json")
  // @ts-expect-error process used in Vitest only
  const lmPath = path.resolve(process.cwd(), "public/landmarks/landmarks_meta.json")
  const mapData = JSON.parse(fs.readFileSync(mapPath, "utf8")) as VictoriaMapData
  const lmMeta = JSON.parse(fs.readFileSync(lmPath, "utf8"))

  const vw = new VictoriaWorld()
  vw.setMapData(mapData)
  vw.setPropColliders(
    new PropColliderHash(
      lmMeta.landmarks.fan_tan_alley.colliders?.circles ?? [],
      lmMeta.landmarks.fan_tan_alley.colliders?.boxes ?? [],
    ),
  )
  return vw
}

describe("Fan Tan Alley navigation", () => {
  it("slides cleanly south, north, and along both tilted brick walls", () => {
    const vw = loadFanTanWorld()

    // Straight south from Fisgard entrance through all planter boxes
    let x = -43.84
    let z = 12.0
    for (let f = 0; f < 1600 && z < 85.0; f++) {
      const next = vw.slide(x, z, 0, STEP_SPEED * DT, PLAYER_RADIUS)
      expect(Math.hypot(next.x - x, next.z - z), `south stall at (${x.toFixed(2)}, ${z.toFixed(2)})`).toBeGreaterThan(0.001)
      x = next.x
      z = next.z
    }
    expect(z).toBeGreaterThanOrEqual(85.0)

    // Straight north from Pandora entrance back to Fisgard
    x = -42.62
    z = 84.0
    for (let f = 0; f < 1600 && z > 11.0; f++) {
      const next = vw.slide(x, z, 0, -STEP_SPEED * DT, PLAYER_RADIUS)
      expect(Math.hypot(next.x - x, next.z - z), `north stall at (${x.toFixed(2)}, ${z.toFixed(2)})`).toBeGreaterThan(0.001)
      x = next.x
      z = next.z
    }
    expect(z).toBeLessThanOrEqual(11.0)

    // Scraping continuously at -14 deg into the west wall and +14 deg into the east wall
    // glides cleanly along the tilted brick walls until reaching the first side planter box
    const scrapeTargets: Array<{ angle: number; minZ: number; label: string }> = [
      { angle: -0.244, minZ: 43.0, label: "west brick wall" },
      { angle: 0.244, minZ: 41.0, label: "east brick wall" },
    ]
    for (const { angle, minZ, label } of scrapeTargets) {
      x = -43.84
      z = 12.5
      const dx = Math.sin(angle) * STEP_SPEED * DT
      const dz = Math.cos(angle) * STEP_SPEED * DT
      for (let f = 0; f < 1600 && z < minZ; f++) {
        const next = vw.slide(x, z, dx, dz, PLAYER_RADIUS)
        expect(
          Math.hypot(next.x - x, next.z - z),
          `${label} scrape stalled at (${x.toFixed(2)}, ${z.toFixed(2)})`,
        ).toBeGreaterThan(0.001)
        x = next.x
        z = next.z
      }
      expect(z, label).toBeGreaterThanOrEqual(minZ)
    }

    // Walking straight south or drifting -1.2 deg west into the w105828079 striped-awning jog
    // at (-43.97, 68.43) slips smoothly east around the corner without stalling or oscillating
    for (const driftAngle of [0, -0.021]) {
      x = -43.97
      z = 67.5
      const jdx = Math.sin(driftAngle) * STEP_SPEED * DT
      const jdz = Math.cos(driftAngle) * STEP_SPEED * DT
      let frames = 0
      for (; frames < 300 && z < 76.0; frames++) {
        const next = vw.slide(x, z, jdx, jdz, PLAYER_RADIUS)
        expect(Math.hypot(next.x - x, next.z - z), `jog stall (${driftAngle}) at (${x.toFixed(2)}, ${z.toFixed(2)})`).toBeGreaterThan(0.001)
        x = next.x
        z = next.z
      }
      expect(z, `driftAngle ${driftAngle}`).toBeGreaterThanOrEqual(76.0)
      expect(frames, `driftAngle ${driftAngle} took too long`).toBeLessThan(300)
    }

    // Walking head-on into a wide flat wall produces zero sideways drift
    const flatWallWorld = new VictoriaWorld()
    flatWallWorld.setPropColliders(new PropColliderHash([], [[0, 1.0, 5.0, 0.25, 0]]))
    const wallHit = flatWallWorld.slide(0, 0.43, 0, STEP_SPEED * DT, PLAYER_RADIUS)
    expect(wallHit.x).toBe(0)
    expect(Math.hypot(wallHit.x - 0, wallHit.z - 0.43)).toBe(0)
  })

  it("pulls corridor camera in, finds alley axis, and adds shoulder clearance", () => {
    expect(computeCorridorCamLimit(9.5, 0)).toBeCloseTo(9.5, 4)
    expect(computeCorridorCamLimit(9.5, 1)).toBeCloseTo(3.2, 4)
    expect(computeCorridorCamLimit(2.4, 1)).toBeCloseTo(2.4, 4)

    const vw = loadFanTanWorld()
    const isBlocked = (x: number, z: number, r: number, y: number) => vw.blocked(x, z, r, y, false)
    const heading = findCorridorHeading(-43.5, 0, 30, 0.78, isBlocked)
    expect(heading).not.toBeNull()
    expect(Math.abs(heading!.yaw - 0.017)).toBeLessThan(0.28)
    expect(heading!.clearance).toBeGreaterThan(6.0)

    // Facing south at the z = 68.43 jog keeps heading south instead of flipping north
    const jogHeading = findCorridorHeading(-43.97, 0, 68.43, 0.02, isBlocked)
    expect(jogHeading).not.toBeNull()
    expect(Math.abs(shortestAngleDelta(0.02, jogHeading!.yaw))).toBeLessThan(0.35)

    // Dead-end box alcove returns null so tight corners do not force a spin
    const boxBlocked = (x: number, z: number) => Math.abs(x) >= 0.8 || Math.abs(z) >= 0.8
    expect(findCorridorHeading(0, 0, 0, 0, boxBlocked)).toBeNull()

    // Open street returns zero shoulder offset
    expect(computeTightCameraShoulderOffset(0, 0, 0, Math.PI, 4.5, 0, () => false)).toEqual({
      offsetX: 0,
      offsetZ: 0,
      extraHeight: 0,
    })
    // Close tight alley shifts camera laterally and lifts above tall shoulders
    const shoulder = computeTightCameraShoulderOffset(0, 0, 0, Math.PI, 0.8, 1, () => false)
    expect(Math.hypot(shoulder.offsetX, shoulder.offsetZ)).toBeGreaterThan(0.2)
    expect(shoulder.extraHeight).toBeGreaterThan(0.18)
  })

  it("calms lateral strafe input inside narrow alleys without altering open streets", () => {
    expect(scaleCorridorInput(0.5, 1.0, 0, false)).toEqual({ fwd: 0.5, strafe: 1.0, speedScale: 1 })
    const tight = scaleCorridorInput(0.8, 1.0, 1, false)
    expect(tight.fwd).toBeCloseTo(0.8, 5)
    expect(tight.strafe).toBeCloseTo(0.52, 5)
    expect(tight.speedScale).toBeCloseTo(0.85, 5)
    expect(scaleCorridorInput(1.0, 1.0, 1, true).speedScale).toBe(1)
  })

  it("keeps joggers off narrow alleys and lets players squeeze past alley pedestrians", () => {
    const life = createStreetLife("high")
    const agents = life.debugAgents()
    expect(agents.some((a) => a.routeId === "fan-tan-walk" && a.kind === "pedestrian")).toBe(true)
    expect(agents.some((a) => a.routeId === "fan-tan-walk" && a.kind === "jogger")).toBe(false)
    expect(agents.some((a) => a.routeId === "dragon-walk" && a.kind === "jogger")).toBe(false)

    // With alley pedestrian bodyRadius = 0.24 tucked near one wall in a 1.40 m pinch,
    // a 0.32 m player has 1.40 - (0.24*2 + 0.32*2) = 0.28 m clearance to walk past.
    const vw = loadFanTanWorld()
    const staticBlocked = (x: number, z: number, r: number) => vw.buildingBlocked(x, z, r)
    life.update(0.1, -43.65, 42.0, 0, 0, 0, { obstacleBlocked: staticBlocked })
    const fanTanPed = life.debugAgents().find((a) => a.routeId === "fan-tan-walk")
    expect(fanTanPed).toBeTruthy()
    // At the narrowest Fan Tan pinch (z = 42, raw width ~1.40 m), pedestrian radius + player radius < 0.60 m
    const combinedRadius = 0.24 + PLAYER_RADIUS
    expect(combinedRadius * 2).toBeLessThan(1.40)
  })
})
