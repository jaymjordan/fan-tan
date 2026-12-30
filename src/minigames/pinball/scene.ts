import * as THREE from "three"
import { isPhoneDevice } from "../../world/memory"
import { fitCameraForHorizontalSpan, minigamePixelRatio, minigameShadowMapSize } from "../viewport"
import type { PinballDmd } from "./dmd"
import type { PinballState } from "./physics"
import {
  BALL_RADIUS,
  KICKBACK_POS,
  MAIN_FLIPPERS,
  PLAYFIELD_H,
  PLAYFIELD_W,
  PLAYFIELD_WALLS,
  SHOOTER_X,
  WORLD_SCALE,
  toWorldX,
  toWorldZ,
  type PinballTableSpec,
} from "./tables"

export const CAMERA_MODE_LABELS = ["FX Dynamic", "Close Action", "Overhead", "Cabinet Wide"] as const
export type CameraModeIndex = 0 | 1 | 2 | 3

function makePlayfieldTexture(spec: PinballTableSpec, highRes: boolean): THREE.CanvasTexture {
  const cw = highRes ? 1024 : 512
  const ch = highRes ? 1440 : 720
  const c = document.createElement("canvas")
  c.width = cw
  c.height = ch
  const g = c.getContext("2d")!
  const sx = cw / PLAYFIELD_W
  const sy = ch / PLAYFIELD_H

  // Deep radial lacquer background
  const grad = g.createRadialGradient(cw * 0.46, ch * 0.36, cw * 0.08, cw * 0.46, ch * 0.48, ch * 0.68)
  grad.addColorStop(0, spec.accent + "44")
  grad.addColorStop(0.45, spec.bg)
  grad.addColorStop(1, "#090a0e")
  g.fillStyle = grad
  g.fillRect(0, 0, cw, ch)

  // Subtle woodgrain lacquer ribs
  for (let i = 0; i < 64; i++) {
    g.fillStyle = i % 2 === 0 ? "rgba(255,230,180,0.018)" : "rgba(0,0,0,0.09)"
    g.fillRect((i * cw) / 64, 0, cw / 128, ch)
  }

  // Ornate brass arch & centre medallion
  const cx = 183 * sx
  const cy = 345 * sy
  g.save()
  g.strokeStyle = spec.secondaryAccent + "66"
  g.lineWidth = 3 * sx
  g.beginPath()
  g.arc(cx, cy, 78 * sx, 0, Math.PI * 2)
  g.stroke()
  g.beginPath()
  g.arc(cx, cy, 56 * sx, 0, Math.PI * 2)
  g.stroke()
  g.strokeStyle = spec.accent + "77"
  g.lineWidth = 2 * sx
  g.beginPath()
  g.arc(cx, 224 * sy, 108 * sx, Math.PI * 1.05, Math.PI * 1.95)
  g.stroke()
  g.restore()

  // Painted guide lanes leading to both ramps
  for (const ramp of spec.ramps) {
    g.save()
    g.strokeStyle = ramp.colour + "88"
    g.lineWidth = 4 * sx
    for (let k = 0; k < 3; k++) {
      const py = (ramp.entryY + 46 + k * 24) * sy
      const px = (ramp.entryX + (ramp.returnLane === "left" ? 14 : -14) * k * 0.65) * sx
      g.beginPath()
      g.moveTo(px - 12 * sx, py + 8 * sy)
      g.lineTo(px, py - 8 * sy)
      g.lineTo(px + 12 * sx, py + 8 * sy)
      g.stroke()
    }
    g.restore()
  }

  // Shooter lane striped calibration markers (for Skill Shot feel)
  for (let i = 0; i < 6; i++) {
    const ry = (430 + i * 24) * sy
    g.fillStyle = i % 2 === 0 ? "rgba(240,215,138,0.22)" : "rgba(255,255,255,0.06)"
    g.fillRect(348 * sx, ry, 30 * sx, 5 * sy)
  }

  // Bonus multiplier ladder emblems
  const mults = ["2X", "4X", "6X", "8X"]
  g.font = `bold ${Math.round(13 * sx)}px Georgia, serif`
  g.textAlign = "center"
  g.textBaseline = "middle"
  mults.forEach((lbl, i) => {
    const mx = cx
    const my = (388 + i * 25) * sy
    g.strokeStyle = "rgba(240,215,138,0.45)"
    g.lineWidth = 1.6 * sx
    g.beginPath()
    g.arc(mx, my, 10 * sx, 0, Math.PI * 2)
    g.stroke()
    g.fillStyle = "rgba(247,238,219,0.58)"
    g.fillText(lbl, mx, my + 1)
  })

  // Centre table emblem title
  g.fillStyle = "rgba(247,238,219,0.24)"
  g.font = `bold ${Math.round(20 * sx)}px Georgia, serif`
  g.fillText(spec.name.toUpperCase(), cx, cy)
  g.fillStyle = spec.secondaryAccent + "99"
  g.font = `${Math.round(9 * sx)}px system-ui, sans-serif`
  g.fillText("516 FISGARD ARCADE", cx, cy + 20 * sy)

  // Bottom apron graphic below flippers
  g.fillStyle = spec.cabinetWood
  g.beginPath()
  g.moveTo(0, 565 * sy)
  g.lineTo(132 * sx, 620 * sy)
  g.lineTo(0, 620 * sy)
  g.closePath()
  g.fill()
  g.beginPath()
  g.moveTo(344 * sx, 565 * sy)
  g.lineTo(234 * sx, 620 * sy)
  g.lineTo(344 * sx, 620 * sy)
  g.closePath()
  g.fill()

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function makeTransliteTexture(spec: PinballTableSpec): THREE.CanvasTexture {
  const c = document.createElement("canvas")
  c.width = 512
  c.height = 192
  const g = c.getContext("2d")!
  const bg = g.createLinearGradient(0, 0, 512, 192)
  bg.addColorStop(0, spec.bg)
  bg.addColorStop(0.5, spec.accent + "cc")
  bg.addColorStop(1, spec.bg)
  g.fillStyle = bg
  g.fillRect(0, 0, 512, 192)
  g.strokeStyle = spec.secondaryAccent
  g.lineWidth = 8
  g.strokeRect(10, 10, 492, 172)
  g.fillStyle = "#fff5dc"
  g.font = "bold 42px Georgia, serif"
  g.textAlign = "center"
  g.textBaseline = "middle"
  g.fillText(spec.name.toUpperCase(), 256, 78)
  g.fillStyle = spec.secondaryAccent
  g.font = "bold 16px system-ui, sans-serif"
  g.fillText(`516 FISGARD · ${spec.difficulty.toUpperCase()} EDITION`, 256, 134)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function createTableToy(kind: PinballTableSpec["toyKind"], accent: string, secondary: string): {
  group: THREE.Group
  update: (nowSec: number, state: PinballState) => void
} {
  const group = new THREE.Group()
  const brassMat = new THREE.MeshStandardMaterial({ color: "#d8aa54", roughness: 0.25, metalness: 0.85 })
  const darkMat = new THREE.MeshStandardMaterial({ color: "#21191d", roughness: 0.6 })

  if (kind === "dragon") {
    // Pagoda roof arch + spinning brass dragon medallion + swaying red lanterns (tucked back so scoop & rollovers stay clear)
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.55, 0.72, 4), new THREE.MeshStandardMaterial({ color: accent, roughness: 0.45 }))
    roof.rotation.y = Math.PI / 4
    roof.position.set(0, 2.15, -5.05)
    const rim = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 0.9), brassMat)
    rim.position.set(0, 1.78, -5.05)
    const idol = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.14, 12, 24),
      new THREE.MeshStandardMaterial({ color: secondary, emissive: "#783f0a", emissiveIntensity: 0.65, metalness: 0.8, roughness: 0.22 }),
    )
    idol.position.set(0, 1.25, -4.85)
    const lanternMat = new THREE.MeshStandardMaterial({ color: "#ff4f3a", emissive: "#ff2e1c", emissiveIntensity: 1.4 })
    const lanternL = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), lanternMat)
    const lanternR = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), lanternMat)
    lanternL.position.set(-1.15, 1.42, -4.85)
    lanternR.position.set(1.15, 1.42, -4.85)
    group.add(roof, rim, idol, lanternL, lanternR)
    return {
      group,
      update: (nowSec, state) => {
        idol.rotation.y = nowSec * (state.multiballActive ? 4.2 : 1.1)
        idol.position.y = 1.25 + Math.sin(nowSec * 2.4) * 0.08
        lanternL.position.x = -1.15 + Math.sin(nowSec * 2.2) * 0.08
        lanternR.position.x = 1.15 - Math.sin(nowSec * 2.2) * 0.08
      },
    }
  }

  if (kind === "bus") {
    // Elevated miniature double-decker bus running back and forth behind bumpers
    const track = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.14, 0.8), darkMat)
    track.position.set(-0.3, 1.45, -4.3)
    const miniBus = new THREE.Group()
    const lo = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.42, 0.56), new THREE.MeshStandardMaterial({ color: "#2d6f8e", roughness: 0.35 }))
    const hi = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.38, 0.52), new THREE.MeshStandardMaterial({ color: secondary, roughness: 0.35 }))
    hi.position.y = 0.36
    const win = new THREE.Mesh(
      new THREE.BoxGeometry(1.18, 0.16, 0.57),
      new THREE.MeshStandardMaterial({ color: "#fff0b8", emissive: "#ffc44d", emissiveIntensity: 1.0 }),
    )
    win.position.y = 0.38
    miniBus.add(lo, hi, win)
    miniBus.position.set(-0.3, 1.72, -4.3)
    const signalMat = new THREE.MeshStandardMaterial({ color: "#54c986", emissive: "#3be37f", emissiveIntensity: 1.5 })
    const signal = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), signalMat)
    signal.position.set(2.35, 2.0, -4.1)
    group.add(track, miniBus, signal)
    return {
      group,
      update: (nowSec, state) => {
        const speed = state.multiballActive ? 2.4 : 0.85
        miniBus.position.x = -0.3 + Math.sin(nowSec * speed) * 2.0
        signalMat.color.set(state.multiballActive ? "#ffdf4a" : "#54c986")
        signalMat.emissive.set(state.multiballActive ? "#ffbf1f" : "#3be37f")
      },
    }
  }

  if (kind === "lighthouse") {
    // Rotating brass Harbour Lighthouse beacon sweeping translucent light cone
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.56, 2.1, 14), new THREE.MeshStandardMaterial({ color: "#f2e8d4", roughness: 0.55 }))
    tower.position.set(-0.4, 1.05, -4.6)
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.48, 0.45, 14), new THREE.MeshStandardMaterial({ color: "#c44536", roughness: 0.6 }))
    stripe.position.set(-0.4, 1.1, -4.6)
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.45, 14), brassMat)
    cap.position.set(-0.4, 2.35, -4.6)
    const beamPivot = new THREE.Group()
    beamPivot.position.set(-0.4, 2.02, -4.6)
    const beamMat = new THREE.MeshBasicMaterial({ color: "#fff1a8", transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide })
    const beam = new THREE.Mesh(new THREE.ConeGeometry(1.15, 5.2, 12), beamMat)
    beam.rotation.z = Math.PI / 2
    beam.position.x = 2.6
    beamPivot.add(beam)
    group.add(tower, stripe, cap, beamPivot)
    return {
      group,
      update: (nowSec, state) => {
        beamPivot.rotation.y = nowSec * (state.multiballActive ? 4.5 : 1.5)
        beamMat.opacity = state.tilted ? 0 : state.multiballActive ? 0.28 : 0.16
      },
    }
  }

  // Chinatown Midnight: neon Moon Gate + spinning golden Fortune Wheel
  const gate = new THREE.Mesh(
    new THREE.TorusGeometry(1.25, 0.14, 12, 32),
    new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 1.15, roughness: 0.25 }),
  )
  gate.position.set(-0.35, 1.45, -4.5)
  const wheel = new THREE.Mesh(
    new THREE.TorusGeometry(0.68, 0.08, 8, 8),
    new THREE.MeshStandardMaterial({ color: secondary, emissive: "#b35814", emissiveIntensity: 0.7, metalness: 0.85, roughness: 0.22 }),
  )
  wheel.position.set(-0.35, 1.45, -4.35)
  group.add(gate, wheel)
  return {
    group,
    update: (nowSec, state) => {
      wheel.rotation.z = nowSec * (state.multiballActive ? 5.2 : 1.3)
    },
  }
}

function disposeGroup(group: THREE.Object3D): void {
  group.traverse((obj) => {
    const meshObj = obj as unknown as {
      geometry?: { dispose?: () => void }
      material?: THREE.Material | THREE.Material[]
    }
    meshObj.geometry?.dispose?.()
    const mats = Array.isArray(meshObj.material) ? meshObj.material : meshObj.material ? [meshObj.material] : []
    for (const m of mats) {
      for (const val of Object.values(m)) {
        if (val && typeof val === "object" && "isTexture" in val) {
          ;(val as { dispose?: () => void }).dispose?.()
        }
      }
      ;(m as unknown as { dispose?: () => void }).dispose?.()
    }
  })
}

export class PinballScene {
  readonly renderer: THREE.WebGLRenderer
  readonly scene: THREE.Scene
  readonly camera: THREE.PerspectiveCamera
  private dmd: PinballDmd
  private tableGroup = new THREE.Group()
  private dynamicBallsGroup = new THREE.Group()
  private ballPool: Array<{ mesh: THREE.Mesh; shadow: THREE.Mesh; trails: THREE.Mesh[] }> = []
  private bumperMeshes: Array<{ dome: THREE.Mesh; skirt: THREE.Mesh; mat: THREE.MeshStandardMaterial }> = []
  private dropMeshes: THREE.Mesh[] = []
  private standupMeshes: Array<{ mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial }> = []
  private rolloverMeshes: THREE.MeshStandardMaterial[] = []
  private slingMats: THREE.MeshStandardMaterial[] = []
  private rampArrowMats: THREE.MeshStandardMaterial[] = []
  private kickbackMat!: THREE.MeshStandardMaterial
  private ballSaveMat!: THREE.MeshStandardMaterial
  private lockMat!: THREE.MeshStandardMaterial
  private jackpotMat!: THREE.MeshStandardMaterial
  private spinnerPlate!: THREE.Mesh
  private leftFlipper!: THREE.Group
  private rightFlipper!: THREE.Group
  private upperFlipper: THREE.Group | null = null
  private plungerGroup!: THREE.Group
  private toyUpdate: ((nowSec: number, state: PinballState) => void) | null = null
  private transliteMat!: THREE.MeshStandardMaterial
  private deckMat!: THREE.MeshStandardMaterial
  private activeDeckTex: THREE.CanvasTexture | null = null
  private activeTransliteTex: THREE.CanvasTexture | null = null
  private pooledLights: THREE.PointLight[] = []
  private sparkGeo: THREE.BufferGeometry
  private sparkPoints: THREE.Points
  private sparkPos: Float32Array
  private sparkVel: Array<{ vx: number; vy: number; vz: number; life: number }>
  private aspect = 1
  private cameraMode: CameraModeIndex = 0
  private camPos = new THREE.Vector3(0, 14.5, 13.5)
  private camLook = new THREE.Vector3(0, 0.2, 0.8)
  private width = 1
  private height = 1

  constructor(canvas: HTMLCanvasElement, dmd: PinballDmd) {
    this.dmd = dmd
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" })
    this.renderer.setPixelRatio(minigamePixelRatio())
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.15
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap

    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color("#090b10")
    this.scene.fog = new THREE.FogExp2("#090b10", 0.015)

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.2, 80)
    this.camera.position.copy(this.camPos)
    this.camera.lookAt(this.camLook.x, this.camLook.y, this.camLook.z)

    // Lighting rig (strictly capped for iPhone Safari performance)
    this.scene.add(new THREE.HemisphereLight("#ffeacc", "#1a1f2c", 0.8))
    const key = new THREE.DirectionalLight("#fff2d8", 1.25)
    key.position.set(5, 18, 9)
    key.castShadow = true
    const shadowSize = minigameShadowMapSize()
    key.shadow.mapSize.set(shadowSize, shadowSize)
    key.shadow.camera.near = 2
    key.shadow.camera.far = 42
    key.shadow.camera.left = -9
    key.shadow.camera.right = 9
    key.shadow.camera.top = 12
    key.shadow.camera.bottom = -12
    this.scene.add(key)

    // 3 pooled dynamic flasher point lights
    for (let i = 0; i < 3; i++) {
      const pl = new THREE.PointLight("#ffd27a", 0, 5.5, 1.7)
      pl.position.set(0, 1.1, 0)
      this.scene.add(pl)
      this.pooledLights.push(pl)
    }

    this.buildCabinet()
    this.scene.add(this.tableGroup)
    this.scene.add(this.dynamicBallsGroup)
    this.buildBallPool()

    // Spark bursts
    const sparkCount = 26
    this.sparkPos = new Float32Array(sparkCount * 3)
    this.sparkVel = Array.from({ length: sparkCount }, () => ({ vx: 0, vy: 0, vz: 0, life: 0 }))
    this.sparkGeo = new THREE.BufferGeometry()
    this.sparkGeo.setAttribute("position", new THREE.BufferAttribute(this.sparkPos, 3))
    this.sparkPoints = new THREE.Points(
      this.sparkGeo,
      new THREE.PointsMaterial({ color: "#fff1a8", size: 0.17, transparent: true, opacity: 0.92 }),
    )
    this.scene.add(this.sparkPoints)
  }

  private buildCabinet(): void {
    const deckW = PLAYFIELD_W * WORLD_SCALE
    const deckH = PLAYFIELD_H * WORLD_SCALE
    const walnut = new THREE.MeshStandardMaterial({ color: "#331e14", roughness: 0.56, metalness: 0.08 })
    const steel = new THREE.MeshStandardMaterial({ color: "#9ea9b8", roughness: 0.24, metalness: 0.9 })
    const brass = new THREE.MeshStandardMaterial({ color: "#d4a856", roughness: 0.26, metalness: 0.88 })

    // Cabinet base & walls
    const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.65, deckH + 0.96), walnut)
    sideL.position.set(-deckW / 2 - 0.23, 0.52, 0)
    const sideR = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.65, deckH + 0.96), walnut)
    sideR.position.set(deckW / 2 + 0.23, 0.52, 0)
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(deckW + 0.92, 1.65, 0.5), walnut)
    backWall.position.set(0, 0.52, -deckH / 2 - 0.25)
    const lockdown = new THREE.Mesh(new THREE.BoxGeometry(deckW + 0.96, 1.38, 0.65), steel)
    lockdown.position.set(0, 0.42, deckH / 2 + 0.32)
    this.scene.add(sideL, sideR, backWall, lockdown)

    // Side rails & brass corner trim
    for (const sx of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, deckH + 0.7), steel)
      rail.position.set(sx * (deckW / 2 + 0.23), 1.38, 0)
      this.scene.add(rail)
      for (const sz of [-1, 1]) {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.2, 0.54), brass)
        cap.position.set(sx * (deckW / 2 + 0.23), 1.36, sz * (deckH / 2 + 0.24))
        this.scene.add(cap)
      }
    }

    // Illuminated 3D Backbox housing Translite + live amber LED DMD!
    const backbox = new THREE.Mesh(new THREE.BoxGeometry(deckW + 0.85, 5.1, 1.25), walnut)
    backbox.position.set(0, 3.6, -deckH / 2 - 0.95)
    this.transliteMat = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      emissive: "#ffffff",
      emissiveIntensity: 0.42,
      roughness: 0.35,
    })
    const translite = new THREE.Mesh(new THREE.PlaneGeometry(deckW - 0.2, 3.0), this.transliteMat)
    translite.position.set(0, 4.45, -deckH / 2 - 0.31)
    const dmdBezel = new THREE.Mesh(new THREE.BoxGeometry(deckW - 1.2, 1.35, 0.14), new THREE.MeshStandardMaterial({ color: "#121014", roughness: 0.5 }))
    dmdBezel.position.set(0, 2.05, -deckH / 2 - 0.29)
    const dmdScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(deckW - 1.65, 1.1),
      new THREE.MeshBasicMaterial({ map: this.dmd.texture }),
    )
    dmdScreen.position.set(0, 2.05, -deckH / 2 - 0.2)
    this.scene.add(backbox, translite, dmdBezel, dmdScreen)

    // Subtle glass reflection layer
    const glass = new THREE.Mesh(
      new THREE.PlaneGeometry(deckW, deckH),
      new THREE.MeshPhysicalMaterial({
        color: "#ffffff",
        transparent: true,
        opacity: 0.045,
        roughness: 0.06,
        metalness: 0.15,
        depthWrite: false,
      }),
    )
    glass.rotation.x = -Math.PI / 2
    glass.position.y = 1.24
    this.scene.add(glass)

    // Playfield deck plane
    this.deckMat = new THREE.MeshStandardMaterial({ roughness: 0.24, metalness: 0.06 })
    const deck = new THREE.Mesh(new THREE.PlaneGeometry(deckW, deckH), this.deckMat)
    deck.rotation.x = -Math.PI / 2
    deck.receiveShadow = true
    this.scene.add(deck)
  }

  private buildBallPool(): void {
    const ballRWorld = BALL_RADIUS * WORLD_SCALE
    for (let i = 0; i < 3; i++) {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(ballRWorld, 18, 14),
        new THREE.MeshStandardMaterial({ color: "#f0f6fc", metalness: 0.94, roughness: 0.07 }),
      )
      mesh.castShadow = true
      mesh.visible = false
      const shadow = new THREE.Mesh(
        new THREE.CircleGeometry(ballRWorld * 1.18, 14),
        new THREE.MeshBasicMaterial({ color: "#000000", transparent: true, opacity: 0.42, depthWrite: false }),
      )
      shadow.rotation.x = -Math.PI / 2
      shadow.position.y = 0.015
      shadow.visible = false
      const trails = Array.from({ length: 6 }, (_, ti) => {
        const tm = new THREE.Mesh(
          new THREE.SphereGeometry(ballRWorld * (0.95 - ti * 0.12), 8, 6),
          new THREE.MeshBasicMaterial({ color: "#ffe7a8", transparent: true, opacity: 0, depthWrite: false }),
        )
        this.dynamicBallsGroup.add(tm)
        return tm
      })
      this.dynamicBallsGroup.add(mesh, shadow)
      this.ballPool.push({ mesh, shadow, trails })
    }
  }

  private createFlipperMesh(lenPx: number, accent: string): THREE.Group {
    const g = new THREE.Group()
    const brass = new THREE.MeshStandardMaterial({ color: "#d8aa54", roughness: 0.25, metalness: 0.88 })
    const len = lenPx * WORLD_SCALE
    const body = new THREE.Mesh(new THREE.BoxGeometry(len, 0.28, 0.34), new THREE.MeshStandardMaterial({ color: "#f7eedb", roughness: 0.28 }))
    body.position.x = len * 0.5
    body.castShadow = true
    const rubber = new THREE.Mesh(new THREE.BoxGeometry(len * 0.92, 0.19, 0.38), new THREE.MeshStandardMaterial({ color: accent, roughness: 0.46 }))
    rubber.position.x = len * 0.5
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.3, 12), brass)
    g.add(body, rubber, cap)
    g.position.y = 0.16
    return g
  }

  loadTable(spec: PinballTableSpec): void {
    // Dispose old table hardware cleanly
    disposeGroup(this.tableGroup)
    while (this.tableGroup.children.length) {
      ;(this.tableGroup as unknown as { remove(o: THREE.Object3D): void }).remove(this.tableGroup.children[0])
    }
    this.bumperMeshes.length = 0
    this.dropMeshes.length = 0
    this.standupMeshes.length = 0
    this.rolloverMeshes.length = 0
    this.slingMats.length = 0
    this.rampArrowMats.length = 0
    this.upperFlipper = null

    if (this.activeDeckTex) this.activeDeckTex.dispose()
    if (this.activeTransliteTex) this.activeTransliteTex.dispose()
    this.activeDeckTex = makePlayfieldTexture(spec, !isPhoneDevice())
    this.deckMat.map = this.activeDeckTex
    this.deckMat.needsUpdate = true
    this.activeTransliteTex = makeTransliteTexture(spec)
    this.transliteMat.map = this.activeTransliteTex
    this.transliteMat.emissiveMap = this.activeTransliteTex
    this.transliteMat.needsUpdate = true

    const brassMat = new THREE.MeshStandardMaterial({ color: "#d4a856", roughness: 0.26, metalness: 0.88 })
    const steelMat = new THREE.MeshStandardMaterial({ color: "#b6c2d0", roughness: 0.2, metalness: 0.9 })
    const slingMatL = new THREE.MeshStandardMaterial({ color: spec.accent, emissive: spec.accent, emissiveIntensity: 0.35, roughness: 0.34 })
    const slingMatR = new THREE.MeshStandardMaterial({ color: spec.accent, emissive: spec.accent, emissiveIntensity: 0.35, roughness: 0.34 })
    this.slingMats.push(slingMatL, slingMatR)

    // Wall rails & slingshot kickers
    for (const seg of PLAYFIELD_WALLS) {
      const p1 = new THREE.Vector3(toWorldX(seg.ax), 0.16, toWorldZ(seg.ay))
      const p2 = new THREE.Vector3(toWorldX(seg.bx), 0.16, toWorldZ(seg.by))
      const len = p1.distanceTo(p2)
      const mat = seg.slingIndex === 0 ? slingMatL : seg.slingIndex === 1 ? slingMatR : seg.oneWayLeft ? brassMat : steelMat
      const rad = seg.slingIndex !== undefined ? 0.105 : 0.062
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, len, 8), mat)
      rail.position.copy(p1).add(p2).multiplyScalar(0.5)
      ;(rail as unknown as { quaternion: { setFromUnitVectors(a: THREE.Vector3, b: THREE.Vector3): void } }).quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        p2.clone().sub(p1).normalize(),
      )
      rail.castShadow = true
      this.tableGroup.add(rail)
    }

    // Pop bumpers with brass skirts & glowing domes
    for (const b of spec.bumpers) {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(b.r * WORLD_SCALE * 0.86, b.r * WORLD_SCALE, 0.24, 16), brassMat)
      base.position.set(toWorldX(b.x), 0.12, toWorldZ(b.y))
      base.castShadow = true
      const skirt = new THREE.Mesh(
        new THREE.TorusGeometry(b.r * WORLD_SCALE * 0.92, 0.05, 8, 18),
        steelMat,
      )
      skirt.rotation.x = Math.PI / 2
      skirt.position.set(toWorldX(b.x), 0.16, toWorldZ(b.y))
      const dMat = new THREE.MeshStandardMaterial({
        color: spec.bumperColour,
        emissive: spec.bumperColour,
        emissiveIntensity: 0.45,
        transparent: true,
        opacity: 0.92,
        roughness: 0.16,
      })
      const dome = new THREE.Mesh(new THREE.SphereGeometry(b.r * WORLD_SCALE * 0.9, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), dMat)
      dome.position.set(toWorldX(b.x), 0.24, toWorldZ(b.y))
      this.tableGroup.add(base, skirt, dome)
      this.bumperMeshes.push({ dome, skirt, mat: dMat })
    }

    // 3-bank Drop targets
    for (const tg of spec.dropTargets) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(tg.w * WORLD_SCALE, 0.42, tg.h * WORLD_SCALE),
        new THREE.MeshStandardMaterial({ color: spec.secondaryAccent, emissive: spec.secondaryAccent, emissiveIntensity: 0.35, roughness: 0.28 }),
      )
      m.position.set(toWorldX(tg.x + tg.w * 0.5), 0.21, toWorldZ(tg.y + tg.h * 0.5))
      m.castShadow = true
      this.tableGroup.add(m)
      this.dropMeshes.push(m)
    }

    // Standup targets
    for (const tg of spec.targets) {
      const tMat = new THREE.MeshStandardMaterial({ color: spec.accent, emissive: spec.accent, emissiveIntensity: 0.42, roughness: 0.3 })
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(tg.w * WORLD_SCALE, 0.38, tg.h * WORLD_SCALE), tMat)
      mesh.position.set(toWorldX(tg.x + tg.w * 0.5), 0.19, toWorldZ(tg.y + tg.h * 0.5))
      this.tableGroup.add(mesh)
      this.standupMeshes.push({ mesh, mat: tMat })
    }

    // Upper rollover LED lane inserts
    for (const ro of spec.rollovers) {
      const mat = new THREE.MeshStandardMaterial({ color: spec.secondaryAccent, emissive: spec.secondaryAccent, emissiveIntensity: 0.15, roughness: 0.2 })
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.24, 14), mat)
      disc.rotation.x = -Math.PI / 2
      disc.position.set(toWorldX(ro.x), 0.025, toWorldZ(ro.y))
      this.tableGroup.add(disc)
      this.rolloverMeshes.push(mat)
    }

    // Status LED inserts: Kickback, Ball Save (Shoot Again), Lock, Jackpot
    const makeInsert = (x: number, y: number, colour: string, rad = 0.26): THREE.MeshStandardMaterial => {
      const mat = new THREE.MeshStandardMaterial({ color: colour, emissive: colour, emissiveIntensity: 0.2, roughness: 0.2 })
      const m = new THREE.Mesh(new THREE.CircleGeometry(rad, 16), mat)
      m.rotation.x = -Math.PI / 2
      m.position.set(toWorldX(x), 0.026, toWorldZ(y))
      this.tableGroup.add(m)
      return mat
    }
    this.kickbackMat = makeInsert(KICKBACK_POS.x, KICKBACK_POS.y, "#54f09f", 0.22)
    this.ballSaveMat = makeInsert(183, 492, "#ffdf6b", 0.32)
    this.lockMat = makeInsert(spec.lockScoop.x, spec.lockScoop.y, "#58d4ff", spec.lockScoop.r * WORLD_SCALE * 1.15)
    this.jackpotMat = makeInsert(183, 304, "#ff5b7f", 0.36)

    // Elevated acrylic ramps + twin brushed-steel wireform habitrails!
    for (const ramp of spec.ramps) {
      const pts3 = ramp.points.map((p) => new THREE.Vector3(toWorldX(p.x), p.zH + 0.12, toWorldZ(p.y)))
      const curve = new THREE.CatmullRomCurve3(pts3)
      const deckTube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 34, 0.22, 6, false),
        new THREE.MeshPhysicalMaterial({
          color: ramp.colour,
          transparent: true,
          opacity: 0.24,
          roughness: 0.15,
          metalness: 0.1,
          depthWrite: false,
        }),
      )
      deckTube.scale.y = 0.35
      deckTube.position.y = 0.05
      const railOffset = 0.22
      const leftPts = pts3.map((p) => new THREE.Vector3(p.x - railOffset, p.y + 0.08, p.z))
      const rightPts = pts3.map((p) => new THREE.Vector3(p.x + railOffset, p.y + 0.08, p.z))
      const railL = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(leftPts), 32, 0.036, 6, false), steelMat)
      const railR = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rightPts), 32, 0.036, 6, false), steelMat)
      this.tableGroup.add(deckTube, railL, railR)

      // Glowing arrow insert at ramp entrance
      const arrowMat = new THREE.MeshStandardMaterial({ color: ramp.colour, emissive: ramp.colour, emissiveIntensity: 0.6, roughness: 0.2 })
      const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.56, 3), arrowMat)
      arrow.rotation.x = -Math.PI / 2
      arrow.position.set(toWorldX(ramp.entryX), 0.03, toWorldZ(ramp.entryY + 34))
      this.tableGroup.add(arrow)
      this.rampArrowMats.push(arrowMat)
    }

    // Lock scoop saucer ring
    const scoopRing = new THREE.Mesh(new THREE.TorusGeometry(spec.lockScoop.r * WORLD_SCALE, 0.06, 8, 18), brassMat)
    scoopRing.rotation.x = Math.PI / 2
    scoopRing.position.set(toWorldX(spec.lockScoop.x), 0.06, toWorldZ(spec.lockScoop.y))
    this.tableGroup.add(scoopRing)

    // Spinner gate bracket + rotating metallic plate
    const spX = toWorldX(spec.spinner.x)
    const spZ = toWorldZ(spec.spinner.y)
    const arch = new THREE.Mesh(new THREE.TorusGeometry(spec.spinner.width * WORLD_SCALE * 0.5, 0.04, 6, 12, Math.PI), steelMat)
    arch.position.set(spX, 0.35, spZ)
    this.spinnerPlate = new THREE.Mesh(
      new THREE.BoxGeometry(spec.spinner.width * WORLD_SCALE * 0.85, 0.34, 0.03),
      new THREE.MeshStandardMaterial({ color: spec.secondaryAccent, metalness: 0.85, roughness: 0.22 }),
    )
    this.spinnerPlate.position.set(spX, 0.36, spZ)
    this.tableGroup.add(arch, this.spinnerPlate)

    // Flippers
    this.leftFlipper = this.createFlipperMesh(MAIN_FLIPPERS.left.len, spec.accent)
    this.leftFlipper.position.set(toWorldX(MAIN_FLIPPERS.left.px), 0.16, toWorldZ(MAIN_FLIPPERS.left.py))
    this.rightFlipper = this.createFlipperMesh(MAIN_FLIPPERS.right.len, spec.accent)
    this.rightFlipper.position.set(toWorldX(MAIN_FLIPPERS.right.px), 0.16, toWorldZ(MAIN_FLIPPERS.right.py))
    this.tableGroup.add(this.leftFlipper, this.rightFlipper)

    if (spec.upperFlipper) {
      this.upperFlipper = this.createFlipperMesh(spec.upperFlipper.len, spec.secondaryAccent)
      this.upperFlipper.position.set(toWorldX(spec.upperFlipper.px), 0.16, toWorldZ(spec.upperFlipper.py))
      this.tableGroup.add(this.upperFlipper)
    }

    // Spring plunger rod + glowing tip
    this.plungerGroup = new THREE.Group()
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.0, 10), steelMat)
    rod.rotation.x = Math.PI / 2
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.24, 12), brassMat)
    tip.rotation.x = Math.PI / 2
    tip.position.z = -0.45
    this.plungerGroup.add(rod, tip)
    this.plungerGroup.position.set(toWorldX(SHOOTER_X), 0.2, toWorldZ(574))
    this.tableGroup.add(this.plungerGroup)

    // Animated 3D table centerpiece toy
    const toy = createTableToy(spec.toyKind, spec.accent, spec.secondaryAccent)
    this.tableGroup.add(toy.group)
    this.toyUpdate = toy.update
  }

  emitSparks(x: number, y: number, count = 10): void {
    const wx = toWorldX(x)
    const wz = toWorldZ(y)
    let spawned = 0
    for (let i = 0; i < this.sparkVel.length && spawned < count; i++) {
      if (this.sparkVel[i].life > 0) continue
      const ang = Math.random() * Math.PI * 2
      const spd = 2.2 + Math.random() * 4.5
      this.sparkPos[i * 3] = wx
      this.sparkPos[i * 3 + 1] = 0.28
      this.sparkPos[i * 3 + 2] = wz
      this.sparkVel[i] = { vx: Math.cos(ang) * spd, vy: 2.2 + Math.random() * 2.5, vz: Math.sin(ang) * spd, life: 0.3 }
      spawned++
    }
  }

  flashLightAt(idx: number, x: number, y: number, colour: string, intensity = 7.5): void {
    const pl = this.pooledLights[idx % this.pooledLights.length]
    if (!pl) return
    pl.position.set(toWorldX(x), 1.15, toWorldZ(y))
    pl.color.set(colour)
    pl.intensity = intensity
  }

  setCameraMode(mode: CameraModeIndex): void {
    this.cameraMode = mode
  }

  getCameraMode(): CameraModeIndex {
    return this.cameraMode
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, Math.floor(width))
    this.height = Math.max(1, Math.floor(height))
    this.aspect = this.width / this.height
    this.renderer.setSize(this.width, this.height, false)
    this.camera.aspect = this.aspect
    this.camera.updateProjectionMatrix()
  }

  render(dt: number, nowSec: number, state: PinballState): void {
    // Sync flippers & plunger
    this.leftFlipper.rotation.y = -state.leftAngle
    this.rightFlipper.rotation.y = -state.rightAngle
    if (this.upperFlipper) this.upperFlipper.rotation.y = -state.upperAngle
    this.plungerGroup.position.z = toWorldZ(574 + state.plungerPull * 28)

    // Sync spinner
    this.spinnerPlate.rotation.x = state.spinnerAngle

    // Sync bumpers
    this.bumperMeshes.forEach((bm, i) => {
      const f = state.bumperFlash[i] ?? 0
      const sc = 1 + f * 0.16
      bm.dome.scale.set(sc, sc, sc)
      bm.skirt.position.y = 0.16 - f * 0.08
      bm.mat.emissiveIntensity = state.tilted ? 0.04 : 0.42 + f * 2.5
    })

    // Sync drop targets
    this.dropMeshes.forEach((m, i) => {
      const down = state.dropDown[i]
      m.position.y = down ? -0.14 : 0.21
    })

    // Sync standups
    this.standupMeshes.forEach((sm, i) => {
      const hit = state.standupHit[i]
      sm.mat.emissiveIntensity = state.tilted ? 0.05 : hit ? 1.45 : 0.35
    })

    // Sync slingshots
    this.slingMats.forEach((m, i) => {
      const f = state.slingFlash[i] ?? 0
      m.emissiveIntensity = state.tilted ? 0.04 : 0.32 + f * 2.4
    })

    // Sync LED inserts
    const pulse = 0.5 + 0.5 * Math.sin(nowSec * 7.5)
    this.rolloverMeshes.forEach((m, i) => {
      const skillFlash = state.skillShotTimer > 0 && i === state.skillShotLane
      m.emissiveIntensity = state.tilted ? 0 : skillFlash ? 1.2 + pulse * 1.4 : state.rolloverLit[i] ? 1.85 : 0.12
    })
    this.kickbackMat.emissiveIntensity = state.tilted ? 0 : state.kickbackLit ? 1.0 + pulse * 0.9 : 0.06
    this.ballSaveMat.emissiveIntensity = state.tilted
      ? 0
      : state.ballSaveTimer > 0
        ? state.ballSaveTimer < 3.5
          ? (Math.floor(nowSec * 12) % 2) * 2.0
          : 1.25 + pulse * 0.8
        : 0.06
    this.lockMat.emissiveIntensity = state.tilted ? 0 : state.lockLit ? 0.9 + pulse * 1.2 + state.scoopFlash * 1.8 : 0.08
    this.jackpotMat.emissiveIntensity = state.tilted
      ? 0
      : state.multiballActive
        ? (state.superJackpotLit ? 2.4 : 1.4) + pulse * 1.2
        : 0.06
    this.rampArrowMats.forEach((m, i) => {
      const strobe = state.multiballActive ? 1.2 + Math.sin(nowSec * 14 + i * 2) * 0.9 : 0.55 + pulse * 0.5
      m.emissiveIntensity = state.tilted ? 0 : strobe
    })

    // Sync pooled flasher lights decay
    for (const pl of this.pooledLights) {
      if (pl.intensity > 0.01) pl.intensity = Math.max(0, pl.intensity - dt * 16)
    }

    // Sync ball pool & speed trails
    const ballRWorld = BALL_RADIUS * WORLD_SCALE
    for (let i = 0; i < this.ballPool.length; i++) {
      const slot = this.ballPool[i]
      const b = state.balls[i]
      if (!b) {
        slot.mesh.visible = false
        slot.shadow.visible = false
        slot.trails.forEach((tm) => {
          ;(tm.material as THREE.MeshBasicMaterial).opacity = 0
        })
        continue
      }
      const wx = toWorldX(b.x)
      const wz = toWorldZ(b.y)
      slot.mesh.visible = true
      slot.shadow.visible = true
      slot.mesh.position.set(wx, ballRWorld + b.zH, wz)
      slot.shadow.position.set(wx, 0.02 + Math.min(0.05, b.zH * 0.02), wz)
      const spd = Math.hypot(b.vx, b.vy)
      const showTrail = spd > 420 || b.onRampId !== null
      slot.trails.forEach((tm, ti) => {
        const pt = b.trail[ti + 1]
        const mat = tm.material as THREE.MeshBasicMaterial
        if (!pt || !showTrail) {
          mat.opacity = 0
        } else {
          tm.position.set(toWorldX(pt.x), ballRWorld + pt.zH, toWorldZ(pt.y))
          mat.opacity = (1 - ti / slot.trails.length) * 0.34
        }
      })
    }

    // Update animated centerpiece toy
    if (this.toyUpdate) this.toyUpdate(nowSec, state)

    // Update sparks
    let anySpark = false
    for (let i = 0; i < this.sparkVel.length; i++) {
      const sv = this.sparkVel[i]
      if (sv.life > 0) {
        anySpark = true
        sv.life -= dt
        sv.vy -= 14 * dt
        this.sparkPos[i * 3] += sv.vx * dt
        this.sparkPos[i * 3 + 1] = Math.max(0.02, this.sparkPos[i * 3 + 1] + sv.vy * dt)
        this.sparkPos[i * 3 + 2] += sv.vz * dt
      } else {
        this.sparkPos[i * 3 + 1] = -20
      }
    }
    this.sparkPoints.visible = anySpark
    if (anySpark) this.sparkGeo.attributes.position.needsUpdate = true

    // Pinball FX smooth camera rigs (always portrait-safe!)
    const leadBall = state.balls.reduce<typeof state.balls[number] | null>(
      (best, cur) => (!best || cur.y < best.y ? cur : best),
      null,
    )
    const leadZ = leadBall ? toWorldZ(leadBall.y) : 2.0
    const leadX = leadBall ? toWorldX(leadBall.x) : 0
    const inShooter = state.balls.length > 0 && state.balls.every((b) => b.inShooter)

    const framed = fitCameraForHorizontalSpan({
      aspect: this.aspect,
      baseFov: this.cameraMode === 3 ? 46 : 42,
      narrowFov: this.cameraMode === 3 ? 54 : 52,
      narrowAspect: 0.88,
      minHalfWidth: 5.55,
      minDistance: this.cameraMode === 1 ? 12.2 : this.cameraMode === 3 ? 21.5 : 16.8,
      maxDistance: 30,
    })
    const camWithFov = this.camera as unknown as { fov: number; updateProjectionMatrix(): void }
    if (Math.abs(camWithFov.fov - framed.fov) > 0.05) {
      camWithFov.fov = framed.fov
      camWithFov.updateProjectionMatrix()
    }
    const r = framed.distance / 16.8
    const targetPos = new THREE.Vector3()
    const targetLook = new THREE.Vector3()
    if (this.cameraMode === 0) {
      // FX Dynamic: tracks lead ball Z subtly, zooms gently on shooter during pull
      if (inShooter && state.pulling) {
        targetPos.set(leadX * 0.35, 11.4 * r, 11.8 * r)
        targetLook.set(leadX * 0.25, 0.2, 2.2)
      } else {
        targetPos.set(leadX * 0.14, 13.0 * r, 11.6 * r + leadZ * 0.22)
        targetLook.set(leadX * 0.08, 0.15, 0.55 + leadZ * 0.28)
      }
    } else if (this.cameraMode === 1) {
      // Close Action
      targetPos.set(leadX * 0.28, 9.2 * r, 8.8 * r + leadZ * 0.45)
      targetLook.set(leadX * 0.18, 0.2, leadZ * 0.55)
    } else if (this.cameraMode === 2) {
      // Locked Overhead
      targetPos.set(0, 18.2 * r, 4.8 * r)
      targetLook.set(0, 0, -0.3)
    } else {
      // Cabinet Wide (shows backbox & live 3D DMD)
      targetPos.set(0, 13.4 * r, 14.5 * r)
      targetLook.set(0, 1.3, -1.6)
    }

    const alpha = Math.min(1, dt * 6.5)
    this.camPos.lerp(targetPos, alpha)
    this.camLook.lerp(targetLook, alpha)

    const sx = state.camShake > 0 ? Math.sin(nowSec * 65) * state.camShake * 0.32 + state.camShakeX * state.camShake : 0
    const sy = state.camShake > 0 ? Math.cos(nowSec * 58) * state.camShake * 0.22 + state.camShakeY * state.camShake : 0
    this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z)
    this.camera.lookAt(this.camLook.x, this.camLook.y, this.camLook.z)

    this.renderer.render(this.scene, this.camera)
  }

  dispose(): void {
    disposeGroup(this.tableGroup)
    disposeGroup(this.dynamicBallsGroup)
    if (this.activeDeckTex) this.activeDeckTex.dispose()
    if (this.activeTransliteTex) this.activeTransliteTex.dispose()
    this.sparkGeo.dispose?.()
    ;(this.renderer as unknown as { dispose?: () => void }).dispose?.()
  }
}
