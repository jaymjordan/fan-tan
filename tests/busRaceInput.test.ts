import { describe, expect, it } from "vitest"
import {
  busRaceControlsHint,
  emptyBusRaceTouch,
  mergeBusRaceInput,
  wantsTouchRaceControls,
} from "../src/minigames/busRaceInput"

describe("Douglas Bus Race input", () => {
  it("shows touch controls on coarse or small touch viewports", () => {
    expect(wantsTouchRaceControls({ coarse: true, maxTouchPoints: 0, width: 1200 })).toBe(true)
    expect(wantsTouchRaceControls({ coarse: false, maxTouchPoints: 5, width: 390 })).toBe(true)
    expect(wantsTouchRaceControls({ coarse: false, maxTouchPoints: 0, width: 1280 })).toBe(false)
  })

  it("uses a touch hint on phones and a keyboard hint on desktop", () => {
    expect(busRaceControlsHint(true)).toMatch(/Gas/)
    expect(busRaceControlsHint(true)).not.toMatch(/W\/Up/)
    expect(busRaceControlsHint(false)).toMatch(/W\/Up gas/)
  })

  it("lets steering, gas, boost, and auto-gas combine cleanly", () => {
    const touch = emptyBusRaceTouch()
    touch.left = true
    touch.gas = true
    touch.boost = true
    const drive = mergeBusRaceInput(new Set<string>(), touch)
    expect(drive.left).toBe(true)
    expect(drive.accel).toBe(true)
    expect(drive.boost).toBe(true)

    touch.autoGas = true
    touch.gas = false
    touch.brake = true
    const braking = mergeBusRaceInput(["KeyD"], touch)
    expect(braking.accel).toBe(false)
    expect(braking.brake).toBe(true)
    expect(braking.right).toBe(true)
  })

  it("keeps keyboard driving working when no touch buttons are held", () => {
    const drive = mergeBusRaceInput(["KeyW", "ArrowLeft", "Space"], emptyBusRaceTouch())
    expect(drive.accel).toBe(true)
    expect(drive.left).toBe(true)
    expect(drive.boost).toBe(true)
    expect(drive.brake).toBe(false)
  })
})
