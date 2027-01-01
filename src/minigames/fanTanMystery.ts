import * as THREE from "three"
import {
  bindMinigameJoystick,
  minigamePixelRatio,
  minigameShadowMapSize,
  mountMinigameOverlay,
  renderMinigameJoystickMarkup,
  unmountMinigameOverlay,
} from "./viewport"
import {
  fallbackMinigameIdentity,
  ThrottledSender,
  type MinigamePlayerIdentity,
  type RoomMember,
} from "./netRoom"
import { mountMinigameMultiplayerUi } from "./lobbyUi"
import {
  assignAmongUsRoles,
  checkAmongUsWinner,
  EMERGENCY_BELL_POS,
  formatQuickChat,
  nearestPlaceName,
  nextVentNode,
  QUICK_CHAT_TEMPLATES,
  SABOTAGE_FIX_STATION_ID,
  tallyMeetingVotes,
  TASK_STATIONS,
  VENT_NODES,
  type AmongUsRole,
  type TaskStation,
} from "./mysteryLogic"
import type { MysteryRole, PartySession } from "../game/party"

export type MysteryFinish = {
  winner: "innocents" | "hero" | "culprit"
  playerWon: boolean
  role: MysteryRole
  wasHero: boolean
  coins: number
  streak: number
}

const STREAK_KEY = "lantern-days-mystery-streak"
const ROUND_SECONDS = 210
const MEETING_SECONDS = 30
const TAG_COOLDOWN_SEC = 18
const SABOTAGE_COOLDOWN_SEC = 28
const MAP_W = 920
const MAP_H = 620
const SCALE = 0.04

function to3DX(x: number): number {
  return (x - MAP_W * 0.5) * SCALE
}

function to3DZ(y: number): number {
  return (y - MAP_H * 0.5) * SCALE
}

type Wall = { x: number; y: number; w: number; h: number; label?: string }

const WALLS: Wall[] = [
  { x: 0, y: 0, w: MAP_W, h: 24 },
  { x: 0, y: MAP_H - 24, w: MAP_W, h: 24 },
  { x: 0, y: 24, w: 24, h: MAP_H - 48 },
  { x: MAP_W - 24, y: 24, w: 24, h: MAP_H - 48 },
  { x: 120, y: 100, w: 120, h: 36, label: "Tea House" },
  { x: 120, y: 210, w: 36, h: 160 },
  { x: 120, y: 450, w: 140, h: 36 },
  { x: 340, y: 90, w: 96, h: 165, label: "Brick Shop" },
  { x: 340, y: 345, w: 96, h: 185, label: "Silk Store" },
  { x: 500, y: 90, w: 96, h: 185, label: "Apothecary" },
  { x: 500, y: 365, w: 96, h: 165, label: "Curio Hall" },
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
  { x: 468, y: 274 },
  { x: 468, y: 344 },
  { x: 446, y: 294 },
  { x: 490, y: 294 },
  { x: 446, y: 326 },
  { x: 490, y: 326 },
  { x: 468, y: 248 },
  { x: 468, y: 368 },
]

const BOT_NAMES = ["Lin", "Mae", "Arthur", "Nadia", "Theo", "Sora", "Jasper"]
const SUSPECT_COLOURS = ["#f4d06f", "#7ec8e3", "#e8998d", "#9ad1a6", "#c6a8e8", "#f2a65a", "#a3c4bc", "#d982b5"]

type Suspect = {
  id: string
  name: string
  colour: string
  isPlayer: boolean
  isRemote: boolean
  isBot: boolean
  x: number
  y: number
  targetX: number
  targetY: number
  aim: number
  role: AmongUsRole
  alive: boolean
  ejected: boolean
  assignedTasks: string[]
  completedTasks: string[]
  cooldown: number
  sabotageCooldown: number
  aiTarget: { x: number; y: number }
  aiTaskId: string | null
  aiPauseUntil: number
  aiKillReadyAt: number
}

type BodyMarker = {
  id: string
  name: string
  colour: string
  x: number
  y: number
  reported: boolean
}

type MeetingFeedLine = {
  sender: string
  colour: string
  text: string
}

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
    /* ignore */
  }
  return next
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] ?? ch,
  )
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

function segmentHitsWall(x1: number, y1: number, x2: number, y2: number): boolean {
  const dist = Math.hypot(x2 - x1, y2 - y1)
  const steps = Math.max(2, Math.ceil(dist / 8))
  for (let i = 1; i <= steps; i++) {
    const t = i / steps
    if (circleHitsWall(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, 2)) return true
  }
  return false
}

function hasLineOfSight(x1: number, y1: number, x2: number, y2: number): boolean {
  return !segmentHitsWall(x1, y1, x2, y2)
}

function moveWithWalls(s: { x: number; y: number }, dx: number, dy: number, r = 13): void {
  if (!circleHitsWall(s.x + dx, s.y, r)) s.x += dx
  if (!circleHitsWall(s.x, s.y + dy, r)) s.y += dy
}

function makeCobbleTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas")
  c.width = 512
  c.height = 512
  const g = c.getContext("2d")!
  g.fillStyle = "#191518"
  g.fillRect(0, 0, 512, 512)
  for (let y = 0; y < 512; y += 32) {
    const off = (y / 32) % 2 === 0 ? 0 : 16
    for (let x = -16; x < 512; x += 32) {
      g.fillStyle = (x + y) % 64 === 0 ? "#241d21" : "#1f191d"
      g.fillRect(x + off + 2, y + 2, 28, 28)
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  ;(tex as unknown as { repeat: { set(x: number, y: number): void } }).repeat.set(6, 4)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function makeBrickTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas")
  c.width = 256
  c.height = 256
  const g = c.getContext("2d")!
  g.fillStyle = "#4d2722"
  g.fillRect(0, 0, 256, 256)
  for (let y = 0; y < 256; y += 16) {
    const off = (y / 16) % 2 === 0 ? 0 : 16
    for (let x = -16; x < 256; x += 32) {
      g.fillStyle = (x + y) % 48 === 0 ? "#5c2e28" : "#44221d"
      g.fillRect(x + off + 1, y + 1, 30, 14)
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function disposeThreeScene(scene: THREE.Scene, renderer: THREE.WebGLRenderer): void {
  scene.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
      const meshObj = obj as unknown as {
        geometry?: { dispose?: () => void }
        material?: THREE.Material | THREE.Material[]
      }
      meshObj.geometry?.dispose?.()
      const mats = Array.isArray(meshObj.material) ? meshObj.material : [meshObj.material]
      for (const m of mats) {
        if (!m) continue
        for (const val of Object.values(m)) {
          if (val && typeof val === "object" && "isTexture" in val) {
            ;(val as { dispose?: () => void }).dispose?.()
          }
        }
        ;(m as unknown as { dispose?: () => void }).dispose?.()
      }
    }
  })
  ;(renderer as unknown as { dispose?: () => void }).dispose?.()
}

interface SuspectRig {
  group: THREE.Group
  body: THREE.Mesh
  head: THREE.Mesh
  ring: THREE.Mesh
  mats: THREE.MeshStandardMaterial[]
  ringMat: THREE.MeshBasicMaterial
}

function createSuspectRig(colour: string, isPlayer: boolean): SuspectRig {
  const group = new THREE.Group()
  const coatMat = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.52, transparent: true, opacity: 1 })
  const skinMat = new THREE.MeshStandardMaterial({ color: "#deb39b", roughness: 0.65, transparent: true, opacity: 1 })
  const hatMat = new THREE.MeshStandardMaterial({ color: "#261d1c", roughness: 0.7, transparent: true, opacity: 1 })

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.85, 10), coatMat)
  body.position.y = 0.48
  body.castShadow = true

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), skinMat)
  head.position.y = 1.08
  head.castShadow = true

  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.32, 0.1, 10), hatMat)
  hat.position.y = 1.24

  const ringMat = new THREE.MeshBasicMaterial({
    color: isPlayer ? "#f4d06f" : "#000000",
    transparent: true,
    opacity: isPlayer ? 0.55 : 0.32,
    depthWrite: false,
  })
  const ring = new THREE.Mesh(new THREE.CircleGeometry(0.42, 14), ringMat)
  ring.rotation.x = -Math.PI / 2
  ring.position.y = 0.02

  group.add(body, head, hat, ring)
  return { group, body, head, ring, mats: [coatMat, skinMat, hatMat], ringMat }
}

function pickRandomWaypoint(): { x: number; y: number } {
  for (let i = 0; i < 40; i++) {
    const x = 44 + Math.random() * (MAP_W - 88)
    const y = 44 + Math.random() * (MAP_H - 88)
    if (!circleHitsWall(x, y, 20)) return { x, y }
  }
  return { x: EMERGENCY_BELL_POS.x, y: EMERGENCY_BELL_POS.y }
}

export function launchFanTanMystery(opts: {
  coopSession: PartySession | null
  playerIdentity?: MinigamePlayerIdentity
  muted?: boolean
  onFinish: (result: MysteryFinish) => void
  onClose: () => void
}): () => void {
  const { coopSession, onFinish, onClose } = opts
  const selfIdentity = opts.playerIdentity ?? fallbackMinigameIdentity("You", "#f4d06f")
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

  const overlay = mountMinigameOverlay("mystery-overlay", "Fan Tan Mystery")
  overlay.innerHTML = `
    <div class="mg-stage">
      <canvas data-my-canvas></canvas>
      <canvas data-my-mini width="144" height="97" class="mg-minimap"></canvas>
      <div class="mg-topbar">
        <div class="mg-topbar-row">
          <div class="mg-title-wrap">
            <div class="mg-title">Fan Tan Mystery</div>
            <div class="mg-subtitle">Social Deduction · Tasks, Shortcuts, Meetings & Voting</div>
          </div>
          <div class="mg-topbar-group" data-my-topbar-group>
            <button type="button" class="mg-btn" data-my-sound>${muted ? "Sound: Off" : "Sound: On"}</button>
            <button type="button" class="mg-btn" data-my-close>Leave</button>
          </div>
        </div>
        <div class="mg-hud-row" style="align-items:center;">
          <span class="mg-pill" data-my-role>Role: Lobby</span>
          <span class="mg-pill" data-my-timer>3:30</span>
          <span class="mg-pill" style="min-width:140px;gap:6px;">
            <span>Tasks</span>
            <span style="display:inline-block;width:72px;height:8px;border-radius:99px;background:rgba(255,255,255,0.16);overflow:hidden;">
              <span data-my-taskbar style="display:block;height:100%;width:0%;background:linear-gradient(90deg,#f4d06f,#7dcea0);transition:width 180ms ease;"></span>
            </span>
            <strong data-my-taskpct>0%</strong>
          </span>
          <span class="mg-pill" data-my-sabotage style="display:none;background:rgba(165,42,36,0.92);color:#fff;">BLACKOUT · Fix Archway!</span>
        </div>
      </div>

      <div class="mg-controls">
        <div class="mg-stick-stack">
          <div class="mg-hint" data-my-place>Fan Tan Alley</div>
          ${renderMinigameJoystickMarkup("data-my-stick", { axis: "both", ariaLabel: "Move through Chinatown" })}
        </div>
        <div class="mg-pad-group" style="flex-wrap:wrap;justify-content:flex-end;">
          <button type="button" class="mg-pad small" data-my-vent style="display:none;background:rgba(26,92,68,0.92);border-color:#7dcea0;">Shortcut</button>
          <button type="button" class="mg-pad small" data-my-sab style="display:none;background:rgba(140,42,36,0.92);border-color:#f2a65a;">Blackout</button>
          <button type="button" class="mg-pad small" data-my-bell style="display:none;">Ring Bell</button>
          <button type="button" class="mg-pad small" data-my-report style="display:none;background:rgba(176,56,42,0.95);border-color:#ffdf80;">Report!</button>
          <button type="button" class="mg-pad primary" data-my-action style="min-width:92px;">Use</button>
        </div>
      </div>

      <div class="mg-modal" data-my-lobby>
        <div style="color:#e8998d;font-size:0.78rem;letter-spacing:0.1em;text-transform:uppercase;">Among Us Style · Chinatown Alley</div>
        <h2 style="margin:0;font-family:Georgia,serif;font-size:1.55rem;color:#f3c87a;">Fan Tan Mystery</h2>
        <p style="margin:0;max-width:520px;font-size:0.86rem;color:#d6c7b4;line-height:1.45;">
          Townsfolk complete lantern tasks around Chinatown and ring the Emergency Bell to vote out the Shadow Culprit. Culprits use secret alley grates, trigger blackouts, and tag isolated suspects.
        </p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:4px;">
          <button type="button" class="mg-btn accent" data-my-solo="townsfolk" style="min-height:44px;padding:8px 16px;">Play Solo (Townsfolk)</button>
          <button type="button" class="mg-btn danger" data-my-solo="culprit" style="min-height:44px;padding:8px 16px;">Play Solo (Culprit)</button>
          <button type="button" class="mg-btn" data-my-open-mp style="min-height:44px;padding:8px 16px;border-color:#7dcea0;color:#7dcea0;">Play Together (Online)</button>
        </div>
        <div style="font-size:0.74rem;color:#a89683;">WASD / Drag move · E / Use · R Report · Space Ring Bell · Streak: ${loadMysteryStreak()}</div>
      </div>

      <div class="mg-modal" data-my-task-modal style="display:none;z-index:24;"></div>
      <div class="mg-modal" data-my-meeting style="display:none;z-index:25;padding:12px;"></div>
      <div class="mg-modal" data-my-reveal style="display:none;z-index:26;"></div>
    </div>
  `

  const stageEl = overlay.querySelector<HTMLElement>(".mg-stage")!
  const topbarGroup = overlay.querySelector<HTMLElement>("[data-my-topbar-group]")!
  const canvas = overlay.querySelector<HTMLCanvasElement>("[data-my-canvas]")!
  const miniCanvas = overlay.querySelector<HTMLCanvasElement>("[data-my-mini]")!
  const miniCtx = miniCanvas.getContext("2d")!
  const lobbyEl = overlay.querySelector<HTMLElement>("[data-my-lobby]")!
  const taskModalEl = overlay.querySelector<HTMLElement>("[data-my-task-modal]")!
  const meetingEl = overlay.querySelector<HTMLElement>("[data-my-meeting]")!
  const revealEl = overlay.querySelector<HTMLElement>("[data-my-reveal]")!
  const roleBadgeEl = overlay.querySelector<HTMLElement>("[data-my-role]")!
  const timerEl = overlay.querySelector<HTMLElement>("[data-my-timer]")!
  const taskBarEl = overlay.querySelector<HTMLElement>("[data-my-taskbar]")!
  const taskPctEl = overlay.querySelector<HTMLElement>("[data-my-taskpct]")!
  const sabotageBannerEl = overlay.querySelector<HTMLElement>("[data-my-sabotage]")!
  const placeEl = overlay.querySelector<HTMLElement>("[data-my-place]")!
  const soundBtn = overlay.querySelector<HTMLButtonElement>("[data-my-sound]")!
  const actionBtn = overlay.querySelector<HTMLButtonElement>("[data-my-action]")!
  const reportBtn = overlay.querySelector<HTMLButtonElement>("[data-my-report]")!
  const bellBtn = overlay.querySelector<HTMLButtonElement>("[data-my-bell]")!
  const ventBtn = overlay.querySelector<HTMLButtonElement>("[data-my-vent]")!
  const sabBtn = overlay.querySelector<HTMLButtonElement>("[data-my-sab]")!

  // Three.js scene
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" })
  renderer.setPixelRatio(minigamePixelRatio())
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.08
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap

  const scene = new THREE.Scene()
  scene.background = new THREE.Color("#211a22")
  scene.fog = new THREE.FogExp2("#211a22", 0.011)

  const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 140)
  camera.position.set(0, 14, 10)

  const hemiLight = new THREE.HemisphereLight("#f0d4b2", "#3a2b34", 1.25)
  scene.add(hemiLight)
  const dirLight = new THREE.DirectionalLight("#ffe4be", 1.15)
  dirLight.position.set(10, 22, 14)
  dirLight.castShadow = true
  const shadowSize = minigameShadowMapSize()
  dirLight.shadow.mapSize.set(shadowSize, shadowSize)
  scene.add(dirLight)

  const cobbleTex = makeCobbleTexture()
  const groundMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(MAP_W * SCALE, MAP_H * SCALE),
    new THREE.MeshStandardMaterial({ map: cobbleTex, roughness: 0.88 }),
  )
  groundMesh.rotation.x = -Math.PI / 2
  groundMesh.receiveShadow = true
  scene.add(groundMesh)

  const brickTex = makeBrickTexture()
  const wallMat = new THREE.MeshStandardMaterial({ map: brickTex, roughness: 0.82 })
  for (const w of WALLS) {
    const h = w.label === "Fountain" ? 0.9 : 1.75
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w.w * SCALE, h, w.h * SCALE), wallMat)
    mesh.position.set(to3DX(w.x + w.w * 0.5), h * 0.5, to3DZ(w.y + w.h * 0.5))
    mesh.castShadow = true
    mesh.receiveShadow = true
    scene.add(mesh)
  }

  const lanternLights: THREE.PointLight[] = []
  for (const l of LANTERNS) {
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 10, 8),
      new THREE.MeshStandardMaterial({ color: "#e85a4f", emissive: "#ff6b3d", emissiveIntensity: 1.5 }),
    )
    bulb.position.set(to3DX(l.x), 3.1, to3DZ(l.y))
    scene.add(bulb)
    const pt = new THREE.PointLight("#ffab6b", 1.8, 11)
    pt.position.set(to3DX(l.x), 3.0, to3DZ(l.y))
    scene.add(pt)
    lanternLights.push(pt)
  }

  // Emergency Lantern Bell pedestal at alley centre
  const bellPedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.55, 0.9, 12),
    new THREE.MeshStandardMaterial({ color: "#5c4132", roughness: 0.65 }),
  )
  bellPedestal.position.set(to3DX(EMERGENCY_BELL_POS.x), 0.45, to3DZ(EMERGENCY_BELL_POS.y))
  scene.add(bellPedestal)
  const bellMesh = new THREE.Mesh(
    new THREE.ConeGeometry(0.28, 0.42, 12),
    new THREE.MeshStandardMaterial({ color: "#f4d06f", emissive: "#e8a832", emissiveIntensity: 0.9, metalness: 0.7, roughness: 0.28 }),
  )
  bellMesh.position.set(to3DX(EMERGENCY_BELL_POS.x), 1.12, to3DZ(EMERGENCY_BELL_POS.y))
  scene.add(bellMesh)

  // Task station glowing beacons
  const taskBeaconMap = new Map<string, THREE.Mesh>()
  for (const st of TASK_STATIONS) {
    const beacon = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.28),
      new THREE.MeshStandardMaterial({ color: st.colour, emissive: st.colour, emissiveIntensity: 1.6 }),
    )
    beacon.position.set(to3DX(st.x), 0.95, to3DZ(st.y))
    scene.add(beacon)
    taskBeaconMap.set(st.id, beacon)
  }

  // Alley shortcut (vent) grates
  const ventMeshMap = new Map<string, THREE.Mesh>()
  for (const v of VENT_NODES) {
    const grate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.44, 0.44, 0.06, 10),
      new THREE.MeshStandardMaterial({ color: "#2d5a46", emissive: "#28b473", emissiveIntensity: 0.3, metalness: 0.5, roughness: 0.4 }),
    )
    grate.position.set(to3DX(v.x), 0.04, to3DZ(v.y))
    scene.add(grate)
    ventMeshMap.set(v.id, grate)
  }

  const suspectRigs = new Map<string, SuspectRig>()
  const bodyMeshes = new Map<string, THREE.Group>()

  // State
  type Phase = "lobby" | "play" | "task" | "meeting" | "eject" | "reveal"
  let phase: Phase = "lobby"
  let isMultiplayer = false
  let timeLeft = ROUND_SECONDS
  let suspects: Suspect[] = []
  let bodies: BodyMarker[] = []
  let sabotageActive = false
  let meetingTimeLeft = MEETING_SECONDS
  let meetingReason = ""
  let meetingFeed: MeetingFeedLine[] = []
  let meetingVotes: Record<string, string> = {}
  let selectedQuickTarget = ""
  let activeTaskTaps = 0
  let finishSent = false
  let emergencyCallsLeft = 1
  let lastMoveSend = new ThrottledSender(180)
  let lastBotSync = new ThrottledSender(220)
  let closed = false
  let raf = 0
  let lastFrameMs = performance.now()
  let lastHudTick = 0

  const keys = new Set<string>()
  let touchStart: { id: number; x: number; y: number } | null = null
  let touchMove = { x: 0, y: 0 }
  let stickMove = { x: 0, y: 0 }

  function selfSuspect(): Suspect | undefined {
    return suspects.find((s) => s.id === selfIdentity.id) ?? suspects[0]
  }

  function clearRigsAndBodies(): void {
    for (const r of suspectRigs.values()) scene.remove(r.group)
    suspectRigs.clear()
    for (const b of bodyMeshes.values()) scene.remove(b)
    bodyMeshes.clear()
  }

  function ensureBodyMesh(b: BodyMarker): void {
    if (bodyMeshes.has(b.id)) return
    const g = new THREE.Group()
    const cloak = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.42, 0.24, 10),
      new THREE.MeshStandardMaterial({ color: b.colour, roughness: 0.7 }),
    )
    cloak.position.y = 0.12
    const marker = new THREE.Mesh(
      new THREE.ConeGeometry(0.14, 0.35, 8),
      new THREE.MeshStandardMaterial({ color: "#e85a4f", emissive: "#ff4838", emissiveIntensity: 1.4 }),
    )
    marker.position.y = 0.56
    g.add(cloak, marker)
    g.position.set(to3DX(b.x), 0, to3DZ(b.y))
    scene.add(g)
    bodyMeshes.set(b.id, g)
  }

  function taskProgress(): { done: number; total: number } {
    let done = 0
    let total = 0
    for (const s of suspects) {
      if (s.role !== "townsfolk") continue
      total += s.assignedTasks.length
      done += s.completedTasks.length
    }
    return { done, total }
  }

  function updateTaskHud(): void {
    const { done, total } = taskProgress()
    const pct = total > 0 ? Math.round((done / total) * 100) : 0
    taskBarEl.style.width = `${pct}%`
    taskPctEl.textContent = `${pct}%`
    sabotageBannerEl.style.display = sabotageActive ? "inline-flex" : "none"
    const mins = Math.floor(Math.max(0, timeLeft) / 60)
    const secs = Math.floor(Math.max(0, timeLeft) % 60)
    timerEl.textContent = `${mins}:${String(secs).padStart(2, "0")}`
    const me = selfSuspect()
    if (me) {
      const ghostSuffix = !me.alive ? " (Ghost)" : ""
      roleBadgeEl.textContent = me.role === "culprit" ? `Shadow Culprit${ghostSuffix}` : `Townsfolk${ghostSuffix}`
      roleBadgeEl.style.color = me.role === "culprit" ? "#e8998d" : "#7dcea0"
    }
  }

  function checkWinnerNow(broadcast = true): boolean {
    if (phase === "reveal" || phase === "lobby") return false
    const { done, total } = taskProgress()
    const res = checkAmongUsWinner(suspects, done, total, timeLeft)
    if (!res) return false
    if (broadcast && isMultiplayer) {
      lobby.client.send("mystery_finish", { winner: res.winner, reason: res.reason })
    }
    finishMatch(res.winner, res.reason)
    return true
  }

  function finishMatch(winner: AmongUsRole, reason: string): void {
    if (phase === "reveal" || finishSent) return
    finishSent = true
    phase = "reveal"
    taskModalEl.style.display = "none"
    meetingEl.style.display = "none"
    const me = selfSuspect()
    const playerWon = Boolean(me && me.role === winner)
    const streak = saveMysteryStreak(playerWon)
    tone(playerWon ? 523.25 : 155, 0.35, "triangle", 0.055)
    const culprits = suspects.filter((s) => s.role === "culprit").map((s) => s.name).join(", ")
    const title = winner === "townsfolk" ? "Townsfolk Save Chinatown!" : "Shadow Culprits Claim the Alley"

    revealEl.style.display = "flex"
    revealEl.innerHTML = `
      <div style="color:${playerWon ? "#7dcea0" : "#e8998d"};font-size:0.84rem;letter-spacing:0.08em;text-transform:uppercase;">
        ${playerWon ? "Victory!" : "Defeat"}
      </div>
      <h2 style="margin:0;font-family:Georgia,serif;font-size:1.65rem;color:#f3c87a;">${title}</h2>
      <div style="font-size:0.9rem;color:#d6c7b4;">${escapeHtml(reason)}</div>
      <div style="background:#261b1c;border:1px solid #593b35;border-radius:10px;padding:12px 18px;font-size:0.86rem;line-height:1.6;">
        <div>Shadow Culprit: <strong style="color:#e8998d;">${escapeHtml(culprits || "Unknown")}</strong></div>
        <div>Your Role: <strong>${me?.role === "culprit" ? "Shadow Culprit" : "Townsfolk"}</strong></div>
        <div>Win Streak: <strong style="color:#f3c87a;">${streak}</strong></div>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin-top:6px;">
        <button type="button" class="mg-btn accent" data-my-again style="min-height:44px;padding:8px 18px;">Play Again</button>
        <button type="button" class="mg-btn" data-my-exit style="min-height:44px;padding:8px 16px;">Leave Alley</button>
      </div>
    `
    revealEl.querySelector("[data-my-again]")?.addEventListener("click", () => {
      revealEl.style.display = "none"
      lobbyEl.style.display = "flex"
      phase = "lobby"
      if (isMultiplayer) lobby.open()
    })
    revealEl.querySelector("[data-my-exit]")?.addEventListener("click", () => {
      cleanup()
      onClose()
    })

    onFinish({
      winner: winner === "townsfolk" ? "innocents" : "culprit",
      playerWon,
      role: me?.role === "culprit" ? "culprit" : "innocent",
      wasHero: false,
      coins: me?.completedTasks.length ?? 0,
      streak,
    })
  }

  function startMatch(opts2: {
    multiplayer: boolean
    members: RoomMember[]
    seed: number
    forcedSelfRole?: AmongUsRole
    culpritCount?: number
  }): void {
    isMultiplayer = opts2.multiplayer
    timeLeft = ROUND_SECONDS
    sabotageActive = false
    bodies = []
    meetingVotes = {}
    meetingFeed = []
    finishSent = false
    emergencyCallsLeft = 1
    clearRigsAndBodies()
    taskModalEl.style.display = "none"
    meetingEl.style.display = "none"
    revealEl.style.display = "none"
    lobbyEl.style.display = "none"
    lobby.close()

    const roster: Array<{ id: string; name: string; colour: string; isRemote: boolean; isBot: boolean }> = []
    if (opts2.multiplayer && opts2.members.length > 0) {
      for (const m of opts2.members.slice(0, 8)) {
        roster.push({
          id: m.id,
          name: m.name,
          colour: m.colour,
          isRemote: m.id !== selfIdentity.id,
          isBot: false,
        })
      }
      if (!roster.some((r) => r.id === selfIdentity.id)) {
        roster.unshift({ id: selfIdentity.id, name: selfIdentity.name, colour: selfIdentity.colour, isRemote: false, isBot: false })
      }
    } else {
      roster.push({ id: selfIdentity.id, name: selfIdentity.name, colour: selfIdentity.colour, isRemote: false, isBot: false })
    }

    // Backfill with smart AI bots up to 6 suspects
    let botIdx = 0
    while (roster.length < 6 && botIdx < BOT_NAMES.length) {
      roster.push({
        id: `bot_${botIdx}`,
        name: BOT_NAMES[botIdx],
        colour: SUSPECT_COLOURS[(roster.length + 1) % SUSPECT_COLOURS.length],
        isRemote: false,
        isBot: true,
      })
      botIdx++
    }

    const assigned = assignAmongUsRoles(
      roster.map((r) => r.id),
      {
        seed: opts2.seed,
        culpritCount: opts2.culpritCount,
        forcedSelfId: opts2.multiplayer ? undefined : selfIdentity.id,
        forcedSelfRole: opts2.multiplayer ? undefined : opts2.forcedSelfRole,
      },
    )

    suspects = roster.map((r, i) => {
      const sp = SPAWNS[i % SPAWNS.length]
      const rig = createSuspectRig(r.colour, r.id === selfIdentity.id)
      rig.group.position.set(to3DX(sp.x), 0, to3DZ(sp.y))
      scene.add(rig.group)
      suspectRigs.set(r.id, rig)
      const wp = pickRandomWaypoint()
      return {
        id: r.id,
        name: r.name,
        colour: r.colour,
        isPlayer: r.id === selfIdentity.id,
        isRemote: r.isRemote,
        isBot: r.isBot,
        x: sp.x,
        y: sp.y,
        targetX: sp.x,
        targetY: sp.y,
        aim: 0,
        role: assigned.roles[r.id] ?? "townsfolk",
        alive: true,
        ejected: false,
        assignedTasks: assigned.tasksByPlayer[r.id] ?? [],
        completedTasks: [],
        cooldown: 8,
        sabotageCooldown: 10,
        aiTarget: wp,
        aiTaskId: null,
        aiPauseUntil: 0,
        aiKillReadyAt: performance.now() + 9000 + Math.random() * 5000,
      }
    })

    phase = "play"
    updateTaskHud()
    tone(392, 0.2, "triangle", 0.05)
  }

  function nearestActionableTask(me: Suspect): TaskStation | null {
    if (sabotageActive) {
      const fix = TASK_STATIONS.find((s) => s.id === SABOTAGE_FIX_STATION_ID)!
      if (Math.hypot(me.x - fix.x, me.y - fix.y) <= 68) return fix
    }
    if (me.role !== "townsfolk") return null
    for (const tid of me.assignedTasks) {
      if (me.completedTasks.includes(tid)) continue
      const st = TASK_STATIONS.find((s) => s.id === tid)
      if (st && Math.hypot(me.x - st.x, me.y - st.y) <= 68) return st
    }
    return null
  }

  function openTaskModal(st: TaskStation): void {
    activeTaskTaps = 0
    phase = "task"
    const needed = 3
    taskModalEl.style.display = "flex"
    const render = () => {
      const dots = Array.from({ length: needed }, (_, i) => {
        const done = i < activeTaskTaps
        return `<button type="button" class="mg-btn ${done ? "" : "accent"}" data-task-tap="${i}" ${done ? "disabled" : ""} style="min-width:74px;min-height:64px;font-size:1.3rem;">${done ? "✓" : i + 1}</button>`
      }).join("")
      taskModalEl.innerHTML = `
        <div style="width:min(420px,96%);display:flex;flex-direction:column;gap:12px;align-items:center;text-align:center;">
          <div style="color:${st.colour};font-size:0.78rem;letter-spacing:0.1em;text-transform:uppercase;">${escapeHtml(st.place)}</div>
          <h3 style="margin:0;font-family:Georgia,serif;font-size:1.4rem;color:#f7eedb;">${escapeHtml(st.title)}</h3>
          <p style="margin:0;font-size:0.86rem;color:#d6c7b4;">${escapeHtml(st.prompt)}</p>
          <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">${dots}</div>
          <div style="font-size:0.78rem;color:#a8b8c8;">${activeTaskTaps} / ${needed} complete</div>
          <button type="button" class="mg-btn" data-task-cancel>Close</button>
        </div>
      `
      taskModalEl.querySelectorAll<HTMLButtonElement>("[data-task-tap]").forEach((b) => {
        b.addEventListener("click", () => {
          activeTaskTaps++
          tone(440 + activeTaskTaps * 110, 0.12, "triangle", 0.045)
          if (activeTaskTaps >= needed) {
            completeTask(st.id)
          } else {
            render()
          }
        })
      })
      taskModalEl.querySelector("[data-task-cancel]")?.addEventListener("click", () => {
        taskModalEl.style.display = "none"
        phase = "play"
      })
    }
    render()
  }

  function completeTask(taskId: string): void {
    const me = selfSuspect()
    taskModalEl.style.display = "none"
    phase = "play"
    if (!me) return
    if (sabotageActive && taskId === SABOTAGE_FIX_STATION_ID) {
      sabotageActive = false
      if (isMultiplayer) lobby.client.send("mystery_sabotage", { active: false })
      tone(660, 0.25, "sine", 0.05)
      updateTaskHud()
      return
    }
    if (!me.completedTasks.includes(taskId) && me.assignedTasks.includes(taskId)) {
      me.completedTasks.push(taskId)
      if (isMultiplayer) lobby.client.send("mystery_task", { suspectId: me.id, taskId })
      tone(587.3, 0.2, "triangle", 0.05)
      updateTaskHud()
      checkWinnerNow(true)
    }
  }

  function nearestReportableBody(me: Suspect): BodyMarker | null {
    if (!me.alive) return null
    for (const b of bodies) {
      if (b.reported) continue
      if (Math.hypot(me.x - b.x, me.y - b.y) <= 78) return b
    }
    return null
  }

  function nearestVent(me: Suspect) {
    if (!me.alive || me.role !== "culprit") return null
    for (const v of VENT_NODES) {
      if (Math.hypot(me.x - v.x, me.y - v.y) <= 58) return v
    }
    return null
  }

  function triggerPrimaryAction(): void {
    if (phase !== "play") return
    const me = selfSuspect()
    if (!me) return
    const task = nearestActionableTask(me)
    if (task) {
      openTaskModal(task)
      return
    }
    if (me.role === "culprit" && me.alive && me.cooldown <= 0) {
      let best: Suspect | null = null
      let bestD = 56
      for (const s of suspects) {
        if (!s.alive || s.id === me.id || s.role === "culprit") continue
        const d = Math.hypot(s.x - me.x, s.y - me.y)
        if (d < bestD && hasLineOfSight(me.x, me.y, s.x, s.y)) {
          bestD = d
          best = s
        }
      }
      if (best) {
        tagSuspect(best.id, me.id, true)
      }
    }
  }

  function tagSuspect(targetId: string, byId: string, broadcast: boolean): void {
    const target = suspects.find((s) => s.id === targetId)
    const killer = suspects.find((s) => s.id === byId)
    if (!target || !target.alive) return
    target.alive = false
    if (killer) killer.cooldown = TAG_COOLDOWN_SEC
    const marker: BodyMarker = { id: target.id, name: target.name, colour: target.colour, x: target.x, y: target.y, reported: false }
    if (!bodies.some((b) => b.id === marker.id)) {
      bodies.push(marker)
      ensureBodyMesh(marker)
    }
    if (broadcast && isMultiplayer) {
      lobby.client.send("mystery_tag", { targetId, byId, x: target.x, y: target.y })
    }
    tone(145, 0.28, "sawtooth", 0.05)
    checkWinnerNow(true)
  }

  function startMeeting(reason: string, callerId: string, broadcast: boolean): void {
    if (phase === "meeting" || phase === "reveal" || phase === "lobby") return
    phase = "meeting"
    taskModalEl.style.display = "none"
    meetingTimeLeft = MEETING_SECONDS
    meetingReason = reason
    meetingVotes = {}
    meetingFeed = [{ sender: "Lantern Bell", colour: "#f4d06f", text: reason }]
    for (const b of bodies) b.reported = true
    for (const bm of bodyMeshes.values()) scene.remove(bm)
    bodyMeshes.clear()
    bodies = []
    sabotageActive = false

    // Reset living suspects around the central Lantern Bell
    suspects.forEach((s, i) => {
      const sp = SPAWNS[i % SPAWNS.length]
      s.x = sp.x
      s.y = sp.y
      s.targetX = sp.x
      s.targetY = sp.y
    })

    if (broadcast && isMultiplayer) {
      lobby.client.send("mystery_meeting", { reason, callerId })
    }
    tone(523.25, 0.4, "triangle", 0.06)

    // Schedule AI bot votes in solo or host multiplayer
    if (!isMultiplayer || lobby.isHost()) {
      for (const bot of suspects) {
        if (!bot.isBot || !bot.alive) continue
        const delay = 2200 + Math.random() * 4800
        window.setTimeout(() => {
          if (phase !== "meeting" || !bot.alive || meetingVotes[bot.id]) return
          const living = suspects.filter((s) => s.alive && s.id !== bot.id)
          const choice =
            Math.random() < 0.38 || !living.length
              ? "skip"
              : living[Math.floor(Math.random() * living.length)].id
          castVote(bot.id, choice, true)
        }, delay)
      }
    }

    renderMeeting()
  }

  function castVote(voterId: string, targetId: string, broadcast: boolean): void {
    const voter = suspects.find((s) => s.id === voterId)
    if (!voter || !voter.alive || meetingVotes[voterId]) return
    meetingVotes[voterId] = targetId
    if (broadcast && isMultiplayer) {
      lobby.client.send("mystery_vote", { voterId, targetId })
    }
    const livingIds = suspects.filter((s) => s.alive).map((s) => s.id)
    if (livingIds.every((id) => Boolean(meetingVotes[id]))) {
      if (!isMultiplayer || lobby.isHost()) {
        concludeMeeting(true)
      }
    } else if (phase === "meeting") {
      renderMeeting()
    }
  }

  function concludeMeeting(broadcast: boolean): void {
    if (phase !== "meeting") return
    const livingIds = suspects.filter((s) => s.alive).map((s) => s.id)
    const tally = tallyMeetingVotes(livingIds, meetingVotes)
    if (broadcast && isMultiplayer) {
      lobby.client.send("mystery_meeting_end", tally)
    }
    applyMeetingResult(tally)
  }

  function applyMeetingResult(tally: ReturnType<typeof tallyMeetingVotes>): void {
    phase = "eject"
    let line = "No one was ejected (Skipped)."
    if (tally.tied) line = "Tie vote! Nobody left Fan Tan Alley."
    if (tally.ejectedId) {
      const target = suspects.find((s) => s.id === tally.ejectedId)
      if (target) {
        target.alive = false
        target.ejected = true
        line = `${target.name} was ${target.role === "culprit" ? "a Shadow Culprit!" : "innocent Townsfolk."}`
      }
    }
    meetingEl.style.display = "flex"
    meetingEl.innerHTML = `
      <div style="text-align:center;display:flex;flex-direction:column;gap:10px;align-items:center;">
        <div style="color:#f4d06f;font-size:0.78rem;letter-spacing:0.1em;text-transform:uppercase;">Lantern Bell Verdict</div>
        <h2 style="margin:0;font-family:Georgia,serif;font-size:1.55rem;color:#f7eedb;">${escapeHtml(line)}</h2>
      </div>
    `
    window.setTimeout(() => {
      if (closed || phase !== "eject") return
      meetingEl.style.display = "none"
      phase = "play"
      if (!checkWinnerNow(true)) updateTaskHud()
    }, 3200)
  }

  function renderMeeting(): void {
    const me = selfSuspect()
    const myVote = me ? meetingVotes[me.id] : undefined
    const canVote = Boolean(me && me.alive && !myVote)
    const voteCards = suspects
      .map((s) => {
        const voted = Boolean(meetingVotes[s.id])
        const status = !s.alive ? (s.ejected ? "Ejected" : "Out") : voted ? "Voted" : "Thinking..."
        return `
          <button type="button" class="mg-btn" data-vote="${escapeHtml(s.id)}" ${!canVote || !s.alive ? "disabled" : ""}
            style="justify-content:space-between;min-height:42px;padding:6px 10px;opacity:${s.alive ? "1" : "0.45"};width:100%;text-align:left;">
            <span style="display:flex;align-items:center;gap:6px;">
              <span style="width:10px;height:10px;border-radius:999px;background:${escapeHtml(s.colour)};display:inline-block;"></span>
              <strong>${escapeHtml(s.name)}</strong>
            </span>
            <span style="font-size:0.74rem;color:${voted ? "#7dcea0" : "#b8a898"};">${status}</span>
          </button>
        `
      })
      .join("")

    const feedHtml = meetingFeed
      .slice(-4)
      .map(
        (f) =>
          `<div style="font-size:0.78rem;text-align:left;padding:3px 6px;border-left:2px solid ${escapeHtml(f.colour)};"><strong>${escapeHtml(f.sender)}:</strong> ${escapeHtml(f.text)}</div>`,
      )
      .join("")

    const targetOptions = suspects
      .map(
        (s) =>
          `<option value="${escapeHtml(s.name)}" ${selectedQuickTarget === s.name ? "selected" : ""}>${escapeHtml(s.name)}</option>`,
      )
      .join("")

    const qcHtml = QUICK_CHAT_TEMPLATES.map(
      (t) => `<button type="button" class="mg-btn" data-qc="${t.id}" style="min-height:30px;padding:4px 8px;font-size:0.72rem;">${escapeHtml(t.label)}</button>`,
    ).join("")

    meetingEl.style.display = "flex"
    meetingEl.innerHTML = `
      <div style="width:min(600px,98%);max-height:92%;overflow:auto;display:flex;flex-direction:column;gap:8px;align-items:stretch;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <strong style="font-family:Georgia,serif;font-size:1.15rem;color:#f4d06f;">Lantern Bell Meeting</strong>
          <span class="mg-pill" data-my-m-timer>${Math.ceil(meetingTimeLeft)}s</span>
        </div>
        <div style="font-size:0.78rem;color:#d6c7b4;text-align:left;">${escapeHtml(meetingReason)}</div>
        <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;">${voteCards}</div>
        <div style="display:flex;gap:8px;justify-content:center;align-items:center;flex-wrap:wrap;">
          <button type="button" class="mg-btn accent" data-vote="skip" ${!canVote ? "disabled" : ""} style="min-height:40px;padding:6px 18px;">Skip Vote</button>
          <select data-qc-target style="min-height:34px;border-radius:8px;background:#1a1d26;color:#f7eedb;border:1px solid rgba(240,215,138,0.4);padding:2px 8px;font-size:0.78rem;">
            ${targetOptions}
          </select>
        </div>
        <div style="display:flex;gap:5px;flex-wrap:wrap;justify-content:center;">${qcHtml}</div>
        <div style="display:flex;flex-direction:column;gap:3px;background:rgba(14,12,18,0.75);border-radius:8px;padding:6px;">${feedHtml}</div>
      </div>
    `
    meetingEl.querySelectorAll<HTMLButtonElement>("[data-vote]").forEach((b) => {
      b.addEventListener("click", () => {
        const target = b.dataset.vote
        if (target && me) castVote(me.id, target, true)
      })
    })
    const targetSel = meetingEl.querySelector<HTMLSelectElement>("[data-qc-target]")
    if (targetSel) {
      if (!selectedQuickTarget) selectedQuickTarget = targetSel.value
      targetSel.addEventListener("change", () => {
        selectedQuickTarget = targetSel.value
      })
    }
    meetingEl.querySelectorAll<HTMLButtonElement>("[data-qc]").forEach((b) => {
      b.addEventListener("click", () => {
        const tid = b.dataset.qc!
        const place = me ? nearestPlaceName(me.x, me.y) : "Fan Tan Alley"
        const text = formatQuickChat(tid, selectedQuickTarget, place)
        if (!text || !me) return
        meetingFeed.push({ sender: me.name, colour: me.colour, text })
        if (isMultiplayer) lobby.client.send("mystery_qc", { sender: me.name, colour: me.colour, text })
        renderMeeting()
      })
    })
  }

  // Mount unified Supabase Realtime lobby
  const lobby = mountMinigameMultiplayerUi({
    overlay,
    stageEl,
    topbarGroup,
    gameId: "mystery",
    gameTitle: "Fan Tan Mystery",
    identity: selfIdentity,
    defaultCode: coopSession?.code,
    startLabel: "Start Round (All)",
    description: "2 to 8 players on Public Victoria or a 4-letter private room code. Bots fill up to 6 suspects automatically.",
    onStartMatch: ({ members }) => {
      const seed = Math.floor(Math.random() * 1_000_000) + 1
      lobby.client.send("match_start", { seed, members })
      startMatch({ multiplayer: true, members, seed })
    },
    onSolo: () => {
      if (phase === "lobby") lobbyEl.style.display = "flex"
    },
    onMessage: (env) => {
      const p = (env.payload ?? {}) as Record<string, unknown>
      if (env.type === "match_start") {
        const seed = Number(p.seed) || 1
        const mems = Array.isArray(p.members) ? (p.members as RoomMember[]) : lobby.getMembers()
        startMatch({ multiplayer: true, members: mems, seed })
      } else if (env.type === "mystery_pos") {
        const s = suspects.find((item) => item.id === String(p.id))
        if (s && !s.isPlayer) {
          s.targetX = Number(p.x) || s.x
          s.targetY = Number(p.y) || s.y
        }
      } else if (env.type === "mystery_bots") {
        const list = Array.isArray(p.bots) ? (p.bots as Array<{ id: string; x: number; y: number }>) : []
        for (const b of list) {
          const s = suspects.find((item) => item.id === b.id && item.isBot)
          if (s) {
            s.targetX = b.x
            s.targetY = b.y
          }
        }
      } else if (env.type === "mystery_task") {
        const s = suspects.find((item) => item.id === String(p.suspectId))
        const tid = String(p.taskId ?? "")
        if (s && !s.completedTasks.includes(tid)) {
          s.completedTasks.push(tid)
          updateTaskHud()
          checkWinnerNow(false)
        }
      } else if (env.type === "mystery_tag") {
        tagSuspect(String(p.targetId), String(p.byId), false)
      } else if (env.type === "mystery_sabotage") {
        sabotageActive = Boolean(p.active)
        updateTaskHud()
      } else if (env.type === "mystery_meeting") {
        startMeeting(String(p.reason ?? "Emergency meeting!"), String(p.callerId ?? ""), false)
      } else if (env.type === "mystery_qc") {
        meetingFeed.push({
          sender: String(p.sender ?? "Player"),
          colour: String(p.colour ?? "#f4d06f"),
          text: String(p.text ?? ""),
        })
        if (phase === "meeting") renderMeeting()
      } else if (env.type === "mystery_vote") {
        castVote(String(p.voterId), String(p.targetId), false)
      } else if (env.type === "mystery_meeting_end") {
        applyMeetingResult(p as unknown as ReturnType<typeof tallyMeetingVotes>)
      } else if (env.type === "mystery_finish") {
        finishMatch(p.winner === "culprit" ? "culprit" : "townsfolk", String(p.reason ?? ""))
      }
    },
  })

  overlay.querySelectorAll<HTMLButtonElement>("[data-my-solo]").forEach((b) => {
    b.addEventListener("click", () => {
      const role = b.dataset.mySolo === "culprit" ? "culprit" : "townsfolk"
      startMatch({
        multiplayer: false,
        members: [],
        seed: Math.floor(Math.random() * 1_000_000) + 1,
        forcedSelfRole: role,
      })
    })
  })
  overlay.querySelector("[data-my-open-mp]")?.addEventListener("click", () => {
    lobbyEl.style.display = "none"
    lobby.open()
  })

  actionBtn.addEventListener("click", triggerPrimaryAction)
  reportBtn.addEventListener("click", () => {
    const me = selfSuspect()
    if (!me || phase !== "play") return
    const body = nearestReportableBody(me)
    if (body) startMeeting(`${me.name} found ${body.name}'s cloak near ${nearestPlaceName(body.x, body.y)}!`, me.id, true)
  })
  bellBtn.addEventListener("click", () => {
    const me = selfSuspect()
    if (!me || !me.alive || emergencyCallsLeft <= 0 || phase !== "play") return
    emergencyCallsLeft--
    startMeeting(`${me.name} rang the Emergency Lantern Bell!`, me.id, true)
  })
  ventBtn.addEventListener("click", () => {
    const me = selfSuspect()
    if (!me || phase !== "play") return
    const cur = nearestVent(me)
    const next = cur ? nextVentNode(cur.id) : null
    if (next) {
      me.x = next.x
      me.y = next.y
      me.targetX = next.x
      me.targetY = next.y
      tone(220, 0.16, "triangle", 0.04)
      if (isMultiplayer) lobby.client.send("mystery_pos", { id: me.id, x: me.x, y: me.y })
    }
  })
  sabBtn.addEventListener("click", () => {
    const me = selfSuspect()
    if (!me || me.role !== "culprit" || !me.alive || me.sabotageCooldown > 0 || sabotageActive || phase !== "play") return
    sabotageActive = true
    me.sabotageCooldown = SABOTAGE_COOLDOWN_SEC
    if (isMultiplayer) lobby.client.send("mystery_sabotage", { active: true })
    tone(110, 0.35, "sawtooth", 0.05)
    updateTaskHud()
  })
  soundBtn.addEventListener("click", () => {
    muted = !muted
    soundBtn.textContent = muted ? "Sound: Off" : "Sound: On"
  })

  const onKeyDown = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase()
    if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) {
      keys.add(k)
    } else if (k === "e") {
      triggerPrimaryAction()
    } else if (k === "r") {
      reportBtn.click()
    } else if (k === " ") {
      if (phase === "play") {
        if (!bellBtn.disabled && bellBtn.style.display !== "none") bellBtn.click()
        else triggerPrimaryAction()
      }
    } else if (k === "escape") {
      cleanup()
      onClose()
    }
  }
  const onKeyUp = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase())
  window.addEventListener("keydown", onKeyDown)
  window.addEventListener("keyup", onKeyUp)

  canvas.addEventListener(
    "touchstart",
    (ev) => {
      const t = ev.changedTouches[0]
      if (t) touchStart = { id: t.identifier, x: t.clientX, y: t.clientY }
    },
    { passive: true },
  )
  canvas.addEventListener(
    "touchmove",
    (ev) => {
      if (!touchStart) return
      const t = Array.from(ev.changedTouches).find((item) => item.identifier === touchStart?.id)
      if (!t) return
      const dx = t.clientX - touchStart.x
      const dy = t.clientY - touchStart.y
      const mag = Math.hypot(dx, dy)
      touchMove = mag > 8 ? { x: dx / Math.max(24, mag), y: dy / Math.max(24, mag) } : { x: 0, y: 0 }
    },
    { passive: true },
  )
  canvas.addEventListener("touchend", () => {
    touchStart = null
    touchMove = { x: 0, y: 0 }
  })

  const unbindStick = bindMinigameJoystick(
    overlay.querySelector("[data-my-stick]")!,
    (vec) => {
      stickMove = vec
    },
    { axis: "both" },
  )

  const closeBtn = overlay.querySelector("[data-my-close]")!
  const onLeaveClick = () => {
    cleanup()
    onClose()
  }
  closeBtn.addEventListener("click", onLeaveClick)

  function resize(): void {
    const w = Math.max(1, stageEl.clientWidth)
    const h = Math.max(1, stageEl.clientHeight)
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  window.addEventListener("resize", resize)
  resize()

  function stepBots(dt: number, now: number): void {
    const authority = !isMultiplayer || lobby.isHost()
    if (!authority) return
    for (const bot of suspects) {
      if (!bot.isBot) continue
      if (!bot.alive) continue
      if (now < bot.aiPauseUntil) continue
      const dx = bot.aiTarget.x - bot.x
      const dy = bot.aiTarget.y - bot.y
      const dist = Math.hypot(dx, dy)
      if (dist < 16) {
        if (bot.aiTaskId && bot.role === "townsfolk" && !bot.completedTasks.includes(bot.aiTaskId)) {
          bot.completedTasks.push(bot.aiTaskId)
          if (isMultiplayer) lobby.client.send("mystery_task", { suspectId: bot.id, taskId: bot.aiTaskId })
          bot.aiTaskId = null
          checkWinnerNow(true)
        }
        bot.aiPauseUntil = now + 1500 + Math.random() * 2000
        if (bot.role === "townsfolk") {
          const pending = bot.assignedTasks.find((t) => !bot.completedTasks.includes(t))
          const st = pending ? TASK_STATIONS.find((s) => s.id === pending) : null
          if (st) {
            bot.aiTarget = { x: st.x, y: st.y }
            bot.aiTaskId = st.id
          } else {
            bot.aiTarget = pickRandomWaypoint()
          }
        } else {
          bot.aiTarget = pickRandomWaypoint()
        }
      } else {
        const sp = 112
        moveWithWalls(bot, (dx / dist) * sp * dt, (dy / dist) * sp * dt, 13)
      }

      // AI Townsfolk reports nearby body
      if (bot.role === "townsfolk") {
        const body = bodies.find((b) => !b.reported && Math.hypot(b.x - bot.x, b.y - bot.y) < 52)
        if (body) {
          startMeeting(`${bot.name} reported ${body.name}'s cloak near ${nearestPlaceName(body.x, body.y)}!`, bot.id, true)
          return
        }
      }

      // AI Culprit opportunistically tags an isolated suspect
      if (bot.role === "culprit" && now >= bot.aiKillReadyAt) {
        const targets = suspects.filter(
          (s) => s.alive && s.id !== bot.id && s.role !== "culprit" && Math.hypot(s.x - bot.x, s.y - bot.y) < 46,
        )
        if (targets.length === 1) {
          bot.aiKillReadyAt = now + TAG_COOLDOWN_SEC * 1000
          tagSuspect(targets[0].id, bot.id, true)
          return
        }
      }
    }

    if (isMultiplayer && lastBotSync.canSend(now)) {
      const bots = suspects
        .filter((s) => s.isBot)
        .map((s) => ({ id: s.id, x: Math.round(s.x), y: Math.round(s.y) }))
      if (bots.length) lobby.client.send("mystery_bots", { bots })
    }
  }

  function renderMinimap(): void {
    const sx = miniCanvas.width / MAP_W
    const sy = miniCanvas.height / MAP_H
    miniCtx.fillStyle = "rgba(18,14,18,0.9)"
    miniCtx.fillRect(0, 0, miniCanvas.width, miniCanvas.height)
    miniCtx.fillStyle = "#5c342e"
    for (const w of WALLS) {
      miniCtx.fillRect(w.x * sx, w.y * sy, Math.max(1, w.w * sx), Math.max(1, w.h * sy))
    }
    const me = selfSuspect()
    if (me) {
      for (const st of TASK_STATIONS) {
        const isFix = sabotageActive && st.id === SABOTAGE_FIX_STATION_ID
        const isMine = me.role === "townsfolk" && me.assignedTasks.includes(st.id) && !me.completedTasks.includes(st.id)
        if (!isFix && !isMine) continue
        miniCtx.fillStyle = isFix ? "#ff5252" : "#f4d06f"
        miniCtx.beginPath()
        miniCtx.arc(st.x * sx, st.y * sy, isFix ? 4.5 : 3.5, 0, Math.PI * 2)
        miniCtx.fill()
      }
      miniCtx.fillStyle = me.colour
      miniCtx.beginPath()
      miniCtx.arc(me.x * sx, me.y * sy, 3.8, 0, Math.PI * 2)
      miniCtx.fill()
    }
    // Bell
    miniCtx.fillStyle = "#fff0a0"
    miniCtx.fillRect(EMERGENCY_BELL_POS.x * sx - 2, EMERGENCY_BELL_POS.y * sy - 2, 4, 4)
  }

  function loop(now: number): void {
    if (closed) return
    const dt = Math.min(0.05, (now - lastFrameMs) / 1000)
    lastFrameMs = now
    const me = selfSuspect()

    if (phase === "play" && me) {
      timeLeft = Math.max(0, timeLeft - dt)
      if (me.cooldown > 0) me.cooldown = Math.max(0, me.cooldown - dt)
      if (me.sabotageCooldown > 0) me.sabotageCooldown = Math.max(0, me.sabotageCooldown - dt)

      let ix = touchMove.x + stickMove.x
      let iy = touchMove.y + stickMove.y
      if (keys.has("a") || keys.has("arrowleft")) ix -= 1
      if (keys.has("d") || keys.has("arrowright")) ix += 1
      if (keys.has("w") || keys.has("arrowup")) iy -= 1
      if (keys.has("s") || keys.has("arrowdown")) iy += 1
      const len = Math.hypot(ix, iy)
      if (len > 0.05) {
        const speed = me.alive ? 168 : 210
        const nx = (ix / Math.max(1, len)) * speed * dt
        const ny = (iy / Math.max(1, len)) * speed * dt
        moveWithWalls(me, nx, ny, me.alive ? 13 : 6)
        me.aim = Math.atan2(ny, nx)
        if (isMultiplayer && lastMoveSend.canSend(now)) {
          lobby.client.send("mystery_pos", { id: me.id, x: Math.round(me.x), y: Math.round(me.y) })
        }
      }

      stepBots(dt, now)

      // Contextual buttons
      const task = nearestActionableTask(me)
      const body = nearestReportableBody(me)
      const vent = nearestVent(me)
      const nearBell = me.alive && emergencyCallsLeft > 0 && Math.hypot(me.x - EMERGENCY_BELL_POS.x, me.y - EMERGENCY_BELL_POS.y) <= 72
      reportBtn.style.display = body ? "inline-flex" : "none"
      bellBtn.style.display = nearBell ? "inline-flex" : "none"
      ventBtn.style.display = vent ? "inline-flex" : "none"
      sabBtn.style.display = me.role === "culprit" && me.alive ? "inline-flex" : "none"
      sabBtn.textContent = me.sabotageCooldown > 0 ? `Blackout (${Math.ceil(me.sabotageCooldown)}s)` : "Blackout"
      sabBtn.disabled = me.sabotageCooldown > 0 || sabotageActive

      if (task) {
        actionBtn.textContent = sabotageActive && task.id === SABOTAGE_FIX_STATION_ID ? "Fix!" : "Task"
        actionBtn.disabled = false
      } else if (me.role === "culprit" && me.alive) {
        actionBtn.textContent = me.cooldown > 0 ? `Tag (${Math.ceil(me.cooldown)}s)` : "Shadow Tag"
        actionBtn.disabled = me.cooldown > 0
      } else {
        actionBtn.textContent = "Use"
        actionBtn.disabled = true
      }

      if (now - lastHudTick >= 250) {
        lastHudTick = now
        placeEl.textContent = nearestPlaceName(me.x, me.y)
        updateTaskHud()
        checkWinnerNow(true)
      }
    } else if (phase === "meeting") {
      meetingTimeLeft = Math.max(0, meetingTimeLeft - dt)
      const mt = meetingEl.querySelector("[data-my-m-timer]")
      if (mt) mt.textContent = `${Math.ceil(meetingTimeLeft)}s`
      if (meetingTimeLeft <= 0 && (!isMultiplayer || lobby.isHost())) {
        concludeMeeting(true)
      }
    }

    // Smooth remote / bot positions & ghost visibility
    const fogTarget = sabotageActive && me?.role !== "culprit" && me?.alive ? 0.068 : 0.011
    ;(scene.fog as THREE.FogExp2).density += (fogTarget - (scene.fog as THREE.FogExp2).density) * (1 - Math.exp(-dt * 5))
    hemiLight.intensity = sabotageActive && me?.role !== "culprit" && me?.alive ? 0.24 : 1.25
    for (const pt of lanternLights) {
      pt.intensity = sabotageActive && me?.role !== "culprit" && me?.alive ? 0.35 : 2.2
    }

    for (const s of suspects) {
      if (!s.isPlayer && (s.isRemote || (s.isBot && isMultiplayer && !lobby.isHost()))) {
        s.x += (s.targetX - s.x) * (1 - Math.exp(-dt * 8))
        s.y += (s.targetY - s.y) * (1 - Math.exp(-dt * 8))
      }
      const rig = suspectRigs.get(s.id)
      if (!rig) continue
      rig.group.position.set(to3DX(s.x), s.alive ? 0 : 0.25, to3DZ(s.y))
      const ghostVisible = !s.alive && (!me || !me.alive)
      rig.group.visible = s.alive || ghostVisible
      const alpha = s.alive ? 1 : 0.42
      for (const m of rig.mats) m.opacity = alpha
      rig.ringMat.opacity = s.isPlayer ? 0.55 : s.alive ? 0.32 : 0.14
    }

    // Animate task beacons
    const pulse = 0.95 + Math.sin(now * 0.005) * 0.16
    for (const st of TASK_STATIONS) {
      const m = taskBeaconMap.get(st.id)
      if (!m) continue
      const isFix = sabotageActive && st.id === SABOTAGE_FIX_STATION_ID
      const isMine = Boolean(me && me.role === "townsfolk" && me.assignedTasks.includes(st.id) && !me.completedTasks.includes(st.id))
      m.visible = isFix || isMine
      m.position.y = pulse
      m.rotation.y += dt * 1.8
    }
    for (const v of VENT_NODES) {
      const m = ventMeshMap.get(v.id)
      if (!m) continue
      const mat = m.material as THREE.MeshStandardMaterial
      mat.emissiveIntensity = me?.role === "culprit" ? 0.9 + Math.sin(now * 0.004) * 0.35 : 0.08
    }

    if (me) {
      const tx = to3DX(me.x)
      const tz = to3DZ(me.y)
      camera.position.lerp(new THREE.Vector3(tx, 13.5, tz + 6.4), 1 - Math.exp(-dt * 8))
      camera.lookAt(tx, 0.3, tz)
    }
    renderer.render(scene, camera)
    renderMinimap()
    raf = requestAnimationFrame(loop)
  }

  function cleanup(): void {
    if (closed) return
    closed = true
    cancelAnimationFrame(raf)
    unbindStick()
    window.removeEventListener("keydown", onKeyDown)
    window.removeEventListener("keyup", onKeyUp)
    window.removeEventListener("resize", resize)
    closeBtn.removeEventListener("click", onLeaveClick)
    lobby.dispose()
    disposeThreeScene(scene, renderer)
    unmountMinigameOverlay(overlay)
  }

  raf = requestAnimationFrame(loop)
  return cleanup
}
