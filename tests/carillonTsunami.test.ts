import { describe, expect, it } from "vitest"
import {
  BELL_BOUNCE_MULT,
  createClimberState,
  generateCarillonTower,
  JUMP_VEL,
  sortTsunamiStandings,
  stepClimberPhysics,
  stepPlatforms,
  SUMMIT_Y,
  tsunamiHeightAt,
  wrapAngleDelta,
} from "../src/minigames/carillonLogic"

describe("Carillon Tsunami Climb", () => {
  it("generates a deterministic spiralling tower with jumpable gaps up to 30 m", () => {
    const a = generateCarillonTower(1234)
    const b = generateCarillonTower(1234)
    expect(a.length).toBe(b.length)
    expect(a.length).toBeGreaterThanOrEqual(22)
    expect(a[0].y).toBeCloseTo(0.4, 3)
    expect(a[a.length - 1].y).toBeCloseTo(SUMMIT_Y, 3)

    for (let i = 1; i < a.length; i++) {
      const dy = a[i].y - a[i - 1].y
      const da = Math.abs(wrapAngleDelta(a[i - 1].baseAngle, a[i].baseAngle))
      expect(dy).toBeGreaterThan(0)
      expect(dy).toBeLessThanOrEqual(1.6)
      expect(da).toBeLessThanOrEqual(0.75)
    }
    expect(a.some((p) => p.kind === "bell")).toBe(true)
    expect(a.some((p) => p.kind === "scaffold")).toBe(true)
  })

  it("holds tsunami below floor during 3 s warning then rises steadily", () => {
    expect(tsunamiHeightAt(0)).toBe(-1.2)
    expect(tsunamiHeightAt(2.9)).toBe(-1.2)
    expect(tsunamiHeightAt(8)).toBeGreaterThan(tsunamiHeightAt(4))
    expect(tsunamiHeightAt(20)).toBeGreaterThan(tsunamiHeightAt(8))
    expect(tsunamiHeightAt(999)).toBeLessThan(SUMMIT_Y)
  })

  it("supports coyote jump, double-jump, brass bell bounce, and crumbling scaffolds", () => {
    const platforms = generateCarillonTower(99)
    const bell = {
      id: 999,
      kind: "bell" as const,
      angle: 0,
      baseAngle: 0,
      y: 2.0,
      baseY: 2.0,
      arcHalf: 0.5,
      radiusOffset: 0,
      collapsed: false,
      shakeTimer: 0,
      respawnTimer: 0,
      oscSpeed: 0,
      oscAmp: 0,
      oscPhase: 0,
    }
    const scaffold = {
      ...bell,
      id: 1000,
      kind: "scaffold" as const,
      angle: 2.0,
      baseAngle: 2.0,
    }

    // Jump + double jump
    const c = createClimberState(0)
    stepClimberPhysics(c, { move: 0, jumpPressed: true }, platforms, -1.2, 0.5, 0.02)
    expect(c.vy).toBeGreaterThan(JUMP_VEL * 0.9)
    expect(c.jumpsLeft).toBe(1)
    stepClimberPhysics(c, { move: 0, jumpPressed: true }, platforms, -1.2, 0.52, 0.02)
    expect(c.jumpsLeft).toBe(0)

    // Landing on a brass bell gives harmonic bounce boost
    c.y = 2.05
    c.vy = -4.0
    c.angle = 0
    const bellHit = stepClimberPhysics(c, { move: 0, jumpPressed: false }, [bell], -1.2, 1.0, 0.02)
    expect(bellHit.bouncedBellId).toBe(999)
    expect(c.vy).toBeCloseTo(JUMP_VEL * BELL_BOUNCE_MULT, 3)

    // Landing on a scaffold starts shake timer and collapses after 1.1 s
    c.y = 2.05
    c.vy = -4.0
    c.angle = 2.0
    stepClimberPhysics(c, { move: 0, jumpPressed: false }, [scaffold], -1.2, 1.0, 0.02)
    expect(scaffold.shakeTimer).toBeGreaterThan(0)
    stepPlatforms([scaffold], 1.2, 2.2)
    expect(scaffold.collapsed).toBe(true)
    stepPlatforms([scaffold], 3.1, 5.3)
    expect(scaffold.collapsed).toBe(false)
  })

  it("detects summit finish, tsunami elimination, and sorts standings", () => {
    const c = createClimberState(0)
    c.y = SUMMIT_Y - 0.2
    c.vy = 1.0
    expect(stepClimberPhysics(c, { move: 0, jumpPressed: false }, [], -1.2, 18.4, 0.02).justFinished).toBe(true)
    expect(c.finished).toBe(true)

    const victim = createClimberState(0)
    victim.y = 1.0
    victim.vy = -2.0
    expect(stepClimberPhysics(victim, { move: 0, jumpPressed: false }, [], 5.0, 10.0, 0.02).justSwept).toBe(true)
    expect(victim.alive).toBe(false)

    const sorted = sortTsunamiStandings([
      { id: "v", name: "Scott", colour: "#9ad1a6", y: 1, maxY: 6, alive: false, finished: false, finishedSec: null },
      { id: "live", name: "Paula", colour: "#e8998d", y: 14, maxY: 14, alive: true, finished: false, finishedSec: null },
      { id: "win2", name: "Jay", colour: "#7ec8e3", y: 30, maxY: 30, alive: true, finished: true, finishedSec: 21.5 },
      { id: "win1", name: "Delilah", colour: "#f4d06f", y: 30, maxY: 30, alive: true, finished: true, finishedSec: 17.8 },
    ])
    expect(sorted.map((s) => s.id)).toEqual(["win1", "win2", "live", "v"])
  })
})
