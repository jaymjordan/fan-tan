import { describe, expect, it } from "vitest"
import { buildHomeDetailExcludes, testBox3DBlocked, type Box3D, type HomeMeta } from "../src/world/home"

describe("home 3D colliders & detail exclusions", () => {
  it("blocks only within [yMin - 0.3, yMax) so upper overhang and ground floor stay independent", () => {
    const boxes3d: Box3D[] = [
      [-23.5, -171.0, 0.5, 0.5, 0, 0, 2.4, "ground_sofa"],
      [-23.5, -171.0, 0.5, 0.5, 0, 2.9, 5.8, "upper_bed"],
      [-26.5, -171.5, 0.5, 0.5, 0, 2.9, 3.9, "stairwell_rail_upper"],
    ]

    // Ground floor (feetY = 0): blocked by ground_sofa, not by upper_bed or stairwell_rail_upper
    expect(testBox3DBlocked(-23.5, -171.0, 0, 0.3, boxes3d)).toBe(true)
    expect(testBox3DBlocked(-26.5, -171.5, 0, 0.3, boxes3d)).toBe(false)

    // Upper floor (feetY = 2.9): blocked by upper_bed and stairwell_rail_upper, not by ground_sofa
    expect(testBox3DBlocked(-23.5, -171.0, 2.9, 0.3, boxes3d)).toBe(true)
    expect(testBox3DBlocked(-26.5, -171.5, 2.9, 0.3, boxes3d)).toBe(true)

    // Unoccupied spot
    expect(testBox3DBlocked(-20.0, -171.0, 0, 0.3, boxes3d)).toBe(false)
  })

  it("builds detail exclusion keys rounded to 2 decimals", () => {
    const meta = {
      excludeInstances: {
        details: [
          ["balcony_glass", -32.67, -159.94, 3.312, "chatham_101"],
          ["balcony_glass", -32.86, -166.82, 3.312, "chatham_101"],
          ["balcony_glass", -33.05, -173.7, 3.312, "chatham_101"],
        ],
      },
    } as unknown as HomeMeta
    const set = buildHomeDetailExcludes(meta)
    expect(set.size).toBe(3)
    expect(set.has("balcony_glass|-32.67|-159.94")).toBe(true)
    expect(set.has("balcony_glass|-32.86|-166.82")).toBe(true)
    expect(set.has("balcony_glass|-33.05|-173.70")).toBe(true)
  })
})
