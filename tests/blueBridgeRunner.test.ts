import { describe, expect, it } from "vitest"
import {
  BRIDGE_FINISH_M,
  createRunnerState,
  generateBridgeCourse,
  laneToX,
  obstacleCurrentZ,
  sortBridgeStandings,
  stepBridgeBot,
  stepBridgeRunner,
} from "../src/minigames/blueBridgeLogic"
import {
  BLUE_BRIDGE_CENTRE,
  BLUE_BRIDGE_LENGTH,
  BLUE_BRIDGE_YAW,
  createBlueBridge,
} from "../src/world/blueBridge"

describe("Blue Bridge Dash logic", () => {
  it("generates a deterministic 400 m course with 4 bascule lift zones", () => {
    const a = generateBridgeCourse(42)
    const b = generateBridgeCourse(42)
    expect(a.lengthM).toBe(BRIDGE_FINISH_M)
    expect(a.basculeZones.length).toBe(4)
    expect(a.obstacles.length).toBe(b.obstacles.length)
    expect(a.pickups.length).toBe(b.pickups.length)
    expect(a.obstacles[0].z).toBe(b.obstacles[0].z)
  })

  it("never blocks all 3 lanes simultaneously with barricades", () => {
    const course = generateBridgeCourse(1234)
    const byBucket = new Map<number, Set<string | number>>()
    for (const obs of course.obstacles) {
      if (obs.kind !== "barricade") continue
      const bucket = Math.round(obs.z * 2)
      const set = byBucket.get(bucket) ?? new Set()
      set.add(obs.lane)
      byBucket.set(bucket, set)
    }
    for (const lanes of byBucket.values()) {
      expect(lanes.size).toBeLessThanOrEqual(2)
    }
  })

  it("supports lane switching, jumping, sliding, and bascule ramp launches over water gaps", () => {
    const course = generateBridgeCourse(7)
    const r = createRunnerState("p1", "Jay", "#4d9cd0", false, 0)

    const evLane = stepBridgeRunner(r, { laneDelta: 1, jumpPressed: true }, course, 0.04, 0.04)
    expect(r.lane).toBe(1)
    expect(evLane.jumped).toBe(true)
    expect(r.x).toBeGreaterThan(0)
    expect(r.x).toBeLessThanOrEqual(laneToX(1))

    const evSlide = stepBridgeRunner(r, { slidePressed: true }, course, 0.04, 0.08)
    expect(evSlide.slid).toBe(true)
    expect(r.slidingT).toBeGreaterThan(0)

    // Position runner just before first bascule ramp lip and verify clean launch over gap
    const bz = course.basculeZones[0]
    r.z = bz.gapStartZ - 1.0
    r.y = 1.9
    r.vy = 0
    r.airborneFromRamp = false
    let launched = false
    let splashed = false
    for (let i = 0; i < 40; i++) {
      const ev = stepBridgeRunner(r, {}, course, 0.04, 1 + i * 0.04)
      if (ev.rampLaunched) launched = true
      if (ev.splashed) splashed = true
      if (r.z > bz.gapEndZ + 1) break
    }
    expect(launched).toBe(true)
    expect(splashed).toBe(false)
    expect(r.z).toBeGreaterThan(bz.gapEndZ)
  })

  it("advances cyclists smoothly and completes bot sprints to the finish line", () => {
    const course = generateBridgeCourse(99)
    const cyclist = course.obstacles.find((o) => o.kind === "cyclist")
    if (cyclist) {
      expect(obstacleCurrentZ(cyclist, 4.0)).toBeLessThan(cyclist.z)
    }
    const bot = createRunnerState("bot1", "Scott", "#52c0a5", true, 0)
    for (let i = 0; i < 800 && !bot.finished; i++) {
      stepBridgeBot(bot, course, 0.04, i * 0.04, 0.9)
    }
    expect(bot.finished).toBe(true)
    expect(bot.finishTimeSec).not.toBeNull()
  })

  it("ranks finished runners ahead of active runners by fastest time", () => {
    const sorted = sortBridgeStandings([
      { id: "a", name: "Active Near", colour: "#fff", z: 380, score: 900, finished: false, finishTimeSec: null },
      { id: "b", name: "Slow Finisher", colour: "#fff", z: 400, score: 700, finished: true, finishTimeSec: 28.4 },
      { id: "c", name: "Fast Finisher", colour: "#fff", z: 400, score: 650, finished: true, finishTimeSec: 22.1 },
      { id: "d", name: "Active Far", colour: "#fff", z: 120, score: 300, finished: false, finishTimeSec: null },
    ])
    expect(sorted.map((s) => s.id)).toEqual(["c", "b", "a", "d"])
  })
})

describe("Blue Bridge 3D landmark", () => {
  it("constructs the Johnson Street Blue Bridge at exact Inner Harbour coordinates", () => {
    expect(BLUE_BRIDGE_CENTRE[0]).toBeCloseTo(-334.78, 1)
    expect(BLUE_BRIDGE_CENTRE[1]).toBeCloseTo(114.88, 1)
    expect(BLUE_BRIDGE_LENGTH).toBeGreaterThan(90)
    expect(BLUE_BRIDGE_YAW).toBeGreaterThan(0.18)
    expect(BLUE_BRIDGE_YAW).toBeLessThan(0.22)

    const bridge = createBlueBridge()
    expect((bridge.group as unknown as { name: string }).name).toBe("johnson_street_blue_bridge")
    expect(bridge.group.children.length).toBeGreaterThan(60)
    expect(bridge.nightMats.length).toBe(3)
    expect(bridge.lampPoints.length).toBeGreaterThanOrEqual(8)
  })
})
