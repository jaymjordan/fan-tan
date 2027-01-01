import { describe, expect, it } from "vitest"
import * as THREE from "three"
import {
  BRIDGE_FINISH_M,
  createRunnerState,
  drawbridgeAngleDeg,
  drawbridgePhase,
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
  buildJohnsonRingRib,
  createBlueBridge,
} from "../src/world/blueBridge"

describe("Blue Bridge Dash logic", () => {
  it("generates a deterministic 400 m course with 4 live rolling-bascule drawbridges", () => {
    const a = generateBridgeCourse(42)
    const b = generateBridgeCourse(42)
    expect(a.lengthM).toBe(BRIDGE_FINISH_M)
    expect(a.basculeZones.length).toBe(4)
    expect(a.obstacles.length).toBe(b.obstacles.length)
    expect(a.pickups.length).toBe(b.pickups.length)
    expect(a.obstacles[0].z).toBe(b.obstacles[0].z)
  })

  it("cycles each drawbridge smoothly through closed, launch, and towering open phases", () => {
    const course = generateBridgeCourse(7)
    const z0 = { ...course.basculeZones[0], cycleSec: 10, phaseOffset: 0 }
    expect(drawbridgeAngleDeg(z0, 0.5)).toBe(0)
    expect(drawbridgePhase(drawbridgeAngleDeg(z0, 0.5))).toBe("closed")

    const launchAng = drawbridgeAngleDeg(z0, 3.2)
    expect(launchAng).toBeGreaterThan(6)
    expect(launchAng).toBeLessThanOrEqual(36)
    expect(drawbridgePhase(launchAng)).toBe("launch")

    const openAng = drawbridgeAngleDeg(z0, 5.5)
    expect(openAng).toBeGreaterThan(55)
    expect(drawbridgePhase(openAng)).toBe("open_high")

    expect(drawbridgeAngleDeg(z0, 9.5)).toBe(0)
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

  it("launches skyward off a rising drawbridge leaf and awards the Drawbridge Leap bonus", () => {
    const course = generateBridgeCourse(7)
    const bz = course.basculeZones[0]
    // Find exact time when bz is in the 6..36 deg rising launch window
    let launchT = 0
    for (let t = 0; t < bz.cycleSec; t += 0.1) {
      if (drawbridgePhase(drawbridgeAngleDeg(bz, t)) === "launch") {
        launchT = t
        break
      }
    }
    const r = createRunnerState("p1", "Jay", "#2ea8ff", false, 0)
    r.z = bz.gapStartZ - 1.2
    r.y = 2.6
    r.vy = 0
    r.airborneFromRamp = false

    let bonus = false
    let splashed = false
    for (let i = 0; i < 40; i++) {
      const ev = stepBridgeRunner(r, {}, course, 0.04, launchT + i * 0.04)
      if (ev.drawbridgeBonus) bonus = true
      if (ev.splashed) splashed = true
      if (r.z > bz.gapEndZ + 1) break
    }
    expect(bonus).toBe(true)
    expect(splashed).toBe(false)
    expect(r.boostT).toBeGreaterThan(0)
  })

  it("uses the cyan bypass kicker lane to soar over a towering 64 deg open drawbridge", () => {
    const course = generateBridgeCourse(7)
    const bz = course.basculeZones[0]
    let openT = 0
    for (let t = 0; t < bz.cycleSec; t += 0.1) {
      if (drawbridgePhase(drawbridgeAngleDeg(bz, t)) === "open_high") {
        openT = t
        break
      }
    }
    const r = createRunnerState("p1", "Delilah", "#4caeff", false, bz.bypassLane)
    r.z = bz.hingeZ - 2.0
    r.x = laneToX(bz.bypassLane)
    const ev = stepBridgeRunner(r, {}, course, 0.04, openT)
    expect(ev.bypassLaunched).toBe(true)
    expect(r.vy).toBeGreaterThan(15)
  })

  it("advances cyclists smoothly and completes bot sprints to the finish line", () => {
    const course = generateBridgeCourse(99)
    const cyclist = course.obstacles.find((o) => o.kind === "cyclist")
    if (cyclist) {
      expect(obstacleCurrentZ(cyclist, 4.0)).toBeLessThan(cyclist.z)
    }
    const bot = createRunnerState("bot1", "Scott", "#52c0a5", true, 0)
    for (let i = 0; i < 900 && !bot.finished; i++) {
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

describe("2018 Johnson Street Drawbridge 3D landmark", () => {
  it("builds the sculpted satin-white rolling-ring truss with electric-blue night lighting", () => {
    expect(BLUE_BRIDGE_CENTRE[0]).toBeCloseTo(-334.78, 1)
    expect(BLUE_BRIDGE_CENTRE[1]).toBeCloseTo(114.88, 1)
    expect(BLUE_BRIDGE_LENGTH).toBeGreaterThan(90)
    expect(BLUE_BRIDGE_YAW).toBeGreaterThan(0.18)
    expect(BLUE_BRIDGE_YAW).toBeLessThan(0.22)

    const rib = buildJohnsonRingRib({
      spanLen: 46,
      ringRadius: 6.2,
      maxHeight: 13.6,
      ribThickness: 1.15,
      whiteMat: new THREE.MeshStandardMaterial(),
      innerBlueGlowMat: new THREE.MeshStandardMaterial(),
      ledStripMat: new THREE.MeshStandardMaterial(),
      gearMat: new THREE.MeshStandardMaterial(),
    })
    expect(rib.children.length).toBeGreaterThan(30)

    const bridge = createBlueBridge()
    expect((bridge.group as unknown as { name: string }).name).toBe("johnson_street_blue_bridge")
    // White steel + inner blue glow + LED strip + cabin glass + bollards + 2 marine beacons
    expect(bridge.nightMats.length).toBe(7)
    expect(bridge.lampPoints.length).toBe(8)
    expect(bridge.lampPoints[0].color).toBe("#1a88ff")
  })
})
