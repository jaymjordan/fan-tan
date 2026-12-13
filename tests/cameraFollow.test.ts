import { describe, expect, it } from "vitest"
import {
  computeCameraTightness,
  computeFollowCameraPose,
  probeCameraDistance,
  shortestAngleDelta,
} from "../src/game/cameraFollow"

describe("cameraFollow helpers", () => {
  it("probes close walls from 0.45 m with 0.18 m standoff and 0.55 m floor", () => {
    // Wall starts at z = -1.0 behind hero at origin looking +Z (behind angle = PI -> -Z)
    const isBlocked = (_x: number, z: number, r: number) => z - r <= -1.0
    const safe = probeCameraDistance(0, 0, 0, Math.PI, 4.8, isBlocked)
    expect(safe).toBeGreaterThanOrEqual(0.55)
    expect(safe).toBeLessThan(0.75)

    // Wall right against hero's back clamps cleanly to 0.55 m
    const tightWall = (_x: number, z: number) => z <= -0.3
    expect(probeCameraDistance(0, 0, 0, Math.PI, 4.8, tightWall)).toBe(0.55)

    // Open street returns full maxDist
    expect(probeCameraDistance(0, 0, 0, Math.PI, 4.8, () => false)).toBe(4.8)
  })

  it("detects narrow alleys and doorways via rear distance and side clearance", () => {
    expect(computeCameraTightness(0, 0, 0, 0, 4.8, () => false)).toBe(0)

    // Narrow alley: both sides blocked within 1.35 m even with clear rear view
    const alleyBlocked = (x: number) => Math.abs(x) >= 1.0
    expect(computeCameraTightness(0, 0, 0, 0, 4.8, alleyBlocked)).toBe(1)

    // One-sided doorway wall raises tightness partway
    const oneWall = (x: number) => x >= 1.0
    expect(computeCameraTightness(0, 0, 0, 0, 4.8, oneWall)).toBeCloseTo(0.5, 4)

    // Cramped rear distance < 1.2 m gives full tightness
    expect(computeCameraTightness(0, 0, 0, 0, 0.8, () => false)).toBe(1)
  })

  it("lowers camera and looks forward down the path when tight", () => {
    const open = computeFollowCameraPose(0, 5.0, 0, false)
    const tight = computeFollowCameraPose(0, 0.8, 1, false)
    expect(tight.cameraHeight).toBeCloseTo(1.42, 4)
    expect(tight.cameraHeight).toBeLessThan(open.cameraHeight)
    expect(tight.lookDistance).toBeCloseTo(3.2, 4)
    expect(tight.lookHeight).toBeCloseTo(1.48, 4)

    // Harbour shot override keeps elevated lookHeight
    const harbour = computeFollowCameraPose(0, 0.8, 1, true)
    expect(harbour.lookHeight).toBeCloseTo(2.05, 4)
  })

  it("computes shortest signed angle delta across +/-PI wraparound", () => {
    expect(shortestAngleDelta(Math.PI - 0.1, -Math.PI + 0.1)).toBeCloseTo(0.2, 5)
    expect(shortestAngleDelta(-Math.PI + 0.1, Math.PI - 0.1)).toBeCloseTo(-0.2, 5)
  })
})
