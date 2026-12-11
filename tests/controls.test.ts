import { afterEach, describe, expect, it, vi } from "vitest"
import {
  cameraAxes,
  computeHeelTarget,
  CONTROL_FEELS,
  dogGaitForSpeed,
  easeVelocity,
  heroTimeScaleForSpeed,
  initialCameraDistance,
  JOG_SPEED,
  loadControlFeel,
  nextControlFeel,
  RUN_SPEED,
  shouldFollowCamera,
  stepSpring2D,
  storeControlFeel,
  WALK_SPEED,
} from "../src/game/controls"

afterEach(() => vi.unstubAllGlobals())

describe("control feel", () => {
  it("defaults to jog (4.2 m/s), persists a choice on this device, and cycles three speeds", () => {
    const data = new Map<string, string>()
    vi.stubGlobal("localStorage", { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value) })
    expect(loadControlFeel()).toBe("standard")
    expect(CONTROL_FEELS.gentle.speed).toBe(WALK_SPEED)
    expect(CONTROL_FEELS.standard.speed).toBe(JOG_SPEED)
    expect(RUN_SPEED).toBe(6.5)
    storeControlFeel(nextControlFeel("standard"))
    expect(loadControlFeel()).toBe("fast")
    expect(nextControlFeel("fast")).toBe("gentle")
    expect(nextControlFeel("gentle")).toBe("standard")
    expect(CONTROL_FEELS.gentle.speed).toBeLessThan(CONTROL_FEELS.standard.speed)
    expect(CONTROL_FEELS.gentle.look).toBeLessThan(CONTROL_FEELS.standard.look)
  })

  it("accelerates and brakes without a frame-rate jump", () => {
    const once = easeVelocity(0, 3, 1 / 30, 6)
    const twice = easeVelocity(easeVelocity(0, 3, 1 / 60, 6), 3, 1 / 60, 6)
    expect(once).toBeCloseTo(twice, 8)
    expect(once).toBeGreaterThan(0)
    expect(once).toBeLessThan(3)
    expect(easeVelocity(once, 0, 1 / 30, 10)).toBeLessThan(once)
  })

  it("keeps camera-relative side and backward movement straight", () => {
    expect(shouldFollowCamera(0, 1, true, false, 0)).toBe(false)
    expect(shouldFollowCamera(-1, 0, true, false, 0)).toBe(false)
    expect(shouldFollowCamera(0.7, 0.7, true, false, 0)).toBe(false)
    expect(shouldFollowCamera(1, 0, true, false, 0)).toBe(true)
    expect(shouldFollowCamera(0, 0, false, false, 0)).toBe(true)
    expect(shouldFollowCamera(1, 0, true, true, 0)).toBe(false)
    expect(shouldFollowCamera(1, 0, true, false, 0.2)).toBe(false)
  })

  it("starts closer on a narrow play area", () => {
    expect(initialCameraDistance(390)).toBe(7.5)
    expect(initialCameraDistance(820)).toBe(9.5)
  })

  it("maps camera-relative right to screen right (forward x up)", () => {
    const south = cameraAxes(Math.PI)
    expect(south.lookX).toBeCloseTo(0)
    expect(south.lookZ).toBeCloseTo(1)
    expect(south.rightX).toBeCloseTo(-1)
    expect(south.rightZ).toBeCloseTo(0)

    const north = cameraAxes(0)
    expect(north.lookZ).toBeCloseTo(-1)
    expect(north.rightX).toBeCloseTo(1)
  })

  it("maps hero and dog ground speed to gait clip and timeScale", () => {
    expect(heroTimeScaleForSpeed(0)).toBe(1)
    expect(heroTimeScaleForSpeed(1.5, 1.5)).toBeCloseTo(1.0)
    expect(heroTimeScaleForSpeed(3.0, 1.5)).toBeCloseTo(2.0)

    // Dog with walk + trot + run
    expect(dogGaitForSpeed(0.05, true, true).clip).toBe("idle")
    expect(dogGaitForSpeed(1.4, true, true).clip).toBe("walk")
    expect(dogGaitForSpeed(2.9, true, true).clip).toBe("trot")
    expect(dogGaitForSpeed(4.8, true, true).clip).toBe("run")

    // Single walk clip clamps timeScale between 0.6 and 2.2
    const slowWalk = dogGaitForSpeed(0.3, false, false)
    expect(slowWalk.clip).toBe("walk")
    expect(slowWalk.timeScale).toBe(0.6)
    const fastWalk = dogGaitForSpeed(6.5, false, false)
    expect(fastWalk.clip).toBe("walk")
    expect(fastWalk.timeScale).toBe(2.2)
  })

  it("computes right-side heel target with blocked fallback and smooth spring", () => {
    // Facing +Z (yaw = 0): forward = (0, 1), right = (-1, 0)
    const open = computeHeelTarget(10, 20, 0, () => false)
    expect(open.mode).toBe("heel")
    expect(open.x).toBeCloseTo(10 - 0.65, 5)
    expect(open.z).toBeCloseTo(20 - 0.15, 5)

    // Block the right-side heel spot -> falls behind (-Z)
    const blockedHeel = computeHeelTarget(10, 20, 0, (x) => x < 9.5)
    expect(blockedHeel.mode).toBe("behind")
    expect(blockedHeel.x).toBeCloseTo(10, 5)
    expect(blockedHeel.z).toBeCloseTo(20 - 0.85, 5)

    // Critically-damped spring moves monotonically toward target without overshoot
    const s1 = stepSpring2D(0, 0, 0, 0, 2, 0, 9.5, 1 / 60)
    expect(s1.x).toBeGreaterThan(0)
    expect(s1.x).toBeLessThan(2)
  })
})
