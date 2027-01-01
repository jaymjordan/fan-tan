/**
 * Pure deterministic logic for Blue Bridge Dash (Victoria's new 2018 Johnson Street
 * rolling-bascule drawbridge 3-lane 3D sprint). Zero DOM or Three.js dependencies.
 */

export const BRIDGE_FINISH_M = 400
export const LANE_POSITIONS = [-2.35, 0, 2.35] as const
export const BASE_RUN_SPEED = 14.5
export const MAX_RUN_SPEED = 22.5
export const COFFEE_BOOST_MULT = 1.38
export const COFFEE_BOOST_SEC = 3.5
export const DRAWBRIDGE_BOOST_SEC = 2.5
export const GRAVITY = 26.0
export const JUMP_VEL = 10.6
export const RAMP_LAUNCH_VEL = 14.6
export const SLIDE_DURATION = 0.65

export type BridgeLane = -1 | 0 | 1

export type DrawbridgePhase = "closed" | "launch" | "open_high"

export type BridgeObstacleKind =
  | "barricade"
  | "overhead_beam"
  | "cyclist"
  | "seagulls"
  | "bascule_gap"

export interface BridgeObstacle {
  id: number
  z: number
  lane: BridgeLane | "all"
  kind: BridgeObstacleKind
  widthLanes: 1 | 3
  rampZ?: number
  gapLen?: number
  speed?: number
}

export interface BridgePickup {
  id: number
  z: number
  lane: BridgeLane
  y: number
  kind: "gear" | "coffee"
  collected: boolean
}

export interface BasculeZone {
  id: number
  hingeZ: number
  rampStartZ: number
  leafLen: number
  gapStartZ: number
  gapEndZ: number
  cycleSec: number
  phaseOffset: number
  bypassLane: -1 | 1
}

export interface BridgeCourse {
  seed: number
  lengthM: number
  obstacles: BridgeObstacle[]
  pickups: BridgePickup[]
  basculeZones: BasculeZone[]
}

export interface BridgeRunnerState {
  id: string
  name: string
  colour: string
  isBot: boolean
  z: number
  lane: BridgeLane
  x: number
  y: number
  vy: number
  slidingT: number
  boostT: number
  stumbleT: number
  jumpCount: number
  gears: number
  streak: number
  score: number
  finished: boolean
  finishTimeSec: number | null
  airborneFromRamp: boolean
}

export interface BridgeStepInput {
  laneDelta?: -1 | 0 | 1
  jumpPressed?: boolean
  slidePressed?: boolean
}

export interface BridgeStepEvents {
  jumped: boolean
  rampLaunched: boolean
  drawbridgeBonus: boolean
  bypassLaunched: boolean
  slid: boolean
  hitObstacle: boolean
  splashed: boolean
  pickedGear: boolean
  pickedCoffee: boolean
  finishedNow: boolean
}

const LANES: readonly BridgeLane[] = [-1, 0, 1]

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function laneToX(lane: BridgeLane): number {
  return LANE_POSITIONS[lane + 1]
}

export function createRunnerState(
  id: string,
  name: string,
  colour: string,
  isBot: boolean,
  lane: BridgeLane = 0,
): BridgeRunnerState {
  return {
    id,
    name,
    colour,
    isBot,
    z: 0,
    lane,
    x: laneToX(lane),
    y: 0,
    vy: 0,
    slidingT: 0,
    boostT: 0,
    stumbleT: 0,
    jumpCount: 0,
    gears: 0,
    streak: 0,
    score: 0,
    finished: false,
    finishTimeSec: null,
    airborneFromRamp: false,
  }
}

/**
 * Deterministic rolling-bascule drawbridge angle cycle (0 deg flat -> 64 deg towering upright):
 * - 0.00..0.22: closed flat (0 deg)
 * - 0.22..0.46: rising (0 -> 64 deg)
 * - 0.46..0.66: held high (64 deg) while tall harbour vessels pass beneath
 * - 0.66..0.88: lowering (64 -> 0 deg)
 * - 0.88..1.00: locked closed (0 deg)
 */
export function drawbridgeAngleDeg(zone: BasculeZone, elapsedSec: number): number {
  const maxDeg = 64
  const u = (((elapsedSec + zone.phaseOffset) % zone.cycleSec) + zone.cycleSec) % zone.cycleSec
  const t = u / zone.cycleSec
  if (t < 0.22 || t >= 0.88) return 0
  if (t < 0.46) {
    const k = (t - 0.22) / 0.24
    return maxDeg * (0.5 - 0.5 * Math.cos(Math.PI * k))
  }
  if (t < 0.66) return maxDeg
  const k = (t - 0.66) / 0.22
  return maxDeg * (0.5 + 0.5 * Math.cos(Math.PI * k))
}

export function drawbridgePhase(angleDeg: number): DrawbridgePhase {
  if (angleDeg < 6) return "closed"
  if (angleDeg <= 36) return "launch"
  return "open_high"
}

/**
 * Generates a deterministic 400 m sprint across Victoria's new 2018 Johnson Street
 * rolling-bascule drawbridge with 4 live rising/lowering white steel leaves,
 * glowing cyan bypass kickers, barricades, overhead caution beams, seagulls, and cyclists.
 */
export function generateBridgeCourse(seed: number): BridgeCourse {
  const rng = mulberry32(seed || 1)
  const obstacles: BridgeObstacle[] = []
  const pickups: BridgePickup[] = []
  const basculeZones: BasculeZone[] = []

  let nextObsId = 1
  let nextPickId = 1

  const hinges = [82, 174, 266, 344]
  for (let i = 0; i < hinges.length; i++) {
    const hingeZ = hinges[i]
    const leafLen = 14
    const gapStartZ = hingeZ + leafLen
    const gapEndZ = gapStartZ + 8.5
    const cycleSec = 9.5 + (i % 2) * 1.5
    // Stagger phases so players experience closed, rising launch windows, and towering 64 deg openings
    const phaseOffset = i === 0 ? 1.8 : i === 1 ? 4.4 : i === 2 ? 0.6 : 3.2
    const bypassLane: -1 | 1 = i % 2 === 0 ? 1 : -1

    basculeZones.push({
      id: i + 1,
      hingeZ,
      rampStartZ: hingeZ,
      leafLen,
      gapStartZ,
      gapEndZ,
      cycleSec,
      phaseOffset,
      bypassLane,
    })

    obstacles.push({
      id: nextObsId++,
      z: gapStartZ,
      lane: "all",
      kind: "bascule_gap",
      widthLanes: 3,
      rampZ: hingeZ,
      gapLen: 8.5,
    })

    // Arc of 4 golden bridge gears hovering above the open harbour channel
    const arcLane = LANES[Math.floor(rng() * LANES.length)]
    for (let g = 0; g < 4; g++) {
      const t = (g + 0.5) / 4
      pickups.push({
        id: nextPickId++,
        z: gapStartZ + t * 8.5,
        lane: arcLane,
        y: 2.2 + Math.sin(t * Math.PI) * 2.4,
        kind: "gear",
        collected: false,
      })
    }
  }

  const nearBascule = (z: number): boolean =>
    basculeZones.some((b) => z >= b.hingeZ - 12 && z <= b.gapEndZ + 11)

  let nextCoffeeZ = 52
  for (let z = 24; z < BRIDGE_FINISH_M - 16; z += 16 + rng() * 6) {
    if (nearBascule(z)) continue

    const roll = rng()
    if (roll < 0.42) {
      const openLane = LANES[Math.floor(rng() * 3)]
      const blockCount = rng() < 0.55 ? 2 : 1
      const candidates = LANES.filter((l) => l !== openLane)
      for (let b = 0; b < blockCount; b++) {
        obstacles.push({
          id: nextObsId++,
          z,
          lane: candidates[b],
          kind: "barricade",
          widthLanes: 1,
        })
      }
      pickups.push({
        id: nextPickId++,
        z,
        lane: openLane,
        y: 0.75,
        kind: "gear",
        collected: false,
      })
    } else if (roll < 0.68) {
      const kind: BridgeObstacleKind = rng() < 0.55 ? "overhead_beam" : "seagulls"
      if (kind === "overhead_beam" && rng() < 0.35) {
        obstacles.push({
          id: nextObsId++,
          z,
          lane: "all",
          kind,
          widthLanes: 3,
        })
      } else {
        const targetLane = LANES[Math.floor(rng() * 3)]
        obstacles.push({
          id: nextObsId++,
          z,
          lane: targetLane,
          kind,
          widthLanes: 1,
        })
      }
    } else {
      const cycLane = LANES[Math.floor(rng() * 3)]
      obstacles.push({
        id: nextObsId++,
        z,
        lane: cycLane,
        kind: "cyclist",
        widthLanes: 1,
        speed: 4.5 + rng() * 2.5,
      })
      const safeLane = LANES[(cycLane + 2) % 3]
      pickups.push({
        id: nextPickId++,
        z: z - 2,
        lane: safeLane,
        y: 0.75,
        kind: "gear",
        collected: false,
      })
    }

    if (z >= nextCoffeeZ) {
      const cLane = LANES[Math.floor(rng() * 3)]
      pickups.push({
        id: nextPickId++,
        z: z + 7.5,
        lane: cLane,
        y: 0.9,
        kind: "coffee",
        collected: false,
      })
      nextCoffeeZ += 52 + rng() * 14
    }
  }

  for (let i = 0; i < 3; i++) {
    pickups.push({
      id: nextPickId++,
      z: 10 + i * 3.5,
      lane: 0,
      y: 0.8,
      kind: "gear",
      collected: false,
    })
  }

  return {
    seed,
    lengthM: BRIDGE_FINISH_M,
    obstacles,
    pickups,
    basculeZones,
  }
}

export function rampSurfaceHeightAt(z: number, zone: BasculeZone, elapsedSec = 0): number {
  if (z < zone.hingeZ || z > zone.gapStartZ) return 0
  const angleDeg = drawbridgeAngleDeg(zone, elapsedSec)
  const phase = drawbridgePhase(angleDeg)
  if (phase === "closed") return 0
  const clampedRad = (Math.min(angleDeg, 26) * Math.PI) / 180
  return Math.min(3.6, (z - zone.hingeZ) * Math.tan(clampedRad))
}

export function obstacleCurrentZ(obs: BridgeObstacle, elapsedSec: number): number {
  if (obs.kind !== "cyclist") return obs.z
  return obs.z - (obs.speed ?? 5) * Math.max(0, elapsedSec - 0.5) * 0.25
}

export function runnerSpeedMps(runner: BridgeRunnerState, course: BridgeCourse): number {
  const progress = Math.max(0, Math.min(1, runner.z / course.lengthM))
  let speed = BASE_RUN_SPEED + (MAX_RUN_SPEED - BASE_RUN_SPEED) * progress
  if (runner.boostT > 0) speed *= COFFEE_BOOST_MULT
  if (runner.stumbleT > 0) speed *= 0.48
  return speed
}

export function stepBridgeRunner(
  runner: BridgeRunnerState,
  input: BridgeStepInput,
  course: BridgeCourse,
  dt: number,
  elapsedSec: number,
  trackPickups = true,
): BridgeStepEvents {
  const events: BridgeStepEvents = {
    jumped: false,
    rampLaunched: false,
    drawbridgeBonus: false,
    bypassLaunched: false,
    slid: false,
    hitObstacle: false,
    splashed: false,
    pickedGear: false,
    pickedCoffee: false,
    finishedNow: false,
  }

  if (runner.finished) return events

  const safeDt = Math.max(0, Math.min(0.05, dt))

  if (input.laneDelta) {
    const next = Math.max(-1, Math.min(1, runner.lane + input.laneDelta)) as BridgeLane
    runner.lane = next
  }

  const targetX = laneToX(runner.lane)
  runner.x += (targetX - runner.x) * (1 - Math.exp(-safeDt * 18))

  if (runner.boostT > 0) runner.boostT = Math.max(0, runner.boostT - safeDt)
  if (runner.stumbleT > 0) runner.stumbleT = Math.max(0, runner.stumbleT - safeDt)
  if (runner.slidingT > 0) runner.slidingT = Math.max(0, runner.slidingT - safeDt)

  if (input.slidePressed && runner.slidingT <= 0.08) {
    runner.slidingT = SLIDE_DURATION
    if (runner.y > 0.2 && runner.vy > -14) {
      runner.vy = -14.5
    }
    events.slid = true
  }

  if (input.jumpPressed && runner.jumpCount < 2) {
    runner.vy = runner.jumpCount === 0 ? JUMP_VEL : JUMP_VEL * 0.92
    runner.jumpCount += 1
    runner.slidingT = 0
    events.jumped = true
  }

  const prevZ = runner.z
  const speed = runnerSpeedMps(runner, course)
  runner.z += speed * safeDt
  runner.score += speed * safeDt * 1.5

  // Live single-leaf rolling-bascule drawbridge checks
  let activeFloorY = 0
  let overOpenGap: BasculeZone | null = null

  for (const zone of course.basculeZones) {
    const angleDeg = drawbridgeAngleDeg(zone, elapsedSec)
    const phase = drawbridgePhase(angleDeg)

    // Glowing cyan bypass kicker right before the hinge when the drawbridge towers high (> 36 deg)
    if (
      phase === "open_high" &&
      !runner.airborneFromRamp &&
      runner.z >= zone.hingeZ - 2.6 &&
      runner.z <= zone.hingeZ + 1.2 &&
      Math.abs(runner.x - laneToX(zone.bypassLane)) < 1.15
    ) {
      runner.vy = Math.max(runner.vy, RAMP_LAUNCH_VEL * 1.18)
      runner.y = Math.max(runner.y, 0.35)
      runner.jumpCount = 1
      runner.airborneFromRamp = true
      runner.score += 100
      runner.boostT = Math.max(runner.boostT, 2.0)
      events.rampLaunched = true
      events.bypassLaunched = true
    }

    if (runner.z >= zone.hingeZ && runner.z <= zone.gapStartZ) {
      if (phase === "closed") {
        // Flat continuous roadway
        activeFloorY = 0
      } else if (phase === "launch") {
        // Sweet spot! Ride smoothly up the rising white steel leaf and launch across the channel
        activeFloorY = rampSurfaceHeightAt(runner.z, zone, elapsedSec)
        if (!runner.airborneFromRamp && runner.z >= zone.gapStartZ - 1.6 && runner.y <= activeFloorY + 0.9) {
          runner.vy = Math.max(runner.vy, RAMP_LAUNCH_VEL)
          runner.y = Math.max(runner.y, activeFloorY + 0.15)
          runner.jumpCount = 1
          runner.airborneFromRamp = true
          runner.score += 150
          runner.boostT = Math.max(runner.boostT, DRAWBRIDGE_BOOST_SEC)
          events.rampLaunched = true
          events.drawbridgeBonus = true
        }
      } else {
        // Towering open drawbridge (> 36 deg): road lanes are open water unless airborne from bypass kicker
        if (runner.y < 1.6 && !runner.airborneFromRamp && prevZ < zone.hingeZ + 0.5 && runner.stumbleT <= 0) {
          runner.stumbleT = 0.85
          runner.streak = 0
          events.hitObstacle = true
        }
        overOpenGap = zone
      }
    } else if (runner.z > zone.gapStartZ && runner.z < zone.gapEndZ) {
      if (phase === "closed") {
        activeFloorY = 0
      } else {
        overOpenGap = zone
      }
    } else if (runner.z >= zone.gapEndZ && prevZ < zone.gapEndZ) {
      runner.airborneFromRamp = false
    }
  }

  // Vertical motion
  if (runner.y > activeFloorY || runner.vy > 0 || overOpenGap) {
    runner.vy -= GRAVITY * safeDt
    runner.y += runner.vy * safeDt
  }

  if (overOpenGap) {
    if (runner.y <= -0.35) {
      runner.z = overOpenGap.gapEndZ + 1.5
      runner.y = 0
      runner.vy = 0
      runner.jumpCount = 0
      runner.stumbleT = 1.0
      runner.streak = 0
      runner.airborneFromRamp = false
      events.splashed = true
    }
  } else if (runner.y <= activeFloorY) {
    runner.y = activeFloorY
    runner.vy = 0
    runner.jumpCount = 0
    if (activeFloorY === 0) runner.airborneFromRamp = false
  }

  // Obstacle collisions
  if (runner.stumbleT <= 0) {
    for (const obs of course.obstacles) {
      if (obs.kind === "bascule_gap") continue
      const oz = obstacleCurrentZ(obs, elapsedSec)
      if (Math.abs(runner.z - oz) > 0.85) continue
      const sameLane = obs.lane === "all" || Math.abs(runner.x - laneToX(obs.lane)) < 0.95
      if (!sameLane) continue

      if (obs.kind === "barricade" && runner.y >= 1.15) continue
      if (obs.kind === "cyclist" && runner.y >= 1.25) continue
      if ((obs.kind === "overhead_beam" || obs.kind === "seagulls") && runner.slidingT > 0) continue

      runner.stumbleT = 0.85
      runner.streak = 0
      runner.boostT = Math.min(runner.boostT, 0.25)
      events.hitObstacle = true
      break
    }
  }

  // Pickups
  if (trackPickups) {
    for (const p of course.pickups) {
      if (p.collected) continue
      if (Math.abs(runner.z - p.z) > 1.35) continue
      if (Math.abs(runner.x - laneToX(p.lane)) > 1.25) continue
      if (Math.abs(runner.y + 0.9 - p.y) > 2.4) continue
      p.collected = true
      if (p.kind === "gear") {
        runner.gears += 1
        runner.streak += 1
        runner.score += 25 + Math.min(50, runner.streak * 2)
        events.pickedGear = true
      } else {
        runner.boostT = COFFEE_BOOST_SEC
        runner.score += 60
        events.pickedCoffee = true
      }
    }
  }

  if (runner.z >= course.lengthM) {
    runner.z = course.lengthM
    runner.finished = true
    runner.finishTimeSec = elapsedSec
    runner.score += 250
    events.finishedNow = true
  }

  return events
}

/**
 * Smart AI runner controller: dodges obstacles, slides under beams/seagulls,
 * rides rising drawbridges during the launch sweet spot, and swerves into
 * the glowing cyan bypass kicker lane whenever a drawbridge towers upright.
 */
export function stepBridgeBot(
  bot: BridgeRunnerState,
  course: BridgeCourse,
  dt: number,
  elapsedSec: number,
  skill = 0.85,
): BridgeStepEvents {
  const input: BridgeStepInput = { laneDelta: 0, jumpPressed: false, slidePressed: false }
  if (!bot.finished) {
    let steeredForDrawbridge = false
    for (const b of course.basculeZones) {
      const dist = b.hingeZ - bot.z
      if (dist > -2 && dist < 20) {
        const ang = drawbridgeAngleDeg(b, elapsedSec)
        const phase = drawbridgePhase(ang)
        if (phase === "open_high" && bot.lane !== b.bypassLane) {
          input.laneDelta = b.bypassLane < bot.lane ? -1 : 1
          steeredForDrawbridge = true
          break
        }
        if (phase === "launch" && bot.z > b.gapStartZ - 1.8 && bot.z < b.gapStartZ && bot.y < 3.0) {
          input.jumpPressed = true
        }
      }
    }

    if (!steeredForDrawbridge) {
      const laneBlocked = (lane: BridgeLane, horizon = 14): BridgeObstacle | null => {
        for (const obs of course.obstacles) {
          if (obs.kind === "bascule_gap") continue
          const oz = obstacleCurrentZ(obs, elapsedSec)
          const dz = oz - bot.z
          if (dz > -0.5 && dz < horizon && (obs.lane === "all" || obs.lane === lane)) {
            return obs
          }
        }
        return null
      }

      const ahead = laneBlocked(bot.lane, 14)
      if (ahead) {
        if ((ahead.kind === "overhead_beam" || ahead.kind === "seagulls") && ahead.z - bot.z < 5.5) {
          input.slidePressed = true
        } else if (ahead.lane !== "all") {
          const alt = LANES.find((l) => !laneBlocked(l, 14))
          if (alt !== undefined) {
            input.laneDelta = alt < bot.lane ? -1 : alt > bot.lane ? 1 : 0
          } else if (ahead.kind === "barricade" && ahead.z - bot.z < 4.5 && skill > 0.5) {
            input.jumpPressed = true
          }
        }
      }
    }
  }

  return stepBridgeRunner(bot, input, course, dt, elapsedSec, false)
}

export interface BridgeStanding {
  id: string
  name: string
  colour: string
  z: number
  score: number
  finished: boolean
  finishTimeSec: number | null
}

/** Finished runners rank first by fastest finish time, then active runners by greatest distance. */
export function sortBridgeStandings(runners: readonly BridgeStanding[]): BridgeStanding[] {
  return [...runners].sort((a, b) => {
    if (a.finished !== b.finished) return a.finished ? -1 : 1
    if (a.finished && b.finished) {
      const dt = (a.finishTimeSec ?? Infinity) - (b.finishTimeSec ?? Infinity)
      if (dt !== 0) return dt
    }
    if (b.z !== a.z) return b.z - a.z
    return b.score - a.score
  })
}
