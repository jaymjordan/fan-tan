import {
  fetchPartyMystery,
  openPartyStream,
  sendPartyMysteryDropLantern,
  sendPartyMysteryFinish,
  sendPartyMysteryPickupLantern,
  sendPartyMysteryState,
  startPartyMystery,
  type MysteryPayload,
  type MysteryRole,
  type PartySession,
} from "../game/party"

export type MysteryFinish = {
  winner: "innocents" | "hero" | "culprit"
  playerWon: boolean
  role: MysteryRole
  wasHero: boolean
  coins: number
  streak: number
}

const STREAK_KEY = "lantern-days-mystery-streak"
const ROUND_SECONDS = 150
const MAP_W = 920
const MAP_H = 620

type Wall = { x: number; y: number; w: number; h: number; label?: string }

const WALLS: Wall[] = [
  // Outer Chinatown & Market Square perimeter
  { x: 0, y: 0, w: MAP_W, h: 24 },
  { x: 0, y: MAP_H - 24, w: MAP_W, h: 24 },
  { x: 0, y: 24, w: 24, h: MAP_H - 48 },
  { x: MAP_W - 24, y: 24, w: 24, h: MAP_H - 48 },
  // West Tea House & Alcove walls
  { x: 120, y: 100, w: 120, h: 36, label: "Tea House" },
  { x: 120, y: 210, w: 36, h: 160 },
  { x: 120, y: 450, w: 140, h: 36 },
  // Fan Tan Alley narrow twin-brick blocks (north & south)
  { x: 340, y: 90, w: 96, h: 165, label: "Brick Shop" },
  { x: 340, y: 345, w: 96, h: 185, label: "Silk Store" },
  { x: 500, y: 90, w: 96, h: 185, label: "Apothecary" },
  { x: 500, y: 365, w: 96, h: 165, label: "Curio Hall" },
  // Market Square courtyard pillars & east arch alcoves
  { x: 690, y: 115, w: 110, h: 38, label: "Archway" },
  { x: 710, y: 265, w: 72, h: 72, label: "Fountain" },
  { x: 690, y: 460, w: 110, h: 38 },
]

const LANTERNS: Array<{ x: number; y: number; r: number }> = [
  { x: 74, y: 74, r: 125 },
  { x: 290, y: 160, r: 130 },
  { x: 468, y: 180, r: 140 },
  { x: 468, y: 310, r: 155 },
  { x: 468, y: 440, r: 140 },
  { x: 645, y: 300, r: 150 },
  { x: 845, y: 190, r: 135 },
  { x: 845, y: 430, r: 135 },
  { x: 290, y: 470, r: 130 },
]

const SPAWNS: Array<{ x: number; y: number }> = [
  { x: 76, y: 305 },
  { x: 205, y: 165 },
  { x: 215, y: 410 },
  { x: 468, y: 62 },
  { x: 468, y: 558 },
  { x: 645, y: 195 },
  { x: 645, y: 415 },
  { x: 842, y: 310 },
]

const SUSPECT_NAMES = [
  "You",
  "Lin",
  "Mae",
  "Arthur",
  "Nadia",
  "Theo",
  "Sora",
  "Jasper",
]

const SUSPECT_COLOURS = [
  "#f4d06f",
  "#7ec8e3",
  "#e8998d",
  "#9ad1a6",
  "#c6a8e8",
  "#f2a65a",
  "#a3c4bc",
  "#d982b5",
]

type Suspect = {
  id: string
  name: string
  colour: string
  isPlayer: boolean
  isRemote: boolean
  x: number
  y: number
  vx: number
  vy: number
  aim: number
  role: MysteryRole
  alive: boolean
  armed: boolean
  hero: boolean
  coins: number
  speedBoostUntil: number
  cooldown: number
  fanCooldown: number
  alertUntil: number
  aiTarget: { x: number; y: number }
  aiPauseUntil: number
  aiNextRoleAction: number
}

type Coin = { x: number; y: number; taken: boolean }
type Beam = { x1: number; y1: number; x2: number; y2: number; colour: string; life: number }
type PaperFan = { x: number; y: number; vx: number; vy: number; ownerId: string; life: number; spin: number }

export function loadMysteryStreak(): number {
  try {
    return Math.max(0, Number(localStorage.getItem(STREAK_KEY) ?? "0") || 0)
  } catch {
    return 0
  }
}

function saveMysteryStreak(won: boolean): number {
  const next = won ? loadMysteryStreak() + 1 : 0
  try {
    localStorage.setItem(STREAK_KEY, String(next))
  } catch {
    /* ignore storage errors */
  }
  return next
}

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

function circleHitsWall(x: number, y: number, r: number): boolean {
  for (const w of WALLS) {
    const cx = Math.max(w.x, Math.min(x, w.x + w.w))
    const cy = Math.max(w.y, Math.min(y, w.y + w.h))
    const dx = x - cx
    const dy = y - cy
    if (dx * dx + dy * dy < r * r) return true
  }
  return false
}

function segmentHitsWall(x1: number, y1: number, x2: number, y2: number): { hit: boolean; hx: number; hy: number } {
  const dist = Math.hypot(x2 - x1, y2 - y1)
  const steps = Math.max(2, Math.ceil(dist / 6))
  for (let i = 1; i <= steps; i++) {
    const t = i / steps
    const px = x1 + (x2 - x1) * t
    const py = y1 + (y2 - y1) * t
    if (circleHitsWall(px, py, 2)) {
      return { hit: true, hx: px, hy: py }
    }
  }
  return { hit: false, hx: x2, hy: y2 }
}

function hasLineOfSight(x1: number, y1: number, x2: number, y2: number): boolean {
  return !segmentHitsWall(x1, y1, x2, y2).hit
}

function moveWithWalls(s: { x: number; y: number }, dx: number, dy: number, r = 13): void {
  if (!circleHitsWall(s.x + dx, s.y, r)) s.x += dx
  if (!circleHitsWall(s.x, s.y + dy, r)) s.y += dy
}

export function launchFanTanMystery(opts: {
  coopSession: PartySession | null
  muted?: boolean
  onFinish: (result: MysteryFinish) => void
  onClose: () => void
}): () => void {
  const { coopSession, onFinish, onClose } = opts
  let muted = Boolean(opts.muted)
  let audioCtx: AudioContext | null = null

  function tone(freq: number, dur: number, type: OscillatorType = "sine", gainVal = 0.045): void {
    if (muted) return
    try {
      audioCtx ??= new AudioContext()
      if (audioCtx.state === "suspended") void audioCtx.resume()
      const osc = audioCtx.createOscillator()
      const gain = audioCtx.createGain()
      osc.type = type
      osc.frequency.value = freq
      gain.gain.setValueAtTime(gainVal, audioCtx.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur)
      osc.connect(gain).connect(audioCtx.destination)
      osc.start()
      osc.stop(audioCtx.currentTime + dur)
    } catch {
      /* ignore audio errors */
    }
  }

  const overlay = document.createElement("div")
  overlay.setAttribute("role", "dialog")
  overlay.setAttribute("aria-label", "Fan Tan Mystery")
  overlay.style.cssText = [
    "position:fixed",
    "inset:0",
    "z-index:1200",
    "display:flex",
    "align-items:center",
    "justify-content:center",
    "background:rgba(12,9,10,0.88)",
    "backdrop-filter:blur(6px)",
    "padding:14px",
    "font-family:system-ui,-apple-system,sans-serif",
    "color:#f5ebd8",
  ].join(";")

  const card = document.createElement("div")
  card.style.cssText = [
    "width:min(980px,100%)",
    "background:#1a1314",
    "border:1px solid #c85a32",
    "border-radius:14px",
    "padding:14px",
    "box-shadow:0 24px 60px rgba(0,0,0,0.72)",
    "display:flex",
    "flex-direction:column",
    "gap:10px",
  ].join(";")

  card.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
      <div>
        <div style="font-family:Georgia,serif;font-size:1.25rem;color:#f3c87a;font-weight:700;">Fan Tan Mystery</div>
        <div style="font-size:0.78rem;color:#c9b8a3;">Chinatown & Market Square · 8 Suspects · Lantern Stealth Deduction</div>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <span data-my-role style="padding:4px 10px;border-radius:999px;font-size:0.78rem;font-weight:700;background:#2b1f21;color:#f3c87a;">Role: Choosing...</span>
        <span data-my-timer style="padding:4px 10px;border-radius:999px;font-size:0.82rem;font-weight:700;background:#241b1c;color:#f5ebd8;">2:30</span>
        ${coopSession ? `<button type="button" class="btn" data-my-party>Start Party Round</button>` : ""}
        <button type="button" class="btn" data-my-sound>${muted ? "Sound: Off" : "Sound: On"}</button>
        <button type="button" class="btn" data-my-close>Leave alley</button>
      </div>
    </div>
    <div style="position:relative;width:100%;aspect-ratio:920/620;background:#0e090a;border-radius:10px;overflow:hidden;border:1px solid #3c2824;">
      <canvas data-my-canvas width="${MAP_W}" height="${MAP_H}" style="width:100%;height:100%;display:block;"></canvas>
      <div data-my-lobby style="position:absolute;inset:0;background:rgba(14,9,10,0.9);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:18px;text-align:center;">
        <div style="color:#e8998d;font-size:0.82rem;letter-spacing:0.08em;text-transform:uppercase;">Lantern-Lit Social Deduction</div>
        <h2 style="margin:0;font-family:Georgia,serif;font-size:1.7rem;color:#f3c87a;">Choose Your Role in the Alley</h2>
        <p style="margin:0;max-width:560px;font-size:0.9rem;color:#d6c7b4;line-height:1.45;">
          Explore narrow brick corridors, collect 15 Lantern Coins as an Innocent, fire the Brass Stun-Lantern as Detective, or stalk isolated suspects as the Culprit.
        </p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;">
          <button type="button" class="btn" data-my-pick="random" style="background:#8a2c24;border-color:#d46850;">Random Role</button>
          <button type="button" class="btn" data-my-pick="innocent">Innocent</button>
          <button type="button" class="btn" data-my-pick="detective">Detective</button>
          <button type="button" class="btn" data-my-pick="culprit">Culprit</button>
        </div>
        <div style="font-size:0.76rem;color:#a89683;">WASD / Arrows move · Mouse / Space act · Shift / Right-Click throw Paper Fan · Q holster weapon</div>
      </div>
      <div data-my-reveal style="position:absolute;inset:0;background:rgba(14,9,10,0.92);display:none;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:20px;text-align:center;"></div>
    </div>
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
      <div data-my-hud style="font-size:0.82rem;color:#d6c7b4;">Coins: 0/15 · Alive: 8/8 · Win Streak: ${loadMysteryStreak()}</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        <button type="button" class="btn" data-my-action>Action (Space)</button>
        <button type="button" class="btn" data-my-fan style="display:none;">Paper Fan (Shift)</button>
        <button type="button" class="btn" data-my-holster style="display:none;">Holster (Q)</button>
      </div>
    </div>
  `
  overlay.appendChild(card)
  document.body.appendChild(overlay)

  const canvas = card.querySelector("[data-my-canvas]") as HTMLCanvasElement
  const ctx = canvas.getContext("2d")!
  const lobbyEl = card.querySelector("[data-my-lobby]") as HTMLElement
  const revealEl = card.querySelector("[data-my-reveal]") as HTMLElement
  const roleBadgeEl = card.querySelector("[data-my-role]") as HTMLElement
  const timerEl = card.querySelector("[data-my-timer]") as HTMLElement
  const hudEl = card.querySelector("[data-my-hud]") as HTMLElement
  const soundBtn = card.querySelector("[data-my-sound]") as HTMLButtonElement
  const partyBtn = card.querySelector("[data-my-party]") as HTMLButtonElement | null
  const actionBtn = card.querySelector("[data-my-action]") as HTMLButtonElement
  const fanBtn = card.querySelector("[data-my-fan]") as HTMLButtonElement
  const holsterBtn = card.querySelector("[data-my-holster]") as HTMLButtonElement

  let phase: "lobby" | "play" | "reveal" = "lobby"
  let roundTime = ROUND_SECONDS
  let seed = 104729
  let rng = mulberry32(seed)
  let streak = loadMysteryStreak()
  let suspects: Suspect[] = []
  let coins: Coin[] = []
  let beams: Beam[] = []
  let fans: PaperFan[] = []
  let droppedLantern: { x: number; y: number } | null = null
  let lastAlertPing: { x: number; y: number; life: number } | null = null
  let selfId = "local-player"
  let remotePlayers: MysteryPayload["players"] = []
  let lastSyncAt = 0
  let pulseTimer = 0
  let stepTimer = 0
  let touchMove = { x: 0, y: 0 }
  let touchStart: { id: number; x: number; y: number } | null = null
  const keys = new Set<string>()
  let mouseAim = { x: MAP_W / 2, y: MAP_H / 2 }

  soundBtn.addEventListener("click", () => {
    muted = !muted
    soundBtn.textContent = muted ? "Sound: Off" : "Sound: On"
  })

  function playerSuspect(): Suspect {
    return suspects[0]
  }

  function pickAiWaypoint(rand: () => number): { x: number; y: number } {
    for (let i = 0; i < 20; i++) {
      const x = 50 + rand() * (MAP_W - 100)
      const y = 50 + rand() * (MAP_H - 100)
      if (!circleHitsWall(x, y, 16)) return { x, y }
    }
    return { x: 468, y: 310 }
  }

  function spawnCoins(rand: () => number): void {
    coins = []
    let tries = 0
    while (coins.length < 24 && tries < 400) {
      tries++
      const x = 48 + rand() * (MAP_W - 96)
      const y = 48 + rand() * (MAP_H - 96)
      if (circleHitsWall(x, y, 16)) continue
      if (coins.some((c) => Math.hypot(c.x - x, c.y - y) < 55)) continue
      coins.push({ x, y, taken: false })
    }
  }

  function updateRoleControls(): void {
    const p = playerSuspect()
    if (!p) return
    const label = p.hero ? "Hero (Stun-Lantern)" : p.role === "culprit" ? "Culprit" : p.role === "detective" ? "Detective" : "Innocent"
    const badgeColour = p.role === "culprit" ? "#8a2c24" : p.role === "detective" || p.hero ? "#255e4b" : "#3a3048"
    roleBadgeEl.textContent = `Role: ${label}`
    roleBadgeEl.style.background = badgeColour
    fanBtn.style.display = p.role === "culprit" ? "inline-block" : "none"
    holsterBtn.style.display = p.role === "culprit" || p.role === "detective" || p.hero ? "inline-block" : "none"
    holsterBtn.textContent = p.armed ? "Holster (Q)" : "Draw Weapon (Q)"
    actionBtn.textContent =
      p.role === "culprit" ? "Shadow Tag (Space)" : p.role === "detective" || p.hero ? "Stun-Lantern (Space)" : "Collect Coins"
  }

  function startRound(preferred: MysteryRole | "random", customSeed?: number, forcedRole?: MysteryRole): void {
    seed = customSeed ?? Math.floor(Math.random() * 1000000) + 1
    rng = mulberry32(seed)
    roundTime = ROUND_SECONDS
    beams = []
    fans = []
    droppedLantern = null
    lastAlertPing = null
    phase = "play"
    lobbyEl.style.display = "none"
    revealEl.style.display = "none"

    const roles: MysteryRole[] = ["culprit", "detective", "innocent", "innocent", "innocent", "innocent", "innocent", "innocent"]
    for (let i = roles.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      ;[roles[i], roles[j]] = [roles[j], roles[i]]
    }

    const chosenRole: MysteryRole = forcedRole ?? (preferred === "random" ? roles[0] : preferred)
    if (roles[0] !== chosenRole) {
      const swapIdx = roles.indexOf(chosenRole)
      if (swapIdx >= 0) {
        ;[roles[0], roles[swapIdx]] = [roles[swapIdx], roles[0]]
      } else {
        roles[0] = chosenRole
      }
    }

    const shuffledSpawns = [...SPAWNS]
    for (let i = shuffledSpawns.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      ;[shuffledSpawns[i], shuffledSpawns[j]] = [shuffledSpawns[j], shuffledSpawns[i]]
    }

    suspects = SUSPECT_NAMES.map((name, idx) => {
      const role = roles[idx]
      const sp = shuffledSpawns[idx]
      return {
        id: idx === 0 ? selfId : `ai-${idx}`,
        name,
        colour: SUSPECT_COLOURS[idx],
        isPlayer: idx === 0,
        isRemote: false,
        x: sp.x,
        y: sp.y,
        vx: 0,
        vy: 0,
        aim: 0,
        role,
        alive: true,
        armed: role === "detective",
        hero: false,
        coins: 0,
        speedBoostUntil: 0,
        cooldown: 0,
        fanCooldown: 0,
        alertUntil: 0,
        aiTarget: pickAiWaypoint(rng),
        aiPauseUntil: 0,
        aiNextRoleAction: 2 + rng() * 3,
      }
    })

    spawnCoins(rng)
    updateRoleControls()
    tone(220, 0.25, "triangle", 0.04)
  }

  function finishRound(winner: "innocents" | "hero" | "culprit", winReason: string, syncParty = true): void {
    if (phase === "reveal") return
    phase = "reveal"
    const p = playerSuspect()
    const playerWon =
      (winner === "culprit" && p.role === "culprit") ||
      ((winner === "innocents" || winner === "hero") && p.role !== "culprit")
    streak = saveMysteryStreak(playerWon)
    tone(playerWon ? 523.25 : 146.83, 0.35, "triangle", 0.055)
    setTimeout(() => tone(playerWon ? 659.25 : 110, 0.45, "sine", 0.05), 140)

    if (coopSession && syncParty) {
      void sendPartyMysteryFinish(coopSession, winner, winReason).catch(() => {})
    }

    const culprit = suspects.find((s) => s.role === "culprit")
    const detective = suspects.find((s) => s.role === "detective")
    const hero = suspects.find((s) => s.hero)
    const banner =
      winner === "culprit"
        ? "Culprit Claims the Alley"
        : winner === "hero"
          ? "Hero Catches the Culprit"
          : "Innocents Outlast the Night"

    revealEl.style.display = "flex"
    revealEl.innerHTML = `
      <div style="color:${playerWon ? "#7dcea0" : "#e8998d"};font-size:0.86rem;letter-spacing:0.08em;text-transform:uppercase;">
        ${playerWon ? "Victory" : "Caught in the Dark"}
      </div>
      <h2 style="margin:0;font-family:Georgia,serif;font-size:1.7rem;color:#f3c87a;">${banner}</h2>
      <div style="font-size:0.94rem;color:#d6c7b4;">${winReason}</div>
      <div style="background:#261b1c;border:1px solid #593b35;border-radius:10px;padding:12px 18px;font-size:0.88rem;line-height:1.6;">
        <div>Culprit: <strong style="color:#e8998d;">${culprit?.name ?? "Unknown"}</strong></div>
        <div>Detective: <strong style="color:#7ec8e3;">${detective?.name ?? "Unknown"}</strong></div>
        ${hero ? `<div>Hero: <strong style="color:#f4d06f;">${hero.name}</strong></div>` : ""}
        <div>Your Coins: <strong>${p.coins}</strong> · Win Streak: <strong style="color:#f3c87a;">${streak}</strong></div>
      </div>
      <div style="display:flex;gap:10px;margin-top:4px;">
        <button type="button" class="btn" data-my-next style="background:#255e4b;border-color:#7dcea0;">Play Next Round</button>
        <button type="button" class="btn" data-my-exit>Leave alley</button>
      </div>
    `
    revealEl.querySelector("[data-my-next]")?.addEventListener("click", () => {
      revealEl.style.display = "none"
      lobbyEl.style.display = "flex"
      phase = "lobby"
    })
    revealEl.querySelector("[data-my-exit]")?.addEventListener("click", () => {
      cleanup()
      onClose()
    })

    onFinish({
      winner,
      playerWon,
      role: p.role,
      wasHero: p.hero,
      coins: p.coins,
      streak,
    })
  }

  function alertWitnesses(cx: number, cy: number, culpritId: string): void {
    lastAlertPing = { x: cx, y: cy, life: 6 }
    for (const s of suspects) {
      if (!s.alive || s.id === culpritId) continue
      if (Math.hypot(s.x - cx, s.y - cy) < 260 && hasLineOfSight(s.x, s.y, cx, cy)) {
        s.alertUntil = 4.0
        if (!s.isPlayer && s.role === "innocent") {
          s.aiTarget = pickAiWaypoint(rng)
        }
      }
    }
  }

  function knockOut(target: Suspect, byRole: MysteryRole): void {
    if (!target.alive) return
    target.alive = false
    tone(140, 0.25, "sawtooth", 0.05)
    if (target.role === "detective" || target.hero) {
      droppedLantern = { x: target.x, y: target.y }
      lastAlertPing = { x: target.x, y: target.y, life: 8 }
      if (coopSession && target.isPlayer) {
        void sendPartyMysteryDropLantern(coopSession, target.x, target.y).catch(() => {})
      }
    }
    if (target.role === "culprit") {
      const hasHero = suspects.some((s) => s.hero && s.alive)
      finishRound(hasHero ? "hero" : "innocents", `${byRole === "detective" ? "Detective" : "Hero"} stunned the Culprit!`)
      return
    }
    const livingNonCulprits = suspects.filter((s) => s.alive && s.role !== "culprit")
    if (livingNonCulprits.length === 0) {
      finishRound("culprit", "Every suspect in Fan Tan Alley was knocked out.")
    }
  }

  function fireLantern(shooter: Suspect): void {
    if (!shooter.alive || shooter.cooldown > 0) return
    if (shooter.role !== "detective" && !shooter.hero) return
    shooter.armed = true
    shooter.cooldown = 3.0
    updateRoleControls()
    tone(640, 0.18, "triangle", 0.05)

    const maxRange = 360
    const endX = shooter.x + Math.cos(shooter.aim) * maxRange
    const endY = shooter.y + Math.sin(shooter.aim) * maxRange
    const wallHit = segmentHitsWall(shooter.x, shooter.y, endX, endY)
    let hitX = wallHit.hx
    let hitY = wallHit.hy
    let hitTarget: Suspect | null = null
    let bestDist = Math.hypot(hitX - shooter.x, hitY - shooter.y)

    for (const s of suspects) {
      if (!s.alive || s.id === shooter.id) continue
      const dx = s.x - shooter.x
      const dy = s.y - shooter.y
      const proj = dx * Math.cos(shooter.aim) + dy * Math.sin(shooter.aim)
      if (proj < 0 || proj > bestDist) continue
      const perp = Math.abs(-dx * Math.sin(shooter.aim) + dy * Math.cos(shooter.aim))
      if (perp <= 16) {
        bestDist = proj
        hitTarget = s
        hitX = shooter.x + Math.cos(shooter.aim) * proj
        hitY = shooter.y + Math.sin(shooter.aim) * proj
      }
    }

    beams.push({ x1: shooter.x, y1: shooter.y, x2: hitX, y2: hitY, colour: "#f7d458", life: 0.28 })
    if (hitTarget) {
      if (hitTarget.role === "culprit") {
        knockOut(hitTarget, shooter.role)
      } else {
        knockOut(hitTarget, shooter.role)
        knockOut(shooter, shooter.role)
      }
    }
  }

  function performShadowTag(culprit: Suspect): void {
    if (!culprit.alive || culprit.role !== "culprit" || culprit.cooldown > 0) return
    culprit.armed = true
    culprit.cooldown = 1.6
    updateRoleControls()
    tone(190, 0.14, "sawtooth", 0.045)

    let nearest: Suspect | null = null
    let best = 46
    for (const s of suspects) {
      if (!s.alive || s.id === culprit.id) continue
      const d = Math.hypot(s.x - culprit.x, s.y - culprit.y)
      if (d < best && hasLineOfSight(culprit.x, culprit.y, s.x, s.y)) {
        best = d
        nearest = s
      }
    }
    if (nearest) {
      beams.push({ x1: culprit.x, y1: culprit.y, x2: nearest.x, y2: nearest.y, colour: "#e85a4f", life: 0.22 })
      alertWitnesses(nearest.x, nearest.y, culprit.id)
      knockOut(nearest, "culprit")
    }
  }

  function throwPaperFan(culprit: Suspect): void {
    if (!culprit.alive || culprit.role !== "culprit" || culprit.fanCooldown > 0) return
    culprit.armed = true
    culprit.fanCooldown = 6.0
    updateRoleControls()
    tone(420, 0.12, "sine", 0.04)
    fans.push({
      x: culprit.x + Math.cos(culprit.aim) * 16,
      y: culprit.y + Math.sin(culprit.aim) * 16,
      vx: Math.cos(culprit.aim) * 340,
      vy: Math.sin(culprit.aim) * 340,
      ownerId: culprit.id,
      life: 1.8,
      spin: 0,
    })
  }

  function toggleHolster(): void {
    const p = playerSuspect()
    if (!p || !p.alive) return
    if (p.role === "culprit" || p.role === "detective" || p.hero) {
      p.armed = !p.armed
      updateRoleControls()
    }
  }

  function triggerPrimaryAction(): void {
    if (phase !== "play") return
    const p = playerSuspect()
    if (!p || !p.alive) return
    if (p.role === "culprit") performShadowTag(p)
    else if (p.role === "detective" || p.hero) fireLantern(p)
  }

  card.querySelectorAll("[data-my-pick]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const pick = (btn as HTMLElement).dataset.myPick as MysteryRole | "random"
      startRound(pick)
    })
  })

  actionBtn.addEventListener("click", triggerPrimaryAction)
  fanBtn.addEventListener("click", () => {
    if (phase === "play") throwPaperFan(playerSuspect())
  })
  holsterBtn.addEventListener("click", toggleHolster)

  partyBtn?.addEventListener("click", () => {
    if (!coopSession) return
    void startPartyMystery(coopSession)
      .then((res) => {
        startRound("random", res.seed, res.selfRole)
      })
      .catch(() => {})
  })

  canvas.addEventListener("mousemove", (ev) => {
    const rect = canvas.getBoundingClientRect()
    mouseAim = {
      x: ((ev.clientX - rect.left) / Math.max(1, rect.width)) * MAP_W,
      y: ((ev.clientY - rect.top) / Math.max(1, rect.height)) * MAP_H,
    }
  })
  canvas.addEventListener("mousedown", (ev) => {
    if (phase !== "play") return
    if (ev.button === 2) {
      ev.preventDefault()
      throwPaperFan(playerSuspect())
    } else if (ev.button === 0) {
      triggerPrimaryAction()
    }
  })
  canvas.addEventListener("contextmenu", (ev) => ev.preventDefault())

  canvas.addEventListener("touchstart", (ev) => {
    const t = ev.changedTouches[0]
    if (!t) return
    touchStart = { id: t.identifier, x: t.clientX, y: t.clientY }
  })
  canvas.addEventListener("touchmove", (ev) => {
    if (!touchStart) return
    const t = Array.from(ev.changedTouches).find((item) => item.identifier === touchStart?.id)
    if (!t) return
    const dx = t.clientX - touchStart.x
    const dy = t.clientY - touchStart.y
    const mag = Math.hypot(dx, dy)
    touchMove = mag > 8 ? { x: dx / Math.max(24, mag), y: dy / Math.max(24, mag) } : { x: 0, y: 0 }
  })
  canvas.addEventListener("touchend", () => {
    touchStart = null
    touchMove = { x: 0, y: 0 }
  })

  const onKeyDown = (e: KeyboardEvent) => {
    e.stopPropagation()
    e.stopImmediatePropagation()
    if (e.code === "Escape") {
      e.preventDefault()
      cleanup()
      onClose()
      return
    }
    keys.add(e.code)
    if (phase !== "play") return
    if (e.code === "Space") {
      e.preventDefault()
      triggerPrimaryAction()
    } else if (e.code === "ShiftLeft" || e.code === "ShiftRight") {
      e.preventDefault()
      throwPaperFan(playerSuspect())
    } else if (e.code === "KeyQ") {
      e.preventDefault()
      toggleHolster()
    }
  }
  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.code)
  }
  window.addEventListener("keydown", onKeyDown, true)
  window.addEventListener("keyup", onKeyUp, true)
  card.querySelector("[data-my-close]")?.addEventListener("click", () => {
    cleanup()
    onClose()
  })

  function applyMysteryPayload(payload: MysteryPayload): void {
    selfId = payload.selfId
    remotePlayers = payload.players
    if (payload.droppedLantern && !payload.droppedLantern.pickedBy) {
      droppedLantern = { x: payload.droppedLantern.x, y: payload.droppedLantern.y }
    } else if (payload.droppedLantern?.pickedBy) {
      droppedLantern = null
    }
    if (payload.seed && payload.seed !== seed && payload.startAt > 0) {
      startRound("random", payload.seed, payload.selfRole)
    }
    if (payload.winner && phase === "play") {
      finishRound(payload.winner, payload.winReason || "Round resolved by party room.", false)
    }
  }

  let closeStream: (() => void) | null = null
  let pollTimer = 0
  if (coopSession) {
    closeStream = openPartyStream(
      coopSession,
      () => {},
      () => {
        if (!pollTimer) {
          pollTimer = window.setInterval(() => {
            void fetchPartyMystery(coopSession).then(applyMysteryPayload).catch(() => {})
          }, 260)
        }
      },
      undefined,
      undefined,
      undefined,
      undefined,
      applyMysteryPayload,
    )
    void fetchPartyMystery(coopSession).then(applyMysteryPayload).catch(() => {})
  }

  function stepAi(s: Suspect, dt: number): void {
    if (!s.alive || s.isPlayer || s.isRemote) return
    s.aiNextRoleAction -= dt
    const culprit = suspects.find((o) => o.role === "culprit" && o.alive)

    if (s.role === "detective" || s.hero) {
      if (culprit && culprit.armed && hasLineOfSight(s.x, s.y, culprit.x, culprit.y)) {
        s.aim = Math.atan2(culprit.y - s.y, culprit.x - s.x)
        if (s.cooldown <= 0 && s.aiNextRoleAction <= 0) {
          fireLantern(s)
          s.aiNextRoleAction = 2.2
        }
      } else if (lastAlertPing && Math.hypot(lastAlertPing.x - s.x, lastAlertPing.y - s.y) > 36) {
        s.aiTarget = { x: lastAlertPing.x, y: lastAlertPing.y }
      }
    } else if (s.role === "culprit") {
      const nearby = suspects.filter(
        (o) => o.alive && o.id !== s.id && Math.hypot(o.x - s.x, o.y - s.y) < 170 && hasLineOfSight(s.x, s.y, o.x, o.y),
      )
      const victim = nearby.length === 1 ? nearby[0] : null
      if (victim) {
        s.armed = true
        s.aim = Math.atan2(victim.y - s.y, victim.x - s.x)
        s.aiTarget = { x: victim.x, y: victim.y }
        if (Math.hypot(victim.x - s.x, victim.y - s.y) < 42 && s.cooldown <= 0) {
          performShadowTag(s)
        } else if (s.fanCooldown <= 0 && s.aiNextRoleAction <= 0 && Math.hypot(victim.x - s.x, victim.y - s.y) < 150) {
          throwPaperFan(s)
          s.aiNextRoleAction = 4
        }
      } else {
        s.armed = false
      }
    } else if (droppedLantern && !s.hero) {
      s.aiTarget = { x: droppedLantern.x, y: droppedLantern.y }
    }

    if (s.aiPauseUntil > 0) {
      s.aiPauseUntil -= dt
      return
    }
    const dx = s.aiTarget.x - s.x
    const dy = s.aiTarget.y - s.y
    const dist = Math.hypot(dx, dy)
    if (dist < 18) {
      s.aiTarget = pickAiWaypoint(rng)
      s.aiPauseUntil = 0.4 + rng() * 0.8
      return
    }
    const speed = s.alertUntil > 0 ? 142 : 108
    const stepX = (dx / dist) * speed * dt
    const stepY = (dy / dist) * speed * dt
    const beforeX = s.x
    const beforeY = s.y
    moveWithWalls(s, stepX, stepY)
    s.aim = Math.atan2(dy, dx)
    if (Math.hypot(s.x - beforeX, s.y - beforeY) < 0.3) {
      s.aiTarget = pickAiWaypoint(rng)
    }
  }

  function update(dt: number, nowSec: number): void {
    if (phase !== "play") return
    roundTime = Math.max(0, roundTime - dt)
    if (roundTime <= 0) {
      finishRound("innocents", "Time expired! The Innocents survived until dawn.")
      return
    }

    pulseTimer -= dt
    if (pulseTimer <= 0) {
      pulseTimer = roundTime <= 15 ? 0.8 : 1.8
      tone(roundTime <= 15 ? 310 : 72, 0.08, "sine", roundTime <= 15 ? 0.035 : 0.02)
    }

    if (lastAlertPing) {
      lastAlertPing.life -= dt
      if (lastAlertPing.life <= 0) lastAlertPing = null
    }

    const p = playerSuspect()
    if (p.alive) {
      let mx = touchMove.x
      let my = touchMove.y
      if (keys.has("KeyW") || keys.has("ArrowUp")) my -= 1
      if (keys.has("KeyS") || keys.has("ArrowDown")) my += 1
      if (keys.has("KeyA") || keys.has("ArrowLeft")) mx -= 1
      if (keys.has("KeyD") || keys.has("ArrowRight")) mx += 1
      const mag = Math.hypot(mx, my)
      if (mag > 0.01) {
        const speed = (nowSec < p.speedBoostUntil ? 185 : 132) * dt
        moveWithWalls(p, (mx / mag) * speed, (my / mag) * speed)
        stepTimer -= dt
        if (stepTimer <= 0) {
          stepTimer = 0.28
          tone(130, 0.03, "triangle", 0.012)
        }
      }
      p.aim = Math.atan2(mouseAim.y - p.y, mouseAim.x - p.x)
    }

    for (const s of suspects) {
      s.cooldown = Math.max(0, s.cooldown - dt)
      s.fanCooldown = Math.max(0, s.fanCooldown - dt)
      s.alertUntil = Math.max(0, s.alertUntil - dt)
      stepAi(s, dt)

      if (!s.alive) continue
      for (const c of coins) {
        if (!c.taken && Math.hypot(s.x - c.x, s.y - c.y) < 18) {
          c.taken = true
          s.coins++
          if (s.isPlayer) {
            tone(784, 0.09, "sine", 0.035)
            if (s.coins === 15) {
              s.speedBoostUntil = nowSec + 10
              tone(1046.5, 0.2, "triangle", 0.05)
            }
          }
        }
      }
      if (droppedLantern && s.role === "innocent" && !s.hero && Math.hypot(s.x - droppedLantern.x, s.y - droppedLantern.y) < 20) {
        s.hero = true
        s.armed = true
        droppedLantern = null
        if (s.isPlayer) {
          tone(880, 0.22, "triangle", 0.05)
          updateRoleControls()
          if (coopSession) void sendPartyMysteryPickupLantern(coopSession).catch(() => {})
        }
      }
    }

    for (let i = fans.length - 1; i >= 0; i--) {
      const f = fans[i]
      f.x += f.vx * dt
      f.y += f.vy * dt
      f.life -= dt
      f.spin += dt * 14
      if (f.life <= 0 || circleHitsWall(f.x, f.y, 6)) {
        fans.splice(i, 1)
        continue
      }
      for (const s of suspects) {
        if (!s.alive || s.id === f.ownerId) continue
        if (Math.hypot(s.x - f.x, s.y - f.y) < 16) {
          alertWitnesses(s.x, s.y, f.ownerId)
          knockOut(s, "culprit")
          fans.splice(i, 1)
          break
        }
      }
    }

    for (let i = beams.length - 1; i >= 0; i--) {
      beams[i].life -= dt
      if (beams[i].life <= 0) beams.splice(i, 1)
    }

    if (coopSession && nowSec - lastSyncAt > 0.14) {
      lastSyncAt = nowSec
      void sendPartyMysteryState(coopSession, {
        x: Math.round(p.x),
        y: Math.round(p.y),
        alive: p.alive,
        armed: p.armed,
        coins: p.coins,
        hero: p.hero,
      }).catch(() => {})
    }

    const mins = Math.floor(roundTime / 60)
    const secs = Math.floor(roundTime % 60)
    timerEl.textContent = `${mins}:${String(secs).padStart(2, "0")}`
    const aliveCount = suspects.filter((s) => s.alive).length
    const cdText = p.cooldown > 0 ? ` · Recharge: ${p.cooldown.toFixed(1)}s` : ""
    const fanText = p.role === "culprit" && p.fanCooldown > 0 ? ` · Fan: ${p.fanCooldown.toFixed(1)}s` : ""
    if (p.role === "culprit") {
      fanBtn.textContent = p.fanCooldown > 0 ? `Paper Fan (${p.fanCooldown.toFixed(1)}s)` : "Paper Fan (Shift)"
    }
    hudEl.textContent = `Coins: ${p.coins}/15 · Alive: ${aliveCount}/8 · Win Streak: ${streak}${cdText}${fanText}`
  }

  function render(): void {
    ctx.fillStyle = "#161012"
    ctx.fillRect(0, 0, MAP_W, MAP_H)

    // Cobblestone tile grid
    ctx.strokeStyle = "rgba(255,220,180,0.04)"
    ctx.lineWidth = 1
    for (let x = 24; x < MAP_W - 24; x += 36) {
      ctx.beginPath()
      ctx.moveTo(x, 24)
      ctx.lineTo(x, MAP_H - 24)
      ctx.stroke()
    }
    for (let y = 24; y < MAP_H - 24; y += 36) {
      ctx.beginPath()
      ctx.moveTo(24, y)
      ctx.lineTo(MAP_W - 24, y)
      ctx.stroke()
    }

    // Warm red lantern light pools
    for (const l of LANTERNS) {
      const g = ctx.createRadialGradient(l.x, l.y, 4, l.x, l.y, l.r)
      g.addColorStop(0, "rgba(235, 84, 52, 0.34)")
      g.addColorStop(0.55, "rgba(210, 110, 48, 0.14)")
      g.addColorStop(1, "rgba(0, 0, 0, 0)")
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(l.x, l.y, l.r, 0, Math.PI * 2)
      ctx.fill()
    }

    // Coins
    for (const c of coins) {
      if (c.taken) continue
      ctx.fillStyle = "#f7d458"
      ctx.beginPath()
      ctx.arc(c.x, c.y, 5.5, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = "#9c6b19"
      ctx.lineWidth = 1.5
      ctx.stroke()
    }

    // Dropped Brass Stun-Lantern
    if (droppedLantern) {
      ctx.fillStyle = "rgba(247, 212, 88, 0.25)"
      ctx.beginPath()
      ctx.arc(droppedLantern.x, droppedLantern.y, 20, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = "#f7d458"
      ctx.fillRect(droppedLantern.x - 6, droppedLantern.y - 8, 12, 16)
      ctx.fillStyle = "#fff"
      ctx.font = "bold 11px system-ui"
      ctx.textAlign = "center"
      ctx.fillText("STUN-LANTERN", droppedLantern.x, droppedLantern.y - 13)
    }

    const p = playerSuspect()
    // Suspects (only visible if in player line of sight or player is dead)
    const allDrawable = [...suspects]
    for (const rp of remotePlayers) {
      if (rp.id === selfId) continue
      allDrawable.push({
        id: rp.id,
        name: rp.name,
        colour: "#8de0ff",
        isPlayer: false,
        isRemote: true,
        x: rp.mystery.x,
        y: rp.mystery.y,
        vx: 0,
        vy: 0,
        aim: 0,
        role: rp.mystery.role ?? "innocent",
        alive: rp.mystery.alive,
        armed: rp.mystery.armed,
        hero: Boolean(rp.mystery.hero),
        coins: rp.mystery.coins,
        speedBoostUntil: 0,
        cooldown: 0,
        fanCooldown: 0,
        alertUntil: 0,
        aiTarget: { x: 0, y: 0 },
        aiPauseUntil: 0,
        aiNextRoleAction: 0,
      })
    }

    for (const s of allDrawable) {
      if (p && !s.isPlayer && p.alive && !hasLineOfSight(p.x, p.y, s.x, s.y)) continue
      ctx.save()
      if (!s.alive) {
        ctx.globalAlpha = 0.35
      }
      ctx.fillStyle = s.colour
      ctx.beginPath()
      ctx.arc(s.x, s.y, 12, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = s.isPlayer ? "#ffffff" : "#1a1314"
      ctx.lineWidth = s.isPlayer ? 2.5 : 1.5
      ctx.stroke()

      if (s.alive && s.armed) {
        ctx.fillStyle = s.role === "culprit" ? "#e85a4f" : "#f7d458"
        ctx.beginPath()
        ctx.arc(s.x + Math.cos(s.aim) * 14, s.y + Math.sin(s.aim) * 14, 4.5, 0, Math.PI * 2)
        ctx.fill()
      }

      ctx.fillStyle = "#f5ebd8"
      ctx.font = "11px system-ui"
      ctx.textAlign = "center"
      ctx.fillText(s.name, s.x, s.y - 17)

      if (s.alertUntil > 0 && s.alive) {
        ctx.fillStyle = "#f7d458"
        ctx.font = "bold 15px system-ui"
        ctx.fillText("!", s.x, s.y - 30)
      }
      ctx.restore()
    }

    // Beams & Paper Fans
    for (const b of beams) {
      ctx.strokeStyle = b.colour
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.moveTo(b.x1, b.y1)
      ctx.lineTo(b.x2, b.y2)
      ctx.stroke()
    }
    for (const f of fans) {
      ctx.save()
      ctx.translate(f.x, f.y)
      ctx.rotate(f.spin)
      ctx.fillStyle = "#e85a4f"
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.arc(0, 0, 10, -0.7, 0.7)
      ctx.closePath()
      ctx.fill()
      ctx.restore()
    }

    // Brick walls + 2.5D top highlight
    for (const w of WALLS) {
      ctx.fillStyle = "#3b2321"
      ctx.fillRect(w.x, w.y, w.w, w.h)
      ctx.strokeStyle = "#6c4239"
      ctx.lineWidth = 1.5
      ctx.strokeRect(w.x, w.y, w.w, w.h)
      if (w.label) {
        ctx.fillStyle = "rgba(243,200,122,0.5)"
        ctx.font = "bold 10px Georgia, serif"
        ctx.textAlign = "center"
        ctx.fillText(w.label, w.x + w.w / 2, w.y + w.h / 2 + 3)
      }
    }

    // Red paper lantern bulbs
    for (const l of LANTERNS) {
      ctx.fillStyle = "#e04b36"
      ctx.beginPath()
      ctx.arc(l.x, l.y, 5, 0, Math.PI * 2)
      ctx.fill()
    }

    // Line-of-sight shadow overlay around the player
    if (p && p.alive && phase === "play") {
      ctx.save()
      ctx.fillStyle = "rgba(10, 7, 8, 0.52)"
      ctx.beginPath()
      ctx.rect(0, 0, MAP_W, MAP_H)
      const rayCount = 96
      for (let i = 0; i <= rayCount; i++) {
        const ang = (i / rayCount) * Math.PI * 2
        const hit = segmentHitsWall(p.x, p.y, p.x + Math.cos(ang) * 320, p.y + Math.sin(ang) * 320)
        if (i === 0) ctx.moveTo(hit.hx, hit.hy)
        else ctx.lineTo(hit.hx, hit.hy)
      }
      ctx.closePath()
      ctx.fill("evenodd")
      ctx.restore()
    }

    // Corner Minimap
    const mw = 138
    const mh = 93
    const mx = MAP_W - mw - 12
    const my = 12
    ctx.fillStyle = "rgba(16, 11, 12, 0.85)"
    ctx.fillRect(mx, my, mw, mh)
    ctx.strokeStyle = "#8a5a44"
    ctx.strokeRect(mx, my, mw, mh)
    ctx.fillStyle = "#5c3934"
    for (const w of WALLS) {
      ctx.fillRect(mx + (w.x / MAP_W) * mw, my + (w.y / MAP_H) * mh, (w.w / MAP_W) * mw, (w.h / MAP_H) * mh)
    }
    if (p) {
      ctx.fillStyle = "#f4d06f"
      ctx.beginPath()
      ctx.arc(mx + (p.x / MAP_W) * mw, my + (p.y / MAP_H) * mh, 3, 0, Math.PI * 2)
      ctx.fill()
    }
    if (droppedLantern) {
      ctx.fillStyle = "#fff176"
      ctx.beginPath()
      ctx.arc(mx + (droppedLantern.x / MAP_W) * mw, my + (droppedLantern.y / MAP_H) * mh, 3.5, 0, Math.PI * 2)
      ctx.fill()
    }
    if (lastAlertPing) {
      ctx.strokeStyle = "#e85a4f"
      ctx.beginPath()
      ctx.arc(mx + (lastAlertPing.x / MAP_W) * mw, my + (lastAlertPing.y / MAP_H) * mh, 5, 0, Math.PI * 2)
      ctx.stroke()
    }
  }

  let raf = 0
  let lastT = performance.now()
  function frame(now: number): void {
    const dt = Math.min(0.05, (now - lastT) / 1000)
    lastT = now
    update(dt, now / 1000)
    render()
    raf = requestAnimationFrame(frame)
  }

  function cleanup(): void {
    cancelAnimationFrame(raf)
    if (closeStream) closeStream()
    if (pollTimer) window.clearInterval(pollTimer)
    window.removeEventListener("keydown", onKeyDown, true)
    window.removeEventListener("keyup", onKeyUp, true)
    if (audioCtx) void audioCtx.close().catch(() => {})
    overlay.remove()
  }

  raf = requestAnimationFrame(frame)
  return cleanup
}
