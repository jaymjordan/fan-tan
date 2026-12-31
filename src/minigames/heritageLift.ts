import * as THREE from "three"
import {
  fetchPartyLift,
  openPartyStream,
  sendPartyLift,
  startPartyLift,
  type LiftPayload,
  type PartySession,
} from "../game/party"
import {
  bindHoldButton,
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

export interface HeritageLiftResult {
  survivedAll: boolean
  floorsCleared: number
  score: number
  bestScore: number
  stampEarned: boolean
}

const LIFT_STORAGE_KEY = "lantern-days-heritage-lift-v1"

interface LiftSave {
  bestScore: number
  stampEarned: boolean
}

export function loadHeritageLiftSave(): LiftSave {
  try {
    const raw = JSON.parse(localStorage.getItem(LIFT_STORAGE_KEY) ?? "{}") as Partial<LiftSave>
    return {
      bestScore: typeof raw.bestScore === "number" ? raw.bestScore : 0,
      stampEarned: raw.stampEarned === true,
    }
  } catch {
    return { bestScore: 0, stampEarned: false }
  }
}

function saveHeritageLift(score: number, survivedAll: boolean): LiftSave {
  const prev = loadHeritageLiftSave()
  const next: LiftSave = {
    bestScore: Math.max(prev.bestScore, score),
    stampEarned: prev.stampEarned || survivedAll,
  }
  try {
    localStorage.setItem(LIFT_STORAGE_KEY, JSON.stringify(next))
  } catch {
    /* ignore */
  }
  return next
}

export interface FloorDef {
  id: number
  name: string
  subtitle: string
  accent: string
  epitaph: string
}

export const HERITAGE_FLOORS: FloorDef[] = [
  {
    id: 0,
    name: "Flooding Inner Harbour Basement",
    subtitle: "Climb crates and pipes above the rising tidewater.",
    accent: "#4fa3d1",
    epitaph: "Swamped in the basement while admiring a piece of cedar driftwood.",
  },
  {
    id: 1,
    name: "Seagull Rooftop",
    subtitle: "Dodge dive-bombing gulls and shelter under awnings.",
    accent: "#d9b96c",
    epitaph: "Out-manoeuvred by a Victoria gull with an eye for hot fries.",
  },
  {
    id: 2,
    name: "Zero-Gravity Museum Mammoth Hall",
    subtitle: "Float between pedestals and dodge rolling amber spheres.",
    accent: "#9f86d6",
    epitaph: "Bounced into an ancient amber sphere in slow motion.",
  },
  {
    id: 3,
    name: "Tilting Ferry Car Deck",
    subtitle: "Keep your footing as luggage carts slide port and starboard.",
    accent: "#6ec48c",
    epitaph: "Clipped by a runaway luggage cart on a rough crossing.",
  },
  {
    id: 4,
    name: "Runaway Bakery Oven",
    subtitle: "Step clear of glowing tiles and cinnamon steam vents.",
    accent: "#e56a48",
    epitaph: "Toasted like a sourdough loaf on the midnight bake.",
  },
  {
    id: 5,
    name: "Parliament Bell Tower",
    subtitle: "Leap and weave past swinging bronze pendulums.",
    accent: "#c9922a",
    epitaph: "Rung out by a swinging bronze pendulum at the top of the hour.",
  },
]

const CREW_COLOURS = ["#7dcea0", "#e57373", "#64b5f6", "#ffb74d", "#ba68c8", "#4dd0e1", "#f06292", "#aed581", "#ffd54f"]

interface Platform {
  x: number
  y: number
  w: number
}

interface HazardObj {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  kind: "driftwood" | "gull" | "shadow" | "amber" | "cart" | "steam"
  timer: number
}

const W = 720
const LIFT_LEFT = 80
const LIFT_RIGHT = 640
const LIFT_FLOOR = 372
const LIFT_TOP = 62
const SCALE = 0.02

function to3DX(x: number): number {
  return (x - W * 0.5) * SCALE
}

function to3DY(y: number): number {
  return (LIFT_FLOOR - y) * SCALE
}

function makeMahoganyTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas")
  c.width = 256
  c.height = 256
  const g = c.getContext("2d")!
  g.fillStyle = "#3a2115"
  g.fillRect(0, 0, 256, 256)
  for (let x = 0; x < 256; x += 32) {
    g.fillStyle = x % 64 === 0 ? "rgba(255,210,160,0.06)" : "rgba(0,0,0,0.14)"
    g.fillRect(x, 0, 16, 256)
    g.strokeStyle = "#22120a"
    g.lineWidth = 2
    g.strokeRect(x + 3, 8, 26, 240)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function makeFloorboardTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas")
  c.width = 256
  c.height = 256
  const g = c.getContext("2d")!
  g.fillStyle = "#4d3524"
  g.fillRect(0, 0, 256, 256)
  for (let y = 0; y < 256; y += 24) {
    g.fillStyle = y % 48 === 0 ? "rgba(255,220,170,0.07)" : "rgba(0,0,0,0.12)"
    g.fillRect(0, y, 256, 22)
    g.fillStyle = "#23170f"
    g.fillRect(0, y + 22, 256, 2)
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

interface CharacterRig {
  group: THREE.Group
  body: THREE.Mesh
  legL: THREE.Mesh
  legR: THREE.Mesh
  shadow: THREE.Mesh
}

function createCharacterRig(coatColour: string): CharacterRig {
  const group = new THREE.Group()
  const coatMat = new THREE.MeshStandardMaterial({ color: coatColour, roughness: 0.55 })
  const skinMat = new THREE.MeshStandardMaterial({ color: "#e0b39c", roughness: 0.65 })
  const pantsMat = new THREE.MeshStandardMaterial({ color: "#262c38", roughness: 0.8 })

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.44, 0.22), coatMat)
  body.position.y = 0.44
  body.castShadow = true

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), skinMat)
  head.position.y = 0.8
  head.castShadow = true

  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.24, 0.14), pantsMat)
  legL.position.set(-0.1, 0.12, 0)
  legL.castShadow = true
  const legR = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.24, 0.14), pantsMat)
  legR.position.set(0.1, 0.12, 0)
  legR.castShadow = true

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.24, 14),
    new THREE.MeshBasicMaterial({ color: "#000000", transparent: true, opacity: 0.38, depthWrite: false }),
  )
  shadow.rotation.x = -Math.PI / 2
  shadow.position.y = 0.02

  group.add(body, head, legL, legR, shadow)
  return { group, body, legL, legR, shadow }
}

/**
 * Opens The Heritage Lift 3D survival minigame overlay inside Market Square.
 */
export function openHeritageLiftOverlay(
  _host: HTMLElement,
  onFinish: (result: HeritageLiftResult) => void,
  onClose: () => void,
  coopSession: PartySession | null = null,
  playerIdentity?: MinigamePlayerIdentity,
): () => void {
  const selfIdentity = playerIdentity ?? fallbackMinigameIdentity("Rider", "#f4d06f")
  const overlay = mountMinigameOverlay("lift-overlay", "The Heritage Lift")
  overlay.innerHTML = `
    <div class="mg-stage">
      <canvas></canvas>
      <div class="mg-topbar">
        <div class="mg-topbar-row">
          <div class="mg-title-wrap">
            <div class="mg-title">The Heritage Lift</div>
            <div class="mg-subtitle">Market Square · WASD / Arrows · Space jump & dash</div>
          </div>
          <div class="mg-topbar-group">
            ${coopSession ? `<button type="button" class="mg-btn accent" data-lift-party>Party Ride (${coopSession.code})</button>` : ""}
            <button type="button" class="mg-btn" data-lift-mute>Sound: On</button>
            <button type="button" class="mg-btn" data-lift-close>Leave</button>
          </div>
        </div>
        <div class="mg-hud-row">
          <span class="mg-pill">Floor <strong data-lift-floor>1/5</strong></span>
          <span class="mg-pill" data-lift-time>20s</span>
          <span class="mg-pill">Score <strong data-lift-score>0</strong></span>
          <span class="mg-pill">Best <strong data-lift-best>0</strong></span>
          <span class="mg-pill" data-lift-crew-pill style="display:none;">Crew <strong data-lift-crew>1/1</strong></span>
        </div>
      </div>
      <div data-lift-banner style="position:absolute;inset:0;z-index:12;display:none;flex-direction:column;align-items:center;justify-content:center;gap:6px;background:rgba(14,11,9,0.78);backdrop-filter:blur(5px);text-align:center;padding:calc(env(safe-area-inset-top) + 64px) 18px calc(env(safe-area-inset-bottom) + 84px);pointer-events:none;"></div>
      <div class="mg-controls">
        <div class="mg-pad-group">
          <button type="button" class="mg-pad" data-lift-left aria-label="Move left">◀</button>
          <button type="button" class="mg-pad" data-lift-right aria-label="Move right">▶</button>
        </div>
        <div class="mg-pad-group">
          <button type="button" class="mg-pad primary" data-lift-jump aria-label="Jump and dash">JUMP</button>
        </div>
      </div>
    </div>
  `

  const canvas = overlay.querySelector("canvas")!
  const bannerEl = overlay.querySelector<HTMLElement>("[data-lift-banner]")!
  const floorEl = overlay.querySelector<HTMLElement>("[data-lift-floor]")!
  const timeEl = overlay.querySelector<HTMLElement>("[data-lift-time]")!
  const scoreEl = overlay.querySelector<HTMLElement>("[data-lift-score]")!
  const bestEl = overlay.querySelector<HTMLElement>("[data-lift-best]")!
  const crewPillEl = overlay.querySelector<HTMLElement>("[data-lift-crew-pill]")!
  const crewEl = overlay.querySelector<HTMLElement>("[data-lift-crew]")!
  const muteBtn = overlay.querySelector<HTMLButtonElement>("[data-lift-mute]")!
  const partyBtn = overlay.querySelector<HTMLButtonElement>("[data-lift-party]")

  let muted = false
  let audioCtx: AudioContext | null = null
  function tone(freq: number, dur = 0.14, type: OscillatorType = "sine", vol = 0.04): void {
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
      /* ignore audio blocked */
    }
  }

  muteBtn.addEventListener("click", () => {
    muted = !muted
    muteBtn.textContent = muted ? "Sound: Off" : "Sound: On"
  })

  // Three.js scene setup
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" })
  renderer.setPixelRatio(minigamePixelRatio())
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.08
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap

  const scene = new THREE.Scene()
  scene.background = new THREE.Color("#14100d")

  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.2, 80)
  camera.position.set(0, 3.6, 11.4)
  camera.lookAt(0, 2.9, 0)

  const hemi = new THREE.HemisphereLight("#ffe4b8", "#2b2018", 0.72)
  scene.add(hemi)
  const cabLight = new THREE.PointLight("#ffd699", 22, 18, 1.4)
  cabLight.position.set(0, 5.7, 1.2)
  cabLight.castShadow = true
  const shadowSize = minigameShadowMapSize()
  cabLight.shadow.mapSize.set(shadowSize, shadowSize)
  scene.add(cabLight)

  const backdropLight = new THREE.DirectionalLight("#c8dcf0", 0.65)
  backdropLight.position.set(-4, 8, -8)
  scene.add(backdropLight)

  // Elevator cab cutaway group (tilts on Floor 3)
  const cabGroup = new THREE.Group()
  scene.add(cabGroup)

  const cabW = (LIFT_RIGHT - LIFT_LEFT) * SCALE
  const cabH = (LIFT_FLOOR - LIFT_TOP) * SCALE
  const cabD = 3.2

  const mahogMat = new THREE.MeshStandardMaterial({ map: makeMahoganyTexture(), roughness: 0.52, metalness: 0.08 })
  const brassMat = new THREE.MeshStandardMaterial({ color: "#cfa252", roughness: 0.28, metalness: 0.85 })
  const floorMat = new THREE.MeshStandardMaterial({ map: makeFloorboardTexture(), roughness: 0.65 })

  const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(cabW + 0.4, 0.24, cabD + 0.4), floorMat)
  floorMesh.position.set(0, -0.12, 0)
  floorMesh.receiveShadow = true
  cabGroup.add(floorMesh)

  const ceilingMesh = new THREE.Mesh(new THREE.BoxGeometry(cabW + 0.4, 0.2, cabD + 0.4), mahogMat)
  ceilingMesh.position.set(0, cabH + 0.1, 0)
  cabGroup.add(ceilingMesh)

  // Overhead brass dome lamp
  const domeLamp = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 14, 10),
    new THREE.MeshStandardMaterial({ color: "#fff0c2", emissive: "#ffcf70", emissiveIntensity: 1.5 }),
  )
  domeLamp.position.set(0, cabH - 0.08, 0)
  cabGroup.add(domeLamp)

  // Side walls & open back doorway frame
  for (const sx of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.22, cabH, cabD), mahogMat)
    wall.position.set(sx * (cabW / 2 + 0.11), cabH / 2, 0)
    wall.receiveShadow = true
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.26, cabH + 0.2, 0.26), brassMat)
    pillar.position.set(sx * (cabW / 2 + 0.11), cabH / 2, cabD / 2)
    cabGroup.add(wall, pillar)
  }
  const backHeader = new THREE.Mesh(new THREE.BoxGeometry(cabW, 0.55, 0.25), mahogMat)
  backHeader.position.set(0, cabH - 0.27, -cabD / 2)
  cabGroup.add(backHeader)

  // Brass semicircular floor-dial needle above doorway
  const dialGroup = new THREE.Group()
  dialGroup.position.set(0, cabH + 0.45, cabD / 2)
  const dialPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.1, 18), brassMat)
  dialPlate.rotation.x = Math.PI / 2
  const dialFace = new THREE.Mesh(
    new THREE.CircleGeometry(0.48, 18),
    new THREE.MeshStandardMaterial({ color: "#231a12", roughness: 0.7 }),
  )
  dialFace.position.z = 0.06
  const dialNeedle = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, 0.4, 0.04),
    new THREE.MeshStandardMaterial({ color: "#e55b48", emissive: "#781f16" }),
  )
  dialNeedle.position.set(0, 0.16, 0.08)
  const needlePivot = new THREE.Group()
  needlePivot.add(dialNeedle)
  dialGroup.add(dialPlate, dialFace, needlePivot)
  scene.add(dialGroup)

  // Sliding 3D brass scissor-lattice gate
  const gateLeft = new THREE.Group()
  const gateRight = new THREE.Group()
  for (let i = 0; i < 6; i++) {
    const slatL = new THREE.Mesh(new THREE.BoxGeometry(0.06, cabH - 0.2, 0.06), brassMat)
    slatL.position.set(i * 0.45, cabH / 2, 0)
    gateLeft.add(slatL)
    const slatR = new THREE.Mesh(new THREE.BoxGeometry(0.06, cabH - 0.2, 0.06), brassMat)
    slatR.position.set(-i * 0.45, cabH / 2, 0)
    gateRight.add(slatR)
  }
  gateLeft.position.set(-cabW / 2 + 0.2, 0, cabD / 2 - 0.15)
  gateRight.position.set(cabW / 2 - 0.2, 0, cabD / 2 - 0.15)
  cabGroup.add(gateLeft, gateRight)

  // Floor set-piece backdrops (beyond -cabD/2)
  const outsideGroup = new THREE.Group()
  outsideGroup.position.set(0, 0, -cabD / 2 - 2.2)
  scene.add(outsideGroup)
  const outsideSkyMat = new THREE.MeshBasicMaterial({ color: "#2b425c" })
  const outsideBackdrop = new THREE.Mesh(new THREE.PlaneGeometry(24, 14), outsideSkyMat)
  outsideBackdrop.position.set(0, 3.5, -4)
  outsideGroup.add(outsideBackdrop)

  // Water mesh (Floor 0)
  const waterMesh = new THREE.Mesh(
    new THREE.BoxGeometry(cabW, 1, cabD - 0.2),
    new THREE.MeshStandardMaterial({
      color: "#388ec2",
      emissive: "#123854",
      transparent: true,
      opacity: 0.68,
      roughness: 0.15,
    }),
  )
  waterMesh.visible = false
  cabGroup.add(waterMesh)

  // Pendulum rigs (Floor 5)
  const pendulumGroup = new THREE.Group()
  const pendRigs: Array<{ pivot: THREE.Group }> = []
  for (const pxNorm of [0.34, 0.66]) {
    const pivot = new THREE.Group()
    pivot.position.set(to3DX(W * pxNorm), to3DY(LIFT_TOP), 0)
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 245 * SCALE, 8), brassMat)
    rod.position.y = -(245 * SCALE) / 2
    const bob = new THREE.Mesh(
      new THREE.CylinderGeometry(0.44, 0.44, 0.2, 16),
      new THREE.MeshStandardMaterial({ color: "#e6b84d", roughness: 0.22, metalness: 0.88 }),
    )
    bob.rotation.x = Math.PI / 2
    bob.position.y = -245 * SCALE
    bob.castShadow = true
    pivot.add(rod, bob)
    pendulumGroup.add(pivot)
    pendRigs.push({ pivot })
  }
  pendulumGroup.visible = false
  cabGroup.add(pendulumGroup)

  // Dynamic platforms, hot tiles, and hazard pools
  const floorContentGroup = new THREE.Group()
  cabGroup.add(floorContentGroup)
  const hotTileMeshes: Array<{ mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial }> = []
  const hazardMeshes: THREE.Mesh[] = []

  // Player & crew rigs
  const playerRig = createCharacterRig("#f0d78a")
  cabGroup.add(playerRig.group)
  const crewRigs = CREW_COLOURS.map((col) => {
    const r = createCharacterRig(col)
    r.group.visible = false
    cabGroup.add(r.group)
    return r
  })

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
      narrowFov: 54,
      minHalfWidth: 6.1,
      minDistance: 11.4,
      maxDistance: 21.5,
    })
    const camWithFov = camera as unknown as { fov: number; updateProjectionMatrix(): void }
    camWithFov.fov = framed.fov
    camera.position.set(0, 3.6, framed.distance)
    camera.lookAt(0, 2.9, 0)
    camWithFov.updateProjectionMatrix()
  }
  const resizeObs = new ResizeObserver(resize)
  resizeObs.observe(canvas)
  resize()

  let floorOrder: number[] = []
  let floorIdx = 0
  let phase: "transition" | "playing" | "ended" = "transition"
  let phaseTimer = 2.6
  const floorDuration = 20
  let score = 0
  let alive = true
  let survivedAll = false
  let epitaph = ""
  let saved = loadHeritageLiftSave()

  let px = W * 0.5
  let py = LIFT_FLOOR
  let vx = 0
  let vy = 0
  let grounded = true
  let dashCooldown = 0
  let invulnTimer = 0
  let styleCooldown = 0

  let waterY = LIFT_FLOOR + 24
  let deckTilt = 0
  let platforms: Platform[] = []
  let hazards: HazardObj[] = []
  let hotTiles: Array<{ x: number; w: number; warn: number; active: number }> = []
  let spawnTimer = 0

  let partyMode = false
  let partyStartAt = 0
  let selfId = ""
  let remotePlayers: LiftPayload["players"] = []
  let lastSyncMs = 0

  function pickRandomFloors(): number[] {
    const pool = [0, 1, 2, 3, 4, 5]
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[pool[i], pool[j]] = [pool[j], pool[i]]
    }
    return pool.slice(0, 5)
  }

  function clearFloor3D(): void {
    const g = floorContentGroup as unknown as { remove(o: THREE.Object3D): void }
    while (floorContentGroup.children.length) {
      g.remove(floorContentGroup.children[0])
    }
    hotTileMeshes.length = 0
    hazardMeshes.length = 0
  }

  function setupFloor(floorId: number): void {
    clearFloor3D()
    hazards = []
    hotTiles = []
    platforms = []
    waterY = LIFT_FLOOR + 30
    deckTilt = 0
    spawnTimer = 0.6
    invulnTimer = 0.8
    px = W * 0.5
    py = LIFT_FLOOR
    vx = 0
    vy = 0
    grounded = true

    const skyCols = ["#142838", "#6b9ed1", "#2b223d", "#2c4c63", "#381a12", "#3a2d20"]
    outsideSkyMat.color.set(skyCols[floorId] ?? "#242424")
    waterMesh.visible = floorId === 0
    pendulumGroup.visible = floorId === 5

    if (floorId === 0) {
      platforms = [
        { x: 130, y: 312, w: 110 },
        { x: 310, y: 274, w: 115 },
        { x: 485, y: 306, w: 110 },
        { x: 220, y: 224, w: 100 },
        { x: 415, y: 218, w: 105 },
      ]
    } else if (floorId === 1) {
      platforms = [
        { x: 135, y: 292, w: 120 },
        { x: 465, y: 292, w: 120 },
      ]
    } else if (floorId === 2) {
      platforms = [
        { x: 150, y: 305, w: 96 },
        { x: 315, y: 250, w: 96 },
        { x: 480, y: 305, w: 96 },
      ]
    } else if (floorId === 4) {
      const tileW = (LIFT_RIGHT - LIFT_LEFT) / 6
      for (let i = 0; i < 6; i++) {
        const t = { x: LIFT_LEFT + i * tileW, w: tileW - 4, warn: 0, active: 0 }
        hotTiles.push(t)
        const tMat = new THREE.MeshStandardMaterial({ color: "#3b2e2a", emissive: "#000000", roughness: 0.6 })
        const tileMesh = new THREE.Mesh(new THREE.BoxGeometry(t.w * SCALE, 0.08, cabD - 0.5), tMat)
        tileMesh.position.set(to3DX(t.x + t.w / 2), 0.04, 0)
        floorContentGroup.add(tileMesh)
        hotTileMeshes.push({ mesh: tileMesh, mat: tMat })
      }
    }

    const platMat = new THREE.MeshStandardMaterial({
      color: floorId === 1 ? "#8d3c32" : floorId === 2 ? "#7a7382" : "#7c5b34",
      roughness: 0.72,
    })
    for (const p of platforms) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(p.w * SCALE, 0.24, 1.5), platMat)
      mesh.position.set(to3DX(p.x + p.w / 2), to3DY(p.y) - 0.12, 0)
      mesh.castShadow = true
      mesh.receiveShadow = true
      floorContentGroup.add(mesh)
    }

    tone(587.33, 0.22, "sine", 0.05)
    setTimeout(() => tone(880, 0.28, "sine", 0.045), 110)
  }

  function startNewRun(customFloors?: number[], isParty = false): void {
    partyMode = isParty
    floorOrder = customFloors && customFloors.length === 5 ? customFloors : pickRandomFloors()
    floorIdx = 0
    score = 0
    alive = true
    survivedAll = false
    epitaph = ""
    phase = "transition"
    phaseTimer = 2.8
    clearFloor3D()
    waterMesh.visible = false
    pendulumGroup.visible = false
    tone(220, 0.16, "triangle", 0.03)
  }

  startNewRun()

  function applyLiftPayload(payload: LiftPayload): void {
    selfId = payload.selfId
    remotePlayers = payload.players.filter((p) => p.id !== selfId)
    if (payload.startAt > partyStartAt && payload.floors.length === 5) {
      partyStartAt = payload.startAt
      startNewRun(payload.floors, true)
      phaseTimer = Math.max(0.4, (payload.startAt - Date.now()) / 1000)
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
            void fetchPartyLift(coopSession).then(applyLiftPayload).catch(() => {})
          }, 160)
        }
      },
      undefined,
      applyLiftPayload,
    )
    void fetchPartyLift(coopSession).then(applyLiftPayload).catch(() => {})
  }

  partyBtn?.addEventListener("click", () => {
    if (!coopSession) return
    void startPartyLift(coopSession).catch(() => {})
  })
  const sbLiftSender = new ThrottledSender(120)
  let sbLiftActive = false
  const sbLobby = mountMinigameMultiplayerUi({
    overlay,
    stageEl: overlay.querySelector<HTMLElement>(".mg-stage")!,
    topbarGroup: overlay.querySelector<HTMLElement>(".mg-topbar-group")!,
    gameId: "heritage-lift",
    gameTitle: "The Heritage Lift",
    identity: selfIdentity,
    defaultCode: coopSession?.code,
    startLabel: "Start Crew Ride",
    description: "Ride the same 5 chaotic Market Square floors together and watch live crew silhouettes survive.",
    onStartMatch: () => {
      const floors = pickRandomFloors()
      const startAt = Date.now() + 2000
      sbLiftActive = true
      selfId = selfIdentity.id
      remotePlayers = []
      sbLobby.client.send("match_start", { floors, startAt })
      startNewRun(floors, true)
      phaseTimer = 2.0
    },
    onMessage: (env) => {
      const p = (env.payload ?? {}) as Record<string, unknown>
      if (env.type === "match_start") {
        const floors = Array.isArray(p.floors) ? (p.floors as number[]) : pickRandomFloors()
        sbLiftActive = true
        selfId = selfIdentity.id
        remotePlayers = []
        startNewRun(floors, true)
        phaseTimer = Math.max(0.4, ((Number(p.startAt) || Date.now() + 1800) - Date.now()) / 1000)
      } else if (env.type === "lift_state") {
        sbLiftActive = true
        partyMode = true
        const id = env.from
        const entry = {
          id,
          name: typeof p.name === "string" ? p.name : "Rider",
          lift: {
            x: Number(p.x) || 0,
            y: Number(p.y) || 0,
            alive: p.alive !== false,
            floor: Number(p.floor) || 0,
            score: Number(p.score) || 0,
          },
          liftAt: Date.now(),
        }
        const idx = remotePlayers.findIndex((r) => r.id === id)
        if (idx >= 0) remotePlayers[idx] = entry
        else remotePlayers.push(entry)
      }
    },
  })

  const keys = new Set<string>()
  let touchLeft = false
  let touchRight = false

  function triggerJump(): void {
    if (phase !== "playing" || !alive) return
    const floorId = floorOrder[floorIdx]
    const jumpVel = floorId === 2 ? -420 : -520
    if (grounded) {
      vy = jumpVel
      grounded = false
      tone(330, 0.1, "sine", 0.03)
    } else if (dashCooldown <= 0) {
      const dir = keys.has("KeyA") || keys.has("ArrowLeft") || touchLeft ? -1 : keys.has("KeyD") || keys.has("ArrowRight") || touchRight ? 1 : 0
      if (dir !== 0) vx = dir * 420
      vy = Math.min(vy, -180)
      dashCooldown = 1.0
      tone(440, 0.09, "triangle", 0.03)
    }
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.code === "Escape") {
      cleanup()
      onClose()
      return
    }
    keys.add(e.code)
    if (e.code === "Space" || e.code === "KeyW" || e.code === "ArrowUp") {
      triggerJump()
      e.preventDefault()
    }
    if (["ArrowLeft", "ArrowRight", "ArrowDown"].includes(e.code)) e.preventDefault()
  }
  const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code)
  window.addEventListener("keydown", onKeyDown)
  window.addEventListener("keyup", onKeyUp)

  overlay.querySelector("[data-lift-close]")?.addEventListener("click", () => {
    cleanup()
    onClose()
  })
  const lBtn = overlay.querySelector("[data-lift-left]")!
  const rBtn = overlay.querySelector("[data-lift-right]")!
  const jBtn = overlay.querySelector("[data-lift-jump]")!
  const unbindLeft = bindHoldButton(lBtn, (held) => { touchLeft = held })
  const unbindRight = bindHoldButton(rBtn, (held) => { touchRight = held })
  const onJumpDown = (ev: Event): void => {
    ev.preventDefault()
    triggerJump()
  }
  jBtn.addEventListener("pointerdown", onJumpDown)

  function knockOut(reason: string): void {
    if (!alive) return
    alive = false
    phase = "ended"
    survivedAll = false
    epitaph = reason
    saved = saveHeritageLift(score, false)
    tone(146.83, 0.35, "sawtooth", 0.045)
    onFinish({ survivedAll: false, floorsCleared: floorIdx, score, bestScore: saved.bestScore, stampEarned: saved.stampEarned })
  }

  let raf = 0
  let lastT = performance.now()

  function stepFloorHazards(floorId: number, dt: number, floorElapsed: number): void {
    spawnTimer -= dt
    styleCooldown = Math.max(0, styleCooldown - dt)

    if (floorId === 0) {
      waterY = LIFT_FLOOR + 20 - Math.min(130, floorElapsed * 7.2) + Math.sin(floorElapsed * 2.5) * 6
      if (spawnTimer <= 0) {
        spawnTimer = 1.6
        const fromLeft = Math.random() < 0.5
        hazards.push({
          x: fromLeft ? LIFT_LEFT - 20 : LIFT_RIGHT + 20,
          y: waterY - 8,
          vx: fromLeft ? 150 : -150,
          vy: 0,
          r: 14,
          kind: "driftwood",
          timer: 0,
        })
      }
      if (py > waterY + 6 && invulnTimer <= 0) {
        tone(190, 0.2, "triangle", 0.04)
        knockOut(HERITAGE_FLOORS[0].epitaph)
      }
    } else if (floorId === 1) {
      if (spawnTimer <= 0) {
        spawnTimer = 0.85
        const targetX = LIFT_LEFT + 40 + Math.random() * (LIFT_RIGHT - LIFT_LEFT - 80)
        hazards.push({ x: targetX, y: LIFT_FLOOR, vx: 0, vy: 0, r: 22, kind: "shadow", timer: 1.05 })
      }
      for (let i = hazards.length - 1; i >= 0; i--) {
        const h = hazards[i]
        if (h.kind === "shadow") {
          h.timer -= dt
          if (h.timer <= 0) {
            h.kind = "gull"
            h.y = LIFT_TOP - 20
            h.vy = 620
            tone(740, 0.08, "triangle", 0.025)
          }
        } else if (h.kind === "gull") {
          h.y += h.vy * dt
          const underAwning = platforms.some((p) => px >= p.x && px <= p.x + p.w && py > p.y)
          if (!underAwning && invulnTimer <= 0 && Math.hypot(h.x - px, h.y - (py - 14)) < h.r + 10) {
            knockOut(HERITAGE_FLOORS[1].epitaph)
          }
          if (h.y > LIFT_FLOOR + 20) hazards.splice(i, 1)
        }
      }
    } else if (floorId === 2) {
      if (spawnTimer <= 0) {
        spawnTimer = 1.05
        const fromLeft = Math.random() < 0.5
        hazards.push({
          x: fromLeft ? LIFT_LEFT - 18 : LIFT_RIGHT + 18,
          y: LIFT_TOP + 50 + Math.random() * 230,
          vx: fromLeft ? 190 : -190,
          vy: (Math.random() - 0.5) * 90,
          r: 17,
          kind: "amber",
          timer: 0,
        })
      }
    } else if (floorId === 3) {
      deckTilt = Math.sin(floorElapsed * 1.15) * 0.24
      vx += Math.sin(deckTilt) * 440 * dt
      if (spawnTimer <= 0) {
        spawnTimer = 1.15
        const fromLeft = deckTilt >= 0
        hazards.push({
          x: fromLeft ? LIFT_LEFT + 14 : LIFT_RIGHT - 14,
          y: LIFT_FLOOR - 14,
          vx: fromLeft ? 210 : -210,
          vy: 0,
          r: 16,
          kind: "cart",
          timer: 0,
        })
      }
    } else if (floorId === 4) {
      if (spawnTimer <= 0) {
        spawnTimer = 1.35
        const idx = Math.floor(Math.random() * hotTiles.length)
        const idx2 = (idx + 2 + Math.floor(Math.random() * 2)) % hotTiles.length
        hotTiles[idx].warn = 1.1
        hotTiles[idx2].warn = 1.1
        if (Math.random() < 0.55) {
          hazards.push({
            x: Math.random() < 0.5 ? LIFT_LEFT : LIFT_RIGHT,
            y: LIFT_FLOOR - 22,
            vx: Math.random() < 0.5 ? 195 : -195,
            vy: 0,
            r: 14,
            kind: "steam",
            timer: 0,
          })
        }
      }
      for (const tile of hotTiles) {
        if (tile.warn > 0) {
          tile.warn -= dt
          if (tile.warn <= 0) tile.active = 1.0
        } else if (tile.active > 0) {
          tile.active -= dt
          if (grounded && invulnTimer <= 0 && px >= tile.x && px <= tile.x + tile.w) {
            knockOut(HERITAGE_FLOORS[4].epitaph)
          }
        }
      }
    } else if (floorId === 5) {
      for (let i = 0; i < 2; i++) {
        const pivotX = i === 0 ? W * 0.34 : W * 0.66
        const ang = Math.sin(floorElapsed * 2.3 + i * Math.PI) * 0.85
        const bobX = pivotX + Math.sin(ang) * 245
        const bobY = LIFT_TOP + Math.cos(ang) * 245
        const d = Math.hypot(bobX - px, bobY - (py - 14))
        if (d < 36 && styleCooldown <= 0) {
          score += 25
          styleCooldown = 0.8
        }
        if (invulnTimer <= 0 && d < 24) {
          knockOut(HERITAGE_FLOORS[5].epitaph)
        }
      }
    }

    for (let i = hazards.length - 1; i >= 0; i--) {
      const h = hazards[i]
      if (h.kind === "shadow" || h.kind === "gull") continue
      h.x += h.vx * dt
      h.y += h.vy * dt
      if (h.kind === "amber" && (h.y < LIFT_TOP + 20 || h.y > LIFT_FLOOR - 14)) h.vy *= -1
      const d = Math.hypot(h.x - px, h.y - (py - 14))
      if (d < h.r + 22 && styleCooldown <= 0) {
        score += 20
        styleCooldown = 0.75
      }
      if (invulnTimer <= 0 && d < h.r + 10) {
        knockOut(HERITAGE_FLOORS[floorId].epitaph)
      }
      if (h.x < LIFT_LEFT - 45 || h.x > LIFT_RIGHT + 45) hazards.splice(i, 1)
    }
  }

  const hazardGeos = {
    shadow: new THREE.CircleGeometry(0.42, 14),
    gull: new THREE.SphereGeometry(0.28, 10, 8),
    amber: new THREE.SphereGeometry(0.34, 14, 12),
    cart: new THREE.BoxGeometry(0.65, 0.48, 0.55),
    steam: new THREE.SphereGeometry(0.3, 10, 8),
    driftwood: new THREE.CylinderGeometry(0.14, 0.14, 0.72, 8),
  }
  const hazardMats = {
    shadow: new THREE.MeshBasicMaterial({ color: "#000000", transparent: true, opacity: 0.55, depthWrite: false }),
    gull: new THREE.MeshStandardMaterial({ color: "#f4f6f9", roughness: 0.4 }),
    amber: new THREE.MeshStandardMaterial({
      color: "#f2a230",
      emissive: "#a85c08",
      transparent: true,
      opacity: 0.88,
      roughness: 0.18,
    }),
    cart: new THREE.MeshStandardMaterial({ color: "#c29b61", roughness: 0.6 }),
    steam: new THREE.MeshStandardMaterial({ color: "#f5e8d2", transparent: true, opacity: 0.72, roughness: 0.9 }),
    driftwood: new THREE.MeshStandardMaterial({ color: "#8c6239", roughness: 0.85 }),
  }

  function frame(now: number): void {
    const dt = Math.min(0.033, (now - lastT) / 1000)
    lastT = now

    if (phase === "transition") {
      phaseTimer -= dt
      if (phaseTimer <= 0) {
        phase = "playing"
        phaseTimer = floorDuration
        setupFloor(floorOrder[floorIdx])
      }
    } else if (phase === "playing" && alive) {
      const floorId = floorOrder[floorIdx]
      const floorElapsed = floorDuration - phaseTimer
      phaseTimer -= dt
      dashCooldown = Math.max(0, dashCooldown - dt)
      invulnTimer = Math.max(0, invulnTimer - dt)

      const moveL = keys.has("KeyA") || keys.has("ArrowLeft") || touchLeft
      const moveR = keys.has("KeyD") || keys.has("ArrowRight") || touchRight
      const targetVx = (moveR ? 1 : 0) - (moveL ? 1 : 0)
      vx += (targetVx * 270 - vx) * Math.min(1, dt * 12)

      const grav = floorId === 2 ? 420 : 1280
      vy += grav * dt

      const prevY = py
      px = Math.max(LIFT_LEFT + 14, Math.min(LIFT_RIGHT - 14, px + vx * dt))
      py += vy * dt

      grounded = false
      if (py >= LIFT_FLOOR) {
        py = LIFT_FLOOR
        vy = 0
        grounded = true
      } else if (vy >= 0 && !(keys.has("KeyS") || keys.has("ArrowDown"))) {
        for (const p of platforms) {
          if (px >= p.x - 6 && px <= p.x + p.w + 6 && prevY <= p.y + 4 && py >= p.y) {
            py = p.y
            vy = 0
            grounded = true
            break
          }
        }
      }

      stepFloorHazards(floorId, dt, floorElapsed)

      if (alive && phaseTimer <= 0) {
        score += 150
        floorIdx++
        if (floorIdx >= floorOrder.length) {
          phase = "ended"
          survivedAll = true
          saved = saveHeritageLift(score, true)
          tone(523.25, 0.2, "sine", 0.05)
          setTimeout(() => tone(659.25, 0.22, "sine", 0.05), 110)
          setTimeout(() => tone(783.99, 0.35, "sine", 0.055), 220)
          onFinish({
            survivedAll: true,
            floorsCleared: floorOrder.length,
            score,
            bestScore: saved.bestScore,
            stampEarned: saved.stampEarned,
          })
        } else {
          phase = "transition"
          phaseTimer = 2.8
          tone(220, 0.16, "triangle", 0.03)
        }
      }
    }

    if (partyMode && (sbLiftActive || coopSession)) {
      const payload = {
        x: (px - W * 0.5) / ((LIFT_RIGHT - LIFT_LEFT) * 0.5),
        y: (LIFT_FLOOR - py) / (LIFT_FLOOR - LIFT_TOP),
        alive,
        floor: floorIdx,
        score,
      }
      if (sbLiftActive && sbLiftSender.canSend(now)) {
        sbLobby.client.send("lift_state", { name: selfIdentity.name, ...payload })
      } else if (coopSession && now - lastSyncMs >= 90) {
        lastSyncMs = now
        void sendPartyLift(coopSession, payload).catch(() => {})
      }
    }

    // Update 3D elevator scene
    const floorId = floorOrder[Math.min(floorIdx, floorOrder.length - 1)]
    const floorDef = HERITAGE_FLOORS[floorId]

    // Scissor-lattice gate slides shut during transitions
    const gateOpen = phase === "playing" ? 1 : 0.15
    gateLeft.scale.x += (gateOpen - gateLeft.scale.x) * Math.min(1, dt * 8)
    gateRight.scale.x = gateLeft.scale.x

    // Brass floor-dial needle
    needlePivot.rotation.z = Math.PI * 0.45 - (floorIdx / 4) * Math.PI * 0.9

    // Cab tilt on Ferry Car Deck
    cabGroup.rotation.z = phase === "playing" && floorId === 3 ? -deckTilt : 0

    // Floor-specific 3D updates
    if (phase === "playing" && floorId === 0) {
      const h = Math.max(0.05, to3DY(waterY) + 0.15)
      waterMesh.scale.y = h
      waterMesh.position.y = h / 2 - 0.1
    } else if (phase === "playing" && floorId === 4) {
      hotTiles.forEach((tile, i) => {
        const tm = hotTileMeshes[i]
        if (!tm) return
        if (tile.active > 0) {
          tm.mat.color.set("#ff4b2d")
          tm.mat.emissive.set("#ff3b1f")
          tm.mat.emissiveIntensity = 1.6
        } else if (tile.warn > 0) {
          tm.mat.color.set("#f0b946")
          tm.mat.emissive.set("#d98b1e")
          tm.mat.emissiveIntensity = 0.7 + Math.sin(now * 0.02) * 0.3
        } else {
          tm.mat.color.set("#3b2e2a")
          tm.mat.emissive.set("#000000")
          tm.mat.emissiveIntensity = 0
        }
      })
    } else if (phase === "playing" && floorId === 5) {
      const floorElapsed = floorDuration - phaseTimer
      pendRigs.forEach((pr, i) => {
        const ang = Math.sin(floorElapsed * 2.3 + i * Math.PI) * 0.85
        pr.pivot.rotation.z = ang
      })
    }

    // Sync 3D hazards
    while (hazardMeshes.length < hazards.length) {
      const m = new THREE.Mesh(hazardGeos.amber, hazardMats.amber)
      m.castShadow = true
      floorContentGroup.add(m)
      hazardMeshes.push(m)
    }
    for (let i = 0; i < hazardMeshes.length; i++) {
      const m = hazardMeshes[i]
      const h = hazards[i]
      if (!h) {
        m.visible = false
        continue
      }
      m.visible = true
      m.geometry = hazardGeos[h.kind]
      m.material = hazardMats[h.kind]
      m.rotation.set(h.kind === "shadow" ? -Math.PI / 2 : 0, 0, h.kind === "driftwood" ? Math.PI / 2 : 0)
      m.position.set(to3DX(h.x), h.kind === "shadow" ? 0.04 : to3DY(h.y), 0)
    }

    // Sync remote party riders
    crewRigs.forEach((rig, idx) => {
      const rp = partyMode ? remotePlayers[idx] : undefined
      if (!rp || !rp.lift.alive) {
        rig.group.visible = false
        return
      }
      rig.group.visible = true
      const rx = W * 0.5 + rp.lift.x * ((LIFT_RIGHT - LIFT_LEFT) * 0.5)
      const ry = LIFT_FLOOR - rp.lift.y * (LIFT_FLOOR - LIFT_TOP)
      rig.group.position.set(to3DX(rx), to3DY(ry), -0.45)
    })

    // Sync local player character
    playerRig.group.visible = alive && !(invulnTimer > 0 && Math.floor(now / 80) % 2 === 0)
    if (alive) {
      playerRig.group.position.set(to3DX(px), to3DY(py), 0.15)
      const speedRatio = Math.min(1, Math.abs(vx) / 220)
      playerRig.group.rotation.z = -vx * 0.0005
      playerRig.legL.rotation.x = grounded ? Math.sin(now * 0.018) * speedRatio * 0.65 : 0.35
      playerRig.legR.rotation.x = grounded ? -Math.sin(now * 0.018) * speedRatio * 0.65 : -0.35
      const stretch = grounded ? 1 : 1.12
      playerRig.body.scale.set(grounded ? 1 : 0.92, stretch, 1)
      playerRig.shadow.position.y = -to3DY(py) + 0.02
    }

    // Banner overlay for transition & game over
    if (phase === "transition") {
      bannerEl.style.display = "flex"
      bannerEl.style.pointerEvents = "none"
      bannerEl.innerHTML = `
        <div style="color:${floorDef.accent};font-family:Georgia,serif;font-size:1.45rem;font-weight:700;">
          Floor ${floorIdx + 1} of 5 · ${floorDef.name}
        </div>
        <div style="color:#d9c4a4;font-size:0.92rem;max-width:420px;">${floorDef.subtitle}</div>
      `
    } else if (phase === "ended") {
      bannerEl.style.display = "flex"
      bannerEl.style.pointerEvents = "auto"
      if (bannerEl.dataset.endedKey !== `${score}:${survivedAll}:${floorIdx}`) {
        bannerEl.dataset.endedKey = `${score}:${survivedAll}:${floorIdx}`
        bannerEl.innerHTML = `
          <div style="color:${survivedAll ? "#7dcea0" : "#e57373"};font-family:Georgia,serif;font-size:1.6rem;font-weight:700;">
            ${survivedAll ? "All 5 Floors Survived!" : "Knocked Out!"}
          </div>
          <div style="color:#f7eedb;font-size:0.95rem;max-width:420px;">${survivedAll ? "Market Square Lift Stamp earned" : epitaph}</div>
          <div style="color:#f0d78a;font-size:0.95rem;">Score: <strong>${score}</strong> · Best: <strong>${saved.bestScore}</strong></div>
          <div style="display:flex;gap:10px;margin-top:8px;flex-wrap:wrap;justify-content:center;">
            <button type="button" class="mg-btn accent" data-lift-again style="min-height:44px;padding:8px 20px;font-size:0.9rem;">Ride Again</button>
            <button type="button" class="mg-btn" data-lift-done style="min-height:44px;padding:8px 20px;font-size:0.9rem;">Leave Lift</button>
          </div>
        `
        bannerEl.querySelector("[data-lift-again]")?.addEventListener("click", () => {
          bannerEl.dataset.endedKey = ""
          startNewRun(undefined, false)
        })
        bannerEl.querySelector("[data-lift-done]")?.addEventListener("click", () => {
          cleanup()
          onClose()
        })
      }
    } else {
      bannerEl.style.display = "none"
      bannerEl.dataset.endedKey = ""
    }

    const aliveCrew = partyMode ? 1 + remotePlayers.filter((p) => p.lift.alive).length : 1
    const totalCrew = partyMode ? 1 + remotePlayers.length : 1
    const timeText = phase === "playing" ? `${Math.ceil(phaseTimer)}s` : phase === "transition" ? "Gates closing" : "Finished"
    floorEl.textContent = `${floorIdx + 1}/5`
    timeEl.textContent = timeText
    scoreEl.textContent = String(score)
    bestEl.textContent = String(saved.bestScore)
    if (partyMode) {
      crewPillEl.style.display = "inline-flex"
      crewEl.textContent = `${aliveCrew}/${totalCrew}`
    } else {
      crewPillEl.style.display = "none"
    }

    renderer.render(scene, camera)
    raf = requestAnimationFrame(frame)
  }

  function cleanup(): void {
    cancelAnimationFrame(raf)
    resizeObs.disconnect()
    unbindLeft()
    unbindRight()
    jBtn.removeEventListener("pointerdown", onJumpDown)
    if (closeStream) closeStream()
    if (pollTimer) window.clearInterval(pollTimer)
    sbLobby.dispose()
    window.removeEventListener("keydown", onKeyDown)
    window.removeEventListener("keyup", onKeyUp)
    if (audioCtx) void audioCtx.close().catch(() => {})
    disposeThreeScene(scene, renderer)
    unmountMinigameOverlay(overlay)
  }

  raf = requestAnimationFrame(frame)
  return cleanup
}
