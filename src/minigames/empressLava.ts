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
  createParlourPlayer,
  generateEmpressParlour,
  lavaStateAt,
  PARLOUR_HALF_D,
  PARLOUR_HALF_W,
  sortLavaStandings,
  stepParlourItems,
  stepParlourPlayer,
  type LavaStandingsEntry,
  type ParlourItem,
  type ParlourPlayer,
  type TeacupBoost,
} from "./empressLavaLogic"
import type { PartySession } from "../game/party"

export interface EmpressLavaResult {
  score: number
  survivalSec: number
  place: number
  totalPlayers: number
}

const BEST_KEY = "lantern-days-empress-lava-v1"
const AI_GUESTS = ["Duane", "Paula", "Scott", "Sharon"]
const AI_COLOURS = ["#7ec8e3", "#e8998d", "#9ad1a6", "#c6a8e8"]

export function loadEmpressLavaBest(): number {
  try {
    return Math.max(0, Number(localStorage.getItem(BEST_KEY) ?? "0") || 0)
  } catch {
    return 0
  }
}

function saveEmpressLavaBest(score: number): number {
  const best = Math.max(loadEmpressLavaBest(), score)
  try {
    localStorage.setItem(BEST_KEY, String(best))
  } catch {
    /* ignore */
  }
  return best
}

function makeLavaTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas")
  c.width = 256
  c.height = 256
  const g = c.getContext("2d")!
  g.fillStyle = "#b8250a"
  g.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 48; i++) {
    const x = (i * 59) % 256
    const y = (i * 97) % 256
    const r = 14 + (i % 20)
    const grad = g.createRadialGradient(x, y, 2, x, y, r)
    grad.addColorStop(0, "#ffe466")
    grad.addColorStop(0.45, "#ff7b1c")
    grad.addColorStop(1, "rgba(184,37,10,0)")
    g.fillStyle = grad
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fill()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  ;(tex as unknown as { repeat: { set(x: number, y: number): void } }).repeat.set(3, 2)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function createGuestMesh(colour: string, isSelf: boolean): THREE.Group {
  const g = new THREE.Group()
  const coat = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.48 })
  const skin = new THREE.MeshStandardMaterial({ color: "#e8be9e", roughness: 0.65 })
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.32, 0.78, 10), coat)
  body.position.y = 0.44
  body.castShadow = true
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), skin)
  head.position.y = 1.02
  head.castShadow = true
  const ring = new THREE.Mesh(
    new THREE.CircleGeometry(0.44, 14),
    new THREE.MeshBasicMaterial({ color: isSelf ? "#f4d06f" : colour, side: THREE.DoubleSide, transparent: true, opacity: isSelf ? 0.58 : 0.35 }),
  )
  ring.rotation.x = -Math.PI / 2
  ring.position.y = 0.04
  g.add(body, head, ring)
  return g
}

function buildFurnitureMesh(it: ParlourItem): THREE.Group {
  const g = new THREE.Group()
  const mat = new THREE.MeshStandardMaterial({
    color: it.colour,
    roughness: it.kind === "piano" ? 0.18 : it.kind === "chandelier" ? 0.2 : 0.68,
    metalness: it.kind === "chandelier" ? 0.75 : it.kind === "trolley" ? 0.45 : 0.08,
    emissive: it.kind === "chandelier" ? "#ffd27a" : "#000000",
    emissiveIntensity: it.kind === "chandelier" ? 0.45 : 0,
  })
  const base = new THREE.Mesh(new THREE.BoxGeometry(it.halfW * 2, it.topY, it.halfD * 2), mat)
  base.position.y = it.topY * 0.5
  base.castShadow = true
  base.receiveShadow = true
  g.add(base)

  // Victorian accent details
  if (it.kind === "sofa" || it.kind === "armchair") {
    const back = new THREE.Mesh(new THREE.BoxGeometry(it.halfW * 2, 0.42, 0.24), mat)
    back.position.set(0, it.topY + 0.18, -it.halfD + 0.12)
    g.add(back)
  } else if (it.kind === "chandelier") {
    const chain = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 4.0, 6),
      new THREE.MeshStandardMaterial({ color: "#d4a84f", metalness: 0.8 }),
    )
    chain.position.y = it.topY + 2.0
    g.add(chain)
  } else if (it.kind === "trolley") {
    const rim = new THREE.Mesh(
      new THREE.BoxGeometry(it.halfW * 2.06, 0.1, it.halfD * 2.06),
      new THREE.MeshStandardMaterial({ color: "#f4d06f", metalness: 0.7, roughness: 0.3 }),
    )
    rim.position.y = it.topY + 0.02
    g.add(rim)
  }
  g.position.set(it.x, 0, it.z)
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

export function openEmpressLavaOverlay(
  _host: HTMLElement,
  onFinish: (result: EmpressLavaResult) => void,
  onClose: () => void,
  coopSession: PartySession | null = null,
  playerIdentity?: MinigamePlayerIdentity,
): () => void {
  const selfIdentity = playerIdentity ?? fallbackMinigameIdentity("Guest", "#f4d06f")
  let muted = false
  let audioCtx: AudioContext | null = null

  function tone(freq: number, dur = 0.2, type: OscillatorType = "sine", vol = 0.045): void {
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

  const overlay = mountMinigameOverlay("empress-lava-overlay", "Empress Parlour: The Floor Is Lava")
  overlay.innerHTML = `
    <div class="mg-stage">
      <canvas data-el-canvas></canvas>
      <div class="mg-topbar">
        <div class="mg-topbar-row">
          <div class="mg-title-wrap">
            <div class="mg-title">Empress Parlour · Floor Is Lava</div>
            <div class="mg-subtitle">Fairmont Empress Ballroom · Leap Sofas, Tea Trolleys & Chandeliers</div>
          </div>
          <div class="mg-topbar-group" data-el-topbar>
            <button type="button" class="mg-btn" data-el-mute>Sound: On</button>
            <button type="button" class="mg-btn" data-el-close>Leave</button>
          </div>
        </div>
        <div class="mg-hud-row">
          <span class="mg-pill" data-el-wave style="color:#ffae66;">Scramble!</span>
          <span class="mg-pill">Score <strong data-el-score>0</strong></span>
          <span class="mg-pill">Best <strong data-el-best>${loadEmpressLavaBest()}</strong></span>
          <span class="mg-pill" data-el-boost style="display:none;color:#ffe466;">TEA BOOST!</span>
        </div>
      </div>
      <div class="mg-leaderboard" data-el-board style="display:none;"></div>
      <div data-el-countdown style="position:absolute;inset:0;z-index:12;display:none;align-items:center;justify-content:center;pointer-events:none;text-align:center;padding:0 16px;font-size:clamp(1.35rem,6vw,2.6rem);font-weight:800;color:#ffae66;text-shadow:0 4px 24px rgba(0,0,0,0.85);"></div>
      <div class="mg-controls">
        <div class="mg-pad-group">
          <button type="button" class="mg-pad small" data-el-left aria-label="Move left">◀</button>
          <button type="button" class="mg-pad small" data-el-up aria-label="Move forward">▲</button>
          <button type="button" class="mg-pad small" data-el-down aria-label="Move back">▼</button>
          <button type="button" class="mg-pad small" data-el-right aria-label="Move right">▶</button>
        </div>
        <div class="mg-pad-group">
          <button type="button" class="mg-pad primary" data-el-jump aria-label="Jump or double-jump">JUMP</button>
        </div>
      </div>
      <div class="mg-modal" data-el-lobby>
        <div style="color:#ff9b54;font-size:0.78rem;letter-spacing:0.1em;text-transform:uppercase;">Fairmont Empress · Last One Standing</div>
        <h2 style="margin:0;font-family:Georgia,serif;font-size:1.55rem;color:#f7eedb;">The Floor Is Lava!</h2>
        <p style="margin:0;max-width:500px;font-size:0.86rem;color:#d6c7b4;line-height:1.45;">
          You have 6 seconds before glowing lava floods the Empress ballroom carpet! Hop from velvet ottomans to sofas, crumbling tea trolleys, the grand piano, marble mantel, balconies, and swaying crystal chandeliers.
        </p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:4px;">
          <button type="button" class="mg-btn accent" data-el-solo style="min-height:44px;padding:8px 18px;">Play Solo (+ Guests)</button>
          <button type="button" class="mg-btn" data-el-mp style="min-height:44px;padding:8px 18px;border-color:#ff9b54;color:#ff9b54;">Play Together (Online)</button>
        </div>
        <div style="font-size:0.74rem;color:#a8b8c8;">WASD / Arrows move · Space / JUMP (Double-jump enabled!)</div>
      </div>
      <div class="mg-modal" data-el-gameover style="display:none;z-index:26;"></div>
    </div>
  `

  const stageEl = overlay.querySelector<HTMLElement>(".mg-stage")!
  const topbarGroup = overlay.querySelector<HTMLElement>("[data-el-topbar]")!
  const canvas = overlay.querySelector<HTMLCanvasElement>("[data-el-canvas]")!
  const waveEl = overlay.querySelector<HTMLElement>("[data-el-wave]")!
  const scoreEl = overlay.querySelector<HTMLElement>("[data-el-score]")!
  const bestEl = overlay.querySelector<HTMLElement>("[data-el-best]")!
  const boostEl = overlay.querySelector<HTMLElement>("[data-el-boost]")!
  const boardEl = overlay.querySelector<HTMLElement>("[data-el-board]")!
  const countdownEl = overlay.querySelector<HTMLElement>("[data-el-countdown]")!
  const lobbyEl = overlay.querySelector<HTMLElement>("[data-el-lobby]")!
  const gameOverEl = overlay.querySelector<HTMLElement>("[data-el-gameover]")!
  const muteBtn = overlay.querySelector<HTMLButtonElement>("[data-el-mute]")!

  // Three.js Victorian Empress Parlour scene
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" })
  renderer.setPixelRatio(minigamePixelRatio())
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap

  const scene = new THREE.Scene()
  scene.background = new THREE.Color("#2b1c18")
  scene.fog = new THREE.FogExp2("#2b1c18", 0.016)

  const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 120)
  const hemi = new THREE.HemisphereLight("#ffe4be", "#4d2318", 1.1)
  scene.add(hemi)
  const dir = new THREE.DirectionalLight("#fff0d4", 1.0)
  dir.position.set(10, 18, 14)
  dir.castShadow = true
  const sSize = minigameShadowMapSize()
  dir.shadow.mapSize.set(sSize, sSize)
  scene.add(dir)

  // Crimson & gold ballroom carpet
  const carpet = new THREE.Mesh(
    new THREE.PlaneGeometry(PARLOUR_HALF_W * 2, PARLOUR_HALF_D * 2),
    new THREE.MeshStandardMaterial({ color: "#6e1f27", roughness: 0.9 }),
  )
  carpet.rotation.x = -Math.PI / 2
  carpet.receiveShadow = true
  scene.add(carpet)

  // Mahogany wainscot walls around back & sides
  const wainscot = new THREE.MeshStandardMaterial({ color: "#4a2c1d", roughness: 0.72 })
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(PARLOUR_HALF_W * 2 + 0.6, 6.5, 0.4), wainscot)
  backWall.position.set(0, 3.25, -PARLOUR_HALF_D - 0.2)
  scene.add(backWall)
  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 6.5, PARLOUR_HALF_D * 2), wainscot)
  leftWall.position.set(-PARLOUR_HALF_W - 0.2, 3.25, 0)
  scene.add(leftWall)
  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 6.5, PARLOUR_HALF_D * 2), wainscot)
  rightWall.position.set(PARLOUR_HALF_W + 0.2, 3.25, 0)
  scene.add(rightWall)

  // Glowing animated lava surface
  const lavaTex = makeLavaTexture()
  const lavaMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(PARLOUR_HALF_W * 2 + 0.4, PARLOUR_HALF_D * 2 + 0.4),
    new THREE.MeshStandardMaterial({
      map: lavaTex,
      emissive: "#ff5514",
      emissiveIntensity: 0.85,
      roughness: 0.35,
    }),
  )
  lavaMesh.rotation.x = -Math.PI / 2
  lavaMesh.position.y = -0.35
  scene.add(lavaMesh)

  const lavaGlow = new THREE.PointLight("#ff6820", 1.8, 22)
  lavaGlow.position.set(0, 0.4, 0)
  scene.add(lavaGlow)

  const furnitureGroup = new THREE.Group()
  scene.add(furnitureGroup)
  const itemMeshes = new Map<number, THREE.Group>()

  const teacupGroup = new THREE.Group()
  scene.add(teacupGroup)
  const cupMeshes = new Map<number, THREE.Mesh>()

  const guestsGroup = new THREE.Group()
  scene.add(guestsGroup)

  type Rival = {
    id: string
    name: string
    colour: string
    isBot: boolean
    x: number
    y: number
    z: number
    targetX: number
    targetY: number
    targetZ: number
    alive: boolean
    score: number
    survivalSec: number
    mesh: THREE.Group
    aiItemIdx: number
    aiHopAt: number
  }

  let phase: "lobby" | "play" | "over" = "lobby"
  let isMultiplayer = false
  let items: ParlourItem[] = []
  let teacups: TeacupBoost[] = []
  let player: ParlourPlayer = createParlourPlayer(0, 5.0)
  const selfMesh = createGuestMesh(selfIdentity.colour, true)
  guestsGroup.add(selfMesh)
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
  const touch = { left: false, right: false, up: false, down: false }

  function rebuildParlour(): void {
    while (furnitureGroup.children.length) furnitureGroup.remove(furnitureGroup.children.pop()!)
    itemMeshes.clear()
    for (const it of items) {
      const m = buildFurnitureMesh(it)
      furnitureGroup.add(m)
      itemMeshes.set(it.id, m)
    }

    while (teacupGroup.children.length) teacupGroup.remove(teacupGroup.children.pop()!)
    cupMeshes.clear()
    for (const c of teacups) {
      const m = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.28),
        new THREE.MeshStandardMaterial({ color: "#ffe466", emissive: "#ffbf2e", emissiveIntensity: 1.2 }),
      )
      m.position.set(c.x, c.y, c.z)
      teacupGroup.add(m)
      cupMeshes.set(c.id, m)
    }
  }

  function clearRivals(): void {
    for (const r of rivals) guestsGroup.remove(r.mesh)
    rivals = []
  }

  function startMatch(seed: number, multiplayer: boolean, members: RoomMember[]): void {
    isMultiplayer = multiplayer
    const generated = generateEmpressParlour(seed)
    items = generated.items
    teacups = generated.teacups
    rebuildParlour()
    clearRivals()

    player = createParlourPlayer(0, 5.0)
    elapsed = 0
    jumpQueued = false
    finishedReported = false
    posSender.reset()

    if (multiplayer) {
      for (const m of members) {
        if (m.id === selfIdentity.id) continue
        const mesh = createGuestMesh(m.colour, false)
        guestsGroup.add(mesh)
        rivals.push({
          id: m.id,
          name: m.name,
          colour: m.colour,
          isBot: false,
          x: (rivals.length - 1) * 1.4,
          y: 0,
          z: 4.8,
          targetX: 0,
          targetY: 0,
          targetZ: 4.8,
          alive: true,
          score: 0,
          survivalSec: 0,
          mesh,
          aiItemIdx: 0,
          aiHopAt: 0,
        })
      }
    }

    let aiIdx = 0
    while (rivals.length + 1 < 4 && aiIdx < AI_GUESTS.length) {
      const col = AI_COLOURS[aiIdx % AI_COLOURS.length]
      const mesh = createGuestMesh(col, false)
      guestsGroup.add(mesh)
      rivals.push({
        id: `bot_${aiIdx}`,
        name: AI_GUESTS[aiIdx],
        colour: col,
        isBot: true,
        x: -2.4 + aiIdx * 1.8,
        y: 0,
        z: 5.2,
        targetX: 0,
        targetY: 0,
        targetZ: 5.2,
        alive: true,
        score: 0,
        survivalSec: 0,
        mesh,
        aiItemIdx: aiIdx % Math.max(1, items.length),
        aiHopAt: 1.5 + aiIdx * 0.6,
      })
      aiIdx++
    }

    lobbyEl.style.display = "none"
    gameOverEl.style.display = "none"
    boardEl.style.display = "block"
    lobby.close()
    phase = "play"
    tone(392, 0.2, "triangle", 0.045)
  }

  function currentStandings(): LavaStandingsEntry[] {
    return sortLavaStandings([
      {
        id: selfIdentity.id,
        name: `${selfIdentity.name} (you)`,
        colour: selfIdentity.colour,
        alive: player.alive,
        score: player.score,
        survivalSec: player.survivalSec,
        heightY: player.y,
      },
      ...rivals.map((r) => ({
        id: r.id,
        name: r.name,
        colour: r.colour,
        alive: r.alive,
        score: r.score,
        survivalSec: r.survivalSec,
        heightY: r.y,
      })),
    ])
  }

  function showGameOver(): void {
    if (finishedReported) return
    finishedReported = true
    phase = "over"
    const standings = currentStandings()
    const place = Math.max(1, standings.findIndex((s) => s.id === selfIdentity.id) + 1)
    const best = saveEmpressLavaBest(player.score)
    bestEl.textContent = String(best)
    gameOverEl.style.display = "flex"
    gameOverEl.innerHTML = `
      <div style="color:${player.alive ? "#7dcea0" : "#ff9b54"};font-size:0.84rem;letter-spacing:0.08em;text-transform:uppercase;">
        ${player.alive ? "Last Guest Standing!" : "Fell Into the Lava!"}
      </div>
      <h2 style="margin:0;font-family:Georgia,serif;font-size:1.6rem;color:#f7eedb;">
        #${place} · ${player.score} pts
      </h2>
      <div style="width:min(360px,92%);background:rgba(20,14,12,0.92);border:1px solid rgba(255,155,84,0.4);border-radius:10px;padding:10px 14px;display:flex;flex-direction:column;gap:4px;">
        ${standings
          .map(
            (s, i) => `<div style="display:flex;justify-content:space-between;font-size:0.82rem;">
              <span>#${i + 1} ${s.name}</span>
              <strong>${s.alive ? `${s.score} pts` : `${s.survivalSec.toFixed(1)}s`}</strong>
            </div>`,
          )
          .join("")}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;">
        <button type="button" class="mg-btn accent" data-el-again style="min-height:44px;padding:8px 18px;">Play Again</button>
        <button type="button" class="mg-btn" data-el-exit style="min-height:44px;padding:8px 16px;">Leave</button>
      </div>
    `
    gameOverEl.querySelector("[data-el-again]")?.addEventListener("click", () => {
      const seed = Math.floor(Math.random() * 1_000_000) + 1
      if (isMultiplayer && lobby.isHost()) {
        lobby.client.send("match_start", { seed, members: lobby.getMembers() })
      }
      startMatch(seed, isMultiplayer, lobby.getMembers())
    })
    gameOverEl.querySelector("[data-el-exit]")?.addEventListener("click", () => {
      cleanup()
      onClose()
    })
    onFinish({
      score: player.score,
      survivalSec: player.survivalSec,
      place,
      totalPlayers: standings.length,
    })
  }

  const lobby = mountMinigameMultiplayerUi({
    overlay,
    stageEl,
    topbarGroup,
    gameId: "empress-lava",
    gameTitle: "Empress Floor Is Lava",
    identity: selfIdentity,
    defaultCode: coopSession?.code,
    startLabel: "Start Round!",
    description: "Last guest standing across velvet sofas, tea trolleys, grand piano, and chandeliers.",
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
      } else if (env.type === "el_state") {
        let rival = rivals.find((r) => r.id === env.from)
        if (!rival) {
          const col = typeof p.colour === "string" ? p.colour : "#7ec8e3"
          const mesh = createGuestMesh(col, false)
          guestsGroup.add(mesh)
          rival = {
            id: env.from,
            name: typeof p.name === "string" ? p.name : "Guest",
            colour: col,
            isBot: false,
            x: Number(p.x) || 0,
            y: Number(p.y) || 0,
            z: Number(p.z) || 0,
            targetX: Number(p.x) || 0,
            targetY: Number(p.y) || 0,
            targetZ: Number(p.z) || 0,
            alive: p.alive !== false,
            score: Number(p.score) || 0,
            survivalSec: Number(p.survivalSec) || 0,
            mesh,
            aiItemIdx: 0,
            aiHopAt: 0,
          }
          rivals.push(rival)
        }
        rival.targetX = Number(p.x) || rival.targetX
        rival.targetY = Number(p.y) || rival.targetY
        rival.targetZ = Number(p.z) || rival.targetZ
        rival.alive = p.alive !== false
        rival.score = Number(p.score) || rival.score
        rival.survivalSec = Number(p.survivalSec) || rival.survivalSec
      }
    },
  })

  overlay.querySelector("[data-el-solo]")?.addEventListener("click", () => {
    startMatch(Math.floor(Math.random() * 1_000_000) + 1, false, [])
  })
  overlay.querySelector("[data-el-mp]")?.addEventListener("click", () => {
    lobbyEl.style.display = "none"
    lobby.open()
  })
  muteBtn.addEventListener("click", () => {
    muted = !muted
    muteBtn.textContent = muted ? "Sound: Off" : "Sound: On"
  })
  const closeBtn = overlay.querySelector("[data-el-close]")!
  const onLeave = () => {
    cleanup()
    onClose()
  }
  closeBtn.addEventListener("click", onLeave)

  const unbinds = [
    bindHoldButton(overlay.querySelector("[data-el-left]")!, (h) => (touch.left = h)),
    bindHoldButton(overlay.querySelector("[data-el-right]")!, (h) => (touch.right = h)),
    bindHoldButton(overlay.querySelector("[data-el-up]")!, (h) => (touch.up = h)),
    bindHoldButton(overlay.querySelector("[data-el-down]")!, (h) => (touch.down = h)),
  ]
  const jumpBtn = overlay.querySelector("[data-el-jump]")!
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
    if (e.code === "Space") {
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
      stepParlourItems(items, dt, elapsed)
      const lava = lavaStateAt(elapsed)

      let mx = 0
      let mz = 0
      if (keys.has("KeyA") || keys.has("ArrowLeft") || touch.left) mx -= 1
      if (keys.has("KeyD") || keys.has("ArrowRight") || touch.right) mx += 1
      if (keys.has("KeyW") || keys.has("ArrowUp") || touch.up) mz -= 1
      if (keys.has("KeyS") || keys.has("ArrowDown") || touch.down) mz += 1
      const mlen = Math.hypot(mx, mz)
      if (mlen > 1) {
        mx /= mlen
        mz /= mlen
      }

      const res = stepParlourPlayer(player, { moveX: mx, moveZ: mz, jumpPressed: jumpQueued }, items, teacups, lava.lavaY, elapsed, dt)
      jumpQueued = false

      if (res.pickedTeacup) tone(659.25, 0.22, "triangle", 0.055)
      if (res.justEliminated) tone(135, 0.38, "sawtooth", 0.05)

      if (isMultiplayer && posSender.canSend(now, res.justEliminated || res.pickedTeacup)) {
        lobby.client.send("el_state", {
          name: selfIdentity.name,
          colour: selfIdentity.colour,
          x: Math.round(player.x * 100) / 100,
          y: Math.round(player.y * 100) / 100,
          z: Math.round(player.z * 100) / 100,
          alive: player.alive,
          score: player.score,
          survivalSec: Math.round(player.survivalSec * 10) / 10,
        })
      }

      // Animate furniture & teacups
      for (const it of items) {
        const g = itemMeshes.get(it.id)
        if (!g) continue
        g.visible = !it.collapsed
        const shake = it.shakeTimer > 0 ? Math.sin(now * 0.055) * 0.06 : 0
        g.position.set(it.x + shake, 0, it.z)
      }
      for (const c of teacups) {
        const m = cupMeshes.get(c.id)
        if (!m) continue
        m.visible = !c.taken
        m.position.y = c.y + Math.sin(now * 0.004 + c.id) * 0.12
        m.rotation.y += dt * 1.8
      }

      // Animate lava
      ;(lavaTex as unknown as { offset: { x: number; y: number } }).offset.x = (elapsed * 0.04) % 1
      ;(lavaTex as unknown as { offset: { x: number; y: number } }).offset.y = (elapsed * 0.03) % 1
      lavaMesh.position.y = lava.lavaY
      lavaGlow.position.y = lava.lavaY + 0.8

      // AI & remote guests
      for (const r of rivals) {
        if (r.isBot && r.alive) {
          r.survivalSec = elapsed
          if (elapsed >= r.aiHopAt) {
            const safe = items.filter((it) => !it.collapsed && it.topY >= lava.lavaY + 0.12)
            if (safe.length) {
              const pick = safe[r.aiItemIdx % safe.length]
              r.targetX = pick.x + (Math.random() - 0.5) * 0.6
              r.targetZ = pick.z + (Math.random() - 0.5) * 0.4
              r.targetY = pick.topY
              r.aiItemIdx++
            }
            r.aiHopAt = elapsed + 2.2 + Math.random() * 1.6
          }
          r.x += (r.targetX - r.x) * (1 - Math.exp(-dt * 4.5))
          r.z += (r.targetZ - r.z) * (1 - Math.exp(-dt * 4.5))
          r.y += (r.targetY - r.y) * (1 - Math.exp(-dt * 5.5))
          r.score = Math.round(elapsed * 15 + r.y * 45)
          if (lava.wave >= 5 && r.y < lava.lavaY - 0.05) r.alive = false
        } else if (!r.isBot) {
          r.x += (r.targetX - r.x) * (1 - Math.exp(-dt * 10))
          r.y += (r.targetY - r.y) * (1 - Math.exp(-dt * 10))
          r.z += (r.targetZ - r.z) * (1 - Math.exp(-dt * 10))
        }
        r.mesh.visible = r.alive
        r.mesh.position.set(r.x, r.y, r.z)
      }

      if (lava.scrambleLeft > 0) {
        countdownEl.style.display = "flex"
        countdownEl.textContent = lava.label
      } else {
        countdownEl.style.display = "none"
      }

      const aliveCount = (player.alive ? 1 : 0) + rivals.filter((r) => r.alive).length
      if (res.justEliminated || (lava.wave >= 1 && aliveCount <= 1 && (player.alive || !isMultiplayer))) {
        showGameOver()
      }

      if (now - lastBoardTick >= 220) {
        lastBoardTick = now
        waveEl.textContent = lava.label
        scoreEl.textContent = String(player.score)
        boostEl.style.display = elapsed < player.boostUntil ? "inline-flex" : "none"
        const standings = currentStandings()
        boardEl.innerHTML = `
          <div style="color:#ff9b54;font-weight:700;font-size:0.72rem;margin-bottom:3px;">SURVIVORS (${aliveCount})</div>
          ${standings
            .slice(0, 5)
            .map(
              (s, i) => `<div style="display:flex;justify-content:space-between;gap:8px;font-size:0.72rem;opacity:${s.alive ? 1 : 0.55};">
                <span>#${i + 1} ${s.name}</span>
                <strong>${s.alive ? `${s.score}` : "OUT"}</strong>
              </div>`,
            )
            .join("")}
        `
      }
    }

    selfMesh.visible = player.alive
    selfMesh.position.set(player.x, player.y, player.z)

    // Smooth elevated parlour camera
    const camX = phase === "lobby" ? Math.sin(now * 0.00025) * 6 : player.x * 0.55
    const camY = phase === "lobby" ? 8.5 : Math.max(6.2, player.y + 6.4)
    const camZ = phase === "lobby" ? 13.5 : player.z * 0.35 + 11.4
    camera.position.lerp(new THREE.Vector3(camX, camY, camZ), 1 - Math.exp(-dt * 6))
    camera.lookAt(phase === "lobby" ? 0 : player.x * 0.35, 1.0, phase === "lobby" ? -0.8 : player.z * 0.2 - 0.8)

    renderer.render(scene, camera)
    raf = requestAnimationFrame(loop)
  }

  function cleanup(): void {
    if (closed) return
    closed = true
    cancelAnimationFrame(raf)
    for (const u of unbinds) u()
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
