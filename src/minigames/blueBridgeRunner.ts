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
  drawbridgeAngleDeg,
  drawbridgePhase,
  generateBridgeCourse,
  laneToX,
  obstacleCurrentZ,
  sortBridgeStandings,
  stepBridgeBot,
  stepBridgeRunner,
  type BasculeZone,
  type BridgeCourse,
  type BridgeLane,
  type BridgeObstacle,
  type BridgeRunnerState,
  type BridgeStanding,
} from "./blueBridgeLogic"
import { buildJohnsonRingRib } from "../world/blueBridge"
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
  g.fillStyle = "#2d343e"
  g.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 240; i++) {
    g.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.06)"
    g.fillRect((i * 53) % 256, (i * 29) % 256, 6, 4)
  }
  g.fillStyle = "rgba(245, 224, 130, 0.85)"
  for (let y = 0; y < 256; y += 64) {
    g.fillRect(83, y + 8, 6, 36)
    g.fillRect(167, y + 8, 6, 36)
  }
  g.fillStyle = "#e6eff7"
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
  g.fillStyle = "#081c33"
  g.fillRect(0, 0, 256, 256)
  for (let y = 0; y < 256; y += 22) {
    g.fillStyle = y % 44 === 0 ? "rgba(42,138,255,0.22)" : "rgba(18,74,148,0.24)"
    g.fillRect(0, y, 256, 6)
  }
  for (let i = 0; i < 36; i++) {
    g.fillStyle = "rgba(110,190,255,0.18)"
    g.fillRect((i * 67) % 256, (i * 43) % 256, 24, 3)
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
      g.fillStyle = ((x + y) / 16) % 2 === 0 ? "#f7eedb" : "#0b1a2e"
      g.fillRect(x, y, 16, 16)
    }
  }
  g.fillStyle = "rgba(11,26,46,0.88)"
  g.fillRect(28, 12, 200, 40)
  g.strokeStyle = "#2ea8ff"
  g.lineWidth = 3
  g.strokeRect(28, 12, 200, 40)
  g.font = "700 22px Georgia, serif"
  g.fillStyle = "#eaf4ff"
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
    new THREE.MeshBasicMaterial({ color: isSelf ? "#5ab8ff" : colour, transparent: true, opacity: 0.78 }),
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

type DrawbridgeVisual = {
  zone: BasculeZone
  leafGroup: THREE.Group
  gateArmL: THREE.Group
  gateArmR: THREE.Group
  beaconL: THREE.Mesh
  beaconR: THREE.Mesh
  kickerMat: THREE.MeshStandardMaterial
  boatGroup: THREE.Group
}

export function openBlueBridgeOverlay(
  _host: HTMLElement,
  onFinish: (result: BlueBridgeResult) => void,
  onClose: () => void,
  coopSession: PartySession | null = null,
  playerIdentity?: MinigamePlayerIdentity,
): () => void {
  const selfIdentity = playerIdentity ?? fallbackMinigameIdentity("Runner", "#2ea8ff")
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
            <div class="mg-subtitle">Johnson Street Drawbridge · White Steel Ribs &amp; Blue Night Lights</div>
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
          <span class="mg-pill" data-bb-bridge style="color:#6ec4ff;">Bridge: Flat</span>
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
        <div style="color:#4caeff;font-size:0.78rem;letter-spacing:0.1em;text-transform:uppercase;">Victoria Inner Harbour · Night Drawbridge</div>
        <h2 style="margin:0;font-family:Georgia,serif;font-size:1.55rem;color:#f4f8fc;">Blue Bridge Dash</h2>
        <p style="margin:0;max-width:520px;font-size:0.86rem;color:#d6e4f2;line-height:1.45;">
          Sprint 400 metres across Victoria's white rolling-ring drawbridge glowing electric blue at night. When a leaf rises between <strong>6° and 36°</strong>, launch off its tip for a <strong>+150 Drawbridge Leap</strong>! When it towers upright at <strong>64°</strong> for sailboats, hit the glowing <strong>cyan bypass kicker</strong> lane.
        </p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:4px;">
          <button type="button" class="mg-btn accent" data-bb-solo style="min-height:44px;padding:8px 18px;">Play Solo (+ Runners)</button>
          <button type="button" class="mg-btn" data-bb-mp style="min-height:44px;padding:8px 18px;border-color:#4caeff;color:#4caeff;">Play Together (Online)</button>
        </div>
        <div style="font-size:0.74rem;color:#a0bdd8;">Slider or A/D switch lane · W/Space/Swipe Up jump · S/Swipe Down slide</div>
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
  const bridgeEl = overlay.querySelector<HTMLElement>("[data-bb-bridge]")!
  const bestEl = overlay.querySelector<HTMLElement>("[data-bb-best]")!
  const turboEl = overlay.querySelector<HTMLElement>("[data-bb-turbo]")!
  const boardEl = overlay.querySelector<HTMLElement>("[data-bb-board]")!
  const bannerEl = overlay.querySelector<HTMLElement>("[data-bb-banner]")!
  const lobbyEl = overlay.querySelector<HTMLElement>("[data-bb-lobby]")!
  const gameOverEl = overlay.querySelector<HTMLElement>("[data-bb-gameover]")!
  const muteBtn = overlay.querySelector<HTMLButtonElement>("[data-bb-mute]")!

  // Nighttime Victoria Inner Harbour scene with electric-blue architectural glow
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" })
  renderer.setPixelRatio(minigamePixelRatio())
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.12
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap

  const scene = new THREE.Scene()
  scene.background = new THREE.Color("#0b182c")
  scene.fog = new THREE.FogExp2("#0f223d", 0.0078)

  const camera = new THREE.PerspectiveCamera(56, 1, 0.1, 240)
  const hemi = new THREE.HemisphereLight("#7ab8ff", "#10233d", 1.05)
  scene.add(hemi)
  const moon = new THREE.DirectionalLight("#dceaff", 0.95)
  moon.position.set(22, 34, -18)
  moon.castShadow = true
  const sSize = minigameShadowMapSize()
  moon.shadow.mapSize.set(sSize, sSize)
  scene.add(moon)

  const blueFill = new THREE.DirectionalLight("#1e88ff", 0.85)
  blueFill.position.set(-18, 12, 16)
  scene.add(blueFill)

  // Glowing moon over the Inner Harbour far horizon
  const moonOrb = new THREE.Mesh(
    new THREE.CircleGeometry(14, 24),
    new THREE.MeshBasicMaterial({ color: "#dcecff", fog: false }),
  )
  moonOrb.position.set(-28, 42, BRIDGE_FINISH_M + 125)
  moonOrb.lookAt(0, 4, 0)
  scene.add(moonOrb)

  // Dark reflective Salish Sea water with blue night shimmer
  const waterTex = makeWaterTexture()
  const waterMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(200, BRIDGE_FINISH_M + 180),
    new THREE.MeshStandardMaterial({ map: waterTex, roughness: 0.22, metalness: 0.42 }),
  )
  waterMesh.rotation.x = -Math.PI / 2
  waterMesh.position.set(0, -3.8, BRIDGE_FINISH_M * 0.5)
  scene.add(waterMesh)

  // Authentic 2018 Johnson Street Bridge materials (satin white steel + vivid blue night LEDs)
  const whiteSteelMat = new THREE.MeshStandardMaterial({
    color: "#eef3f8",
    emissive: "#0c56db",
    emissiveIntensity: 0.48,
    roughness: 0.32,
    metalness: 0.34,
    side: THREE.DoubleSide,
  })
  const innerBlueGlowMat = new THREE.MeshStandardMaterial({
    color: "#d4ebff",
    emissive: "#0d74ff",
    emissiveIntensity: 2.0,
    roughness: 0.24,
  })
  const ledStripMat = new THREE.MeshStandardMaterial({
    color: "#bfe0ff",
    emissive: "#289eff",
    emissiveIntensity: 2.5,
    roughness: 0.2,
    side: THREE.DoubleSide,
  })
  const gearMat = new THREE.MeshStandardMaterial({ color: "#1e252e", roughness: 0.55, metalness: 0.68 })
  const concreteMat = new THREE.MeshStandardMaterial({ color: "#767c82", roughness: 0.88 })
  const zincMat = new THREE.MeshStandardMaterial({ color: "#9aa3ab", roughness: 0.44, metalness: 0.46 })
  const glassMat = new THREE.MeshStandardMaterial({
    color: "#5c9298",
    emissive: "#ffdca8",
    emissiveIntensity: 0.55,
    roughness: 0.16,
    metalness: 0.6,
  })
  const walkMat = new THREE.MeshStandardMaterial({ color: "#cfd5dc", roughness: 0.78 })
  const railMat = new THREE.MeshStandardMaterial({ color: "#3d4652", roughness: 0.45, metalness: 0.6 })
  const bollardGlowMat = new THREE.MeshStandardMaterial({
    color: "#fff4d6",
    emissive: "#ffd580",
    emissiveIntensity: 1.7,
  })
  const deckTex = makeDeckTexture()
  const deckMat = new THREE.MeshStandardMaterial({ map: deckTex, roughness: 0.85 })
  const hazardMat = new THREE.MeshStandardMaterial({
    color: "#ff5247",
    emissive: "#ff2d20",
    emissiveIntensity: 0.9,
  })
  const gateRedMat = new THREE.MeshStandardMaterial({ color: "#d93829", roughness: 0.4 })
  const gateWhiteMat = new THREE.MeshStandardMaterial({ color: "#f7f9fc", roughness: 0.4 })

  const courseGroup = new THREE.Group()
  scene.add(courseGroup)
  const runnersGroup = new THREE.Group()
  scene.add(runnersGroup)

  const selfRunner = createRunnerState(selfIdentity.id, selfIdentity.name, selfIdentity.colour, false, 0)
  const selfRig = createRunnerRig(selfIdentity.colour, true)
  runnersGroup.add(selfRig.group)

  let course: BridgeCourse = generateBridgeCourse(101)
  let rivals: RivalEntry[] = []
  let drawbridges: DrawbridgeVisual[] = []
  let obstacleMeshes = new Map<number, THREE.Group>()
  let pickupMeshes = new Map<number, THREE.Mesh>()
  let phase: "lobby" | "play" | "over" = "lobby"
  let isMultiplayer = false
  let elapsed = 0
  let finishedReported = false
  let closed = false
  let raf = 0
  let lastMs = performance.now()
  let lastHudMs = 0
  let bannerText = ""
  let bannerUntil = 0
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
    drawbridges = []
  }

  function buildFixedApproachSegment(zStart: number, zEnd: number): void {
    const len = zEnd - zStart
    if (len <= 0.1) return
    const segTex = makeDeckTexture()
    ;(segTex as unknown as { repeat: { set(x: number, y: number): void } }).repeat.set(1, Math.max(1, len / 10))
    const segMat = new THREE.MeshStandardMaterial({ map: segTex, roughness: 0.86 })
    const midZ = (zStart + zEnd) * 0.5

    const deck = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.36, len), segMat)
    deck.position.set(0, -0.18, midZ)
    deck.receiveShadow = true
    courseGroup.add(deck)

    // Modern cantilevered outer pedestrian/bike walkways with cable railings (NO boxy cage!)
    const walkGeo = new THREE.BoxGeometry(1.15, 0.24, len)
    const railGeo = new THREE.BoxGeometry(0.08, 0.08, len)
    const postGeo = new THREE.BoxGeometry(0.08, 1.15, 0.08)
    const poleGeo = new THREE.CylinderGeometry(0.05, 0.065, 3.1, 6)
    const fixtureGeo = new THREE.BoxGeometry(0.32, 0.12, 0.2)

    for (const s of [-1, 1] as const) {
      const w = new THREE.Mesh(walkGeo, walkMat)
      w.position.set(s * 4.38, -0.06, midZ)
      courseGroup.add(w)
      const topRail = new THREE.Mesh(railGeo, railMat)
      topRail.position.set(s * 4.9, 1.05, midZ)
      courseGroup.add(topRail)
      const midRail = new THREE.Mesh(railGeo, railMat)
      midRail.position.set(s * 4.9, 0.58, midZ)
      courseGroup.add(midRail)

      for (let z = Math.ceil(zStart / 8) * 8; z < zEnd; z += 8) {
        const post = new THREE.Mesh(postGeo, railMat)
        post.position.set(s * 4.9, 0.55, z)
        courseGroup.add(post)
        if (z % 24 === 0) {
          const pole = new THREE.Mesh(poleGeo, railMat)
          pole.position.set(s * 4.78, 1.55, z)
          courseGroup.add(pole)
          const lamp = new THREE.Mesh(fixtureGeo, bollardGlowMat)
          lamp.position.set(s * 4.68, 3.12, z)
          courseGroup.add(lamp)
        }
      }
    }
  }

  function buildDrawbridgeVisual(bz: BasculeZone): DrawbridgeVisual {
    // Concrete bascule pier beneath the rolling ring hinge
    const pier = new THREE.Mesh(new THREE.BoxGeometry(12.2, 4.4, 5.2), concreteMat)
    pier.position.set(0, -2.3, bz.hingeZ - 0.5)
    courseGroup.add(pier)

    // Rest pier on far side of the open harbour channel
    const restPier = new THREE.Mesh(new THREE.BoxGeometry(11.4, 4.4, 3.0), concreteMat)
    restPier.position.set(0, -2.3, bz.gapEndZ + 1.0)
    courseGroup.add(restPier)

    // Cantilevered silver-zinc & green-glass operator control house perched beside hinge
    const house = new THREE.Group()
    house.position.set(-6.8, 3.2, bz.hingeZ - 0.5)
    house.add(new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.8, 6.2), zincMat))
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.8, 4.8), glassMat)
    win.position.set(1.58, 0.1, 0)
    house.add(win)
    const roof = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.24, 6.6), railMat)
    roof.position.y = 1.48
    house.add(roof)
    courseGroup.add(house)

    // Pivoting single-leaf drawbridge assembly (hinged cleanly at local z = 0)
    const leafGroup = new THREE.Group()
    leafGroup.position.set(0, 0, bz.hingeZ)

    const leafTex = makeDeckTexture()
    ;(leafTex as unknown as { repeat: { set(x: number, y: number): void } }).repeat.set(1, 1.4)
    const leafDeck = new THREE.Mesh(
      new THREE.BoxGeometry(7.6, 0.34, bz.leafLen + 8.5),
      new THREE.MeshStandardMaterial({ map: leafTex, roughness: 0.85 }),
    )
    leafDeck.position.set(0, -0.17, (bz.leafLen + 8.5) * 0.5)
    leafGroup.add(leafDeck)

    // Cantilevered outer walkways attached directly to the lifting leaf
    for (const s of [-1, 1] as const) {
      const lw = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.24, bz.leafLen + 8.5), walkMat)
      lw.position.set(s * 4.32, -0.05, (bz.leafLen + 8.5) * 0.5)
      leafGroup.add(lw)
    }

    // Twin iconic 2018 white rolling-ring tapered trusses lit electric blue!
    for (const s of [-1, 1] as const) {
      const rib = buildJohnsonRingRib({
        spanLen: bz.leafLen + 7.2,
        ringRadius: 4.1,
        maxHeight: 8.8,
        ribThickness: 0.72,
        whiteMat: whiteSteelMat,
        innerBlueGlowMat,
        ledStripMat,
        gearMat,
      })
      rib.rotation.y = -Math.PI * 0.5
      rib.position.set(s * 4.05, 0.05, 0)
      leafGroup.add(rib)
    }
    courseGroup.add(leafGroup)

    // Animated red/white striped crossing gate arms + flashing warning beacons
    const makeGateArm = (side: -1 | 1): THREE.Group => {
      const pivot = new THREE.Group()
      pivot.position.set(side * 4.05, 1.25, bz.hingeZ - 1.6)
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.25, 0.24), railMat)
      post.position.set(side * 4.05, 0.62, bz.hingeZ - 1.6)
      courseGroup.add(post)
      for (let i = 0; i < 4; i++) {
        const seg = new THREE.Mesh(
          new THREE.BoxGeometry(0.14, 0.95, 0.14),
          i % 2 === 0 ? gateRedMat : gateWhiteMat,
        )
        seg.position.set(0, 0.5 + i * 0.95, 0)
        pivot.add(seg)
      }
      courseGroup.add(pivot)
      return pivot
    }
    const gateArmL = makeGateArm(1)
    const gateArmR = makeGateArm(-1)

    const beaconL = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), hazardMat.clone())
    beaconL.position.set(4.15, 3.0, bz.hingeZ - 1.6)
    const beaconR = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), hazardMat.clone())
    beaconR.position.set(-4.15, 3.0, bz.hingeZ - 1.6)
    courseGroup.add(beaconL, beaconR)

    // Glowing cyan-blue bypass kicker ramp in bz.bypassLane for beating 64 deg open drawbridges
    const kickerMat = new THREE.MeshStandardMaterial({
      color: "#38c6ff",
      emissive: "#0d8eff",
      emissiveIntensity: 0.75,
      roughness: 0.25,
    })
    const kicker = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.26, 2.8), kickerMat)
    kicker.position.set(laneToX(bz.bypassLane), 0.36, bz.hingeZ - 2.6)
    kicker.rotation.x = -0.34
    courseGroup.add(kicker)

    // Tall-masted Victoria sailboat gliding through the open harbour channel when bridge is high
    const boatGroup = new THREE.Group()
    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 1.1, 2.4),
      new THREE.MeshStandardMaterial({ color: "#f4f7fa", roughness: 0.45 }),
    )
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.12, 13.5, 6),
      new THREE.MeshStandardMaterial({ color: "#d4dde6", roughness: 0.4 }),
    )
    mast.position.set(0, 6.8, 0)
    const sail = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 8.6, 0.12),
      new THREE.MeshStandardMaterial({ color: "#eaf4ff", emissive: "#1a68c8", emissiveIntensity: 0.22 }),
    )
    sail.position.set(1.9, 6.6, 0)
    boatGroup.add(hull, mast, sail)
    boatGroup.position.set(-34, -3.1, bz.gapStartZ + 4.2)
    boatGroup.visible = false
    courseGroup.add(boatGroup)

    return { zone: bz, leafGroup, gateArmL, gateArmR, beaconL, beaconR, kickerMat, boatGroup }
  }

  function buildBridgeEnvironment(activeCourse: BridgeCourse): void {
    clearCourseGroup()

    let cursor = -10
    for (const bz of activeCourse.basculeZones) {
      buildFixedApproachSegment(cursor, bz.hingeZ)
      drawbridges.push(buildDrawbridgeVisual(bz))
      cursor = bz.gapEndZ
    }
    buildFixedApproachSegment(cursor, activeCourse.lengthM + 26)

    // Wharf Street checkered Finish Arch glowing electric blue
    const finishPillarGeo = new THREE.BoxGeometry(0.75, 6.2, 0.75)
    for (const s of [-1, 1] as const) {
      const fp = new THREE.Mesh(finishPillarGeo, whiteSteelMat)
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
      emissiveIntensity: 0.7,
      metalness: 0.8,
      roughness: 0.25,
    })
    const cupGeo = new THREE.CylinderGeometry(0.2, 0.16, 0.48, 8)
    const cupMat = new THREE.MeshStandardMaterial({
      color: "#f7eedb",
      emissive: "#ff9b42",
      emissiveIntensity: 0.5,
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
      const l1 = new THREE.Mesh(legGeo, railMat)
      l1.position.set(-0.75, 0.45, 0)
      const l2 = new THREE.Mesh(legGeo, railMat)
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
      const lp = new THREE.Mesh(postGeo, railMat)
      lp.position.set(-width * 0.5, 1.2, 0)
      const rp = new THREE.Mesh(postGeo, railMat)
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

  function flashBanner(text: string, durationMs = 1100): void {
    bannerText = text
    bannerUntil = performance.now() + durationMs
    bannerEl.style.display = "flex"
    bannerEl.textContent = text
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
    flashBanner("GO!", 1100)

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
      <div style="color:#4caeff;font-size:0.84rem;letter-spacing:0.08em;text-transform:uppercase;">
        Wharf Street Reached!
      </div>
      <h2 style="margin:0;font-family:Georgia,serif;font-size:1.6rem;color:#f4f8fc;">
        #${place} · ${runTime.toFixed(1)}s
      </h2>
      <div style="font-size:0.84rem;color:#d6e4f2;">
        ${selfRunner.gears} golden gears · Score ${Math.round(selfRunner.score).toLocaleString()}
      </div>
      <div style="width:min(360px,92%);background:rgba(12,22,38,0.92);border:1px solid rgba(76,174,255,0.4);border-radius:10px;padding:10px 14px;display:flex;flex-direction:column;gap:5px;">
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
    description: "Race friends across Victoria's white rolling-ring drawbridge glowing electric blue at night.",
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
          const col = typeof p.colour === "string" ? p.colour : "#4caeff"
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

  // Horizontal thumbstick slider with re-arming step thresholds (screen-left = +X)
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

    ;(waterTex as unknown as { offset: { x: number; y: number } }).offset.y = (now * 0.00018) % 1

    const animSec = phase === "lobby" ? now * 0.001 : elapsed
    const blink = Math.sin(now * 0.012) > 0

    // Animate every live rolling-bascule drawbridge leaf, barrier arm, warning beacon, kicker & sailboat
    for (const db of drawbridges) {
      const angDeg = drawbridgeAngleDeg(db.zone, animSec)
      const bridgePhase = drawbridgePhase(angDeg)
      // Negative X rotation curls the far +Z tip cleanly UPWARD into the night sky
      db.leafGroup.rotation.x = -(angDeg * Math.PI) / 180

      const gateDrop = Math.min(1, angDeg / 10)
      db.gateArmL.rotation.z = gateDrop * Math.PI * 0.48
      db.gateArmR.rotation.z = -gateDrop * Math.PI * 0.48

      const flashIntensity = angDeg > 4 && blink ? 2.1 : 0.2
      ;(db.beaconL.material as THREE.MeshStandardMaterial).emissiveIntensity = flashIntensity
      ;(db.beaconR.material as THREE.MeshStandardMaterial).emissiveIntensity = flashIntensity

      db.kickerMat.emissiveIntensity =
        bridgePhase === "open_high" ? 1.55 + Math.sin(now * 0.015) * 0.45 : bridgePhase === "launch" ? 0.9 : 0.35

      db.boatGroup.visible = angDeg > 22
      if (db.boatGroup.visible) {
        const boatU = (((animSec + db.zone.phaseOffset) % db.zone.cycleSec) / db.zone.cycleSec)
        db.boatGroup.position.x = -30 + ((boatU - 0.32) / 0.46) * 60
      }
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
      if (events.drawbridgeBonus) {
        flashBanner("DRAWBRIDGE LEAP! +150", 1200)
        tone(523.25, 0.2, "triangle", 0.06)
        window.setTimeout(() => tone(783.99, 0.28, "sine", 0.06), 90)
      } else if (events.bypassLaunched) {
        flashBanner("BYPASS KICKER! +100", 1100)
        tone(587.33, 0.18, "triangle", 0.055)
        window.setTimeout(() => tone(987.77, 0.24, "sine", 0.05), 80)
      }
      if (events.pickedGear) tone(940, 0.09, "sine", 0.04)
      if (events.pickedCoffee) {
        tone(659.25, 0.14, "triangle", 0.055)
        window.setTimeout(() => tone(987.77, 0.22, "triangle", 0.055), 80)
      }
      if (events.hitObstacle) tone(155, 0.22, "sawtooth", 0.045)
      if (events.splashed) tone(110, 0.34, "sawtooth", 0.055)

      for (const bz of course.basculeZones) {
        if (!playedGapBell.has(bz.id) && selfRunner.z > bz.hingeZ - 20 && selfRunner.z < bz.gapStartZ) {
          playedGapBell.add(bz.id)
          tone(1046.5, 0.28, "sine", 0.05)
          window.setTimeout(() => tone(1046.5, 0.28, "sine", 0.045), 260)
        }
      }

      if (isMultiplayer && posSender.canSend(now, events.finishedNow || events.splashed || events.rampLaunched)) {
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

      if (bannerText && now > bannerUntil) {
        bannerText = ""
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

        // Update live drawbridge telemetry pill for the nearest upcoming leaf
        const nextDb = course.basculeZones.find((b) => b.gapEndZ > selfRunner.z)
        if (nextDb) {
          const ang = Math.round(drawbridgeAngleDeg(nextDb, elapsed))
          const bp = drawbridgePhase(ang)
          if (bp === "closed") {
            bridgeEl.textContent = "Bridge: Flat"
            bridgeEl.style.color = "#8fd4a4"
          } else if (bp === "launch") {
            bridgeEl.textContent = `RISING ${ang}° · LAUNCH!`
            bridgeEl.style.color = "#52c4ff"
          } else {
            bridgeEl.textContent = `OPEN ${ang}° · KICKER!`
            bridgeEl.style.color = "#ffba5a"
          }
        } else {
          bridgeEl.textContent = "Sprint to Finish!"
          bridgeEl.style.color = "#ffd97d"
        }

        const standings = currentStandings()
        boardEl.innerHTML = `
          <div style="color:#4caeff;font-weight:700;font-size:0.72rem;margin-bottom:3px;">BRIDGE RACE</div>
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

      const camGoalX = selfRunner.x * 0.42
      const camGoalY = Math.min(8.2, 4.9 + selfRunner.y * 0.48)
      const camGoalZ = selfRunner.z - (selfRunner.boostT > 0 ? 10.2 : 8.6)
      camera.position.lerp(new THREE.Vector3(camGoalX, camGoalY, camGoalZ), 1 - Math.exp(-dt * 8))
      camera.lookAt(selfRunner.x * 0.28, selfRunner.y + 1.45, selfRunner.z + 18)
    } else if (phase === "lobby") {
      // Sweeping hero angle showcasing the rising white steel rolling-ring drawbridge glowing blue!
      const baseZ = course.basculeZones[0]?.hingeZ ?? 82
      const orbit = Math.sin(now * 0.00032) * 10.5
      camera.position.set(11.5 + orbit * 0.3, 6.2, baseZ - 26 + orbit * 0.4)
      camera.lookAt(0, 4.2, baseZ + 12)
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
