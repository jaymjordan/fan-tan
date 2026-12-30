import * as THREE from "three"
import type { PinballState } from "./physics"

interface DmdCallout {
  title: string
  sub: string
  ttl: number
  maxTtl: number
  colour: string
  flash: boolean
}

/**
 * Procedural amber/gold LED Dot-Matrix Display (DMD) shared by the 3D backbox
 * screen and the top mobile/desktop HUD mirror.
 */
export class PinballDmd {
  readonly canvas: HTMLCanvasElement
  readonly texture: THREE.CanvasTexture
  private ctx: CanvasRenderingContext2D
  private offscreen: HTMLCanvasElement
  private offCtx: CanvasRenderingContext2D
  private queue: DmdCallout[] = []
  private active: DmdCallout | null = null
  private time = 0
  private colour = "#ffb347"
  private mirrorCanvas: HTMLCanvasElement | null = null

  constructor() {
    this.canvas = document.createElement("canvas")
    this.canvas.width = 256
    this.canvas.height = 64
    this.ctx = this.canvas.getContext("2d")!

    this.offscreen = document.createElement("canvas")
    this.offscreen.width = 128
    this.offscreen.height = 32
    this.offCtx = this.offscreen.getContext("2d", { willReadFrequently: true })!

    this.texture = new THREE.CanvasTexture(this.canvas)
    this.texture.colorSpace = THREE.SRGBColorSpace
  }

  setColour(hex: string): void {
    this.colour = hex
  }

  setMirror(canvas: HTMLCanvasElement | null): void {
    this.mirrorCanvas = canvas
    if (canvas) {
      canvas.width = 256
      canvas.height = 64
    }
  }

  push(title: string, sub = "", duration = 1.65, colour?: string, flash = false): void {
    const entry: DmdCallout = {
      title: title.toUpperCase(),
      sub: sub.toUpperCase(),
      ttl: duration,
      maxTtl: duration,
      colour: colour ?? this.colour,
      flash,
    }
    if (flash) {
      this.active = entry
      this.queue.length = 0
    } else if (this.queue.length < 4) {
      this.queue.push(entry)
    }
  }

  clear(): void {
    this.queue.length = 0
    this.active = null
  }

  update(dt: number, state: PinballState): void {
    this.time += dt
    if (this.active) {
      this.active.ttl -= dt
      if (this.active.ttl <= 0) this.active = null
    }
    if (!this.active && this.queue.length > 0) {
      this.active = this.queue.shift()!
    }

    const og = this.offCtx
    og.fillStyle = "#000000"
    og.fillRect(0, 0, 128, 32)
    og.fillStyle = "#ffffff"
    og.textAlign = "center"
    og.textBaseline = "middle"

    let displayColour = this.colour
    let drawDimmed = false

    if (this.active) {
      displayColour = this.active.colour
      const blink = this.active.flash && Math.floor(this.time * 12) % 2 === 1
      if (!blink) {
        if (this.active.sub) {
          og.font = this.active.title.length > 15 ? "bold 10px monospace" : "bold 12px monospace"
          og.fillText(this.active.title.slice(0, 20), 64, 11)
          og.font = "bold 9px monospace"
          og.fillText(this.active.sub.slice(0, 22), 64, 24)
        } else {
          og.font = this.active.title.length > 13 ? "bold 11px monospace" : "bold 14px monospace"
          og.fillText(this.active.title.slice(0, 18), 64, 16)
        }
      }
    } else if (state.tilted) {
      displayColour = "#ff4e3b"
      if (Math.floor(this.time * 4) % 2 === 0) {
        og.font = "bold 16px monospace"
        og.fillText("TILT!", 64, 16)
      }
    } else if (state.gameOver) {
      og.font = "bold 12px monospace"
      og.fillText("GAME OVER", 64, 10)
      og.font = "bold 10px monospace"
      og.fillText(state.score.toLocaleString(), 64, 23)
    } else {
      const mission = state.table.missions[state.missionIdx]
      og.font = "bold 15px monospace"
      og.textAlign = "right"
      og.fillText(state.score.toLocaleString(), 124, 11)
      og.textAlign = "left"
      og.font = "bold 8px monospace"
      og.fillText(`B${state.ballNumber}`, 4, 8)
      og.fillText(`${state.bonusMult}X`, 4, 17)
      og.textAlign = "center"
      if (state.multiballActive) {
        displayColour = "#ffdf6b"
        og.fillText("MULTIBALL · SHOOT RAMPS", 64, 26)
      } else if (state.balls.some((b) => b.inShooter)) {
        const pct = Math.round(state.plungerPull * 100)
        og.fillText(pct > 2 ? `PULL ${pct}% · RELEASE!` : "HOLD LAUNCH FOR SKILL", 64, 26)
      } else if (mission) {
        og.fillText(`${mission.title.toUpperCase()} ${state.missionHits}/${mission.targetHits}`.slice(0, 22), 64, 26)
      } else {
        og.fillText(`BEST ${state.best.toLocaleString()}`, 64, 26)
      }
      drawDimmed = state.tiltWarnings > 0 && Math.floor(this.time * 6) % 2 === 0
    }

    // Paint authentic circular LED dot-matrix onto 256x64 display canvas
    const g = this.ctx
    g.fillStyle = "#0b0806"
    g.fillRect(0, 0, 256, 64)

    const img = og.getImageData(0, 0, 128, 32).data
    // Draw subtle unlit grid first
    g.fillStyle = "rgba(80, 56, 30, 0.22)"
    for (let y = 0; y < 32; y += 2) {
      for (let x = 0; x < 128; x += 2) {
        g.fillRect(x * 2 + 1, y * 2 + 1, 3, 3)
      }
    }
    g.fillStyle = drawDimmed ? "#ff5c42" : displayColour
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 128; x++) {
        const a = img[(y * 128 + x) * 4]
        if (a > 90) {
          g.fillRect(x * 2 + 0.35, y * 2 + 0.35, 1.55, 1.55)
        }
      }
    }

    this.texture.needsUpdate = true
    if (this.mirrorCanvas) {
      const mg = this.mirrorCanvas.getContext("2d")
      if (mg) {
        mg.clearRect(0, 0, this.mirrorCanvas.width, this.mirrorCanvas.height)
        mg.drawImage(this.canvas, 0, 0)
      }
    }
  }

  dispose(): void {
    this.texture.dispose()
  }
}
