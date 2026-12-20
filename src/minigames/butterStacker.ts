import {
  fetchPartyButter,
  openPartyStream,
  sendPartyButter,
  startPartyButter,
  type ButterPayload,
  type PartySession,
} from "../game/party"

export interface ButterStackerResult {
  heightM: number
  pieces: number
  bestHeightM: number
  bestPieces: number
}

const BUTTER_KEY = "lantern-days-butter-stacker-v1"

interface ButterSave {
  bestHeightM: number
  bestPieces: number
}

export function loadButterSave(): ButterSave {
  try {
    const raw = JSON.parse(localStorage.getItem(BUTTER_KEY) ?? "{}") as Partial<ButterSave>
    return {
      bestHeightM: typeof raw.bestHeightM === "number" ? raw.bestHeightM : 0,
      bestPieces: typeof raw.bestPieces === "number" ? raw.bestPieces : 0,
    }
  } catch {
    return { bestHeightM: 0, bestPieces: 0 }
  }
}

function saveButterBest(heightM: number, pieces: number): ButterSave {
  const prev = loadButterSave()
  const next: ButterSave = {
    bestHeightM: Math.max(prev.bestHeightM, heightM),
    bestPieces: Math.max(prev.bestPieces, pieces),
  }
  try {
    localStorage.setItem(BUTTER_KEY, JSON.stringify(next))
  } catch {
    /* ignore */
  }
  return next
}

type FoodKind = "butter" | "hotcake" | "waffle" | "syrup" | "crabcake"

interface FoodSpec {
  kind: FoodKind
  label: string
  w: number
  h: number
  colour: string
  edge: string
  slippery: number
  bounce: number
  weight: number
}

const FOOD_SPECS: Record<FoodKind, FoodSpec> = {
  butter: {
    kind: "butter",
    label: "Butter Pat",
    w: 74,
    h: 22,
    colour: "#f7d458",
    edge: "#d6a422",
    slippery: 1.0,
    bounce: 0.08,
    weight: 0.9,
  },
  hotcake: {
    kind: "hotcake",
    label: "Fluffy Hotcake",
    w: 96,
    h: 24,
    colour: "#d9944e",
    edge: "#9c5f27",
    slippery: 0.25,
    bounce: 0.26,
    weight: 1.0,
  },
  waffle: {
    kind: "waffle",
    label: "Crispy Waffle",
    w: 88,
    h: 26,
    colour: "#e2ab5c",
    edge: "#a66f2b",
    slippery: 0.1,
    bounce: 0.1,
    weight: 1.1,
  },
  syrup: {
    kind: "syrup",
    label: "Syrup Splash",
    w: 58,
    h: 28,
    colour: "#9c481c",
    edge: "#5c240a",
    slippery: 0.0,
    bounce: 0.05,
    weight: 0.7,
  },
  crabcake: {
    kind: "crabcake",
    label: "Victoria Crab Cake",
    w: 82,
    h: 34,
    colour: "#c77442",
    edge: "#7d401e",
    slippery: 0.35,
    bounce: 0.12,
    weight: 1.65,
  },
}

interface StackedPiece {
  spec: FoodSpec
  localX: number // offset relative to plate centre
  y: number // world-space y above plate
  slideVx: number
  sticky: boolean
  bounceOffset: number
  bounceVel: number
}

interface FallingPiece {
  spec: FoodSpec
  x: number
  y: number
  vx: number
  vy: number
}

type HazardKind = "wind" | "gull" | "horn"

const HAZARD_LABELS: Record<HazardKind, string> = {
  wind: "Harbour Wind Gust!",
  gull: "Passing Seagull!",
  horn: "Ferry Horn Rumble!",
}

const BAR_COLOURS = ["#7dcea0", "#64b5f6", "#ffb74d", "#e57373", "#ba68c8", "#4dd0e1"]

/**
 * Opens the Butter Stacker tactile physics minigame overlay in Market Square.
 */
export function openButterStackerOverlay(
  host: HTMLElement,
  onFinish: (result: ButterStackerResult) => void,
  onClose: () => void,
  coopSession: PartySession | null = null,
): () => void {
  const overlay = document.createElement("div")
  overlay.className = "minigame-overlay"
  overlay.style.cssText =
    "position:absolute;inset:0;z-index:20;background:rgba(14,16,22,0.92);display:flex;align-items:center;justify-content:center;padding:10px;"

  const card = document.createElement("div")
  card.style.cssText =
    "width:min(780px,100%);background:#1f1c18;border:2px solid #d49b3b;border-radius:14px;padding:14px;color:#f7eedb;font-family:system-ui,sans-serif;box-shadow:0 18px 50px rgba(0,0,0,0.65);"
  card.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
      <div>
        <strong style="font-size:1.05rem;color:#f7d458;">Butter Stacker · Market Square Diner</strong>
        <div style="font-size:0.76rem;color:#d9c4a4;">Space / Click / Tap to drop from the skillet onto the wobbling plate</div>
      </div>
      <div style="display:flex;gap:6px;align-items:center;">
        ${coopSession ? `<button type="button" class="mini" data-bs-party>Start 60s Stack-Off (${coopSession.code})</button>` : ""}
        <button type="button" class="mini" data-bs-mute>Sound: On</button>
        <button type="button" class="mini" data-bs-close>Leave diner</button>
      </div>
    </div>
    <div style="display:grid;grid-template-columns:1fr auto;gap:10px;align-items:start;">
      <canvas width="560" height="450" style="width:100%;height:auto;border-radius:10px;background:#87bdd8;display:block;cursor:pointer;border:2px solid #59442a;"></canvas>
      <div style="width:176px;display:flex;flex-direction:column;gap:8px;" data-bs-side></div>
    </div>
    <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;font-size:0.84rem;" data-bs-status></div>
  `
  overlay.appendChild(card)
  host.appendChild(overlay)

  const canvas = card.querySelector("canvas")!
  const ctx = canvas.getContext("2d")!
  const sideEl = card.querySelector<HTMLElement>("[data-bs-side]")!
  const statusEl = card.querySelector<HTMLElement>("[data-bs-status]")!
  const muteBtn = card.querySelector<HTMLButtonElement>("[data-bs-mute]")!
  const partyBtn = card.querySelector<HTMLButtonElement>("[data-bs-party]")

  let muted = false
  let audioCtx: AudioContext | null = null
  function sound(freq: number, dur = 0.12, type: OscillatorType = "sine", vol = 0.045): void {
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
      /* ignore */
    }
  }

  muteBtn.addEventListener("click", () => {
    muted = !muted
    muteBtn.textContent = muted ? "Sound: Off" : "Sound: On"
  })

  const W = 560
  const H = 450
  const PLATE_BASE_Y = 382
  const PX_PER_METRE = 68

  let saved = loadButterSave()
  let stack: StackedPiece[] = []
  let falling: FallingPiece | null = null
  let nextSpec: FoodSpec = FOOD_SPECS.hotcake
  let skilletX = W * 0.5
  let skilletDir = 1
  let skilletSpeed = 165
  let stickyCharges = 0

  let towerAngle = 0
  let towerAngVel = 0
  let swayPct = 0
  let camY = 0
  let collapsed = false
  let collapsePieces: Array<{ x: number; y: number; vx: number; vy: number; rot: number; vr: number; spec: FoodSpec }> = []
  let heightM = 0
  let perfectFlash = 0

  // Hazards
  let hazardWarn: { kind: HazardKind; timer: number } | null = null
  let hazardActive: { kind: HazardKind; timer: number; dir: number; gullX: number } | null = null
  let nextHazardAt = 5

  // Party 60s Stack-Off state
  let partyMode = false
  let partyStartAt = 0
  let partyEndAt = 0
  let selfId = ""
  let remotePlayers: ButterPayload["players"] = []
  let lastSyncMs = 0

  function pickNextFood(count: number): FoodSpec {
    if (count === 0) return FOOD_SPECS.hotcake
    if (count % 7 === 6) return FOOD_SPECS.syrup
    if (count % 6 === 5) return FOOD_SPECS.crabcake
    const r = Math.random()
    if (r < 0.34) return FOOD_SPECS.butter
    if (r < 0.68) return FOOD_SPECS.hotcake
    return FOOD_SPECS.waffle
  }

  function resetGame(isParty = false): void {
    partyMode = isParty
    stack = []
    falling = null
    nextSpec = pickNextFood(0)
    skilletX = W * 0.5
    skilletDir = 1
    skilletSpeed = 165
    stickyCharges = 0
    towerAngle = 0
    towerAngVel = 0
    swayPct = 0
    camY = 0
    collapsed = false
    collapsePieces = []
    heightM = 0
    perfectFlash = 0
    hazardWarn = null
    hazardActive = null
    nextHazardAt = 5
  }

  resetGame()

  function dropFromSkillet(): void {
    if (collapsed || falling) return
    if (partyMode && partyEndAt > 0 && Date.now() >= partyEndAt) return
    const dropWorldY = 74 + camY
    falling = {
      spec: nextSpec,
      x: skilletX,
      y: dropWorldY,
      vx: skilletDir * skilletSpeed * 0.14,
      vy: 40,
    }
    sound(520, 0.08, "triangle", 0.03)
    nextSpec = pickNextFood(stack.length + 1)
  }

  function triggerCollapse(): void {
    if (collapsed) return
    collapsed = true
    sound(125, 0.38, "sawtooth", 0.05)
    saved = saveButterBest(heightM, stack.length)
    collapsePieces = stack.map((p, idx) => ({
      x: W * 0.5 + p.localX + Math.sin(towerAngle) * p.y,
      y: PLATE_BASE_Y - p.y,
      vx: (Math.sin(towerAngle) * 180 + (idx % 2 === 0 ? -1 : 1) * 45) * (0.6 + idx * 0.08),
      vy: -80 - Math.random() * 110,
      rot: towerAngle,
      vr: (Math.random() - 0.5) * 6,
      spec: p.spec,
    }))
    onFinish({ heightM, pieces: stack.length, bestHeightM: saved.bestHeightM, bestPieces: saved.bestPieces })
  }

  function applyButterPayload(payload: ButterPayload): void {
    selfId = payload.selfId
    remotePlayers = payload.players
    if (payload.startAt > partyStartAt) {
      partyStartAt = payload.startAt
      partyEndAt = payload.endAt
      resetGame(true)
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
            void fetchPartyButter(coopSession).then(applyButterPayload).catch(() => {})
          }, 200)
        }
      },
      undefined,
      undefined,
      applyButterPayload,
    )
    void fetchPartyButter(coopSession).then(applyButterPayload).catch(() => {})
  }

  partyBtn?.addEventListener("click", () => {
    if (!coopSession) return
    void startPartyButter(coopSession).catch(() => {})
  })

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.code === "Escape") {
      cleanup()
      onClose()
      return
    }
    if (e.code === "Space") {
      e.preventDefault()
      if (collapsed) resetGame(partyMode)
      else dropFromSkillet()
    }
  }
  window.addEventListener("keydown", onKeyDown)

  canvas.addEventListener("pointerdown", () => {
    if (collapsed) resetGame(partyMode)
    else dropFromSkillet()
  })
  card.querySelector("[data-bs-close]")?.addEventListener("click", () => {
    cleanup()
    onClose()
  })

  let raf = 0
  let lastT = performance.now()

  function frame(now: number): void {
    const dt = Math.min(0.033, (now - lastT) / 1000)
    lastT = now
    perfectFlash = Math.max(0, perfectFlash - dt * 2.5)

    const partyTimeLeft = partyMode && partyEndAt > 0 ? Math.max(0, (partyEndAt - Date.now()) / 1000) : null

    if (!collapsed && (partyTimeLeft === null || partyTimeLeft > 0)) {
      // Swing skillet overhead
      skilletSpeed = Math.min(310, 165 + stack.length * 7.5)
      skilletX += skilletDir * skilletSpeed * dt
      if (skilletX > W - 82) {
        skilletX = W - 82
        skilletDir = -1
      } else if (skilletX < 82) {
        skilletX = 82
        skilletDir = 1
      }

      // Hazard scheduling every 5 pieces
      if (stack.length >= nextHazardAt && !hazardWarn && !hazardActive) {
        nextHazardAt += 5
        const kinds: HazardKind[] = ["wind", "gull", "horn"]
        hazardWarn = { kind: kinds[Math.floor(Math.random() * kinds.length)], timer: 1.2 }
        sound(620, 0.12, "triangle", 0.03)
      }
      if (hazardWarn) {
        hazardWarn.timer -= dt
        if (hazardWarn.timer <= 0) {
          const kind = hazardWarn.kind
          hazardWarn = null
          hazardActive = { kind, timer: 2.2, dir: Math.random() < 0.5 ? -1 : 1, gullX: -40 }
          if (kind === "horn") sound(110, 0.65, "sawtooth", 0.04)
          else if (kind === "gull") sound(780, 0.14, "triangle", 0.035)
        }
      }
      if (hazardActive) {
        hazardActive.timer -= dt
        if (hazardActive.kind === "wind") {
          towerAngVel += hazardActive.dir * 0.22 * dt
        } else if (hazardActive.kind === "gull") {
          hazardActive.gullX += 310 * dt
          if (stack.length > 0 && Math.abs(hazardActive.gullX - W * 0.5) < 40) {
            towerAngVel += 0.16 * dt
          }
        } else if (hazardActive.kind === "horn") {
          towerAngVel += Math.sin(now * 0.035) * 0.35 * dt
        }
        if (hazardActive.timer <= 0) hazardActive = null
      }

      // Falling item physics
      if (falling) {
        if (hazardActive?.kind === "wind") falling.vx += hazardActive.dir * 110 * dt
        falling.vy += 980 * dt
        falling.x += falling.vx * dt
        falling.y += falling.vy * dt

        const topPiece = stack[stack.length - 1]
        const targetLocalY = topPiece ? topPiece.y + topPiece.spec.h : 0
        const targetScreenY = PLATE_BASE_Y - targetLocalY
        const prevCenterLocalX = topPiece ? topPiece.localX : 0
        const supportHalfW = topPiece ? topPiece.spec.w * 0.5 : 74

        if (falling.y + falling.spec.h * 0.5 >= targetScreenY) {
          const relX = falling.x - (W * 0.5 + Math.sin(towerAngle) * targetLocalY)
          const overhang = Math.abs(relX - prevCenterLocalX)

          if (overhang > supportHalfW + falling.spec.w * 0.22) {
            // Missed the tower completely
            falling = null
            triggerCollapse()
          } else {
            if (falling.spec.kind === "syrup") {
              stickyCharges = 2
              sound(440, 0.18, "sine", 0.04)
            } else if (falling.spec.kind === "butter") {
              sound(290, 0.12, "triangle", 0.04)
            } else {
              sound(195, 0.1, "sine", 0.04)
            }

            const isSticky = stickyCharges > 0
            if (falling.spec.kind !== "syrup" && stickyCharges > 0) stickyCharges--

            const perfect = overhang < 7
            if (perfect) {
              perfectFlash = 1
              sound(880, 0.18, "sine", 0.045)
            }

            stack.push({
              spec: falling.spec,
              localX: relX,
              y: targetLocalY,
              slideVx: isSticky ? 0 : (relX - prevCenterLocalX) * falling.spec.slippery * 0.55,
              sticky: isSticky,
              bounceOffset: falling.spec.bounce * 16,
              bounceVel: 0,
            })
            falling = null
            heightM = Number(((targetLocalY + stack[stack.length - 1].spec.h) / PX_PER_METRE).toFixed(2))
            saved = saveButterBest(heightM, stack.length)
          }
        } else if (falling.y > PLATE_BASE_Y + 90) {
          falling = null
          triggerCollapse()
        }
      }

      // Tower sway & balance physics
      let comTorque = 0
      for (let i = 0; i < stack.length; i++) {
        const p = stack[i]
        if (Math.abs(p.slideVx) > 0.2) {
          p.localX += p.slideVx * dt
          p.slideVx *= Math.exp(-dt * 4.5)
        }
        if (p.bounceOffset > 0.05) {
          p.bounceOffset *= Math.exp(-dt * 12)
        }
        comTorque += p.localX * p.spec.weight * (0.0012 + i * 0.00018)
      }

      const springRestore = -towerAngle * Math.max(2.2, 6.2 - stack.length * 0.18)
      towerAngVel += (springRestore + comTorque) * dt
      towerAngVel *= Math.exp(-dt * 2.4)
      towerAngle += towerAngVel * dt

      swayPct = Math.min(100, Math.round((Math.abs(towerAngle) / 0.36) * 100))
      if (Math.abs(towerAngle) > 0.36 && stack.length > 1) {
        triggerCollapse()
      }

      // Smooth upward camera pan as tower climbs
      const topLocalY = stack.length ? stack[stack.length - 1].y + stack[stack.length - 1].spec.h : 0
      const targetCamY = Math.max(0, topLocalY - 190)
      camY += (targetCamY - camY) * Math.min(1, dt * 4.5)
    } else if (collapsed) {
      for (const cp of collapsePieces) {
        cp.vy += 880 * dt
        cp.x += cp.vx * dt
        cp.y += cp.vy * dt
        cp.rot += cp.vr * dt
      }
    }

    // Party sync
    if (partyMode && coopSession && now - lastSyncMs >= 160) {
      lastSyncMs = now
      void sendPartyButter(coopSession, { heightM, pieces: stack.length, collapsed }).catch(() => {})
    }

    // Render sunny Market Square diner window + harbour view
    const skyGrad = ctx.createLinearGradient(0, 0, 0, H)
    skyGrad.addColorStop(0, "#6fa8cf")
    skyGrad.addColorStop(1, "#cfe3f2")
    ctx.fillStyle = skyGrad
    ctx.fillRect(0, 0, W, H)

    // Clouds & brick rooftops parallaxed by camY
    ctx.fillStyle = "rgba(255,255,255,0.72)"
    for (let i = 0; i < 4; i++) {
      const cy = ((90 + i * 115 + camY * 0.25) % (H + 80)) - 40
      const cx = 75 + i * 125
      ctx.beginPath()
      ctx.ellipse(cx, cy, 42, 16, 0, 0, Math.PI * 2)
      ctx.fill()
    }

    // Distant Inner Harbour water & Market Square brick edge
    const horizonY = PLATE_BASE_Y + camY * 0.55 - 12
    if (horizonY < H + 80) {
      ctx.fillStyle = "#487c9e"
      ctx.fillRect(0, horizonY - 30, W, 38)
      ctx.fillStyle = "#8a4236"
      ctx.fillRect(0, horizonY, 64, 90)
      ctx.fillRect(W - 64, horizonY, 64, 90)
    }

    // Metre height markers
    ctx.strokeStyle = "rgba(20, 24, 32, 0.18)"
    ctx.fillStyle = "rgba(20, 24, 32, 0.55)"
    ctx.font = "600 11px system-ui, sans-serif"
    ctx.textAlign = "left"
    for (let m = 1; m <= 15; m++) {
      const my = PLATE_BASE_Y - m * PX_PER_METRE + camY
      if (my > 20 && my < H - 40) {
        ctx.beginPath()
        ctx.moveTo(10, my)
        ctx.lineTo(W - 10, my)
        ctx.stroke()
        ctx.fillText(`${m.toFixed(1)} m`, 12, my - 4)
      }
    }

    // Checkered diner counter at bottom
    const counterY = PLATE_BASE_Y + 10 + camY
    if (counterY < H + 40) {
      for (let x = 0; x < W; x += 28) {
        ctx.fillStyle = (x / 28) % 2 === 0 ? "#f7eedb" : "#b8352a"
        ctx.fillRect(x, counterY, 28, H - counterY + 40)
      }
    }

    // Diner plate + stacked tower
    ctx.save()
    const plateScreenY = PLATE_BASE_Y + camY
    const hornShake = hazardActive?.kind === "horn" ? Math.sin(now * 0.06) * 4 : 0
    ctx.translate(W * 0.5 + hornShake, plateScreenY)
    ctx.rotate(towerAngle)

    // White diner plate
    ctx.fillStyle = "#f4f2ec"
    ctx.beginPath()
    ctx.ellipse(0, 4, 82, 10, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = "#b5b0a6"
    ctx.lineWidth = 2
    ctx.stroke()

    if (!collapsed) {
      for (const p of stack) {
        const py = -p.y - p.spec.h + p.bounceOffset
        ctx.fillStyle = p.spec.colour
        ctx.fillRect(p.localX - p.spec.w * 0.5, py, p.spec.w, p.spec.h)
        ctx.strokeStyle = p.spec.edge
        ctx.lineWidth = 2
        ctx.strokeRect(p.localX - p.spec.w * 0.5, py, p.spec.w, p.spec.h)
        if (p.sticky) {
          ctx.fillStyle = "rgba(156, 72, 28, 0.75)"
          ctx.fillRect(p.localX - p.spec.w * 0.45, py, p.spec.w * 0.9, 5)
        }
      }
    }
    ctx.restore()

    // Collapsed pieces
    if (collapsed) {
      for (const cp of collapsePieces) {
        ctx.save()
        ctx.translate(cp.x, cp.y + camY)
        ctx.rotate(cp.rot)
        ctx.fillStyle = cp.spec.colour
        ctx.fillRect(-cp.spec.w * 0.5, -cp.spec.h * 0.5, cp.spec.w, cp.spec.h)
        ctx.restore()
      }
    }

    // Falling piece
    if (falling) {
      const fy = falling.y - camY
      ctx.fillStyle = falling.spec.colour
      ctx.fillRect(falling.x - falling.spec.w * 0.5, fy - falling.spec.h * 0.5, falling.spec.w, falling.spec.h)
      ctx.strokeStyle = falling.spec.edge
      ctx.lineWidth = 2
      ctx.strokeRect(falling.x - falling.spec.w * 0.5, fy - falling.spec.h * 0.5, falling.spec.w, falling.spec.h)
    }

    // Overhead sizzling skillet carrying next piece
    if (!collapsed) {
      ctx.fillStyle = "#2b2f38"
      ctx.fillRect(skilletX - 46, 36, 92, 10)
      ctx.fillRect(skilletX + 46, 38, 28, 6)
      ctx.fillStyle = nextSpec.colour
      ctx.fillRect(skilletX - nextSpec.w * 0.5, 48, nextSpec.w, nextSpec.h)
      ctx.strokeStyle = nextSpec.edge
      ctx.lineWidth = 2
      ctx.strokeRect(skilletX - nextSpec.w * 0.5, 48, nextSpec.w, nextSpec.h)
    }

    // Seagull visual
    if (hazardActive?.kind === "gull") {
      ctx.fillStyle = "#ffffff"
      ctx.beginPath()
      ctx.arc(hazardActive.gullX, 145, 14, 0, Math.PI * 2)
      ctx.fill()
    }

    // Hazard warning / active banner
    if (hazardWarn || hazardActive) {
      const label = HAZARD_LABELS[(hazardWarn ?? hazardActive)!.kind]
      ctx.fillStyle = hazardWarn ? "rgba(240, 180, 60, 0.88)" : "rgba(215, 65, 50, 0.88)"
      ctx.fillRect(W * 0.2, 86, W * 0.6, 30)
      ctx.fillStyle = "#14161c"
      ctx.font = "700 14px system-ui, sans-serif"
      ctx.textAlign = "center"
      ctx.fillText(hazardWarn ? `Heads up: ${label}` : label, W * 0.5, 106)
    }

    if (perfectFlash > 0.05) {
      ctx.fillStyle = `rgba(255, 240, 160, ${perfectFlash})`
      ctx.font = "700 18px Georgia, serif"
      ctx.textAlign = "center"
      ctx.fillText("Perfect Centre!", W * 0.5, 140)
    }

    if (collapsed) {
      ctx.fillStyle = "rgba(14, 16, 22, 0.78)"
      ctx.fillRect(40, 145, W - 80, 128)
      ctx.fillStyle = "#f7d458"
      ctx.font = "700 24px Georgia, serif"
      ctx.textAlign = "center"
      ctx.fillText("Timber! Butter Down!", W * 0.5, 190)
      ctx.fillStyle = "#f7eedb"
      ctx.font = "15px system-ui, sans-serif"
      ctx.fillText(`Height: ${heightM.toFixed(2)} m · Pieces: ${stack.length} · Best: ${saved.bestHeightM.toFixed(2)} m`, W * 0.5, 224)
      ctx.fillStyle = "#d9c4a4"
      ctx.font = "13px system-ui, sans-serif"
      ctx.fillText("Press Space, tap, or click Stack Again", W * 0.5, 250)
    }

    // Side HUD (Tower Sway, Next Piece, Party Stack-Off bars)
    const swayCol = swayPct > 70 ? "#e57373" : swayPct > 40 ? "#ffb74d" : "#7dcea0"
    let partyHtml = ""
    if (partyMode && remotePlayers.length) {
      const sorted = [...remotePlayers].sort((a, b) => b.butter.heightM - a.butter.heightM)
      partyHtml = `<div style="padding:8px;border-radius:8px;background:#141210;font-size:0.78rem;">
        <div style="color:#f7d458;font-weight:600;margin-bottom:4px;">Stack-Off (${partyTimeLeft !== null ? `${Math.ceil(partyTimeLeft)}s` : "Live"})</div>
        ${sorted
          .map(
            (p, idx) =>
              `<div style="margin:3px 0;">
                <div style="display:flex;justify-content:space-between;"><span>${p.id === selfId ? "You" : p.name}</span><span>${p.butter.heightM.toFixed(1)}m</span></div>
                <div style="height:5px;background:#2a241d;border-radius:4px;overflow:hidden;"><div style="height:100%;width:${Math.min(
                  100,
                  p.butter.heightM * 18,
                )}%;background:${BAR_COLOURS[idx % BAR_COLOURS.length]};"></div></div>
              </div>`,
          )
          .join("")}
      </div>`
    }

    sideEl.innerHTML = `
      <div style="padding:10px;border-radius:10px;background:#141210;font-size:0.82rem;">
        <div>Height: <strong style="color:#f7d458;">${heightM.toFixed(2)} m</strong></div>
        <div>Pieces: <strong>${stack.length}</strong></div>
        <div>Best: <strong>${saved.bestHeightM.toFixed(2)} m</strong> (${saved.bestPieces})</div>
        <div style="margin-top:6px;">Tower Sway: <strong style="color:${swayCol};">${swayPct}%</strong></div>
        <div style="height:6px;background:#2a241d;border-radius:4px;overflow:hidden;margin-top:3px;">
          <div style="height:100%;width:${swayPct}%;background:${swayCol};"></div>
        </div>
        <div style="margin-top:8px;font-size:0.76rem;color:#d9c4a4;">Next: ${nextSpec.label}${
          stickyCharges > 0 ? `<br><span style="color:#ffb74d;">Syrup Grip: ${stickyCharges} left</span>` : ""
        }</div>
      </div>
      ${partyHtml}
      <button type="button" class="mini" data-bs-again>${collapsed ? "Stack Again" : "Reset Tower"}</button>
    `
    sideEl.querySelector("[data-bs-again]")?.addEventListener("click", () => resetGame(partyMode))

    statusEl.textContent = `Pieces: ${stack.length} · Height: ${heightM.toFixed(2)} m · Best: ${saved.bestHeightM.toFixed(2)} m`
    raf = requestAnimationFrame(frame)
  }

  function cleanup(): void {
    cancelAnimationFrame(raf)
    if (closeStream) closeStream()
    if (pollTimer) window.clearInterval(pollTimer)
    window.removeEventListener("keydown", onKeyDown)
    if (audioCtx) void audioCtx.close().catch(() => {})
    overlay.remove()
  }

  raf = requestAnimationFrame(frame)
  return cleanup
}
