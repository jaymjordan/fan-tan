export type PlatformKind = "stone" | "bell" | "scaffold" | "moving"

export type CarillonPlatform = {
  id: number
  kind: PlatformKind
  angle: number
  baseAngle: number
  y: number
  baseY: number
  arcHalf: number
  radiusOffset: number
  collapsed: boolean
  shakeTimer: number
  respawnTimer: number
  oscSpeed: number
  oscAmp: number
  oscPhase: number
}

export type ClimberState = {
  angle: number
  y: number
  angVel: number
  vy: number
  grounded: boolean
  coyoteTimer: number
  jumpBufferTimer: number
  jumpsLeft: number
  maxY: number
  alive: boolean
  finished: boolean
  finishedSec: number | null
  lastBellId: number | null
}

export type TsunamiStanding = {
  id: string
  name: string
  colour: string
  y: number
  maxY: number
  alive: boolean
  finished: boolean
  finishedSec: number | null
}

export const TOWER_RADIUS = 3.4
export const SUMMIT_Y = 30.0
export const GRAVITY = -22.5
export const JUMP_VEL = 9.4
export const DOUBLE_JUMP_VEL = 8.4
export const BELL_BOUNCE_MULT = 1.38
export const MAX_ANG_SPEED = 2.05
export const COYOTE_TIME = 0.14
export const JUMP_BUFFER_TIME = 0.14

function seededRng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function wrapAngleDelta(from: number, to: number): number {
  let d = (to - from + Math.PI) % (Math.PI * 2)
  if (d < 0) d += Math.PI * 2
  return d - Math.PI
}

/**
 * Generates a deterministic spiralling Carillon Tower with guaranteed jumpable
 * vertical gaps (<= 1.45 m) and angular steps (<= 0.72 rad).
 */
export function generateCarillonTower(seed: number): CarillonPlatform[] {
  const rng = seededRng(seed || 1)
  const platforms: CarillonPlatform[] = []

  // Broad starter base ledge at ground level
  platforms.push({
    id: 0,
    kind: "stone",
    angle: 0,
    baseAngle: 0,
    y: 0.4,
    baseY: 0.4,
    arcHalf: 0.95,
    radiusOffset: 0.15,
    collapsed: false,
    shakeTimer: 0,
    respawnTimer: 0,
    oscSpeed: 0,
    oscAmp: 0,
    oscPhase: 0,
  })

  let curY = 0.85
  let curAngle = 0.55
  let id = 1

  while (SUMMIT_Y - platforms[platforms.length - 1].y > 1.35) {
    const stepY = 0.92 + rng() * 0.42 // 0.92..1.34 m (strictly <= 1.45 m)
    const stepAngle = 0.44 + rng() * 0.25 // 0.44..0.69 rad (strictly <= 0.72 rad)
    const progress = curY / SUMMIT_Y
    const roll = rng()

    let kind: PlatformKind = "stone"
    if (id >= 3 && roll < 0.22) kind = "bell"
    else if (id >= 4 && progress > 0.2 && roll < 0.42) kind = "scaffold"
    else if (id >= 6 && progress > 0.3 && roll < 0.58) kind = "moving"

    const arcHalf = kind === "bell" ? 0.34 : kind === "scaffold" ? 0.3 : 0.32

    platforms.push({
      id,
      kind,
      angle: curAngle,
      baseAngle: curAngle,
      y: curY,
      baseY: curY,
      arcHalf,
      radiusOffset: 0,
      collapsed: false,
      shakeTimer: 0,
      respawnTimer: 0,
      oscSpeed: kind === "moving" ? 1.1 + rng() * 0.7 : 0,
      oscAmp: kind === "moving" ? 0.26 + rng() * 0.18 : 0,
      oscPhase: rng() * Math.PI * 2,
    })

    curY = Math.min(SUMMIT_Y - 0.95, curY + stepY)
    curAngle += stepAngle
    id++
  }

  // Wide summit belfry platform
  platforms.push({
    id,
    kind: "stone",
    angle: curAngle,
    baseAngle: curAngle,
    y: SUMMIT_Y,
    baseY: SUMMIT_Y,
    arcHalf: 0.95,
    radiusOffset: 0.2,
    collapsed: false,
    shakeTimer: 0,
    respawnTimer: 0,
    oscSpeed: 0,
    oscAmp: 0,
    oscPhase: 0,
  })

  return platforms
}

/**
 * Rising tsunami height curve: holds at -1.2 m during the 3 s warning,
 * then surges upward with gentle wave crests (~0.82 -> 1.15 m/s).
 */
export function tsunamiHeightAt(elapsedSec: number): number {
  if (elapsedSec <= 3.0) return -1.2
  const t = elapsedSec - 3.0
  const base = -1.0 + t * 0.78 + Math.min(t * t * 0.008, 7.5)
  const wave = Math.sin(t * 1.9) * 0.28 + Math.sin(t * 0.7) * 0.18
  return Math.min(SUMMIT_Y - 1.4, base + wave)
}

export function stepPlatforms(platforms: CarillonPlatform[], dt: number, elapsedSec: number): void {
  for (const p of platforms) {
    if (p.kind === "moving") {
      p.angle = p.baseAngle + Math.sin(elapsedSec * p.oscSpeed + p.oscPhase) * p.oscAmp
    }
    if (p.kind === "scaffold") {
      if (p.collapsed) {
        p.respawnTimer -= dt
        if (p.respawnTimer <= 0) {
          p.collapsed = false
          p.shakeTimer = 0
        }
      } else if (p.shakeTimer > 0) {
        p.shakeTimer -= dt
        if (p.shakeTimer <= 0) {
          p.collapsed = true
          p.respawnTimer = 3.0
        }
      }
    }
  }
}

export function createClimberState(startAngle = 0): ClimberState {
  return {
    angle: startAngle,
    y: 0.4,
    angVel: 0,
    vy: 0,
    grounded: true,
    coyoteTimer: COYOTE_TIME,
    jumpBufferTimer: 0,
    jumpsLeft: 2,
    maxY: 0.4,
    alive: true,
    finished: false,
    finishedSec: null,
    lastBellId: null,
  }
}

/**
 * Steps cylindrical climber physics around the Carillon Tower.
 * Includes coyote time, jump buffering, double-jump, bell bounce, and crumbling scaffolds.
 */
export function stepClimberPhysics(
  climber: ClimberState,
  input: { move: number; jumpPressed: boolean },
  platforms: CarillonPlatform[],
  tsunamiY: number,
  elapsedSec: number,
  dt: number,
): { bouncedBellId: number | null; justFinished: boolean; justSwept: boolean } {
  let bouncedBellId: number | null = null
  let justFinished = false
  let justSwept = false
  climber.lastBellId = null

  if (!climber.alive || climber.finished) {
    return { bouncedBellId, justFinished, justSwept }
  }

  // Horizontal angular steering
  const targetVel = Math.max(-1, Math.min(1, input.move)) * MAX_ANG_SPEED
  const accel = climber.grounded ? 14 : 9.5
  climber.angVel += (targetVel - climber.angVel) * (1 - Math.exp(-dt * accel))
  climber.angle += climber.angVel * dt

  // Coyote time & jump buffer
  if (climber.grounded) {
    climber.coyoteTimer = COYOTE_TIME
    climber.jumpsLeft = 2
  } else {
    climber.coyoteTimer = Math.max(0, climber.coyoteTimer - dt)
  }

  if (input.jumpPressed) {
    climber.jumpBufferTimer = JUMP_BUFFER_TIME
  } else {
    climber.jumpBufferTimer = Math.max(0, climber.jumpBufferTimer - dt)
  }

  if (climber.jumpBufferTimer > 0) {
    if (climber.coyoteTimer > 0) {
      climber.vy = JUMP_VEL
      climber.grounded = false
      climber.coyoteTimer = 0
      climber.jumpsLeft = 1
      climber.jumpBufferTimer = 0
    } else if (climber.jumpsLeft > 0) {
      climber.vy = DOUBLE_JUMP_VEL
      climber.jumpsLeft = 0
      climber.jumpBufferTimer = 0
    }
  }

  const prevY = climber.y
  climber.vy += GRAVITY * dt
  climber.y += climber.vy * dt
  climber.grounded = false

  // Land on platforms while descending
  if (climber.vy <= 0) {
    for (const p of platforms) {
      if (p.collapsed) continue
      const angDist = Math.abs(wrapAngleDelta(climber.angle, p.angle))
      if (angDist > p.arcHalf + 0.14) continue
      if (prevY >= p.y - 0.18 && climber.y <= p.y + 0.08) {
        climber.y = p.y
        climber.jumpsLeft = 2
        if (p.kind === "bell") {
          climber.vy = JUMP_VEL * BELL_BOUNCE_MULT
          climber.grounded = false
          climber.lastBellId = p.id
          bouncedBellId = p.id
        } else {
          climber.vy = 0
          climber.grounded = true
          if (p.kind === "scaffold" && p.shakeTimer <= 0) {
            p.shakeTimer = 1.1
          }
        }
        break
      }
    }
  }

  // Prevent dropping below base floor before tsunami arrives
  if (climber.y < 0.0 && tsunamiY < 0.0) {
    climber.y = 0.0
    climber.vy = 0
    climber.grounded = true
    climber.jumpsLeft = 2
  }

  if (climber.y > climber.maxY) climber.maxY = climber.y

  if (climber.y >= SUMMIT_Y - 0.55) {
    climber.finished = true
    climber.finishedSec = Math.max(0.1, elapsedSec)
    justFinished = true
  } else if (elapsedSec > 3.0 && climber.y < tsunamiY - 0.12) {
    climber.alive = false
    justSwept = true
  }

  return { bouncedBellId, justFinished, justSwept }
}

/** Sorts Tsunami Climb standings: finished racers (fastest), living (highest), swept (highest). */
export function sortTsunamiStandings(entries: readonly TsunamiStanding[]): TsunamiStanding[] {
  return [...entries].sort((a, b) => {
    if (a.finished !== b.finished) return a.finished ? -1 : 1
    if (a.finished && b.finished) {
      return (a.finishedSec ?? Infinity) - (b.finishedSec ?? Infinity)
    }
    if (a.alive !== b.alive) return a.alive ? -1 : 1
    if (Math.abs(b.maxY - a.maxY) > 0.05) return b.maxY - a.maxY
    return a.name.localeCompare(b.name)
  })
}
