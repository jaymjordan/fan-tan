import { describe, expect, it } from "vitest"
import { PropColliderHash } from "../src/world/streetProps"

describe("street props spatial hash colliders", () => {
  it("tests nearby circle and oriented box colliders accurately", () => {
    const hash = new PropColliderHash(
      [[10, 20, 0.35]],
      [[30, 40, 1.0, 0.5, Math.PI / 4]],
    )

    // Circle collider (trunk at 10,20 r=0.35 + player r=0.3)
    expect(hash.blocked(10.2, 20.1, 0.3)).toBe(true)
    expect(hash.blocked(11.0, 20.0, 0.3)).toBe(false)

    // Oriented box collider (bench/car at 30,40 rotated 45 deg)
    expect(hash.blocked(30.3, 40.3, 0.3)).toBe(true)
    expect(hash.blocked(32.5, 42.5, 0.3)).toBe(false)
  })
})
