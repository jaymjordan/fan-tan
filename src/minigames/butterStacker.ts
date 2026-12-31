import * as THREE from "three"
import {
  fetchPartyButter,
  openPartyStream,
  sendPartyButter,
  startPartyButter,
  type ButterPayload,
  type PartySession,
} from "../game/party"
import {
  fitCameraForHorizontalSpan,
  minigamePixelRatio,
  minigameShadowMapSize,
  mountMinigameOverlay,
  unmountMinigameOverlay,
} from "./viewport"
import {
  fallbackMinigameIdentity,
  ThrottledSender,
  type MinigamePlayerIdentity,
} from "./netRoom"
import { mountMinigameMultiplayerUi } from "./lobbyUi"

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
  localX: number
  y: number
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

const W = 560
const PLATE_BASE_Y = 382
const PX_PER_METRE = 68
const SCALE = 1 / PX_PER_METRE

function makeCheckerTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas")
  c.width = 256
  c.height = 256
  const g = c.getContext("2d")!
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      g.fillStyle = (x + y) % 2 === 0 ? "#f7eedb" : "#b8352a"
      g.fillRect(x * 32, y * 32, 32, 32)
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  ;(tex as unknown as { repeat: { set(x: number, y: number): void } }).repeat.set(4, 2)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function makeWaffleTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas")
  c.width = 128
  c.height = 128
  const g = c.getContext("2d")!
  g.fillStyle = "#e2ab5c"
  g.fillRect(0, 0, 128, 128)
  g.fillStyle = "#a66f2b"
  for (let y = 8; y < 128; y += 20) {
    for (let x = 8; x < 128; x += 20) {
      g.fillRect(x, y, 12, 12)
    }
  }
  const tex = new THREE.CanvasTexture(c)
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

function createFoodMesh(
  spec: FoodSpec,
  sticky: boolean,
  waffleTex: THREE.CanvasTexture,
): THREE.Group {
  const g = new THREE.Group()
  const w = spec.w * SCALE
  const h = spec.h * SCALE

  if (spec.kind === "butter") {
    const mat = new THREE.MeshStandardMaterial({ color: spec.colour, roughness: 0.16, metalness: 0.05 })
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, w * 0.7), mat)
    m.position.y = h / 2
    m.castShadow = true
    m.receiveShadow = true
    g.add(m)
  } else if (spec.kind === "hotcake") {
    const mat = new THREE.MeshStandardMaterial({ color: spec.colour, roughness: 0.65 })
    const m = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.5, w * 0.48, h, 18), mat)
    m.position.y = h / 2
    m.castShadow = true
    m.receiveShadow = true
    g.add(m)
  } else if (spec.kind === "waffle") {
    const mat = new THREE.MeshStandardMaterial({ map: waffleTex, roughness: 0.55 })
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, w * 0.85), mat)
    m.position.y = h / 2
    m.castShadow = true
    m.receiveShadow = true
    g.add(m)
  } else if (spec.kind === "syrup") {
    const mat = new THREE.MeshStandardMaterial({ color: spec.colour, roughness: 0.12, metalness: 0.08 })
    const m = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.42, w * 0.52, h, 14), mat)
    m.position.y = h / 2
    m.castShadow = true
    g.add(m)
  } else {
    // Crab cake
    const mat = new THREE.MeshStandardMaterial({ color: spec.colour, roughness: 0.75 })
    const m = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.46, w * 0.48, h, 14), mat)
    m.position.y = h / 2
    m.castShadow = true
    m.receiveShadow = true
    g.add(m)
  }

  if (sticky) {
    const glaze = new THREE.Mesh(
      new THREE.CylinderGeometry(w * 0.46, w * 0.46, 0.04, 14),
      new THREE.MeshStandardMaterial({ color: "#8c3c14", roughness: 0.12 }),
    )
    glaze.position.y = h + 0.015
    g.add(glaze)
  }
  return g
}

/**
 * Opens the Butter Stacker 3D tactile physics minigame overlay in Market Square.
 */
export function openButterStackerOverlay(
  _host: HTMLElement,
  onFinish: (result: ButterStackerResult) => void,
  onClose: () => void,
  coopSession: PartySession | null = null,
  playerIdentity?: MinigamePlayerIdentity,
): () => void {
  const selfIdentity = playerIdentity ?? fallbackMinigameIdentity("Chef", "#f4d06f")
  const overlay = mountMinigameOverlay("butter-overlay", "Butter Stacker")
  overlay.innerHTML = `
    <div class="mg-stage">
      <canvas style="cursor:pointer;"></canvas>
      <div class="mg-topbar">
        <div class="mg-topbar-row">
          <div class="mg-title-wrap">
            <div class="mg-title">Butter Stacker</div>
            <div class="mg-subtitle">Market Square Diner · Space / Tap anywhere to drop</div>
          </div>
          <div class="mg-topbar-group">
            ${coopSession ? `<button type="button" class="mg-btn accent" data-bs-party>Stack-Off (${coopSession.code})</button>` : ""}
            <button type="button" class="mg-btn" data-bs-again>Reset</button>
            <button type="button" class="mg-btn" data-bs-mute>Sound: On</button>
            <button type="button" class="mg-btn" data-bs-close>Leave</button>
          </div>
        </div>
        <div class="mg-hud-row">
          <span class="mg-pill">Height <strong data-bs-height>0.00 m</strong></span>
          <span class="mg-pill">Pieces <strong data-bs-pieces>0</strong></span>
          <span class="mg-pill">Best <strong data-bs-best>0.00 m</strong></span>
          <span class="mg-pill">Sway <div class="mg-sway-track"><div class="mg-sway-fill" data-bs-sway-bar></div></div> <strong data-bs-sway>0%</strong></span>
          <span class="mg-pill">Next <strong data-bs-next>Hotcake</strong></span>
          <span class="mg-pill" data-bs-syrup style="display:none;color:#ffb74d;">Grip <strong data-bs-syrup-count>0</strong></span>
        </div>
      </div>
      <div class="mg-leaderboard" data-bs-board style="display:none;"></div>
      <div data-bs-banner style="position:absolute;top:calc(env(safe-area-inset-top) + 90px);left:50%;transform:translateX(-50%);z-index:11;padding:6px 14px;border-radius:999px;font-weight:700;font-size:0.84rem;display:none;pointer-events:none;white-space:nowrap;"></div>
      <div data-bs-perfect style="position:absolute;top:calc(env(safe-area-inset-top) + 128px);left:50%;transform:translateX(-50%);z-index:11;font-family:Georgia,serif;font-weight:700;font-size:1.25rem;color:#fff0a0;text-shadow:0 2px 10px rgba(0,0,0,0.65);display:none;pointer-events:none;">Perfect Centre!</div>
      <div class="mg-controls" style="justify-content:center;">
        <div class="mg-hint" data-bs-hint>Tap anywhere to drop from the skillet</div>
      </div>
      <div class="mg-modal" data-bs-gameover style="display:none;"></div>
    </div>
  `

  const canvas = overlay.querySelector("canvas")!
  const heightEl = overlay.querySelector<HTMLElement>("[data-bs-height]")!
  const piecesEl = overlay.querySelector<HTMLElement>("[data-bs-pieces]")!
  const bestEl = overlay.querySelector<HTMLElement>("[data-bs-best]")!
  const swayEl = overlay.querySelector<HTMLElement>("[data-bs-sway]")!
  const swayBarEl = overlay.querySelector<HTMLElement>("[data-bs-sway-bar]")!
  const nextEl = overlay.querySelector<HTMLElement>("[data-bs-next]")!
  const syrupEl = overlay.querySelector<HTMLElement>("[data-bs-syrup]")!
  const syrupCountEl = overlay.querySelector<HTMLElement>("[data-bs-syrup-count]")!
  const boardEl = overlay.querySelector<HTMLElement>("[data-bs-board]")!
  const hintEl = overlay.querySelector<HTMLElement>("[data-bs-hint]")!
  const bannerEl = overlay.querySelector<HTMLElement>("[data-bs-banner]")!
  const perfectEl = overlay.querySelector<HTMLElement>("[data-bs-perfect]")!
  const gameOverEl = overlay.querySelector<HTMLElement>("[data-bs-gameover]")!
  const muteBtn = overlay.querySelector<HTMLButtonElement>("[data-bs-mute]")!
  const againBtn = overlay.querySelector<HTMLButtonElement>("[data-bs-again]")!
  const partyBtn = overlay.querySelector<HTMLButtonElement>("[data-bs-party]")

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

  // Three.js scene
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" })
  renderer.setPixelRatio(minigamePixelRatio())
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.08
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap

  const scene = new THREE.Scene()
  scene.background = new THREE.Color("#8ec3e2")
  scene.fog = new THREE.FogExp2("#a7d1e8", 0.018)

  const camera = new THREE.PerspectiveCamera(42, 5 / 4, 0.2, 100)
  let camZ = 9.8
  camera.position.set(0, 2.5, camZ)
  camera.lookAt(0, 2.0, 0)

  const hemi = new THREE.HemisphereLight("#fff7e8", "#6b5544", 0.92)
  scene.add(hemi)
  const sun = new THREE.DirectionalLight("#fff1d4", 1.3)
  sun.position.set(6, 14, 10)
  sun.castShadow = true
  const shadowSize = minigameShadowMapSize()
  sun.shadow.mapSize.set(shadowSize, shadowSize)
  sun.shadow.camera.near = 2
  sun.shadow.camera.far = 40
  sun.shadow.camera.left = -8
  sun.shadow.camera.right = 8
  sun.shadow.camera.top = 14
  sun.shadow.camera.bottom = -4
  scene.add(sun)

  // Checkered porcelain diner counter & Inner Harbour + brick Market Square backdrop
  const checkerTex = makeCheckerTexture()
  const counterMesh = new THREE.Mesh(
    new THREE.BoxGeometry(11, 1.2, 4.2),
    new THREE.MeshStandardMaterial({ map: checkerTex, roughness: 0.22, metalness: 0.05 }),
  )
  counterMesh.position.set(0, -0.68, 0)
  counterMesh.receiveShadow = true
  scene.add(counterMesh)

  const harbourWater = new THREE.Mesh(
    new THREE.PlaneGeometry(46, 24),
    new THREE.MeshStandardMaterial({ color: "#3d7a9e", roughness: 0.16, metalness: 0.2 }),
  )
  harbourWater.rotation.x = -Math.PI / 2
  harbourWater.position.set(0, -0.4, -18)
  scene.add(harbourWater)

  const brickMat = new THREE.MeshStandardMaterial({ color: "#8a4236", roughness: 0.85 })
  const awningMat = new THREE.MeshStandardMaterial({ color: "#2d5c46", roughness: 0.7 })
  for (const sx of [-1, 1]) {
    const brickWall = new THREE.Mesh(new THREE.BoxGeometry(4.5, 22, 4), brickMat)
    brickWall.position.set(sx * 6.8, 10, -8)
    scene.add(brickWall)
    for (let y = 3.5; y <= 18; y += 5) {
      const awning = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.35, 1.4), awningMat)
      awning.position.set(sx * 5.0, y, -6.2)
      awning.rotation.x = 0.25
      scene.add(awning)
    }
  }

  // Fluffy clouds
  const cloudMat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.9 })
  const clouds: THREE.Group[] = []
  for (let i = 0; i < 6; i++) {
    const cg = new THREE.Group()
    for (const [cx, cy, r] of [
      [0, 0, 0.9],
      [-0.7, -0.15, 0.65],
      [0.75, -0.1, 0.7],
    ]) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), cloudMat)
      puff.position.set(cx, cy, 0)
      cg.add(puff)
    }
    cg.position.set(-7 + i * 2.9, 4.5 + (i % 3) * 3.8, -16)
    scene.add(cg)
    clouds.push(cg)
  }

  // Wobbling diner plate & tower pivot
  const towerGroup = new THREE.Group()
  scene.add(towerGroup)

  const plateMat = new THREE.MeshStandardMaterial({ color: "#f6f4ee", roughness: 0.16, metalness: 0.06 })
  const plateMesh = new THREE.Mesh(new THREE.CylinderGeometry(1.32, 1.05, 0.14, 24), plateMat)
  plateMesh.position.y = -0.02
  plateMesh.receiveShadow = true
  plateMesh.castShadow = true
  towerGroup.add(plateMesh)

  const stackGroup = new THREE.Group()
  towerGroup.add(stackGroup)

  // Overhead swinging 3D cast-iron skillet
  const skilletGroup = new THREE.Group()
  const ironMat = new THREE.MeshStandardMaterial({ color: "#282c34", roughness: 0.45, metalness: 0.7 })
  const brassMat = new THREE.MeshStandardMaterial({ color: "#cfa252", roughness: 0.28, metalness: 0.85 })
  const skilletPan = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.75, 0.16, 18), ironMat)
  skilletPan.castShadow = true
  const skilletHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.95, 8), brassMat)
  skilletHandle.rotation.z = Math.PI / 2
  skilletHandle.position.set(1.15, 0.02, 0)
  skilletGroup.add(skilletPan, skilletHandle)
  scene.add(skilletGroup)

  // 3D Seagull hazard
  const gullGroup = new THREE.Group()
  const gullBody = new THREE.Mesh(
    new THREE.SphereGeometry(0.26, 10, 8),
    new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.4 }),
  )
  gullBody.scale.set(1.4, 0.8, 0.8)
  const gullWingL = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.04, 0.22), new THREE.MeshStandardMaterial({ color: "#e8edf5" }))
  gullWingL.position.set(0, 0.05, 0.28)
  const gullWingR = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.04, 0.22), new THREE.MeshStandardMaterial({ color: "#e8edf5" }))
  gullWingR.position.set(0, 0.05, -0.28)
  gullGroup.add(gullBody, gullWingL, gullWingR)
  gullGroup.visible = false
  scene.add(gullGroup)

  const waffleTex = makeWaffleTexture()

  function resize(): void {
    const rect = canvas.getBoundingClientRect()
    const w = Math.max(1, Math.floor(rect.width))
    const h = Math.max(1, Math.floor(rect.height))
    const aspect = w / h
    renderer.setSize(w, h, false)
    camera.aspect = aspect
    const framed = fitCameraForHorizontalSpan({
      aspect,
      baseFov: 42,
      narrowFov: 52,
      minHalfWidth: 3.85,
      minDistance: 9.8,
      maxDistance: 18.5,
    })
    const camWithFov = camera as unknown as { fov: number; updateProjectionMatrix(): void }
    camWithFov.fov = framed.fov
    camZ = framed.distance
    camWithFov.updateProjectionMatrix()
  }
  const resizeObs = new ResizeObserver(resize)
  resizeObs.observe(canvas)
  resize()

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
  let collapsePieces: Array<{ x: number; y: number; vx: number; vy: number; rot: number; vr: number; spec: FoodSpec; mesh: THREE.Group }> = []
  let heightM = 0
  let perfectFlash = 0

  let hazardWarn: { kind: HazardKind; timer: number } | null = null
  let hazardActive: { kind: HazardKind; timer: number; dir: number; gullX: number } | null = null
  let nextHazardAt = 5

  let partyMode = false
  let partyStartAt = 0
  let partyEndAt = 0
  let selfId = ""
  let remotePlayers: ButterPayload["players"] = []
  let lastSyncMs = 0

  let stackMeshes: THREE.Group[] = []
  let fallingMesh: THREE.Group | null = null
  let nextPreviewMesh: THREE.Group | null = null

  function clearGroup(g: THREE.Group): void {
    const rm = g as unknown as { remove(o: THREE.Object3D): void }
    while (g.children.length) rm.remove(g.children[0])
  }

  function refreshNextPreview(): void {
    if (nextPreviewMesh) {
      ;(skilletGroup as unknown as { remove(o: THREE.Object3D): void }).remove(nextPreviewMesh)
    }
    nextPreviewMesh = createFoodMesh(nextSpec, false, waffleTex)
    nextPreviewMesh.position.y = -nextSpec.h * SCALE - 0.1
    skilletGroup.add(nextPreviewMesh)
  }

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
    if (fallingMesh) {
      ;(scene as unknown as { remove(o: THREE.Object3D): void }).remove(fallingMesh)
      fallingMesh = null
    }
    clearGroup(stackGroup)
    for (const cp of collapsePieces) {
      ;(scene as unknown as { remove(o: THREE.Object3D): void }).remove(cp.mesh)
    }
    stackMeshes = []
    collapsePieces = []
    nextSpec = pickNextFood(0)
    refreshNextPreview()
    skilletX = W * 0.5
    skilletDir = 1
    skilletSpeed = 165
    stickyCharges = 0
    towerAngle = 0
    towerAngVel = 0
    swayPct = 0
    camY = 0
    collapsed = false
    heightM = 0
    perfectFlash = 0
    hazardWarn = null
    hazardActive = null
    nextHazardAt = 5
    gameOverEl.style.display = "none"
    hintEl.style.opacity = "1"
    againBtn.textContent = "Reset"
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
    fallingMesh = createFoodMesh(nextSpec, false, waffleTex)
    scene.add(fallingMesh)
    sound(520, 0.08, "triangle", 0.03)
    nextSpec = pickNextFood(stack.length + 1)
    refreshNextPreview()
  }

  function triggerCollapse(): void {
    if (collapsed) return
    collapsed = true
    sound(125, 0.38, "sawtooth", 0.05)
    saved = saveButterBest(heightM, stack.length)
    clearGroup(stackGroup)
    stackMeshes = []
    collapsePieces = stack.map((p, idx) => {
      const m = createFoodMesh(p.spec, p.sticky, waffleTex)
      scene.add(m)
      return {
        x: W * 0.5 + p.localX + Math.sin(towerAngle) * p.y,
        y: PLATE_BASE_Y - p.y,
        vx: (Math.sin(towerAngle) * 180 + (idx % 2 === 0 ? -1 : 1) * 45) * (0.6 + idx * 0.08),
        vy: -80 - Math.random() * 110,
        rot: towerAngle,
        vr: (Math.random() - 0.5) * 6,
        spec: p.spec,
        mesh: m,
      }
    })
    gameOverEl.style.display = "flex"
    gameOverEl.innerHTML = `
      <div style="font-size:1.7rem;font-family:Georgia,serif;font-weight:700;color:#f7d458;">Timber! Butter Down!</div>
      <div style="font-size:1rem;color:#f7eedb;">Height: <strong>${heightM.toFixed(2)} m</strong> · Pieces: <strong>${stack.length}</strong> · Best: <strong>${saved.bestHeightM.toFixed(2)} m</strong></div>
      <div style="display:flex;gap:10px;margin-top:8px;flex-wrap:wrap;justify-content:center;">
        <button type="button" class="mg-btn accent" data-bs-modal-again style="min-height:44px;padding:8px 20px;font-size:0.9rem;">Stack Again</button>
        <button type="button" class="mg-btn" data-bs-modal-close style="min-height:44px;padding:8px 20px;font-size:0.9rem;">Leave Diner</button>
      </div>
    `
    gameOverEl.querySelector("[data-bs-modal-again]")?.addEventListener("click", () => resetGame(partyMode))
    gameOverEl.querySelector("[data-bs-modal-close]")?.addEventListener("click", () => {
      cleanup()
      onClose()
    })
    againBtn.textContent = "Reset"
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
  const sbButterSender = new ThrottledSender(180)
  let sbButterActive = false
  const sbLobby = mountMinigameMultiplayerUi({
    overlay,
    stageEl: overlay.querySelector<HTMLElement>(".mg-stage")!,
    topbarGroup: overlay.querySelector<HTMLElement>(".mg-topbar-group")!,
    gameId: "butter-stacker",
    gameTitle: "Butter Stacker",
    identity: selfIdentity,
    defaultCode: coopSession?.code,
    startLabel: "Start 90s Stack-Off",
    description: "Go head-to-head in a 90-second breakfast tower Stack-Off with live heights.",
    onStartMatch: () => {
      const startAt = Date.now()
      const endAt = startAt + 90_000
      sbButterActive = true
      selfId = selfIdentity.id
      partyStartAt = startAt
      partyEndAt = endAt
      remotePlayers = []
      sbLobby.client.send("match_start", { startAt, endAt })
      resetGame(true)
    },
    onMessage: (env) => {
      const p = (env.payload ?? {}) as Record<string, unknown>
      if (env.type === "match_start") {
        sbButterActive = true
        selfId = selfIdentity.id
        partyStartAt = Number(p.startAt) || Date.now()
        partyEndAt = Number(p.endAt) || partyStartAt + 90_000
        remotePlayers = []
        resetGame(true)
      } else if (env.type === "butter_state") {
        sbButterActive = true
        partyMode = true
        const id = env.from
        const entry = {
          id,
          name: typeof p.name === "string" ? p.name : "Chef",
          butter: {
            heightM: Number(p.heightM) || 0,
            pieces: Number(p.pieces) || 0,
            collapsed: Boolean(p.collapsed),
          },
          butterAt: Date.now(),
        }
        const idx = remotePlayers.findIndex((r) => r.id === id)
        if (idx >= 0) remotePlayers[idx] = entry
        else remotePlayers.push(entry)
      }
    },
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

  canvas.addEventListener("pointerdown", (ev) => {
    ev.preventDefault()
    if (collapsed) resetGame(partyMode)
    else dropFromSkillet()
  })
  againBtn.addEventListener("click", () => resetGame(partyMode))
  overlay.querySelector("[data-bs-close]")?.addEventListener("click", () => {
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
      skilletSpeed = Math.min(310, 165 + stack.length * 7.5)
      skilletX += skilletDir * skilletSpeed * dt
      if (skilletX > W - 82) {
        skilletX = W - 82
        skilletDir = -1
      } else if (skilletX < 82) {
        skilletX = 82
        skilletDir = 1
      }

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
            falling = null
            if (fallingMesh) {
              ;(scene as unknown as { remove(o: THREE.Object3D): void }).remove(fallingMesh)
              fallingMesh = null
            }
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

            const piece: StackedPiece = {
              spec: falling.spec,
              localX: relX,
              y: targetLocalY,
              slideVx: isSticky ? 0 : (relX - prevCenterLocalX) * falling.spec.slippery * 0.55,
              sticky: isSticky,
              bounceOffset: falling.spec.bounce * 16,
              bounceVel: 0,
            }
            stack.push(piece)
            const m = createFoodMesh(piece.spec, piece.sticky, waffleTex)
            stackGroup.add(m)
            stackMeshes.push(m)

            falling = null
            if (fallingMesh) {
              ;(scene as unknown as { remove(o: THREE.Object3D): void }).remove(fallingMesh)
              fallingMesh = null
            }
            heightM = Number(((targetLocalY + piece.spec.h) / PX_PER_METRE).toFixed(2))
            saved = saveButterBest(heightM, stack.length)
          }
        } else if (falling.y > PLATE_BASE_Y + 90) {
          falling = null
          if (fallingMesh) {
            ;(scene as unknown as { remove(o: THREE.Object3D): void }).remove(fallingMesh)
            fallingMesh = null
          }
          triggerCollapse()
        }
      }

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

      const topLocalY = stack.length ? stack[stack.length - 1].y + stack[stack.length - 1].spec.h : 0
      const targetCamY = Math.max(0, topLocalY - 190)
      camY += (targetCamY - camY) * Math.min(1, dt * 4.5)
    } else if (collapsed) {
      for (const cp of collapsePieces) {
        cp.vy += 880 * dt
        cp.x += cp.vx * dt
        cp.y += cp.vy * dt
        cp.rot += cp.vr * dt
        cp.mesh.position.set((cp.x - W * 0.5) * SCALE, (PLATE_BASE_Y - cp.y) * SCALE, 0)
        cp.mesh.rotation.z = -cp.rot
      }
    }

    if (partyMode && (sbButterActive || coopSession)) {
      if (sbButterActive && sbButterSender.canSend(now, collapsed)) {
        const ownEntry = {
          id: selfIdentity.id,
          name: selfIdentity.name,
          butter: { heightM, pieces: stack.length, collapsed },
          butterAt: Date.now(),
        }
        const idx = remotePlayers.findIndex((r) => r.id === selfIdentity.id)
        if (idx >= 0) remotePlayers[idx] = ownEntry
        else remotePlayers.push(ownEntry)
        sbLobby.client.send("butter_state", { name: selfIdentity.name, ...ownEntry.butter })
      } else if (coopSession && now - lastSyncMs >= 160) {
        lastSyncMs = now
        void sendPartyButter(coopSession, { heightM, pieces: stack.length, collapsed }).catch(() => {})
      }
    }

    // Update 3D scene
    const camM = camY * SCALE
    const hornShake = hazardActive?.kind === "horn" ? Math.sin(now * 0.06) * 0.08 : 0
    camera.position.set(hornShake, 2.5 + camM, camZ)
    camera.lookAt(0, 2.0 + camM, 0)

    towerGroup.position.x = hornShake
    towerGroup.rotation.z = -towerAngle

    for (let i = 0; i < stack.length; i++) {
      const p = stack[i]
      const m = stackMeshes[i]
      if (!m) continue
      m.position.set(p.localX * SCALE, (p.y - p.bounceOffset) * SCALE, 0)
    }

    if (falling && fallingMesh) {
      fallingMesh.position.set((falling.x - W * 0.5) * SCALE, (PLATE_BASE_Y - falling.y) * SCALE, 0)
    }

    skilletGroup.visible = !collapsed
    skilletGroup.position.set((skilletX - W * 0.5) * SCALE, camM + 4.7, 0)

    gullGroup.visible = hazardActive?.kind === "gull"
    if (gullGroup.visible && hazardActive) {
      gullGroup.position.set((hazardActive.gullX - W * 0.5) * SCALE, camM + 3.2, -1.2)
      gullWingL.rotation.x = Math.sin(now * 0.024) * 0.5
      gullWingR.rotation.x = -Math.sin(now * 0.024) * 0.5
    }

    for (let i = 0; i < clouds.length; i++) {
      clouds[i].position.x = ((-7 + i * 2.9 + now * 0.0004) % 18) - 9
    }

    // Banners
    if (hazardWarn || hazardActive) {
      const label = HAZARD_LABELS[(hazardWarn ?? hazardActive)!.kind]
      bannerEl.style.display = "block"
      bannerEl.style.background = hazardWarn ? "#f0b43c" : "#d74132"
      bannerEl.style.color = "#14161c"
      bannerEl.textContent = hazardWarn ? `Heads up: ${label}` : label
    } else {
      bannerEl.style.display = "none"
    }

    if (perfectFlash > 0.05) {
      perfectEl.style.display = "block"
      perfectEl.style.opacity = String(perfectFlash)
    } else {
      perfectEl.style.display = "none"
    }

    const swayCol = swayPct > 70 ? "#e57373" : swayPct > 40 ? "#ffb74d" : "#7dcea0"
    heightEl.textContent = `${heightM.toFixed(2)} m`
    piecesEl.textContent = String(stack.length)
    bestEl.textContent = `${saved.bestHeightM.toFixed(2)} m`
    swayEl.textContent = `${swayPct}%`
    swayEl.style.color = swayCol
    swayBarEl.style.width = `${swayPct}%`
    swayBarEl.style.background = swayCol
    nextEl.textContent = nextSpec.label
    if (stickyCharges > 0) {
      syrupEl.style.display = "inline-flex"
      syrupCountEl.textContent = String(stickyCharges)
    } else {
      syrupEl.style.display = "none"
    }
    hintEl.style.opacity = stack.length >= 2 || collapsed ? "0" : "1"

    if (partyMode && remotePlayers.length) {
      const sorted = [...remotePlayers].sort((a, b) => b.butter.heightM - a.butter.heightM)
      boardEl.style.display = "block"
      boardEl.innerHTML = `
        <div style="color:#f7d458;font-weight:700;margin-bottom:4px;">Stack-Off (${partyTimeLeft !== null ? `${Math.ceil(partyTimeLeft)}s` : "Live"})</div>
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
      `
    } else {
      boardEl.style.display = "none"
    }

    renderer.render(scene, camera)
    raf = requestAnimationFrame(frame)
  }

  function cleanup(): void {
    cancelAnimationFrame(raf)
    resizeObs.disconnect()
    if (closeStream) closeStream()
    if (pollTimer) window.clearInterval(pollTimer)
    sbLobby.dispose()
    window.removeEventListener("keydown", onKeyDown)
    if (audioCtx) void audioCtx.close().catch(() => {})
    disposeThreeScene(scene, renderer)
    unmountMinigameOverlay(overlay)
  }

  raf = requestAnimationFrame(frame)
  return cleanup
}
