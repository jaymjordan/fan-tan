import * as THREE from "three"
import {
  fetchPartyRace,
  openPartyStream,
  sendPartyRace,
  startPartyRace,
  type PartySession,
  type RacePayload,
} from "../game/party"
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
} from "./netRoom"
import { mountMinigameMultiplayerUi } from "./lobbyUi"

export interface BusRaceResult {
  won: boolean
  place: number
  totalRacers: number
  timeSec: number
  bestSec: number
}

const BEST_KEY = "lantern-days-bus-race-v1"

export function loadBusRaceBest(): number | null {
  try {
    const raw = localStorage.getItem(BEST_KEY)
    const val = raw ? Number(raw) : Number.NaN
    return Number.isFinite(val) && val > 0 ? val : null
  } catch {
    return null
  }
}

function saveBusRaceBest(sec: number): number {
  const prev = loadBusRaceBest()
  const best = prev === null ? sec : Math.min(prev, sec)
  try {
    localStorage.setItem(BEST_KEY, best.toFixed(2))
  } catch {
    /* ignore */
  }
  return best
}

type ItemKind = "espresso" | "lantern" | "fog" | "shield"

const ITEM_LABELS: Record<ItemKind, string> = {
  espresso: "Espresso Shot (Turbo)",
  lantern: "Red Lantern Shell",
  fog: "Harbour Fog Cloud",
  shield: "Cedar Shield",
}

interface TrafficObst {
  lane: number
  dist: number
  speed: number
  colour: string
}

interface ItemBox {
  lane: number
  dist: number
  respawnAt: number
}

interface BoostPad {
  lane: number
  dist: number
}

interface Hazard {
  kind: "shell" | "fog"
  owner: string
  laneX: number
  dist: number
  ttl: number
}

interface AiRacer {
  name: string
  dist: number
  laneX: number
  speed: number
  baseSpeed: number
  phase: number
  colourTop: string
  colourSide: string
  spinUntil: number
  finishedSec: number | null
}

const LANDMARKS = [
  { dist: 250, label: "Chatham & Douglas" },
  { dist: 620, label: "Centennial Square" },
  { dist: 1020, label: "Bay Centre" },
  { dist: 1400, label: "Mayfair" },
  { dist: 1750, label: "Uptown Finish" },
]

const COURSE_LEN = 1750
const ROAD_HALF_W = 5.4
const RIVAL_COLOURS = [
  ["#8fd15a", "#3d6b35"],
  ["#e57373", "#7b2c2c"],
  ["#b39ddb", "#4a3875"],
  ["#4dd0e1", "#1e6370"],
  ["#ffb74d", "#87531a"],
]

function makeAsphaltTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas")
  c.width = 512
  c.height = 512
  const g = c.getContext("2d")!
  g.fillStyle = "#19202b"
  g.fillRect(0, 0, 512, 512)
  // Subtle wet aggregate speckle
  for (let i = 0; i < 2400; i++) {
    const x = (i * 73) % 512
    const y = (i * 137) % 512
    g.fillStyle = i % 3 === 0 ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.12)"
    g.fillRect(x, y, 2, 4)
  }
  // Dashed lane lines
  g.fillStyle = "rgba(240, 215, 138, 0.72)"
  for (const lx of [170, 342]) {
    for (let y = 16; y < 512; y += 64) {
      g.fillRect(lx - 3, y, 6, 34)
    }
  }
  // Edge kerb stripes
  g.fillStyle = "rgba(235, 226, 206, 0.35)"
  g.fillRect(6, 0, 5, 512)
  g.fillRect(501, 0, 5, 512)

  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  ;(tex as unknown as { repeat: { set(x: number, y: number): void } }).repeat.set(1, 18)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function makeLedSignTexture(text: string): THREE.CanvasTexture {
  const c = document.createElement("canvas")
  c.width = 256
  c.height = 48
  const g = c.getContext("2d")!
  g.fillStyle = "#0b0d12"
  g.fillRect(0, 0, 256, 48)
  g.fillStyle = "#ffb84d"
  g.font = "bold 22px monospace"
  g.textAlign = "center"
  g.textBaseline = "middle"
  g.fillText(text, 128, 25)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function makeQuestionTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas")
  c.width = 128
  c.height = 128
  const g = c.getContext("2d")!
  g.fillStyle = "#d94f3d"
  g.fillRect(0, 0, 128, 128)
  g.strokeStyle = "#f7eedb"
  g.lineWidth = 8
  g.strokeRect(8, 8, 112, 112)
  g.fillStyle = "#fff5d1"
  g.font = "bold 76px system-ui, sans-serif"
  g.textAlign = "center"
  g.textBaseline = "middle"
  g.fillText("?", 64, 68)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function makeChevronTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas")
  c.width = 128
  c.height = 128
  const g = c.getContext("2d")!
  g.fillStyle = "rgba(25, 32, 43, 0.2)"
  g.fillRect(0, 0, 128, 128)
  g.strokeStyle = "#f4d06f"
  g.lineWidth = 14
  g.lineCap = "round"
  for (const yOff of [42, 86]) {
    g.beginPath()
    g.moveTo(22, yOff + 22)
    g.lineTo(64, yOff - 14)
    g.lineTo(106, yOff + 22)
    g.stroke()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

interface BusRig {
  group: THREE.Group
  wheels: THREE.Mesh[]
  shield: THREE.Mesh
  brakeMat: THREE.MeshStandardMaterial
}

function createBusRig(colourTop: string, colourSide: string, ledLabel: string, withHeadlightCones: boolean): BusRig {
  const group = new THREE.Group()
  const lowerMat = new THREE.MeshStandardMaterial({ color: colourSide, roughness: 0.42, metalness: 0.15 })
  const upperMat = new THREE.MeshStandardMaterial({ color: colourTop, roughness: 0.38, metalness: 0.12 })
  const winMat = new THREE.MeshStandardMaterial({
    color: "#ffe4a8",
    emissive: "#ffbe55",
    emissiveIntensity: 0.85,
    roughness: 0.2,
  })
  const darkMat = new THREE.MeshStandardMaterial({ color: "#1c2028", roughness: 0.7 })
  const wheelMat = new THREE.MeshStandardMaterial({ color: "#16181e", roughness: 0.85 })
  const rimMat = new THREE.MeshStandardMaterial({ color: "#b9c2cf", roughness: 0.3, metalness: 0.7 })
  const headMat = new THREE.MeshStandardMaterial({ color: "#fff8de", emissive: "#fff1b8", emissiveIntensity: 1.6 })
  const brakeMat = new THREE.MeshStandardMaterial({ color: "#ff3b30", emissive: "#ff2d20", emissiveIntensity: 1.4 })

  // Lower deck
  const lower = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.45, 7.6), lowerMat)
  lower.position.y = 1.05
  lower.castShadow = true
  lower.receiveShadow = true
  group.add(lower)

  // Upper deck
  const upper = new THREE.Mesh(new THREE.BoxGeometry(2.26, 1.45, 7.25), upperMat)
  upper.position.set(0, 2.48, 0.05)
  upper.castShadow = true
  upper.receiveShadow = true
  group.add(upper)

  // Roof cap
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.16, 7.05), upperMat)
  roof.position.set(0, 3.26, 0.05)
  group.add(roof)

  // Glowing side window strips (upper & lower)
  for (const sx of [-1.18, 1.18]) {
    const winLo = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.62, 6.2), winMat)
    winLo.position.set(sx, 1.24, 0.1)
    const winHi = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.68, 6.1), winMat)
    winHi.position.set(sx, 2.55, 0.1)
    group.add(winLo, winHi)
  }

  // Front & rear windshields
  const frontWinLo = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.72, 0.06), darkMat)
  frontWinLo.position.set(0, 1.26, -3.81)
  const frontWinHi = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.74, 0.06), winMat)
  frontWinHi.position.set(0, 2.54, -3.59)
  group.add(frontWinLo, frontWinHi)

  // Destination LED bar
  const ledTex = makeLedSignTexture(ledLabel)
  const ledMat = new THREE.MeshBasicMaterial({ map: ledTex })
  const ledMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 0.24), ledMat)
  ledMesh.position.set(0, 3.03, -3.61)
  ledMesh.rotation.y = Math.PI
  group.add(ledMesh)

  // Twin headlights & brake lights
  for (const lx of [-0.78, 0.78]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.08), headMat)
    hl.position.set(lx, 0.68, -3.82)
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.18, 0.08), brakeMat)
    bl.position.set(lx, 0.72, 3.82)
    group.add(hl, bl)

    if (withHeadlightCones) {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(1.45, 9.5, 16),
        new THREE.MeshBasicMaterial({
          color: "#ffe9a8",
          transparent: true,
          opacity: 0.09,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      )
      cone.rotation.x = Math.PI / 2
      cone.position.set(lx, 0.62, -8.5)
      group.add(cone)
    }
  }

  // 4 rotating rubber wheels
  const wheels: THREE.Mesh[] = []
  const wheelGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.34, 14)
  wheelGeo.rotateZ(Math.PI / 2)
  const rimGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.36, 10)
  rimGeo.rotateZ(Math.PI / 2)
  for (const [wx, wz] of [
    [-1.12, -2.25],
    [1.12, -2.25],
    [-1.12, 2.25],
    [1.12, 2.25],
  ]) {
    const wheel = new THREE.Mesh(wheelGeo, wheelMat)
    wheel.position.set(wx, 0.48, wz)
    wheel.castShadow = true
    const rim = new THREE.Mesh(rimGeo, rimMat)
    wheel.add(rim)
    group.add(wheel)
    wheels.push(wheel)
  }

  // Cedar shield bubble
  const shield = new THREE.Mesh(
    new THREE.SphereGeometry(4.3, 20, 14),
    new THREE.MeshBasicMaterial({
      color: "#f4d06f",
      transparent: true,
      opacity: 0.2,
      wireframe: true,
      depthWrite: false,
    }),
  )
  shield.position.y = 1.75
  shield.visible = false
  group.add(shield)

  return { group, wheels, shield, brakeMat }
}

function createTrafficCar(colour: string): THREE.Group {
  const g = new THREE.Group()
  const bodyMat = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.35, metalness: 0.25 })
  const cabinMat = new THREE.MeshStandardMaterial({ color: "#1d2430", roughness: 0.2, metalness: 0.3 })
  const tailMat = new THREE.MeshStandardMaterial({ color: "#ff3b30", emissive: "#ff2d20", emissiveIntensity: 1.5 })
  const headMat = new THREE.MeshStandardMaterial({ color: "#fff7db", emissive: "#ffe9a8", emissiveIntensity: 1.4 })

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.68, 4.1), bodyMat)
  body.position.y = 0.56
  body.castShadow = true
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.58, 2.1), cabinMat)
  cabin.position.set(0, 1.16, 0.1)
  cabin.castShadow = true
  g.add(body, cabin)

  for (const lx of [-0.62, 0.62]) {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.06), tailMat)
    tl.position.set(lx, 0.62, 2.06)
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.06), headMat)
    hl.position.set(lx, 0.58, -2.06)
    g.add(tl, hl)
  }
  return g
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

/**
 * Opens an interactive 60 fps 3D chase-camera Douglas St double-decker bus race overlay.
 * Supports Solo vs AI and live PvP when `coopSession` is provided.
 */
export function openBusRaceOverlay(
  _host: HTMLElement,
  onFinish: (result: BusRaceResult) => void,
  onClose: () => void,
  coopSession: PartySession | null = null,
  playerIdentity?: MinigamePlayerIdentity,
): () => void {
  const selfIdentity = playerIdentity ?? fallbackMinigameIdentity("Driver", "#f4d06f")
  const overlay = mountMinigameOverlay("bus-overlay", "Route 30 Douglas Grand Prix")
  overlay.innerHTML = `
    <div class="mg-stage">
      <canvas></canvas>
      <div class="mg-topbar">
        <div class="mg-topbar-row">
          <div class="mg-title-wrap">
            <div class="mg-title">Route 30 · Douglas Grand Prix</div>
            <div class="mg-subtitle">W/Up gas · S/Down brake · A/D steer · Space boost · E item</div>
          </div>
          <div class="mg-topbar-group">
            ${coopSession ? `<button type="button" class="mg-btn accent" data-race-pvp>PvP (${coopSession.code})</button>` : ""}
            <button type="button" class="mg-btn" data-race-close>Leave</button>
          </div>
        </div>
        <div class="mg-hud-row">
          <span class="mg-pill" data-race-landmark>Douglas St · Start</span>
          <span class="mg-pill">Pos <strong data-race-pos>#1/4</strong></span>
          <span class="mg-pill"><strong data-race-spd>0</strong> km/h</span>
          <span class="mg-pill">Boost <strong data-race-boost>100%</strong></span>
          <span class="mg-pill"><strong data-race-pct>0%</strong> · <strong data-race-time>0.0s</strong></span>
          <span class="mg-pill" data-race-best-pill style="display:none;">Best <strong data-race-best></strong></span>
        </div>
      </div>
      <div data-race-countdown style="position:absolute;inset:0;z-index:12;display:none;align-items:center;justify-content:center;pointer-events:none;font-size:4rem;font-weight:800;color:#f0d78a;text-shadow:0 4px 24px rgba(0,0,0,0.85);"></div>
      <div class="mg-controls">
        <div class="mg-pad-group">
          <button type="button" class="mg-pad" data-race-left aria-label="Steer left">◀</button>
          <button type="button" class="mg-pad" data-race-right aria-label="Steer right">▶</button>
        </div>
        <div class="mg-pad-group">
          <button type="button" class="mg-pad small" data-race-brake aria-label="Brake">Brake</button>
          <button type="button" class="mg-pad small" data-race-item disabled>No Item</button>
          <button type="button" class="mg-pad primary" data-race-boost-btn aria-label="Turbo boost">BOOST</button>
        </div>
      </div>
      <div class="mg-modal" data-race-finish style="display:none;"></div>
    </div>
  `

  const canvas = overlay.querySelector("canvas")!
  const posEl = overlay.querySelector<HTMLElement>("[data-race-pos]")!
  const spdEl = overlay.querySelector<HTMLElement>("[data-race-spd]")!
  const boostEl = overlay.querySelector<HTMLElement>("[data-race-boost]")!
  const pctEl = overlay.querySelector<HTMLElement>("[data-race-pct]")!
  const timeEl = overlay.querySelector<HTMLElement>("[data-race-time]")!
  const bestPillEl = overlay.querySelector<HTMLElement>("[data-race-best-pill]")!
  const bestEl = overlay.querySelector<HTMLElement>("[data-race-best]")!
  const finishEl = overlay.querySelector<HTMLElement>("[data-race-finish]")!
  const countdownEl = overlay.querySelector<HTMLElement>("[data-race-countdown]")!
  const landmarkEl = overlay.querySelector<HTMLElement>("[data-race-landmark]")!
  const itemBtn = overlay.querySelector<HTMLButtonElement>("[data-race-item]")!
  const pvpBtn = overlay.querySelector<HTMLButtonElement>("[data-race-pvp]")

  // Three.js scene setup
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" })
  renderer.setPixelRatio(minigamePixelRatio())
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.08
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap

  const scene = new THREE.Scene()
  scene.background = new THREE.Color("#0b101b")
  scene.fog = new THREE.FogExp2("#0d1422", 0.013)

  const camera = new THREE.PerspectiveCamera(48, 16 / 9, 0.2, 260)
  camera.position.set(0, 4.4, 9.6)

  const hemi = new THREE.HemisphereLight("#7fa4d4", "#1b2029", 0.78)
  scene.add(hemi)
  const moonSun = new THREE.DirectionalLight("#c9dcf5", 0.95)
  moonSun.position.set(16, 28, 18)
  moonSun.castShadow = true
  const shadowSize = minigameShadowMapSize()
  moonSun.shadow.mapSize.set(shadowSize, shadowSize)
  moonSun.shadow.camera.near = 2
  moonSun.shadow.camera.far = 90
  moonSun.shadow.camera.left = -24
  moonSun.shadow.camera.right = 24
  moonSun.shadow.camera.top = 24
  moonSun.shadow.camera.bottom = -24
  scene.add(moonSun)

  // Road, kerbs, sidewalks
  const asphaltTex = makeAsphaltTexture()
  const roadMat = new THREE.MeshStandardMaterial({
    map: asphaltTex,
    roughness: 0.22,
    metalness: 0.14,
  })
  const road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_HALF_W * 2, 260), roadMat)
  road.rotation.x = -Math.PI / 2
  road.position.z = -90
  road.receiveShadow = true
  scene.add(road)

  const sidewalkMat = new THREE.MeshStandardMaterial({ color: "#2d3442", roughness: 0.75 })
  const kerbMat = new THREE.MeshStandardMaterial({ color: "#545d6d", roughness: 0.65 })
  for (const sx of [-1, 1]) {
    const sw = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.16, 260), sidewalkMat)
    sw.position.set(sx * (ROAD_HALF_W + 3.25), 0.08, -90)
    sw.receiveShadow = true
    const kerb = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 260), kerbMat)
    kerb.position.set(sx * (ROAD_HALF_W + 0.14), 0.1, -90)
    scene.add(sw, kerb)
  }

  // Pooled heritage streetlamps & storefronts + trees
  const lampGroup = new THREE.Group()
  const poleMat = new THREE.MeshStandardMaterial({ color: "#1d2a24", roughness: 0.5, metalness: 0.6 })
  const globeMat = new THREE.MeshStandardMaterial({
    color: "#ffdf9e",
    emissive: "#ffb347",
    emissiveIntensity: 1.8,
  })
  const lampPairs: Array<{ zBase: number; group: THREE.Group }> = []
  const pooledLampLights = Array.from({ length: 6 }, () => {
    const pl = new THREE.PointLight("#ffae52", 14, 24, 1.6)
    scene.add(pl)
    return pl
  })
  for (let i = 0; i < 8; i++) {
    const row = new THREE.Group()
    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 4.4, 8), poleMat)
      post.position.set(sx * (ROAD_HALF_W + 0.8), 2.2, 0)
      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), globeMat)
      globe.position.set(sx * (ROAD_HALF_W + 0.8), 4.55, 0)
      row.add(post, globe)
    }
    lampGroup.add(row)
    lampPairs.push({ zBase: i * 28, group: row })
  }
  scene.add(lampGroup)

  const buildingGroup = new THREE.Group()
  const bldColours = ["#5c3731", "#444c5e", "#665544", "#3d4f49"]
  const winGlowMat = new THREE.MeshStandardMaterial({ color: "#ffe3a8", emissive: "#ffbe55", emissiveIntensity: 0.7 })
  const treeFoliageMat = new THREE.MeshStandardMaterial({ color: "#2d4c38", roughness: 0.85 })
  const trunkMat = new THREE.MeshStandardMaterial({ color: "#4a3426", roughness: 0.9 })
  const propsLoop: Array<{ zBase: number; group: THREE.Group }> = []
  for (let i = 0; i < 12; i++) {
    const row = new THREE.Group()
    for (const sx of [-1, 1]) {
      const bh = 8 + ((i * 5 + (sx > 0 ? 3 : 0)) % 9)
      const bMat = new THREE.MeshStandardMaterial({ color: bldColours[(i + (sx > 0 ? 1 : 0)) % bldColours.length], roughness: 0.82 })
      const bld = new THREE.Mesh(new THREE.BoxGeometry(6.5, bh, 14), bMat)
      bld.position.set(sx * (ROAD_HALF_W + 7.2), bh / 2, 0)
      bld.castShadow = true
      bld.receiveShadow = true
      const shopWin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.2, 10), winGlowMat)
      shopWin.position.set(sx * (ROAD_HALF_W + 3.92), 1.6, 0)
      row.add(bld, shopWin)

      if (i % 2 === 0) {
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 1.8, 6), trunkMat)
        trunk.position.set(sx * (ROAD_HALF_W + 2.4), 0.9, 6)
        const crown = new THREE.Mesh(new THREE.OctahedronGeometry(1.25), treeFoliageMat)
        crown.position.set(sx * (ROAD_HALF_W + 2.4), 2.7, 6)
        row.add(trunk, crown)
      }
    }
    buildingGroup.add(row)
    propsLoop.push({ zBase: i * 18, group: row })
  }
  scene.add(buildingGroup)

  // Player bus + pool of rival buses, traffic cars, item cubes, boost pads, hazards
  const playerBus = createBusRig("#f0d78a", "#2c6f91", "30 UPTOWN", true)
  scene.add(playerBus.group)

  const rivalPool: BusRig[] = RIVAL_COLOURS.map(([top, side], i) => {
    const rig = createBusRig(top, side, `30 RIVAL ${i + 1}`, false)
    rig.group.visible = false
    scene.add(rig.group)
    return rig
  })

  // Finish banner arch
  const finishGroup = new THREE.Group()
  const archPostMat = new THREE.MeshStandardMaterial({ color: "#e8dec8", roughness: 0.5 })
  for (const sx of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 6.2, 10), archPostMat)
    p.position.set(sx * (ROAD_HALF_W + 0.5), 3.1, 0)
    finishGroup.add(p)
  }
  const finishBanner = new THREE.Mesh(
    new THREE.BoxGeometry(ROAD_HALF_W * 2 + 1.2, 1.3, 0.35),
    new THREE.MeshStandardMaterial({ color: "#d94f3d", emissive: "#521a14", roughness: 0.4 }),
  )
  finishBanner.position.set(0, 5.6, 0)
  finishGroup.add(finishBanner)
  finishGroup.visible = false
  scene.add(finishGroup)

  // Rain streaks
  const rainCount = 360
  const rainPos = new Float32Array(rainCount * 3)
  for (let i = 0; i < rainCount; i++) {
    rainPos[i * 3] = (Math.random() - 0.5) * 30
    rainPos[i * 3 + 1] = Math.random() * 14
    rainPos[i * 3 + 2] = -Math.random() * 45 + 8
  }
  const rainGeo = new THREE.BufferGeometry()
  rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPos, 3))
  const rainPoints = new THREE.Points(
    rainGeo,
    new THREE.PointsMaterial({ color: "#b8d4f5", size: 0.14, transparent: true, opacity: 0.55 }),
  )
  scene.add(rainPoints)

  // Tire-spray particles
  const sprayCount = 48
  const sprayPos = new Float32Array(sprayCount * 3)
  const sprayGeo = new THREE.BufferGeometry()
  sprayGeo.setAttribute("position", new THREE.BufferAttribute(sprayPos, 3))
  const sprayPoints = new THREE.Points(
    sprayGeo,
    new THREE.PointsMaterial({ color: "#d4e3f5", size: 0.24, transparent: true, opacity: 0.5 }),
  )
  scene.add(sprayPoints)

  const qTex = makeQuestionTexture()
  const chevronTex = makeChevronTexture()
  const itemCubeGeo = new THREE.BoxGeometry(1.15, 1.15, 1.15)
  const itemCubeMat = new THREE.MeshStandardMaterial({
    map: qTex,
    emissive: "#b33a2b",
    emissiveIntensity: 0.45,
    transparent: true,
    opacity: 0.92,
    roughness: 0.2,
  })
  const boostPadGeo = new THREE.PlaneGeometry(1.9, 3.2)
  const boostPadMat = new THREE.MeshBasicMaterial({ map: chevronTex, transparent: true })

  let pvpMode = false
  let pvpStartAt = 0
  let selfId = ""
  let remoteRacers: RacePayload["racers"] = []
  const seenAttacks = new Set<string>()
  let lastRaceSyncMs = 0
  let pendingAttack = ""
  let pendingAttackLane = 0
  let pendingAttackDist = 0

  let playerDist = 0
  let playerX = 0.66
  let playerSpeed = 0
  let boost = 1.0
  let heldItem: ItemKind | null = null
  let turboUntil = 0
  let shieldUntil = 0
  let spinUntil = 0
  let shakeUntil = 0
  let elapsed = 0
  let countdown = 2.4
  let finished = false
  let raf = 0
  let lastT = performance.now()
  const bestBefore = loadBusRaceBest()
  if (bestBefore !== null) {
    bestPillEl.style.display = "inline-flex"
    bestEl.textContent = `${bestBefore.toFixed(2)}s`
  }
  let touchLeft = false
  let touchRight = false
  let touchBrake = false
  let touchBoost = false
  let autoGas = false
  let isNarrow = false

  let aiRacers: AiRacer[] = []
  const hazards: Hazard[] = []
  const obstacles: TrafficObst[] = []
  const itemBoxes: ItemBox[] = []
  const boostPads: BoostPad[] = []

  const trafficMeshes: THREE.Group[] = []
  const itemMeshes: THREE.Mesh[] = []
  const boostMeshes: THREE.Mesh[] = []
  const hazardMeshes: THREE.Mesh[] = []

  function clearTrackMeshes(): void {
    const s = scene as unknown as { remove(o: THREE.Object3D): void }
    for (const m of trafficMeshes) s.remove(m)
    for (const m of itemMeshes) s.remove(m)
    for (const m of boostMeshes) s.remove(m)
    for (const m of hazardMeshes) s.remove(m)
    trafficMeshes.length = 0
    itemMeshes.length = 0
    boostMeshes.length = 0
    hazardMeshes.length = 0
  }

  function buildTrack(): void {
    clearTrackMeshes()
    obstacles.length = 0
    itemBoxes.length = 0
    boostPads.length = 0
    hazards.length = 0
    for (let d = 170; d < COURSE_LEN - 90; d += 105) {
      const lane = ((d * 17) % 3) - 1
      const colour = d % 2 === 0 ? "#475970" : "#78423d"
      obstacles.push({ lane, dist: d, speed: 12 + ((d * 7) % 6), colour })
      const car = createTrafficCar(colour)
      car.visible = false
      scene.add(car)
      trafficMeshes.push(car)
    }
    for (let d = 220; d < COURSE_LEN - 150; d += 260) {
      for (const lane of [-1, 0, 1]) {
        itemBoxes.push({ lane, dist: d, respawnAt: 0 })
        const cube = new THREE.Mesh(itemCubeGeo, itemCubeMat)
        cube.visible = false
        scene.add(cube)
        itemMeshes.push(cube)
      }
    }
    for (let d = 340; d < COURSE_LEN - 140; d += 320) {
      const lane = ((d * 13) % 3) - 1
      boostPads.push({ lane, dist: d })
      const pad = new THREE.Mesh(boostPadGeo, boostPadMat)
      pad.rotation.x = -Math.PI / 2
      pad.position.y = 0.03
      pad.visible = false
      scene.add(pad)
      boostMeshes.push(pad)
    }
    aiRacers = [
      { name: "DENISE", dist: 0, laneX: -0.38, speed: 24, baseSpeed: 30.2, phase: 0.4, colourTop: "#8fd15a", colourSide: "#3d6b35", spinUntil: 0, finishedSec: null },
      { name: "REN", dist: 0, laneX: 0.0, speed: 23, baseSpeed: 28.8, phase: 1.9, colourTop: "#e57373", colourSide: "#7b2c2c", spinUntil: 0, finishedSec: null },
      { name: "SAM", dist: 0, laneX: -0.72, speed: 22, baseSpeed: 27.6, phase: 3.1, colourTop: "#b39ddb", colourSide: "#4a3875", spinUntil: 0, finishedSec: null },
    ]
  }
  buildTrack()

  function resize(): void {
    const rect = canvas.getBoundingClientRect()
    const w = Math.max(1, Math.floor(rect.width))
    const h = Math.max(1, Math.floor(rect.height))
    const aspect = w / h
    isNarrow = aspect < 0.9
    renderer.setSize(w, h, false)
    camera.aspect = aspect
    camera.updateProjectionMatrix()
  }
  const resizeObs = new ResizeObserver(resize)
  resizeObs.observe(canvas)
  resize()

  function resetRace(isPvp: boolean): void {
    pvpMode = isPvp
    playerDist = 0
    playerX = isPvp ? (Math.random() - 0.5) * 0.8 : 0.66
    playerSpeed = 0
    boost = 1.0
    heldItem = null
    turboUntil = 0
    shieldUntil = 0
    spinUntil = 0
    shakeUntil = 0
    elapsed = 0
    countdown = 2.4
    finished = false
    finishEl.style.display = "none"
    updateItemButton()
    buildTrack()
  }

  function updateItemButton(): void {
    if (!heldItem) {
      itemBtn.textContent = "No Item"
      itemBtn.disabled = true
      itemBtn.classList.remove("active-item")
    } else {
      itemBtn.textContent = ITEM_LABELS[heldItem].split(" (")[0]
      itemBtn.disabled = false
      itemBtn.classList.add("active-item")
    }
  }

  function useHeldItem(nowSec: number): void {
    if (!heldItem || finished || countdown > 0) return
    const item = heldItem
    heldItem = null
    updateItemButton()

    if (item === "espresso") {
      turboUntil = nowSec + 2.5
      boost = Math.min(1, boost + 0.4)
    } else if (item === "shield") {
      shieldUntil = nowSec + 5.0
    } else if (item === "lantern") {
      hazards.push({ kind: "shell", owner: "self", laneX: playerX, dist: playerDist + 14, ttl: 4.5 })
      if (pvpMode) {
        pendingAttack = `shell:${Date.now()}`
        pendingAttackLane = playerX
        pendingAttackDist = playerDist + 14
      }
    } else if (item === "fog") {
      hazards.push({ kind: "fog", owner: "self", laneX: playerX, dist: Math.max(0, playerDist - 14), ttl: 8.0 })
      if (pvpMode) {
        pendingAttack = `fog:${Date.now()}`
        pendingAttackLane = playerX
        pendingAttackDist = Math.max(0, playerDist - 14)
      }
    }
  }

  function applyRacePayload(payload: RacePayload): void {
    selfId = payload.selfId
    remoteRacers = payload.racers.filter((r) => r.id !== selfId)
    if (payload.startAt > pvpStartAt) {
      pvpStartAt = payload.startAt
      resetRace(true)
      countdown = Math.max(0, (payload.startAt - Date.now()) / 1000)
    }
    for (const r of remoteRacers) {
      if (r.race.attack && !seenAttacks.has(r.race.attack)) {
        seenAttacks.add(r.race.attack)
        const kind = r.race.attack.startsWith("shell:") ? "shell" : "fog"
        hazards.push({
          kind,
          owner: r.id,
          laneX: r.race.attackLane,
          dist: r.race.attackDist,
          ttl: kind === "shell" ? 4.5 : 8.0,
        })
      }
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
            void fetchPartyRace(coopSession)
              .then(applyRacePayload)
              .catch(() => {})
          }, 150)
        }
      },
      applyRacePayload,
    )
    void fetchPartyRace(coopSession)
      .then(applyRacePayload)
      .catch(() => {})
  }

  pvpBtn?.addEventListener("click", () => {
    if (!coopSession) return
    void startPartyRace(coopSession).catch(() => {})
  })
  const sbRaceSender = new ThrottledSender(120)
  let sbRaceActive = false
  const sbLobby = mountMinigameMultiplayerUi({
    overlay,
    stageEl: overlay.querySelector<HTMLElement>(".mg-stage")!,
    topbarGroup: overlay.querySelector<HTMLElement>(".mg-topbar-group")!,
    gameId: "bus-race",
    gameTitle: "Douglas Bus Race",
    identity: selfIdentity,
    defaultCode: coopSession?.code,
    startLabel: "Start PvP Race",
    description: "Race up Douglas Street live against family and friends with coffee boosts and pothole drops.",
    onStartMatch: () => {
      const startAt = Date.now() + 2600
      sbRaceActive = true
      pvpMode = true
      selfId = selfIdentity.id
      remoteRacers = []
      sbLobby.client.send("match_start", { startAt })
      resetRace(true)
      countdown = 2.6
    },
    onMessage: (env) => {
      const p = (env.payload ?? {}) as Record<string, unknown>
      if (env.type === "match_start") {
        sbRaceActive = true
        pvpMode = true
        selfId = selfIdentity.id
        remoteRacers = []
        resetRace(true)
        countdown = Math.max(0.4, ((Number(p.startAt) || Date.now() + 2000) - Date.now()) / 1000)
      } else if (env.type === "race_state") {
        sbRaceActive = true
        pvpMode = true
        const id = env.from
        const name = typeof p.name === "string" ? p.name : "Racer"
        const entry = {
          id,
          name,
          race: {
            dist: Number(p.dist) || 0,
            laneX: Number(p.laneX) || 0,
            speed: Number(p.speed) || 0,
            finishedSec: typeof p.finishedSec === "number" ? p.finishedSec : null,
            attack: typeof p.attack === "string" ? p.attack : "",
            attackLane: Number(p.attackLane) || 0,
            attackDist: Number(p.attackDist) || 0,
          },
          raceAt: Date.now(),
        }
        const idx = remoteRacers.findIndex((r) => r.id === id)
        if (idx >= 0) remoteRacers[idx] = entry
        else remoteRacers.push(entry)
      }
    },
  })
  itemBtn.addEventListener("click", () => useHeldItem(performance.now() / 1000))

  const keys = new Set<string>()
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.code === "Escape") {
      cleanup()
      onClose()
      return
    }
    if (e.code === "KeyE") {
      useHeldItem(performance.now() / 1000)
      e.preventDefault()
      return
    }
    keys.add(e.code)
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
      e.preventDefault()
    }
  }
  const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code)
  window.addEventListener("keydown", onKeyDown)
  window.addEventListener("keyup", onKeyUp)

  const unbindLeft = bindHoldButton(overlay.querySelector("[data-race-left]")!, (held) => {
    touchLeft = held
    if (held) autoGas = true
  })
  const unbindRight = bindHoldButton(overlay.querySelector("[data-race-right]")!, (held) => {
    touchRight = held
    if (held) autoGas = true
  })
  const unbindBrake = bindHoldButton(overlay.querySelector("[data-race-brake]")!, (held) => {
    touchBrake = held
  })
  const unbindBoost = bindHoldButton(overlay.querySelector("[data-race-boost-btn]")!, (held) => {
    touchBoost = held
    if (held) autoGas = true
  })
  overlay.querySelector("[data-race-close]")?.addEventListener("click", () => {
    cleanup()
    onClose()
  })

  function currentStanding(): { place: number; total: number } {
    const rivals = pvpMode ? remoteRacers.map((r) => r.race.dist) : aiRacers.map((a) => a.dist)
    const ahead = rivals.filter((d) => d > playerDist).length
    return { place: ahead + 1, total: 1 + rivals.length }
  }

  const shellGeo = new THREE.SphereGeometry(0.65, 12, 10)
  const shellMat = new THREE.MeshStandardMaterial({ color: "#ff453a", emissive: "#ff2d20", emissiveIntensity: 1.5 })
  const fogGeo = new THREE.SphereGeometry(1.75, 12, 10)
  const fogMat = new THREE.MeshStandardMaterial({ color: "#b8cadc", transparent: true, opacity: 0.45, roughness: 0.9 })

  function frame(now: number): void {
    const dt = Math.min(0.05, (now - lastT) / 1000)
    const nowSec = now / 1000
    lastT = now

    let boostingNow = false
    let steerDir = 0

    if (!finished) {
      if (countdown > 0) {
        countdown = pvpMode && pvpStartAt > 0 ? Math.max(0, (pvpStartAt - Date.now()) / 1000) : Math.max(0, countdown - dt)
      } else {
        elapsed += dt
        const accel = keys.has("KeyW") || keys.has("ArrowUp") || (autoGas && !touchBrake)
        const brake = keys.has("KeyS") || keys.has("ArrowDown") || touchBrake
        const left = keys.has("KeyA") || keys.has("ArrowLeft") || touchLeft
        const right = keys.has("KeyD") || keys.has("ArrowRight") || touchRight
        const boosting = (keys.has("Space") || touchBoost) && boost > 0.05
        const turbo = nowSec < turboUntil
        const spun = nowSec < spinUntil
        boostingNow = boosting || turbo

        if (boosting) boost = Math.max(0, boost - dt * 0.48)
        else boost = Math.min(1, boost + dt * 0.14)

        const topSpeed = spun ? 12 : turbo ? 48 : boosting ? 43 : 33
        if (accel || turbo) playerSpeed = Math.min(topSpeed, playerSpeed + (turbo ? 42 : boosting ? 32 : 21) * dt)
        else if (brake) playerSpeed = Math.max(0, playerSpeed - 34 * dt)
        else playerSpeed = Math.max(0, playerSpeed - 8 * dt)

        playerBus.brakeMat.emissiveIntensity = brake ? 2.6 : 1.0

        const steerRate = (spun ? 0.8 : 1.95) * Math.min(1, playerSpeed / 10 + 0.35)
        if (left) {
          playerX = Math.max(-0.82, playerX - steerRate * dt)
          steerDir = -1
        }
        if (right) {
          playerX = Math.min(0.82, playerX + steerRate * dt)
          steerDir = 1
        }

        playerDist += playerSpeed * dt

        for (const box of itemBoxes) {
          if (nowSec < box.respawnAt) continue
          const bx = box.lane * 0.56
          if (Math.abs(box.dist - playerDist) < 10 && Math.abs(bx - playerX) < 0.28) {
            box.respawnAt = nowSec + 5
            if (!heldItem) {
              const pool: ItemKind[] = ["espresso", "lantern", "fog", "shield"]
              heldItem = pool[Math.floor(Math.random() * pool.length)]
              updateItemButton()
            }
          }
        }

        for (const pad of boostPads) {
          const pxLane = pad.lane * 0.56
          if (Math.abs(pad.dist - playerDist) < 10 && Math.abs(pxLane - playerX) < 0.28) {
            turboUntil = Math.max(turboUntil, nowSec + 1.1)
          }
        }

        for (let i = hazards.length - 1; i >= 0; i--) {
          const h = hazards[i]
          h.ttl -= dt
          if (h.kind === "shell") h.dist += 58 * dt
          if (h.ttl <= 0) {
            hazards.splice(i, 1)
            continue
          }
          if (h.owner !== "self" && nowSec >= shieldUntil && Math.abs(h.dist - playerDist) < 10 && Math.abs(h.laneX - playerX) < 0.28) {
            spinUntil = nowSec + 1.2
            shakeUntil = nowSec + 0.4
            playerSpeed = Math.min(playerSpeed, 12)
            hazards.splice(i, 1)
            continue
          }
          if (!pvpMode && h.kind === "shell") {
            for (const ai of aiRacers) {
              if (Math.abs(h.dist - ai.dist) < 10 && Math.abs(h.laneX - ai.laneX) < 0.3) {
                ai.spinUntil = nowSec + 1.4
                hazards.splice(i, 1)
                break
              }
            }
          }
        }

        if (!pvpMode) {
          for (const ai of aiRacers) {
            if (ai.finishedSec !== null) continue
            const aiSpun = nowSec < ai.spinUntil
            const target = aiSpun ? 11 : ai.baseSpeed + Math.sin(elapsed * 0.8 + ai.phase) * 3.5
            ai.speed += (target - ai.speed) * Math.min(1, dt * 3)
            ai.dist += ai.speed * dt
            ai.laneX += (Math.sin(elapsed * 0.55 + ai.phase) * 0.62 - ai.laneX) * Math.min(1, dt * 1.8)
            if (ai.dist >= COURSE_LEN) ai.finishedSec = elapsed
          }
        }

        for (const o of obstacles) {
          o.dist += o.speed * dt
          const ox = o.lane * 0.55
          if (nowSec >= shieldUntil && Math.abs(o.dist - playerDist) < 11 && Math.abs(ox - playerX) < 0.34) {
            playerSpeed = Math.max(6, playerSpeed * 0.45)
            playerDist += 12
            shakeUntil = nowSec + 0.35
          }
        }

        if (playerDist >= COURSE_LEN) {
          finished = true
          const standing = currentStanding()
          const won = standing.place === 1
          const best = saveBusRaceBest(elapsed)
          bestPillEl.style.display = "inline-flex"
          bestEl.textContent = `${best.toFixed(2)}s`
          onFinish({ won, place: standing.place, totalRacers: standing.total, timeSec: elapsed, bestSec: best })
          finishEl.style.display = "flex"
          finishEl.innerHTML = `
            <div style="font-size:1.7rem;font-family:Georgia,serif;font-weight:700;color:${won ? "#7dcea0" : "#f0d78a"};">Finished #${standing.place} of ${standing.total}</div>
            <div style="font-size:1rem;color:#f7eedb;">Time: <strong>${elapsed.toFixed(2)}s</strong> · Best: <strong>${best.toFixed(2)}s</strong></div>
            <div style="display:flex;gap:10px;margin-top:8px;flex-wrap:wrap;justify-content:center;">
              <button type="button" class="mg-btn accent" data-race-again style="min-height:44px;padding:8px 20px;font-size:0.9rem;">Race Again</button>
              <button type="button" class="mg-btn" data-race-done style="min-height:44px;padding:8px 20px;font-size:0.9rem;">Leave Race</button>
            </div>
          `
          finishEl.querySelector("[data-race-again]")?.addEventListener("click", () => resetRace(pvpMode))
          finishEl.querySelector("[data-race-done]")?.addEventListener("click", () => {
            cleanup()
            onClose()
          })
        }
      }
    }

    if (pvpMode && (sbRaceActive || coopSession)) {
      if (sbRaceActive && sbRaceSender.canSend(now, Boolean(pendingAttack) || finished)) {
        const atk = pendingAttack
        pendingAttack = ""
        sbLobby.client.send("race_state", {
          name: selfIdentity.name,
          dist: playerDist,
          laneX: playerX,
          speed: playerSpeed,
          finishedSec: finished ? elapsed : null,
          attack: atk,
          attackLane: pendingAttackLane,
          attackDist: pendingAttackDist,
        })
      } else if (coopSession && now - lastRaceSyncMs >= 80) {
        lastRaceSyncMs = now
        const atk = pendingAttack
        pendingAttack = ""
        void sendPartyRace(coopSession, {
          dist: playerDist,
          laneX: playerX,
          speed: playerSpeed,
          finishedSec: finished ? elapsed : null,
          attack: atk,
          attackLane: pendingAttackLane,
          attackDist: pendingAttackDist,
        }).catch(() => {})
      }
    }

    // Update 3D world relative to playerDist
    ;(asphaltTex as unknown as { offset: { y: number } }).offset.y = -(playerDist * 0.12) % 1

    const lampSpan = 28 * lampPairs.length
    let lampIdx = 0
    for (const lp of lampPairs) {
      const z = -((lp.zBase - playerDist % lampSpan + lampSpan) % lampSpan) + 30
      lp.group.position.z = z
      if (z > -90 && z < 16 && lampIdx < pooledLampLights.length) {
        pooledLampLights[lampIdx].position.set(-ROAD_HALF_W - 0.8, 4.4, z)
        lampIdx++
      }
    }
    for (let i = lampIdx; i < pooledLampLights.length; i++) {
      pooledLampLights[i].position.set(0, -50, 0)
    }

    const propSpan = 18 * propsLoop.length
    for (const pr of propsLoop) {
      pr.group.position.z = -((pr.zBase - playerDist % propSpan + propSpan) % propSpan) + 25
    }

    const finishRelZ = -(COURSE_LEN - playerDist)
    finishGroup.visible = finishRelZ > -180 && finishRelZ < 24
    finishGroup.position.z = finishRelZ

    // Player bus transform & spin
    const pxWorld = playerX * (ROAD_HALF_W - 0.7)
    playerBus.group.position.set(pxWorld, 0, 0)
    playerBus.group.rotation.y = nowSec < spinUntil ? nowSec * 14 : -steerDir * 0.08
    playerBus.group.rotation.z = -steerDir * 0.04
    playerBus.shield.visible = nowSec < shieldUntil
    for (const w of playerBus.wheels) w.rotation.x -= playerSpeed * dt * 1.4

    // Rival buses
    const rivals = pvpMode
      ? remoteRacers.map((r, i) => ({
          dist: r.race.dist,
          laneX: r.race.laneX,
          speed: r.race.speed,
          spin: false,
          idx: i,
        }))
      : aiRacers.map((a, i) => ({
          dist: a.dist,
          laneX: a.laneX,
          speed: a.speed,
          spin: nowSec < a.spinUntil,
          idx: i,
        }))
    for (let i = 0; i < rivalPool.length; i++) {
      const rig = rivalPool[i]
      const rv = rivals[i]
      if (!rv) {
        rig.group.visible = false
        continue
      }
      const rz = -(rv.dist - playerDist)
      rig.group.visible = rz > -180 && rz < 24
      rig.group.position.set(rv.laneX * (ROAD_HALF_W - 0.7), 0, rz)
      rig.group.rotation.y = rv.spin ? nowSec * 14 : 0
      for (const w of rig.wheels) w.rotation.x -= rv.speed * dt * 1.4
    }

    // Traffic cars
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i]
      const m = trafficMeshes[i]
      const oz = -(o.dist - playerDist)
      m.visible = oz > -180 && oz < 24
      m.position.set(o.lane * (ROAD_HALF_W * 0.56), 0, oz)
    }

    // Item cubes
    for (let i = 0; i < itemBoxes.length; i++) {
      const box = itemBoxes[i]
      const m = itemMeshes[i]
      const bz = -(box.dist - playerDist)
      m.visible = nowSec >= box.respawnAt && bz > -180 && bz < 24
      if (m.visible) {
        m.position.set(box.lane * (ROAD_HALF_W * 0.56), 1.05 + Math.sin(nowSec * 3 + i) * 0.18, bz)
        m.rotation.y = nowSec * 2.2 + i
      }
    }

    // Boost pads
    for (let i = 0; i < boostPads.length; i++) {
      const pad = boostPads[i]
      const m = boostMeshes[i]
      const pz = -(pad.dist - playerDist)
      m.visible = pz > -180 && pz < 24
      m.position.set(pad.lane * (ROAD_HALF_W * 0.56), 0.03, pz)
    }

    // Sync hazard meshes
    while (hazardMeshes.length < hazards.length) {
      const m = new THREE.Mesh(shellGeo, shellMat)
      scene.add(m)
      hazardMeshes.push(m)
    }
    for (let i = 0; i < hazardMeshes.length; i++) {
      const m = hazardMeshes[i]
      const h = hazards[i]
      if (!h) {
        m.visible = false
        continue
      }
      const hz = -(h.dist - playerDist)
      m.visible = hz > -180 && hz < 24
      m.geometry = h.kind === "shell" ? shellGeo : fogGeo
      m.material = h.kind === "shell" ? shellMat : fogMat
      m.position.set(h.laneX * (ROAD_HALF_W - 0.7), h.kind === "shell" ? 0.7 : 1.5, hz)
    }

    // Rain & tire spray
    const rArr = rainGeo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < rainCount; i++) {
      const rx = rArr.getX(i)
      let ry = rArr.getY(i) - dt * 16
      let rz = (rArr as unknown as { getZ(idx: number): number }).getZ(i) + playerSpeed * dt * 0.7
      if (ry < 0) ry = 14
      if (rz > 12) rz = -42
      rArr.setXYZ(i, rx, ry, rz)
    }
    rArr.needsUpdate = true

    sprayPoints.visible = boostingNow || playerSpeed > 18
    if (sprayPoints.visible) {
      const sArr = sprayGeo.attributes.position as THREE.BufferAttribute
      for (let i = 0; i < sprayCount; i++) {
        const side = i % 2 === 0 ? -1.0 : 1.0
        const phase = ((nowSec * 6 + i * 0.23) % 1)
        sArr.setXYZ(i, pxWorld + side + (Math.random() - 0.5) * 0.4, 0.2 + phase * 0.9, 3.6 + phase * 3.8)
      }
      sArr.needsUpdate = true
    }

    // Dynamic chase camera with boost FOV kick & collision shake
    const camWithFov = camera as unknown as { fov: number; updateProjectionMatrix(): void }
    const baseFov = isNarrow ? 58 : 48
    const targetFov = boostingNow ? baseFov + 9 : baseFov
    if (Math.abs(camWithFov.fov - targetFov) > 0.05) {
      camWithFov.fov += (targetFov - camWithFov.fov) * Math.min(1, dt * 7)
      camWithFov.updateProjectionMatrix()
    }
    const shakeX = nowSec < shakeUntil ? (Math.random() - 0.5) * 0.35 : 0
    const shakeY = nowSec < shakeUntil ? (Math.random() - 0.5) * 0.25 : 0
    camera.position.x += (pxWorld * 0.78 + shakeX - camera.position.x) * Math.min(1, dt * 8)
    camera.position.y += ((isNarrow ? 4.9 : 4.4) + shakeY - camera.position.y) * Math.min(1, dt * 8)
    camera.position.z = isNarrow ? 11.4 : 9.6
    camera.lookAt(pxWorld * 0.5, 1.85, -14)

    // Landmark & HUD updates
    const currentLm = [...LANDMARKS].reverse().find((l) => playerDist >= l.dist - 60)
    landmarkEl.textContent = currentLm ? `Douglas St · ${currentLm.label}` : "Douglas St · Chinatown"

    if (countdown > 0) {
      countdownEl.style.display = "flex"
      countdownEl.textContent = countdown > 0.6 ? `${Math.ceil(countdown - 0.4)}` : "GO!"
    } else {
      countdownEl.style.display = "none"
    }

    if (!finished) {
      const standing = currentStanding()
      const pct = Math.min(100, Math.round((playerDist / COURSE_LEN) * 100))
      posEl.textContent = `#${standing.place}/${standing.total}`
      spdEl.textContent = String(Math.round(playerSpeed * 2.2))
      boostEl.textContent = `${Math.round(boost * 100)}%`
      pctEl.textContent = `${pct}%`
      timeEl.textContent = `${elapsed.toFixed(1)}s`
    }

    renderer.render(scene, camera)
    raf = requestAnimationFrame(frame)
  }

  function cleanup(): void {
    cancelAnimationFrame(raf)
    resizeObs.disconnect()
    unbindLeft()
    unbindRight()
    unbindBrake()
    unbindBoost()
    if (closeStream) closeStream()
    if (pollTimer) window.clearInterval(pollTimer)
    sbLobby.dispose()
    window.removeEventListener("keydown", onKeyDown)
    window.removeEventListener("keyup", onKeyUp)
    disposeThreeScene(scene, renderer)
    unmountMinigameOverlay(overlay)
  }

  raf = requestAnimationFrame(frame)
  return cleanup
}
