import { describe, expect, it } from "vitest"
import { controlFrom, movementStrength } from "../src/game/input"

describe("keyboard", () => {
  it("treats physical WASD, letters, and arrows as movement", () => {
    expect(controlFrom("KeyW", "w")).toBe("w")
    expect(controlFrom("KeyW", "W")).toBe("w")
    expect(controlFrom("ArrowUp", "ArrowUp")).toBe("w")
    expect(controlFrom("ArrowLeft", "ArrowLeft")).toBe("a")
    expect(controlFrom("KeyS", "s")).toBe("s")
    expect(controlFrom("KeyD", "d")).toBe("d")
    expect(controlFrom("KeyZ", "w")).toBe("w")
    expect(controlFrom("KeyW", "z")).toBe("w")
    expect(controlFrom("Space", " ")).toBe("interact")
    expect(controlFrom("Enter", "Enter")).toBe("interact")
    expect(controlFrom("KeyE", "e")).toBe("interact")
  })
})

describe("analogue movement", () => {
  it("keeps small stick movement slow and keyboard movement full speed", () => {
    expect(movementStrength(0.1)).toBe(0)
    expect(movementStrength(0.34)).toBeCloseTo(0.25)
    expect(movementStrength(1)).toBe(1)
    expect(movementStrength(Math.SQRT2)).toBe(1)
  })
})
