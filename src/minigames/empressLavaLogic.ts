export type FurnitureKind =
  | "ottoman"
  | "sofa"
  | "armchair"
  | "trolley"
  | "table"
  | "piano"
  | "mantel"
  | "balcony"
  | "chandelier"

export type ParlourItem = {
  id: number
  kind: FurnitureKind
  x: number
  z: number
  baseX: number
  baseZ: number
  halfW: number
  halfD: number
  topY: number
  colour: string
  crumbling: boolean
  collapsed: boolean
  shakeTimer: number
  respawnTimer: number
  swaySpeed: number
  swayAmp: number
  swayPhase: number
}

export type TeacupBoost = {
  id: number
  x: number
  y: number
  z: number
  taken: boolean
}

export type ParlourPlayer = {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  grounded: boolean
  coyoteTimer: number
  jumpBufferTimer: number
  jumpsLeft: number
  boostUntil: number
  alive: boolean
  score: number
  survivalSec: number
}

export type LavaStandingsEntry = {
  id: string
  name: string
  colour: string
  alive: boolean
  score: number
  survivalSec: number
  heightY: number
}

export type LavaWaveState = {
  lavaY: number
  wave: number
  scrambleLeft: number
  label: string
}

export const PARLOUR_HALF_W = 9.5
export const PARLOUR_HALF_D = 7.5
export const LAVA_GRAVITY = -23.0
export const LAVA_JUMP_VEL = 9.2
export const LAVA_DOUBLE_JUMP_VEL = 8.4
export const LAVA_MOVE_SPEED = 5.6
export const LAVA_SCRAMBLE_SEC = 6.0
export const LAVA_COYOTE_TIME = 0.14
export const LAVA_JUMP_BUFFER_TIME = 0.14

const WAVE_HEIGHTS = [0.25, 0.72, 1.16, 1.70, 2.32]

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

/**
 * Generates the Fairmont Empress Victorian Parlour furniture layout with 5 escalating tiers
 * (ottomans -> sofas/armchairs -> tea trolleys/tables -> grand piano/mantel -> balconies/chandeliers).
 */
export function generateEmpressParlour(seed: number): {
  items: ParlourItem[]
  teacups: TeacupBoost[]
} {
  const rng = seededRng(seed || 1)
  const items: ParlourItem[] = []
  let id = 0
  const push = (
    kind: FurnitureKind,
    x: number,
    z: number,
    halfW: number,
    halfD: number,
    topY: number,
    colour: string,
    extra: Partial<ParlourItem> = {},
  ) => {
    items.push({
      id: id++,
      kind,
      x,
      z,
      baseX: x,
      baseZ: z,
      halfW,
      halfD,
      topY,
      colour,
      crumbling: kind === "trolley",
      collapsed: false,
      shakeTimer: 0,
      respawnTimer: 0,
      swaySpeed: 0,
      swayAmp: 0,
      swayPhase: rng() * Math.PI * 2,
      ...extra,
    })
  }

  // Tier 1: Velvet ottomans (0.55 m)
  push("ottoman", -5.6 + (rng() - 0.5) * 0.6, 4.2, 0.9, 0.75, 0.55, "#8f323c")
  push("ottoman", 5.6 + (rng() - 0.5) * 0.6, 4.0, 0.9, 0.75, 0.55, "#326b5c")
  push("ottoman", 0.0, 5.1, 1.05, 0.75, 0.55, "#a37b36")

  // Tier 2: Plush velvet sofas & wingback armchairs (0.95 m)
  push("sofa", -6.2, 1.1, 1.85, 0.85, 0.95, "#7d2934")
  push("sofa", 6.2, 1.1, 1.85, 0.85, 0.95, "#2b5d50")
  push("armchair", -3.0, 2.2, 0.85, 0.85, 0.95, "#8c5c2e")
  push("armchair", 3.0, 2.2, 0.85, 0.85, 0.95, "#6b3859")
  push("sofa", -2.2, -1.6, 1.75, 0.82, 0.95, "#32586b")

  // Tier 3: Crumbling tea trolleys & grand banquet tables (1.38 m)
  push("trolley", -4.6, -2.5, 0.9, 0.68, 1.38, "#c8a35c")
  push("trolley", 4.6, -2.5, 0.9, 0.68, 1.38, "#c8a35c")
  push("table", 0.4, -0.2, 1.75, 1.0, 1.38, "#5d3b26")
  push("trolley", 0.0, 2.8, 0.9, 0.68, 1.38, "#c8a35c")

  // Tier 4: Glossy black grand piano & marble fireplace mantel (1.95 m)
  push("piano", 3.6, -4.6, 1.85, 1.3, 1.95, "#1f1d24")
  push("mantel", -3.8, -5.8, 2.1, 0.72, 1.95, "#d8cbb8")

  // Tier 5: High mezzanine balconies & swaying crystal chandeliers (2.65 m)
  push("balcony", -7.2, -5.0, 1.8, 1.35, 2.65, "#6e4b30")
  push("balcony", 7.2, -5.0, 1.8, 1.35, 2.65, "#6e4b30")
  push("chandelier", 0.0, -3.5, 1.15, 1.15, 2.65, "#f7e09c", {
    swaySpeed: 1.05,
    swayAmp: 0.95,
  })
  push("chandelier", 0.0, 1.5, 1.0, 1.0, 2.65, "#f7e09c", {
    swaySpeed: 1.25,
    swayAmp: 0.85,
  })

  // Golden teacup jump-boost pickups scattered on upper tiers
  const teacups: TeacupBoost[] = [
    { id: 0, x: -6.2, y: 1.45, z: 1.1, taken: false },
    { id: 1, x: 6.2, y: 1.45, z: 1.1, taken: false },
    { id: 2, x: 0.4, y: 1.9, z: -0.2, taken: false },
    { id: 3, x: 3.6, y: 2.45, z: -4.6, taken: false },
  ]

  return { items, teacups }
}

/**
 * Rising lava wave state: 6-second scramble before Wave 1 floods the crimson carpet,
 * climbing through 5 escalating tiers up toward the mezzanine balconies & chandeliers.
 */
export function lavaStateAt(elapsedSec: number): LavaWaveState {
  if (elapsedSec < LAVA_SCRAMBLE_SEC) {
    const left = Math.ceil(LAVA_SCRAMBLE_SEC - elapsedSec)
    return {
      lavaY: -0.35,
      wave: 0,
      scrambleLeft: left,
      label: `Floor is lava in ${left}...`,
    }
  }
  const t = elapsedSec - LAVA_SCRAMBLE_SEC
  const waveIdx = Math.min(WAVE_HEIGHTS.length - 1, Math.floor(t / 13))
  const waveStart = waveIdx * 13
  const waveProgress = Math.min(1, (t - waveStart) / 3.8)
  const prevY = waveIdx === 0 ? -0.35 : WAVE_HEIGHTS[waveIdx - 1]
  const targetY = WAVE_HEIGHTS[waveIdx]
  const ripple = Math.sin(t * 2.2) * 0.04
  return {
    lavaY: prevY + (targetY - prevY) * waveProgress + ripple,
    wave: waveIdx + 1,
    scrambleLeft: 0,
    label: `Wave ${waveIdx + 1} / ${WAVE_HEIGHTS.length}`,
  }
}

export function stepParlourItems(items: ParlourItem[], dt: number, elapsedSec: number): void {
  for (const it of items) {
    if (it.kind === "chandelier" && it.swaySpeed > 0) {
      it.x = it.baseX + Math.sin(elapsedSec * it.swaySpeed + it.swayPhase) * it.swayAmp
    }
    if (it.crumbling) {
      if (it.collapsed) {
        it.respawnTimer -= dt
        if (it.respawnTimer <= 0) {
          it.collapsed = false
          it.shakeTimer = 0
        }
      } else if (it.shakeTimer > 0) {
        it.shakeTimer -= dt
        if (it.shakeTimer <= 0) {
          it.collapsed = true
          it.respawnTimer = 4.0
        }
      }
    }
  }
}

export function createParlourPlayer(x = 0, z = 5.0): ParlourPlayer {
  return {
    x,
    y: 0,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    grounded: true,
    coyoteTimer: LAVA_COYOTE_TIME,
    jumpBufferTimer: 0,
    jumpsLeft: 2,
    boostUntil: 0,
    alive: true,
    score: 0,
    survivalSec: 0,
  }
}

/**
 * Steps 3D AABB parlour movement with coyote time, jump buffer, double-jump,
 * crumbling tea trolleys, golden teacup spring boosts, and lava elimination.
 */
export function stepParlourPlayer(
  p: ParlourPlayer,
  input: { moveX: number; moveZ: number; jumpPressed: boolean },
  items: ParlourItem[],
  teacups: TeacupBoost[],
  lavaY: number,
  elapsedSec: number,
  dt: number,
): { pickedTeacup: boolean; justEliminated: boolean } {
  let pickedTeacup = false
  let justEliminated = false
  if (!p.alive) return { pickedTeacup, justEliminated }

  p.survivalSec = elapsedSec
  const boostMult = elapsedSec < p.boostUntil ? 1.28 : 1.0
  const targetVx = input.moveX * LAVA_MOVE_SPEED
  const targetVz = input.moveZ * LAVA_MOVE_SPEED
  const accel = p.grounded ? 14 : 9
  p.vx += (targetVx - p.vx) * (1 - Math.exp(-dt * accel))
  p.vz += (targetVz - p.vz) * (1 - Math.exp(-dt * accel))
  p.x = Math.max(-PARLOUR_HALF_W + 0.45, Math.min(PARLOUR_HALF_W - 0.45, p.x + p.vx * dt))
  p.z = Math.max(-PARLOUR_HALF_D + 0.45, Math.min(PARLOUR_HALF_D - 0.45, p.z + p.vz * dt))

  if (p.grounded) {
    p.coyoteTimer = LAVA_COYOTE_TIME
    p.jumpsLeft = 2
  } else {
    p.coyoteTimer = Math.max(0, p.coyoteTimer - dt)
  }

  if (input.jumpPressed) p.jumpBufferTimer = LAVA_JUMP_BUFFER_TIME
  else p.jumpBufferTimer = Math.max(0, p.jumpBufferTimer - dt)

  if (p.jumpBufferTimer > 0) {
    if (p.coyoteTimer > 0) {
      p.vy = LAVA_JUMP_VEL * boostMult
      p.grounded = false
      p.coyoteTimer = 0
      p.jumpsLeft = 1
      p.jumpBufferTimer = 0
    } else if (p.jumpsLeft > 0) {
      p.vy = LAVA_DOUBLE_JUMP_VEL * boostMult
      p.jumpsLeft = 0
      p.jumpBufferTimer = 0
    }
  }

  const prevY = p.y
  p.vy += LAVA_GRAVITY * dt
  p.y += p.vy * dt
  p.grounded = false

  if (p.vy <= 0) {
    for (const it of items) {
      if (it.collapsed) continue
      if (Math.abs(p.x - it.x) > it.halfW + 0.28 || Math.abs(p.z - it.z) > it.halfD + 0.28) continue
      if (prevY >= it.topY - 0.22 && p.y <= it.topY + 0.08) {
        p.y = it.topY
        p.vy = 0
        p.grounded = true
        p.jumpsLeft = 2
        if (it.crumbling && it.shakeTimer <= 0) {
          it.shakeTimer = 1.4
        }
        break
      }
    }
  }

  if (p.y < 0) {
    p.y = 0
    p.vy = 0
    p.grounded = true
    p.jumpsLeft = 2
  }

  for (const cup of teacups) {
    if (cup.taken) continue
    if (Math.hypot(p.x - cup.x, p.z - cup.z) < 0.85 && Math.abs(p.y + 0.5 - cup.y) < 1.1) {
      cup.taken = true
      p.boostUntil = elapsedSec + 10.0
      p.score += 150
      pickedTeacup = true
    }
  }

  // Height & survival bonus
  p.score = Math.max(p.score, Math.round(elapsedSec * 15 + p.y * 45))

  if (elapsedSec >= LAVA_SCRAMBLE_SEC && p.y < lavaY - 0.08) {
    p.alive = false
    justEliminated = true
  }

  return { pickedTeacup, justEliminated }
}

export function sortLavaStandings(entries: readonly LavaStandingsEntry[]): LavaStandingsEntry[] {
  return [...entries].sort((a, b) => {
    if (a.alive !== b.alive) return a.alive ? -1 : 1
    if (Math.abs(b.score - a.score) > 0) return b.score - a.score
    if (Math.abs(b.survivalSec - a.survivalSec) > 0.05) return b.survivalSec - a.survivalSec
    return a.name.localeCompare(b.name)
  })
}
