import { describe, expect, it } from "vitest"
import {
  createPinballState,
  drainPinballEvents,
  launchFromPlunger,
  nudgeTable,
  rotateRollovers,
  sampleRampPoint,
  stepPinball,
} from "../src/minigames/pinball/physics"
import { MAIN_FLIPPERS, PINBALL_TABLES, PLAYFIELD_H, SHOOTER_DIVIDER_X } from "../src/minigames/pinball/tables"

describe("Pinball FX simulation", () => {
  it("initializes all 4 Victoria tables with valid ramps, drop targets, rollovers, and missions", () => {
    expect(PINBALL_TABLES).toHaveLength(4)
    for (const table of PINBALL_TABLES) {
      const state = createPinballState(table)
      expect(state.balls).toHaveLength(1)
      expect(state.balls[0].inShooter).toBe(true)
      expect(table.ramps).toHaveLength(2)
      expect(table.rollovers).toHaveLength(3)
      expect(table.dropTargets.length).toBeGreaterThanOrEqual(6)
      expect(table.missions.length).toBeGreaterThanOrEqual(3)
      expect(sampleRampPoint(table.ramps[0], 0.5).zH).toBeGreaterThan(0.5)
    }
  })

  it("launches from plunger past the top arch and out of the shooter lane", () => {
    const state = createPinballState(PINBALL_TABLES[0])
    expect(launchFromPlunger(state, 0.9)).toBe(true)
    let exitedShooter = false
    for (let i = 0; i < 240; i++) {
      stepPinball(state, 1 / 60)
      if (state.balls[0] && !state.balls[0].inShooter && state.balls[0].x < SHOOTER_DIVIDER_X) {
        exitedShooter = true
        break
      }
    }
    expect(exitedShooter).toBe(true)
    expect(state.skillShotTimer).toBeGreaterThan(0)
  })

  it("supports flipper lane-change rollover shifting and advances bonus multiplier when all 3 are lit", () => {
    const state = createPinballState(PINBALL_TABLES[0])
    state.rolloverLit = [true, false, false]
    rotateRollovers(state, 1)
    expect(state.rolloverLit).toEqual([false, true, false])
    rotateRollovers(state, -1)
    expect(state.rolloverLit).toEqual([true, false, false])

    // Light the last remaining lane via ball contact
    state.rolloverLit = [true, true, false]
    const ball = state.balls[0]
    ball.inShooter = false
    ball.x = PINBALL_TABLES[0].rollovers[2].x
    ball.y = PINBALL_TABLES[0].rollovers[2].y
    ball.vx = 0
    ball.vy = 20
    stepPinball(state, 1 / 60)
    expect(state.bonusMult).toBe(2)
    expect(state.rolloverLit).toEqual([false, false, false])
  })

  it("awards a Skill Shot when hitting the flashing rollover lane right after launch", () => {
    const state = createPinballState(PINBALL_TABLES[0])
    state.skillShotTimer = 3.0
    state.skillShotLane = 1
    const ball = state.balls[0]
    ball.inShooter = false
    ball.x = PINBALL_TABLES[0].rollovers[1].x
    ball.y = PINBALL_TABLES[0].rollovers[1].y
    ball.vx = 0
    ball.vy = 20
    stepPinball(state, 1 / 60)
    const events = drainPinballEvents(state)
    expect(events.some((e) => e.type === "skillShot")).toBe(true)
    expect(state.score).toBeGreaterThanOrEqual(26000)
  })

  it("clears a 3-bank of drop targets, resets the bank, and lights kickback and lock", () => {
    const table = PINBALL_TABLES[0]
    const state = createPinballState(table)
    state.kickbackLit = false
    state.lockLit = false
    state.dropDown = [true, true, false, false, false, false]
    const tg = table.dropTargets[2]
    const ball = state.balls[0]
    ball.inShooter = false
    ball.x = tg.x + tg.w + 4
    ball.y = tg.y + tg.h * 0.5
    ball.vx = -240
    ball.vy = 0
    stepPinball(state, 1 / 60)
    const events = drainPinballEvents(state)
    expect(events.some((e) => e.type === "bankClear" && e.bank === "left")).toBe(true)
    expect(state.dropDown.slice(0, 3)).toEqual([false, false, false])
    expect(state.kickbackLit).toBe(true)
    expect(state.lockLit).toBe(true)
  })

  it("elevates a ball along a ramp spline and exits with combo score", () => {
    const table = PINBALL_TABLES[0]
    const state = createPinballState(table)
    const ramp = table.ramps[0]
    const ball = state.balls[0]
    ball.inShooter = false
    ball.x = ramp.entryX
    ball.y = ramp.entryY
    ball.vx = 0
    ball.vy = -420
    stepPinball(state, 1 / 60)
    expect(ball.onRampId).toBe(ramp.id)

    let peakZ = 0
    let exited = false
    for (let i = 0; i < 180; i++) {
      stepPinball(state, 1 / 60)
      peakZ = Math.max(peakZ, ball.zH)
      if (!ball.onRampId) {
        exited = true
        break
      }
    }
    expect(peakZ).toBeGreaterThan(0.8)
    expect(exited).toBe(true)
    expect(state.comboCount).toBe(1)
    expect(state.score).toBeGreaterThanOrEqual(10000)
  })

  it("locks balls in the scoop and triggers 3-ball Multiball on the third lock", () => {
    const table = PINBALL_TABLES[0]
    const state = createPinballState(table)
    state.lockedBalls = 2
    state.lockLit = true
    const ball = state.balls[0]
    ball.inShooter = false
    ball.x = table.lockScoop.x
    ball.y = table.lockScoop.y
    ball.vx = 0
    ball.vy = 100
    for (let i = 0; i < 60; i++) {
      stepPinball(state, 1 / 60)
      if (state.multiballActive) break
    }
    expect(state.multiballActive).toBe(true)
    expect(state.balls).toHaveLength(3)
    expect(state.jackpotLit).toBe(true)
    expect(state.ballSaveTimer).toBeGreaterThan(5)
  })

  it("saves a drained ball while Ball Save timer is active", () => {
    const state = createPinballState(PINBALL_TABLES[0])
    state.ballSaveTimer = 5
    const ball = state.balls[0]
    ball.inShooter = false
    ball.x = 183
    ball.y = PLAYFIELD_H + 10
    ball.vy = 500
    stepPinball(state, 1 / 60)
    const events = drainPinballEvents(state)
    expect(events.some((e) => e.type === "ballSave")).toBe(true)
    expect(state.ballsLeft).toBe(3)
    expect(state.balls).toHaveLength(1)
  })

  it("locks out flippers after 3 rapid nudge tilt warnings", () => {
    const state = createPinballState(PINBALL_TABLES[0])
    state.balls[0].inShooter = false
    state.balls[0].x = 180
    state.balls[0].y = 300
    nudgeTable(state, "left")
    state.tiltCooldown = 0
    nudgeTable(state, "right")
    state.tiltCooldown = 0
    nudgeTable(state, "up")
    expect(state.tilted).toBe(true)
    state.leftHeld = true
    stepPinball(state, 1 / 60)
    expect(state.leftAngle).toBeCloseTo(MAIN_FLIPPERS.left.restAng, 3)
  })
})
