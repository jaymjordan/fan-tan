import { PinballAudio } from "./pinball/audio"
import { PinballDmd } from "./pinball/dmd"
import {
  createPinballState,
  drainPinballEvents,
  launchFromPlunger,
  nudgeTable,
  stepPinball,
  type PinballState,
} from "./pinball/physics"
import { CAMERA_MODE_LABELS, PinballScene, type CameraModeIndex } from "./pinball/scene"
import { PINBALL_TABLES, type PinballTableSpec } from "./pinball/tables"
import {
  bindHoldButton,
  mountMinigameOverlay,
  unmountMinigameOverlay,
} from "./viewport"
import {
  fallbackMinigameIdentity,
  ThrottledSender,
  type MinigamePlayerIdentity,
  type RoomMember,
} from "./netRoom"
import { mountMinigameMultiplayerUi } from "./lobbyUi"
import type { PartySession } from "../game/party"

export { PINBALL_TABLES, type PinballTableSpec }

export type PinballStanding = {
  id: string
  name: string
  colour: string
  score: number
  ballNumber: number
  gameOver: boolean
  multiball: boolean
}

/** Sorts Pinball multiplayer standings: highest score, then fewest balls used, then name. */
export function sortPinballStandings(entries: readonly PinballStanding[]): PinballStanding[] {
  return [...entries].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    if (a.gameOver !== b.gameOver) return a.gameOver ? 1 : -1
    if (a.ballNumber !== b.ballNumber) return a.ballNumber - b.ballNumber
    return a.name.localeCompare(b.name)
  })
}

const SCORE_KEY = "lantern-days-pinball-v1"

export function loadPinballBest(tableId: string): number {
  try {
    const raw = JSON.parse(localStorage.getItem(SCORE_KEY) ?? "{}") as Record<string, number>
    return typeof raw[tableId] === "number" ? raw[tableId] : 0
  } catch {
    return 0
  }
}

function savePinballBest(tableId: string, score: number): number {
  const prev = loadPinballBest(tableId)
  const best = Math.max(prev, score)
  try {
    const raw = JSON.parse(localStorage.getItem(SCORE_KEY) ?? "{}") as Record<string, number>
    raw[tableId] = best
    localStorage.setItem(SCORE_KEY, JSON.stringify(raw))
  } catch {
    /* ignore */
  }
  return best
}

/**
 * Opens the full-screen 3D 516 Fisgard Pinball arcade experience with 4 Victoria tables,
 * elevated wireform ramps, 3-ball Multiball, live amber DMD, missions, and 4 camera views.
 */
export function openPinballArcadeOverlay(
  _host: HTMLElement,
  onGameEnd: (tableId: string, score: number) => void,
  onClose: () => void,
  coopSession: PartySession | null = null,
  playerIdentity?: MinigamePlayerIdentity,
): () => void {
  const selfIdentity = playerIdentity ?? fallbackMinigameIdentity("Player", "#f7d458")
  const overlay = mountMinigameOverlay("pinball-overlay", "516 Fisgard Pinball")
  overlay.innerHTML = `
    <style>
      .pb-dmd-wrap {
        pointer-events: auto;
        width: min(260px, 100%);
        height: 44px;
        border-radius: 8px;
        padding: 3px;
        background: #0d0a08;
        border: 1.5px solid rgba(240, 215, 138, 0.45);
        box-shadow: inset 0 0 10px rgba(0, 0, 0, 0.85), 0 4px 12px rgba(0, 0, 0, 0.5);
        overflow: hidden;
      }
      .pb-dmd-wrap canvas {
        width: 100%;
        height: 100%;
        display: block;
        border-radius: 5px;
      }
      .pb-tables-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
        width: min(680px, 100%);
        margin-top: 8px;
      }
      .pb-table-card {
        text-align: left;
        padding: 12px 14px;
        border-radius: 12px;
        background: rgba(18, 22, 32, 0.94);
        border: 1.5px solid rgba(240, 215, 138, 0.32);
        color: #f7eedb;
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      .pb-table-card.is-active {
        border-color: #f7d458;
        background: rgba(34, 30, 24, 0.96);
      }
      .pb-plunger-bar {
        display: block;
        height: 4px;
        width: 100%;
        margin-top: 4px;
        border-radius: 99px;
        background: rgba(255, 255, 255, 0.16);
        overflow: hidden;
      }
      .pb-plunger-bar > span {
        display: block;
        height: 100%;
        width: 0%;
        background: linear-gradient(90deg, #54c986, #f7d458, #e55b48);
      }
      @media (max-width: 640px) {
        .pb-tables-grid {
          grid-template-columns: 1fr;
        }
        .pb-dmd-wrap {
          width: min(210px, 60vw);
          height: 36px;
        }
      }
    </style>
    <div class="mg-stage">
      <canvas data-pb-canvas></canvas>
      <div class="mg-topbar">
        <div class="mg-topbar-row">
          <div class="pb-dmd-wrap" aria-label="Score display">
            <canvas data-pb-dmd></canvas>
          </div>
          <div class="mg-topbar-group" data-pb-topbar-group>
            <button type="button" class="mg-btn" data-pb-cam>Cam: FX Dynamic</button>
            <button type="button" class="mg-btn" data-pb-tables-btn>Tables</button>
            <button type="button" class="mg-btn" data-pb-mute>Sound: On</button>
            <button type="button" class="mg-btn" data-pb-close>Leave</button>
          </div>
        </div>
        <div class="mg-hud-row">
          <span class="mg-pill" data-pb-table-name>Dragon Alley</span>
          <span class="mg-pill">Score <strong data-pb-score>0</strong></span>
          <span class="mg-pill">Ball <strong data-pb-ball>1/3</strong></span>
          <span class="mg-pill"><strong data-pb-mult>1x</strong></span>
          <span class="mg-pill" data-pb-mission style="display:none;"></span>
          <span class="mg-pill" data-pb-save style="display:none;color:#ffdf6b;">SAVE</span>
          <span class="mg-pill" data-pb-lock style="display:none;color:#74d4ff;"></span>
        </div>
      </div>
      <div class="mg-controls">
        <div class="mg-pad-group">
          <button type="button" class="mg-pad" data-pb-left aria-label="Left flipper">LEFT</button>
          <button type="button" class="mg-pad small" data-pb-nudge aria-label="Nudge table">Nudge</button>
        </div>
        <div class="mg-pad-group">
          <button type="button" class="mg-pad primary" data-pb-launch aria-label="Hold to launch">
            LAUNCH
            <span class="pb-plunger-bar"><span data-pb-plunger-fill></span></span>
          </button>
        </div>
        <div class="mg-pad-group">
          <button type="button" class="mg-pad" data-pb-right aria-label="Right flipper">RIGHT</button>
        </div>
      </div>
      <div class="mg-leaderboard" data-pb-board style="display:none;"></div>
      <div class="mg-modal" data-pb-tables-modal style="display:none;"></div>
      <div class="mg-modal" data-pb-gameover style="display:none;"></div>
    </div>
  `

  const stageEl = overlay.querySelector<HTMLElement>(".mg-stage")!
  const topbarGroup = overlay.querySelector<HTMLElement>("[data-pb-topbar-group]")!
  const boardEl = overlay.querySelector<HTMLElement>("[data-pb-board]")!
  const canvas = overlay.querySelector<HTMLCanvasElement>("[data-pb-canvas]")!
  const dmdMirror = overlay.querySelector<HTMLCanvasElement>("[data-pb-dmd]")!
  const camBtn = overlay.querySelector<HTMLButtonElement>("[data-pb-cam]")!
  const tablesBtn = overlay.querySelector<HTMLButtonElement>("[data-pb-tables-btn]")!
  const muteBtn = overlay.querySelector<HTMLButtonElement>("[data-pb-mute]")!
  const tablesModal = overlay.querySelector<HTMLElement>("[data-pb-tables-modal]")!
  const gameOverEl = overlay.querySelector<HTMLElement>("[data-pb-gameover]")!
  const tableNameEl = overlay.querySelector<HTMLElement>("[data-pb-table-name]")!
  const scoreEl = overlay.querySelector<HTMLElement>("[data-pb-score]")!
  const ballEl = overlay.querySelector<HTMLElement>("[data-pb-ball]")!
  const multEl = overlay.querySelector<HTMLElement>("[data-pb-mult]")!
  const missionEl = overlay.querySelector<HTMLElement>("[data-pb-mission]")!
  const saveEl = overlay.querySelector<HTMLElement>("[data-pb-save]")!
  const lockEl = overlay.querySelector<HTMLElement>("[data-pb-lock]")!
  const launchBtn = overlay.querySelector<HTMLButtonElement>("[data-pb-launch]")!
  const plungerFill = overlay.querySelector<HTMLElement>("[data-pb-plunger-fill]")!

  const dmd = new PinballDmd()
  dmd.setMirror(dmdMirror)
  const audio = new PinballAudio()
  const gfx = new PinballScene(canvas, dmd)

  let state: PinballState = createPinballState(PINBALL_TABLES[0], loadPinballBest(PINBALL_TABLES[0].id))
  let cameraMode: CameraModeIndex = 0
  let modalOpen = false
  let mpActive = false
  let mpStandings = new Map<string, PinballStanding>()
  const scoreSender = new ThrottledSender(250)

  function updateOwnStanding(force = false): void {
    if (!mpActive) return
    mpStandings.set(selfIdentity.id, {
      id: selfIdentity.id,
      name: selfIdentity.name,
      colour: selfIdentity.colour,
      score: state.score,
      ballNumber: state.ballNumber,
      gameOver: state.gameOver,
      multiball: state.multiballActive,
    })
    renderBoard()
    if (scoreSender.canSend(performance.now(), force)) {
      lobby.client.send("pinball_score", {
        name: selfIdentity.name,
        colour: selfIdentity.colour,
        score: state.score,
        ballNumber: state.ballNumber,
        gameOver: state.gameOver,
        multiball: state.multiballActive,
      })
    }
  }

  function renderBoard(): void {
    if (!mpActive || mpStandings.size === 0) {
      boardEl.style.display = "none"
      return
    }
    const sorted = sortPinballStandings([...mpStandings.values()])
    boardEl.style.display = "block"
    boardEl.innerHTML = `
      <div style="color:#f7d458;font-weight:700;margin-bottom:4px;font-size:0.74rem;letter-spacing:0.06em;">ARCADE SHOWDOWN</div>
      ${sorted
        .map((p, idx) => {
          const badge = p.gameOver ? "Done" : `B${p.ballNumber}`
          const mb = p.multiball ? ` <span style="color:#ffdf6b;font-weight:700;">MB!</span>` : ""
          const selfStyle = p.id === selfIdentity.id ? "color:#7dcea0;font-weight:700;" : ""
          return `<div style="display:flex;justify-content:space-between;gap:8px;font-size:0.74rem;${selfStyle}">
            <span>#${idx + 1} ${p.name} <span style="opacity:0.7;">(${badge})</span>${mb}</span>
            <strong>${p.score.toLocaleString()}</strong>
          </div>`
        })
        .join("")}
    `
  }

  function startMultiplayerShowdown(tableId: string, members: RoomMember[]): void {
    const spec = PINBALL_TABLES.find((t) => t.id === tableId) ?? PINBALL_TABLES[0]
    mpActive = true
    mpStandings = new Map()
    for (const m of members) {
      mpStandings.set(m.id, {
        id: m.id,
        name: m.name,
        colour: m.colour,
        score: 0,
        ballNumber: 1,
        gameOver: false,
        multiball: false,
      })
    }
    scoreSender.reset()
    startTable(spec)
    updateOwnStanding(true)
  }

  const tableOptionsHtml = `
    <div style="display:flex;flex-direction:column;gap:4px;align-items:center;">
      <label style="font-size:0.76rem;color:#d9c4a4;">Table</label>
      <select data-pb-mp-table style="min-height:36px;border-radius:8px;background:#1a1e28;color:#f7eedb;border:1px solid rgba(240,215,138,0.4);padding:4px 10px;">
        ${PINBALL_TABLES.map((t) => `<option value="${t.id}">${t.name}</option>`).join("")}
      </select>
    </div>
  `
  const lobby = mountMinigameMultiplayerUi({
    overlay,
    stageEl,
    topbarGroup,
    gameId: "pinball",
    gameTitle: "516 Fisgard Pinball",
    identity: selfIdentity,
    defaultCode: coopSession?.code,
    startLabel: "Start Showdown",
    description: "Compete head-to-head on the same 3-ball Victoria pinball table with live scores.",
    settingsHtml: tableOptionsHtml,
    onStartMatch: ({ members, settingsRoot }) => {
      const sel = settingsRoot.querySelector<HTMLSelectElement>("[data-pb-mp-table]")
      const tableId = sel?.value || state.table.id
      lobby.client.send("match_start", { tableId, members })
      startMultiplayerShowdown(tableId, members)
    },
    onMessage: (env) => {
      const p = (env.payload ?? {}) as Record<string, unknown>
      if (env.type === "match_start") {
        const tableId = typeof p.tableId === "string" ? p.tableId : PINBALL_TABLES[0].id
        const mems = Array.isArray(p.members) ? (p.members as RoomMember[]) : lobby.getMembers()
        startMultiplayerShowdown(tableId, mems)
      } else if (env.type === "pinball_score") {
        mpActive = true
        mpStandings.set(env.from, {
          id: env.from,
          name: typeof p.name === "string" ? p.name : "Player",
          colour: typeof p.colour === "string" ? p.colour : "#7ec8e3",
          score: Number(p.score) || 0,
          ballNumber: Number(p.ballNumber) || 1,
          gameOver: Boolean(p.gameOver),
          multiball: Boolean(p.multiball),
        })
        renderBoard()
      }
    },
  })

  function startTable(spec: PinballTableSpec): void {
    state = createPinballState(spec, loadPinballBest(spec.id))
    dmd.setColour(spec.dmdColour)
    dmd.clear()
    dmd.push(spec.name, "PULL FOR SKILL SHOT", 2.1, spec.dmdColour)
    gfx.loadTable(spec)
    tableNameEl.textContent = spec.name
    tablesModal.style.display = "none"
    gameOverEl.style.display = "none"
    modalOpen = false
  }
  startTable(PINBALL_TABLES[0])

  function openTablePicker(): void {
    modalOpen = true
    tablesModal.style.display = "flex"
    tablesModal.innerHTML = `
      <div style="font-family:Georgia,serif;font-size:1.55rem;color:#f7d458;font-weight:700;">516 Fisgard Machines</div>
      <div style="font-size:0.84rem;color:#d9c4a4;">Choose a table to play</div>
      <div class="pb-tables-grid">
        ${PINBALL_TABLES.map((t) => {
          const best = loadPinballBest(t.id)
          const active = t.id === state.table.id
          return `
            <button type="button" class="pb-table-card ${active ? "is-active" : ""}" data-pb-pick="${t.id}" style="border-color:${active ? t.accent : "rgba(240,215,138,0.3)"};">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                <strong style="font-size:1rem;color:${t.secondaryAccent};">${t.name}</strong>
                <span style="font-size:0.68rem;padding:2px 7px;border-radius:999px;background:${t.accent}33;color:#fff2d6;text-transform:uppercase;">${t.difficulty}</span>
              </div>
              <div style="font-size:0.78rem;color:#d9c4a4;line-height:1.3;">${t.subtitle}</div>
              <div style="font-size:0.74rem;color:#b7c0cc;margin-top:2px;">Best: <strong style="color:#f7d458;">${best.toLocaleString()}</strong> · ${t.missions[0].title}</div>
            </button>
          `
        }).join("")}
      </div>
      <button type="button" class="mg-btn" data-pb-picker-close style="margin-top:8px;min-height:40px;padding:6px 20px;">Back to Table</button>
    `
    for (const btn of tablesModal.querySelectorAll<HTMLButtonElement>("[data-pb-pick]")) {
      btn.addEventListener("click", () => {
        const found = PINBALL_TABLES.find((t) => t.id === btn.dataset.pbPick)
        if (found) startTable(found)
      })
    }
    tablesModal.querySelector("[data-pb-picker-close]")?.addEventListener("click", () => {
      tablesModal.style.display = "none"
      modalOpen = false
    })
  }

  function cycleCamera(): void {
    cameraMode = ((cameraMode + 1) % CAMERA_MODE_LABELS.length) as CameraModeIndex
    gfx.setCameraMode(cameraMode)
    camBtn.textContent = `Cam: ${CAMERA_MODE_LABELS[cameraMode]}`
    dmd.push("CAMERA", CAMERA_MODE_LABELS[cameraMode], 1.1)
  }

  function resize(): void {
    const rect = canvas.getBoundingClientRect()
    gfx.resize(rect.width, rect.height)
  }
  const resizeObs = new ResizeObserver(resize)
  resizeObs.observe(canvas)
  resize()

  let btnLeftHeld = false
  let btnRightHeld = false
  const canvasLeftPtrs = new Set<number>()
  const canvasRightPtrs = new Set<number>()
  let shooterPtrId: number | null = null

  function syncFlippers(): void {
    state.leftHeld = btnLeftHeld || canvasLeftPtrs.size > 0
    state.rightHeld = btnRightHeld || canvasRightPtrs.size > 0
  }

  const unbindLeft = bindHoldButton(overlay.querySelector("[data-pb-left]")!, (held) => {
    btnLeftHeld = held
    syncFlippers()
  })
  const unbindRight = bindHoldButton(overlay.querySelector("[data-pb-right]")!, (held) => {
    btnRightHeld = held
    syncFlippers()
  })
  const unbindLaunch = bindHoldButton(launchBtn, (held) => {
    if (state.gameOver) {
      if (held) startTable(state.table)
      return
    }
    if (held) {
      if (state.balls.some((b) => b.inShooter)) state.pulling = true
    } else if (state.pulling) {
      launchFromPlunger(state)
    }
  })

  const onCanvasDown = (ev: PointerEvent): void => {
    ev.preventDefault()
    if (modalOpen || state.gameOver) return
    const rect = canvas.getBoundingClientRect()
    const relX = (ev.clientX - rect.left) / Math.max(1, rect.width)
    if (relX > 0.78 && state.balls.some((b) => b.inShooter)) {
      shooterPtrId = ev.pointerId
      state.pulling = true
      return
    }
    if (relX < 0.5) canvasLeftPtrs.add(ev.pointerId)
    else canvasRightPtrs.add(ev.pointerId)
    syncFlippers()
  }
  const onCanvasUp = (ev: PointerEvent): void => {
    if (shooterPtrId === ev.pointerId) {
      shooterPtrId = null
      if (state.pulling) launchFromPlunger(state)
    }
    canvasLeftPtrs.delete(ev.pointerId)
    canvasRightPtrs.delete(ev.pointerId)
    syncFlippers()
  }
  canvas.addEventListener("pointerdown", onCanvasDown)
  canvas.addEventListener("pointerup", onCanvasUp)
  canvas.addEventListener("pointercancel", onCanvasUp)

  overlay.querySelector("[data-pb-nudge]")?.addEventListener("pointerdown", (ev) => {
    ev.preventDefault()
    nudgeTable(state, "up")
  })
  camBtn.addEventListener("click", cycleCamera)
  tablesBtn.addEventListener("click", openTablePicker)
  muteBtn.addEventListener("click", () => {
    const next = !audio.isMuted()
    audio.setMuted(next)
    muteBtn.textContent = next ? "Sound: Off" : "Sound: On"
  })
  overlay.querySelector("[data-pb-close]")?.addEventListener("click", () => {
    cleanup()
    onClose()
  })

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.code === "Escape") {
      if (modalOpen) {
        tablesModal.style.display = "none"
        modalOpen = false
      } else {
        cleanup()
        onClose()
      }
      return
    }
    if (e.code === "KeyC") {
      cycleCamera()
      return
    }
    if (modalOpen) return
    if (e.code === "KeyZ" || e.code === "ShiftLeft" || e.code === "ArrowLeft") {
      btnLeftHeld = true
      syncFlippers()
      e.preventDefault()
    } else if (e.code === "Slash" || e.code === "ShiftRight" || e.code === "ArrowRight") {
      btnRightHeld = true
      syncFlippers()
      e.preventDefault()
    } else if (e.code === "Space" || e.code === "ArrowDown") {
      if (state.gameOver) startTable(state.table)
      else if (state.balls.some((b) => b.inShooter)) state.pulling = true
      e.preventDefault()
    } else if (e.code === "KeyW" || e.code === "ArrowUp") {
      nudgeTable(state, "up")
      e.preventDefault()
    } else if (e.code === "KeyA") {
      nudgeTable(state, "left")
      e.preventDefault()
    } else if (e.code === "KeyD") {
      nudgeTable(state, "right")
      e.preventDefault()
    }
  }
  const onKeyUp = (e: KeyboardEvent): void => {
    if (e.code === "KeyZ" || e.code === "ShiftLeft" || e.code === "ArrowLeft") {
      btnLeftHeld = false
      syncFlippers()
    } else if (e.code === "Slash" || e.code === "ShiftRight" || e.code === "ArrowRight") {
      btnRightHeld = false
      syncFlippers()
    } else if ((e.code === "Space" || e.code === "ArrowDown") && state.pulling) {
      launchFromPlunger(state)
    }
  }
  window.addEventListener("keydown", onKeyDown)
  window.addEventListener("keyup", onKeyUp)

  function handleEvents(): void {
    const events = drainPinballEvents(state)
    for (const ev of events) {
      switch (ev.type) {
        case "flipper":
          audio.playFlipper(ev.up)
          break
        case "bumper":
          audio.playBumper(ev.index)
          gfx.emitSparks(ev.x, ev.y, 6)
          gfx.flashLightAt(ev.index % 3, ev.x, ev.y, state.table.bumperColour, 8.5)
          break
        case "sling":
          audio.playSling()
          gfx.emitSparks(ev.x, ev.y, 5)
          gfx.flashLightAt(ev.index % 3, ev.x, ev.y, state.table.accent, 6.5)
          break
        case "dropTarget":
          audio.playDropTarget(false)
          gfx.emitSparks(ev.x, ev.y, 5)
          break
        case "bankClear":
          audio.playDropTarget(true)
          dmd.push("BANK CLEARED!", "KICKBACK & LOCK LIT", 1.8, "#54f09f")
          break
        case "rollover":
          audio.playRollover(false)
          break
        case "rolloverComplete":
          audio.playRollover(true)
          dmd.push(`BONUS ${ev.mult}X!`, "+15,000", 1.7, "#ffdf6b")
          break
        case "spinner":
          audio.playSpinner()
          break
        case "rampStart":
          audio.playRamp(state.comboCount + 1)
          break
        case "rampComplete":
          audio.playRamp(ev.combo)
          dmd.push(ev.combo > 1 ? `COMBO ${ev.combo}X!` : ev.name, `+${ev.points.toLocaleString()}`, 1.7, state.table.secondaryAccent)
          break
        case "lock":
          audio.playLock(ev.count)
          dmd.push(`BALL ${ev.count} LOCKED`, ev.count === 2 ? "1 MORE FOR MULTIBALL" : "LOCK LIT", 2.0, "#74d4ff", true)
          break
        case "multiball":
          audio.playMultiball()
          dmd.push("MULTIBALL!", "SHOOT RAMPS FOR JACKPOT", 2.8, "#ffdf6b", true)
          gfx.flashLightAt(0, 184, 220, "#ffdf6b", 12)
          gfx.flashLightAt(1, 100, 260, state.table.accent, 12)
          gfx.flashLightAt(2, 268, 260, state.table.secondaryAccent, 12)
          updateOwnStanding(true)
          break
        case "jackpot":
          audio.playJackpot(ev.super)
          dmd.push(ev.super ? "SUPER JACKPOT!" : "JACKPOT!", `+${ev.points.toLocaleString()}`, 2.4, "#ff68a8", true)
          gfx.emitSparks(183, 250, 18)
          break
        case "skillShot":
          audio.playSkillShot()
          dmd.push("SKILL SHOT!", `+${ev.points.toLocaleString()}`, 2.0, "#ffdf6b", true)
          break
        case "kickback":
          audio.playKickback()
          dmd.push("KICKBACK!", "SAVED!", 1.4, "#54f09f")
          break
        case "ballSave":
          audio.playBallSave()
          dmd.push("BALL SAVED!", "SHOOT AGAIN", 1.8, "#ffdf6b", true)
          break
        case "tiltWarning":
          audio.playTilt(false)
          dmd.push(ev.warnings >= 2 ? "DANGER DANGER!" : "DANGER!", "EASY ON THE NUDGE", 1.3, "#ff7854")
          break
        case "tilt":
          audio.playTilt(true)
          dmd.push("TILT!", "FLIPPERS LOCKED", 2.6, "#ff4e3b", true)
          break
        case "missionProgress":
          dmd.push(ev.title, `${ev.hits}/${ev.target}`, 1.25, state.table.dmdColour)
          break
        case "missionComplete":
          audio.playMissionComplete()
          dmd.push(ev.wizard ? "WIZARD MODE!" : "MISSION CLEAR", `+${ev.reward.toLocaleString()}`, 2.5, "#ffdf6b", true)
          break
        case "plungerLaunch":
          audio.playPlunger(ev.power)
          break
        case "bonusTick":
          dmd.push("END BONUS", `+${ev.bonus.toLocaleString()}`, 1.7, "#ffdf6b")
          break
        case "drain":
          audio.playDrain()
          updateOwnStanding(true)
          break
        case "gameOver": {
          const savedBest = savePinballBest(state.table.id, ev.score)
          state.best = savedBest
          updateOwnStanding(true)
          onGameEnd(state.table.id, ev.score)
          const podiumHtml =
            mpActive && mpStandings.size > 1
              ? `<div style="width:min(380px,92%);background:rgba(16,20,28,0.9);border:1px solid rgba(240,215,138,0.35);border-radius:10px;padding:10px 14px;display:flex;flex-direction:column;gap:4px;">
                  <div style="font-size:0.76rem;color:#f7d458;text-transform:uppercase;letter-spacing:0.08em;">Showdown Podium</div>
                  ${sortPinballStandings([...mpStandings.values()])
                    .map(
                      (p, i) => `<div style="display:flex;justify-content:space-between;font-size:0.86rem;">
                        <span>#${i + 1} ${p.name}</span><strong>${p.score.toLocaleString()}</strong>
                      </div>`,
                    )
                    .join("")}
                </div>`
              : ""
          gameOverEl.style.display = "flex"
          gameOverEl.innerHTML = `
            <div style="font-family:Georgia,serif;font-size:1.8rem;font-weight:700;color:#f7d458;">Game Over</div>
            <div style="font-size:1.25rem;color:#fff4dc;">Score: <strong>${ev.score.toLocaleString()}</strong></div>
            <div style="font-size:0.9rem;color:#d9c4a4;">Best on ${state.table.name}: <strong>${savedBest.toLocaleString()}</strong> · Max Combo: <strong>${state.maxCombo}x</strong> · Missions: <strong>${state.missionsCompleted}</strong></div>
            ${podiumHtml}
            <div style="display:flex;gap:10px;margin-top:10px;flex-wrap:wrap;justify-content:center;">
              <button type="button" class="mg-btn accent" data-pb-again style="min-height:44px;padding:8px 20px;font-size:0.9rem;">${mpActive ? "Rematch" : "Play Again"}</button>
              <button type="button" class="mg-btn" data-pb-switch style="min-height:44px;padding:8px 18px;font-size:0.9rem;">Switch Table</button>
              <button type="button" class="mg-btn" data-pb-exit style="min-height:44px;padding:8px 18px;font-size:0.9rem;">Leave</button>
            </div>
          `
          gameOverEl.querySelector("[data-pb-again]")?.addEventListener("click", () => {
            if (mpActive && lobby.isHost()) {
              const members = lobby.getMembers()
              lobby.client.send("match_start", { tableId: state.table.id, members })
              startMultiplayerShowdown(state.table.id, members)
            } else {
              startTable(state.table)
            }
          })
          gameOverEl.querySelector("[data-pb-switch]")?.addEventListener("click", () => {
            gameOverEl.style.display = "none"
            openTablePicker()
          })
          gameOverEl.querySelector("[data-pb-exit]")?.addEventListener("click", () => {
            cleanup()
            onClose()
          })
          break
        }
        default:
          break
      }
    }
  }

  let raf = 0
  let lastT = performance.now()
  let lastHudKey = ""

  function frame(now: number): void {
    const dt = Math.min(0.033, (now - lastT) / 1000)
    lastT = now

    if (!modalOpen) {
      stepPinball(state, dt)
      handleEvents()
    }
    dmd.update(dt, state)
    gfx.render(dt, now * 0.001, state)

    // Update launch button visibility & live tension gauge
    const canLaunch = state.balls.some((b) => b.inShooter) && !state.gameOver
    launchBtn.style.opacity = canLaunch ? "1" : "0.28"
    launchBtn.disabled = !canLaunch
    plungerFill.style.width = `${Math.round(state.plungerPull * 100)}%`

    const mission = state.table.missions[state.missionIdx]
    const hudKey = `${state.table.id}|${state.score}|${state.ballNumber}|${state.bonusMult}|${state.ballSaveTimer > 0}|${state.lockedBalls}|${state.multiballActive}|${state.missionIdx}|${state.missionHits}`
    if (hudKey !== lastHudKey) {
      lastHudKey = hudKey
      scoreEl.textContent = state.score.toLocaleString()
      ballEl.textContent = `${state.ballNumber}/3`
      multEl.textContent = `${state.bonusMult}x`
      updateOwnStanding(false)
      saveEl.style.display = state.ballSaveTimer > 0 ? "inline-flex" : "none"
      if (state.multiballActive) {
        lockEl.style.display = "inline-flex"
        lockEl.textContent = state.superJackpotLit ? "SUPER JACKPOT!" : "MULTIBALL!"
      } else if (state.lockedBalls > 0) {
        lockEl.style.display = "inline-flex"
        lockEl.textContent = `LOCK ${state.lockedBalls}/3`
      } else {
        lockEl.style.display = "none"
      }
      if (mission) {
        missionEl.style.display = "inline-flex"
        missionEl.textContent = `${mission.title} ${state.missionHits}/${mission.targetHits}`
      } else {
        missionEl.style.display = "none"
      }
    }

    raf = requestAnimationFrame(frame)
  }

  function cleanup(): void {
    cancelAnimationFrame(raf)
    resizeObs.disconnect()
    unbindLeft()
    unbindRight()
    unbindLaunch()
    canvas.removeEventListener("pointerdown", onCanvasDown)
    canvas.removeEventListener("pointerup", onCanvasUp)
    canvas.removeEventListener("pointercancel", onCanvasUp)
    window.removeEventListener("keydown", onKeyDown)
    window.removeEventListener("keyup", onKeyUp)
    audio.dispose()
    dmd.dispose()
    gfx.dispose()
    lobby.dispose()
    unmountMinigameOverlay(overlay)
  }

  raf = requestAnimationFrame(frame)
  return cleanup
}
