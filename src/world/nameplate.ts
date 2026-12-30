import * as THREE from "three"
import { sanitizeCharacterName } from "../content/characters"

const CANVAS_W = 512
const CANVAS_H = 96
const SPRITE_W = 1.55
const SPRITE_H = 0.29
const HEAD_CLEARANCE_M = 0.28

export type NameplateRig = {
  sprite: THREE.Sprite
  canvas: HTMLCanvasElement
  tex: THREE.CanvasTexture
  update(name: string, heightM: number, speaking?: boolean): void
  dispose(): void
}

function fitFontPx(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): number {
  for (let px = 34; px >= 22; px -= 2) {
    ctx.font = `600 ${px}px system-ui, -apple-system, sans-serif`
    if (ctx.measureText(text).width <= maxWidth) return px
  }
  return 22
}

function drawNameplate(
  canvas: HTMLCanvasElement,
  name: string,
  speaking: boolean,
): void {
  const ctx = canvas.getContext("2d")
  if (!ctx) return
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H)

  const padY = 14
  const pillH = CANVAS_H - padY * 2
  const maxPillW = CANVAS_W - 40
  const maxTextW = speaking ? maxPillW - 112 : maxPillW - 76
  const fontPx = fitFontPx(ctx, name, maxTextW)
  ctx.font = `600 ${fontPx}px system-ui, -apple-system, sans-serif`
  const textW = Math.min(maxTextW, ctx.measureText(name).width)

  const pillW = Math.min(maxPillW, Math.max(170, Math.ceil(textW + (speaking ? 112 : 76))))
  const pillX = (CANVAS_W - pillW) / 2

  ctx.fillStyle = speaking ? "rgba(22, 54, 36, 0.92)" : "rgba(16, 20, 26, 0.86)"
  ctx.beginPath()
  ctx.roundRect(pillX, padY, pillW, pillH, pillH / 2)
  ctx.fill()

  ctx.strokeStyle = speaking ? "#7de8a5" : "rgba(240, 215, 138, 0.55)"
  ctx.lineWidth = speaking ? 4 : 2.5
  ctx.stroke()

  if (speaking) {
    ctx.fillStyle = "#7de8a5"
    ctx.beginPath()
    ctx.arc(pillX + 34, CANVAS_H / 2, 9, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.fillStyle = "#faf3e4"
  ctx.fillText(name, pillX + pillW / 2 + (speaking ? 14 : 0), CANVAS_H / 2 + 1, maxTextW)
}

/**
 * Shared high-clarity overhead nameplate sized for up to 18 characters and
 * positioned relative to each character's actual height in metres.
 */
export function createNameplate(name: string, heightM: number, speaking = false): NameplateRig {
  const cleanName = sanitizeCharacterName(name)
  const hasDom = typeof document !== "undefined"
  const canvas = hasDom
    ? document.createElement("canvas")
    : ({ width: CANVAS_W, height: CANVAS_H, getContext: () => null } as unknown as HTMLCanvasElement)
  canvas.width = CANVAS_W
  canvas.height = CANVAS_H
  drawNameplate(canvas, cleanName, speaking)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })
  const sprite = new THREE.Sprite(mat)
  sprite.scale.set(SPRITE_W, SPRITE_H, 1)
  sprite.position.set(0, heightM + HEAD_CLEARANCE_M, 0)
  ;(sprite as THREE.Sprite & { renderOrder: number }).renderOrder = 10

  let curName = cleanName
  let curSpeaking = speaking

  return {
    sprite,
    canvas,
    tex,
    update(nextName: string, nextHeightM: number, nextSpeaking = false) {
      const sanitized = sanitizeCharacterName(nextName)
      sprite.position.y = nextHeightM + HEAD_CLEARANCE_M
      if (sanitized !== curName || nextSpeaking !== curSpeaking) {
        curName = sanitized
        curSpeaking = nextSpeaking
        drawNameplate(canvas, curName, curSpeaking)
        tex.needsUpdate = true
      }
    },
    dispose() {
      sprite.parent?.remove(sprite)
      tex.dispose()
      mat.dispose()
    },
  }
}
