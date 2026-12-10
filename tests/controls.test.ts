import { afterEach, describe, expect, it, vi } from "vitest"
import { cameraAxes, CONTROL_FEELS, easeVelocity, initialCameraDistance, loadControlFeel, nextControlFeel, shouldFollowCamera, storeControlFeel } from "../src/game/controls"

afterEach(() => vi.unstubAllGlobals())

describe("control feel", () => {
  it("starts gentle, persists a choice on this device, and cycles three speeds", () => {
    const data = new Map<string, string>()
    vi.stubGlobal("localStorage", { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value) })
    expect(loadControlFeel()).toBe("gentle")
    storeControlFeel(nextControlFeel("gentle"))
    expect(loadControlFeel()).toBe("standard")
    expect(nextControlFeel("standard")).toBe("fast")
    expect(nextControlFeel("fast")).toBe("gentle")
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
})
