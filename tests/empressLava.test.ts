import { describe, expect, it } from "vitest"
import {
  createParlourPlayer,
  generateEmpressParlour,
  LAVA_SCRAMBLE_SEC,
  lavaStateAt,
  sortLavaStandings,
  stepParlourItems,
  stepParlourPlayer,
} from "../src/minigames/empressLavaLogic"

describe("Empress Parlour: The Floor Is Lava", () => {
  it("generates all 5 escalating Victorian furniture tiers and golden teacups", () => {
    const { items, teacups } = generateEmpressParlour(77)
    const kinds = new Set(items.map((i) => i.kind))
    for (const k of ["ottoman", "sofa", "armchair", "trolley", "table", "piano", "mantel", "balcony", "chandelier"] as const) {
      expect(kinds.has(k), `missing ${k}`).toBe(true)
    }
    expect(teacups.length).toBeGreaterThanOrEqual(3)
    expect(items.some((i) => i.crumbling)).toBe(true)
    expect(items.some((i) => i.swaySpeed > 0)).toBe(true)
  })

  it("gives a 6-second scramble countdown then rises through 5 waves", () => {
    const start = lavaStateAt(0)
    expect(start.wave).toBe(0)
    expect(start.scrambleLeft).toBe(6)
    expect(start.lavaY).toBeLessThan(0)

    const w1 = lavaStateAt(LAVA_SCRAMBLE_SEC + 4)
    const w3 = lavaStateAt(LAVA_SCRAMBLE_SEC + 30)
    const w5 = lavaStateAt(LAVA_SCRAMBLE_SEC + 58)
    expect(w1.wave).toBe(1)
    expect(w3.wave).toBe(3)
    expect(w5.wave).toBe(5)
    expect(w5.lavaY).toBeGreaterThan(w3.lavaY)
    expect(w3.lavaY).toBeGreaterThan(w1.lavaY)
  })

  it("supports jumping onto furniture, crumbling tea trolleys, teacup boosts, and lava elimination", () => {
    const { items, teacups } = generateEmpressParlour(42)
    const trolley = items.find((i) => i.kind === "trolley")!
    const cup = teacups[0]
    const p = createParlourPlayer(trolley.x, trolley.z)
    p.y = trolley.topY + 0.05
    p.vy = -3.0

    stepParlourPlayer(p, { moveX: 0, moveZ: 0, jumpPressed: false }, items, teacups, -0.35, 2.0, 0.02)
    expect(p.grounded).toBe(true)
    expect(p.y).toBeCloseTo(trolley.topY, 3)
    expect(trolley.shakeTimer).toBeGreaterThan(0)

    stepParlourItems(items, 1.5, 3.5)
    expect(trolley.collapsed).toBe(true)

    // Pick up golden teacup boost
    p.x = cup.x
    p.z = cup.z
    p.y = cup.y - 0.4
    p.vy = 0
    const cupHit = stepParlourPlayer(p, { moveX: 0, moveZ: 0, jumpPressed: false }, items, teacups, -0.35, 4.0, 0.02)
    expect(cupHit.pickedTeacup).toBe(true)
    expect(p.boostUntil).toBeGreaterThan(10)

    // Contact with wave lava eliminates player
    p.y = 0.0
    p.vy = -1.0
    const hitLava = stepParlourPlayer(p, { moveX: 0, moveZ: 0, jumpPressed: false }, items, teacups, 0.5, LAVA_SCRAMBLE_SEC + 5, 0.02)
    expect(hitLava.justEliminated).toBe(true)
    expect(p.alive).toBe(false)
  })

  it("ranks living survivors ahead of melted players, then highest score", () => {
    const sorted = sortLavaStandings([
      { id: "out", name: "Duane", colour: "#7ec8e3", alive: false, score: 900, survivalSec: 25, heightY: 0 },
      { id: "low", name: "Scott", colour: "#9ad1a6", alive: true, score: 420, survivalSec: 28, heightY: 1.38 },
      { id: "top", name: "Jupiter", colour: "#f4d06f", alive: true, score: 650, survivalSec: 28, heightY: 2.65 },
    ])
    expect(sorted.map((s) => s.id)).toEqual(["top", "low", "out"])
  })
})
