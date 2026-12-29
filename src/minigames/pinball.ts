import * as THREE from "three"
import {
  bindHoldButton,
  fitCameraForHorizontalSpan,
  minigamePixelRatio,
  minigameShadowMapSize,
  mountMinigameOverlay,
  unmountMinigameOverlay,
} from "./viewport"

export interface PinballTableSpec {
  id: string
  name: string
  subtitle: string
  bg: string
  accent: string
  bumperColour: string
  bumpers: Array<{ x: number; y: number; r: number; pts: number }>
  targets: Array<{ x: number; y: number; w: number; h: number }>
}

export const PINBALL_TABLES: PinballTableSpec[] = [
  {
    id: "dragon_alley",
    name: "Dragon Alley",
    subtitle: "Stuttering-lamp multibonus & red lantern bumpers",
    bg: "#1b1214",
    accent: "#e55b48",
    bumperColour: "#f0b849",
    bumpers: [
      { x: 145, y: 155, r: 22, pts: 150 },
      { x: 235, y: 155, r: 22, pts: 150 },
      { x: 190, y: 225, r: 25, pts: 250 },
      { x: 120, y: 265, r: 16, pts: 100 },
    ],
    targets: [
      { x: 65, y: 195, w: 12, h: 32 },
      { x: 65, y: 245, w: 12, h: 32 },
      { x: 295, y: 195, w: 12, h: 32 },
    ],
  },
  {
    id: "route_30",
    name: "Route 30 Uptown",
    subtitle: "Douglas St express lanes & rain-slicked bumpers",
    bg: "#101a18",
    accent: "#6ec48c",
    bumperColour: "#f0d78a",
    bumpers: [
      { x: 130, y: 145, r: 20, pts: 120 },
      { x: 190, y: 130, r: 20, pts: 180 },
      { x: 250, y: 145, r: 20, pts: 120 },
      { x: 190, y: 215, r: 24, pts: 240 },
    ],
    targets: [
      { x: 75, y: 170, w: 12, h: 30 },
      { x: 295, y: 170, w: 12, h: 30 },
      { x: 295, y: 230, w: 12, h: 30 },
    ],
  },
  {
    id: "harbour_ferry",
    name: "Harbour Ferry",
    subtitle: "Causeway arc, foghorn center & twin dock slings",
    bg: "#0f1724",
    accent: "#5ba4e5",
    bumperColour: "#ffca78",
    bumpers: [
      { x: 190, y: 175, r: 28, pts: 300 },
      { x: 125, y: 225, r: 19, pts: 140 },
      { x: 255, y: 225, r: 19, pts: 140 },
    ],
    targets: [
      { x: 65, y: 150, w: 12, h: 34 },
      { x: 65, y: 210, w: 12, h: 34 },
      { x: 295, y: 150, w: 12, h: 34 },
      { x: 295, y: 210, w: 12, h: 34 },
    ],
  },
  {
    id: "chinatown_midnight",
    name: "Chinatown Midnight",
    subtitle: "Pagoda gate kickback & high-speed upper playfield",
    bg: "#16111e",
    accent: "#d65a9c",
    bumperColour: "#ff9b54",
    bumpers: [
      { x: 150, y: 135, r: 20, pts: 200 },
      { x: 230, y: 135, r: 20, pts: 200 },
      { x: 150, y: 210, r: 20, pts: 200 },
      { x: 230, y: 210, r: 20, pts: 200 },
    ],
    targets: [
      { x: 65, y: 165, w: 12, h: 30 },
      { x: 65, y: 215, w: 12, h: 30 },
      { x: 295, y: 185, w: 12, h: 36 },
    ],
  },
]

const SCORE_KEY = "lantern-days-pinball-v1"
const W = 380
const H = 540
const S = 0.025

function to3DX(x: number): number {
  return (x - W / 2) * S
}

function to3DZ(y: number): number {
  return (y - H / 2) * S
}

export function loadPinballBest(tableId: string): number {
  try {
    const raw = JSON.parse(localStorage.getItem(SCORE_KEY) ?? "{}") as Record<string, number>
    return typeof raw[tableId] === "number" ? raw[tableId] : 0
  } catch {
    return 0
  }
}

function savePinballBest(tableId: string, score: number): number {
  const prev = loadPinballBest(tableId)
  const best = Math.max(prev, score)
  try {
    const raw = JSON.parse(localStorage.getItem(SCORE_KEY) ?? "{}") as Record<string, number>
    raw[tableId] = best
    localStorage.setItem(SCORE_KEY, JSON.stringify(raw))
  } catch {
    /* ignore */
  }
  return best
}

function distToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): { dist: number; cx: number; cy: number; t: number } {
  const dx = bx - ax
  const dy = by - ay
  const lenSq = dx * dx + dy * dy
  const t = lenSq > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq)) : 0
  const cx = ax + dx * t
  const cy = ay + dy * t
  return { dist: Math.hypot(px - cx, py - cy), cx, cy, t }
}

function makePlayfieldTexture(spec: PinballTableSpec): THREE.CanvasTexture {
  const c = document.createElement("canvas")
  c.width = 512
  c.height = 728
  const g = c.getContext("2d")!
  g.fillStyle = spec.bg
  g.fillRect(0, 0, 512, 728)

  // Warm lacquered wood grain lines
  for (let i = 0; i < 64; i++) {
    g.fillStyle = i % 2 === 0 ? "rgba(255,220,160,0.025)" : "rgba(0,0,0,0.08)"
    g.fillRect(i * 8, 0, 4, 728)
  }

  // Brass inlay arcs & lane guides
  g.strokeStyle = "rgba(212, 168, 86, 0.35)"
  g.lineWidth = 4
  g.beginPath()
  g.arc(256, 230, 145, Math.PI, 0)
  g.stroke()
  g.beginPath()
  g.arc(256, 230, 96, 0, Math.PI * 2)
  g.stroke()

  // Painted accent chevrons
  g.strokeStyle = spec.accent
  g.globalAlpha = 0.32
  g.lineWidth = 6
  for (const cy of [350, 385, 420]) {
    g.beginPath()
    g.moveTo(210, cy + 16)
    g.lineTo(256, cy - 8)
    g.lineTo(302, cy + 16)
    g.stroke()
  }
  g.globalAlpha = 1

  // Title emblem on deck
  g.fillStyle = "rgba(247, 238, 219, 0.16)"
  g.font = "bold 26px Georgia, serif"
  g.textAlign = "center"
  g.fillText(spec.name.toUpperCase(), 242, 468)

  g.strokeStyle = "rgba(240, 215, 138, 0.28)"
  g.lineWidth = 3
  g.strokeRect(18, 18, 476, 692)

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

/**
 * Opens the 516 Fisgard St 3D Pinball Arcade overlay with 4 playable tables.
 */
export function openPinballArcadeOverlay(
  _host: HTMLElement,
  onGameEnd: (tableId: string, score: number) => void,
  onClose: () => void,
): () => void {
  const overlay = mountMinigameOverlay("pinball-overlay", "516 Fisgard Pinball Arcade")
  overlay.innerHTML = `
    <div class="mg-stage">
      <canvas></canvas>
      <div class="mg-topbar">
        <div class="mg-topbar-row">
          <div class="mg-title-wrap">
            <div class="mg-title">516 Fisgard Pinball</div>
            <div class="mg-subtitle">Z / Left · / or Right · Space plunger · W/Up nudge</div>
          </div>
          <div class="mg-topbar-group">
            <button type="button" class="mg-btn" data-pb-close>Leave</button>
          </div>
        </div>
        <div class="mg-hud-row">
          <span class="mg-pill">Score <strong data-pb-score>0</strong></span>
          <span class="mg-pill">Mult <strong data-pb-mult>1x</strong></span>
          <span class="mg-pill">Balls <strong data-pb-balls>3</strong></span>
          <span class="mg-pill">Best <strong data-pb-best>0</strong></span>
        </div>
        <div class="mg-hud-row" data-pb-tables></div>
      </div>
      <div class="mg-controls">
        <div class="mg-pad-group">
          <button type="button" class="mg-pad" data-pb-left aria-label="Left flipper">LEFT</button>
        </div>
        <div class="mg-pad-group">
          <button type="button" class="mg-pad small" data-pb-nudge aria-label="Nudge table">Nudge</button>
          <button type="button" class="mg-pad primary" data-pb-launch aria-label="Launch ball">Launch</button>
        </div>
        <div class="mg-pad-group">
          <button type="button" class="mg-pad" data-pb-right aria-label="Right flipper">RIGHT</button>
        </div>
      </div>
      <div class="mg-modal" data-pb-gameover style="display:none;"></div>
    </div>
  `

  const tablesEl = overlay.querySelector<HTMLElement>("[data-pb-tables]")!
  const scoreEl = overlay.querySelector<HTMLElement>("[data-pb-score]")!
  const multEl = overlay.querySelector<HTMLElement>("[data-pb-mult]")!
  const ballsEl = overlay.querySelector<HTMLElement>("[data-pb-balls]")!
  const bestEl = overlay.querySelector<HTMLElement>("[data-pb-best]")!
  const gameOverEl = overlay.querySelector<HTMLElement>("[data-pb-gameover]")!
  const canvas = overlay.querySelector("canvas")!

  // Three.js scene
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" })
  renderer.setPixelRatio(minigamePixelRatio())
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.12
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap

  const scene = new THREE.Scene()
  scene.background = new THREE.Color("#0d0f15")

  const camera = new THREE.PerspectiveCamera(42, 4 / 5, 0.2, 60)
  camera.position.set(0, 12.6, 10.6)
  camera.lookAt(0, 0, 0.5)

  const hemi = new THREE.HemisphereLight("#ffeacc", "#242836", 0.85)
  scene.add(hemi)
  const overhead = new THREE.DirectionalLight("#fff2d6", 1.25)
  overhead.position.set(4, 15, 7)
  overhead.castShadow = true
  const shadowSize = minigameShadowMapSize()
  overhead.shadow.mapSize.set(shadowSize, shadowSize)
  overhead.shadow.camera.near = 2
  overhead.shadow.camera.far = 34
  overhead.shadow.camera.left = -8
  overhead.shadow.camera.right = 8
  overhead.shadow.camera.top = 10
  overhead.shadow.camera.bottom = -10
  scene.add(overhead)

  // Walnut & brass cabinet
  const cabinetGroup = new THREE.Group()
  const walnutMat = new THREE.MeshStandardMaterial({ color: "#3d2417", roughness: 0.6, metalness: 0.08 })
  const brassMat = new THREE.MeshStandardMaterial({ color: "#d4a856", roughness: 0.28, metalness: 0.85 })
  const steelMat = new THREE.MeshStandardMaterial({ color: "#9ba6b5", roughness: 0.25, metalness: 0.88 })

  const deckW = W * S
  const deckH = H * S
  const sideWallL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.35, deckH + 0.9), walnutMat)
  sideWallL.position.set(-deckW / 2 - 0.22, 0.45, 0)
  const sideWallR = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.35, deckH + 0.9), walnutMat)
  sideWallR.position.set(deckW / 2 + 0.22, 0.45, 0)
  const topWall = new THREE.Mesh(new THREE.BoxGeometry(deckW + 0.9, 1.35, 0.45), walnutMat)
  topWall.position.set(0, 0.45, -deckH / 2 - 0.22)
  const bottomWall = new THREE.Mesh(new THREE.BoxGeometry(deckW + 0.9, 1.15, 0.45), walnutMat)
  bottomWall.position.set(0, 0.35, deckH / 2 + 0.22)
  cabinetGroup.add(sideWallL, sideWallR, topWall, bottomWall)

  // Brushed steel side rails & brass corner caps
  for (const sx of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, deckH + 0.6), steelMat)
    rail.position.set(sx * (deckW / 2 + 0.22), 1.14, 0)
    cabinetGroup.add(rail)
    for (const sz of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.2, 0.52), brassMat)
      cap.position.set(sx * (deckW / 2 + 0.22), 1.12, sz * (deckH / 2 + 0.22))
      cabinetGroup.add(cap)
    }
  }

  // Subtle glossy cabinet glass reflection plane
  const glassMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(deckW, deckH),
    new THREE.MeshPhysicalMaterial({
      color: "#ffffff",
      transparent: true,
      opacity: 0.05,
      roughness: 0.06,
      metalness: 0.1,
      depthWrite: false,
    }),
  )
  glassMesh.rotation.x = -Math.PI / 2
  glassMesh.position.y = 0.95
  cabinetGroup.add(glassMesh)
  scene.add(cabinetGroup)

  // Playfield deck
  const deckMat = new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 0.06 })
  const deckMesh = new THREE.Mesh(new THREE.PlaneGeometry(deckW, deckH), deckMat)
  deckMesh.rotation.x = -Math.PI / 2
  deckMesh.receiveShadow = true
  scene.add(deckMesh)

  // Static walls & slingshots
  const walls: Array<[number, number, number, number, number]> = [
    [24, 140, 24, 430, 0.72],
    [24, 140, 62, 64, 0.72],
    [62, 64, 140, 26, 0.72],
    [140, 26, 250, 26, 0.72],
    [250, 26, 330, 64, 0.72],
    [330, 64, 368, 128, 0.72],
    [368, 128, 368, 515, 0.7],
    [336, 515, 368, 515, 0.4],
    [330, 132, 330, 515, 0.72],
    [24, 430, 118, 468, 0.78],
    [330, 430, 246, 468, 0.78],
    [56, 360, 108, 428, 1.35],
    [298, 360, 256, 428, 1.35],
  ]

  const slingMat = new THREE.MeshStandardMaterial({ color: "#e55b48", emissive: "#541911", roughness: 0.35 })
  const wireRailMat = new THREE.MeshStandardMaterial({ color: "#aab5c4", roughness: 0.22, metalness: 0.88 })
  for (const [ax, ay, cx, cy, bounce] of walls) {
    const p1 = new THREE.Vector3(to3DX(ax), 0.16, to3DZ(ay))
    const p2 = new THREE.Vector3(to3DX(cx), 0.16, to3DZ(cy))
    const len = p1.distanceTo(p2)
    const rail = new THREE.Mesh(
      new THREE.CylinderGeometry(bounce > 1.0 ? 0.1 : 0.065, bounce > 1.0 ? 0.1 : 0.065, len, 8),
      bounce > 1.0 ? slingMat : wireRailMat,
    )
    rail.position.copy(p1).add(p2).multiplyScalar(0.5)
    ;(rail as unknown as { quaternion: { setFromUnitVectors(a: THREE.Vector3, b: THREE.Vector3): void } }).quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      p2.clone().sub(p1).normalize(),
    )
    rail.castShadow = true
    scene.add(rail)
  }

  // Flippers
  function createFlipperMesh(accentCol: string): THREE.Group {
    const g = new THREE.Group()
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(52 * S, 0.28, 0.34),
      new THREE.MeshStandardMaterial({ color: "#f7eedb", roughness: 0.3 }),
    )
    body.position.x = (52 * S) / 2
    body.castShadow = true
    const sleeve = new THREE.Mesh(
      new THREE.BoxGeometry(46 * S, 0.2, 0.38),
      new THREE.MeshStandardMaterial({ color: accentCol, roughness: 0.5 }),
    )
    sleeve.position.x = (52 * S) / 2
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.3, 12), brassMat)
    g.add(body, sleeve, cap)
    g.position.y = 0.16
    return g
  }
  const leftFlipperMesh = createFlipperMesh("#e55b48")
  leftFlipperMesh.position.set(to3DX(118), 0.16, to3DZ(468))
  const rightFlipperMesh = createFlipperMesh("#e55b48")
  rightFlipperMesh.position.set(to3DX(246), 0.16, to3DZ(468))
  scene.add(leftFlipperMesh, rightFlipperMesh)

  // Sculpted 3D spring plunger
  const plungerGroup = new THREE.Group()
  const plungerRod = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.85, 10), steelMat)
  plungerRod.rotation.x = Math.PI / 2
  const plungerTip = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.22, 12), brassMat)
  plungerTip.rotation.x = Math.PI / 2
  plungerTip.position.z = -0.35
  plungerGroup.add(plungerRod, plungerTip)
  plungerGroup.position.set(to3DX(352), 0.18, to3DZ(498))
  scene.add(plungerGroup)

  // Chrome steel pinball + contact shadow + speed trail + sparks
  const ballR = 8.5
  const ballMesh = new THREE.Mesh(
    new THREE.SphereGeometry(ballR * S, 20, 16),
    new THREE.MeshStandardMaterial({ color: "#eef4fb", metalness: 0.94, roughness: 0.08 }),
  )
  ballMesh.castShadow = true
  ballMesh.position.y = ballR * S
  scene.add(ballMesh)

  const ballShadow = new THREE.Mesh(
    new THREE.CircleGeometry(ballR * S * 1.15, 16),
    new THREE.MeshBasicMaterial({ color: "#000000", transparent: true, opacity: 0.4, depthWrite: false }),
  )
  ballShadow.rotation.x = -Math.PI / 2
  ballShadow.position.y = 0.015
  scene.add(ballShadow)

  const trailCount = 8
  const trailMeshes = Array.from({ length: trailCount }, (_, i) => {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(ballR * S * (1 - i * 0.09), 10, 8),
      new THREE.MeshBasicMaterial({ color: "#ffe7a8", transparent: true, opacity: 0, depthWrite: false }),
    )
    scene.add(m)
    return m
  })
  const ballHistory: Array<{ x: number; z: number }> = []

  // Spark burst particles
  const sparkCount = 18
  const sparkPos = new Float32Array(sparkCount * 3)
  const sparkVel: Array<{ vx: number; vy: number; vz: number; life: number }> = Array.from({ length: sparkCount }, () => ({
    vx: 0,
    vy: 0,
    vz: 0,
    life: 0,
  }))
  const sparkGeo = new THREE.BufferGeometry()
  sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3))
  const sparkPoints = new THREE.Points(
    sparkGeo,
    new THREE.PointsMaterial({ color: "#fff09c", size: 0.16, transparent: true, opacity: 0.9 }),
  )
  scene.add(sparkPoints)

  function emitSparks(wx: number, wz: number): void {
    for (let i = 0; i < sparkCount; i++) {
      const ang = (i / sparkCount) * Math.PI * 2 + Math.random() * 0.4
      const spd = 2 + Math.random() * 4.5
      sparkPos[i * 3] = wx
      sparkPos[i * 3 + 1] = 0.25
      sparkPos[i * 3 + 2] = wz
      sparkVel[i] = { vx: Math.cos(ang) * spd, vy: 2.5 + Math.random() * 2.5, vz: Math.sin(ang) * spd, life: 0.28 }
    }
  }

  let table = PINBALL_TABLES[0]
  let score = 0
  let mult = 1
  let ballsLeft = 3
  let gameOver = false
  let best = loadPinballBest(table.id)

  const SHOOTER_X = 352
  const PLAYFIELD_RIGHT = 330
  let bx = SHOOTER_X
  let by = 480
  let vx = 0
  let vy = 0
  let inShooter = true
  let plungerPull = 0
  let pulling = false

  let leftHeld = false
  let rightHeld = false
  let leftAngle = 0.42
  let rightAngle = Math.PI - 0.42
  let bumperFlash = new Array<number>(8).fill(0)
  const targetsHit = new Set<number>()
  let nudgeCooldown = 0
  let raf = 0
  let lastT = performance.now()

  const dynamicTableGroup = new THREE.Group()
  scene.add(dynamicTableGroup)
  const bumperMeshes: Array<{ dome: THREE.Mesh; mat: THREE.MeshStandardMaterial; light: THREE.PointLight }> = []
  const targetMeshes: Array<{ mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial }> = []
  let activeDeckTex: THREE.CanvasTexture | null = null

  function rebuildTable3D(spec: PinballTableSpec): void {
    while (dynamicTableGroup.children.length) {
      ;(dynamicTableGroup as unknown as { remove(o: THREE.Object3D): void }).remove(dynamicTableGroup.children[0])
    }
    bumperMeshes.length = 0
    targetMeshes.length = 0
    if (activeDeckTex) (activeDeckTex as unknown as { dispose?: () => void }).dispose?.()
    activeDeckTex = makePlayfieldTexture(spec)
    deckMat.map = activeDeckTex
    deckMat.needsUpdate = true
    slingMat.color.set(spec.accent)

    for (const b of spec.bumpers) {
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(b.r * S * 0.85, b.r * S, 0.22, 16),
        brassMat,
      )
      base.position.set(to3DX(b.x), 0.11, to3DZ(b.y))
      base.castShadow = true
      const dMat = new THREE.MeshStandardMaterial({
        color: spec.bumperColour,
        emissive: spec.bumperColour,
        emissiveIntensity: 0.45,
        transparent: true,
        opacity: 0.9,
        roughness: 0.18,
      })
      const dome = new THREE.Mesh(new THREE.SphereGeometry(b.r * S * 0.9, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), dMat)
      dome.position.set(to3DX(b.x), 0.22, to3DZ(b.y))
      const light = new THREE.PointLight(spec.bumperColour, 0, 3.8, 1.8)
      light.position.set(to3DX(b.x), 0.65, to3DZ(b.y))
      dynamicTableGroup.add(base, dome, light)
      bumperMeshes.push({ dome, mat: dMat, light })
    }

    for (const tg of spec.targets) {
      const tMat = new THREE.MeshStandardMaterial({ color: spec.accent, emissive: spec.accent, emissiveIntensity: 0.4, roughness: 0.3 })
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(tg.w * S, 0.36, tg.h * S), tMat)
      mesh.position.set(to3DX(tg.x + tg.w / 2), 0.18, to3DZ(tg.y + tg.h / 2))
      mesh.castShadow = true
      dynamicTableGroup.add(mesh)
      targetMeshes.push({ mesh, mat: tMat })
    }
  }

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
      narrowAspect: 0.85,
      minHalfWidth: 5.7,
      minDistance: 16.5,
      maxDistance: 28,
    })
    const camWithFov = camera as unknown as { fov: number; updateProjectionMatrix(): void }
    camWithFov.fov = framed.fov
    // Keep camera angled nicely over the playfield on both portrait phones and wide desktops.
    const ratio = framed.distance / 16.5
    camera.position.set(0, 12.6 * ratio, 10.6 * ratio)
    camera.lookAt(0, 0, aspect < 0.8 ? -0.35 : 0.45)
    camWithFov.updateProjectionMatrix()
  }
  const resizeObs = new ResizeObserver(resize)
  resizeObs.observe(canvas)
  resize()

  function resetBall(): void {
    bx = SHOOTER_X
    by = 480
    vx = 0
    vy = 0
    inShooter = true
    plungerPull = 0
    pulling = false
    ballHistory.length = 0
  }

  function startTable(next: PinballTableSpec): void {
    table = next
    score = 0
    mult = 1
    ballsLeft = 3
    gameOver = false
    gameOverEl.style.display = "none"
    best = loadPinballBest(table.id)
    targetsHit.clear()
    bumperFlash = new Array<number>(table.bumpers.length).fill(0)
    rebuildTable3D(table)
    resetBall()
    renderTableButtons()
  }

  function renderTableButtons(): void {
    tablesEl.innerHTML = PINBALL_TABLES.map(
      (t) => `
      <button type="button" class="mg-btn ${t.id === table.id ? "is-selected" : ""}" data-pb-table="${t.id}" style="border-color:${
        t.id === table.id ? t.accent : "rgba(240,215,138,0.28)"
      };">
        ${t.name}
      </button>`,
    ).join("")
    for (const btn of tablesEl.querySelectorAll<HTMLButtonElement>("[data-pb-table]")) {
      btn.addEventListener("click", () => {
        const found = PINBALL_TABLES.find((t) => t.id === btn.dataset.pbTable)
        if (found) startTable(found)
      })
    }
  }
  startTable(PINBALL_TABLES[0])

  function nudgeTable(): void {
    if (nudgeCooldown > 0 || inShooter || gameOver) return
    vy -= 115
    vx += (Math.random() - 0.5) * 90
    nudgeCooldown = 0.65
  }

  function launchBall(): void {
    if (gameOver) {
      startTable(table)
      return
    }
    if (!inShooter) return
    const power = Math.max(0.55, plungerPull)
    vy = -(760 + power * 420)
    vx = -40 - Math.random() * 25
    plungerPull = 0
    pulling = false
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.code === "Escape") {
      cleanup()
      onClose()
      return
    }
    if (e.code === "KeyZ" || e.code === "ArrowLeft" || e.code === "KeyA" || e.code === "ShiftLeft") {
      leftHeld = true
      e.preventDefault()
    }
    if (e.code === "Slash" || e.code === "ArrowRight" || e.code === "KeyD" || e.code === "ShiftRight") {
      rightHeld = true
      e.preventDefault()
    }
    if (e.code === "Space") {
      if (gameOver) startTable(table)
      else if (inShooter) pulling = true
      e.preventDefault()
    }
    if ((e.code === "KeyW" || e.code === "ArrowUp")) {
      nudgeTable()
      e.preventDefault()
    }
  }

  const onKeyUp = (e: KeyboardEvent) => {
    if (e.code === "KeyZ" || e.code === "ArrowLeft" || e.code === "KeyA" || e.code === "ShiftLeft") leftHeld = false
    if (e.code === "Slash" || e.code === "ArrowRight" || e.code === "KeyD" || e.code === "ShiftRight") rightHeld = false
    if (e.code === "Space" && pulling) launchBall()
  }

  window.addEventListener("keydown", onKeyDown)
  window.addEventListener("keyup", onKeyUp)

  const leftBtn = overlay.querySelector("[data-pb-left]")!
  const rightBtn = overlay.querySelector("[data-pb-right]")!
  const launchBtn = overlay.querySelector("[data-pb-launch]")!
  const nudgeBtn = overlay.querySelector("[data-pb-nudge]")!
  const unbindLeft = bindHoldButton(leftBtn, (held) => { btnLeftHeld = held; syncFlipperState() })
  const unbindRight = bindHoldButton(rightBtn, (held) => { btnRightHeld = held; syncFlipperState() })
  let btnLeftHeld = false
  let btnRightHeld = false
  const canvasLeftPointers = new Set<number>()
  const canvasRightPointers = new Set<number>()
  function syncFlipperState(): void {
    leftHeld = btnLeftHeld || canvasLeftPointers.size > 0
    rightHeld = btnRightHeld || canvasRightPointers.size > 0
  }
  const onCanvasDown = (ev: PointerEvent): void => {
    ev.preventDefault()
    if (gameOver) return
    if (inShooter) {
      launchBall()
      return
    }
    const rect = canvas.getBoundingClientRect()
    if (ev.clientX < rect.left + rect.width * 0.5) canvasLeftPointers.add(ev.pointerId)
    else canvasRightPointers.add(ev.pointerId)
    syncFlipperState()
  }
  const onCanvasUp = (ev: PointerEvent): void => {
    canvasLeftPointers.delete(ev.pointerId)
    canvasRightPointers.delete(ev.pointerId)
    syncFlipperState()
  }
  canvas.addEventListener("pointerdown", onCanvasDown)
  canvas.addEventListener("pointerup", onCanvasUp)
  canvas.addEventListener("pointercancel", onCanvasUp)
  launchBtn.addEventListener("click", launchBall)
  nudgeBtn.addEventListener("pointerdown", (ev) => {
    ev.preventDefault()
    nudgeTable()
  })
  overlay.querySelector("[data-pb-close]")?.addEventListener("click", () => {
    cleanup()
    onClose()
  })

  function stepPhysics(dt: number): void {
    if (gameOver) return
    nudgeCooldown = Math.max(0, nudgeCooldown - dt)
    if (pulling && inShooter) plungerPull = Math.min(1, plungerPull + dt * 1.4)

    const targetL = leftHeld ? -0.52 : 0.42
    const targetR = rightHeld ? Math.PI + 0.52 : Math.PI - 0.42
    const prevL = leftAngle
    const prevR = rightAngle
    leftAngle += (targetL - leftAngle) * Math.min(1, dt * 26)
    rightAngle += (targetR - rightAngle) * Math.min(1, dt * 26)
    const omegaL = (leftAngle - prevL) / Math.max(0.001, dt)
    const omegaR = (rightAngle - prevR) / Math.max(0.001, dt)

    const substeps = 4
    const subDt = dt / substeps

    for (let s = 0; s < substeps; s++) {
      if (!inShooter || Math.abs(vy) > 5 || by < 476) {
        vy += 680 * subDt
      }
      bx += vx * subDt
      by += vy * subDt

      if (inShooter && bx < PLAYFIELD_RIGHT - ballR) inShooter = false
      if (!inShooter && bx > PLAYFIELD_RIGHT - ballR && by < 140) {
        bx = PLAYFIELD_RIGHT - ballR
        vx = -Math.abs(vx) * 0.75
      }
      if (inShooter && by > 480) {
        by = 480
        vy = 0
        vx = 0
      }

      for (const [ax, ay, cx, cy, bounce] of walls) {
        const hit = distToSegment(bx, by, ax, ay, cx, cy)
        if (hit.dist < ballR && hit.dist > 0.001) {
          const nx = (bx - hit.cx) / hit.dist
          const ny = (by - hit.cy) / hit.dist
          bx = hit.cx + nx * (ballR + 0.2)
          by = hit.cy + ny * (ballR + 0.2)
          const vn = vx * nx + vy * ny
          if (vn < 0) {
            vx -= (1 + bounce) * vn * nx
            vy -= (1 + bounce) * vn * ny
            if (bounce > 1.0) {
              score += 25 * mult
              emitSparks(to3DX(bx), to3DZ(by))
            }
          }
        }
      }

      table.bumpers.forEach((b, idx) => {
        const dx = bx - b.x
        const dy = by - b.y
        const d = Math.hypot(dx, dy)
        if (d < b.r + ballR && d > 0.001) {
          const nx = dx / d
          const ny = dy / d
          bx = b.x + nx * (b.r + ballR + 0.5)
          by = b.y + ny * (b.r + ballR + 0.5)
          const speed = Math.max(360, Math.hypot(vx, vy) * 1.08)
          vx = nx * speed
          vy = ny * speed
          bumperFlash[idx] = 1
          score += b.pts * mult
          emitSparks(to3DX(bx), to3DZ(by))
        }
      })

      table.targets.forEach((tg, idx) => {
        const cx = Math.max(tg.x, Math.min(bx, tg.x + tg.w))
        const cy = Math.max(tg.y, Math.min(by, tg.y + tg.h))
        const dx = bx - cx
        const dy = by - cy
        const d = Math.hypot(dx, dy)
        if (d < ballR && d > 0.001) {
          const nx = dx / d
          const ny = dy / d
          bx = cx + nx * (ballR + 0.5)
          by = cy + ny * (ballR + 0.5)
          const vn = vx * nx + vy * ny
          if (vn < 0) {
            vx -= 1.8 * vn * nx
            vy -= 1.8 * vn * ny
          }
          if (!targetsHit.has(idx)) {
            targetsHit.add(idx)
            score += 200 * mult
            emitSparks(to3DX(bx), to3DZ(by))
            if (targetsHit.size === table.targets.length) {
              mult = Math.min(5, mult + 1)
              score += 500 * mult
              targetsHit.clear()
            }
          }
        }
      })

      const flippers: Array<{ px: number; py: number; len: number; ang: number; omega: number }> = [
        { px: 118, py: 468, len: 52, ang: leftAngle, omega: omegaL },
        { px: 246, py: 468, len: 52, ang: rightAngle, omega: omegaR },
      ]
      for (const f of flippers) {
        const fx = f.px + Math.cos(f.ang) * f.len
        const fy = f.py + Math.sin(f.ang) * f.len
        const hit = distToSegment(bx, by, f.px, f.py, fx, fy)
        const flipR = 6
        if (hit.dist < ballR + flipR && hit.dist > 0.001) {
          const nx = (bx - hit.cx) / hit.dist
          const ny = (by - hit.cy) / hit.dist
          bx = hit.cx + nx * (ballR + flipR + 0.4)
          by = hit.cy + ny * (ballR + flipR + 0.4)
          const vn = vx * nx + vy * ny
          if (vn < 0) {
            vx -= 1.65 * vn * nx
            vy -= 1.65 * vn * ny
          }
          const tipSpeed = Math.abs(f.omega) * f.len * hit.t
          if (tipSpeed > 25) {
            vx += nx * Math.min(520, tipSpeed * 0.95)
            vy += ny * Math.min(620, tipSpeed * 1.15) - 120
          }
        }
      }

      const spd = Math.hypot(vx, vy)
      if (spd > 1150) {
        vx = (vx / spd) * 1150
        vy = (vy / spd) * 1150
      }

      if (by > H + 14) {
        ballsLeft--
        if (ballsLeft <= 0) {
          gameOver = true
          best = savePinballBest(table.id, score)
          renderTableButtons()
          onGameEnd(table.id, score)
          gameOverEl.style.display = "flex"
          gameOverEl.innerHTML = `
            <div style="font-size:1.7rem;font-family:Georgia,serif;font-weight:700;color:#f0d78a;">Game Over · ${score.toLocaleString()}</div>
            <div style="font-size:0.95rem;color:#d9c4a4;">Best on ${table.name}: <strong>${best.toLocaleString()}</strong></div>
            <div style="display:flex;gap:10px;margin-top:8px;flex-wrap:wrap;justify-content:center;">
              <button type="button" class="mg-btn accent" data-pb-modal-again style="min-height:44px;padding:8px 20px;font-size:0.9rem;">Play Again</button>
              <button type="button" class="mg-btn" data-pb-modal-close style="min-height:44px;padding:8px 20px;font-size:0.9rem;">Leave Arcade</button>
            </div>
          `
          gameOverEl.querySelector("[data-pb-modal-again]")?.addEventListener("click", () => startTable(table))
          gameOverEl.querySelector("[data-pb-modal-close]")?.addEventListener("click", () => {
            cleanup()
            onClose()
          })
        } else {
          resetBall()
        }
        break
      }
    }
  }

  function frame(now: number): void {
    const dt = Math.min(0.033, (now - lastT) / 1000)
    lastT = now
    for (let i = 0; i < bumperFlash.length; i++) bumperFlash[i] = Math.max(0, bumperFlash[i] - dt * 5)

    stepPhysics(dt)

    // Sync 3D meshes with 2D physics
    const wx = to3DX(bx)
    const wz = to3DZ(by)
    ballMesh.position.set(wx, ballR * S, wz)
    ballShadow.position.set(wx, 0.015, wz)

    leftFlipperMesh.rotation.y = -leftAngle
    rightFlipperMesh.rotation.y = -rightAngle
    plungerGroup.position.z = to3DZ(498 + plungerPull * 22)

    bumperMeshes.forEach((bm, idx) => {
      const flash = bumperFlash[idx] ?? 0
      const s = 1 + flash * 0.16
      bm.dome.scale.set(s, s, s)
      bm.mat.emissiveIntensity = 0.45 + flash * 2.4
      bm.light.intensity = flash * 6.5
    })

    targetMeshes.forEach((tm, idx) => {
      const lit = targetsHit.has(idx)
      tm.mesh.position.y = lit ? 0.05 : 0.18
      tm.mat.emissiveIntensity = lit ? 0.05 : 0.55
    })

    // Speed trail on fast shots
    const spd = Math.hypot(vx, vy)
    ballHistory.unshift({ x: wx, z: wz })
    if (ballHistory.length > trailCount) ballHistory.pop()
    for (let i = 0; i < trailCount; i++) {
      const pt = ballHistory[i]
      const tm = trailMeshes[i]
      const tMat = tm.material as THREE.MeshBasicMaterial
      if (!pt || spd < 380) {
        tMat.opacity = 0
      } else {
        tm.position.set(pt.x, ballR * S, pt.z)
        tMat.opacity = (1 - i / trailCount) * 0.32
      }
    }

    // Sparks update
    let anySpark = false
    for (let i = 0; i < sparkCount; i++) {
      const sv = sparkVel[i]
      if (sv.life > 0) {
        anySpark = true
        sv.life -= dt
        sv.vy -= 14 * dt
        sparkPos[i * 3] += sv.vx * dt
        sparkPos[i * 3 + 1] = Math.max(0.02, sparkPos[i * 3 + 1] + sv.vy * dt)
        sparkPos[i * 3 + 2] += sv.vz * dt
      } else {
        sparkPos[i * 3 + 1] = -10
      }
    }
    sparkPoints.visible = anySpark
    if (anySpark) sparkGeo.attributes.position.needsUpdate = true

    scoreEl.textContent = score.toLocaleString()
    multEl.textContent = `${mult}x`
    ballsEl.textContent = String(ballsLeft)
    bestEl.textContent = Math.max(best, score).toLocaleString()

    renderer.render(scene, camera)
    raf = requestAnimationFrame(frame)
  }

  function cleanup(): void {
    cancelAnimationFrame(raf)
    resizeObs.disconnect()
    unbindLeft()
    unbindRight()
    canvas.removeEventListener("pointerdown", onCanvasDown)
    canvas.removeEventListener("pointerup", onCanvasUp)
    canvas.removeEventListener("pointercancel", onCanvasUp)
    window.removeEventListener("keydown", onKeyDown)
    window.removeEventListener("keyup", onKeyUp)
    disposeThreeScene(scene, renderer)
    unmountMinigameOverlay(overlay)
  }

  raf = requestAnimationFrame(frame)
  return cleanup
}
