import * as THREE from "three"
import {
  bindHoldButton,
  minigamePixelRatio,
  minigameShadowMapSize,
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
import {
  createClimberState,
  generateCarillonTower,
  sortTsunamiStandings,
  stepClimberPhysics,
  stepPlatforms,
  SUMMIT_Y,
  TOWER_RADIUS,
  tsunamiHeightAt,
  type CarillonPlatform,
  type ClimberState,
  type TsunamiStanding,
} from "./carillonLogic"
import type { PartySession } from "../game/party"

export interface CarillonTsunamiResult {
  finished: boolean
  maxHeightM: number
  timeSec: number
  place: number
  totalClimbers: number
}

const BEST_KEY = "lantern-days-carillon-tsunami-v1"
const BELL_SCALE = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5]
const AI_NAMES = ["Rowan", "Noor", "Keira", "Walter", "June"]
const AI_COLOURS = ["#7ec8e3", "#e8998d", "#9ad1a6", "#c6a8e8", "#f2a65a"]

export function loadCarillonBest(): number {
  try {
    return Math.max(0, Number(localStorage.getItem(BEST_KEY) ?? "0") || 0)
  } catch {
    return 0
  }
}

function saveCarillonBest(heightM: number): number {
  const best = Math.max(loadCarillonBest(), Math.round(heightM * 10) / 10)
  try {
    localStorage.setItem(BEST_KEY, String(best))
  } catch {
    /* ignore */
  }
  return best
}

function makeWaterTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas")
  c.width = 256
  c.height = 256
  const g = c.getContext("2d")!
  g.fillStyle = "#165c78"
  g.fillRect(0, 0, 256, 256)
  for (let y = 0; y < 256; y += 24) {
    g.fillStyle = y % 48 === 0 ? "rgba(180,235,250,0.28)" : "rgba(40,145,175,0.35)"
    g.fillRect(0, y, 256, 10)
  }
  for (let i = 0; i < 40; i++) {
    g.fillStyle = "rgba(235,250,255,0.32)"
    g.beginPath()
    g.arc((i * 73) % 256, (i * 41) % 256, 4 + (i % 6), 0, Math.PI * 2)
    g.fill()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  ;(tex as unknown as { repeat: { set(x: number, y: number): void } }).repeat.set(4, 4)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function createClimberMesh(colour: string, isSelf: boolean): THREE.Group {
  const g = new THREE.Group()
  const coat = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.45 })
  const skin = new THREE.MeshStandardMaterial({ color: "#e8be9e", roughness: 0.65 })
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.72, 10), coat)
  body.position.y = 0.42
  body.castShadow = true
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), skin)
  head.position.y = 0.96
  head.castShadow = true
  const halo = new THREE.Mesh(
    new THREE.CircleGeometry(0.4, 14),
    new THREE.MeshBasicMaterial({ color: isSelf ? "#f4d06f" : colour, side: THREE.DoubleSide, transparent: true, opacity: isSelf ? 0.55 : 0.35 }),
  )
  halo.rotation.x = -Math.PI / 2
  halo.position.y = 0.04
  g.add(body, head, halo)
  return g
}

function disposeThree(scene: THREE.Scene, renderer: THREE.WebGLRenderer): void {
  scene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const m = obj as unknown as {
        geometry?: { dispose?: () => void }
        material?: THREE.Material | THREE.Material[]
      }
      m.geometry?.dispose?.()
      const mats = Array.isArray(m.material) ? m.material : [m.material]
      for (const mat of mats) {
        if (!mat) continue
        for (const val of Object.values(mat)) {
          if (val && typeof val === "object" && "isTexture" in val) {
            ;(val as { dispose?: () => void }).dispose?.()
          }
        }
        ;(mat as unknown as { dispose?: () => void }).dispose?.()
      }
    }
  })
  ;(renderer as unknown as { dispose?: () => void }).dispose?.()
}

export function openCarillonTsunamiOverlay(
  _host: HTMLElement,
  onFinish: (result: CarillonTsunamiResult) => void,
  onClose: () => void,
  coopSession: PartySession | null = null,
  playerIdentity?: MinigamePlayerIdentity,
): () => void {
  const selfIdentity = playerIdentity ?? fallbackMinigameIdentity("Climber", "#f4d06f")
  let muted = false
  let audioCtx: AudioContext | null = null

  function tone(freq: number, dur = 0.25, type: OscillatorType = "sine", vol = 0.05): void {
    if (muted) return
    try {
      audioCtx ??= new AudioContext()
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
      /* ignore audio */
    }
  }

  const overlay = mountMinigameOverlay("carillon-overlay", "Carillon Tsunami Climb")
  overlay.innerHTML = `
    <div class="mg-stage">
      <canvas data-ct-canvas></canvas>
      <div class="mg-topbar">
        <div class="mg-topbar-row">
          <div class="mg-title-wrap">
            <div class="mg-title">Carillon Tsunami Climb</div>
            <div class="mg-subtitle">Netherlands Carillon Tower · Race the Rising Wave to 30 m</div>
          </div>
          <div class="mg-topbar-group" data-ct-topbar>
            <button type="button" class="mg-btn" data-ct-mute>Sound: On</button>
            <button type="button" class="mg-btn" data-ct-close>Leave</button>
          </div>
        </div>
        <div class="mg-hud-row">
          <span class="mg-pill">Height <strong data-ct-height>0.4 m</strong> / 30 m</span>
          <span class="mg-pill">Wave <strong data-ct-wave>-1.2 m</strong></span>
          <span class="mg-pill">Best <strong data-ct-best>${loadCarillonBest().toFixed(1)} m</strong></span>
          <span class="mg-pill" data-ct-status style="color:#7dcea0;">Ready</span>
        </div>
      </div>
      <div class="mg-leaderboard" data-ct-board style="display:none;"></div>
      <div data-ct-countdown style="position:absolute;inset:0;z-index:12;display:none;align-items:center;justify-content:center;pointer-events:none;font-size:3.2rem;font-weight:800;color:#7de3ff;text-shadow:0 4px 24px rgba(0,0,0,0.85);"></div>
      <div class="mg-controls">
        <div class="mg-pad-group">
          <button type="button" class="mg-pad" data-ct-left aria-label="Move counter-clockwise">◀</button>
          <button type="button" class="mg-pad" data-ct-right aria-label="Move clockwise">▶</button>
        </div>
        <div class="mg-pad-group">
          <button type="button" class="mg-pad primary" data-ct-jump aria-label="Jump or double-jump">JUMP</button>
        </div>
      </div>
      <div class="mg-modal" data-ct-lobby>
        <div style="color:#7de3ff;font-size:0.78rem;letter-spacing:0.1em;text-transform:uppercase;">Inner Harbour · Vertical Race</div>
        <h2 style="margin:0;font-family:Georgia,serif;font-size:1.55rem;color:#f7eedb;">Carillon Tsunami Climb</h2>
        <p style="margin:0;max-width:500px;font-size:0.86rem;color:#d6c7b4;line-height:1.45;">
          Spiral up the white fluted Netherlands Carillon Tower ahead of a surging Salish Sea tsunami! Bounce off brass bell beams, dodge crumbling timber scaffolds, and ring the summit belfry at 30 m.
        </p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:4px;">
          <button type="button" class="mg-btn accent" data-ct-solo style="min-height:44px;padding:8px 18px;">Play Solo (+ Bots)</button>
          <button type="button" class="mg-btn" data-ct-mp style="min-height:44px;padding:8px 18px;border-color:#7de3ff;color:#7de3ff;">Play Together (Online)</button>
        </div>
        <div style="font-size:0.74rem;color:#a8b8c8;">A / D or ◀ ▶ spiral · Space / JUMP (Double-jump enabled!)</div>
      </div>
      <div class="mg-modal" data-ct-gameover style="display:none;z-index:26;"></div>
    </div>
  `

  const stageEl = overlay.querySelector<HTMLElement>(".mg-stage")!
  const topbarGroup = overlay.querySelector<HTMLElement>("[data-ct-topbar]")!
  const canvas = overlay.querySelector<HTMLCanvasElement>("[data-ct-canvas]")!
  const heightEl = overlay.querySelector<HTMLElement>("[data-ct-height]")!
  const waveEl = overlay.querySelector<HTMLElement>("[data-ct-wave]")!
  const bestEl = overlay.querySelector<HTMLElement>("[data-ct-best]")!
  const statusEl = overlay.querySelector<HTMLElement>("[data-ct-status]")!
  const boardEl = overlay.querySelector<HTMLElement>("[data-ct-board]")!
  const countdownEl = overlay.querySelector<HTMLElement>("[data-ct-countdown]")!
  const lobbyEl = overlay.querySelector<HTMLElement>("[data-ct-lobby]")!
  const gameOverEl = overlay.querySelector<HTMLElement>("[data-ct-gameover]")!
  const muteBtn = overlay.querySelector<HTMLButtonElement>("[data-ct-mute]")!

  // Three.js scene
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" })
  renderer.setPixelRatio(minigamePixelRatio())
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap

  const scene = new THREE.Scene()
  scene.background = new THREE.Color("#263b52")
  scene.fog = new THREE.FogExp2("#263b52", 0.015)

  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 180)
  const hemi = new THREE.HemisphereLight("#d8ecff", "#314252", 1.15)
  scene.add(hemi)
  const sun = new THREE.DirectionalLight("#fff1d6", 1.25)
  sun.position.set(14, 34, 18)
  sun.castShadow = true
  const sSize = minigameShadowMapSize()
  sun.shadow.mapSize.set(sSize, sSize)
  scene.add(sun)

  // Stylized white fluted Netherlands Carillon Tower core
  const towerMat = new THREE.MeshStandardMaterial({ color: "#e8e4dc", roughness: 0.72 })
  const core = new THREE.Mesh(new THREE.CylinderGeometry(TOWER_RADIUS - 0.85, TOWER_RADIUS - 0.65, SUMMIT_Y + 6, 12), towerMat)
  core.position.y = (SUMMIT_Y + 6) * 0.5 - 2
  core.receiveShadow = true
  scene.add(core)

  // Concrete vertical fins matching the real Carillon silhouette
  const finMat = new THREE.MeshStandardMaterial({ color: "#f2eee6", roughness: 0.65 })
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.28, SUMMIT_Y + 3, 0.55), finMat)
    fin.position.set(Math.sin(a) * (TOWER_RADIUS - 0.72), (SUMMIT_Y + 3) * 0.5 - 1, Math.cos(a) * (TOWER_RADIUS - 0.72))
    fin.rotation.y = a
    scene.add(fin)
  }

  // Glowing summit belfry bell & golden ring
  const summitBell = new THREE.Mesh(
    new THREE.ConeGeometry(0.85, 1.3, 14),
    new THREE.MeshStandardMaterial({ color: "#f4d06f", emissive: "#e8a832", emissiveIntensity: 0.65, metalness: 0.78, roughness: 0.25 }),
  )
  summitBell.position.set(0, SUMMIT_Y + 1.8, 0)
  scene.add(summitBell)

  // Animated rising tsunami wave surface
  const waterTex = makeWaterTexture()
  const tsunamiMat = new THREE.MeshStandardMaterial({
    map: waterTex,
    color: "#3aa9c9",
    emissive: "#0c3a52",
    emissiveIntensity: 0.35,
    transparent: true,
    opacity: 0.84,
    roughness: 0.22,
  })
  const tsunamiMesh = new THREE.Mesh(new THREE.CylinderGeometry(42, 42, 24, 24), tsunamiMat)
  tsunamiMesh.position.y = -13.2
  scene.add(tsunamiMesh)

  const foamRing = new THREE.Mesh(
    new THREE.TorusGeometry(TOWER_RADIUS + 0.45, 0.22, 8, 28),
    new THREE.MeshBasicMaterial({ color: "#dcf6ff", transparent: true, opacity: 0.85 }),
  )
  foamRing.rotation.x = Math.PI / 2
  foamRing.position.y = -1.2
  scene.add(foamRing)

  const platformGroup = new THREE.Group()
  scene.add(platformGroup)
  const platformMeshes = new Map<number, THREE.Mesh>()

  const climbersGroup = new THREE.Group()
  scene.add(climbersGroup)

  type Rival = {
    id: string
    name: string
    colour: string
    isBot: boolean
    angle: number
    y: number
    targetAngle: number
    targetY: number
    maxY: number
    alive: boolean
    finished: boolean
    finishedSec: number | null
    mesh: THREE.Group
    aiSpeed: number
  }

  let phase: "lobby" | "play" | "over" = "lobby"
  let isMultiplayer = false
  let platforms: CarillonPlatform[] = []
  let climber: ClimberState = createClimberState(0)
  const selfMesh = createClimberMesh(selfIdentity.colour, true)
  climbersGroup.add(selfMesh)
  let rivals: Rival[] = []
  let elapsed = 0
  let jumpQueued = false
  let finishedReported = false
  let closed = false
  let raf = 0
  let lastMs = performance.now()
  let lastBoardTick = 0
  const posSender = new ThrottledSender(120)

  const keys = new Set<string>()
  let touchLeft = false
  let touchRight = false

  function rebuildPlatformMeshes(): void {
    while (platformGroup.children.length) {
      const ch = platformGroup.children.pop()!
      platformGroup.remove(ch)
    }
    platformMeshes.clear()

    for (const p of platforms) {
      const len = Math.max(1.5, p.arcHalf * 2 * (TOWER_RADIUS + 0.1))
      let colour = "#d8d1c5"
      let emissive = "#000000"
      if (p.kind === "bell") {
        colour = "#e8bc4a"
        emissive = "#8a5a12"
      } else if (p.kind === "scaffold") {
        colour = "#a66c3e"
      } else if (p.kind === "moving") {
        colour = "#7aa4b8"
        emissive = "#1e3d4f"
      }
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(len, 0.28, 1.35),
        new THREE.MeshStandardMaterial({
          color: colour,
          emissive,
          emissiveIntensity: p.kind === "bell" ? 0.45 : 0.2,
          roughness: p.kind === "bell" ? 0.3 : 0.72,
          metalness: p.kind === "bell" ? 0.7 : 0.08,
        }),
      )
      const r = TOWER_RADIUS + 0.35 + p.radiusOffset
      mesh.position.set(Math.sin(p.angle) * r, p.y - 0.14, Math.cos(p.angle) * r)
      mesh.rotation.y = p.angle
      mesh.castShadow = true
      mesh.receiveShadow = true
      platformGroup.add(mesh)
      platformMeshes.set(p.id, mesh)
    }
  }

  function clearRivals(): void {
    for (const r of rivals) climbersGroup.remove(r.mesh)
    rivals = []
  }

  function startMatch(seed: number, multiplayer: boolean, members: RoomMember[]): void {
    isMultiplayer = multiplayer
    platforms = generateCarillonTower(seed)
    rebuildPlatformMeshes()
    clearRivals()

    climber = createClimberState(0)
    elapsed = 0
    jumpQueued = false
    finishedReported = false
    posSender.reset()

    if (multiplayer) {
      for (const m of members) {
        if (m.id === selfIdentity.id) continue
        const mesh = createClimberMesh(m.colour, false)
        climbersGroup.add(mesh)
        rivals.push({
          id: m.id,
          name: m.name,
          colour: m.colour,
          isBot: false,
          angle: 0,
          y: 0.4,
          targetAngle: 0,
          targetY: 0.4,
          maxY: 0.4,
          alive: true,
          finished: false,
          finishedSec: null,
          mesh,
          aiSpeed: 0,
        })
      }
    }

    // Backfill with AI climbers up to 4 total climbers
    let aiIdx = 0
    while (rivals.length + 1 < 4 && aiIdx < AI_NAMES.length) {
      const col = AI_COLOURS[aiIdx % AI_COLOURS.length]
      const mesh = createClimberMesh(col, false)
      climbersGroup.add(mesh)
      rivals.push({
        id: `bot_${aiIdx}`,
        name: AI_NAMES[aiIdx],
        colour: col,
        isBot: true,
        angle: -0.25 + aiIdx * 0.25,
        y: 0.4,
        targetAngle: 0,
        targetY: 0.4,
        maxY: 0.4,
        alive: true,
        finished: false,
        finishedSec: null,
        mesh,
        aiSpeed: 0.66 + aiIdx * 0.08,
      })
      aiIdx++
    }

    lobbyEl.style.display = "none"
    gameOverEl.style.display = "none"
    boardEl.style.display = "block"
    lobby.close()
    phase = "play"
    tone(440, 0.2, "triangle", 0.045)
  }

  function currentStandings(): TsunamiStanding[] {
    return sortTsunamiStandings([
      {
        id: selfIdentity.id,
        name: `${selfIdentity.name} (you)`,
        colour: selfIdentity.colour,
        y: climber.y,
        maxY: climber.maxY,
        alive: climber.alive,
        finished: climber.finished,
        finishedSec: climber.finishedSec,
      },
      ...rivals.map((r) => ({
        id: r.id,
        name: r.name,
        colour: r.colour,
        y: r.y,
        maxY: r.maxY,
        alive: r.alive,
        finished: r.finished,
        finishedSec: r.finishedSec,
      })),
    ])
  }

  function showGameOver(): void {
    if (finishedReported) return
    finishedReported = true
    phase = "over"
    const standings = currentStandings()
    const place = Math.max(1, standings.findIndex((s) => s.id === selfIdentity.id) + 1)
    const best = saveCarillonBest(climber.maxY)
    bestEl.textContent = `${best.toFixed(1)} m`
    gameOverEl.style.display = "flex"
    gameOverEl.innerHTML = `
      <div style="color:${climber.finished ? "#7dcea0" : "#7de3ff"};font-size:0.84rem;letter-spacing:0.08em;text-transform:uppercase;">
        ${climber.finished ? "Summit Belfry Reached!" : "Swept by the Tsunami"}
      </div>
      <h2 style="margin:0;font-family:Georgia,serif;font-size:1.6rem;color:#f7eedb;">
        #${place} · ${climber.maxY.toFixed(1)} m
      </h2>
      <div style="width:min(360px,92%);background:rgba(16,22,30,0.9);border:1px solid rgba(125,227,255,0.35);border-radius:10px;padding:10px 14px;display:flex;flex-direction:column;gap:5px;">
        ${standings
          .map((s, i) => {
            const badge = s.finished
              ? `<span style="color:#7dcea0;font-size:0.7rem;font-weight:600;margin-left:6px;">Summit</span>`
              : s.alive
                ? `<span style="color:#7de3ff;font-size:0.7rem;font-weight:600;margin-left:6px;">Climbing</span>`
                : `<span style="color:#e8998d;font-size:0.7rem;font-weight:600;margin-left:6px;">Swept</span>`
            return `<div style="display:flex;justify-content:space-between;align-items:center;font-size:0.82rem;">
              <span>#${i + 1} ${s.name}${badge}</span>
              <strong>${s.finished ? `${s.finishedSec?.toFixed(1)}s` : `${s.maxY.toFixed(1)} m`}</strong>
            </div>`
          })
          .join("")}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;">
        <button type="button" class="mg-btn accent" data-ct-again style="min-height:44px;padding:8px 18px;">Climb Again</button>
        <button type="button" class="mg-btn" data-ct-exit style="min-height:44px;padding:8px 16px;">Leave</button>
      </div>
    `
    gameOverEl.querySelector("[data-ct-again]")?.addEventListener("click", () => {
      const seed = Math.floor(Math.random() * 1_000_000) + 1
      if (isMultiplayer && lobby.isHost()) {
        lobby.client.send("match_start", { seed, members: lobby.getMembers() })
      }
      startMatch(seed, isMultiplayer, lobby.getMembers())
    })
    gameOverEl.querySelector("[data-ct-exit]")?.addEventListener("click", () => {
      cleanup()
      onClose()
    })
    onFinish({
      finished: climber.finished,
      maxHeightM: climber.maxY,
      timeSec: climber.finishedSec ?? elapsed,
      place,
      totalClimbers: standings.length,
    })
  }

  const lobby = mountMinigameMultiplayerUi({
    overlay,
    stageEl,
    topbarGroup,
    gameId: "carillon-tsunami",
    gameTitle: "Carillon Tsunami Climb",
    identity: selfIdentity,
    defaultCode: coopSession?.code,
    startLabel: "Start Climb!",
    description: "Race friends up the Netherlands Carillon Tower ahead of a rising Salish Sea tsunami.",
    onStartMatch: ({ members }) => {
      const seed = Math.floor(Math.random() * 1_000_000) + 1
      lobby.client.send("match_start", { seed, members })
      startMatch(seed, true, members)
    },
    onSolo: () => {
      if (phase === "lobby") lobbyEl.style.display = "flex"
    },
    onMessage: (env) => {
      const p = (env.payload ?? {}) as Record<string, unknown>
      if (env.type === "match_start") {
        const seed = Number(p.seed) || 1
        const mems = Array.isArray(p.members) ? (p.members as RoomMember[]) : lobby.getMembers()
        startMatch(seed, true, mems)
      } else if (env.type === "ct_state") {
        let rival = rivals.find((r) => r.id === env.from)
        if (!rival) {
          const col = typeof p.colour === "string" ? p.colour : "#7ec8e3"
          const mesh = createClimberMesh(col, false)
          climbersGroup.add(mesh)
          rival = {
            id: env.from,
            name: typeof p.name === "string" ? p.name : "Climber",
            colour: col,
            isBot: false,
            angle: Number(p.angle) || 0,
            y: Number(p.y) || 0.4,
            targetAngle: Number(p.angle) || 0,
            targetY: Number(p.y) || 0.4,
            maxY: Number(p.maxY) || 0.4,
            alive: p.alive !== false,
            finished: Boolean(p.finished),
            finishedSec: typeof p.finishedSec === "number" ? p.finishedSec : null,
            mesh,
            aiSpeed: 0,
          }
          rivals.push(rival)
        }
        rival.targetAngle = Number(p.angle) || rival.targetAngle
        rival.targetY = Number(p.y) || rival.targetY
        rival.maxY = Math.max(rival.maxY, Number(p.maxY) || 0)
        rival.alive = p.alive !== false
        rival.finished = Boolean(p.finished)
        if (typeof p.finishedSec === "number") rival.finishedSec = p.finishedSec
      }
    },
  })

  overlay.querySelector("[data-ct-solo]")?.addEventListener("click", () => {
    startMatch(Math.floor(Math.random() * 1_000_000) + 1, false, [])
  })
  overlay.querySelector("[data-ct-mp]")?.addEventListener("click", () => {
    lobbyEl.style.display = "none"
    lobby.open()
  })
  muteBtn.addEventListener("click", () => {
    muted = !muted
    muteBtn.textContent = muted ? "Sound: Off" : "Sound: On"
  })
  const closeBtn = overlay.querySelector("[data-ct-close]")!
  const onLeave = () => {
    cleanup()
    onClose()
  }
  closeBtn.addEventListener("click", onLeave)

  const unbindL = bindHoldButton(overlay.querySelector("[data-ct-left]")!, (h) => {
    touchLeft = h
  })
  const unbindR = bindHoldButton(overlay.querySelector("[data-ct-right]")!, (h) => {
    touchRight = h
  })
  const jumpBtn = overlay.querySelector("[data-ct-jump]")!
  const onJumpDown = (ev: Event) => {
    ev.preventDefault()
    jumpQueued = true
  }
  jumpBtn.addEventListener("pointerdown", onJumpDown)

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.code === "Escape") {
      cleanup()
      onClose()
      return
    }
    if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") {
      if (!e.repeat) jumpQueued = true
      e.preventDefault()
    }
    keys.add(e.code)
  }
  const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code)
  window.addEventListener("keydown", onKeyDown)
  window.addEventListener("keyup", onKeyUp)

  function resize(): void {
    const w = Math.max(1, stageEl.clientWidth)
    const h = Math.max(1, stageEl.clientHeight)
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  window.addEventListener("resize", resize)
  resize()

  function loop(now: number): void {
    if (closed) return
    const dt = Math.min(0.05, (now - lastMs) / 1000)
    lastMs = now

    if (phase === "play") {
      elapsed += dt
      stepPlatforms(platforms, dt, elapsed)
      const waveY = tsunamiHeightAt(elapsed)

      let move = 0
      if (keys.has("KeyA") || keys.has("ArrowLeft") || touchLeft) move -= 1
      if (keys.has("KeyD") || keys.has("ArrowRight") || touchRight) move += 1

      const res = stepClimberPhysics(climber, { move, jumpPressed: jumpQueued }, platforms, waveY, elapsed, dt)
      jumpQueued = false

      if (res.bouncedBellId !== null) {
        tone(BELL_SCALE[res.bouncedBellId % BELL_SCALE.length], 0.55, "sine", 0.06)
      }

      if (isMultiplayer && posSender.canSend(now, res.justFinished || res.justSwept)) {
        lobby.client.send("ct_state", {
          name: selfIdentity.name,
          colour: selfIdentity.colour,
          angle: Math.round(climber.angle * 100) / 100,
          y: Math.round(climber.y * 100) / 100,
          maxY: Math.round(climber.maxY * 100) / 100,
          alive: climber.alive,
          finished: climber.finished,
          finishedSec: climber.finishedSec,
        })
      }

      // Animate platforms (oscillating lifts & shaking scaffolds)
      for (const p of platforms) {
        const mesh = platformMeshes.get(p.id)
        if (!mesh) continue
        mesh.visible = !p.collapsed
        const r = TOWER_RADIUS + 0.35 + p.radiusOffset
        const shake = p.shakeTimer > 0 ? Math.sin(now * 0.05) * 0.07 : 0
        mesh.position.set(Math.sin(p.angle) * r + shake, p.y - 0.14, Math.cos(p.angle) * r)
        mesh.rotation.y = p.angle
      }

      // Animate tsunami wave
      ;(waterTex as unknown as { offset: { x: number; y: number } }).offset.x = (elapsed * 0.08) % 1
      tsunamiMesh.position.y = waveY - 12
      foamRing.position.y = waveY + 0.05

      // Update AI & remote climbers
      for (const r of rivals) {
        if (r.isBot && r.alive && !r.finished) {
          if (elapsed > 3.0) {
            r.y += r.aiSpeed * dt
            r.angle += 0.38 * dt
            if (r.y > r.maxY) r.maxY = r.y
            if (r.y >= SUMMIT_Y - 0.55) {
              r.finished = true
              r.finishedSec = elapsed
            } else if (r.y < waveY - 0.18) {
              r.alive = false
            }
          }
        } else if (!r.isBot) {
          r.angle += (r.targetAngle - r.angle) * (1 - Math.exp(-dt * 10))
          r.y += (r.targetY - r.y) * (1 - Math.exp(-dt * 10))
        }
        const rr = TOWER_RADIUS + 0.42
        r.mesh.visible = r.alive || r.finished
        r.mesh.position.set(Math.sin(r.angle) * rr, r.y, Math.cos(r.angle) * rr)
      }

      // Countdown overlay for first 3 s
      if (elapsed < 3.0) {
        countdownEl.style.display = "flex"
        countdownEl.textContent = `WAVE IN ${Math.ceil(3.0 - elapsed)}...`
      } else if (elapsed < 3.8) {
        countdownEl.style.display = "flex"
        countdownEl.textContent = "CLIMB!"
      } else {
        countdownEl.style.display = "none"
      }

      if (res.justFinished) {
        tone(523.25, 0.2, "triangle", 0.06)
        window.setTimeout(() => tone(783.99, 0.35, "sine", 0.06), 140)
        showGameOver()
      } else if (res.justSwept) {
        tone(130, 0.4, "sawtooth", 0.05)
        showGameOver()
      }

      if (now - lastBoardTick >= 220) {
        lastBoardTick = now
        heightEl.textContent = `${climber.y.toFixed(1)} m`
        waveEl.textContent = `${waveY.toFixed(1)} m`
        statusEl.textContent = climber.finished ? "SUMMIT!" : climber.alive ? `${Math.max(0, climber.y - waveY).toFixed(1)} m ahead` : "Swept!"
        const standings = currentStandings()
        boardEl.innerHTML = `
          <div style="color:#7de3ff;font-weight:700;font-size:0.72rem;margin-bottom:3px;">CLIMB RACE</div>
          ${standings
            .slice(0, 5)
            .map(
              (s, i) => `<div style="display:flex;justify-content:space-between;gap:8px;font-size:0.72rem;">
                <span>#${i + 1} ${s.name}</span>
                <strong>${s.finished ? `${s.finishedSec?.toFixed(1)}s` : `${s.maxY.toFixed(1)}m`}</strong>
              </div>`,
            )
            .join("")}
        `
      }
    } else {
      // Gentle preview spin while in lobby
      summitBell.rotation.y += dt * 0.6
    }

    // Position player & smoothly orbit camera around tower
    const pr = TOWER_RADIUS + 0.42
    selfMesh.position.set(Math.sin(climber.angle) * pr, climber.y, Math.cos(climber.angle) * pr)
    selfMesh.visible = climber.alive || climber.finished
    const camAngle = phase === "lobby" ? now * 0.00025 : climber.angle
    const camY = phase === "lobby" ? 12 : Math.max(4.5, climber.y + 3.8)
    const camR = TOWER_RADIUS + 10.2
    camera.position.lerp(new THREE.Vector3(Math.sin(camAngle) * camR, camY, Math.cos(camAngle) * camR), 1 - Math.exp(-dt * 6))
    camera.lookAt(0, phase === "lobby" ? 9 : climber.y + 1.2, 0)

    renderer.render(scene, camera)
    raf = requestAnimationFrame(loop)
  }

  function cleanup(): void {
    if (closed) return
    closed = true
    cancelAnimationFrame(raf)
    unbindL()
    unbindR()
    jumpBtn.removeEventListener("pointerdown", onJumpDown)
    window.removeEventListener("keydown", onKeyDown)
    window.removeEventListener("keyup", onKeyUp)
    window.removeEventListener("resize", resize)
    closeBtn.removeEventListener("click", onLeave)
    lobby.dispose()
    if (audioCtx) void audioCtx.close().catch(() => {})
    disposeThree(scene, renderer)
    unmountMinigameOverlay(overlay)
  }

  raf = requestAnimationFrame(loop)
  return cleanup
}
