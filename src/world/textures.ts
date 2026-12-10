import * as THREE from "three"

export type TextureSet = {
  masonry: THREE.CanvasTexture
  masonryBump: THREE.CanvasTexture
  stripe: THREE.CanvasTexture
  redbrick: THREE.CanvasTexture
  redbrickBump: THREE.CanvasTexture
  metal: THREE.CanvasTexture
  pavement: THREE.CanvasTexture
  pavementBump: THREE.CanvasTexture
  pavementRough: THREE.CanvasTexture
  asphalt: THREE.CanvasTexture
  asphaltRough: THREE.CanvasTexture
  wood: THREE.CanvasTexture
  woodBump: THREE.CanvasTexture
  plaster: THREE.CanvasTexture
  floorboards: THREE.CanvasTexture
  copper: THREE.CanvasTexture
  copperBump: THREE.CanvasTexture
  window: THREE.CanvasTexture
}

function canvasTexture(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
  opts: { srgb?: boolean; anisotropy?: number } = {},
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas")
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("Canvas is unavailable")
  draw(ctx, size)
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  if (opts.srgb !== false) texture.colorSpace = THREE.SRGBColorSpace
  if (opts.anisotropy) texture.anisotropy = opts.anisotropy
  texture.needsUpdate = true
  return texture
}

function grain(ctx: CanvasRenderingContext2D, size: number, seed: number, count: number, darkAlpha = 0.13, lightAlpha = 0.12): void {
  let state = seed >>> 0
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = random() > 0.5 ? `rgba(255,247,226,${lightAlpha})` : `rgba(21,25,27,${darkAlpha})`
    const x = random() * size
    const y = random() * size
    const span = 0.6 + random() * 2.2
    ctx.fillRect(x, y, span, span)
  }
}

/** Original procedural PBR surfaces for Downtown Victoria. Nothing here is a photo. */
export function makeTextures(): TextureSet {
  const masonry = canvasTexture(512, (ctx, size) => {
    ctx.fillStyle = "#b9afa2"
    ctx.fillRect(0, 0, size, size)
    const rows = 10
    const h = size / rows
    for (let row = 0; row < rows; row++) {
      const offset = row % 2 ? 48 : 0
      for (let x = -96; x < size; x += 96) {
        const shade = 202 + ((row * 23 + x * 7) % 32)
        ctx.fillStyle = `rgb(${shade}, ${shade - 8}, ${shade - 16})`
        ctx.fillRect(x + offset + 3, row * h + 3, 90, h - 6)
      }
    }
    ctx.fillStyle = "rgba(42,38,34,0.08)"
    for (let i = 0; i < 60; i++) ctx.fillRect((i * 73) % size, (i * 97) % size, 12 + (i % 6) * 4, 3)
    grain(ctx, size, 17, 6500, 0.12, 0.1)
  }, { anisotropy: 4 })

  const masonryBump = canvasTexture(512, (ctx, size) => {
    ctx.fillStyle = "#484848"
    ctx.fillRect(0, 0, size, size)
    const rows = 10
    const h = size / rows
    for (let row = 0; row < rows; row++) {
      const offset = row % 2 ? 48 : 0
      for (let x = -96; x < size; x += 96) {
        const v = 185 + ((row * 19 + x * 11) % 36)
        ctx.fillStyle = `rgb(${v},${v},${v})`
        ctx.fillRect(x + offset + 3, row * h + 3, 90, h - 6)
      }
    }
    grain(ctx, size, 19, 5000, 0.18, 0.18)
  }, { srgb: false, anisotropy: 4 })

  const stripe = canvasTexture(256, (ctx, size) => {
    const bands = 8
    for (let i = 0; i < bands; i++) {
      ctx.fillStyle = i % 2 === 0 ? "#f3ecdf" : "#8d9096"
      ctx.fillRect(0, (size / bands) * i, size, size / bands)
      ctx.fillStyle = "rgba(40, 36, 32, 0.18)"
      ctx.fillRect(0, (size / bands) * i, size, 2)
    }
  })

  const redbrick = canvasTexture(512, (ctx, size) => {
    ctx.fillStyle = "#8a7a70"
    ctx.fillRect(0, 0, size, size)
    const rows = 16
    const h = size / rows
    for (let row = 0; row < rows; row++) {
      const offset = row % 2 ? 32 : 0
      for (let x = -64; x < size; x += 64) {
        const n = (row * 17 + x * 13) % 28
        const clinker = (row * 7 + x) % 19 === 0 ? -24 : 0
        ctx.fillStyle = `rgb(${152 + n + clinker}, ${64 + (n % 14) + Math.floor(clinker * 0.5)}, ${54 + (n % 10) + Math.floor(clinker * 0.5)})`
        ctx.fillRect(x + offset + 2, row * h + 2, 60, h - 4)
      }
    }
    ctx.fillStyle = "rgba(28,20,18,0.12)"
    for (let i = 0; i < 48; i++) ctx.fillRect((i * 53) % size, (i * 89) % size, 10 + (i % 5) * 4, 3)
    grain(ctx, size, 29, 7200, 0.14, 0.1)
  }, { anisotropy: 4 })

  const redbrickBump = canvasTexture(512, (ctx, size) => {
    ctx.fillStyle = "#3c3c3c"
    ctx.fillRect(0, 0, size, size)
    const rows = 16
    const h = size / rows
    for (let row = 0; row < rows; row++) {
      const offset = row % 2 ? 32 : 0
      for (let x = -64; x < size; x += 64) {
        const v = 185 + ((row * 13 + x * 7) % 45)
        ctx.fillStyle = `rgb(${v},${v},${v})`
        ctx.fillRect(x + offset + 2, row * h + 2, 60, h - 4)
      }
    }
    grain(ctx, size, 31, 6000, 0.16, 0.16)
  }, { srgb: false, anisotropy: 4 })

  const metal = canvasTexture(128, (ctx, size) => {
    for (let x = 0; x < size; x++) {
      const rib = Math.abs(((x % 8) - 4) / 4)
      const v = Math.floor(214 + rib * 36)
      ctx.fillStyle = `rgb(${v}, ${v + 2}, ${v + 6})`
      ctx.fillRect(x, 0, 1, size)
    }
    ctx.strokeStyle = "rgba(30, 34, 40, 0.35)"
    ctx.lineWidth = 2
    for (let y = 16; y < size; y += 32) {
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(size, y)
      ctx.stroke()
    }
  })

  const pavement = canvasTexture(512, (ctx, size) => {
    ctx.fillStyle = "#8a7f72"
    ctx.fillRect(0, 0, size, size)
    const cells = 8
    const w = size / cells
    for (let y = 0; y < cells; y++) {
      for (let x = 0; x < cells; x++) {
        const n = 178 + ((x * 29 + y * 17) % 34)
        ctx.fillStyle = `rgb(${n}, ${n - 12}, ${n - 24})`
        ctx.fillRect(x * w + 2.5, y * w + 2.5, w - 5, w - 5)
      }
    }
    ctx.strokeStyle = "rgba(61,55,51,0.22)"
    ctx.lineWidth = 1.5
    for (let i = 0; i < 18; i++) {
      const x = (i * 71) % size
      const y = (i * 113) % size
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + 14, y + 7)
      ctx.lineTo(x + 22, y + 3)
      ctx.stroke()
    }
    grain(ctx, size, 41, 7500, 0.12, 0.1)
  }, { anisotropy: 8 })

  const pavementBump = canvasTexture(512, (ctx, size) => {
    ctx.fillStyle = "#525252"
    ctx.fillRect(0, 0, size, size)
    const cells = 8
    const w = size / cells
    for (let y = 0; y < cells; y++) {
      for (let x = 0; x < cells; x++) {
        const v = 185 + ((x * 19 + y * 31) % 40)
        ctx.fillStyle = `rgb(${v},${v},${v})`
        ctx.fillRect(x * w + 2.5, y * w + 2.5, w - 5, w - 5)
      }
    }
    grain(ctx, size, 43, 5500, 0.14, 0.14)
  }, { srgb: false, anisotropy: 8 })

  const pavementRough = canvasTexture(512, (ctx, size) => {
    ctx.fillStyle = "#d8d8d8"
    ctx.fillRect(0, 0, size, size)
    for (let i = 0; i < 16; i++) {
      const x = ((i * 137) % 440) + 36
      const y = ((i * 193) % 440) + 36
      const r = 34 + (i % 4) * 20
      const puddle = ctx.createRadialGradient(x, y, 4, x, y, r)
      puddle.addColorStop(0, "rgba(42,42,42,0.88)")
      puddle.addColorStop(0.65, "rgba(75,75,75,0.65)")
      puddle.addColorStop(1, "rgba(216,216,216,0)")
      ctx.fillStyle = puddle
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
    }
  }, { srgb: false, anisotropy: 8 })

  const asphalt = canvasTexture(256, (ctx, size) => {
    ctx.fillStyle = "#4d535c"
    ctx.fillRect(0, 0, size, size)
    for (let i = 0; i < 900; i++) {
      const n = 60 + ((i * 37) % 48)
      ctx.fillStyle = `rgb(${n}, ${n + 2}, ${n + 6})`
      ctx.fillRect((i * 17) % size, (i * 29) % size, 2, 2)
    }
    ctx.strokeStyle = "rgba(25,30,34,0.32)"
    ctx.lineWidth = 2
    for (let i = 0; i < 10; i++) {
      const x = (i * 43) % size
      const y = (i * 67) % size
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + 18, y + 6)
      ctx.lineTo(x + 26, y + 3)
      ctx.stroke()
    }
    grain(ctx, size, 53, 3500)
  }, { anisotropy: 8 })

  const asphaltRough = canvasTexture(256, (ctx, size) => {
    ctx.fillStyle = "#cccccc"
    ctx.fillRect(0, 0, size, size)
    for (let i = 0; i < 10; i++) {
      const x = ((i * 61) % 200) + 28
      const y = ((i * 97) % 200) + 28
      const r = 24 + (i % 3) * 14
      const puddle = ctx.createRadialGradient(x, y, 2, x, y, r)
      puddle.addColorStop(0, "rgba(38,38,38,0.9)")
      puddle.addColorStop(1, "rgba(204,204,204,0)")
      ctx.fillStyle = puddle
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
    }
  }, { srgb: false, anisotropy: 8 })

  const wood = canvasTexture(256, (ctx, size) => {
    ctx.fillStyle = "#8a5a3a"
    ctx.fillRect(0, 0, size, size)
    for (let y = 0; y < size; y += 8) {
      ctx.fillStyle = y % 16 === 0 ? "#6e442c" : "#a56b42"
      ctx.fillRect(0, y, size, 3)
    }
    grain(ctx, size, 61, 1800, 0.08, 0.08)
  }, { anisotropy: 4 })

  const woodBump = canvasTexture(256, (ctx, size) => {
    ctx.fillStyle = "#b0b0b0"
    ctx.fillRect(0, 0, size, size)
    for (let y = 0; y < size; y += 8) {
      ctx.fillStyle = y % 16 === 0 ? "#5a5a5a" : "#dcdcdc"
      ctx.fillRect(0, y, size, 3)
    }
  }, { srgb: false, anisotropy: 4 })

  const plaster = canvasTexture(256, (ctx, size) => {
    ctx.fillStyle = "#eee9df"
    ctx.fillRect(0, 0, size, size)
    for (let i = 0; i < 38; i++) {
      const x = (i * 71) % size
      const y = (i * 43) % size
      const radius = 7 + (i % 5) * 8
      const fade = ctx.createRadialGradient(x, y, 0, x, y, radius)
      fade.addColorStop(0, i % 3 ? "rgba(161,143,119,0.055)" : "rgba(255,255,255,0.14)")
      fade.addColorStop(1, "rgba(255,255,255,0)")
      ctx.fillStyle = fade
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
    }
    grain(ctx, size, 83, 1800, 0.025, 0.04)
  })

  const floorboards = canvasTexture(256, (ctx, size) => {
    ctx.fillStyle = "#b99773"
    ctx.fillRect(0, 0, size, size)
    for (let row = 0; row < 8; row++) {
      const top = row * 32
      const offset = row % 2 ? 64 : 0
      ctx.fillStyle = row % 3 === 0 ? "#cfad87" : row % 3 === 1 ? "#c3a07d" : "#d4b38d"
      ctx.fillRect(0, top + 2, size, 29)
      ctx.fillStyle = "rgba(62,42,28,0.24)"
      ctx.fillRect(0, top, size, 2)
      for (let x = -offset; x < size; x += 128) ctx.fillRect(x, top + 2, 2, 29)
      for (let line = 0; line < 5; line++) {
        ctx.fillStyle = line % 2 ? "rgba(105,69,41,0.055)" : "rgba(255,242,218,0.12)"
        ctx.fillRect((line * 53 + row * 19) % size, top + 5 + line * 5, 75, 1)
      }
    }
    grain(ctx, size, 97, 2600)
  }, { anisotropy: 4 })

  const copper = canvasTexture(256, (ctx, size) => {
    ctx.fillStyle = "#4d8576"
    ctx.fillRect(0, 0, size, size)
    for (let x = 0; x < size; x += 16) {
      ctx.fillStyle = x % 32 === 0 ? "#5b9686" : "#44786a"
      ctx.fillRect(x, 0, 13, size)
      ctx.fillStyle = "#2d5349"
      ctx.fillRect(x + 13, 0, 3, size)
    }
    grain(ctx, size, 109, 2400, 0.12, 0.14)
  }, { anisotropy: 4 })

  const copperBump = canvasTexture(256, (ctx, size) => {
    ctx.fillStyle = "#a8a8a8"
    ctx.fillRect(0, 0, size, size)
    for (let x = 0; x < size; x += 16) {
      ctx.fillStyle = "#ececec"
      ctx.fillRect(x + 13, 0, 3, size)
    }
  }, { srgb: false, anisotropy: 4 })

  const window = canvasTexture(256, (ctx, size) => {
    const grad = ctx.createLinearGradient(0, 0, 0, size)
    grad.addColorStop(0, "#47657a")
    grad.addColorStop(0.55, "#6f8c96")
    grad.addColorStop(1, "#cfa26a")
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
    ctx.fillStyle = "rgba(255,220,152,0.34)"
    ctx.fillRect(18, size * 0.42, size - 36, size * 0.5)
    ctx.fillStyle = "rgba(220,242,255,0.22)"
    ctx.beginPath()
    ctx.moveTo(16, 12)
    ctx.lineTo(110, 12)
    ctx.lineTo(36, size * 0.72)
    ctx.lineTo(16, size * 0.72)
    ctx.closePath()
    ctx.fill()
  })

  return {
    masonry,
    masonryBump,
    stripe,
    redbrick,
    redbrickBump,
    metal,
    pavement,
    pavementBump,
    pavementRough,
    asphalt,
    asphaltRough,
    wood,
    woodBump,
    plaster,
    floorboards,
    copper,
    copperBump,
    window,
  }
}

/** Procedural Victoria harbour sky reflection map so glass, copper, and wet streets pick up realistic sheen. */
export function makeEnvironmentTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas")
  canvas.width = 256
  canvas.height = 128
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("Canvas is unavailable")
  const sky = ctx.createLinearGradient(0, 0, 0, 128)
  sky.addColorStop(0, "#243b5c")
  sky.addColorStop(0.36, "#5b89b2")
  sky.addColorStop(0.5, "#f0c9a8")
  sky.addColorStop(0.53, "#3c4c5b")
  sky.addColorStop(1, "#18212c")
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, 256, 128)
  for (let i = 0; i < 24; i++) {
    ctx.fillStyle = i % 3 === 0 ? "rgba(255,212,138,0.28)" : "rgba(255,244,224,0.16)"
    ctx.fillRect((i * 29) % 256, 62 + (i % 3) * 2, 6, 3)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.mapping = THREE.EquirectangularReflectionMapping
  texture.colorSpace = THREE.SRGBColorSpace
  texture.needsUpdate = true
  return texture
}

/** Soft radial halo texture for street lamps and Chinatown lanterns. */
export function glowSpriteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas")
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("Canvas is unavailable")
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62)
  grad.addColorStop(0, "rgba(255, 240, 200, 0.92)")
  grad.addColorStop(0.28, "rgba(255, 184, 96, 0.42)")
  grad.addColorStop(0.65, "rgba(255, 132, 64, 0.12)")
  grad.addColorStop(1, "rgba(255, 120, 50, 0)")
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 128, 128)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.needsUpdate = true
  return texture
}

/** Hand-painted colour tests on warm paper. The texture is generated once per palette. */
export function posterTexture(colors: [string, string, string, string] | null): THREE.CanvasTexture {
  const canvas = document.createElement("canvas")
  canvas.width = 256
  canvas.height = 304
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("Canvas is unavailable")
  ctx.fillStyle = colors ? "#f1e8d9" : "#ae9a7d"
  ctx.fillRect(0, 0, 256, 304)
  if (colors) {
    for (let i = 0; i < 4; i++) {
      const x = 19 + (i % 2) * 111
      const y = 23 + Math.floor(i / 2) * 132
      ctx.fillStyle = colors[i]
      ctx.fillRect(x, y, 101, 119)
      ctx.fillStyle = "rgba(255,255,255,0.08)"
      for (let j = 0; j < 15; j++) ctx.fillRect(x + ((j * 31 + i * 11) % 95), y + ((j * 47) % 112), 1 + j % 3, 3 + j % 7)
      ctx.strokeStyle = "rgba(32,28,23,0.17)"
      ctx.lineWidth = 1
      ctx.strokeRect(x + 0.5, y + 0.5, 100, 118)
    }
  } else {
    ctx.strokeStyle = "rgba(68,51,37,0.18)"
    ctx.strokeRect(15, 17, 226, 270)
  }
  grain(ctx, 256, colors ? 113 : 131, 2800)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.needsUpdate = true
  return texture
}

export function labelTexture(text: string, bg: string, fg: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas")
  canvas.width = 512
  canvas.height = 128
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("Canvas is unavailable")
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, 512, 128)
  ctx.strokeStyle = fg
  ctx.lineWidth = 8
  ctx.strokeRect(8, 8, 496, 112)
  ctx.fillStyle = fg
  ctx.font = "600 58px Georgia, 'Iowan Old Style', serif"
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.fillText(text, 256, 68)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.needsUpdate = true
  return texture
}
