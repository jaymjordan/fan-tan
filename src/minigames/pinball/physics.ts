import {
  BALL_RADIUS,
  KICKBACK_POS,
  MAIN_FLIPPERS,
  PLAYFIELD_H,
  PLAYFIELD_WALLS,
  SHOOTER_DIVIDER_X,
  SHOOTER_REST_Y,
  SHOOTER_X,
  type PinballRampSpec,
  type PinballTableSpec,
} from "./tables"

export type PinballEvent =
  | { type: "flipper"; up: boolean }
  | { type: "bumper"; x: number; y: number; points: number; index: number }
  | { type: "sling"; x: number; y: number; index: number }
  | { type: "dropTarget"; x: number; y: number; bank: "left" | "right" }
  | { type: "bankClear"; bank: "left" | "right"; kickbackLit: boolean; lockLit: boolean }
  | { type: "rollover"; index: number; label: string }
  | { type: "rolloverComplete"; mult: number }
  | { type: "spinner"; points: number }
  | { type: "rampStart"; rampId: string; name: string }
  | { type: "rampComplete"; rampId: string; name: string; combo: number; points: number }
  | { type: "lock"; count: number }
  | { type: "multiball" }
  | { type: "jackpot"; super: boolean; points: number }
  | { type: "skillShot"; points: number }
  | { type: "kickback" }
  | { type: "ballSave" }
  | { type: "nudge"; dir: "left" | "up" | "right" }
  | { type: "tiltWarning"; warnings: number }
  | { type: "tilt" }
  | { type: "drain" }
  | { type: "missionProgress"; title: string; hits: number; target: number }
  | { type: "missionComplete"; title: string; reward: number; wizard: boolean }
  | { type: "plungerLaunch"; power: number }
  | { type: "bonusTick"; bonus: number }
  | { type: "gameOver"; score: number }

export interface PinballBall {
  id: number
  x: number
  y: number
  vx: number
  vy: number
  zH: number
  inShooter: boolean
  onRampId: string | null
  rampT: number
  scoopTimer: number
  trail: Array<{ x: number; y: number; zH: number }>
}

export interface PinballState {
  table: PinballTableSpec
  balls: PinballBall[]
  nextBallId: number
  score: number
  best: number
  ballsLeft: number
  ballNumber: number
  bonusPoints: number
  bonusMult: number
  comboCount: number
  comboTimer: number
  maxCombo: number
  rolloverLit: boolean[]
  dropDown: boolean[]
  standupHit: boolean[]
  kickbackLit: boolean
  ballSaveTimer: number
  skillShotTimer: number
  skillShotLane: number
  lockedBalls: number
  lockLit: boolean
  multiballActive: boolean
  jackpotLit: boolean
  superJackpotLit: boolean
  missionIdx: number
  missionHits: number
  missionsCompleted: number
  wizardTimer: number
  tiltWarnings: number
  tilted: boolean
  tiltCooldown: number
  tiltDecayTimer: number
  spinnerAngle: number
  spinnerVel: number
  spinnerAccum: number
  bumperFlash: number[]
  slingFlash: number[]
  kickbackFlash: number
  scoopFlash: number
  plungerPull: number
  pulling: boolean
  leftHeld: boolean
  rightHeld: boolean
  leftAngle: number
  rightAngle: number
  upperAngle: number
  camShake: number
  camShakeX: number
  camShakeY: number
  gameOver: boolean
  events: PinballEvent[]
  lastBumperHitCooldown: number
  prevFlipperLeft: boolean
  prevFlipperRight: boolean
}

const MULT_LADDER = [1, 2, 3, 4, 6, 8]
const GRAVITY = 690
const MAX_SPEED = 1180
const BALL_SAVE_DURATION = 10
const MULTIBALL_SAVE_DURATION = 12
const COMBO_WINDOW = 4.5
const SKILL_SHOT_WINDOW = 3.8

export function distToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): { dist: number; cx: number; cy: number; t: number } {
  const dx = bx - ax
  const dy = by - ay
  const lenSq = dx * dx + dy * dy
  const t = lenSq > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq)) : 0
  const cx = ax + dx * t
  const cy = ay + dy * t
  return { dist: Math.hypot(px - cx, py - cy), cx, cy, t }
}

export function sampleRampPoint(ramp: PinballRampSpec, tNorm: number): { x: number; y: number; zH: number } {
  const pts = ramp.points
  if (pts.length === 0) return { x: ramp.entryX, y: ramp.entryY, zH: 0 }
  if (pts.length === 1) return { ...pts[0] }
  const clamped = Math.max(0, Math.min(1, tNorm))
  const scaled = clamped * (pts.length - 1)
  const i0 = Math.min(pts.length - 2, Math.floor(scaled))
  const i1 = i0 + 1
  const f = scaled - i0
  // Smooth Catmull-Rom-like ease between points
  const s = f * f * (3 - 2 * f)
  return {
    x: pts[i0].x + (pts[i1].x - pts[i0].x) * s,
    y: pts[i0].y + (pts[i1].y - pts[i0].y) * s,
    zH: pts[i0].zH + (pts[i1].zH - pts[i0].zH) * f,
  }
}

function makeShooterBall(id: number): PinballBall {
  return {
    id,
    x: SHOOTER_X,
    y: SHOOTER_REST_Y,
    vx: 0,
    vy: 0,
    zH: 0,
    inShooter: true,
    onRampId: null,
    rampT: 0,
    scoopTimer: 0,
    trail: [],
  }
}

export function createPinballState(table: PinballTableSpec, best = 0): PinballState {
  return {
    table,
    balls: [makeShooterBall(1)],
    nextBallId: 2,
    score: 0,
    best,
    ballsLeft: 3,
    ballNumber: 1,
    bonusPoints: 0,
    bonusMult: 1,
    comboCount: 0,
    comboTimer: 0,
    maxCombo: 0,
    rolloverLit: table.rollovers.map(() => false),
    dropDown: table.dropTargets.map(() => false),
    standupHit: table.targets.map(() => false),
    kickbackLit: true,
    ballSaveTimer: BALL_SAVE_DURATION,
    skillShotTimer: 0,
    skillShotLane: Math.floor(table.rollovers.length * 0.5),
    lockedBalls: 0,
    lockLit: true,
    multiballActive: false,
    jackpotLit: false,
    superJackpotLit: false,
    missionIdx: 0,
    missionHits: 0,
    missionsCompleted: 0,
    wizardTimer: 0,
    tiltWarnings: 0,
    tilted: false,
    tiltCooldown: 0,
    tiltDecayTimer: 0,
    spinnerAngle: 0,
    spinnerVel: 0,
    spinnerAccum: 0,
    bumperFlash: table.bumpers.map(() => 0),
    slingFlash: [0, 0],
    kickbackFlash: 0,
    scoopFlash: 0,
    plungerPull: 0,
    pulling: false,
    leftHeld: false,
    rightHeld: false,
    leftAngle: MAIN_FLIPPERS.left.restAng,
    rightAngle: MAIN_FLIPPERS.right.restAng,
    upperAngle: table.upperFlipper ? Math.PI - 0.44 : 0,
    camShake: 0,
    camShakeX: 0,
    camShakeY: 0,
    gameOver: false,
    events: [],
    lastBumperHitCooldown: 0,
    prevFlipperLeft: false,
    prevFlipperRight: false,
  }
}

export function rotateRollovers(state: PinballState, dir: -1 | 1): void {
  const arr = state.rolloverLit
  if (arr.length < 2) return
  if (dir === 1) {
    const last = arr.pop()!
    arr.unshift(last)
  } else {
    const first = arr.shift()!
    arr.push(first)
  }
}

export function launchFromPlunger(state: PinballState, explicitPower?: number): boolean {
  if (state.gameOver) return false
  const ball = state.balls.find((b) => b.inShooter && Math.abs(b.vy) < 120)
  if (!ball) return false
  const power = Math.max(0.45, Math.min(1, explicitPower ?? (state.plungerPull > 0.08 ? state.plungerPull : 0.85)))
  // Variable pull controls arc velocity cleanly around the top orbit into the rollover lanes
  ball.vy = -(810 + power * 365)
  ball.vx = -22 - (1 - power) * 18
  state.plungerPull = 0
  state.pulling = false
  state.skillShotTimer = SKILL_SHOT_WINDOW
  if (state.ballSaveTimer <= 0) state.ballSaveTimer = BALL_SAVE_DURATION
  state.events.push({ type: "plungerLaunch", power })
  return true
}

export function nudgeTable(state: PinballState, dir: "left" | "up" | "right"): void {
  if (state.gameOver || state.tilted || state.tiltCooldown > 0) return
  const active = state.balls.filter((b) => !b.inShooter && !b.onRampId)
  if (active.length === 0) return

  state.tiltCooldown = 0.48
  state.tiltDecayTimer = 4.2
  state.tiltWarnings++
  state.camShake = Math.max(state.camShake, 0.35)
  state.camShakeX = dir === "left" ? -0.26 : dir === "right" ? 0.26 : 0
  state.camShakeY = dir === "up" ? -0.24 : 0.08

  for (const b of active) {
    if (dir === "left") b.vx -= 130
    else if (dir === "right") b.vx += 130
    else b.vy -= 145
  }

  state.events.push({ type: "nudge", dir })
  if (state.tiltWarnings >= 3) {
    state.tilted = true
    state.leftHeld = false
    state.rightHeld = false
    state.bonusPoints = 0
    state.bonusMult = 1
    state.events.push({ type: "tilt" })
  } else {
    state.events.push({ type: "tiltWarning", warnings: state.tiltWarnings })
  }
}

function advanceMission(state: PinballState, multFactor = 1): void {
  const mission = state.table.missions[state.missionIdx]
  if (!mission) return
  state.missionHits++
  if (state.missionHits >= mission.targetHits) {
    const isWizard = state.missionIdx === state.table.missions.length - 1
    const reward = mission.reward * multFactor
    state.score += reward
    state.bonusPoints += 12000
    state.missionsCompleted++
    state.missionHits = 0
    state.missionIdx = (state.missionIdx + 1) % state.table.missions.length
    if (isWizard) {
      state.wizardTimer = 25
      state.superJackpotLit = true
      state.jackpotLit = true
      state.ballSaveTimer = Math.max(state.ballSaveTimer, 10)
    }
    state.events.push({ type: "missionComplete", title: mission.title, reward, wizard: isWizard })
  } else {
    state.events.push({ type: "missionProgress", title: mission.title, hits: state.missionHits, target: mission.targetHits })
  }
}

function spawnMultiballExtras(state: PinballState): void {
  state.multiballActive = true
  state.jackpotLit = true
  state.superJackpotLit = false
  state.ballSaveTimer = MULTIBALL_SAVE_DURATION
  state.camShake = 0.55
  const scoop = state.table.lockScoop
  let spawned = 0
  while (state.balls.length < 3) {
    const spread = spawned === 0 ? 1 : -1
    state.balls.push({
      id: state.nextBallId++,
      x: scoop.x + spread * 14,
      y: scoop.y + 18,
      vx: scoop.kickVx * spread * 1.15,
      vy: 280 + spawned * 40,
      zH: 0,
      inShooter: false,
      onRampId: null,
      rampT: 0,
      scoopTimer: 0,
      trail: [],
    })
    spawned++
  }
  state.events.push({ type: "multiball" })
}

export function stepPinball(state: PinballState, dtRaw: number): void {
  if (state.gameOver) return
  const dt = Math.min(0.033, Math.max(0.001, dtRaw))

  // Cooldowns & flashes
  state.tiltCooldown = Math.max(0, state.tiltCooldown - dt)
  state.lastBumperHitCooldown = Math.max(0, state.lastBumperHitCooldown - dt)
  state.ballSaveTimer = Math.max(0, state.ballSaveTimer - dt)
  state.skillShotTimer = Math.max(0, state.skillShotTimer - dt)
  state.wizardTimer = Math.max(0, state.wizardTimer - dt)
  state.kickbackFlash = Math.max(0, state.kickbackFlash - dt * 3.5)
  state.scoopFlash = Math.max(0, state.scoopFlash - dt * 2.5)
  state.camShake = Math.max(0, state.camShake - dt * 2.6)
  for (let i = 0; i < state.bumperFlash.length; i++) state.bumperFlash[i] = Math.max(0, state.bumperFlash[i] - dt * 5)
  for (let i = 0; i < state.slingFlash.length; i++) state.slingFlash[i] = Math.max(0, state.slingFlash[i] - dt * 5.5)

  if (state.comboTimer > 0) {
    state.comboTimer -= dt
    if (state.comboTimer <= 0) state.comboCount = 0
  }

  if (state.tiltDecayTimer > 0 && !state.tilted) {
    state.tiltDecayTimer -= dt
    if (state.tiltDecayTimer <= 0 && state.tiltWarnings > 0) {
      state.tiltWarnings = Math.max(0, state.tiltWarnings - 1)
      if (state.tiltWarnings > 0) state.tiltDecayTimer = 4.2
    }
  }

  // Spinner rotation & half-turn scoring
  if (Math.abs(state.spinnerVel) > 0.1) {
    const dAng = state.spinnerVel * dt
    state.spinnerAngle += dAng
    state.spinnerAccum += Math.abs(dAng)
    while (state.spinnerAccum >= Math.PI) {
      state.spinnerAccum -= Math.PI
      const pts = 500 * state.bonusMult * (state.wizardTimer > 0 ? 2 : 1)
      state.score += pts
      state.bonusPoints += 150
      state.events.push({ type: "spinner", points: pts })
    }
    state.spinnerVel *= Math.exp(-dt * 2.2)
  } else {
    state.spinnerVel = 0
  }

  // Plunger pull
  if (state.pulling && state.balls.some((b) => b.inShooter)) {
    state.plungerPull = Math.min(1, state.plungerPull + dt * 1.15)
  }

  // Flipper lane-change & sound edges
  const leftActive = !state.tilted && state.leftHeld
  const rightActive = !state.tilted && state.rightHeld
  if (leftActive && !state.prevFlipperLeft) {
    rotateRollovers(state, -1)
    state.events.push({ type: "flipper", up: true })
  } else if (!leftActive && state.prevFlipperLeft) {
    state.events.push({ type: "flipper", up: false })
  }
  if (rightActive && !state.prevFlipperRight) {
    rotateRollovers(state, 1)
    state.events.push({ type: "flipper", up: true })
  } else if (!rightActive && state.prevFlipperRight) {
    state.events.push({ type: "flipper", up: false })
  }
  state.prevFlipperLeft = leftActive
  state.prevFlipperRight = rightActive

  const targetL = leftActive ? MAIN_FLIPPERS.left.upAng : MAIN_FLIPPERS.left.restAng
  const targetR = rightActive ? MAIN_FLIPPERS.right.upAng : MAIN_FLIPPERS.right.restAng
  const prevL = state.leftAngle
  const prevR = state.rightAngle
  const prevU = state.upperAngle
  state.leftAngle += (targetL - state.leftAngle) * Math.min(1, dt * 28)
  state.rightAngle += (targetR - state.rightAngle) * Math.min(1, dt * 28)
  if (state.table.upperFlipper) {
    const uUp = state.table.upperFlipper.side === "right" ? rightActive : leftActive
    const uTarget = state.table.upperFlipper.side === "right"
      ? (uUp ? Math.PI + 0.56 : Math.PI - 0.44)
      : (uUp ? -0.56 : 0.44)
    state.upperAngle += (uTarget - state.upperAngle) * Math.min(1, dt * 28)
  }
  const omegaL = (state.leftAngle - prevL) / Math.max(0.001, dt)
  const omegaR = (state.rightAngle - prevR) / Math.max(0.001, dt)
  const omegaU = (state.upperAngle - prevU) / Math.max(0.001, dt)

  const wizardMult = state.wizardTimer > 0 ? 2 : 1

  // Handle ramp & scoop balls cleanly outside substeps
  for (const ball of state.balls) {
    if (ball.scoopTimer > 0) {
      ball.scoopTimer -= dt
      ball.vx = 0
      ball.vy = 0
      ball.x = state.table.lockScoop.x
      ball.y = state.table.lockScoop.y
      if (ball.scoopTimer <= 0) {
        if (state.lockLit && !state.multiballActive) {
          state.lockedBalls++
          state.scoopFlash = 1
          if (state.lockedBalls >= 3) {
            state.lockedBalls = 0
            state.lockLit = false
            spawnMultiballExtras(state)
          } else {
            state.score += 15000 * wizardMult
            state.bonusPoints += 8000
            state.events.push({ type: "lock", count: state.lockedBalls })
            advanceMission(state, wizardMult)
            ball.y = state.table.lockScoop.y + state.table.lockScoop.r + BALL_RADIUS + 4
            ball.vx = state.table.lockScoop.kickVx
            ball.vy = state.table.lockScoop.kickVy
          }
        } else {
          state.scoopFlash = 1
          ball.y = state.table.lockScoop.y + state.table.lockScoop.r + BALL_RADIUS + 4
          ball.vx = state.table.lockScoop.kickVx * (Math.random() < 0.5 ? 1 : -1)
          ball.vy = state.table.lockScoop.kickVy
        }
      }
      continue
    }

    if (ball.onRampId) {
      const ramp = state.table.ramps.find((r) => r.id === ball.onRampId)
      if (!ramp) {
        ball.onRampId = null
        ball.zH = 0
      } else {
        ball.rampT += dt * 0.62
        const pos = sampleRampPoint(ramp, ball.rampT)
        ball.x = pos.x
        ball.y = pos.y
        ball.zH = pos.zH
        ball.vx = 0
        ball.vy = 0
        if (ball.rampT >= 1) {
          ball.onRampId = null
          ball.rampT = 0
          ball.zH = 0
          ball.vx = ramp.exitVx
          ball.vy = ramp.exitVy
          state.comboCount = state.comboTimer > 0 ? state.comboCount + 1 : 1
          state.comboTimer = COMBO_WINDOW
          state.maxCombo = Math.max(state.maxCombo, state.comboCount)

          if (state.multiballActive && (state.jackpotLit || state.superJackpotLit)) {
            const isSuper = state.superJackpotLit
            const jp = (isSuper ? 250000 : 100000) * wizardMult
            state.score += jp
            state.bonusPoints += isSuper ? 40000 : 20000
            state.camShake = 0.45
            if (isSuper) {
              state.superJackpotLit = false
              state.jackpotLit = true
            } else {
              state.superJackpotLit = true
            }
            state.events.push({ type: "jackpot", super: isSuper, points: jp })
          } else {
            const pts = 10000 * state.comboCount * wizardMult
            state.score += pts
            state.bonusPoints += 5000
            state.events.push({ type: "rampComplete", rampId: ramp.id, name: ramp.name, combo: state.comboCount, points: pts })
          }
          advanceMission(state, wizardMult)
        }
      }
    }
  }

  // 8 physics substeps for zero flipper tunneling & crisp ball-ball bounces
  const substeps = 8
  const subDt = dt / substeps
  const drainedIndices = new Set<number>()

  for (let s = 0; s < substeps; s++) {
    for (let bi = 0; bi < state.balls.length; bi++) {
      if (drainedIndices.has(bi)) continue
      const ball = state.balls[bi]
      if (ball.onRampId || ball.scoopTimer > 0) continue

      const restingInShooter = ball.inShooter && ball.y >= SHOOTER_REST_Y - 1 && Math.abs(ball.vy) < 4
      if (!restingInShooter) {
        ball.vy += GRAVITY * subDt
        // Subtle rolling air drag
        ball.vx *= 1 - 0.08 * subDt
        ball.vy *= 1 - 0.08 * subDt
      }
      ball.x += ball.vx * subDt
      ball.y += ball.vy * subDt

      // Leave shooter lane once ball passes divider cleanly at top arch
      if (ball.inShooter && ball.x < SHOOTER_DIVIDER_X - BALL_RADIUS - 1) {
        ball.inShooter = false
      }
      if (ball.inShooter && ball.y > SHOOTER_REST_Y) {
        ball.y = SHOOTER_REST_Y
        ball.vy = 0
        ball.vx = 0
      }

      // Wall segments (including one-way shooter gate & slingshots)
      for (const seg of PLAYFIELD_WALLS) {
        if (seg.oneWayLeft && ball.inShooter) continue
        const hit = distToSegment(ball.x, ball.y, seg.ax, seg.ay, seg.bx, seg.by)
        if (hit.dist < BALL_RADIUS && hit.dist > 0.0001) {
          const nx = (ball.x - hit.cx) / hit.dist
          const ny = (ball.y - hit.cy) / hit.dist
          ball.x = hit.cx + nx * (BALL_RADIUS + 0.15)
          ball.y = hit.cy + ny * (BALL_RADIUS + 0.15)
          const vn = ball.vx * nx + ball.vy * ny
          if (vn < 0) {
            if (seg.slingIndex !== undefined && !state.tilted) {
              const kick = Math.max(460, Math.abs(vn) * seg.bounce)
              ball.vx = ball.vx - vn * nx + nx * kick
              ball.vy = ball.vy - vn * ny + ny * kick
              state.slingFlash[seg.slingIndex] = 1
              const pts = 350 * wizardMult
              state.score += pts
              state.bonusPoints += 250
              state.events.push({ type: "sling", x: hit.cx, y: hit.cy, index: seg.slingIndex })
            } else {
              ball.vx -= (1 + seg.bounce) * vn * nx
              ball.vy -= (1 + seg.bounce) * vn * ny
            }
          }
        }
      }

      if (!ball.inShooter) {
        // Left Outlane Kickback auto-save
        if (
          state.kickbackLit &&
          !state.tilted &&
          ball.x < 52 &&
          Math.abs(ball.y - KICKBACK_POS.y) < 16 &&
          ball.vy > 40
        ) {
          ball.y = KICKBACK_POS.y - 18
          ball.vy = -820
          ball.vx = 18
          state.kickbackLit = false
          state.kickbackFlash = 1
          state.camShake = 0.25
          state.score += 5000 * wizardMult
          state.events.push({ type: "kickback" })
        }

        // Upper rollover lanes (Skill Shot + Bonus Multiplier)
        if (!state.tilted && s === 0) {
          state.table.rollovers.forEach((ro, idx) => {
            if (Math.abs(ball.x - ro.x) < 17 && Math.abs(ball.y - ro.y) < 14 && !state.rolloverLit[idx]) {
              state.rolloverLit[idx] = true
              state.score += 1000 * wizardMult
              state.bonusPoints += 500
              state.events.push({ type: "rollover", index: idx, label: ro.label })
              if (state.skillShotTimer > 0 && idx === state.skillShotLane) {
                const ss = 25000 * wizardMult
                state.score += ss
                state.bonusPoints += 10000
                state.skillShotTimer = 0
                state.events.push({ type: "skillShot", points: ss })
              }
              if (state.rolloverLit.every(Boolean)) {
                state.rolloverLit = state.rolloverLit.map(() => false)
                const curIdx = MULT_LADDER.indexOf(state.bonusMult)
                state.bonusMult = MULT_LADDER[Math.min(MULT_LADDER.length - 1, curIdx + 1)]
                state.score += 15000 * wizardMult
                state.events.push({ type: "rolloverComplete", mult: state.bonusMult })
              }
            }
          })
        }

        // Spinner gate
        const sp = state.table.spinner
        if (Math.abs(ball.x - sp.x) < sp.width * 0.5 && Math.abs(ball.y - sp.y) < 8 && Math.abs(ball.vy) > 120) {
          state.spinnerVel = Math.max(state.spinnerVel, Math.min(48, Math.abs(ball.vy) * 0.065))
        }

        // Elevated ramp entries
        if (!state.tilted && ball.vy < -170) {
          for (const ramp of state.table.ramps) {
            const d = Math.hypot(ball.x - ramp.entryX, ball.y - ramp.entryY)
            if (d < ramp.entryRadius && ball.vy <= ramp.minVy) {
              ball.onRampId = ramp.id
              ball.rampT = 0.02
              ball.zH = 0.14
              state.events.push({ type: "rampStart", rampId: ramp.id, name: ramp.name })
              break
            }
          }
          if (ball.onRampId) continue
        }

        // Lock Scoop saucer
        const scoop = state.table.lockScoop
        if (!state.tilted && ball.scoopTimer <= 0 && !state.multiballActive) {
          const sd = Math.hypot(ball.x - scoop.x, ball.y - scoop.y)
          if (sd < scoop.r && Math.hypot(ball.vx, ball.vy) < 620) {
            ball.scoopTimer = 0.58
            ball.vx = 0
            ball.vy = 0
            ball.x = scoop.x
            ball.y = scoop.y
            state.scoopFlash = 1
            continue
          }
        }

        // Pop Bumpers
        state.table.bumpers.forEach((b, idx) => {
          const dx = ball.x - b.x
          const dy = ball.y - b.y
          const d = Math.hypot(dx, dy)
          if (d < b.r + BALL_RADIUS && d > 0.0001) {
            const nx = dx / d
            const ny = dy / d
            ball.x = b.x + nx * (b.r + BALL_RADIUS + 0.5)
            ball.y = b.y + ny * (b.r + BALL_RADIUS + 0.5)
            const speed = state.tilted ? Math.max(120, Math.hypot(ball.vx, ball.vy) * 0.5) : Math.max(430, Math.hypot(ball.vx, ball.vy) * 1.1)
            ball.vx = nx * speed
            ball.vy = ny * speed
            if (!state.tilted) {
              state.bumperFlash[idx] = 1
              const pts = b.pts * wizardMult
              state.score += pts
              state.bonusPoints += 300
              state.camShake = Math.max(state.camShake, 0.14)
              state.events.push({ type: "bumper", x: b.x, y: b.y, points: pts, index: idx })
            }
          }
        })

        // 3-bank Drop Targets
        state.table.dropTargets.forEach((tg, idx) => {
          if (state.dropDown[idx]) return
          const cx = Math.max(tg.x, Math.min(ball.x, tg.x + tg.w))
          const cy = Math.max(tg.y, Math.min(ball.y, tg.y + tg.h))
          const dx = ball.x - cx
          const dy = ball.y - cy
          const d = Math.hypot(dx, dy)
          if (d < BALL_RADIUS && d > 0.0001) {
            const nx = dx / d
            const ny = dy / d
            ball.x = cx + nx * (BALL_RADIUS + 0.4)
            ball.y = cy + ny * (BALL_RADIUS + 0.4)
            const vn = ball.vx * nx + ball.vy * ny
            if (vn < 0) {
              ball.vx -= 1.82 * vn * nx
              ball.vy -= 1.82 * vn * ny
            }
            if (!state.tilted) {
              state.dropDown[idx] = true
              state.score += 1500 * wizardMult
              state.bonusPoints += 1000
              state.events.push({ type: "dropTarget", x: cx, y: cy, bank: tg.bank })
              const bankIndices = state.table.dropTargets
                .map((item, i) => (item.bank === tg.bank ? i : -1))
                .filter((i) => i >= 0)
              if (bankIndices.every((i) => state.dropDown[i])) {
                for (const i of bankIndices) state.dropDown[i] = false
                state.kickbackLit = true
                state.lockLit = true
                state.score += 10000 * wizardMult
                state.events.push({ type: "bankClear", bank: tg.bank, kickbackLit: true, lockLit: true })
              }
            }
          }
        })

        // Standup targets
        state.table.targets.forEach((tg, idx) => {
          const cx = Math.max(tg.x, Math.min(ball.x, tg.x + tg.w))
          const cy = Math.max(tg.y, Math.min(ball.y, tg.y + tg.h))
          const dx = ball.x - cx
          const dy = ball.y - cy
          const d = Math.hypot(dx, dy)
          if (d < BALL_RADIUS && d > 0.0001) {
            const nx = dx / d
            const ny = dy / d
            ball.x = cx + nx * (BALL_RADIUS + 0.4)
            ball.y = cy + ny * (BALL_RADIUS + 0.4)
            const vn = ball.vx * nx + ball.vy * ny
            if (vn < 0) {
              ball.vx -= 1.85 * vn * nx
              ball.vy -= 1.85 * vn * ny
            }
            if (!state.tilted && !state.standupHit[idx]) {
              state.standupHit[idx] = true
              state.score += 2500 * wizardMult
              if (state.standupHit.every(Boolean)) {
                state.standupHit = state.standupHit.map(() => false)
                state.lockLit = true
                state.ballSaveTimer = Math.max(state.ballSaveTimer, 6)
              }
            }
          }
        })
      }

      // Flippers (Left, Right, and optional Upper Flipper)
      const flippers: Array<{ px: number; py: number; len: number; ang: number; omega: number }> = [
        { px: MAIN_FLIPPERS.left.px, py: MAIN_FLIPPERS.left.py, len: MAIN_FLIPPERS.left.len, ang: state.leftAngle, omega: omegaL },
        { px: MAIN_FLIPPERS.right.px, py: MAIN_FLIPPERS.right.py, len: MAIN_FLIPPERS.right.len, ang: state.rightAngle, omega: omegaR },
      ]
      if (state.table.upperFlipper) {
        flippers.push({
          px: state.table.upperFlipper.px,
          py: state.table.upperFlipper.py,
          len: state.table.upperFlipper.len,
          ang: state.upperAngle,
          omega: omegaU,
        })
      }
      for (const f of flippers) {
        const fx = f.px + Math.cos(f.ang) * f.len
        const fy = f.py + Math.sin(f.ang) * f.len
        const hit = distToSegment(ball.x, ball.y, f.px, f.py, fx, fy)
        const flipR = 6.5
        if (hit.dist < BALL_RADIUS + flipR && hit.dist > 0.0001) {
          const nx = (ball.x - hit.cx) / hit.dist
          const ny = (ball.y - hit.cy) / hit.dist
          ball.x = hit.cx + nx * (BALL_RADIUS + flipR + 0.35)
          ball.y = hit.cy + ny * (BALL_RADIUS + flipR + 0.35)
          const vn = ball.vx * nx + ball.vy * ny
          if (vn < 0) {
            const restitution = Math.abs(f.omega) > 1.5 ? 0.55 : 0.38
            ball.vx -= (1 + restitution) * vn * nx
            ball.vy -= (1 + restitution) * vn * ny
          }
          // Swinging flipper blade transfers rotational momentum cleanly based on contact lever arm
          const leverSpeed = Math.abs(f.omega) * f.len * (0.35 + hit.t * 0.85)
          if (leverSpeed > 26 && ny < 0.25) {
            const swingForce = Math.min(760, leverSpeed * 1.18)
            ball.vx += nx * swingForce * 0.72
            ball.vy += ny * swingForce - 115
          }
        }
      }

      // Clamp maximum speed
      const spd = Math.hypot(ball.vx, ball.vy)
      if (spd > MAX_SPEED) {
        ball.vx = (ball.vx / spd) * MAX_SPEED
        ball.vy = (ball.vy / spd) * MAX_SPEED
      }

      // Drain check
      if (ball.y > PLAYFIELD_H + 16) {
        drainedIndices.add(bi)
      }
    }

    // Ball-to-ball elastic collisions during Multiball
    for (let i = 0; i < state.balls.length; i++) {
      if (drainedIndices.has(i)) continue
      const a = state.balls[i]
      if (a.onRampId || a.scoopTimer > 0) continue
      for (let j = i + 1; j < state.balls.length; j++) {
        if (drainedIndices.has(j)) continue
        const b = state.balls[j]
        if (b.onRampId || b.scoopTimer > 0) continue
        const dx = b.x - a.x
        const dy = b.y - a.y
        const d = Math.hypot(dx, dy)
        const minDist = BALL_RADIUS * 2
        if (d < minDist && d > 0.0001) {
          const nx = dx / d
          const ny = dy / d
          const overlap = (minDist - d) * 0.5
          a.x -= nx * overlap
          a.y -= ny * overlap
          b.x += nx * overlap
          b.y += ny * overlap
          const dvx = b.vx - a.vx
          const dvy = b.vy - a.vy
          const relVn = dvx * nx + dvy * ny
          if (relVn < 0) {
            const imp = -0.92 * relVn
            a.vx -= imp * nx
            a.vy -= imp * ny
            b.vx += imp * nx
            b.vy += imp * ny
          }
        }
      }
    }
  }

  // Handle drained balls
  if (drainedIndices.size > 0) {
    const keep: PinballBall[] = []
    state.balls.forEach((b, idx) => {
      if (!drainedIndices.has(idx)) keep.push(b)
    })
    state.balls = keep

    for (let d = 0; d < drainedIndices.size; d++) {
      if (state.ballSaveTimer > 0 && !state.tilted) {
        state.balls.push(makeShooterBall(state.nextBallId++))
        launchFromPlunger(state, 0.92)
        state.events.push({ type: "ballSave" })
        continue
      }
      if (state.balls.length > 0) {
        if (state.balls.length === 1 && state.multiballActive) {
          state.multiballActive = false
          state.jackpotLit = false
          state.superJackpotLit = false
        }
        continue
      }
      // Last ball drained
      state.events.push({ type: "drain" })
      if (!state.tilted && state.bonusPoints > 0) {
        const totalBonus = state.bonusPoints * state.bonusMult
        state.score += totalBonus
        state.events.push({ type: "bonusTick", bonus: totalBonus })
      }
      state.ballsLeft--
      state.bonusPoints = 0
      state.bonusMult = 1
      state.comboCount = 0
      state.comboTimer = 0
      state.tiltWarnings = 0
      state.tilted = false
      state.multiballActive = false
      state.jackpotLit = false
      state.superJackpotLit = false
      state.kickbackLit = true
      if (state.ballsLeft <= 0) {
        state.gameOver = true
        state.best = Math.max(state.best, state.score)
        state.events.push({ type: "gameOver", score: state.score })
      } else {
        state.ballNumber++
        state.ballSaveTimer = BALL_SAVE_DURATION
        state.balls.push(makeShooterBall(state.nextBallId++))
      }
    }
  }

  // Record smooth trails
  for (const ball of state.balls) {
    ball.trail.unshift({ x: ball.x, y: ball.y, zH: ball.zH })
    if (ball.trail.length > 8) ball.trail.pop()
  }

  if (state.score > state.best) state.best = state.score
}

export function drainPinballEvents(state: PinballState): PinballEvent[] {
  if (state.events.length === 0) return []
  const copy = state.events.slice()
  state.events.length = 0
  return copy
}
