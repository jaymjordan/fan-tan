import {
  fetchPartyRace,
  openPartyStream,
  sendPartyRace,
  startPartyRace,
  type PartySession,
  type RacePayload,
} from "../game/party"

export interface BusRaceResult {
  won: boolean
  place: number
  totalRacers: number
  timeSec: number
  bestSec: number
}

const BEST_KEY = "lantern-days-bus-race-v1"

export function loadBusRaceBest(): number | null {
  try {
    const raw = localStorage.getItem(BEST_KEY)
    const val = raw ? Number(raw) : Number.NaN
    return Number.isFinite(val) && val > 0 ? val : null
  } catch {
    return null
  }
}

function saveBusRaceBest(sec: number): number {
  const prev = loadBusRaceBest()
  const best = prev === null ? sec : Math.min(prev, sec)
  try {
    localStorage.setItem(BEST_KEY, best.toFixed(2))
  } catch {
    /* ignore */
  }
  return best
}

type ItemKind = "espresso" | "lantern" | "fog" | "shield"

const ITEM_LABELS: Record<ItemKind, string> = {
  espresso: "Espresso Shot (Turbo)",
  lantern: "Red Lantern Shell",
  fog: "Harbour Fog Cloud",
  shield: "Cedar Shield",
}

interface TrafficObst {
  lane: number
  dist: number
  speed: number
  colour: string
}

interface ItemBox {
  lane: number
  dist: number
  respawnAt: number
}

interface BoostPad {
  lane: number
  dist: number
}

interface Hazard {
  kind: "shell" | "fog"
  owner: string
  laneX: number
  dist: number
  ttl: number
}

interface AiRacer {
  name: string
  dist: number
  laneX: number
  speed: number
  baseSpeed: number
  phase: number
  colourTop: string
  colourSide: string
  spinUntil: number
  finishedSec: number | null
}

const LANDMARKS = [
  { dist: 250, label: "Chatham & Douglas" },
  { dist: 620, label: "Centennial Square" },
  { dist: 1020, label: "Bay Centre" },
  { dist: 1400, label: "Mayfair" },
  { dist: 1750, label: "Uptown Finish" },
]

const COURSE_LEN = 1750
const RIVAL_COLOURS = [
  ["#8fd15a", "#3d6b35"],
  ["#e57373", "#7b2c2c"],
  ["#b39ddb", "#4a3875"],
  ["#4dd0e1", "#1e6370"],
  ["#ffb74d", "#87531a"],
]

/**
 * Opens an interactive 60 fps Mario Kart-style Douglas St double-decker bus race overlay.
 * Supports Solo vs AI and live PvP when `coopSession` is provided.
 */
export function openBusRaceOverlay(
  host: HTMLElement,
  onFinish: (result: BusRaceResult) => void,
  onClose: () => void,
  coopSession: PartySession | null = null,
): () => void {
  const overlay = document.createElement("div")
  overlay.className = "minigame-overlay"
  overlay.style.cssText =
    "position:absolute;inset:0;z-index:20;background:rgba(12,15,22,0.92);display:flex;align-items:center;justify-content:center;padding:12px;"

  const card = document.createElement("div")
  card.style.cssText =
    "width:min(780px,100%);background:#1a1e28;border:1px solid #3a4458;border-radius:14px;padding:14px;color:#f7eedb;font-family:system-ui,sans-serif;box-shadow:0 18px 50px rgba(0,0,0,0.6);"
  card.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
      <div>
        <strong style="font-size:1.05rem;">Route 30 · Douglas Grand Prix</strong>
        <div style="font-size:0.76rem;color:#b7c0cc;">W/Up gas · S/Down brake · A/D steer · Space boost · E use item</div>
      </div>
      <div style="display:flex;gap:6px;align-items:center;">
        ${
          coopSession
            ? `<button type="button" class="mini" data-race-pvp>Start PvP (${coopSession.code})</button>`
            : ""
        }
        <button type="button" class="mini" data-race-item disabled>No Item</button>
        <button type="button" class="mini" data-race-close>Close</button>
      </div>
    </div>
    <canvas width="740" height="440" style="width:100%;height:auto;border-radius:10px;background:#10151f;display:block;"></canvas>
    <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;font-size:0.84rem;" data-race-status></div>
  `
  overlay.appendChild(card)
  host.appendChild(overlay)

  const canvas = card.querySelector("canvas")!
  const ctx = canvas.getContext("2d")!
  const statusEl = card.querySelector<HTMLElement>("[data-race-status]")!
  const itemBtn = card.querySelector<HTMLButtonElement>("[data-race-item]")!
  const pvpBtn = card.querySelector<HTMLButtonElement>("[data-race-pvp]")

  let pvpMode = false
  let pvpStartAt = 0
  let selfId = ""
  let remoteRacers: RacePayload["racers"] = []
  const seenAttacks = new Set<string>()
  let lastRaceSyncMs = 0
  let pendingAttack = ""
  let pendingAttackLane = 0
  let pendingAttackDist = 0

  let playerDist = 0
  let playerX = 0.66
  let playerSpeed = 0
  let boost = 1.0
  let heldItem: ItemKind | null = null
  let turboUntil = 0
  let shieldUntil = 0
  let spinUntil = 0
  let elapsed = 0
  let countdown = 2.4
  let finished = false
  let raf = 0
  let lastT = performance.now()
  const bestBefore = loadBusRaceBest()

  let aiRacers: AiRacer[] = []
  const hazards: Hazard[] = []
  const obstacles: TrafficObst[] = []
  const itemBoxes: ItemBox[] = []
  const boostPads: BoostPad[] = []

  function buildTrack(): void {
    obstacles.length = 0
    itemBoxes.length = 0
    boostPads.length = 0
    hazards.length = 0
    for (let d = 170; d < COURSE_LEN - 90; d += 105) {
      const lane = ((d * 17) % 3) - 1
      obstacles.push({
        lane,
        dist: d,
        speed: 12 + ((d * 7) % 6),
        colour: d % 2 === 0 ? "#475970" : "#78423d",
      })
    }
    for (let d = 220; d < COURSE_LEN - 150; d += 260) {
      for (const lane of [-1, 0, 1]) {
        itemBoxes.push({ lane, dist: d, respawnAt: 0 })
      }
    }
    for (let d = 340; d < COURSE_LEN - 140; d += 320) {
      const lane = ((d * 13) % 3) - 1
      boostPads.push({ lane, dist: d })
    }
    aiRacers = [
      { name: "DENISE", dist: 0, laneX: -0.38, speed: 24, baseSpeed: 30.2, phase: 0.4, colourTop: "#8fd15a", colourSide: "#3d6b35", spinUntil: 0, finishedSec: null },
      { name: "REN", dist: 0, laneX: 0.0, speed: 23, baseSpeed: 28.8, phase: 1.9, colourTop: "#e57373", colourSide: "#7b2c2c", spinUntil: 0, finishedSec: null },
      { name: "SAM", dist: 0, laneX: -0.72, speed: 22, baseSpeed: 27.6, phase: 3.1, colourTop: "#b39ddb", colourSide: "#4a3875", spinUntil: 0, finishedSec: null },
    ]
  }
  buildTrack()

  function resetRace(isPvp: boolean): void {
    pvpMode = isPvp
    playerDist = 0
    playerX = isPvp ? (Math.random() - 0.5) * 0.8 : 0.66
    playerSpeed = 0
    boost = 1.0
    heldItem = null
    turboUntil = 0
    shieldUntil = 0
    spinUntil = 0
    elapsed = 0
    countdown = 2.4
    finished = false
    updateItemButton()
    buildTrack()
  }

  function updateItemButton(): void {
    if (!heldItem) {
      itemBtn.textContent = "No Item"
      itemBtn.disabled = true
    } else {
      itemBtn.textContent = `Use: ${ITEM_LABELS[heldItem]}`
      itemBtn.disabled = false
    }
  }

  function useHeldItem(nowSec: number): void {
    if (!heldItem || finished || countdown > 0) return
    const item = heldItem
    heldItem = null
    updateItemButton()

    if (item === "espresso") {
      turboUntil = nowSec + 2.5
      boost = Math.min(1, boost + 0.4)
    } else if (item === "shield") {
      shieldUntil = nowSec + 5.0
    } else if (item === "lantern") {
      hazards.push({ kind: "shell", owner: "self", laneX: playerX, dist: playerDist + 14, ttl: 4.5 })
      if (pvpMode) {
        pendingAttack = `shell:${Date.now()}`
        pendingAttackLane = playerX
        pendingAttackDist = playerDist + 14
      }
    } else if (item === "fog") {
      hazards.push({ kind: "fog", owner: "self", laneX: playerX, dist: Math.max(0, playerDist - 14), ttl: 8.0 })
      if (pvpMode) {
        pendingAttack = `fog:${Date.now()}`
        pendingAttackLane = playerX
        pendingAttackDist = Math.max(0, playerDist - 14)
      }
    }
  }

  function applyRacePayload(payload: RacePayload): void {
    selfId = payload.selfId
    remoteRacers = payload.racers.filter((r) => r.id !== selfId)
    if (payload.startAt > pvpStartAt) {
      pvpStartAt = payload.startAt
      resetRace(true)
      countdown = Math.max(0, (payload.startAt - Date.now()) / 1000)
    }
    for (const r of remoteRacers) {
      if (r.race.attack && !seenAttacks.has(r.race.attack)) {
        seenAttacks.add(r.race.attack)
        const kind = r.race.attack.startsWith("shell:") ? "shell" : "fog"
        hazards.push({
          kind,
          owner: r.id,
          laneX: r.race.attackLane,
          dist: r.race.attackDist,
          ttl: kind === "shell" ? 4.5 : 8.0,
        })
      }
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
            void fetchPartyRace(coopSession)
              .then(applyRacePayload)
              .catch(() => {})
          }, 150)
        }
      },
      applyRacePayload,
    )
    void fetchPartyRace(coopSession)
      .then(applyRacePayload)
      .catch(() => {})
  }

  pvpBtn?.addEventListener("click", () => {
    if (!coopSession) return
    void startPartyRace(coopSession).catch(() => {})
  })
  itemBtn.addEventListener("click", () => useHeldItem(performance.now() / 1000))

  const keys = new Set<string>()
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.code === "Escape") {
      cleanup()
      onClose()
      return
    }
    if (e.code === "KeyE") {
      useHeldItem(performance.now() / 1000)
      e.preventDefault()
      return
    }
    keys.add(e.code)
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
      e.preventDefault()
    }
  }
  const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code)
  window.addEventListener("keydown", onKeyDown)
  window.addEventListener("keyup", onKeyUp)

  card.querySelector("[data-race-close]")?.addEventListener("click", () => {
    cleanup()
    onClose()
  })

  function drawBus(
    cx: number,
    cy: number,
    colourTop: string,
    colourSide: string,
    label: string,
    shielded: boolean,
    spinning: boolean,
  ): void {
    ctx.save()
    ctx.translate(cx, cy)
    if (spinning) ctx.rotate(Math.sin(performance.now() * 0.025) * 0.8)
    ctx.fillStyle = "rgba(255,210,130,0.18)"
    ctx.fillRect(-16, 28, 32, 26)
    ctx.fillStyle = colourSide
    ctx.fillRect(-18, -32, 36, 64)
    ctx.fillStyle = colourTop
    ctx.fillRect(-15, -28, 30, 54)
    ctx.fillStyle = "#fff5d1"
    ctx.fillRect(-14, -34, 8, 4)
    ctx.fillRect(6, -34, 8, 4)
    ctx.fillStyle = "#ff453a"
    ctx.fillRect(-14, 30, 8, 4)
    ctx.fillRect(6, 30, 8, 4)
    if (shielded) {
      ctx.strokeStyle = "rgba(255, 224, 130, 0.9)"
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(0, 0, 38, 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.fillStyle = "#141820"
    ctx.font = "bold 10px system-ui, sans-serif"
    ctx.textAlign = "center"
    ctx.fillText(label.slice(0, 8), 0, 4)
    ctx.restore()
  }

  function currentStanding(): { place: number; total: number } {
    const rivals = pvpMode ? remoteRacers.map((r) => r.race.dist) : aiRacers.map((a) => a.dist)
    const ahead = rivals.filter((d) => d > playerDist).length
    return { place: ahead + 1, total: 1 + rivals.length }
  }

  function frame(now: number): void {
    const dt = Math.min(0.05, (now - lastT) / 1000)
    const nowSec = now / 1000
    lastT = now

    if (!finished) {
      if (countdown > 0) {
        countdown = pvpMode && pvpStartAt > 0 ? Math.max(0, (pvpStartAt - Date.now()) / 1000) : Math.max(0, countdown - dt)
      } else {
        elapsed += dt
        const accel = keys.has("KeyW") || keys.has("ArrowUp")
        const brake = keys.has("KeyS") || keys.has("ArrowDown")
        const left = keys.has("KeyA") || keys.has("ArrowLeft")
        const right = keys.has("KeyD") || keys.has("ArrowRight")
        const boosting = keys.has("Space") && boost > 0.05
        const turbo = nowSec < turboUntil
        const spun = nowSec < spinUntil

        if (boosting) boost = Math.max(0, boost - dt * 0.48)
        else boost = Math.min(1, boost + dt * 0.14)

        const topSpeed = spun ? 12 : turbo ? 48 : boosting ? 43 : 33
        if (accel || turbo) playerSpeed = Math.min(topSpeed, playerSpeed + (turbo ? 42 : boosting ? 32 : 21) * dt)
        else if (brake) playerSpeed = Math.max(0, playerSpeed - 34 * dt)
        else playerSpeed = Math.max(0, playerSpeed - 8 * dt)

        const steerRate = (spun ? 0.8 : 1.95) * Math.min(1, playerSpeed / 10 + 0.35)
        if (left) playerX = Math.max(-0.82, playerX - steerRate * dt)
        if (right) playerX = Math.min(0.82, playerX + steerRate * dt)

        playerDist += playerSpeed * dt

        // Item boxes
        for (const box of itemBoxes) {
          if (nowSec < box.respawnAt) continue
          const bx = box.lane * 0.56
          if (Math.abs(box.dist - playerDist) < 10 && Math.abs(bx - playerX) < 0.28) {
            box.respawnAt = nowSec + 5
            if (!heldItem) {
              const pool: ItemKind[] = ["espresso", "lantern", "fog", "shield"]
              heldItem = pool[Math.floor(Math.random() * pool.length)]
              updateItemButton()
            }
          }
        }

        // Boost pads
        for (const pad of boostPads) {
          const pxLane = pad.lane * 0.56
          if (Math.abs(pad.dist - playerDist) < 10 && Math.abs(pxLane - playerX) < 0.28) {
            turboUntil = Math.max(turboUntil, nowSec + 1.1)
          }
        }

        // Hazards (Red Lantern Shells & Harbour Fog)
        for (let i = hazards.length - 1; i >= 0; i--) {
          const h = hazards[i]
          h.ttl -= dt
          if (h.kind === "shell") h.dist += 58 * dt
          if (h.ttl <= 0) {
            hazards.splice(i, 1)
            continue
          }
          if (h.owner !== "self" && nowSec >= shieldUntil && Math.abs(h.dist - playerDist) < 10 && Math.abs(h.laneX - playerX) < 0.28) {
            spinUntil = nowSec + 1.2
            playerSpeed = Math.min(playerSpeed, 12)
            hazards.splice(i, 1)
            continue
          }
          if (!pvpMode && h.kind === "shell") {
            for (const ai of aiRacers) {
              if (Math.abs(h.dist - ai.dist) < 10 && Math.abs(h.laneX - ai.laneX) < 0.3) {
                ai.spinUntil = nowSec + 1.4
                hazards.splice(i, 1)
                break
              }
            }
          }
        }

        // AI racers (Solo mode)
        if (!pvpMode) {
          for (const ai of aiRacers) {
            if (ai.finishedSec !== null) continue
            const aiSpun = nowSec < ai.spinUntil
            const target = aiSpun ? 11 : ai.baseSpeed + Math.sin(elapsed * 0.8 + ai.phase) * 3.5
            ai.speed += (target - ai.speed) * Math.min(1, dt * 3)
            ai.dist += ai.speed * dt
            ai.laneX += (Math.sin(elapsed * 0.55 + ai.phase) * 0.62 - ai.laneX) * Math.min(1, dt * 1.8)
            if (ai.dist >= COURSE_LEN) ai.finishedSec = elapsed
          }
        }

        // Traffic obstacles
        for (const o of obstacles) {
          o.dist += o.speed * dt
          const ox = o.lane * 0.55
          if (nowSec >= shieldUntil && Math.abs(o.dist - playerDist) < 11 && Math.abs(ox - playerX) < 0.34) {
            playerSpeed = Math.max(6, playerSpeed * 0.45)
            playerDist += 12
          }
        }

        if (playerDist >= COURSE_LEN) {
          finished = true
          const standing = currentStanding()
          const won = standing.place === 1
          const best = saveBusRaceBest(elapsed)
          onFinish({ won, place: standing.place, totalRacers: standing.total, timeSec: elapsed, bestSec: best })
          statusEl.innerHTML = `<span style="color:${won ? "#7dcea0" : "#f0d78a"};">Finished #${standing.place}/${
            standing.total
          } · Time: ${elapsed.toFixed(2)}s · Best: ${best.toFixed(2)}s</span>
          <button type="button" class="mini" data-race-again>Race again</button>`
          statusEl.querySelector("[data-race-again]")?.addEventListener("click", () => resetRace(pvpMode))
        }
      }
    }

    // Sync PvP state at ~12 Hz
    if (pvpMode && coopSession && now - lastRaceSyncMs >= 80) {
      lastRaceSyncMs = now
      const atk = pendingAttack
      pendingAttack = ""
      void sendPartyRace(coopSession, {
        dist: playerDist,
        laneX: playerX,
        speed: playerSpeed,
        finishedSec: finished ? elapsed : null,
        attack: atk,
        attackLane: pendingAttackLane,
        attackDist: pendingAttackDist,
      }).catch(() => {})
    }

    // Draw road & rain
    const W = canvas.width
    const H = canvas.height
    ctx.fillStyle = "#0e141f"
    ctx.fillRect(0, 0, W, H)

    const roadLeft = W * 0.22
    const roadW = W * 0.56
    ctx.fillStyle = "#1d232e"
    ctx.fillRect(roadLeft, 0, roadW, H)

    ctx.fillStyle = "#2b323f"
    ctx.fillRect(roadLeft - 32, 0, 32, H)
    ctx.fillRect(roadLeft + roadW, 0, 32, H)

    const pxPerM = 7
    const scrollPx = (playerDist * pxPerM) % 90
    ctx.strokeStyle = "rgba(240, 215, 138, 0.45)"
    ctx.lineWidth = 3
    ctx.setLineDash([28, 32])
    for (const frac of [0.33, 0.67]) {
      ctx.beginPath()
      ctx.moveTo(roadLeft + roadW * frac, -90 + scrollPx)
      ctx.lineTo(roadLeft + roadW * frac, H + 90)
      ctx.stroke()
    }
    ctx.setLineDash([])

    // Lamp glows
    const lampScroll = (playerDist * pxPerM) % 160
    for (let y = -160 + lampScroll; y < H + 160; y += 160) {
      for (const lx of [roadLeft - 14, roadLeft + roadW + 14]) {
        const grad = ctx.createRadialGradient(lx, y, 2, lx, y, 36)
        grad.addColorStop(0, "rgba(255, 200, 120, 0.75)")
        grad.addColorStop(1, "rgba(255, 200, 120, 0)")
        ctx.fillStyle = grad
        ctx.beginPath()
        ctx.arc(lx, y, 36, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    // Boost pads
    for (const pad of boostPads) {
      const py = H * 0.74 - (pad.dist - playerDist) * pxPerM
      if (py < -30 || py > H + 30) continue
      const px = roadLeft + roadW * (0.5 + pad.lane * 0.28)
      ctx.fillStyle = "rgba(240, 215, 138, 0.8)"
      ctx.fillRect(px - 14, py - 8, 28, 14)
    }

    // Item boxes
    for (const box of itemBoxes) {
      if (nowSec < box.respawnAt) continue
      const by = H * 0.74 - (box.dist - playerDist) * pxPerM
      if (by < -30 || by > H + 30) continue
      const bx = roadLeft + roadW * (0.5 + box.lane * 0.28)
      ctx.fillStyle = "#e55b48"
      ctx.fillRect(bx - 11, by - 11, 22, 22)
      ctx.fillStyle = "#fff5d1"
      ctx.font = "bold 14px system-ui, sans-serif"
      ctx.textAlign = "center"
      ctx.fillText("?", bx, by + 5)
    }

    // Finish line
    const finishY = H * 0.74 - (COURSE_LEN - playerDist) * pxPerM
    if (finishY > -40 && finishY < H + 40) {
      ctx.fillStyle = "#f7eedb"
      ctx.fillRect(roadLeft, finishY, roadW, 10)
      ctx.fillStyle = "#181c24"
      for (let x = roadLeft; x < roadLeft + roadW; x += 24) {
        ctx.fillRect(x, finishY, 12, 10)
      }
    }

    // Landmarks
    for (const lm of LANDMARKS) {
      const ly = H * 0.74 - (lm.dist - playerDist) * pxPerM
      if (ly > 20 && ly < H - 20) {
        ctx.fillStyle = "rgba(247, 238, 219, 0.68)"
        ctx.font = "600 12px system-ui, sans-serif"
        ctx.textAlign = "right"
        ctx.fillText(lm.label, roadLeft - 42, ly)
      }
    }

    // Traffic cars
    for (const o of obstacles) {
      const oy = H * 0.74 - (o.dist - playerDist) * pxPerM
      if (oy < -50 || oy > H + 50) continue
      const ox = roadLeft + roadW * (0.5 + o.lane * 0.28)
      ctx.fillStyle = o.colour
      ctx.fillRect(ox - 13, oy - 20, 26, 40)
      ctx.fillStyle = "#ff453a"
      ctx.fillRect(ox - 10, oy + 17, 6, 3)
      ctx.fillRect(ox + 4, oy + 17, 6, 3)
    }

    // Hazards
    for (const h of hazards) {
      const hy = H * 0.74 - (h.dist - playerDist) * pxPerM
      if (hy < -40 || hy > H + 40) continue
      const hx = roadLeft + roadW * (0.5 + h.laneX * 0.38)
      if (h.kind === "shell") {
        ctx.fillStyle = "#ff453a"
        ctx.beginPath()
        ctx.arc(hx, hy, 10, 0, Math.PI * 2)
        ctx.fill()
      } else {
        ctx.fillStyle = "rgba(200, 215, 235, 0.55)"
        ctx.beginPath()
        ctx.arc(hx, hy, 24, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    // Rival buses (PvP or AI)
    if (pvpMode) {
      remoteRacers.forEach((r, idx) => {
        const ry = H * 0.74 - (r.race.dist - playerDist) * pxPerM
        if (ry < -80 || ry > H + 80) return
        const pair = RIVAL_COLOURS[idx % RIVAL_COLOURS.length]
        drawBus(roadLeft + roadW * (0.5 + r.race.laneX * 0.38), ry, pair[0], pair[1], r.name, false, false)
      })
    } else {
      for (const ai of aiRacers) {
        const ry = H * 0.74 - (ai.dist - playerDist) * pxPerM
        if (ry < -80 || ry > H + 80) continue
        drawBus(roadLeft + roadW * (0.5 + ai.laneX * 0.38), ry, ai.colourTop, ai.colourSide, ai.name, false, nowSec < ai.spinUntil)
      }
    }

    // Player bus
    drawBus(
      roadLeft + roadW * (0.5 + playerX * 0.38),
      H * 0.74,
      "#f0d78a",
      "#2c6f91",
      "YOU",
      nowSec < shieldUntil,
      nowSec < spinUntil,
    )

    // Rain streaks
    ctx.strokeStyle = "rgba(200, 225, 255, 0.22)"
    ctx.lineWidth = 1
    for (let i = 0; i < 28; i++) {
      const rx = (i * 97 + now * 0.25) % W
      const ry = (i * 53 + now * 0.85) % H
      ctx.beginPath()
      ctx.moveTo(rx, ry)
      ctx.lineTo(rx - 3, ry + 14)
      ctx.stroke()
    }

    if (countdown > 0) {
      ctx.fillStyle = "rgba(12,15,22,0.65)"
      ctx.fillRect(0, H * 0.4, W, 64)
      ctx.fillStyle = "#f0d78a"
      ctx.font = "700 30px system-ui, sans-serif"
      ctx.textAlign = "center"
      ctx.fillText(countdown > 0.6 ? `${Math.ceil(countdown - 0.4)}` : "GO!", W / 2, H * 0.4 + 42)
    }

    if (!finished) {
      const standing = currentStanding()
      const pct = Math.min(100, Math.round((playerDist / COURSE_LEN) * 100))
      const bestText = bestBefore !== null ? ` · Best: ${bestBefore.toFixed(2)}s` : ""
      statusEl.textContent = `Pos: #${standing.place}/${standing.total} · ${Math.round(playerSpeed * 2.2)} km/h · Boost: ${Math.round(
        boost * 100,
      )}% · ${pct}% · ${elapsed.toFixed(1)}s${bestText}`
    }

    raf = requestAnimationFrame(frame)
  }

  function cleanup(): void {
    cancelAnimationFrame(raf)
    if (closeStream) closeStream()
    if (pollTimer) window.clearInterval(pollTimer)
    window.removeEventListener("keydown", onKeyDown)
    window.removeEventListener("keyup", onKeyUp)
    overlay.remove()
  }

  raf = requestAnimationFrame(frame)
  return cleanup
}
