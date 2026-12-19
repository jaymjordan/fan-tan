import {
  fetchPartyLift,
  openPartyStream,
  sendPartyLift,
  startPartyLift,
  type LiftPayload,
  type PartySession,
} from "../game/party"

export interface HeritageLiftResult {
  survivedAll: boolean
  floorsCleared: number
  score: number
  bestScore: number
  stampEarned: boolean
}

const LIFT_STORAGE_KEY = "lantern-days-heritage-lift-v1"

interface LiftSave {
  bestScore: number
  stampEarned: boolean
}

export function loadHeritageLiftSave(): LiftSave {
  try {
    const raw = JSON.parse(localStorage.getItem(LIFT_STORAGE_KEY) ?? "{}") as Partial<LiftSave>
    return {
      bestScore: typeof raw.bestScore === "number" ? raw.bestScore : 0,
      stampEarned: raw.stampEarned === true,
    }
  } catch {
    return { bestScore: 0, stampEarned: false }
  }
}

function saveHeritageLift(score: number, survivedAll: boolean): LiftSave {
  const prev = loadHeritageLiftSave()
  const next: LiftSave = {
    bestScore: Math.max(prev.bestScore, score),
    stampEarned: prev.stampEarned || survivedAll,
  }
  try {
    localStorage.setItem(LIFT_STORAGE_KEY, JSON.stringify(next))
  } catch {
    /* ignore */
  }
  return next
}

export interface FloorDef {
  id: number
  name: string
  subtitle: string
  accent: string
  epitaph: string
}

export const HERITAGE_FLOORS: FloorDef[] = [
  {
    id: 0,
    name: "Flooding Inner Harbour Basement",
    subtitle: "Climb crates and pipes above the rising tidewater.",
    accent: "#4fa3d1",
    epitaph: "Swamped in the basement while admiring a piece of cedar driftwood.",
  },
  {
    id: 1,
    name: "Seagull Rooftop",
    subtitle: "Dodge dive-bombing gulls and shelter under awnings.",
    accent: "#d9b96c",
    epitaph: "Out-manoeuvred by a Victoria gull with an eye for hot fries.",
  },
  {
    id: 2,
    name: "Zero-Gravity Museum Mammoth Hall",
    subtitle: "Float between pedestals and dodge rolling amber spheres.",
    accent: "#9f86d6",
    epitaph: "Bounced into an ancient amber sphere in slow motion.",
  },
  {
    id: 3,
    name: "Tilting Ferry Car Deck",
    subtitle: "Keep your footing as luggage carts slide port and starboard.",
    accent: "#6ec48c",
    epitaph: "Clipped by a runaway luggage cart on a rough crossing.",
  },
  {
    id: 4,
    name: "Runaway Bakery Oven",
    subtitle: "Step clear of glowing tiles and cinnamon steam vents.",
    accent: "#e56a48",
    epitaph: "Toasted like a sourdough loaf on the midnight bake.",
  },
  {
    id: 5,
    name: "Parliament Bell Tower",
    subtitle: "Leap and weave past swinging bronze pendulums.",
    accent: "#c9922a",
    epitaph: "Rung out by a swinging bronze pendulum at the top of the hour.",
  },
]

const CREW_COLOURS = ["#7dcea0", "#e57373", "#64b5f6", "#ffb74d", "#ba68c8", "#4dd0e1", "#f06292", "#aed581", "#ffd54f"]

interface Platform {
  x: number
  y: number
  w: number
}

interface HazardObj {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  kind: "driftwood" | "gull" | "shadow" | "amber" | "cart" | "steam"
  timer: number
}

/**
 * Opens The Heritage Lift survival minigame overlay inside Market Square.
 */
export function openHeritageLiftOverlay(
  host: HTMLElement,
  onFinish: (result: HeritageLiftResult) => void,
  onClose: () => void,
  coopSession: PartySession | null = null,
): () => void {
  const overlay = document.createElement("div")
  overlay.className = "minigame-overlay"
  overlay.style.cssText =
    "position:absolute;inset:0;z-index:20;background:rgba(12,11,10,0.93);display:flex;align-items:center;justify-content:center;padding:10px;"

  const card = document.createElement("div")
  card.style.cssText =
    "width:min(760px,100%);background:#1c1713;border:2px solid #8a6a38;border-radius:14px;padding:14px;color:#f7eedb;font-family:system-ui,sans-serif;box-shadow:0 18px 50px rgba(0,0,0,0.7);"
  card.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
      <div>
        <strong style="font-size:1.05rem;color:#f0d78a;">The Heritage Lift · Market Square</strong>
        <div style="font-size:0.76rem;color:#d9c4a4;">WASD / Arrows move · Space jump & dash · Survive 5 floors</div>
      </div>
      <div style="display:flex;gap:6px;align-items:center;">
        ${coopSession ? `<button type="button" class="mini" data-lift-party>Start Party Ride (${coopSession.code})</button>` : ""}
        <button type="button" class="mini" data-lift-mute>Sound: On</button>
        <button type="button" class="mini" data-lift-close>Leave lift</button>
      </div>
    </div>
    <canvas width="720" height="420" style="width:100%;height:auto;border-radius:10px;background:#120f0c;display:block;border:2px solid #5c4625;"></canvas>
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:8px;">
      <div style="font-size:0.84rem;" data-lift-status></div>
      <div style="display:flex;gap:6px;">
        <button type="button" class="mini" data-lift-left>Left</button>
        <button type="button" class="mini" data-lift-jump>Jump / Dash</button>
        <button type="button" class="mini" data-lift-right>Right</button>
      </div>
    </div>
  `
  overlay.appendChild(card)
  host.appendChild(overlay)

  const canvas = card.querySelector("canvas")!
  const ctx = canvas.getContext("2d")!
  const statusEl = card.querySelector<HTMLElement>("[data-lift-status]")!
  const muteBtn = card.querySelector<HTMLButtonElement>("[data-lift-mute]")!
  const partyBtn = card.querySelector<HTMLButtonElement>("[data-lift-party]")

  let muted = false
  let audioCtx: AudioContext | null = null
  function tone(freq: number, dur = 0.14, type: OscillatorType = "sine", vol = 0.04): void {
    if (muted) return
    try {
      if (!audioCtx) audioCtx = new AudioContext()
      if (audioCtx.state === "suspended") void audioCtx.resume()
      const osc = audioCtx.createOscillator()
      const g = audioCtx.createGain()
      osc.type = type
      osc.frequency.value = freq
      g.gain.setValueAtTime(vol, audioCtx.currentTime)
      g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur)
      osc.connect(g).connect(audioCtx.destination)
      osc.start()
      osc.stop(audioCtx.currentTime + dur)
    } catch {
      /* ignore audio blocked */
    }
  }

  muteBtn.addEventListener("click", () => {
    muted = !muted
    muteBtn.textContent = muted ? "Sound: Off" : "Sound: On"
  })

  // Elevator arena bounds (720 x 420 canvas)
  const W = 720
  const H = 420
  const LIFT_LEFT = 80
  const LIFT_RIGHT = 640
  const LIFT_FLOOR = 372
  const LIFT_TOP = 62

  let floorOrder: number[] = []
  let floorIdx = 0
  let phase: "transition" | "playing" | "ended" = "transition"
  let phaseTimer = 2.6
  let floorDuration = 20
  let score = 0
  let alive = true
  let survivedAll = false
  let epitaph = ""
  let saved = loadHeritageLiftSave()

  // Player state
  let px = W * 0.5
  let py = LIFT_FLOOR
  let vx = 0
  let vy = 0
  let grounded = true
  let dashCooldown = 0
  let invulnTimer = 0
  let styleCooldown = 0

  // Floor-specific state
  let waterY = LIFT_FLOOR + 24
  let deckTilt = 0
  let platforms: Platform[] = []
  let hazards: HazardObj[] = []
  let hotTiles: Array<{ x: number; w: number; warn: number; active: number }> = []
  let spawnTimer = 0

  // Party state
  let partyMode = false
  let partyStartAt = 0
  let selfId = ""
  let remotePlayers: LiftPayload["players"] = []
  let lastSyncMs = 0

  function pickRandomFloors(): number[] {
    const pool = [0, 1, 2, 3, 4, 5]
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[pool[i], pool[j]] = [pool[j], pool[i]]
    }
    return pool.slice(0, 5)
  }

  function setupFloor(floorId: number): void {
    hazards = []
    hotTiles = []
    platforms = []
    waterY = LIFT_FLOOR + 30
    deckTilt = 0
    spawnTimer = 0.6
    invulnTimer = 0.8
    px = W * 0.5
    py = LIFT_FLOOR
    vx = 0
    vy = 0
    grounded = true

    if (floorId === 0) {
      // Inner Harbour Basement crates & pipes
      platforms = [
        { x: 130, y: 312, w: 110 },
        { x: 310, y: 274, w: 115 },
        { x: 485, y: 306, w: 110 },
        { x: 220, y: 224, w: 100 },
        { x: 415, y: 218, w: 105 },
      ]
    } else if (floorId === 1) {
      // Seagull Rooftop safe awnings
      platforms = [
        { x: 135, y: 292, w: 120 },
        { x: 465, y: 292, w: 120 },
      ]
    } else if (floorId === 2) {
      // Zero-G Museum pedestals
      platforms = [
        { x: 150, y: 305, w: 96 },
        { x: 315, y: 250, w: 96 },
        { x: 480, y: 305, w: 96 },
      ]
    } else if (floorId === 4) {
      // Bakery Oven tiles across 6 lanes
      const tileW = (LIFT_RIGHT - LIFT_LEFT) / 6
      for (let i = 0; i < 6; i++) {
        hotTiles.push({ x: LIFT_LEFT + i * tileW, w: tileW - 4, warn: 0, active: 0 })
      }
    }
    tone(587.33, 0.22, "sine", 0.05)
    setTimeout(() => tone(880, 0.28, "sine", 0.045), 110)
  }

  function startNewRun(customFloors?: number[], isParty = false): void {
    partyMode = isParty
    floorOrder = customFloors && customFloors.length === 5 ? customFloors : pickRandomFloors()
    floorIdx = 0
    score = 0
    alive = true
    survivedAll = false
    epitaph = ""
    phase = "transition"
    phaseTimer = 2.8
    tone(220, 0.16, "triangle", 0.03)
  }

  startNewRun()

  function applyLiftPayload(payload: LiftPayload): void {
    selfId = payload.selfId
    remotePlayers = payload.players.filter((p) => p.id !== selfId)
    if (payload.startAt > partyStartAt && payload.floors.length === 5) {
      partyStartAt = payload.startAt
      startNewRun(payload.floors, true)
      phaseTimer = Math.max(0.4, (payload.startAt - Date.now()) / 1000)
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
            void fetchPartyLift(coopSession).then(applyLiftPayload).catch(() => {})
          }, 160)
        }
      },
      undefined,
      applyLiftPayload,
    )
    void fetchPartyLift(coopSession).then(applyLiftPayload).catch(() => {})
  }

  partyBtn?.addEventListener("click", () => {
    if (!coopSession) return
    void startPartyLift(coopSession).catch(() => {})
  })

  const keys = new Set<string>()
  let touchLeft = false
  let touchRight = false

  function triggerJump(): void {
    if (phase !== "playing" || !alive) return
    const floorId = floorOrder[floorIdx]
    const jumpVel = floorId === 2 ? -420 : -520
    if (grounded) {
      vy = jumpVel
      grounded = false
      tone(330, 0.1, "sine", 0.03)
    } else if (dashCooldown <= 0) {
      // Mid-air dash in facing/input direction
      const dir = keys.has("KeyA") || keys.has("ArrowLeft") || touchLeft ? -1 : keys.has("KeyD") || keys.has("ArrowRight") || touchRight ? 1 : 0
      if (dir !== 0) vx = dir * 420
      vy = Math.min(vy, -180)
      dashCooldown = 1.0
      tone(440, 0.09, "triangle", 0.03)
    }
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.code === "Escape") {
      cleanup()
      onClose()
      return
    }
    keys.add(e.code)
    if (e.code === "Space" || e.code === "KeyW" || e.code === "ArrowUp") {
      triggerJump()
      e.preventDefault()
    }
    if (["ArrowLeft", "ArrowRight", "ArrowDown"].includes(e.code)) e.preventDefault()
  }
  const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code)
  window.addEventListener("keydown", onKeyDown)
  window.addEventListener("keyup", onKeyUp)

  card.querySelector("[data-lift-close]")?.addEventListener("click", () => {
    cleanup()
    onClose()
  })
  const lBtn = card.querySelector("[data-lift-left]")!
  const rBtn = card.querySelector("[data-lift-right]")!
  const jBtn = card.querySelector("[data-lift-jump]")!
  lBtn.addEventListener("pointerdown", () => { touchLeft = true })
  lBtn.addEventListener("pointerup", () => { touchLeft = false })
  lBtn.addEventListener("pointerleave", () => { touchLeft = false })
  rBtn.addEventListener("pointerdown", () => { touchRight = true })
  rBtn.addEventListener("pointerup", () => { touchRight = false })
  rBtn.addEventListener("pointerleave", () => { touchRight = false })
  jBtn.addEventListener("click", triggerJump)

  function knockOut(reason: string): void {
    if (!alive) return
    alive = false
    phase = "ended"
    survivedAll = false
    epitaph = reason
    saved = saveHeritageLift(score, false)
    tone(146.83, 0.35, "sawtooth", 0.045)
    onFinish({ survivedAll: false, floorsCleared: floorIdx, score, bestScore: saved.bestScore, stampEarned: saved.stampEarned })
  }

  let raf = 0
  let lastT = performance.now()

  function stepFloorHazards(floorId: number, dt: number, floorElapsed: number): void {
    spawnTimer -= dt
    styleCooldown = Math.max(0, styleCooldown - dt)

    if (floorId === 0) {
      // Flooding Inner Harbour Basement
      waterY = LIFT_FLOOR + 20 - Math.min(130, floorElapsed * 7.2) + Math.sin(floorElapsed * 2.5) * 6
      if (spawnTimer <= 0) {
        spawnTimer = 1.6
        const fromLeft = Math.random() < 0.5
        hazards.push({
          x: fromLeft ? LIFT_LEFT - 20 : LIFT_RIGHT + 20,
          y: waterY - 8,
          vx: fromLeft ? 150 : -150,
          vy: 0,
          r: 14,
          kind: "driftwood",
          timer: 0,
        })
      }
      if (py > waterY + 6 && invulnTimer <= 0) {
        tone(190, 0.2, "triangle", 0.04)
        knockOut(HERITAGE_FLOORS[0].epitaph)
      }
    } else if (floorId === 1) {
      // Seagull Rooftop
      if (spawnTimer <= 0) {
        spawnTimer = 0.85
        const targetX = LIFT_LEFT + 40 + Math.random() * (LIFT_RIGHT - LIFT_LEFT - 80)
        hazards.push({ x: targetX, y: LIFT_FLOOR, vx: 0, vy: 0, r: 22, kind: "shadow", timer: 1.05 })
      }
      for (let i = hazards.length - 1; i >= 0; i--) {
        const h = hazards[i]
        if (h.kind === "shadow") {
          h.timer -= dt
          if (h.timer <= 0) {
            h.kind = "gull"
            h.y = LIFT_TOP - 20
            h.vy = 620
            tone(740, 0.08, "triangle", 0.025)
          }
        } else if (h.kind === "gull") {
          h.y += h.vy * dt
          // Safe if under awning platform
          const underAwning = platforms.some((p) => px >= p.x && px <= p.x + p.w && py > p.y)
          if (!underAwning && invulnTimer <= 0 && Math.hypot(h.x - px, h.y - (py - 14)) < h.r + 10) {
            knockOut(HERITAGE_FLOORS[1].epitaph)
          }
          if (h.y > LIFT_FLOOR + 20) hazards.splice(i, 1)
        }
      }
    } else if (floorId === 2) {
      // Zero-G Museum Mammoth Hall
      if (spawnTimer <= 0) {
        spawnTimer = 1.05
        const fromLeft = Math.random() < 0.5
        hazards.push({
          x: fromLeft ? LIFT_LEFT - 18 : LIFT_RIGHT + 18,
          y: LIFT_TOP + 50 + Math.random() * 230,
          vx: fromLeft ? 190 : -190,
          vy: (Math.random() - 0.5) * 90,
          r: 17,
          kind: "amber",
          timer: 0,
        })
      }
    } else if (floorId === 3) {
      // Tilting Ferry Car Deck
      deckTilt = Math.sin(floorElapsed * 1.15) * 0.24
      vx += Math.sin(deckTilt) * 440 * dt
      if (spawnTimer <= 0) {
        spawnTimer = 1.15
        const fromLeft = deckTilt >= 0
        hazards.push({
          x: fromLeft ? LIFT_LEFT + 14 : LIFT_RIGHT - 14,
          y: LIFT_FLOOR - 14,
          vx: fromLeft ? 210 : -210,
          vy: 0,
          r: 16,
          kind: "cart",
          timer: 0,
        })
      }
    } else if (floorId === 4) {
      // Runaway Bakery Oven
      if (spawnTimer <= 0) {
        spawnTimer = 1.35
        const idx = Math.floor(Math.random() * hotTiles.length)
        const idx2 = (idx + 2 + Math.floor(Math.random() * 2)) % hotTiles.length
        hotTiles[idx].warn = 1.1
        hotTiles[idx2].warn = 1.1
        if (Math.random() < 0.55) {
          hazards.push({
            x: Math.random() < 0.5 ? LIFT_LEFT : LIFT_RIGHT,
            y: LIFT_FLOOR - 22,
            vx: Math.random() < 0.5 ? 195 : -195,
            vy: 0,
            r: 14,
            kind: "steam",
            timer: 0,
          })
        }
      }
      for (const tile of hotTiles) {
        if (tile.warn > 0) {
          tile.warn -= dt
          if (tile.warn <= 0) tile.active = 1.0
        } else if (tile.active > 0) {
          tile.active -= dt
          if (grounded && invulnTimer <= 0 && px >= tile.x && px <= tile.x + tile.w) {
            knockOut(HERITAGE_FLOORS[4].epitaph)
          }
        }
      }
    } else if (floorId === 5) {
      // Parliament Bell Tower pendulums
      const pendCount = 2
      for (let i = 0; i < pendCount; i++) {
        const pivotX = i === 0 ? W * 0.34 : W * 0.66
        const ang = Math.sin(floorElapsed * 2.3 + i * Math.PI) * 0.85
        const bobX = pivotX + Math.sin(ang) * 245
        const bobY = LIFT_TOP + Math.cos(ang) * 245
        const d = Math.hypot(bobX - px, bobY - (py - 14))
        if (d < 36 && styleCooldown <= 0) {
          score += 25
          styleCooldown = 0.8
        }
        if (invulnTimer <= 0 && d < 24) {
          knockOut(HERITAGE_FLOORS[5].epitaph)
        }
      }
    }

    // Generic moving hazard collision
    for (let i = hazards.length - 1; i >= 0; i--) {
      const h = hazards[i]
      if (h.kind === "shadow" || h.kind === "gull") continue
      h.x += h.vx * dt
      h.y += h.vy * dt
      if (h.kind === "amber" && (h.y < LIFT_TOP + 20 || h.y > LIFT_FLOOR - 14)) h.vy *= -1
      const d = Math.hypot(h.x - px, h.y - (py - 14))
      if (d < h.r + 22 && styleCooldown <= 0) {
        score += 20
        styleCooldown = 0.75
      }
      if (invulnTimer <= 0 && d < h.r + 10) {
        knockOut(HERITAGE_FLOORS[floorId].epitaph)
      }
      if (h.x < LIFT_LEFT - 45 || h.x > LIFT_RIGHT + 45) hazards.splice(i, 1)
    }
  }

  function frame(now: number): void {
    const dt = Math.min(0.033, (now - lastT) / 1000)
    lastT = now

    if (phase === "transition") {
      phaseTimer -= dt
      if (phaseTimer <= 0) {
        phase = "playing"
        phaseTimer = floorDuration
        setupFloor(floorOrder[floorIdx])
      }
    } else if (phase === "playing" && alive) {
      const floorId = floorOrder[floorIdx]
      const floorElapsed = floorDuration - phaseTimer
      phaseTimer -= dt
      dashCooldown = Math.max(0, dashCooldown - dt)
      invulnTimer = Math.max(0, invulnTimer - dt)

      const moveL = keys.has("KeyA") || keys.has("ArrowLeft") || touchLeft
      const moveR = keys.has("KeyD") || keys.has("ArrowRight") || touchRight
      const targetVx = (moveR ? 1 : 0) - (moveL ? 1 : 0)
      vx += (targetVx * 270 - vx) * Math.min(1, dt * 12)

      const grav = floorId === 2 ? 420 : 1280
      vy += grav * dt

      const prevY = py
      px = Math.max(LIFT_LEFT + 14, Math.min(LIFT_RIGHT - 14, px + vx * dt))
      py += vy * dt

      grounded = false
      if (py >= LIFT_FLOOR) {
        py = LIFT_FLOOR
        vy = 0
        grounded = true
      } else if (vy >= 0 && !(keys.has("KeyS") || keys.has("ArrowDown"))) {
        for (const p of platforms) {
          if (px >= p.x - 6 && px <= p.x + p.w + 6 && prevY <= p.y + 4 && py >= p.y) {
            py = p.y
            vy = 0
            grounded = true
            break
          }
        }
      }

      stepFloorHazards(floorId, dt, floorElapsed)

      if (alive && phaseTimer <= 0) {
        score += 150
        floorIdx++
        if (floorIdx >= floorOrder.length) {
          phase = "ended"
          survivedAll = true
          saved = saveHeritageLift(score, true)
          tone(523.25, 0.2, "sine", 0.05)
          setTimeout(() => tone(659.25, 0.22, "sine", 0.05), 110)
          setTimeout(() => tone(783.99, 0.35, "sine", 0.055), 220)
          onFinish({
            survivedAll: true,
            floorsCleared: floorOrder.length,
            score,
            bestScore: saved.bestScore,
            stampEarned: saved.stampEarned,
          })
        } else {
          phase = "transition"
          phaseTimer = 2.8
          tone(220, 0.16, "triangle", 0.03)
        }
      }
    }

    // Sync party state
    if (partyMode && coopSession && now - lastSyncMs >= 90) {
      lastSyncMs = now
      void sendPartyLift(coopSession, {
        x: (px - W * 0.5) / ((LIFT_RIGHT - LIFT_LEFT) * 0.5),
        y: (LIFT_FLOOR - py) / (LIFT_FLOOR - LIFT_TOP),
        alive,
        floor: floorIdx,
        score,
      }).catch(() => {})
    }

    // Render elevator shaft & interior
    ctx.fillStyle = "#120f0c"
    ctx.fillRect(0, 0, W, H)

    const floorId = floorOrder[Math.min(floorIdx, floorOrder.length - 1)]
    const floorDef = HERITAGE_FLOORS[floorId]

    ctx.save()
    if (phase === "playing" && floorId === 3) {
      ctx.translate(W * 0.5, LIFT_FLOOR)
      ctx.rotate(deckTilt)
      ctx.translate(-W * 0.5, -LIFT_FLOOR)
    }

    // Mahogany cab walls & brass framing
    ctx.fillStyle = "#2b1f17"
    ctx.fillRect(LIFT_LEFT, LIFT_TOP, LIFT_RIGHT - LIFT_LEFT, LIFT_FLOOR - LIFT_TOP)
    ctx.strokeStyle = "#a37e42"
    ctx.lineWidth = 4
    ctx.strokeRect(LIFT_LEFT, LIFT_TOP, LIFT_RIGHT - LIFT_LEFT, LIFT_FLOOR - LIFT_TOP)

    // Brass lattice gate bars in background
    ctx.strokeStyle = "rgba(180, 140, 72, 0.2)"
    ctx.lineWidth = 2
    for (let x = LIFT_LEFT + 32; x < LIFT_RIGHT; x += 36) {
      ctx.beginPath()
      ctx.moveTo(x, LIFT_TOP)
      ctx.lineTo(x, LIFT_FLOOR)
      ctx.stroke()
    }

    // Steel floor deck
    ctx.fillStyle = "#3a3530"
    ctx.fillRect(LIFT_LEFT, LIFT_FLOOR, LIFT_RIGHT - LIFT_LEFT, 16)

    // Platforms
    for (const p of platforms) {
      ctx.fillStyle = floorId === 1 ? "#8d3c32" : "#7c5b34"
      ctx.fillRect(p.x, p.y, p.w, 10)
      ctx.strokeStyle = "#c9a56b"
      ctx.lineWidth = 2
      ctx.strokeRect(p.x, p.y, p.w, 10)
    }

    // Floor-specific visuals
    if (phase === "playing" && floorId === 0) {
      ctx.fillStyle = "rgba(56, 142, 194, 0.62)"
      ctx.fillRect(LIFT_LEFT, waterY, LIFT_RIGHT - LIFT_LEFT, Math.max(0, LIFT_FLOOR + 16 - waterY))
    } else if (phase === "playing" && floorId === 4) {
      for (const tile of hotTiles) {
        if (tile.warn > 0) {
          ctx.fillStyle = "rgba(240, 185, 70, 0.48)"
          ctx.fillRect(tile.x, LIFT_FLOOR - 6, tile.w, 8)
        } else if (tile.active > 0) {
          ctx.fillStyle = "rgba(255, 75, 45, 0.9)"
          ctx.fillRect(tile.x, LIFT_FLOOR - 8, tile.w, 10)
        }
      }
    } else if (phase === "playing" && floorId === 5) {
      const floorElapsed = floorDuration - phaseTimer
      for (let i = 0; i < 2; i++) {
        const pivotX = i === 0 ? W * 0.34 : W * 0.66
        const ang = Math.sin(floorElapsed * 2.3 + i * Math.PI) * 0.85
        const bobX = pivotX + Math.sin(ang) * 245
        const bobY = LIFT_TOP + Math.cos(ang) * 245
        ctx.strokeStyle = "#c9922a"
        ctx.lineWidth = 4
        ctx.beginPath()
        ctx.moveTo(pivotX, LIFT_TOP)
        ctx.lineTo(bobX, bobY)
        ctx.stroke()
        ctx.fillStyle = "#e6b84d"
        ctx.beginPath()
        ctx.arc(bobX, bobY, 22, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    // Hazards
    for (const h of hazards) {
      if (h.kind === "shadow") {
        ctx.fillStyle = "rgba(0,0,0,0.55)"
        ctx.beginPath()
        ctx.ellipse(h.x, LIFT_FLOOR - 2, h.r, 6, 0, 0, Math.PI * 2)
        ctx.fill()
      } else if (h.kind === "gull") {
        ctx.fillStyle = "#f2f4f7"
        ctx.beginPath()
        ctx.arc(h.x, h.y, 13, 0, Math.PI * 2)
        ctx.fill()
      } else if (h.kind === "amber") {
        ctx.fillStyle = "#e69a2e"
        ctx.beginPath()
        ctx.arc(h.x, h.y, h.r, 0, Math.PI * 2)
        ctx.fill()
      } else if (h.kind === "cart") {
        ctx.fillStyle = "#c29b61"
        ctx.fillRect(h.x - 16, h.y - 12, 32, 24)
      } else if (h.kind === "steam") {
        ctx.fillStyle = "rgba(245, 232, 210, 0.72)"
        ctx.beginPath()
        ctx.arc(h.x, h.y, h.r, 0, Math.PI * 2)
        ctx.fill()
      } else {
        ctx.fillStyle = "#8c6239"
        ctx.fillRect(h.x - 18, h.y - 6, 36, 12)
      }
    }

    // Remote party riders
    if (partyMode) {
      remotePlayers.forEach((rp, idx) => {
        if (!rp.lift.alive) return
        const rx = W * 0.5 + rp.lift.x * ((LIFT_RIGHT - LIFT_LEFT) * 0.5)
        const ry = LIFT_FLOOR - rp.lift.y * (LIFT_FLOOR - LIFT_TOP)
        ctx.fillStyle = CREW_COLOURS[idx % CREW_COLOURS.length]
        ctx.beginPath()
        ctx.arc(rx, ry - 14, 11, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = "#f7eedb"
        ctx.font = "11px system-ui, sans-serif"
        ctx.textAlign = "center"
        ctx.fillText(rp.name.slice(0, 10), rx, ry - 30)
      })
    }

    // Local player
    if (alive) {
      ctx.fillStyle = invulnTimer > 0 && Math.floor(now / 80) % 2 === 0 ? "#ffffff" : "#f0d78a"
      ctx.fillRect(px - 10, py - 26, 20, 26)
      ctx.fillStyle = "#d7a394"
      ctx.beginPath()
      ctx.arc(px, py - 32, 8, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()

    // Brass Floor Indicator Needle at top centre
    ctx.fillStyle = "#261d15"
    ctx.beginPath()
    ctx.arc(W * 0.5, 36, 28, Math.PI, 0)
    ctx.fill()
    ctx.strokeStyle = "#c9a56b"
    ctx.lineWidth = 3
    ctx.stroke()
    const needleAng = Math.PI + (floorIdx / 4) * Math.PI
    ctx.strokeStyle = "#e55b48"
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.moveTo(W * 0.5, 36)
    ctx.lineTo(W * 0.5 + Math.cos(needleAng) * 22, 36 + Math.sin(needleAng) * 22)
    ctx.stroke()

    if (phase === "transition") {
      ctx.fillStyle = "rgba(18, 14, 10, 0.78)"
      ctx.fillRect(LIFT_LEFT, 140, LIFT_RIGHT - LIFT_LEFT, 120)
      ctx.fillStyle = floorDef.accent
      ctx.font = "700 22px Georgia, serif"
      ctx.textAlign = "center"
      ctx.fillText(`Floor ${floorIdx + 1} of 5 · ${floorDef.name}`, W * 0.5, 190)
      ctx.fillStyle = "#d9c4a4"
      ctx.font = "14px system-ui, sans-serif"
      ctx.fillText(floorDef.subtitle, W * 0.5, 222)
    } else if (phase === "ended") {
      ctx.fillStyle = "rgba(14, 12, 10, 0.84)"
      ctx.fillRect(LIFT_LEFT, 125, LIFT_RIGHT - LIFT_LEFT, 155)
      ctx.fillStyle = survivedAll ? "#7dcea0" : "#e57373"
      ctx.font = "700 24px Georgia, serif"
      ctx.textAlign = "center"
      ctx.fillText(survivedAll ? "All 5 Floors Survived! Lift Stamp Earned" : "Knocked Out!", W * 0.5, 172)
      ctx.fillStyle = "#f7eedb"
      ctx.font = "14px system-ui, sans-serif"
      ctx.fillText(survivedAll ? `Final Score: ${score} · Best: ${saved.bestScore}` : epitaph, W * 0.5, 206)
      ctx.fillStyle = "#f0d78a"
      ctx.fillText(`Score: ${score} · Best: ${saved.bestScore}`, W * 0.5, 232)
    }

    const aliveCrew = partyMode ? 1 + remotePlayers.filter((p) => p.lift.alive).length : 1
    const totalCrew = partyMode ? 1 + remotePlayers.length : 1
    const timeText = phase === "playing" ? `${Math.ceil(phaseTimer)}s` : phase === "transition" ? "Gates closing" : "Finished"
    statusEl.innerHTML =
      phase === "ended"
        ? `<span>${survivedAll ? "Market Square Lift Stamp unlocked" : `Reached Floor ${floorIdx + 1}/5`}</span> <button type="button" class="mini" data-lift-again>Ride Again</button>`
        : `<span>Floor ${floorIdx + 1}/5 · ${timeText} · Score: <strong>${score}</strong> · Best: ${saved.bestScore}${
            partyMode ? ` · Survivors: ${aliveCrew}/${totalCrew}` : ""
          }</span>`

    if (phase === "ended") {
      statusEl.querySelector("[data-lift-again]")?.addEventListener("click", () => startNewRun(undefined, false))
    }

    raf = requestAnimationFrame(frame)
  }

  function cleanup(): void {
    cancelAnimationFrame(raf)
    if (closeStream) closeStream()
    if (pollTimer) window.clearInterval(pollTimer)
    window.removeEventListener("keydown", onKeyDown)
    window.removeEventListener("keyup", onKeyUp)
    if (audioCtx) void audioCtx.close().catch(() => {})
    overlay.remove()
  }

  raf = requestAnimationFrame(frame)
  return cleanup
}
