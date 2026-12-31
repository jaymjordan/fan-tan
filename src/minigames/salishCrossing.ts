import { partyApiUrl } from "../game/party"
import { CONTROLS, CREW_ROLES, controlsForPanel, departmentById, voyageDurationSec } from "./ferry/controls"
import { FerryAudio } from "./ferry/audio"
import { drawQr } from "./ferry/qr"
import { createFerryScene, type FerrySceneHandle } from "./ferry/scene"
import {
  clearFerrySeat,
  clearHostedFerryCode,
  isFerryRoomCode,
  loadCrewName,
  loadFerrySeat,
  loadHostedFerryCode,
  normalizeRoomCode,
  storeCrewName,
  storeFerrySeat,
  storeHostedFerryCode,
} from "./ferry/session"
import type { FerryLaunchOpts, FerryOrder, FerryPlayer, FerryState } from "./ferry/types"
import {
  applyControl,
  canCastOff,
  createLobbyState,
  departmentColour,
  orderTimeLeft,
  previewDebrief,
  resetLobbyState,
  seatVoyagePlayer,
  startVoyage,
  tapEmergency,
  tickVoyage,
} from "./ferry/voyage"
import { fallbackMinigameIdentity, ThrottledSender, type RoomMember } from "./netRoom"
import { mountMinigameMultiplayerUi } from "./lobbyUi"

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

type FerryScreen = "boot" | "wake" | "entry" | "join" | "lobby" | "wait" | "play" | "debrief" | "error"

function isPhoneView(opts: FerryLaunchOpts): boolean {
  if (opts.view === "phone") return true
  if (opts.view === "tv") return false
  if (opts.room) return true
  if (typeof window === "undefined") return false
  return window.matchMedia("(max-width: 720px)").matches && opts.mode !== "tv"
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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

function buzz(pattern: number | number[]): void {
  try {
    navigator.vibrate?.(pattern)
  } catch {
    /* haptics unavailable */
  }
}

async function ferryRequest(body: Record<string, unknown>, timeoutMs = 60000): Promise<Record<string, unknown>> {
  const url = partyApiUrl("ferry")
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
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
  } finally {
    window.clearTimeout(timer)
  }
}

async function ferryHealth(timeoutMs = 60000): Promise<void> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(partyApiUrl("health"), { signal: controller.signal })
    if (!response.ok) throw new Error("Party server is still waking.")
  } finally {
    window.clearTimeout(timer)
  }
}

function badge(player: FerryPlayer): string {
  const dept = departmentById(player.department)
  return `<span class="ferry-badge" style="background:${dept.colour}">${dept.label}</span>`
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char)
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
  overlay.setAttribute("role", "dialog")
  overlay.setAttribute("aria-label", "MV Salish Crossing")
  overlay.innerHTML = `
    <style>
      .ferry-overlay { position:fixed; inset:0; width:100vw; height:100dvh; z-index:1200; background:#0b1016; color:#f4ead2; font-family:"Avenir Next","Segoe UI",sans-serif; overflow:hidden; display:flex; flex-direction:column; touch-action:manipulation; }
      .ferry-top { position:relative; flex:0 0 auto; display:flex; justify-content:space-between; align-items:center; gap:8px; padding:calc(env(safe-area-inset-top) + 8px) calc(env(safe-area-inset-right) + 12px) 8px calc(env(safe-area-inset-left) + 12px); background:linear-gradient(#1a140c,#0d0b09); z-index:5; }
      .ferry-kicker { color:#d4a017; letter-spacing:0.16em; font-size:11px; }
      .ferry-title { font-family:Georgia,serif; font-size:26px; letter-spacing:0.04em; line-height:1.1; }
      .ferry-mute, .ferry-leave, .ferry-mini { background:#1a140c; color:#f4ead2; border:1px solid #c6a15a; border-radius:999px; padding:6px 12px; min-height:36px; white-space:nowrap; }
      .ferry-stage { position:relative; flex:1 1 auto; min-height:0; overflow:hidden; }
      .ferry-stage > canvas { width:100%; height:100%; display:block; }
      .ferry-panel { position:absolute; left:50%; top:50%; transform:translate(-50%,-50%); width:min(980px,94%); max-height:calc(100% - 24px); overflow:auto; background:rgba(10,14,20,0.92); border:2px solid #c6a15a; border-radius:16px; padding:22px; box-shadow:0 18px 50px rgba(0,0,0,0.55); }
      .ferry-panel h2 { font-family:Georgia,serif; font-size:34px; margin:4px 0 14px; }
      .ferry-lobby { display:grid; grid-template-columns: 240px 1fr; gap:18px; }
      .ferry-qr { background:#fff; border-radius:12px; padding:10px; }
      .ferry-qr canvas { width:100%; height:auto; display:block; }
      .ferry-code { font-family:Georgia,serif; font-size:48px; color:#e0b84a; letter-spacing:0.12em; }
      .ferry-roster { display:grid; grid-template-columns:1fr 1fr; gap:8px 16px; }
      .ferry-crew { display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; background:#141b24; border-left:3px solid #c6a15a; padding:8px 10px; border-radius:8px; min-width:0; }
      .ferry-crew.open { opacity:0.62; border-left-style:dashed; }
      .ferry-badge { font-size:10px; letter-spacing:0.08em; color:#111; padding:3px 7px; border-radius:999px; font-weight:700; white-space:nowrap; }
      .ferry-gold { width:100%; margin-top:12px; background:linear-gradient(#e0b84a,#b8862a); color:#1a140c; border:0; border-radius:10px; padding:14px; font-weight:700; font-size:18px; }
      .ferry-ghost { width:100%; margin-top:8px; background:transparent; color:#f4ead2; border:1px solid #c6a15a; border-radius:10px; padding:12px; font-size:16px; }
      .ferry-field { width:100%; box-sizing:border-box; margin:8px 0; background:#141b24; color:#f4ead2; border:1px solid #c6a15a; border-radius:10px; padding:14px; font-size:20px; letter-spacing:0.08em; }
      .ferry-hud { position:absolute; inset:0; pointer-events:none; }
      .ferry-bridge-pad { pointer-events:auto; display:grid; grid-template-columns:minmax(180px,240px) repeat(6,minmax(0,1fr)); gap:8px; }
      .ferry-bridge-pad .ferry-ctrl { min-height:92px; }
      .ferry-dock { position:absolute; left:16px; right:16px; bottom:calc(env(safe-area-inset-bottom) + 12px); display:flex; flex-direction:column; gap:8px; }
      .ferry-metrics { display:grid; grid-template-columns: 150px 1.4fr 1fr 1fr 0.7fr 0.7fr; gap:8px; align-items:stretch; }
      .ferry-radar { width:150px; height:150px; background:rgba(8,16,20,0.72); border:1px solid #c6a15a; border-radius:12px; }
      .ferry-card { background:rgba(10,14,18,0.78); border:1px solid #8a6a38; border-radius:10px; padding:8px 10px; }
      .ferry-bar { height:8px; background:#243018; border-radius:99px; overflow:hidden; margin-top:6px; }
      .ferry-bar > span { display:block; height:100%; background:#7dcea0; }
      .ferry-progress { height:10px; background:#243018; border-radius:99px; overflow:hidden; margin-top:8px; }
      .ferry-progress > span { display:block; height:100%; background:linear-gradient(90deg,#e0b84a,#7dcea0); }
      .ferry-strip { display:grid; grid-template-columns:repeat(5,1fr); gap:8px; }
      .ferry-call { text-align:center; background:rgba(10,12,16,0.72); border-radius:10px; padding:8px; }
      .ferry-call strong { display:block; font-family:Georgia,serif; font-size:22px; color:#e0b84a; letter-spacing:0.08em; }
      .ferry-toast { position:absolute; top:16px; left:50%; transform:translateX(-50%); background:rgba(12,10,8,0.82); border:1px solid #c6a15a; padding:8px 14px; border-radius:999px; }
      .ferry-phone { position:absolute; inset:0; overflow:hidden; padding:10px calc(env(safe-area-inset-right) + 10px) calc(env(safe-area-inset-bottom) + 12px) calc(env(safe-area-inset-left) + 10px); background:#10161e; display:flex; flex-direction:column; gap:8px; }
      .ferry-order { background:#1a140c; border:1px solid #c6a15a; border-radius:12px; padding:10px; }
      .ferry-order h3 { font-family:Georgia,serif; margin:4px 0; font-size:22px; line-height:1.2; }
      .ferry-timer { height:8px; background:#3a2018; border-radius:99px; overflow:hidden; }
      .ferry-timer > span { display:block; height:100%; background:linear-gradient(90deg,#c44536,#e0b84a); }
      .ferry-controls { display:grid; grid-template-columns:1fr 1fr; grid-template-rows:repeat(3,minmax(0,1fr)); gap:8px; flex:1; min-height:0; }
      .ferry-ctrl { background:#24180f; border:1px solid #8a6a38; border-radius:12px; padding:8px; min-height:0; display:flex; flex-direction:column; justify-content:space-between; }
      .ferry-ctrl.active { outline:2px solid #e0b84a; }
      .ferry-press { width:64px; height:64px; border-radius:50%; border:4px solid #e0b84a; background:#c44536; color:#fff; font-weight:800; }
      .ferry-pos { display:flex; flex-wrap:wrap; gap:6px; margin-top:6px; }
      .ferry-pos button, .ferry-dial button { background:#e8d7a8; color:#1a140c; border:0; border-radius:999px; padding:8px 10px; font-weight:700; }
      .ferry-pos button.active, .ferry-dial button.active { background:#7dcea0; }
      .ferry-debrief { display:grid; grid-template-columns:1fr 1fr; gap:8px 16px; }
      .ferry-debrief div { background:#141b24; padding:8px 10px; border-radius:8px; }
      .ferry-emergency { pointer-events:auto; position:absolute; left:50%; top:42%; transform:translate(-50%,-50%); background:#3a1210; border:2px solid #e0b84a; border-radius:16px; padding:18px; text-align:center; }
      .ferry-flash { pointer-events:none; position:absolute; inset:0; opacity:0; transition:opacity 0.12s linear; }
      .ferry-flash.hit { background:rgba(80,180,110,0.28); opacity:1; }
      .ferry-flash.miss { background:rgba(196,69,54,0.32); opacity:1; }
      .ferry-count { color:#e0b84a; font-weight:700; margin:6px 0 10px; }
      @media (max-width: 900px) {
        .ferry-lobby, .ferry-debrief, .ferry-metrics, .ferry-strip { grid-template-columns:1fr; }
        .ferry-title { font-size:20px; }
        .ferry-radar { width:100%; height:120px; }
        .ferry-panel { width:min(980px,96%); padding:16px; }
        .ferry-panel h2 { font-size:28px; }
        .ferry-code { font-size:40px; }
      }
      @media (max-width: 720px) {
        .ferry-panel { inset:0; left:0; top:0; transform:none; width:100%; height:100%; max-height:100%; border-radius:0; border:0; padding:14px calc(env(safe-area-inset-right) + 14px) calc(env(safe-area-inset-bottom) + 18px) calc(env(safe-area-inset-left) + 14px); }
        .ferry-panel h2 { font-size:24px; margin-bottom:10px; }
        .ferry-code { font-size:36px; }
        .ferry-roster { grid-template-columns:1fr; }
      }
    </style>
    <div class="ferry-top">
      <div>
        <div class="ferry-kicker">JUAN DE FUCA STRAIT</div>
        <div class="ferry-title">MV SALISH CROSSING</div>
      </div>
      <div style="display:flex;gap:8px;align-items:center;" data-ferry-topbar-group>
        <button type="button" class="ferry-mute" data-ferry-mute>Mute</button>
        <button type="button" class="ferry-leave" data-ferry-leave>Leave ferry</button>
      </div>
    </div>
    <div class="ferry-stage" data-ferry-stage></div>
  `
  document.body.classList.add("minigame-active")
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
  let lastLobbyKey = ""
  let lastPhase: FerryState["phase"] | "" = ""
  let ready = false
  let screen: FerryScreen = "boot"
  let lastHull = 100
  let wakeAttempt = 0
  let wakeError = ""
  let joinError = ""
  let pendingJoinCode = (opts.room ?? "").toUpperCase()
  const controlValues = new Map<string, string>()
  const selfIdentity = opts.playerIdentity ?? fallbackMinigameIdentity(loadCrewName() || "First Mate", "#e0b84a")
  const sbFerrySender = new ThrottledSender(220)
  let sbFerryActive = false
  let sbFerryIsHost = false
  const selfId = () => (sbFerryActive ? selfIdentity.id : net?.selfId ?? state.players.find((p) => p.human)?.id ?? "host")
  const isCrewView = () =>
    (sbFerryActive && !sbFerryIsHost) || Boolean(opts.room) || (Boolean(net) && selfId() !== state.hostId)
  const canLaunch = () => (sbFerryActive ? sbFerryIsHost : canCastOff(state, selfId()))

  function rebuildSbCrewLobby(code: string, members: RoomMember[]): void {
    const hostId = sbLobby.getHostId() ?? selfIdentity.id
    const hostMember = members.find((m) => m.id === hostId) ?? selfIdentity
    let next = createLobbyState(code, hostMember.name)
    next.hostId = hostId
    next.vipId = hostId
    if (next.players[0]) {
      next.players[0].id = hostId
      next.players[0].name = hostMember.name
      next.players[0].human = true
    }
    for (const m of members) {
      if (m.id === hostId) continue
      next = seatVoyagePlayer(next, m.name, m.id)
    }
    state = next
  }

  const sbLobby = mountMinigameMultiplayerUi({
    overlay,
    stageEl: stage,
    topbarGroup: overlay.querySelector<HTMLElement>("[data-ferry-topbar-group]")!,
    gameId: "ferry",
    gameTitle: "MV Salish Crossing",
    identity: selfIdentity,
    startLabel: "Cast Off Crew!",
    idleLabel: "Instant Crew",
    description: "Board instantly over Supabase Realtime with zero Render server wait. Host runs the bridge.",
    onStartMatch: ({ members, isHost, roomCode }) => {
      sbFerryActive = true
      sbFerryIsHost = isHost
      net = null
      stream?.close()
      rebuildSbCrewLobby(roomCode, members)
      state = startVoyage(state, members.length <= 1)
      ready = true
      lastPhase = state.phase
      sbLobby.client.send("ferry_state", { state })
      renderPlay()
    },
    onMessage: (env) => {
      const p = (env.payload ?? {}) as Record<string, unknown>
      if (env.type === "ferry_state" && p.state) {
        sbFerryActive = true
        if (!sbFerryIsHost) {
          state = p.state as FerryState
          ready = true
        }
      } else if (env.type === "ferry_action" && sbFerryIsHost && state.phase === "playing") {
        if (p.action === "control") {
          state = applyControl(state, env.from, String(p.controlId ?? ""), String(p.value ?? ""))
        } else if (p.action === "emergency") {
          state = tapEmergency(state, env.from)
        }
        sbLobby.client.send("ferry_state", { state })
      }
    },
  })
  sbLobby.button.className = "ferry-mini"

  function currentPlayer(): FerryPlayer {
    return state.players.find((p) => p.id === selfId()) ?? state.players[0]
  }

  function myOrder(): FerryOrder | undefined {
    return state.orders.find((order) => order.playerId === selfId())
  }

  function persistSeat(): void {
    if (!net) return
    storeFerrySeat(net)
    if (net.selfId === state.hostId) storeHostedFerryCode(net.code)
  }

  function applyNetPayload(payload: FerryState): void {
    if (payload?.players) state = payload
  }

  async function wakeThen<T>(work: () => Promise<T>): Promise<T> {
    screen = "wake"
    wakeError = ""
    renderWake()
    let lastError: unknown = null
    for (let attempt = 1; attempt <= 8; attempt++) {
      if (closed) throw new Error("Closed")
      wakeAttempt = attempt
      renderWake()
      try {
        await ferryHealth(attempt === 1 ? 12000 : 55000)
        return await work()
      } catch (error) {
        lastError = error
        wakeError = error instanceof Error ? error.message : "Party server is still waking."
        renderWake()
        await sleep(Math.min(6000, 800 * attempt))
      }
    }
    throw lastError instanceof Error ? lastError : new Error("Party server did not wake.")
  }

  async function tryCreateNetRoom(name: string): Promise<void> {
    const created = await ferryRequest({ action: "create", name })
    const payload = created.state as FerryState
    net = { code: String(created.code ?? payload.code), token: String(created.token), selfId: String(created.selfId ?? payload.hostId) }
    state = payload
    persistSeat()
    openStream()
  }

  async function tryJoinNetRoom(code: string, name: string): Promise<void> {
    const joined = await ferryRequest({ action: "join", code, name })
    const payload = joined.state as FerryState
    net = { code: payload.code, token: String(joined.token), selfId: String(joined.selfId) }
    state = payload
    persistSeat()
    openStream()
  }

  async function tryResumeNetRoom(code: string): Promise<boolean> {
    const seat = loadFerrySeat(code)
    if (!seat) return false
    try {
      const resumed = await ferryRequest({ action: "resume", code: seat.code, token: seat.token })
      const payload = resumed.state as FerryState
      net = { code: payload.code, token: seat.token, selfId: String(resumed.selfId ?? seat.selfId) }
      state = payload
      persistSeat()
      openStream()
      return true
    } catch {
      clearFerrySeat(code)
      return false
    }
  }

  function openStream(): void {
    if (!net || typeof EventSource === "undefined") return
    stream?.close()
    stream = new EventSource(partyApiUrl(`ferry/stream?code=${encodeURIComponent(net.code)}&token=${encodeURIComponent(net.token)}`))
    stream.addEventListener("ferry", (ev) => {
      try {
        applyNetPayload(JSON.parse((ev as MessageEvent<string>).data) as FerryState)
      } catch {
        /* ignore */
      }
    })
    if (pollTimer) window.clearInterval(pollTimer)
    pollTimer = window.setInterval(() => {
      if (!net) return
      void fetch(partyApiUrl(`ferry?code=${encodeURIComponent(net.code)}&token=${encodeURIComponent(net.token)}`))
        .then((res) => res.json())
        .then((data: FerryState) => applyNetPayload(data))
        .catch(() => {})
    }, 800)
  }

  async function sendNet(body: Record<string, unknown>): Promise<Record<string, unknown> | null> {
    if (!net) return null
    try {
      const data = await ferryRequest({ ...body, code: net.code, token: net.token })
      if (data.state) state = data.state as FerryState
      return data
    } catch {
      return null
    }
  }

  function ensureScene(): void {
    if (scene || phone) return
    scene = createFerryScene(stage)
    const rect = stage.getBoundingClientRect()
    scene.resize(rect.width, rect.height)
  }

  function flash(kind: "hit" | "miss"): void {
    let node = overlay.querySelector<HTMLElement>("[data-ferry-flash]")
    if (!node) {
      node = document.createElement("div")
      node.className = "ferry-flash"
      node.dataset.ferryFlash = "1"
      overlay.appendChild(node)
    }
    node.classList.remove("hit", "miss")
    void node.offsetWidth
    node.classList.add(kind)
    window.setTimeout(() => node?.classList.remove("hit", "miss"), 220)
  }

  function rosterHtml(): string {
    const humans = state.players.filter((player) => player.human)
    const openSlots = Math.max(0, 10 - humans.length)
    const boarded = humans
      .map((player) => {
        const you = player.id === selfId() ? " · You" : ""
        const vip = player.id === state.vipId && player.id !== state.hostId ? " · VIP" : ""
        const host = player.id === state.hostId ? " · Bridge" : ""
        return `<div class="ferry-crew" style="border-left-color:${departmentColour(player.department)}"><span>${escapeHtml(player.name)} · ${escapeHtml(player.roleName)}${you}${host}${vip}</span>${badge(player)}</div>`
      })
      .join("")
    const open = Array.from({ length: Math.min(openSlots, 4) }, (_, index) => {
      const role = CREW_ROLES[(humans.length + index) % CREW_ROLES.length]
      return `<div class="ferry-crew open" style="border-left-color:${departmentColour(role.department)}"><span>Open berth · AI ${escapeHtml(role.name)}</span>${badge({ department: role.department } as FerryPlayer)}</div>`
    }).join("")
    return `${boarded}${open}`
  }

  function bindJoinForm(root: ParentNode, codeLocked: boolean): void {
    const nameInput = root.querySelector<HTMLInputElement>("[data-ferry-name]")
    const codeInput = root.querySelector<HTMLInputElement>("[data-ferry-code]")
    if (nameInput && !nameInput.value) nameInput.value = loadCrewName() || "Deckhand"
    root.querySelector("[data-ferry-board]")?.addEventListener("click", () => {
      const name = (nameInput?.value ?? "").trim() || "Deckhand"
      const code = codeLocked ? pendingJoinCode : normalizeRoomCode(codeInput?.value ?? "")
      storeCrewName(name)
      void boardRoom(code, name)
    })
  }

  function renderWake(): void {
    stage.querySelector("[data-ferry-hud]")?.remove()
    stage.innerHTML = `
      <div class="ferry-panel" data-ferry-wake="1">
        <div class="ferry-kicker">PARTY SERVER</div>
        <h2>Waking party server...</h2>
        <p>The harbour radio sleeps when idle. This usually takes under a minute.</p>
        <p data-ferry-wake-status>Attempt ${wakeAttempt || 1} of 8. ${escapeHtml(wakeError)}</p>
        <button type="button" class="ferry-gold" data-ferry-instant>Instant Victoria Crew (Zero Wait)</button>
        <button type="button" class="ferry-ghost" data-ferry-retry>Retry Party Server</button>
        <button type="button" class="ferry-ghost" data-ferry-solo>Solo Practice if offline</button>
      </div>
    `
    stage.querySelector("[data-ferry-instant]")?.addEventListener("click", () => sbLobby.open())
    stage.querySelector("[data-ferry-retry]")?.addEventListener("click", () => {
      void bootNetwork()
    })
    stage.querySelector("[data-ferry-solo]")?.addEventListener("click", () => beginSolo())
  }

  function renderEntry(): void {
    screen = "entry"
    ensureScene()
    stage.innerHTML = `
      <div class="ferry-panel" data-ferry-entry="1">
        <div class="ferry-kicker">PHONE CREW</div>
        <h2>BOARD MV SALISH CROSSING</h2>
        <p>Host from this phone, or join a room already on the water.</p>
        <button type="button" class="ferry-gold" data-ferry-instant>Instant Victoria Crew (Zero Wait)</button>
        <button type="button" class="ferry-ghost" data-ferry-host>Host TV / QR Room</button>
        <button type="button" class="ferry-ghost" data-ferry-join>Join a Room</button>
        <button type="button" class="ferry-ghost" data-ferry-solo>Solo Practice (No TV Needed)</button>
      </div>
    `
    stage.querySelector("[data-ferry-instant]")?.addEventListener("click", () => sbLobby.open())
    stage.querySelector("[data-ferry-host]")?.addEventListener("click", () => {
      void hostFromPhone()
    })
    stage.querySelector("[data-ferry-join]")?.addEventListener("click", () => {
      pendingJoinCode = ""
      renderJoinForm(false)
    })
    stage.querySelector("[data-ferry-solo]")?.addEventListener("click", () => beginSolo())
  }

  function renderJoinForm(codeLocked: boolean): void {
    screen = "join"
    stage.querySelector("[data-ferry-hud]")?.remove()
    const code = pendingJoinCode
    stage.innerHTML = `
      <div class="ferry-panel" data-ferry-join="1">
        <div class="ferry-kicker">GANGWAY</div>
        <h2>Board the Ferry</h2>
        <p>${codeLocked ? `Room ${escapeHtml(code)} is ready. Enter your crew name.` : "Type the 4-letter room code from the bridge."}</p>
        ${
          codeLocked
            ? ""
            : `<label class="ferry-kicker">ROOM CODE</label><input class="ferry-field" data-ferry-code maxlength="4" autocapitalize="characters" autocomplete="off" value="${escapeHtml(code)}" />`
        }
        <label class="ferry-kicker">CREW NAME</label>
        <input class="ferry-field" data-ferry-name maxlength="18" autocomplete="nickname" />
        ${joinError ? `<p>${escapeHtml(joinError)}</p>` : ""}
        <button type="button" class="ferry-gold" data-ferry-board>Board</button>
        <button type="button" class="ferry-ghost" data-ferry-solo>Solo Practice (No TV Needed)</button>
      </div>
    `
    bindJoinForm(stage, codeLocked)
    stage.querySelector("[data-ferry-solo]")?.addEventListener("click", () => beginSolo())
  }

  async function boardRoom(code: string, name: string): Promise<void> {
    joinError = ""
    if (!isFerryRoomCode(code)) {
      joinError = "Enter the 4-letter room code."
      renderJoinForm(Boolean(opts.room))
      return
    }
    pendingJoinCode = normalizeRoomCode(code)
    try {
      if (await tryResumeNetRoom(pendingJoinCode)) {
        afterSeat()
        return
      }
      await wakeThen(() => tryJoinNetRoom(pendingJoinCode, name))
      afterSeat()
    } catch (error) {
      joinError = error instanceof Error ? error.message : "Could not join."
      if (/not found|expired/i.test(joinError)) clearFerrySeat(pendingJoinCode)
      renderJoinForm(Boolean(opts.room))
    }
  }

  function afterSeat(): void {
    ready = true
    lastPhase = state.phase
    if (state.phase === "playing") renderPlay()
    else if (state.phase === "debrief") renderDebrief()
    else showLobbyOrWaiting()
  }

  async function hostFromPhone(): Promise<void> {
    const name = loadCrewName() || "First Mate"
    try {
      await wakeThen(() => tryCreateNetRoom(name))
      ready = true
      lastPhase = state.phase
      renderLobby()
    } catch (error) {
      wakeError = error instanceof Error ? error.message : "Could not host."
      renderWake()
    }
  }

  function renderLobby(): void {
    screen = "lobby"
    ensureScene()
    const humans = state.players.filter((player) => player.human).length
    const share = net ? joinUrl(state.code) : ""
    stage.querySelector("[data-ferry-panel]")?.remove()
    stage.querySelector("[data-ferry-waiting]")?.remove()
    const panel = document.createElement("div")
    panel.dataset.ferryPanel = "1"
    panel.innerHTML = `
      <div class="ferry-panel">
        <div class="ferry-kicker">WHEELHOUSE LOBBY</div>
        <h2>${net ? "SCAN TO BOARD" : "HARBOUR RADIO OFFLINE"}</h2>
        <div class="ferry-lobby">
          <div>
            ${
              net
                ? `<div class="ferry-qr"><canvas data-ferry-qr></canvas><div style="color:#333;font-size:11px;margin-top:6px;">${escapeHtml(share)}</div></div>`
                : `<p>No shareable room until the party server creates one.</p>`
            }
          </div>
          <div>
            <div class="ferry-kicker">ROOM CODE</div>
            <div class="ferry-code">${net ? state.code : "----"}</div>
            <div class="ferry-count">${humans} crew boarded</div>
            <div class="ferry-kicker">CREW ROSTER</div>
            <p style="margin:4px 0 10px;color:#d9c4a4;">Boarded crew show their names. Open berths stay marked for AI.</p>
            <div class="ferry-roster">${rosterHtml()}</div>
            ${net ? `<button type="button" class="ferry-ghost" data-ferry-copy>Copy Invite Link</button>` : ""}
            ${canLaunch() && net ? `<button type="button" class="ferry-gold" data-ferry-cast>Cast off</button>` : ""}
            <button type="button" class="ferry-ghost" data-ferry-join>Join with Room Code</button>
            <button type="button" class="ferry-ghost" data-ferry-solo>Solo Practice (No TV Needed)</button>
          </div>
        </div>
      </div>
    `
    stage.appendChild(panel)
    const canvas = panel.querySelector<HTMLCanvasElement>("[data-ferry-qr]")
    if (canvas && net) drawQr(canvas, share, 196)
    panel.querySelector("[data-ferry-cast]")?.addEventListener("click", () => {
      void castOff()
    })
    panel.querySelector("[data-ferry-copy]")?.addEventListener("click", () => {
      void copyInvite()
    })
    panel.querySelector("[data-ferry-join]")?.addEventListener("click", () => {
      pendingJoinCode = ""
      renderJoinForm(false)
    })
    panel.querySelector("[data-ferry-solo]")?.addEventListener("click", () => beginSolo())
    lastLobbyKey = lobbyKey()
  }

  function renderWaiting(): void {
    screen = "wait"
    stage.querySelector("[data-ferry-hud]")?.remove()
    const humans = state.players.filter((player) => player.human).length
    stage.innerHTML = `
      <div class="ferry-panel" data-ferry-waiting="1">
        <div class="ferry-kicker">BOARDED ${escapeHtml(state.code)}</div>
        <h2>WAITING FOR CAST OFF</h2>
        <p>Waiting for the bridge to cast off.</p>
        <div class="ferry-count">${humans} crew boarded</div>
        <div class="ferry-roster">${rosterHtml()}</div>
        ${canLaunch() ? `<button type="button" class="ferry-gold" data-ferry-cast>Cast off</button>` : `<p>The bridge or VIP phone can cast off from here.</p>`}
      </div>
    `
    stage.querySelector("[data-ferry-cast]")?.addEventListener("click", () => {
      void castOff()
    })
    lastLobbyKey = lobbyKey()
  }

  async function copyInvite(): Promise<void> {
    if (!net) return
    const link = joinUrl(state.code)
    try {
      if (navigator.share) {
        await navigator.share({ title: "MV Salish Crossing", text: `Board room ${state.code}`, url: link })
        return
      }
    } catch {
      /* fall through to clipboard */
    }
    try {
      await navigator.clipboard.writeText(link)
      state = { ...state, toast: "Invite link copied." }
    } catch {
      state = { ...state, toast: link }
    }
  }

  async function castOff(): Promise<void> {
    audio.squelch()
    if (net) {
      await sendNet({ action: "start" })
      if (state.phase === "playing") renderPlay()
      return
    }
    state = startVoyage(state, state.players.filter((p) => p.human).length <= 1)
    renderPlay()
  }

  function beginSolo(): void {
    audio.startBed()
    net = null
    stream?.close()
    state = startVoyage(createLobbyState("SOLO", loadCrewName() || "You"), true)
    ready = true
    lastPhase = state.phase
    renderPlay()
  }

  function voyageProgress(): number {
    if (!state.startedAt) return 0
    return Math.max(0, Math.min(1, (Date.now() - state.startedAt) / 1000 / voyageDurationSec()))
  }

  function renderPlay(): void {
    screen = "play"
    if (phone || isCrewView()) {
      renderPhone(true)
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
    const progress = Math.round(voyageProgress() * 100)
    const order = myOrder()
    hud.innerHTML = `
      <div class="ferry-dock">
        <div class="ferry-metrics">
          <canvas class="ferry-radar" data-ferry-radar width="150" height="150"></canvas>
          <div class="ferry-card"><div class="ferry-kicker">ROUND TRIP</div><strong>${state.legName.toUpperCase()}</strong><div>${state.manoeuvre}</div><div class="ferry-progress"><span style="width:${progress}%"></span></div></div>
          <div class="ferry-card"><div class="ferry-kicker">HULL INTEGRITY</div><strong>${Math.round(state.hull)}</strong><div class="ferry-bar"><span style="width:${state.hull}%"></span></div></div>
          <div class="ferry-card"><div class="ferry-kicker">PASSENGER COMFORT</div><strong>${Math.round(state.comfort)}</strong><div class="ferry-bar"><span style="width:${state.comfort}%"></span></div></div>
          <div class="ferry-card"><div class="ferry-kicker">CREW SCORE</div><strong>${state.score}</strong></div>
          <div class="ferry-card"><div class="ferry-kicker">CREW STREAK</div><strong>X${state.streak}</strong></div>
        </div>
        <div class="ferry-strip">
          ${state.players
            .slice(0, 10)
            .map((player) => {
              const live = state.orders.find((item) => item.playerId === player.id || item.ownerId === player.id)
              return `<div class="ferry-crew" style="border-left-color:${departmentColour(player.department)}"><div>${escapeHtml(player.name)}<div>${badge(player)}</div></div><div>${player.standingBy ? "Standing by" : live ? "On order" : "Clear"}</div></div>`
            })
            .join("")}
        </div>
        <div class="ferry-call"><strong>${state.callout}</strong><div>${escapeHtml(state.legName)}. ${escapeHtml(state.manoeuvre)}.</div></div>
        <div class="ferry-bridge-pad">
          <div class="ferry-order"><div class="ferry-kicker">${order && order.ownerId !== currentPlayer().id ? `SHOUT TO ${escapeHtml(order.ownerName).toUpperCase()}` : "BRIDGE ORDER"}</div><h3>${order ? escapeHtml(order.label) : "AWAITING BRIDGE"}</h3></div>
          ${controlsForPanel(currentPlayer().panel, currentPlayer().department)
            .map((control) => {
              if (control.kind === "button") {
                return `<div class="ferry-ctrl"><strong>${control.name}</strong><button type="button" class="ferry-press" data-ctrl="${control.id}" data-val="Ready">PRESS</button></div>`
              }
              return `<div class="ferry-ctrl"><strong>${control.name}</strong><div class="ferry-pos">${(control.positions ?? [])
                .map((pos) => `<button type="button" data-ctrl="${control.id}" data-val="${pos}">${pos}</button>`)
                .join("")}</div></div>`
            })
            .join("")}
        </div>
      </div>
      <div class="ferry-toast">${escapeHtml(state.toast)}</div>
      ${
        state.emergency
          ? `<div class="ferry-emergency"><div class="ferry-kicker">ALL HANDS</div><h3>${state.emergency.title}</h3><div>${state.emergency.taps} / ${state.emergency.needed}</div><button type="button" class="ferry-press" data-ferry-brace>BRACE</button></div>`
          : ""
      }
    `
    radar = hud.querySelector("[data-ferry-radar]")
    hud.querySelectorAll<HTMLButtonElement>("[data-ctrl]").forEach((btn) => {
      btn.addEventListener("click", () => {
        void tapControl(btn.dataset.ctrl ?? "", btn.dataset.val ?? "Ready", btn)
      })
    })
    hud.querySelector("[data-ferry-brace]")?.addEventListener("click", () => {
      audio.klaxon()
      scene?.setEmergency(true)
      if (net) void sendNet({ action: "emergency" })
      else state = tapEmergency(state, selfId())
    })
  }

  function phoneControls(): ReturnType<typeof controlsForPanel> {
    const player = currentPlayer()
    return controlsForPanel(player.panel, player.department)
  }

  function renderPhone(rebuild: boolean): void {
    const player = currentPlayer()
    const order = myOrder()
    const left = order ? orderTimeLeft(order) : 0
    if (rebuild || !stage.querySelector("[data-ferry-phone]")) {
      const controls = phoneControls()
      stage.innerHTML = `
        <div class="ferry-phone" data-ferry-phone="1">
          <div class="ferry-order">
            <div style="display:flex;justify-content:space-between;"><strong data-ferry-role>${escapeHtml(player.name)} · ${escapeHtml(player.roleName)} · ${state.code}</strong><span data-ferry-score>Score ${player.score}</span></div>
            <div style="margin:6px 0;">${badge(player)}</div>
            <div class="ferry-kicker" data-ferry-order-kicker>${order && order.ownerId !== player.id ? `SHOUT TO ${escapeHtml(order.ownerName).toUpperCase()}` : "BRIDGE ORDER"}</div>
            <h3 data-ferry-order-label>${order ? escapeHtml(order.label) : player.standingBy ? "STANDING BY" : "AWAITING BRIDGE"}</h3>
            <div class="ferry-timer"><span style="width:${Math.round(left * 100)}%"></span></div>
            <div style="display:flex;justify-content:space-between;margin-top:8px;color:#d9c4a4;font-size:13px;">
              <span data-ferry-leg>${escapeHtml(state.legName)}<br>Comfort ${Math.round(state.comfort)}<br>${escapeHtml(state.manoeuvre)}</span>
              <span data-ferry-hull>Hull ${Math.round(state.hull)}<br>Streak x${state.streak}</span>
            </div>
            <div data-ferry-feedback style="min-height:18px;margin-top:6px;color:#e0b84a;"></div>
          </div>
          <div data-ferry-emergency-slot></div>
          <div class="ferry-controls">
            ${controls
              .map((control) => {
                const current = controlValues.get(control.id) ?? control.positions?.[0] ?? "Ready"
                if (control.kind === "button") {
                  return `<div class="ferry-ctrl" data-panel="${control.id}"><strong>${control.name}</strong><div><button type="button" class="ferry-press" data-ctrl="${control.id}" data-val="Ready">PRESS</button></div></div>`
                }
                return `<div class="ferry-ctrl" data-panel="${control.id}"><strong>${control.name}</strong><div class="ferry-pos">${(control.positions ?? [])
                  .map((pos) => `<button type="button" data-ctrl="${control.id}" data-val="${pos}" class="${pos === current ? "active" : ""}">${pos}</button>`)
                  .join("")}</div></div>`
              })
              .join("")}
          </div>
        </div>
      `
      bindPhoneControls()
    }
    updatePhoneHud()
  }

  function updatePhoneHud(): void {
    const player = currentPlayer()
    const order = myOrder()
    const left = order ? orderTimeLeft(order) : 0
    const label = stage.querySelector("[data-ferry-order-label]")
    const kicker = stage.querySelector("[data-ferry-order-kicker]")
    const score = stage.querySelector("[data-ferry-score]")
    const timer = stage.querySelector<HTMLElement>(".ferry-timer > span")
    const leg = stage.querySelector("[data-ferry-leg]")
    const hull = stage.querySelector("[data-ferry-hull]")
    if (label) label.textContent = order ? order.label : player.standingBy ? "STANDING BY" : "AWAITING BRIDGE"
    if (kicker) kicker.textContent = order && order.ownerId !== player.id ? `SHOUT TO ${order.ownerName.toUpperCase()}` : "BRIDGE ORDER"
    if (score) score.textContent = `Score ${player.score}`
    if (timer && order) timer.style.width = `${Math.round(left * 100)}%`
    if (leg) leg.innerHTML = `${escapeHtml(state.legName)}<br>Comfort ${Math.round(state.comfort)}<br>${escapeHtml(state.manoeuvre)}`
    if (hull) hull.innerHTML = `Hull ${Math.round(state.hull)}<br>Streak x${state.streak}`
    const slot = stage.querySelector<HTMLElement>("[data-ferry-emergency-slot]")
    if (slot) {
      const emergencyKey = state.emergency ? `${state.emergency.kind}:${state.emergency.taps}` : ""
      if (slot.dataset.key !== emergencyKey) {
        slot.dataset.key = emergencyKey
        if (state.emergency) {
          slot.innerHTML = `<div class="ferry-order"><div class="ferry-kicker">ALL HANDS</div><h3>${state.emergency.title}</h3><button type="button" class="ferry-press" data-ferry-brace>TAP</button> ${state.emergency.taps}/${state.emergency.needed}</div>`
          slot.querySelector("[data-ferry-brace]")?.addEventListener("click", () => {
            audio.klaxon()
            buzz(40)
            if (sbFerryActive && !sbFerryIsHost) {
              sbLobby.client.send("ferry_action", { action: "emergency" })
            } else if (net) {
              void sendNet({ action: "emergency" })
            } else {
              state = tapEmergency(state, selfId())
              if (sbFerryActive && sbFerryIsHost) sbLobby.client.send("ferry_state", { state })
            }
          })
        } else slot.innerHTML = ""
      }
    }
  }

  function bindPhoneControls(): void {
    stage.querySelectorAll<HTMLButtonElement>("[data-ctrl]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const controlId = btn.dataset.ctrl ?? ""
        const value = btn.dataset.val ?? "Ready"
        void tapControl(controlId, value, btn)
      })
    })
  }

  async function tapControl(controlId: string, value: string, btn: HTMLButtonElement): Promise<void> {
    audio.click()
    buzz(18)
    controlValues.set(controlId, value)
    const panel = btn.closest(".ferry-ctrl")
    panel?.classList.add("active")
    panel?.querySelectorAll("button").forEach((item) => item.classList.toggle("active", item === btn || (btn.classList.contains("ferry-press") && item === btn)))
    if (controlId === "foghorn" || controlId === "harbour-horn") audio.foghorn()
    if (controlId === "ships-bell") audio.bell()
    scene?.pulseControl(controlId, value)
    const feedback = stage.querySelector("[data-ferry-feedback]")
    let result: "hit" | "miss" | "idle" = "idle"
    if (sbFerryActive && !sbFerryIsHost) {
      sbLobby.client.send("ferry_action", { action: "control", controlId, value })
      result = "hit"
    } else if (net) {
      const before = state.ordersNailed
      const data = await sendNet({ action: "input", controlId, value })
      const remote = data && typeof data.result === "string" ? data.result : state.ordersNailed > before ? "hit" : "miss"
      result = remote === "hit" ? "hit" : remote === "miss" ? "miss" : "idle"
    } else {
      const before = state.ordersNailed
      const order = state.orders.find((item) => (item.ownerId || item.playerId) === selfId() && item.controlId === controlId)
      state = applyControl(state, selfId(), controlId, value)
      if (state.ordersNailed > before) result = "hit"
      else if (order) result = "miss"
      else result = "miss"
      if (sbFerryActive && sbFerryIsHost) sbLobby.client.send("ferry_state", { state })
    }
    if (result === "hit") {
      audio.success()
      buzz([20, 30, 20])
      flash("hit")
      if (feedback) feedback.textContent = "Order nailed."
    } else {
      audio.miss()
      buzz([40, 40, 40])
      flash("miss")
      if (feedback) feedback.textContent = "Check the shouted setting."
    }
    updatePhoneHud()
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
    screen = "debrief"
    if (!phone) ensureScene()
    if (phone) stage.innerHTML = ""
    stage.querySelector("[data-ferry-hud]")?.remove()
    stage.querySelector("[data-ferry-panel]")?.remove()
    const panel = document.createElement("div")
    panel.dataset.ferryPanel = "1"
    panel.dataset.ferryDebrief = "1"
    panel.innerHTML = `
      <div class="ferry-panel">
        <div class="ferry-kicker">VOYAGE DEBRIEF</div>
        <h2>${state.legName.toUpperCase()}</h2>
        <div style="color:#e0b84a;font-family:Georgia,serif;font-size:22px;margin-bottom:8px;">ANCHOR RATING: ${state.anchorRating} OF 5</div>
        <p>Round trip complete. Made fast in Victoria Inner Harbour. Coffee is on.</p>
        ${
          canLaunch()
            ? `<button type="button" class="ferry-gold" data-ferry-again>Sail Again</button>`
            : `<p>Waiting for the bridge to sail again.</p>`
        }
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
    const now = performance.now()
    ctx.fillStyle = "#07141a"
    ctx.fillRect(0, 0, 150, 150)
    ctx.strokeStyle = "#2f6d5a"
    ctx.beginPath()
    ctx.arc(75, 78, 52, 0, Math.PI * 2)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(75, 78, 28, 0, Math.PI * 2)
    ctx.stroke()
    const sweep = (now / 700) % (Math.PI * 2)
    ctx.strokeStyle = "#7dcea0"
    ctx.beginPath()
    ctx.moveTo(75, 78)
    ctx.lineTo(75 + Math.cos(sweep) * 52, 78 + Math.sin(sweep) * 52)
    ctx.stroke()
    const blips = [
      { label: "Floatplane", r: 34, speed: 0.0007, colour: "#f4ead2" },
      { label: "Harbour ferry", r: 46, speed: -0.00045, colour: "#e0b84a" },
      { label: "Kayakers", r: 22, speed: 0.0011, colour: "#7dcea0" },
    ]
    ctx.font = "10px sans-serif"
    ctx.fillStyle = "#d4a017"
    ctx.fillText("Harbour radar", 10, 16)
    for (const blip of blips) {
      const angle = now * blip.speed
      const x = 75 + Math.cos(angle) * blip.r
      const y = 78 + Math.sin(angle) * blip.r
      ctx.fillStyle = blip.colour
      ctx.beginPath()
      ctx.arc(x, y, 3, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  function lobbyKey(): string {
    return `${state.phase}:${state.players.map((player) => `${player.id}:${player.name}:${player.human}`).join("|")}:${state.vipId}:${selfId()}`
  }

  function frame(now: number): void {
    if (closed) return
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    if (state.phase === "playing" && !net && (!sbFerryActive || sbFerryIsHost)) {
      state = tickVoyage(state, dt, Date.now())
      if (sbFerryActive && sbFerryIsHost && sbFerrySender.canSend(now)) {
        sbLobby.client.send("ferry_state", { state })
      }
    }
    if (ready && screen !== "join" && screen !== "entry" && screen !== "wake" && state.phase !== lastPhase) {
      lastPhase = state.phase
      lastPhoneKey = ""
      lastHudKey = ""
      lastLobbyKey = ""
      if (state.phase === "lobby") showLobbyOrWaiting()
      else if (state.phase === "playing") renderPlay()
      else if (state.phase === "debrief") renderDebrief()
    }
    if (state.phase === "playing") {
      if (state.hull < lastHull) {
        scene?.hitHull()
        flash("miss")
      }
      lastHull = state.hull
      scene?.setEmergency(Boolean(state.emergency))
      if (phone || isCrewView()) {
        const order = myOrder()
        const phoneKey = `${order?.id ?? "none"}:${state.emergency ? "em" : ""}:${currentPlayer().panel?.join(",") ?? ""}:${state.phase}`
        if (phoneKey !== lastPhoneKey || !stage.querySelector("[data-ferry-phone]")) {
          lastPhoneKey = phoneKey
          renderPhone(true)
        } else {
          updatePhoneHud()
        }
      } else {
        scene?.setWeather(state.weather)
        scene?.render(dt, now)
        const hudKey = `${state.score}:${state.hull}:${state.comfort}:${state.streak}:${state.orders.map((o) => o.id).join(",")}:${state.callout}:${state.emergency?.taps ?? 0}:${state.legIndex}`
        if (hudKey !== lastHudKey) {
          lastHudKey = hudKey
          renderPlay()
        } else {
          const progress = stage.querySelector<HTMLElement>(".ferry-progress > span")
          if (progress) progress.style.width = `${Math.round(voyageProgress() * 100)}%`
        }
        drawRadar()
        const toast = stage.querySelector(".ferry-toast")
        if (toast) toast.textContent = state.toast
      }
    }
    if ((state.phase === "lobby" || state.phase === "debrief") && scene) {
      scene.setWeather(state.phase === "debrief" ? "night-fog" : "clear-day")
      scene.render(dt, now)
    }
    if (ready && state.phase === "debrief" && !stage.querySelector("[data-ferry-debrief]")) renderDebrief()
    if (ready && state.phase === "lobby" && (screen === "lobby" || screen === "wait")) {
      const key = lobbyKey()
      if (key !== lastLobbyKey) showLobbyOrWaiting()
    }
    raf = requestAnimationFrame(frame)
  }

  muteBtn.addEventListener("click", () => {
    audio.setMuted(!audio.muted)
    muteBtn.textContent = audio.muted ? "Unmute" : "Mute"
  })
  leaveBtn.addEventListener("click", () => {
    void (async () => {
      if (net && state.phase === "lobby" && selfId() !== state.hostId) await sendNet({ action: "leave" })
      if (net) clearFerrySeat(net.code)
      if (net && selfId() === state.hostId) clearHostedFerryCode()
      cleanup()
      onClose()
    })()
  })

  const resizeObs = new ResizeObserver(() => {
    const rect = stage.getBoundingClientRect()
    scene?.resize(rect.width, rect.height)
  })
  resizeObs.observe(stage)

  async function bootNetwork(): Promise<void> {
    if (opts.room) {
      pendingJoinCode = opts.room.toUpperCase()
      if (await tryResumeNetRoom(pendingJoinCode)) {
        afterSeat()
        return
      }
      renderJoinForm(true)
      ready = true
      lastPhase = state.phase
      return
    }
    const hosted = loadHostedFerryCode()
    if (hosted && (await tryResumeNetRoom(hosted))) {
      afterSeat()
      return
    }
    if (phone && opts.view !== "tv") {
      renderEntry()
      ready = true
      lastPhase = state.phase
      return
    }
    try {
      await wakeThen(() => tryCreateNetRoom(loadCrewName() || "First Mate"))
      renderLobby()
      ready = true
      lastPhase = state.phase
    } catch (error) {
      wakeError = error instanceof Error ? error.message : "Party server did not wake."
      renderWake()
      ready = true
      lastPhase = state.phase
    }
  }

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
      if (opts.view === "phone" || phone) renderPhone(true)
      ready = true
      lastPhase = state.phase
      return
    }
    await bootNetwork()
  }

  function cleanup(): void {
    if (closed) return
    closed = true
    cancelAnimationFrame(raf)
    resizeObs.disconnect()
    stream?.close()
    if (pollTimer) window.clearInterval(pollTimer)
    sbLobby.dispose()
    scene?.dispose()
    scene = null
    audio.dispose()
    overlay.remove()
    if (!document.querySelector(".minigame-overlay")) {
      document.body.classList.remove("minigame-active")
    }
  }

  void boot()
  raf = requestAnimationFrame(frame)
  return cleanup
}

export { CONTROLS }
