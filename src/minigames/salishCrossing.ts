import { partyApiUrl } from "../game/party"
import { CONTROLS, CREW_ROLES, DEPARTMENTS, controlsForDepartment, departmentById } from "./ferry/controls"
import { FerryAudio } from "./ferry/audio"
import { drawQr } from "./ferry/qr"
import { createFerryScene, type FerrySceneHandle } from "./ferry/scene"
import type { FerryLaunchOpts, FerryOrder, FerryPlayer, FerryState } from "./ferry/types"
import {
  addLobbyPlayer,
  applyControl,
  createLobbyState,
  departmentColour,
  orderTimeLeft,
  previewDebrief,
  resetLobbyState,
  startVoyage,
  tapEmergency,
  tickVoyage,
} from "./ferry/voyage"

export interface SalishCrossingResult {
  score: number
  hull: number
  comfort: number
  anchorRating: number
}

interface FerryNet {
  code: string
  token: string
  selfId: string
}

function isPhoneView(opts: FerryLaunchOpts): boolean {
  if (opts.view === "phone") return true
  if (opts.room) return true
  return typeof window !== "undefined" && window.matchMedia("(max-width: 720px)").matches && opts.mode !== "tv"
}

function joinUrl(code: string): string {
  const url = new URL(location.href)
  url.search = ""
  url.searchParams.set("minigame", "ferry")
  url.searchParams.set("room", code)
  return url.href
}

function randomCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ"
  let code = ""
  for (let i = 0; i < 4; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)]
  return code
}

async function ferryRequest(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const url = partyApiUrl("ferry")
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  const text = await response.text()
  let data: Record<string, unknown> | null = null
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : null
  } catch {
    data = null
  }
  if (!response.ok) {
    if (data && typeof data.error === "string" && data.error) throw new Error(data.error)
    if (response.status === 404 && url.startsWith("/")) {
      throw new Error("Family Room server is not connected on this site yet. Set VITE_PARTY_ORIGIN in Vercel to your Render party-server URL and redeploy.")
    }
    throw new Error("Ferry room unavailable.")
  }
  if (!data) throw new Error("Ferry room sent an invalid update.")
  return data
}

function badge(player: FerryPlayer): string {
  const dept = departmentById(player.department)
  return `<span class="ferry-badge" style="background:${dept.colour}">${dept.label}</span>`
}

export function openSalishCrossingOverlay(
  _host: HTMLElement,
  onFinish: (result: SalishCrossingResult) => void,
  onClose: () => void,
  _coopSession: unknown = null,
  opts: FerryLaunchOpts = {},
): () => void {
  const overlay = document.createElement("div")
  overlay.className = "minigame-overlay ferry-overlay"
  overlay.innerHTML = `
    <style>
      .ferry-overlay { position:fixed; inset:0; z-index:80; background:#0b1016; color:#f4ead2; font-family:"Avenir Next","Segoe UI",sans-serif; overflow:hidden; }
      .ferry-top { position:absolute; left:0; right:0; top:0; height:64px; display:flex; justify-content:space-between; align-items:center; padding:8px 16px; background:linear-gradient(#1a140c,#0d0b09); z-index:5; }
      .ferry-kicker { color:#d4a017; letter-spacing:0.16em; font-size:11px; }
      .ferry-title { font-family:Georgia,serif; font-size:28px; letter-spacing:0.04em; }
      .ferry-mute, .ferry-leave, .ferry-mini { background:#1a140c; color:#f4ead2; border:1px solid #c6a15a; border-radius:8px; padding:6px 10px; }
      .ferry-stage { position:absolute; inset:64px 0 0 0; }
      .ferry-panel { position:absolute; left:50%; top:50%; transform:translate(-50%,-50%); width:min(980px,94%); max-height:calc(100% - 24px); overflow:auto; background:rgba(10,14,20,0.92); border:2px solid #c6a15a; border-radius:16px; padding:22px; box-shadow:0 18px 50px rgba(0,0,0,0.55); }
      .ferry-panel h2 { font-family:Georgia,serif; font-size:34px; margin:4px 0 14px; }
      .ferry-lobby { display:grid; grid-template-columns: 240px 1fr; gap:18px; }
      .ferry-qr { background:#fff; border-radius:12px; padding:10px; }
      .ferry-qr canvas { width:100%; height:auto; display:block; }
      .ferry-code { font-family:Georgia,serif; font-size:48px; color:#e0b84a; letter-spacing:0.12em; }
      .ferry-roster { display:grid; grid-template-columns:1fr 1fr; gap:8px 16px; }
      .ferry-crew { display:flex; justify-content:space-between; align-items:center; gap:8px; background:#141b24; border-left:3px solid #c6a15a; padding:8px 10px; border-radius:8px; }
      .ferry-badge { font-size:10px; letter-spacing:0.08em; color:#111; padding:3px 7px; border-radius:999px; font-weight:700; white-space:nowrap; }
      .ferry-gold { width:100%; margin-top:12px; background:linear-gradient(#e0b84a,#b8862a); color:#1a140c; border:0; border-radius:10px; padding:12px; font-weight:700; }
      .ferry-ghost { width:100%; margin-top:8px; background:transparent; color:#f4ead2; border:1px solid #c6a15a; border-radius:10px; padding:11px; }
      .ferry-hud { position:absolute; inset:0; pointer-events:none; }
      .ferry-dock { position:absolute; left:16px; right:16px; bottom:12px; display:flex; flex-direction:column; gap:8px; }
      .ferry-metrics { display:grid; grid-template-columns: 150px 1.4fr 1fr 1fr 0.7fr 0.7fr; gap:8px; align-items:stretch; }
      .ferry-radar { width:150px; height:150px; background:rgba(8,16,20,0.72); border:1px solid #c6a15a; border-radius:12px; }
      .ferry-card { background:rgba(10,14,18,0.78); border:1px solid #8a6a38; border-radius:10px; padding:8px 10px; }
      .ferry-bar { height:8px; background:#243018; border-radius:99px; overflow:hidden; margin-top:6px; }
      .ferry-bar > span { display:block; height:100%; background:#7dcea0; }
      .ferry-strip { display:grid; grid-template-columns:repeat(5,1fr); gap:8px; }
      .ferry-call { text-align:center; background:rgba(10,12,16,0.72); border-radius:10px; padding:8px; }
      .ferry-call strong { display:block; font-family:Georgia,serif; font-size:22px; color:#e0b84a; letter-spacing:0.08em; }
      .ferry-toast { position:absolute; top:16px; left:50%; transform:translateX(-50%); background:rgba(12,10,8,0.82); border:1px solid #c6a15a; padding:8px 14px; border-radius:999px; }
      .ferry-phone { position:absolute; inset:0; overflow:auto; padding:12px; background:#10161e; }
      .ferry-order { background:#1a140c; border:1px solid #c6a15a; border-radius:12px; padding:12px; margin-bottom:10px; }
      .ferry-order h3 { font-family:Georgia,serif; margin:4px 0; }
      .ferry-timer { height:8px; background:#3a2018; border-radius:99px; overflow:hidden; }
      .ferry-timer > span { display:block; height:100%; background:linear-gradient(90deg,#c44536,#e0b84a); }
      .ferry-controls { display:grid; grid-template-columns:1fr 1fr; gap:10px; }
      .ferry-ctrl { background:#24180f; border:1px solid #8a6a38; border-radius:12px; padding:10px; min-height:120px; }
      .ferry-press { width:84px; height:84px; border-radius:50%; border:4px solid #e0b84a; background:#c44536; color:#fff; font-weight:800; }
      .ferry-pos { display:flex; flex-wrap:wrap; gap:6px; margin-top:8px; }
      .ferry-pos button, .ferry-dial button { background:#e8d7a8; color:#1a140c; border:0; border-radius:999px; padding:6px 10px; }
      .ferry-debrief { display:grid; grid-template-columns:1fr 1fr; gap:8px 16px; }
      .ferry-debrief div { background:#141b24; padding:8px 10px; border-radius:8px; }
      .ferry-emergency { pointer-events:auto; position:absolute; left:50%; top:42%; transform:translate(-50%,-50%); background:#3a1210; border:2px solid #e0b84a; border-radius:16px; padding:18px; text-align:center; }
      @media (max-width: 900px) {
        .ferry-lobby, .ferry-debrief, .ferry-metrics, .ferry-strip, .ferry-controls { grid-template-columns:1fr; }
        .ferry-title { font-size:20px; }
        .ferry-radar { width:100%; height:120px; }
      }
    </style>
    <div class="ferry-top">
      <div>
        <div class="ferry-kicker">JUAN DE FUCA STRAIT</div>
        <div class="ferry-title">MV SALISH CROSSING</div>
      </div>
      <div style="display:flex;gap:8px;">
        <button type="button" class="ferry-mute" data-ferry-mute>Mute</button>
        <button type="button" class="ferry-leave" data-ferry-leave>Leave ferry</button>
      </div>
    </div>
    <div class="ferry-stage" data-ferry-stage></div>
  `
  document.body.appendChild(overlay)

  const stage = overlay.querySelector<HTMLElement>("[data-ferry-stage]")!
  const muteBtn = overlay.querySelector<HTMLButtonElement>("[data-ferry-mute]")!
  const leaveBtn = overlay.querySelector<HTMLButtonElement>("[data-ferry-leave]")!
  const audio = new FerryAudio()
  const phone = isPhoneView(opts)
  let state: FerryState = createLobbyState(randomCode(), "First Mate")
  let net: FerryNet | null = null
  let scene: FerrySceneHandle | null = null
  let radar: HTMLCanvasElement | null = null
  let raf = 0
  let last = performance.now()
  let closed = false
  let finished = false
  let stream: EventSource | null = null
  let pollTimer = 0
  let lastPhoneKey = ""
  let lastHudKey = ""
  let lastPhase: FerryState["phase"] | "" = ""
  let ready = false
  const selfId = () => net?.selfId ?? state.players.find((p) => p.human)?.id ?? "host"
  const isCrewView = () => Boolean(opts.room) || (phone && Boolean(net) && selfId() !== state.hostId)

  function currentPlayer(): FerryPlayer {
    return state.players.find((p) => p.id === selfId()) ?? state.players[0]
  }

  function myOrder(): FerryOrder | undefined {
    return state.orders.find((order) => order.playerId === selfId())
  }

  async function tryCreateNetRoom(): Promise<void> {
    try {
      const created = await ferryRequest({ action: "create", name: "First Mate" })
      const payload = created.state as FerryState
      net = { code: String(created.code ?? payload.code), token: String(created.token), selfId: String(created.selfId ?? payload.hostId) }
      state = payload
      openStream()
    } catch {
      net = null
    }
  }

  async function tryJoinNetRoom(code: string, name: string): Promise<void> {
    const joined = await ferryRequest({ action: "join", code, name })
    const payload = joined.state as FerryState
    net = { code: payload.code, token: String(joined.token), selfId: String(joined.selfId) }
    state = payload
    openStream()
  }

  function openStream(): void {
    if (!net || typeof EventSource === "undefined") return
    stream?.close()
    stream = new EventSource(partyApiUrl(`ferry/stream?code=${encodeURIComponent(net.code)}&token=${encodeURIComponent(net.token)}`))
    stream.addEventListener("ferry", (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent<string>).data) as FerryState
        if (data?.players) state = data
      } catch {
        /* ignore */
      }
    })
    pollTimer = window.setInterval(() => {
      if (!net) return
      void fetch(partyApiUrl(`ferry?code=${encodeURIComponent(net.code)}&token=${encodeURIComponent(net.token)}`))
        .then((res) => res.json())
        .then((data: FerryState) => {
          if (data?.players) state = data
        })
        .catch(() => {})
    }, 800)
  }

  async function sendNet(body: Record<string, unknown>): Promise<void> {
    if (!net) return
    try {
      const data = await ferryRequest({ ...body, code: net.code, token: net.token })
      if (data.state) state = data.state as FerryState
    } catch {
      /* keep local state */
    }
  }

  function ensureScene(): void {
    if (scene || phone) return
    scene = createFerryScene(stage)
    const rect = stage.getBoundingClientRect()
    scene.resize(rect.width, rect.height)
  }

  function renderLobby(): void {
    ensureScene()
    const showRoster = CREW_ROLES.map((role, index) => {
      const seated = state.players[index]
      return (
        seated ?? {
          id: role.id,
          name: role.name,
          roleId: role.id,
          roleName: role.name,
          department: role.department,
          standingBy: false,
          score: 0,
          hits: 0,
          misses: 0,
          helmFixes: 0,
          emergencyHits: 0,
          traysCaught: 0,
          whaleCalls: 0,
          hornBlasts: 0,
          coffeeCalls: 0,
          chowderSaves: 0,
          missedOrders: 0,
          human: false,
        }
      )
    })
    stage.querySelector("[data-ferry-panel]")?.remove()
    const panel = document.createElement("div")
    panel.dataset.ferryPanel = "1"
    panel.innerHTML = `
      <div class="ferry-panel">
        <div class="ferry-kicker">WHEELHOUSE LOBBY</div>
        <h2>SCAN TO BOARD</h2>
        <div class="ferry-lobby">
          <div>
            <div class="ferry-qr"><canvas data-ferry-qr></canvas><div style="color:#333;font-size:11px;margin-top:6px;">${joinUrl(state.code)}</div></div>
          </div>
          <div>
            <div class="ferry-kicker">ROOM CODE</div>
            <div class="ferry-code">${state.code}</div>
            <div class="ferry-kicker" style="margin-top:8px;">CREW ROSTER</div>
            <p style="margin:4px 0 10px;color:#d9c4a4;">Deck Departments assigned. Listen for your own colour.</p>
            <div class="ferry-roster">
              ${showRoster
                .map(
                  (player) =>
                    `<div class="ferry-crew" style="border-left-color:${departmentColour(player.department)}"><span>${player.roleName}</span>${badge(player)}</div>`,
                )
                .join("")}
            </div>
            <button type="button" class="ferry-gold" data-ferry-cast>Cast off</button>
            <button type="button" class="ferry-ghost" data-ferry-solo>Solo Practice (No TV Needed)</button>
          </div>
        </div>
      </div>
    `
    stage.appendChild(panel)
    const canvas = panel.querySelector<HTMLCanvasElement>("[data-ferry-qr]")
    if (canvas) drawQr(canvas, joinUrl(state.code), 196)
    panel.querySelector("[data-ferry-cast]")?.addEventListener("click", () => {
      audio.squelch()
      if (net) void sendNet({ action: "start" }).then(() => renderPlay())
      else {
        state = startVoyage(state, state.players.filter((p) => p.human).length <= 1)
        renderPlay()
      }
    })
    panel.querySelector("[data-ferry-solo]")?.addEventListener("click", () => beginSolo())
  }

  function beginSolo(): void {
    audio.startBed()
    state = startVoyage(createLobbyState("SOLO", "You"), true)
    renderPlay()
  }

  function renderPlay(): void {
    if (phone) {
      renderPhone()
      return
    }
    ensureScene()
    stage.querySelector("[data-ferry-panel]")?.remove()
    let hud = stage.querySelector<HTMLElement>("[data-ferry-hud]")
    if (!hud) {
      hud = document.createElement("div")
      hud.className = "ferry-hud"
      hud.dataset.ferryHud = "1"
      stage.appendChild(hud)
    }
    const order = state.orders[0]
    hud.innerHTML = `
      <div class="ferry-dock">
        <div class="ferry-metrics">
          <canvas class="ferry-radar" data-ferry-radar width="150" height="150"></canvas>
          <div class="ferry-card"><div class="ferry-kicker">ROUND TRIP</div><strong>${state.legName.toUpperCase()}</strong><div>${state.manoeuvre}</div></div>
          <div class="ferry-card"><div class="ferry-kicker">HULL INTEGRITY</div><strong>${Math.round(state.hull)}</strong><div class="ferry-bar"><span style="width:${state.hull}%"></span></div></div>
          <div class="ferry-card"><div class="ferry-kicker">PASSENGER COMFORT</div><strong>${Math.round(state.comfort)}</strong><div class="ferry-bar"><span style="width:${state.comfort}%"></span></div></div>
          <div class="ferry-card"><div class="ferry-kicker">CREW SCORE</div><strong>${state.score}</strong></div>
          <div class="ferry-card"><div class="ferry-kicker">CREW STREAK</div><strong>X${state.streak}</strong></div>
        </div>
        <div class="ferry-strip">
          ${state.players
            .slice(0, 10)
            .map((player) => {
              const live = state.orders.find((item) => item.playerId === player.id)
              return `<div class="ferry-crew" style="border-left-color:${departmentColour(player.department)}"><div>${player.roleName}<div>${badge(player)}</div></div><div>${player.standingBy ? "Standing by" : live ? "On order" : "Clear"}</div></div>`
            })
            .join("")}
        </div>
        <div class="ferry-call"><strong>${state.callout}</strong><div>Berthed at the Inner Harbour. Back out stern-first, then pivot for the harbour mouth.</div></div>
      </div>
      <div class="ferry-toast">${state.toast}</div>
      ${
        state.emergency
          ? `<div class="ferry-emergency"><div class="ferry-kicker">ALL HANDS</div><h3>${state.emergency.title}</h3><div>${state.emergency.taps} / ${state.emergency.needed}</div><button type="button" class="ferry-press" data-ferry-brace>BRACE</button></div>`
          : ""
      }
      ${order && phone ? "" : ""}
    `
    radar = hud.querySelector("[data-ferry-radar]")
    hud.querySelector("[data-ferry-brace]")?.addEventListener("click", () => {
      audio.klaxon()
      if (net) void sendNet({ action: "emergency" })
      else state = tapEmergency(state, selfId())
    })
  }

  function renderPhone(): void {
    const player = currentPlayer()
    const order = myOrder()
    const controls = player.department ? controlsForDepartment(player.department) : CONTROLS
    const left = order ? orderTimeLeft(order) : 0
    stage.innerHTML = `
      <div class="ferry-phone">
        <div class="ferry-order">
          <div style="display:flex;justify-content:space-between;"><strong>${player.roleName} · ${state.code}</strong><span>Score ${player.score}</span></div>
          <div style="margin:6px 0;">${badge(player)}</div>
          <div class="ferry-kicker">BRIDGE ORDER</div>
          <h3>${order ? order.label : player.standingBy ? "STANDING BY" : "AWAITING BRIDGE"}</h3>
          <div class="ferry-timer"><span style="width:${Math.round(left * 100)}%"></span></div>
          <div style="display:flex;justify-content:space-between;margin-top:8px;color:#d9c4a4;font-size:13px;">
            <span>${state.legName}<br>Comfort ${Math.round(state.comfort)}<br>${state.manoeuvre}</span>
            <span>Hull ${Math.round(state.hull)}<br>Streak x${state.streak}</span>
          </div>
        </div>
        ${
          state.emergency
            ? `<div class="ferry-order"><div class="ferry-kicker">ALL HANDS</div><h3>${state.emergency.title}</h3><button type="button" class="ferry-press" data-ferry-brace>TAP</button> ${state.emergency.taps}/${state.emergency.needed}</div>`
            : ""
        }
        <div class="ferry-controls">
          ${controls
            .map((control) => {
              if (control.kind === "button") {
                return `<div class="ferry-ctrl"><strong>${control.name}</strong><div style="margin-top:10px;"><button type="button" class="ferry-press" data-ctrl="${control.id}" data-val="Ready">PRESS</button></div><div>Ready</div></div>`
              }
              return `<div class="ferry-ctrl"><strong>${control.name}</strong><div class="ferry-pos">${(control.positions ?? [])
                .map((pos) => `<button type="button" data-ctrl="${control.id}" data-val="${pos}">${pos}</button>`)
                .join("")}</div></div>`
            })
            .join("")}
        </div>
      </div>
    `
    stage.querySelector("[data-ferry-brace]")?.addEventListener("click", () => {
      audio.klaxon()
      if (net) void sendNet({ action: "emergency" })
      else state = tapEmergency(state, selfId())
    })
    stage.querySelectorAll<HTMLButtonElement>("[data-ctrl]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const controlId = btn.dataset.ctrl ?? ""
        const value = btn.dataset.val ?? "Ready"
        audio.click()
        if (controlId === "foghorn" || controlId === "harbour-horn") audio.foghorn()
        if (controlId === "ships-bell") audio.bell()
        if (net) void sendNet({ action: "input", controlId, value })
        else {
          const before = state.ordersNailed
          state = applyControl(state, selfId(), controlId, value)
          if (state.ordersNailed > before) audio.success()
          else audio.miss()
        }
      })
    })
  }

  function renderWaiting(): void {
    stage.querySelector("[data-ferry-hud]")?.remove()
    stage.innerHTML = `<div class="ferry-panel" data-ferry-waiting="1"><h2>BOARDED ${state.code}</h2><p>Waiting for the bridge to cast off.</p></div>`
  }

  function showLobbyOrWaiting(): void {
    lastPhoneKey = ""
    lastHudKey = ""
    if (isCrewView()) renderWaiting()
    else renderLobby()
  }

  async function sailAgain(): Promise<void> {
    finished = false
    lastPhoneKey = ""
    lastHudKey = ""
    if (net) {
      await sendNet({ action: "again" })
      if (state.phase === "lobby") {
        lastPhase = "lobby"
        showLobbyOrWaiting()
      }
      return
    }
    const hostName = state.players.find((player) => player.id === state.hostId)?.name ?? "First Mate"
    state = resetLobbyState(state, hostName)
    lastPhase = state.phase
    showLobbyOrWaiting()
  }

  function renderDebrief(): void {
    if (!phone) ensureScene()
    if (phone) stage.innerHTML = ""
    stage.querySelector("[data-ferry-hud]")?.remove()
    stage.querySelector("[data-ferry-panel]")?.remove()
    const crew = isCrewView()
    const panel = document.createElement("div")
    panel.dataset.ferryPanel = "1"
    panel.dataset.ferryDebrief = "1"
    panel.innerHTML = `
      <div class="ferry-panel">
        <div class="ferry-kicker">VOYAGE DEBRIEF</div>
        <h2>${state.legName.toUpperCase()}</h2>
        <div style="color:#e0b84a;font-family:Georgia,serif;font-size:22px;margin-bottom:8px;">ANCHOR RATING: ${state.anchorRating} OF 5</div>
        <p>Round trip complete. Made fast in Victoria Inner Harbour. Coffee is on.</p>
        <div class="ferry-debrief">
          <div>Orders Nailed: ${state.ordersNailed}</div>
          <div>Longest Streak: ${state.bestStreak}</div>
          <div>Hull Remaining: ${Math.round(state.hull)}</div>
          <div>Comfort Remaining: ${Math.round(state.comfort)}</div>
          <div>Turnaround Time: ${state.turnaroundSec || 3}s</div>
          <div>Crew Score: ${state.score}</div>
          ${state.awards
            .map(
              (award) =>
                `<div><strong>${award.title}:</strong> ${award.playerName} ${badge({ department: award.department } as FerryPlayer)} (${award.detail})</div>`,
            )
            .join("")}
        </div>
        ${
          crew
            ? `<p>Waiting for the bridge to sail again.</p>`
            : `<button type="button" class="ferry-gold" data-ferry-again>Sail Again</button>`
        }
      </div>
    `
    stage.appendChild(panel)
    panel.querySelector("[data-ferry-again]")?.addEventListener("click", () => {
      void sailAgain()
    })
    if (!finished) {
      finished = true
      onFinish({ score: state.score, hull: state.hull, comfort: state.comfort, anchorRating: state.anchorRating })
    }
  }

  function drawRadar(): void {
    if (!radar) return
    const ctx = radar.getContext("2d")
    if (!ctx) return
    ctx.fillStyle = "#07141a"
    ctx.fillRect(0, 0, 150, 150)
    ctx.strokeStyle = "#2f6d5a"
    ctx.beginPath()
    ctx.arc(75, 78, 52, 0, Math.PI * 2)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(75, 78, 28, 0, Math.PI * 2)
    ctx.stroke()
    const sweep = (performance.now() / 700) % (Math.PI * 2)
    ctx.strokeStyle = "#7dcea0"
    ctx.beginPath()
    ctx.moveTo(75, 78)
    ctx.lineTo(75 + Math.cos(sweep) * 52, 78 + Math.sin(sweep) * 52)
    ctx.stroke()
    ctx.fillStyle = "#d4a017"
    ctx.font = "10px sans-serif"
    ctx.fillText("Harbour radar", 10, 16)
    ctx.fillStyle = "#f4ead2"
    ctx.fillText("Floatplane", 88, 48)
    ctx.fillText("Harbour ferry", 86, 70)
    ctx.fillText("Kayakers", 40, 118)
    ctx.fillStyle = "#d4a017"
    ctx.beginPath()
    ctx.arc(48, 96, 3, 0, Math.PI * 2)
    ctx.fill()
  }

  function frame(now: number): void {
    if (closed) return
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    if (state.phase === "playing" && !net) state = tickVoyage(state, dt, Date.now())
    if (ready && state.phase !== lastPhase) {
      lastPhase = state.phase
      lastPhoneKey = ""
      lastHudKey = ""
      if (state.phase === "lobby") showLobbyOrWaiting()
      else if (state.phase === "playing") renderPlay()
      else if (state.phase === "debrief") renderDebrief()
    }
    if (state.phase === "playing") {
      if (phone) {
        const order = myOrder()
        const phoneKey = `${order?.id ?? "none"}:${state.emergency?.taps ?? 0}:${state.score}`
        if (phoneKey !== lastPhoneKey) {
          lastPhoneKey = phoneKey
          renderPhone()
        } else {
          const timer = stage.querySelector<HTMLElement>(".ferry-timer > span")
          if (timer && order) timer.style.width = `${Math.round(orderTimeLeft(order) * 100)}%`
        }
      } else {
        scene?.setWeather(state.weather)
        scene?.render(dt, now)
        const hudKey = `${state.score}:${state.hull}:${state.comfort}:${state.streak}:${state.orders.map((o) => o.id).join(",")}:${state.callout}:${state.emergency?.taps ?? 0}`
        if (hudKey !== lastHudKey) {
          lastHudKey = hudKey
          renderPlay()
        }
        drawRadar()
        const toast = stage.querySelector(".ferry-toast")
        if (toast) toast.textContent = state.toast
      }
      if (state.phase !== "playing") {
        /* fall through */
      } else if (!phone && !stage.querySelector("[data-ferry-hud]")) {
        renderPlay()
      }
    }
    if ((state.phase === "lobby" || state.phase === "debrief") && scene) {
      scene.setWeather(state.phase === "debrief" ? "night-fog" : "clear-day")
      scene.render(dt, now)
    }
    if (ready && state.phase === "debrief" && !stage.querySelector("[data-ferry-debrief]")) renderDebrief()
    if (ready && state.phase === "lobby") {
      if (isCrewView() && !stage.querySelector("[data-ferry-waiting]")) renderWaiting()
      else if (!isCrewView() && !stage.querySelector("[data-ferry-cast]")) renderLobby()
    }
    raf = requestAnimationFrame(frame)
  }

  muteBtn.addEventListener("click", () => {
    audio.setMuted(!audio.muted)
    muteBtn.textContent = audio.muted ? "Unmute" : "Mute"
  })
  leaveBtn.addEventListener("click", () => {
    cleanup()
    onClose()
  })

  const resizeObs = new ResizeObserver(() => {
    const rect = stage.getBoundingClientRect()
    scene?.resize(rect.width, rect.height)
  })
  resizeObs.observe(stage)

  async function boot(): Promise<void> {
    audio.startBed()
    if (opts.preview === "debrief") {
      state = previewDebrief(createLobbyState("EVND", "First Mate"))
      renderDebrief()
      ready = true
      lastPhase = state.phase
      return
    }
    if (opts.mode === "solo") {
      beginSolo()
      if (opts.view === "phone" || phone) renderPhone()
      ready = true
      lastPhase = state.phase
      return
    }
    if (opts.room) {
      const name = window.prompt("Crew name", "Deckhand") || "Deckhand"
      try {
        await tryJoinNetRoom(opts.room.toUpperCase(), name)
        if (state.phase === "playing") renderPlay()
        else if (state.phase === "debrief") renderDebrief()
        else renderWaiting()
      } catch (error) {
        stage.innerHTML = `<div class="ferry-panel"><h2>ROOM NOT FOUND</h2><p>${error instanceof Error ? error.message : "Could not join."}</p><button class="ferry-gold" data-ferry-solo>Solo Practice (No TV Needed)</button></div>`
        stage.querySelector("[data-ferry-solo]")?.addEventListener("click", () => {
          beginSolo()
          ready = true
          lastPhase = state.phase
        })
        return
      }
      ready = true
      lastPhase = state.phase
      return
    }
    await tryCreateNetRoom()
    if (!state.players.length) state = createLobbyState(randomCode(), "First Mate")
    if (state.players.filter((p) => p.human).length < 10 && !net) {
      const names = ["Lookout", "Helmsman", "Wiper", "Oiler", "Deckhand", "Bosun", "Purser", "Galley Hand", "Steward"]
      for (const name of names) state = addLobbyPlayer(state, name)
      state.players.forEach((player) => {
        player.human = true
      })
    }
    renderLobby()
    ready = true
    lastPhase = state.phase
  }

  function cleanup(): void {
    if (closed) return
    closed = true
    cancelAnimationFrame(raf)
    resizeObs.disconnect()
    stream?.close()
    if (pollTimer) window.clearInterval(pollTimer)
    scene?.dispose()
    scene = null
    audio.dispose()
    overlay.remove()
  }

  void boot()
  raf = requestAnimationFrame(frame)
  return cleanup
}

export { CONTROLS, DEPARTMENTS }
