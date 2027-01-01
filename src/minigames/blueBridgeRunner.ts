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
  BRIDGE_FINISH_M,
  createRunnerState,
  generateBridgeCourse,
  laneToX,
  obstacleCurrentZ,
  sortBridgeStandings,
  stepBridgeBot,
  stepBridgeRunner,
  type BridgeCourse,
  type BridgeLane,
  type BridgeObstacle,
  type BridgeRunnerState,
  type BridgeStanding,
} from "./blueBridgeLogic"
import type { PartySession } from "../game/party"

export interface BlueBridgeResult {
  finished: boolean
  timeSec: number
  distanceM: number
  score: number
  gears: number
  place: number
  totalRunners: number
}

const BEST_KEY = "lantern-days-blue-bridge-best-v1"
const AI_NAMES = ["Scott", "Delilah", "Jay", "Paula", "Kieran", "Amalia"]
const AI_COLOURS = ["#52c0a5", "#f28f6b", "#7ec8e3", "#c6a8e8", "#f4d06f", "#e8788d"]

export function loadBlueBridgeBest(): number | null {
  try {
    const raw = Number(localStorage.getItem(BEST_KEY) ?? "")
    return Number.isFinite(raw) && raw > 0 ? raw : null
  } catch {
    return null
  }
}

export function saveBlueBridgeBest(timeSec: number): number | null {
  if (!Number.isFinite(timeSec) || timeSec <= 0) return loadBlueBridgeBest()
  const rounded = Math.round(timeSec * 10) / 10
  const prev = loadBlueBridgeBest()
  const next = prev === null ? rounded : Math.min(prev, rounded)
  try {
    localStorage.setItem(BEST_KEY, String(next))
  } catch {
    /* ignore */
  }
  return next
}

function makeDeckTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas")
  c.width = 256
  c.height = 256
  const g = c.getContext("2d")!
  g.fillStyle = "#3a4048"
  g.fillRect(0, 0, 256, 256)
  // Subtle deck asphalt grain
  for (let i = 0; i < 240; i++) {
    g.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.05)"
    g.fillRect((i * 53) % 256, (i * 29) % 256, 6, 4)
  }
  // Lane dividers (3 running lanes)
  g.fillStyle = "rgba(245, 224, 130, 0.85)"
  for (let y = 0; y < 256; y += 64) {
    g.fillRect(83, y + 8, 6, 36)
    g.fillRect(167, y + 8, 6, 36)
  }
  // Crisp outer blue-white steel deck edges
  g.fillStyle = "#d9e8f5"
  g.fillRect(4, 0, 5, 256)
  g.fillRect(247, 0, 5, 256)
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  ;(tex as unknown as { repeat: { set(x: number, y: number): void } }).repeat.set(1, 1)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function makeWaterTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas")
  c.width = 256
  c.height = 256
  const g = c.getContext("2d")!
  g.fillStyle = "#164666"
  g.fillRect(0, 0, 256, 256)
  for (let y = 0; y < 256; y += 22) {
    g.fillStyle = y % 44 === 0 ? "rgba(130,205,235,0.22)" : "rgba(32,112,148,0.28)"
    g.fillRect(0, y, 256, 8)
  }
  for (let i = 0; i < 32; i++) {
    g.fillStyle = "rgba(255,230,185,0.16)"
    g.fillRect((i * 67) % 256, (i * 43) % 256, 22, 3)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  ;(tex as unknown as { repeat: { set(x: number, y: number): void } }).repeat.set(6, 18)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function makeFinishBannerTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas")
  c.width = 256
  c.height = 64
  const g = c.getContext("2d")!
  for (let x = 0; x < 256; x += 16) {
    for (let y = 0; y < 64; y += 16) {
      g.fillStyle = ((x + y) / 16) % 2 === 0 ? "#f7eedb" : "#162434"
      g.fillRect(x, y, 16, 16)
    }
  }
  g.fillStyle = "rgba(22,36,52,0.82)"
  g.fillRect(36, 14, 184, 36)
  g.font = "700 22px Georgia, serif"
  g.fillStyle = "#ffd97d"
  g.textAlign = "center"
  g.textBaseline = "middle"
  g.fillText("WHARF ST FINISH", 128, 33)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

type RunnerRig = {
  group: THREE.Group
  body: THREE.Mesh
  head: THREE.Mesh
  legL: THREE.Mesh
  legR: THREE.Mesh
  armL: THREE.Mesh
  armR: THREE.Mesh
  boostRing: THREE.Mesh
}

function createRunnerRig(colour: string, isSelf: boolean): RunnerRig {
  const group = new THREE.Group()
  const coatMat = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.45 })
  const pantsMat = new THREE.MeshStandardMaterial({ color: "#1d2733", roughness: 0.7 })
  const skinMat = new THREE.MeshStandardMaterial({ color: "#e8be9e", roughness: 0.65 })
  const hairMat = new THREE.MeshStandardMaterial({ color: "#3b2c23", roughness: 0.75 })

  const legGeo = new THREE.BoxGeometry(0.18, 0.56, 0.18)
  const armGeo = new THREE.BoxGeometry(0.14, 0.48, 0.14)

  const legL = new THREE.Mesh(legGeo, pantsMat)
  legL.position.set(-0.14, 0.28, 0)
  const legR = new THREE.Mesh(legGeo, pantsMat)
  legR.position.set(0.14, 0.28, 0)

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.62, 0.28), coatMat)
  body.position.y = 0.86
  body.castShadow = true

  const armL = new THREE.Mesh(armGeo, coatMat)
  armL.position.set(-0.33, 0.88, 0)
  const armR = new THREE.Mesh(armGeo, coatMat)
  armR.position.set(0.33, 0.88, 0)

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 10, 8), skinMat)
  head.position.y = 1.4
  head.castShadow = true
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 6), hairMat)
  cap.position.y = 0.06
  cap.scale.set(1, 0.65, 1)
  head.add(cap)

  const boostRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.46, 0.05, 6, 18),
    new THREE.MeshBasicMaterial({ color: isSelf ? "#ffd97d" : colour, transparent: true, opacity: 0.7 }),
  )
  boostRing.rotation.x = Math.PI / 2
  boostRing.position.y = 0.08
  boostRing.visible = isSelf

  group.add(legL, legR, body, armL, armR, head, boostRing)
  return { group, body, head, legL, legR, armL, armR, boostRing }
}

function animateRunnerRig(rig: RunnerRig, r: BridgeRunnerState, timeSec: number, isSelf: boolean): void {
  rig.group.position.set(r.x, r.y, r.z)
  const sliding = r.slidingT > 0
  const airborne = r.y > 0.15
  const swing = airborne ? 0.55 : Math.sin(timeSec * (r.boostT > 0 ? 18 : 13)) * 0.72

  if (sliding) {
    rig.body.position.y = 0.42
    rig.body.rotation.x = -0.95
    rig.head.position.set(0, 0.72, -0.22)
    rig.legL.rotation.x = 1.25
    rig.legR.rotation.x = 1.25
    rig.armL.position.y = 0.52
    rig.armR.position.y = 0.52
  } else {
    rig.body.position.y = 0.86
    rig.body.rotation.x = r.stumbleT > 0 ? Math.sin(timeSec * 28) * 0.32 : r.boostT > 0 ? 0.24 : 0.1
    rig.head.position.set(0, 1.4, r.boostT > 0 ? 0.08 : 0)
    rig.legL.rotation.x = swing
    rig.legR.rotation.x = -swing
    rig.armL.position.y = 0.88
    rig.armR.position.y = 0.88
    rig.armL.rotation.x = -swing * 0.85
    rig.armR.rotation.x = swing * 0.85
  }

  rig.boostRing.visible = isSelf || r.boostT > 0
  if (r.boostT > 0) {
    const s = 1.15 + Math.sin(timeSec * 20) * 0.16
    rig.boostRing.scale.set(s, s, 1)
  } else {
    rig.boostRing.scale.set(1, 1, 1)
  }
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
        mat.dispose?.()
      }
    }
  })
  ;(renderer as unknown as { dispose?: () => void }).dispose?.()
}

type RivalEntry = {
  state: BridgeRunnerState
  rig: RunnerRig
  targetX: number
  targetY: number
  targetZ: number
  skill: number
}

export function openBlueBridgeOverlay(
  _host: HTMLElement,
  onFinish: (result: BlueBridgeResult) => void,
  onClose: () => void,
  coopSession: PartySession | null = null,
  playerIdentity?: MinigamePlayerIdentity,
): () => void {
  const selfIdentity = playerIdentity ?? fallbackMinigameIdentity("Runner", "#4d9cd0")
  let muted = false
  let audioCtx: AudioContext | null = null

  function tone(freq: number, dur = 0.16, type: OscillatorType = "sine", vol = 0.045): void {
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

  const initialBest = loadBlueBridgeBest()
  const overlay = mountMinigameOverlay("blue-bridge-overlay", "Blue Bridge Dash")
  overlay.innerHTML = `
    <div class="mg-stage">
      <canvas data-bb-canvas></canvas>
      <div class="mg-topbar">
        <div class="mg-topbar-row">
          <div class="mg-title-wrap">
            <div class="mg-title">Blue Bridge Dash</div>
            <div class="mg-subtitle">Johnson Street Bridge · Leap Rising Bascule Spans</div>
          </div>
          <div class="mg-topbar-group" data-bb-topbar>
            <button type="button" class="mg-btn" data-bb-mute>Sound: On</button>
            <button type="button" class="mg-btn" data-bb-close>Leave</button>
          </div>
        </div>
        <div class="mg-hud-row">
          <span class="mg-pill"><strong data-bb-dist>0</strong> / ${BRIDGE_FINISH_M} m</span>
          <span class="mg-pill">Time <strong data-bb-time>0.0s</strong></span>
          <span class="mg-pill">Gears <strong data-bb-gears>0</strong></span>
          <span class="mg-pill">Best <strong data-bb-best>${initialBest !== null ? `${initialBest.toFixed(1)}s` : "None"}</strong></span>
          <span class="mg-pill" data-bb-turbo style="display:none;color:#ffd97d;">TURBO!</span>
        </div>
      </div>
      <div class="mg-leaderboard" data-bb-board style="display:none;"></div>
      <div data-bb-banner style="position:absolute;inset:0;z-index:12;display:none;align-items:center;justify-content:center;pointer-events:none;text-align:center;padding:0 16px;font-size:clamp(1.35rem,6vw,2.5rem);font-weight:800;color:#7de3ff;text-shadow:0 4px 24px rgba(0,0,0,0.85);"></div>
      <div class="mg-controls">
        ${renderMinigameJoystickMarkup("data-bb-stick", { axis: "x", ariaLabel: "Slide left or right to change lanes" })}
        <div class="mg-pad-group">
          <button type="button" class="mg-pad small" data-bb-slide aria-label="Slide under obstacle">SLIDE</button>
          <button type="button" class="mg-pad primary" data-bb-jump aria-label="Jump or double jump">JUMP</button>
        </div>
      </div>
      <div class="mg-modal" data-bb-lobby>
        <div style="color:#6ec4ff;font-size:0.78rem;letter-spacing:0.1em;text-transform:uppercase;">Johnson Street · Iconic Blue Bridge</div>
        <h2 style="margin:0;font-family:Georgia,serif;font-size:1.55rem;color:#f7eedb;">Blue Bridge Dash</h2>
        <p style="margin:0;max-width:500px;font-size:0.86rem;color:#d6e2ec;line-height:1.45;">
          Sprint 400 metres across Victoria's bright blue steel bascule bridge toward Wharf Street. Dodge barricades and cyclists, slide beneath steel beams and seagulls, grab harbour coffees for turbo bursts, and launch off lifting drawbridge leaves!
        </p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:4px;">
          <button type="button" class="mg-btn accent" data-bb-solo style="min-height:44px;padding:8px 18px;">Play Solo (+ Runners)</button>
          <button type="button" class="mg-btn" data-bb-mp style="min-height:44px;padding:8px 18px;border-color:#6ec4ff;color:#6ec4ff;">Play Together (Online)</button>
        </div>
        <div style="font-size:0.74rem;color:#a8bfd4;">A/D or Swipe L/R switch lane · W/Space/Swipe Up jump · S/Swipe Down slide</div>
      </div>
      <div class="mg-modal" data-bb-gameover style="display:none;z-index:26;"></div>
    </div>
  `

  const stageEl = overlay.querySelector<HTMLElement>(".mg-stage")!
  const topbarGroup = overlay.querySelector<HTMLElement>("[data-bb-topbar]")!
  const canvas = overlay.querySelector<HTMLCanvasElement>("[data-bb-canvas]")!
  const distEl = overlay.querySelector<HTMLElement>("[data-bb-dist]")!
  const timeEl = overlay.querySelector<HTMLElement>("[data-bb-time]")!
  const gearsEl = overlay.querySelector<HTMLElement>("[data-bb-gears]")!
  const bestEl = overlay.querySelector<HTMLElement>("[data-bb-best]")!
  const turboEl = overlay.querySelector<HTMLElement>("[data-bb-turbo]")!
  const boardEl = overlay.querySelector<HTMLElement>("[data-bb-board]")!
  const bannerEl = overlay.querySelector<HTMLElement>("[data-bb-banner]")!
  const lobbyEl = overlay.querySelector<HTMLElement>("[data-bb-lobby]")!
  const gameOverEl = overlay.querySelector<HTMLElement>("[data-bb-gameover]")!
  const muteBtn = overlay.querySelector<HTMLButtonElement>("[data-bb-mute]")!

  // Three.js coastal twilight Blue Bridge scene
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" })
  renderer.setPixelRatio(minigamePixelRatio())
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.08
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap

  const scene = new THREE.Scene()
  scene.background = new THREE.Color("#1f3b5c")
  scene.fog = new THREE.FogExp2("#284a6e", 0.0085)

  const camera = new THREE.PerspectiveCamera(56, 1, 0.1, 220)
  const hemi = new THREE.HemisphereLight("#ffdfc2", "#1e3c58", 1.15)
  scene.add(hemi)
  const sun = new THREE.DirectionalLight("#ffe4bd", 1.2)
  sun.position.set(22, 28, -14)
  sun.castShadow = true
  const sSize = minigameShadowMapSize()
  sun.shadow.mapSize.set(sSize, sSize)
  scene.add(sun)

  // Warm sunset horizon glow plane at the far Wharf Street end
  const sunOrb = new THREE.Mesh(
    new THREE.CircleGeometry(22, 24),
    new THREE.MeshBasicMaterial({ color: "#ffc282", fog: false }),
  )
  sunOrb.position.set(28, 30, BRIDGE_FINISH_M + 115)
  sunOrb.lookAt(0, 4, 0)
  scene.add(sunOrb)

  // Inner Harbour Salish Sea water below the bridge
  const waterTex = makeWaterTexture()
  const waterMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(180, BRIDGE_FINISH_M + 180),
    new THREE.MeshStandardMaterial({ map: waterTex, roughness: 0.25, metalness: 0.35 }),
  )
  waterMesh.rotation.x = -Math.PI / 2
  waterMesh.position.set(0, -3.8, BRIDGE_FINISH_M * 0.5)
  scene.add(waterMesh)

  // Low-poly harbour floatplane/ferry cruising beneath the bascule spans
  const ferryGroup = new THREE.Group()
  const hull = new THREE.Mesh(
    new THREE.BoxGeometry(10, 1.4, 3.6),
    new THREE.MeshStandardMaterial({ color: "#f4f2ec", roughness: 0.55 }),
  )
  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 1.6, 2.8),
    new THREE.MeshStandardMaterial({ color: "#1d6fa5", roughness: 0.4 }),
  )
  cabin.position.y = 1.4
  ferryGroup.add(hull, cabin)
  ferryGroup.position.set(-28, -3.0, 99)
  scene.add(ferryGroup)

  // Shared vibrant Blue Bridge steel materials
  const blueSteel = new THREE.MeshStandardMaterial({
    color: "#2b88c4",
    emissive: "#0c3554",
    emissiveIntensity: 0.35,
    roughness: 0.34,
    metalness: 0.55,
  })
  const paleBlueSteel = new THREE.MeshStandardMaterial({
    color: "#5fb4ea",
    emissive: "#114166",
    emissiveIntensity: 0.25,
    roughness: 0.32,
    metalness: 0.5,
  })
  const darkBlueSteel = new THREE.MeshStandardMaterial({
    color: "#16527c",
    emissive: "#082338",
    emissiveIntensity: 0.3,
    roughness: 0.44,
    metalness: 0.58,
  })
  const deckTex = makeDeckTexture()
  const deckMat = new THREE.MeshStandardMaterial({ map: deckTex, roughness: 0.85 })
  const timberMat = new THREE.MeshStandardMaterial({ color: "#7b654d", roughness: 0.85 })
  const lampGlobeMat = new THREE.MeshStandardMaterial({
    color: "#fff1c7",
    emissive: "#ffca6b",
    emissiveIntensity: 1.4,
  })
  const hazardMat = new THREE.MeshStandardMaterial({
    color: "#ff5247",
    emissive: "#ff2d20",
    emissiveIntensity: 0.9,
  })

  // Dynamic course container rebuilt on each match start
  const courseGroup = new THREE.Group()
  scene.add(courseGroup)
  const runnersGroup = new THREE.Group()
  scene.add(runnersGroup)

  const selfRunner = createRunnerState(selfIdentity.id, selfIdentity.name, selfIdentity.colour, false, 0)
  const selfRig = createRunnerRig(selfIdentity.colour, true)
  runnersGroup.add(selfRig.group)

  let course: BridgeCourse = generateBridgeCourse(101)
  let rivals: RivalEntry[] = []
  let obstacleMeshes = new Map<number, THREE.Group>()
  let pickupMeshes = new Map<number, THREE.Mesh>()
  let basculeBeacons: THREE.Mesh[] = []
  let phase: "lobby" | "play" | "over" = "lobby"
  let isMultiplayer = false
  let elapsed = 0
  let finishedReported = false
  let closed = false
  let raf = 0
  let lastMs = performance.now()
  let lastHudMs = 0
  let laneDeltaQueued: -1 | 0 | 1 = 0
  let jumpQueued = false
  let slideQueued = false
  const playedGapBell = new Set<number>()
  const posSender = new ThrottledSender(85)

  function clearCourseGroup(): void {
    while (courseGroup.children.length > 0) {
      courseGroup.remove(courseGroup.children[0])
    }
    obstacleMeshes.clear()
    pickupMeshes.clear()
    basculeBeacons = []
  }

  function buildDeckSegment(zStart: number, zEnd: number): void {
    const len = zEnd - zStart
    if (len <= 0.1) return
    const segTex = makeDeckTexture()
    ;(segTex as unknown as { repeat: { set(x: number, y: number): void } }).repeat.set(1, Math.max(1, len / 10))
    const segMat = new THREE.MeshStandardMaterial({ map: segTex, roughness: 0.86 })
    const deck = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.36, len), segMat)
    deck.position.set(0, -0.18, (zStart + zEnd) * 0.5)
    deck.receiveShadow = true
    courseGroup.add(deck)

    // Timber side walkways
    const walkGeo = new THREE.BoxGeometry(0.9, 0.24, len)
    for (const s of [-1, 1] as const) {
      const w = new THREE.Mesh(walkGeo, timberMat)
      w.position.set(s * 4.25, -0.06, (zStart + zEnd) * 0.5)
      courseGroup.add(w)
    }
  }

  function buildBridgeEnvironment(activeCourse: BridgeCourse): void {
    clearCourseGroup()

    // Deck segments interrupted by the 4 rising bascule gaps
    let cursor = -10
    for (const bz of activeCourse.basculeZones) {
      buildDeckSegment(cursor, bz.gapStartZ)
      cursor = bz.gapEndZ

      // Tilting blue steel launch ramp leaf
      const rampLen = Math.hypot(bz.gapStartZ - bz.rampStartZ, 2.2)
      const rampPitch = Math.atan2(2.2, bz.gapStartZ - bz.rampStartZ)
      const rampMesh = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.32, rampLen), blueSteel)
      rampMesh.position.set(0, 0.94, (bz.rampStartZ + bz.gapStartZ) * 0.5)
      rampMesh.rotation.x = -rampPitch
      courseGroup.add(rampMesh)

      // Yellow caution stripe lip right before the water gap
      const lip = new THREE.Mesh(
        new THREE.BoxGeometry(7.6, 0.22, 0.45),
        new THREE.MeshStandardMaterial({ color: "#ffd97d", emissive: "#d99b26", emissiveIntensity: 0.45 }),
      )
      lip.position.set(0, 2.18, bz.gapStartZ - 0.15)
      courseGroup.add(lip)

      // Twin towering blue counterweight rings flanking the open bascule span
      const wheelGeo = new THREE.TorusGeometry(4.2, 0.38, 8, 24)
      const towerGeo = new THREE.BoxGeometry(0.95, 11, 0.95)
      for (const s of [-1, 1] as const) {
        const wheel = new THREE.Mesh(wheelGeo, paleBlueSteel)
        wheel.rotation.y = Math.PI / 2
        wheel.position.set(s * 5.05, 4.3, bz.gapStartZ - 1.5)
        courseGroup.add(wheel)
        const tower = new THREE.Mesh(towerGeo, darkBlueSteel)
        tower.position.set(s * 5.05, 5.4, bz.gapEndZ + 1.0)
        courseGroup.add(tower)
        const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), hazardMat.clone())
        beacon.position.set(s * 4.2, 3.6, bz.rampStartZ - 0.4)
        courseGroup.add(beacon)
        basculeBeacons.push(beacon)
      }

      // Opposite raised leaf pointing down toward landing deck for dramatic silhouette
      const farLeaf = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.3, 4.2), darkBlueSteel)
      farLeaf.position.set(0, 1.05, bz.gapEndZ + 0.8)
      farLeaf.rotation.x = 0.42
      courseGroup.add(farLeaf)
    }
    buildDeckSegment(cursor, activeCourse.lengthM + 26)

    // Iconic repeating blue steel truss side frames, arches & warm bridge lamps
    // Raised clear height (9.6 m) so the chase camera never clips overhead cross-beams on big bascule jumps
    const postGeo = new THREE.BoxGeometry(0.38, 9.6, 0.38)
    const chordGeo = new THREE.BoxGeometry(0.42, 0.42, 16)
    const crossGeo = new THREE.BoxGeometry(9.8, 0.34, 0.34)
    const diagGeo = new THREE.BoxGeometry(0.22, 10.6, 0.22)
    const poleGeo = new THREE.CylinderGeometry(0.06, 0.08, 3.0, 6)
    const globeGeo = new THREE.SphereGeometry(0.2, 8, 6)

    for (let z = 0; z <= activeCourse.lengthM + 10; z += 16) {
      const inGap = activeCourse.basculeZones.some((b) => z > b.gapStartZ - 1 && z < b.gapEndZ + 1)
      if (inGap) continue

      const cross = new THREE.Mesh(crossGeo, blueSteel)
      cross.position.set(0, 9.5, z)
      courseGroup.add(cross)

      for (const s of [-1, 1] as const) {
        const px = s * 4.75
        const post = new THREE.Mesh(postGeo, blueSteel)
        post.position.set(px, 4.7, z)
        courseGroup.add(post)

        const topChord = new THREE.Mesh(chordGeo, paleBlueSteel)
        topChord.position.set(px, 9.5, z + 8)
        courseGroup.add(topChord)

        const d1 = new THREE.Mesh(diagGeo, darkBlueSteel)
        d1.position.set(px, 4.8, z + 8)
        d1.rotation.x = 0.78
        courseGroup.add(d1)

        if (z % 32 === 0) {
          const pole = new THREE.Mesh(poleGeo, darkBlueSteel)
          pole.position.set(s * 4.15, 1.5, z)
          courseGroup.add(pole)
          const globe = new THREE.Mesh(globeGeo, lampGlobeMat)
          globe.position.set(s * 4.15, 3.05, z)
          courseGroup.add(globe)
        }
      }
    }

    // Wharf Street checkered Finish Arch at z = 400 m
    const finishPillarGeo = new THREE.BoxGeometry(0.75, 6.2, 0.75)
    for (const s of [-1, 1] as const) {
      const fp = new THREE.Mesh(finishPillarGeo, paleBlueSteel)
      fp.position.set(s * 4.3, 3.1, activeCourse.lengthM)
      courseGroup.add(fp)
    }
    const banner = new THREE.Mesh(
      new THREE.PlaneGeometry(8.8, 1.8),
      new THREE.MeshBasicMaterial({ map: makeFinishBannerTexture(), side: THREE.DoubleSide }),
    )
    banner.position.set(0, 5.1, activeCourse.lengthM)
    courseGroup.add(banner)

    // Obstacles
    for (const obs of activeCourse.obstacles) {
      if (obs.kind === "bascule_gap") continue
      const g = buildObstacleMesh(obs)
      courseGroup.add(g)
      obstacleMeshes.set(obs.id, g)
    }

    // Pickups (golden bridge gears + steaming harbour coffee cups)
    const gearGeo = new THREE.TorusGeometry(0.32, 0.1, 6, 12)
    const gearMat = new THREE.MeshStandardMaterial({
      color: "#ffd97d",
      emissive: "#d99b26",
      emissiveIntensity: 0.65,
      metalness: 0.8,
      roughness: 0.25,
    })
    const cupGeo = new THREE.CylinderGeometry(0.2, 0.16, 0.48, 8)
    const cupMat = new THREE.MeshStandardMaterial({
      color: "#f7eedb",
      emissive: "#ff9b42",
      emissiveIntensity: 0.45,
      roughness: 0.4,
    })
    for (const p of activeCourse.pickups) {
      const m = new THREE.Mesh(p.kind === "gear" ? gearGeo : cupGeo, p.kind === "gear" ? gearMat : cupMat)
      m.position.set(laneToX(p.lane), p.y, p.z)
      courseGroup.add(m)
      pickupMeshes.set(p.id, m)
    }
  }

  function buildObstacleMesh(obs: BridgeObstacle): THREE.Group {
    const g = new THREE.Group()
    const x = obs.lane === "all" ? 0 : laneToX(obs.lane)
    g.position.set(x, 0, obs.z)

    if (obs.kind === "barricade") {
      const orange = new THREE.MeshStandardMaterial({ color: "#f06a2b", roughness: 0.5 })
      const stripe = new THREE.MeshStandardMaterial({ color: "#fff8eb", roughness: 0.45 })
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.82, 0.45), orange)
      bar.position.y = 0.55
      bar.castShadow = true
      const mid = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.22, 0.48), stripe)
      mid.position.y = 0.68
      const legGeo = new THREE.BoxGeometry(0.16, 0.9, 0.42)
      const l1 = new THREE.Mesh(legGeo, darkBlueSteel)
      l1.position.set(-0.75, 0.45, 0)
      const l2 = new THREE.Mesh(legGeo, darkBlueSteel)
      l2.position.set(0.75, 0.45, 0)
      g.add(bar, mid, l1, l2)
    } else if (obs.kind === "overhead_beam") {
      const width = obs.widthLanes === 3 ? 7.6 : 2.15
      const beam = new THREE.Mesh(
        new THREE.BoxGeometry(width, 0.72, 0.46),
        new THREE.MeshStandardMaterial({ color: "#ffd23f", roughness: 0.42 }),
      )
      beam.position.y = 1.48
      beam.castShadow = true
      const postGeo = new THREE.BoxGeometry(0.18, 2.4, 0.18)
      const lp = new THREE.Mesh(postGeo, darkBlueSteel)
      lp.position.set(-width * 0.5, 1.2, 0)
      const rp = new THREE.Mesh(postGeo, darkBlueSteel)
      rp.position.set(width * 0.5, 1.2, 0)
      g.add(beam, lp, rp)
    } else if (obs.kind === "seagulls") {
      const birdMat = new THREE.MeshStandardMaterial({ color: "#f7fafc", roughness: 0.5 })
      for (const bx of [-0.55, 0, 0.55]) {
        const bird = new THREE.Group()
        const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), birdMat)
        body.scale.set(1, 0.65, 1.4)
        const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.05, 0.2), birdMat)
        wingL.position.x = -0.32
        wingL.rotation.z = 0.28
        const wingR = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.05, 0.2), birdMat)
        wingR.position.x = 0.32
        wingR.rotation.z = -0.28
        bird.add(body, wingL, wingR)
        bird.position.set(bx, 1.42 + (bx === 0 ? 0.12 : 0), 0)
        g.add(bird)
      }
    } else if (obs.kind === "cyclist") {
      const bikeMat = new THREE.MeshStandardMaterial({ color: "#d93829", roughness: 0.4 })
      const wheelMat = new THREE.MeshStandardMaterial({ color: "#1c2026", roughness: 0.7 })
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.55, 1.15), bikeMat)
      frame.position.y = 0.52
      const wGeo = new THREE.TorusGeometry(0.32, 0.06, 6, 12)
      const w1 = new THREE.Mesh(wGeo, wheelMat)
      w1.rotation.y = Math.PI / 2
      w1.position.set(0, 0.34, 0.48)
      const w2 = new THREE.Mesh(wGeo, wheelMat)
      w2.rotation.y = Math.PI / 2
      w2.position.set(0, 0.34, -0.48)
      const rider = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.65, 0.3),
        new THREE.MeshStandardMaterial({ color: "#36b37e", roughness: 0.55 }),
      )
      rider.position.set(0, 1.0, 0.02)
      const helmet = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 8, 6),
        new THREE.MeshStandardMaterial({ color: "#f7eedb", roughness: 0.35 }),
      )
      helmet.position.set(0, 1.48, 0.05)
      g.add(frame, w1, w2, rider, helmet)
    }

    return g
  }

  function clearRivals(): void {
    for (const r of rivals) runnersGroup.remove(r.rig.group)
    rivals = []
  }

  function startMatch(seed: number, mp: boolean, members: RoomMember[]): void {
    isMultiplayer = mp
    course = generateBridgeCourse(seed)
    buildBridgeEnvironment(course)
    clearRivals()
    playedGapBell.clear()

    Object.assign(selfRunner, createRunnerState(selfIdentity.id, selfIdentity.name, selfIdentity.colour, false, 0))
    elapsed = 0
    finishedReported = false
    phase = "play"
    lobbyEl.style.display = "none"
    gameOverEl.style.display = "none"
    boardEl.style.display = "block"
    bannerEl.style.display = "none"

    if (mp) {
      const others = members.filter((m) => m.id !== selfIdentity.id)
      others.forEach((m, idx) => {
        const lane = ([-1, 1, 0][idx % 3]) as BridgeLane
        const state = createRunnerState(m.id, m.name, m.colour, false, lane)
        const rig = createRunnerRig(m.colour, false)
        runnersGroup.add(rig.group)
        rivals.push({ state, rig, targetX: state.x, targetY: 0, targetZ: 0, skill: 0.85 })
      })
    } else {
      for (let i = 0; i < 3; i++) {
        const lane = (i === 0 ? -1 : i === 1 ? 1 : 0) as BridgeLane
        const name = AI_NAMES[(seed + i) % AI_NAMES.length]
        const col = AI_COLOURS[(seed + i) % AI_COLOURS.length]
        const state = createRunnerState(`bot_${i}`, name, col, true, lane)
        const rig = createRunnerRig(col, false)
        runnersGroup.add(rig.group)
        rivals.push({ state, rig, targetX: state.x, targetY: 0, targetZ: 0, skill: 0.72 + i * 0.1 })
      }
    }

    tone(587.33, 0.15, "triangle", 0.05)
    window.setTimeout(() => tone(880, 0.24, "sine", 0.05), 140)
  }

  function currentStandings(): BridgeStanding[] {
    return sortBridgeStandings([
      {
        id: selfRunner.id,
        name: `${selfRunner.name} (you)`,
        colour: selfRunner.colour,
        z: selfRunner.z,
        score: Math.round(selfRunner.score),
        finished: selfRunner.finished,
        finishTimeSec: selfRunner.finishTimeSec,
      },
      ...rivals.map((r) => ({
        id: r.state.id,
        name: r.state.name,
        colour: r.state.colour,
        z: r.state.z,
        score: Math.round(r.state.score),
        finished: r.state.finished,
        finishTimeSec: r.state.finishTimeSec,
      })),
    ])
  }

  function showGameOver(): void {
    if (finishedReported) return
    finishedReported = true
    phase = "over"
    const standings = currentStandings()
    const place = Math.max(1, standings.findIndex((s) => s.id === selfIdentity.id) + 1)
    const runTime = selfRunner.finishTimeSec ?? elapsed
    const best = selfRunner.finished ? saveBlueBridgeBest(runTime) : loadBlueBridgeBest()
    bestEl.textContent = best !== null ? `${best.toFixed(1)}s` : "None"
    gameOverEl.style.display = "flex"
    gameOverEl.innerHTML = `
      <div style="color:#6ec4ff;font-size:0.84rem;letter-spacing:0.08em;text-transform:uppercase;">
        Wharf Street Reached!
      </div>
      <h2 style="margin:0;font-family:Georgia,serif;font-size:1.6rem;color:#f7eedb;">
        #${place} · ${runTime.toFixed(1)}s
      </h2>
      <div style="font-size:0.84rem;color:#d6e2ec;">
        ${selfRunner.gears} golden gears · Score ${Math.round(selfRunner.score).toLocaleString()}
      </div>
      <div style="width:min(360px,92%);background:rgba(16,24,34,0.9);border:1px solid rgba(110,196,255,0.35);border-radius:10px;padding:10px 14px;display:flex;flex-direction:column;gap:5px;">
        ${standings
          .map(
            (s, i) => `<div style="display:flex;justify-content:space-between;align-items:center;font-size:0.82rem;">
              <span>#${i + 1} ${s.name}</span>
              <strong>${s.finished ? `${s.finishTimeSec?.toFixed(1)}s` : `${Math.round(s.z)} m`}</strong>
            </div>`,
          )
          .join("")}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;">
        <button type="button" class="mg-btn accent" data-bb-again style="min-height:44px;padding:8px 18px;">Run Again</button>
        <button type="button" class="mg-btn" data-bb-exit style="min-height:44px;padding:8px 16px;">Leave</button>
      </div>
    `
    gameOverEl.querySelector("[data-bb-again]")?.addEventListener("click", () => {
      const seed = Math.floor(Math.random() * 1_000_000) + 1
      if (isMultiplayer && lobby.isHost()) {
        lobby.client.send("match_start", { seed, members: lobby.getMembers() })
      }
      startMatch(seed, isMultiplayer, lobby.getMembers())
    })
    gameOverEl.querySelector("[data-bb-exit]")?.addEventListener("click", () => {
      cleanup()
      onClose()
    })
    onFinish({
      finished: selfRunner.finished,
      timeSec: Math.round(runTime * 10) / 10,
      distanceM: Math.round(selfRunner.z),
      score: Math.round(selfRunner.score),
      gears: selfRunner.gears,
      place,
      totalRunners: standings.length,
    })
  }

  const lobby = mountMinigameMultiplayerUi({
    overlay,
    stageEl,
    topbarGroup,
    gameId: "blue-bridge",
    gameTitle: "Blue Bridge Dash",
    identity: selfIdentity,
    defaultCode: coopSession?.code,
    startLabel: "Start Dash!",
    description: "Race friends across Victoria's Johnson Street Blue Bridge while bascule spans lift over the Inner Harbour.",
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
      } else if (env.type === "bb_state") {
        let rival = rivals.find((r) => r.state.id === env.from)
        if (!rival) {
          const col = typeof p.colour === "string" ? p.colour : "#6ec4ff"
          const name = typeof p.name === "string" ? p.name : "Runner"
          const state = createRunnerState(env.from, name, col, false, 0)
          const rig = createRunnerRig(col, false)
          runnersGroup.add(rig.group)
          rival = { state, rig, targetX: 0, targetY: 0, targetZ: 0, skill: 0.85 }
          rivals.push(rival)
        }
        rival.targetX = Number(p.x) || 0
        rival.targetY = Number(p.y) || 0
        rival.targetZ = Number(p.z) || rival.targetZ
        rival.state.slidingT = p.sliding ? 0.25 : 0
        rival.state.boostT = p.boost ? 0.5 : 0
        rival.state.score = Number(p.score) || rival.state.score
        rival.state.finished = Boolean(p.finished)
        if (typeof p.finishTimeSec === "number") rival.state.finishTimeSec = p.finishTimeSec
      }
    },
  })

  // Build preview bridge right away so the lobby backdrop looks awesome
  buildBridgeEnvironment(course)

  overlay.querySelector("[data-bb-solo]")?.addEventListener("click", () => {
    startMatch(Math.floor(Math.random() * 1_000_000) + 1, false, [])
  })
  overlay.querySelector("[data-bb-mp]")?.addEventListener("click", () => {
    lobbyEl.style.display = "none"
    lobby.open()
  })
  muteBtn.addEventListener("click", () => {
    muted = !muted
    muteBtn.textContent = muted ? "Sound: Off" : "Sound: On"
  })
  overlay.querySelector("[data-bb-close]")?.addEventListener("click", () => {
    cleanup()
    onClose()
  })

  // Horizontal thumbstick slider with re-arming step thresholds so releasing never snaps back a lane.
  // Screen-left is +X when running toward +Z.
  let stickStep: -2 | -1 | 0 | 1 | 2 = 0
  const unbindStick = bindMinigameJoystick(
    overlay.querySelector("[data-bb-stick]")!,
    ({ x }) => {
      if (Math.abs(x) < 0.16) {
        stickStep = 0
        return
      }
      if (x < -0.32) {
        if (stickStep >= 0) {
          laneDeltaQueued = 1
          stickStep = -1
        } else if (x < -0.78 && stickStep === -1) {
          laneDeltaQueued = 1
          stickStep = -2
        }
      } else if (x > 0.32) {
        if (stickStep <= 0) {
          laneDeltaQueued = -1
          stickStep = 1
        } else if (x > 0.78 && stickStep === 1) {
          laneDeltaQueued = -1
          stickStep = 2
        }
      }
    },
    { axis: "x" },
  )
  const slideBtn = overlay.querySelector("[data-bb-slide]")!
  const jumpBtn = overlay.querySelector("[data-bb-jump]")!
  const onSlideDown = (ev: Event) => {
    ev.preventDefault()
    slideQueued = true
  }
  const onJumpDown = (ev: Event) => {
    ev.preventDefault()
    jumpQueued = true
  }
  slideBtn.addEventListener("pointerdown", onSlideDown)
  jumpBtn.addEventListener("pointerdown", onJumpDown)

  // Touch swipe controls on the canvas
  let touchStartX = 0
  let touchStartY = 0
  const onTouchStart = (e: TouchEvent) => {
    if (!e.touches.length) return
    touchStartX = e.touches[0].clientX
    touchStartY = e.touches[0].clientY
  }
  const onTouchEnd = (e: TouchEvent) => {
    if (!e.changedTouches.length || phase !== "play") return
    const dx = e.changedTouches[0].clientX - touchStartX
    const dy = e.changedTouches[0].clientY - touchStartY
    if (Math.hypot(dx, dy) < 28) return
    if (Math.abs(dx) > Math.abs(dy)) {
      laneDeltaQueued = dx < 0 ? 1 : -1
    } else if (dy < 0) {
      jumpQueued = true
    } else {
      slideQueued = true
    }
  }
  canvas.addEventListener("touchstart", onTouchStart, { passive: true })
  canvas.addEventListener("touchend", onTouchEnd, { passive: true })

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.code === "Escape") {
      cleanup()
      onClose()
      return
    }
    if (e.code === "KeyA" || e.code === "ArrowLeft") {
      if (!e.repeat) laneDeltaQueued = 1
      e.preventDefault()
    } else if (e.code === "KeyD" || e.code === "ArrowRight") {
      if (!e.repeat) laneDeltaQueued = -1
      e.preventDefault()
    } else if (e.code === "Space" || e.code === "KeyW" || e.code === "ArrowUp") {
      if (!e.repeat) jumpQueued = true
      e.preventDefault()
    } else if (e.code === "KeyS" || e.code === "ArrowDown") {
      if (!e.repeat) slideQueued = true
      e.preventDefault()
    }
  }
  window.addEventListener("keydown", onKeyDown)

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

    // Gentle harbour water ripple and ferry cruise
    ;(waterTex as unknown as { offset: { x: number; y: number } }).offset.y = (now * 0.00018) % 1
    ferryGroup.position.x = -34 + ((now * 0.0045) % 68)

    // Flashing red crossing beacons at lifting bascule spans
    const blink = Math.sin(now * 0.012) > 0
    for (const b of basculeBeacons) {
      const mat = b.material as THREE.MeshStandardMaterial
      mat.emissiveIntensity = blink ? 1.8 : 0.25
    }

    if (phase === "play") {
      elapsed += dt
      const events = stepBridgeRunner(
        selfRunner,
        { laneDelta: laneDeltaQueued, jumpPressed: jumpQueued, slidePressed: slideQueued },
        course,
        dt,
        elapsed,
      )
      laneDeltaQueued = 0
      jumpQueued = false
      slideQueued = false

      if (events.jumped) tone(360, 0.12, "triangle", 0.04)
      if (events.slid) tone(210, 0.12, "sine", 0.035)
      if (events.rampLaunched) {
        tone(523.25, 0.22, "triangle", 0.06)
        window.setTimeout(() => tone(783.99, 0.26, "sine", 0.05), 90)
      }
      if (events.pickedGear) tone(940, 0.09, "sine", 0.04)
      if (events.pickedCoffee) {
        tone(659.25, 0.14, "triangle", 0.055)
        window.setTimeout(() => tone(987.77, 0.22, "triangle", 0.055), 80)
      }
      if (events.hitObstacle) tone(155, 0.22, "sawtooth", 0.045)
      if (events.splashed) tone(110, 0.34, "sawtooth", 0.055)

      // Warning bell chime as runner approaches a lifting bascule span
      for (const bz of course.basculeZones) {
        if (!playedGapBell.has(bz.id) && selfRunner.z > bz.rampStartZ - 18 && selfRunner.z < bz.gapStartZ) {
          playedGapBell.add(bz.id)
          tone(1046.5, 0.28, "sine", 0.05)
          window.setTimeout(() => tone(1046.5, 0.28, "sine", 0.045), 260)
        }
      }

      if (isMultiplayer && posSender.canSend(now, events.finishedNow || events.splashed)) {
        lobby.client.send("bb_state", {
          name: selfIdentity.name,
          colour: selfIdentity.colour,
          x: Math.round(selfRunner.x * 100) / 100,
          y: Math.round(selfRunner.y * 100) / 100,
          z: Math.round(selfRunner.z * 100) / 100,
          sliding: selfRunner.slidingT > 0,
          boost: selfRunner.boostT > 0,
          score: Math.round(selfRunner.score),
          finished: selfRunner.finished,
          finishTimeSec: selfRunner.finishTimeSec,
        })
      }

      // Move cyclists & flap seagulls; spin pickups
      for (const obs of course.obstacles) {
        if (obs.kind === "cyclist") {
          const m = obstacleMeshes.get(obs.id)
          if (m) m.position.z = obstacleCurrentZ(obs, elapsed)
        } else if (obs.kind === "seagulls") {
          const m = obstacleMeshes.get(obs.id)
          if (m) m.position.y = Math.sin(elapsed * 5.2 + obs.id) * 0.16
        }
      }
      for (const p of course.pickups) {
        const m = pickupMeshes.get(p.id)
        if (!m) continue
        m.visible = !p.collected
        if (!p.collected) {
          m.rotation.y += dt * (p.kind === "gear" ? 3.2 : 1.8)
        }
      }

      // Update AI & remote rivals
      for (const r of rivals) {
        if (r.state.isBot) {
          stepBridgeBot(r.state, course, dt, elapsed, r.skill)
        } else {
          const k = 1 - Math.exp(-dt * 12)
          r.state.x += (r.targetX - r.state.x) * k
          r.state.y += (r.targetY - r.state.y) * k
          r.state.z += (r.targetZ - r.state.z) * k
        }
        animateRunnerRig(r.rig, r.state, elapsed, false)
      }

      animateRunnerRig(selfRig, selfRunner, elapsed, true)

      if (elapsed < 1.2) {
        bannerEl.style.display = "flex"
        bannerEl.textContent = "GO!"
      } else {
        bannerEl.style.display = "none"
      }

      if (events.finishedNow) {
        tone(523.25, 0.2, "triangle", 0.06)
        window.setTimeout(() => tone(659.25, 0.2, "triangle", 0.06), 120)
        window.setTimeout(() => tone(783.99, 0.4, "sine", 0.06), 240)
        showGameOver()
      }

      if (now - lastHudMs >= 160) {
        lastHudMs = now
        distEl.textContent = `${Math.round(selfRunner.z)}`
        timeEl.textContent = `${elapsed.toFixed(1)}s`
        gearsEl.textContent = `${selfRunner.gears}`
        turboEl.style.display = selfRunner.boostT > 0 ? "inline-flex" : "none"
        const standings = currentStandings()
        boardEl.innerHTML = `
          <div style="color:#6ec4ff;font-weight:700;font-size:0.72rem;margin-bottom:3px;">BRIDGE RACE</div>
          ${standings
            .slice(0, 5)
            .map(
              (s, i) => `<div style="display:flex;justify-content:space-between;gap:8px;font-size:0.72rem;">
                <span>#${i + 1} ${s.name}</span>
                <strong>${s.finished ? `${s.finishTimeSec?.toFixed(1)}s` : `${Math.round(s.z)}m`}</strong>
              </div>`,
            )
            .join("")}
        `
      }

      // Dynamic chase camera slightly elevated behind the runner looking toward Wharf Street (+Z)
      const camGoalX = selfRunner.x * 0.42
      const camGoalY = Math.min(7.8, 4.9 + selfRunner.y * 0.48)
      const camGoalZ = selfRunner.z - (selfRunner.boostT > 0 ? 10.0 : 8.4)
      camera.position.lerp(new THREE.Vector3(camGoalX, camGoalY, camGoalZ), 1 - Math.exp(-dt * 8))
      camera.lookAt(selfRunner.x * 0.28, selfRunner.y + 1.45, selfRunner.z + 18)
    } else if (phase === "lobby") {
      // Sweeping scenic glide down the Blue Bridge while in lobby
      const glideZ = 42 + Math.sin(now * 0.00028) * 32
      camera.position.set(Math.sin(now * 0.00022) * 3.8, 5.8, glideZ)
      camera.lookAt(0, 2.5, glideZ + 48)
      animateRunnerRig(selfRig, selfRunner, now * 0.001, true)
    }

    renderer.render(scene, camera)
    raf = requestAnimationFrame(loop)
  }

  function cleanup(): void {
    if (closed) return
    closed = true
    cancelAnimationFrame(raf)
    unbindStick()
    slideBtn.removeEventListener("pointerdown", onSlideDown)
    jumpBtn.removeEventListener("pointerdown", onJumpDown)
    canvas.removeEventListener("touchstart", onTouchStart)
    canvas.removeEventListener("touchend", onTouchEnd)
    window.removeEventListener("keydown", onKeyDown)
    window.removeEventListener("resize", resize)
    lobby.dispose()
    deckMat.dispose()
    deckTex.dispose()
    disposeThree(scene, renderer)
    void audioCtx?.close?.()
    unmountMinigameOverlay(overlay)
  }

  raf = requestAnimationFrame(loop)
  return cleanup
}
