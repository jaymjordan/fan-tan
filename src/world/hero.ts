import * as THREE from "three"

export type Hero = {
  group: THREE.Group
  setOutfit(outfit: string): void
  tick(moving: boolean, dt: number): void
}

export type Dog = {
  group: THREE.Group
  setAccessory(accessory: string | null): void
  tick(moving: boolean, dt: number): void
}

const SKIN = "#f4cbb9"
const HAIR = "#e3b672"
const EYE = "#6a8ca8"

let strandBumpCache: THREE.CanvasTexture | null | undefined
let strandMapCache: THREE.CanvasTexture | null | undefined
let faceMapCache: THREE.CanvasTexture | null | undefined
let fabricBumpCache: THREE.CanvasTexture | null | undefined
let furBumpCache: THREE.CanvasTexture | null | undefined

function makeBumpCanvas(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null
  const canvas = document.createElement("canvas")
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext("2d")
  if (!ctx) return null
  draw(ctx)
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.needsUpdate = true
  return tex
}

function strandBump(): THREE.CanvasTexture | null {
  if (strandBumpCache !== undefined) return strandBumpCache
  strandBumpCache = makeBumpCanvas(512, 512, (ctx) => {
    ctx.fillStyle = "#808080"
    ctx.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 900; i++) {
      const x = (i * 37) % 512
      const sway = ((i % 7) - 3) * 1.4
      const shade = 96 + ((i * 23) % 64)
      ctx.strokeStyle = `rgb(${shade},${shade},${shade})`
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.bezierCurveTo(x + sway, 170, x - sway, 340, x + sway * 0.5, 512)
      ctx.stroke()
    }
  })
  return strandBumpCache
}

function fabricBump(): THREE.CanvasTexture | null {
  if (fabricBumpCache !== undefined) return fabricBumpCache
  fabricBumpCache = makeBumpCanvas(64, 64, (ctx) => {
    ctx.fillStyle = "#7c7c7c"
    ctx.fillRect(0, 0, 64, 64)
    for (let y = 0; y < 64; y += 2) {
      for (let x = 0; x < 64; x += 2) {
        const v = (x + y) % 4 === 0 ? 148 : 108
        ctx.fillStyle = `rgb(${v},${v},${v})`
        ctx.fillRect(x, y, 2, 2)
      }
    }
  })
  return fabricBumpCache
}

function furBump(): THREE.CanvasTexture | null {
  if (furBumpCache !== undefined) return furBumpCache
  furBumpCache = makeBumpCanvas(96, 96, (ctx) => {
    ctx.fillStyle = "#787878"
    ctx.fillRect(0, 0, 96, 96)
    for (let i = 0; i < 240; i++) {
      const x = (i * 29) % 96
      const y = (i * 53) % 96
      const r = 2 + (i % 3)
      const v = i % 2 === 0 ? 168 : 90
      ctx.fillStyle = `rgb(${v},${v},${v})`
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    }
  })
  return furBumpCache
}

function lathe(points: [number, number][], segments = 20, phiStart = 0, phiLength = Math.PI * 2): THREE.LatheGeometry {
  return new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(r, y)),
    segments,
    phiStart,
    phiLength,
  )
}

function skinMat(color = SKIN): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.72,
    metalness: 0.01,
    sheen: 0.18,
    sheenRoughness: 0.78,
    sheenColor: new THREE.Color("#ffdcd0"),
  })
}

function clothMat(color: string, roughness = 0.78, metalness = 0.04): THREE.MeshPhysicalMaterial {
  const bump = fabricBump()
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness,
    metalness,
    bumpMap: bump,
    bumpScale: bump ? 0.012 : 0,
    sheen: 0.42,
    sheenRoughness: 0.65,
    sheenColor: new THREE.Color("#ffffff"),
  })
}

function strandMap(): THREE.CanvasTexture | null {
  if (strandMapCache !== undefined) return strandMapCache
  strandMapCache = makeBumpCanvas(512, 512, (ctx) => {
    const grad = ctx.createLinearGradient(0, 0, 0, 512)
    grad.addColorStop(0, "#c89554")
    grad.addColorStop(0.18, "#dba964")
    grad.addColorStop(0.55, "#e8c07a")
    grad.addColorStop(1, "#f2d396")
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 512, 512)
    const tones = ["#bf8848", "#d39e5a", "#e4b972", "#efd08d", "#f6dda2"]
    for (let i = 0; i < 1100; i++) {
      const x = (i * 43) % 512
      const sway = ((i % 9) - 4) * 1.6
      ctx.globalAlpha = 0.22 + ((i * 11) % 4) * 0.08
      ctx.strokeStyle = tones[i % tones.length]
      ctx.lineWidth = 0.9 + (i % 2) * 0.6
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.bezierCurveTo(x + sway, 170, x - sway, 340, x + sway * 0.5, 512)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
  })
  if (strandMapCache) strandMapCache.colorSpace = THREE.SRGBColorSpace
  return strandMapCache
}

function faceMap(): THREE.CanvasTexture | null {
  if (faceMapCache !== undefined) return faceMapCache
  faceMapCache = makeBumpCanvas(512, 512, (ctx) => {
    ctx.fillStyle = SKIN
    ctx.fillRect(0, 0, 512, 512)

    // Soft rosy cheek blush
    for (const cx of [218, 294]) {
      const g = ctx.createRadialGradient(cx, 272, 3, cx, 272, 28)
      g.addColorStop(0, "rgba(232, 136, 128, 0.38)")
      g.addColorStop(1, "rgba(232, 136, 128, 0)")
      ctx.fillStyle = g
      ctx.fillRect(cx - 30, 242, 60, 60)
    }

    // Subtle chin & nose-bridge warmth
    const chin = ctx.createRadialGradient(256, 354, 4, 256, 354, 34)
    chin.addColorStop(0, "rgba(218, 158, 140, 0.25)")
    chin.addColorStop(1, "rgba(218, 158, 140, 0)")
    ctx.fillStyle = chin
    ctx.fillRect(220, 318, 72, 72)

    // Arched honey-blonde eyebrows (y ~ 192)
    ctx.strokeStyle = "#9c6c34"
    ctx.lineWidth = 4.2
    ctx.lineCap = "round"
    for (const side of [-1, 1]) {
      const bx = 256 + side * 26
      ctx.beginPath()
      ctx.moveTo(bx - side * 14, 196)
      ctx.quadraticCurveTo(bx + side * 2, 187, bx + side * 15, 195)
      ctx.stroke()
    }

    // Expressive steel-blue eyes with limbal ring, lashes, and catchlights (y ~ 216)
    for (const side of [-1, 1]) {
      const ex = 256 + side * 25
      const ey = 216
      // Almond sclera
      ctx.fillStyle = "#fdfcf9"
      ctx.beginPath()
      ctx.ellipse(ex, ey, 14.5, 8.2, 0, 0, Math.PI * 2)
      ctx.fill()
      // Outer limbal ring + steel-blue iris
      ctx.fillStyle = "#2e5270"
      ctx.beginPath()
      ctx.arc(ex, ey, 7.6, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = "#5b89ad"
      ctx.beginPath()
      ctx.arc(ex, ey, 6.2, 0, Math.PI * 2)
      ctx.fill()
      // Pupil
      ctx.fillStyle = "#12161c"
      ctx.beginPath()
      ctx.arc(ex, ey, 3.5, 0, Math.PI * 2)
      ctx.fill()
      // Specular catchlight
      ctx.fillStyle = "#ffffff"
      ctx.beginPath()
      ctx.arc(ex + 2.4, ey - 2.2, 1.9, 0, Math.PI * 2)
      ctx.fill()
      // Crisp dark upper lash line
      ctx.strokeStyle = "#221a16"
      ctx.lineWidth = 3.5
      ctx.beginPath()
      ctx.moveTo(ex - 15, ey + 0.5)
      ctx.quadraticCurveTo(ex, ey - 9.5, ex + 15, ey + 0.5)
      ctx.stroke()
    }

    // Soft nose tip shadow (y ~ 266)
    ctx.fillStyle = "rgba(186, 122, 102, 0.28)"
    ctx.beginPath()
    ctx.ellipse(256, 267, 8, 3.5, 0, 0, Math.PI * 2)
    ctx.fill()

    // Coral-rose smiling lips (y ~ 308)
    ctx.fillStyle = "#d96a60"
    ctx.beginPath()
    ctx.moveTo(232, 306)
    ctx.quadraticCurveTo(246, 298, 256, 302)
    ctx.quadraticCurveTo(266, 298, 280, 306)
    ctx.quadraticCurveTo(256, 322, 232, 306)
    ctx.fill()
    ctx.strokeStyle = "rgba(138, 52, 48, 0.5)"
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.moveTo(234, 306)
    ctx.quadraticCurveTo(256, 311, 278, 306)
    ctx.stroke()
  })
  if (faceMapCache) faceMapCache.colorSpace = THREE.SRGBColorSpace
  return faceMapCache
}

function hairMat(color = HAIR): THREE.MeshPhysicalMaterial {
  const bump = strandBump()
  const map = strandMap()
  return new THREE.MeshPhysicalMaterial({
    color: map ? "#ffffff" : color,
    map,
    roughness: 0.62,
    metalness: 0.02,
    bumpMap: bump,
    bumpScale: bump ? 0.006 : 0,
    sheen: 0.24,
    sheenRoughness: 0.62,
    sheenColor: new THREE.Color("#fae6b8"),
    side: THREE.DoubleSide,
  })
}

function furMat(color: string): THREE.MeshPhysicalMaterial {
  const bump = furBump()
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.88,
    metalness: 0.02,
    bumpMap: bump,
    bumpScale: bump ? 0.028 : 0,
    sheen: 0.38,
    sheenRoughness: 0.75,
    sheenColor: new THREE.Color("#9aa2b0"),
  })
}

function mat(color: string, roughness = 0.75, metalness = 0.04): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness })
}

export function smoothMotion(current: number, target: number, dt: number, speed = 8): number {
  if (Math.abs(target - current) < 0.0001) return target
  const alpha = 1 - Math.exp(-speed * Math.max(0, dt))
  return current + (target - current) * alpha
}

function makeHairStrand(points: [number, number, number][], radius: number, material: THREE.Material): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)))
  const geo = new THREE.TubeGeometry(curve, 14, radius, 8, false)
  const mesh = new THREE.Mesh(geo, material)
  mesh.castShadow = true
  return mesh
}

function makeLimb(
  rTop: number,
  rMid: number,
  rBot: number,
  length: number,
  material: THREE.Material,
): THREE.Mesh {
  const geo = lathe(
    [
      [0.001, -length / 2],
      [rBot, -length / 2 + 0.02],
      [rBot * 1.08, -length * 0.2],
      [rMid, 0],
      [rTop * 0.96, length * 0.25],
      [rTop, length / 2 - 0.02],
      [0.001, length / 2],
    ],
    14,
  )
  const mesh = new THREE.Mesh(geo, material)
  mesh.castShadow = true
  return mesh
}

function makeSculptedHead(
  skin: THREE.Material,
  eyeColor: string,
  lipColor: string,
  browColor: string,
  useFaceMap = false,
): THREE.Group {
  const head = new THREE.Group()
  // Sculpted cranial & jawline profile (phiStart = -PI puts u=0.5 dead-center front)
  const skullGeo = lathe(
    [
      [0.001, -0.155],
      [0.055, -0.145],
      [0.102, -0.10],
      [0.132, -0.03],
      [0.138, 0.04],
      [0.126, 0.10],
      [0.088, 0.140],
      [0.001, 0.152],
    ],
    28,
    -Math.PI,
    Math.PI * 2,
  )
  skullGeo.scale(0.94, 1.05, 1.01)
  const skullMat =
    useFaceMap && faceMap()
      ? new THREE.MeshPhysicalMaterial({
          color: "#ffffff",
          map: faceMap(),
          roughness: 0.72,
          metalness: 0.01,
          sheen: 0.18,
          sheenRoughness: 0.78,
          sheenColor: new THREE.Color("#ffdcd0"),
        })
      : skin
  const skull = new THREE.Mesh(skullGeo, skullMat)
  skull.castShadow = true
  head.add(skull)

  // Subtle nose bridge & tip
  const nose = new THREE.Mesh(
    lathe(
      [
        [0.015, -0.014],
        [0.012, 0.008],
        [0.008, 0.028],
        [0.001, 0.032],
      ],
      10,
    ),
    skin,
  )
  nose.rotation.x = Math.PI / 2 - 0.2
  nose.position.set(0, -0.012, 0.13)
  head.add(nose)

  if (!useFaceMap) {
    // Simple 3D eyes/brows/lips for NPCs
    const scleraMat = mat("#fbfaf7", 0.2, 0.02)
    const irisMat = mat(eyeColor, 0.22, 0.1)
    const pupilMat = mat("#161a20", 0.12, 0.1)
    const browMat = mat(browColor, 0.65, 0.04)
    for (const sx of [-0.042, 0.042]) {
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), scleraMat)
      sclera.scale.set(1.1, 0.8, 0.5)
      sclera.position.set(sx, 0.022, 0.128)
      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 8), irisMat)
      iris.scale.set(1, 1, 0.45)
      iris.position.set(sx, 0.022, 0.134)
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.006, 8, 6), pupilMat)
      pupil.position.set(sx, 0.022, 0.137)
      const brow = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.004, 6, 10, Math.PI * 0.55), browMat)
      brow.position.set(sx, 0.042, 0.126)
      brow.rotation.z = sx < 0 ? 0.68 : 0.72
      head.add(sclera, iris, pupil, brow)
    }
    const lipMat = mat(lipColor, 0.42, 0.04)
    const lips = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.006, 8, 12, Math.PI * 0.75), lipMat)
    lips.position.set(0, -0.056, 0.124)
    lips.rotation.x = Math.PI * 0.92
    lips.rotation.z = -Math.PI * 0.88
    head.add(lips)
  }

  return head
}

/**
 * Builds a unified, seamless parametric hair sheet on an ellipsoid strictly outside the skull
 * from a center-part root line down past the shoulders, tapering into soft feathered tips.
 */
function buildPartedHairGeometry(): THREE.BufferGeometry {
  const uSteps = 30
  const vSteps = 26
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  const hx = 0.156
  const hy = 0.178
  const hz = 0.162

  for (const side of [-1, 1]) {
    const baseVertex = positions.length / 3
    for (let iv = 0; iv <= vSteps; iv++) {
      const v = iv / vSteps
      for (let iu = 0; iu <= uSteps; iu++) {
        const u = iu / uSteps
        // u=0 is front face-framing edge, u=1 is center-back
        // Center part runs from front hairline (alpha = +0.62) over apex (0) to back crown (alpha = -0.68)
        const alphaPart = 0.62 - u * 1.3
        const phiRim = 1.82 + u * 0.35 // reaches just below ear/nape level
        const thetaRim = 0.64 + u * (Math.PI - 0.64)

        let x: number
        let y: number
        let z: number
        if (v <= 0.44) {
          // Interpolate smoothly along the outer hair ellipsoid so skull NEVER pokes through
          const t = v / 0.44
          const easeT = t * t * (3 - 2 * t)
          const p0x = -0.0015
          const p0y = hy * Math.cos(alphaPart)
          const p0z = hz * Math.sin(alphaPart)

          const p1x = hx * Math.sin(phiRim) * Math.sin(thetaRim)
          const p1y = hy * Math.cos(phiRim)
          const p1z = hz * Math.sin(phiRim) * Math.cos(thetaRim)

          const vx = p0x + (p1x - p0x) * easeT
          const vy = p0y + (p1y - p0y) * easeT
          const vz = p0z + (p1z - p0z) * easeT
          // Project onto hair ellipsoid to guarantee full crown coverage
          const len = Math.hypot(vx / hx, vy / hy, vz / hz) || 1
          x = side * (vx / len)
          y = vy / len
          z = vz / len
        } else {
          // Drape smoothly down past the shoulders with soft inward taper at the tips
          const t = (v - 0.44) / 0.56
          const rimX = hx * Math.sin(phiRim) * Math.sin(thetaRim)
          const rimY = hy * Math.cos(phiRim)
          const rimZ = hz * Math.sin(phiRim) * Math.cos(thetaRim)

          const drapeLen = 0.25 + u * 0.08
          // Front locks taper gently inward onto collarbone; back hair rests cleanly on upper back
          const taper = u < 0.32 ? -0.026 * t * (1 - u / 0.32) : 0.014 * Math.sin(u * Math.PI) * t
          const sweepZ = u < 0.35 ? 0.028 * t : -0.012 * Math.sin(t * Math.PI * 0.8)
          x = side * (rimX + taper)
          y = rimY - t * drapeLen
          z = rimZ + sweepZ
        }

        positions.push(x, y, z)
        uvs.push(side < 0 ? u : 1 - u, 1 - v)
      }
    }

    const row = uSteps + 1
    for (let iv = 0; iv < vSteps; iv++) {
      for (let iu = 0; iu < uSteps; iu++) {
        const a = baseVertex + iv * row + iu
        const b = a + 1
        const c = a + row
        const d = c + 1
        if (side < 0) {
          indices.push(a, c, b, b, c, d)
        } else {
          indices.push(a, b, c, b, d, c)
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

export function createHero(): Hero {
  const group = new THREE.Group()
  const skin = skinMat(SKIN)
  const shirtMat = clothMat("#f3ebdc", 0.78)
  const pantsMat = clothMat("#2a3854", 0.82)
  const coatMat = clothMat("#81766a", 0.84)
  const bootMat = new THREE.MeshPhysicalMaterial({
    color: "#f1f2f4",
    roughness: 0.46,
    metalness: 0.04,
    clearcoat: 0.18,
    clearcoatRoughness: 0.5,
  })
  const hair = hairMat(HAIR)
  const goldMat = mat("#e4be5b", 0.24, 0.86)

  // Sculpted torso (hips -> waist -> ribcage -> sloping shoulders)
  const torsoGeo = lathe(
    [
      [0.001, -0.26],
      [0.146, -0.24],
      [0.140, -0.15],
      [0.114, -0.03],
      [0.140, 0.10],
      [0.148, 0.18],
      [0.108, 0.235],
      [0.062, 0.265],
      [0.001, 0.27],
    ],
    22,
  )
  torsoGeo.scale(1.1, 1, 0.76)
  const torso = new THREE.Mesh(torsoGeo, shirtMat)
  torso.position.y = 0.98
  torso.castShadow = true
  group.add(torso)

  // Sculpted open wool cardigan / coat with sloping shoulders & collar
  const coatGeo = lathe(
    [
      [0.164, -0.29],
      [0.156, -0.14],
      [0.130, -0.02],
      [0.154, 0.11],
      [0.160, 0.19],
      [0.116, 0.24],
      [0.072, 0.265],
    ],
    22,
    Math.PI * 0.18,
    Math.PI * 1.64,
  )
  coatGeo.scale(1.12, 1, 0.82)
  const coat = new THREE.Mesh(coatGeo, coatMat)
  coat.position.y = 0.97
  coat.castShadow = true
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.076, 0.018, 10, 18, Math.PI * 1.35), coatMat)
  collar.position.set(0, 1.24, -0.01)
  collar.rotation.x = Math.PI / 2 - 0.15
  collar.rotation.z = -Math.PI * 0.18
  group.add(coat, collar)

  // Neck & sculpted head with face blush texture
  const neck = new THREE.Mesh(
    lathe(
      [
        [0.054, -0.06],
        [0.046, 0.0],
        [0.050, 0.06],
      ],
      14,
    ),
    skin,
  )
  neck.position.y = 1.29
  group.add(neck)

  const head = makeSculptedHead(skin, EYE, "#e07d73", "#c99c62", true)
  head.position.y = 1.46
  group.add(head)

  // Layered two-gold-necklace look (short choker chain + longer butterfly pendant chain)
  const choker = new THREE.Mesh(new THREE.TorusGeometry(0.054, 0.004, 8, 20), goldMat)
  choker.rotation.x = Math.PI / 2 + 0.22
  choker.position.set(0, 1.265, 0.022)
  const chain = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.0032, 8, 22), goldMat)
  chain.rotation.x = Math.PI / 2 + 0.42
  chain.position.set(0, 1.238, 0.028)
  const pendant = new THREE.Mesh(new THREE.OctahedronGeometry(0.012, 0), goldMat)
  pendant.scale.set(1.2, 0.9, 0.5)
  pendant.position.set(0, 1.205, 0.092)
  group.add(choker, chain, pendant)

  // Thin gold hoop earrings
  for (const hx of [-0.122, 0.122]) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.0028, 8, 16), goldMat)
    hoop.position.set(hx, 1.41, 0.015)
    hoop.rotation.y = Math.PI / 2
    group.add(hoop)
  }

  // Unified seamless center-parted golden-blonde hair
  const backHairPivot = new THREE.Group()
  backHairPivot.position.set(0, 1.46, 0)
  const hairMesh = new THREE.Mesh(buildPartedHairGeometry(), hair)
  hairMesh.castShadow = true
  backHairPivot.add(hairMesh)
  group.add(backHairPivot)

  // Sculpted sloping shoulders + arms (tucked smoothly inside shoulder line)
  const armPivotL = new THREE.Group()
  const armPivotR = new THREE.Group()
  armPivotL.position.set(-0.156, 1.155, 0)
  armPivotR.position.set(0.156, 1.155, 0)
  const shoulderGeo = new THREE.SphereGeometry(0.044, 12, 10)
  const armGeoL = makeLimb(0.043, 0.037, 0.03, 0.43, shirtMat)
  armGeoL.position.y = -0.215
  const handL = new THREE.Mesh(new THREE.SphereGeometry(0.033, 10, 8), skin)
  handL.scale.set(0.85, 1.2, 0.65)
  handL.position.y = -0.45
  const shoulderL = new THREE.Mesh(shoulderGeo, shirtMat)
  armPivotL.add(shoulderL, armGeoL, handL)
  armPivotL.rotation.z = -0.09

  const armGeoR = makeLimb(0.043, 0.037, 0.03, 0.43, shirtMat)
  armGeoR.position.y = -0.215
  const handR = new THREE.Mesh(new THREE.SphereGeometry(0.033, 10, 8), skin)
  handR.scale.set(0.85, 1.2, 0.65)
  handR.position.y = -0.45
  const shoulderR = new THREE.Mesh(shoulderGeo, shirtMat)
  armPivotR.add(shoulderR, armGeoR, handR)
  armPivotR.rotation.z = 0.09
  group.add(armPivotL, armPivotR)

  // Sculpted legs & lace-up ankle boots
  const legPivotL = new THREE.Group()
  const legPivotR = new THREE.Group()
  legPivotL.position.set(-0.092, 0.72, 0)
  legPivotR.position.set(0.092, 0.72, 0)
  for (const pivot of [legPivotL, legPivotR]) {
    const legMesh = makeLimb(0.074, 0.058, 0.044, 0.56, pantsMat)
    legMesh.position.y = -0.28
    const bootShaft = makeLimb(0.05, 0.046, 0.048, 0.14, bootMat)
    bootShaft.position.y = -0.59
    const bootFoot = new THREE.Mesh(
      lathe(
        [
          [0.001, -0.04],
          [0.052, -0.035],
          [0.048, 0.04],
          [0.034, 0.11],
          [0.001, 0.125],
        ],
        12,
      ),
      bootMat,
    )
    bootFoot.rotation.x = Math.PI / 2
    bootFoot.scale.set(0.95, 1.1, 0.65)
    bootFoot.position.set(0, -0.68, 0.035)
    bootFoot.castShadow = true
    pivot.add(legMesh, bootShaft, bootFoot)
  }
  group.add(legPivotL, legPivotR)

  let phase = 0
  let blend = 0

  return {
    group,
    setOutfit(outfit) {
      if (outfit === "home") {
        coat.visible = false
        collar.visible = false
        shirtMat.color.set("#1b1c20")
        pantsMat.color.set("#1c2434")
        shoulderL.material = shirtMat
        shoulderR.material = shirtMat
        armGeoL.material = shirtMat
        armGeoR.material = shirtMat
      } else if (outfit === "silk") {
        coat.visible = false
        collar.visible = false
        shirtMat.color.set("#be5143")
        pantsMat.color.set("#26303d")
        shoulderL.material = shirtMat
        shoulderR.material = shirtMat
        armGeoL.material = shirtMat
        armGeoR.material = shirtMat
      } else {
        coat.visible = true
        collar.visible = true
        shirtMat.color.set("#d2c3a9")
        coatMat.color.set("#81766a")
        pantsMat.color.set("#2a3854")
        shoulderL.material = coatMat
        shoulderR.material = coatMat
        armGeoL.material = coatMat
        armGeoR.material = coatMat
      }
    },
    tick(moving, dt) {
      blend = smoothMotion(blend, moving ? 1 : 0, dt, moving ? 9 : 11)
      if (moving || blend > 0.01) phase += dt * (4 + 4.5 * blend)
      const swing = Math.sin(phase) * 0.45 * blend
      legPivotL.rotation.x = swing
      legPivotR.rotation.x = -swing
      armPivotL.rotation.x = -swing * 0.72
      armPivotR.rotation.x = swing * 0.72
      const bob = Math.abs(Math.sin(phase)) * 0.025 * blend
      torso.position.y = 0.98 + bob
      coat.position.y = torso.position.y - 0.01
      neck.position.y = 1.29 + bob
      head.position.y = 1.46 + bob
      backHairPivot.position.y = 1.46 + bob
      backHairPivot.rotation.x = 0.02 + 0.06 * blend + Math.sin(phase * 2) * 0.02 * blend
    },
  }
}

/** Charcoal-grey miniature schnoodle ("ragamuffin") with scruffy beard, eyebrows, and floppy ears. */
export function createDog(): Dog {
  const group = new THREE.Group()
  const charcoal = furMat("#282a30")
  const silverScruff = furMat("#454952")
  const earDark = furMat("#1c1e22")
  const collarMat = mat("#9a342c", 0.42, 0.15)
  const tagMat = mat("#e2b84c", 0.25, 0.8)
  const noseMat = mat("#16181c", 0.22, 0.12)
  const eyeMat = mat("#1b1714", 0.12, 0.1)

  // Sculpted torso (deep chest, tucked waist, rounded haunches)
  const bodyGeo = lathe(
    [
      [0.001, -0.22],
      [0.085, -0.19],
      [0.095, -0.06],
      [0.105, 0.08],
      [0.095, 0.18],
      [0.001, 0.22],
    ],
    18,
  )
  bodyGeo.rotateX(Math.PI / 2)
  bodyGeo.scale(0.95, 1.05, 1)
  const body = new THREE.Mesh(bodyGeo, charcoal)
  body.position.set(0, 0.27, 0)
  body.castShadow = true

  const chestFluff = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), silverScruff)
  chestFluff.scale.set(0.92, 1.05, 0.85)
  chestFluff.position.set(0, 0.26, 0.16)
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.016, 8, 18), collarMat)
  collar.position.set(0, 0.31, 0.18)
  collar.rotation.x = 0.65
  const tag = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.006, 10), tagMat)
  tag.rotation.x = Math.PI / 2
  tag.position.set(0, 0.24, 0.25)

  // Sculpted head + topknot + muzzle
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.102, 16, 12), charcoal)
  head.scale.set(0.96, 1.0, 1.05)
  head.position.set(0, 0.41, 0.22)
  head.castShadow = true

  const topknot = new THREE.Mesh(new THREE.SphereGeometry(0.072, 12, 10), silverScruff)
  topknot.scale.set(1.05, 0.72, 1.0)
  topknot.position.set(0, 0.48, 0.23)

  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.062, 12, 10), silverScruff)
  muzzle.scale.set(0.95, 0.82, 1.15)
  muzzle.position.set(0, 0.38, 0.31)

  // Layered scruffy schnoodle beard tufts
  const beard = new THREE.Mesh(new THREE.ConeGeometry(0.064, 0.125, 10), silverScruff)
  beard.rotation.x = Math.PI
  beard.position.set(0, 0.31, 0.32)
  const beardL = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.09, 8), silverScruff)
  beardL.rotation.set(Math.PI, 0, 0.22)
  beardL.position.set(-0.038, 0.32, 0.305)
  const beardR = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.09, 8), silverScruff)
  beardR.rotation.set(Math.PI, 0, -0.22)
  beardR.position.set(0.038, 0.32, 0.305)

  // Bushy silver eyebrows
  const browL = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.055, 8), silverScruff)
  browL.rotation.set(Math.PI / 2 + 0.35, 0, 0.28)
  browL.position.set(-0.046, 0.445, 0.305)
  const browR = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.055, 8), silverScruff)
  browR.rotation.set(Math.PI / 2 + 0.35, 0, -0.28)
  browR.position.set(0.046, 0.445, 0.305)

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), noseMat)
  nose.scale.set(1.15, 0.85, 0.9)
  nose.position.set(0, 0.398, 0.37)

  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.017, 10, 8), eyeMat)
  eyeL.position.set(-0.042, 0.425, 0.305)
  const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.017, 10, 8), eyeMat)
  eyeR.position.set(0.042, 0.425, 0.305)

  // Floppy feathered ears
  const earGeo = lathe(
    [
      [0.001, -0.075],
      [0.036, -0.05],
      [0.042, 0.01],
      [0.028, 0.055],
      [0.001, 0.068],
    ],
    12,
  )
  earGeo.scale(0.45, 1, 0.95)
  const earL = new THREE.Mesh(earGeo, earDark)
  earL.position.set(-0.098, 0.39, 0.21)
  earL.rotation.z = 0.22
  const earR = new THREE.Mesh(earGeo, earDark)
  earR.position.set(0.098, 0.39, 0.21)
  earR.rotation.z = -0.22

  // Curved wagging tail
  const tail = makeHairStrand(
    [
      [0, 0.31, -0.19],
      [0, 0.39, -0.24],
      [0, 0.45, -0.21],
    ],
    0.024,
    charcoal,
  )

  // Sculpted feathered legs & paws
  const paws: THREE.Mesh[] = []
  for (const [px, pz] of [
    [-0.068, 0.135],
    [0.068, 0.135],
    [-0.068, -0.135],
    [0.068, -0.135],
  ] as const) {
    const leg = makeLimb(0.038, 0.033, 0.034, 0.19, silverScruff)
    leg.position.set(px, 0.10, pz)
    paws.push(leg)
    group.add(leg)
  }

  group.add(body, chestFluff, collar, tag, head, topknot, muzzle, beard, beardL, beardR, browL, browR, nose, eyeL, eyeR, earL, earR, tail)

  let phase = 0
  let blend = 0
  return {
    group,
    setAccessory(accessory) {
      collarMat.color.set(accessory === "scarf" ? "#2f6b4a" : accessory === "gold" ? "#d4a644" : "#9a342c")
    },
    tick(moving, dt) {
      blend = smoothMotion(blend, moving ? 1 : 0, dt, moving ? 10 : 12)
      phase += dt * (4 + 7 * blend)
      tail.rotation.z = Math.sin(phase * 1.8) * 0.28
      const trot = Math.sin(phase) * 0.34 * blend
      paws[0].rotation.x = trot
      paws[3].rotation.x = trot
      paws[1].rotation.x = -trot
      paws[2].rotation.x = -trot
      body.position.y = 0.27 + Math.abs(Math.sin(phase)) * 0.015 * blend
      head.position.y = 0.41 + Math.abs(Math.sin(phase)) * 0.015 * blend
    },
  }
}

export function createNpc(id: string): THREE.Group {
  const palettes: Record<string, { coat: string; pants: string; hair: string; skin: string; accent: string }> = {
    alvarez: { coat: "#2c4c64", pants: "#242c38", hair: "#2b2421", skin: "#e5ba9e", accent: "#c79a48" },
    okada: { coat: "#5a3d4e", pants: "#24262e", hair: "#4a4850", skin: "#e8c2aa", accent: "#d4a65a" },
    jules: { coat: "#3b5a4d", pants: "#28303c", hair: "#3d271c", skin: "#e6b89c", accent: "#e09f5a" },
    ren: { coat: "#3e4656", pants: "#20242c", hair: "#1a1b20", skin: "#ecc3aa", accent: "#c86d51" },
    sam: { coat: "#70493a", pants: "#2b2c32", hair: "#2e221b", skin: "#d9a788", accent: "#7da292" },
    rowan: { coat: "#2c5364", pants: "#232a32", hair: "#261d18", skin: "#c99272", accent: "#d9b46c" },
    pell: { coat: "#433852", pants: "#23222b", hair: "#6b3e26", skin: "#f0c8b4", accent: "#d8a878" },
    clerk: { coat: "#36506b", pants: "#252932", hair: "#1e1d22", skin: "#eec5ae", accent: "#c95b48" },
    driver: { coat: "#233b54", pants: "#1d222b", hair: "#2a2320", skin: "#e5ba9e", accent: "#e0b44c" },
    mei: { coat: "#8e3430", pants: "#292c34", hair: "#1a191c", skin: "#f0cbb6", accent: "#d4ab54" },
    chen: { coat: "#2d5a47", pants: "#383430", hair: "#5a5c62", skin: "#ecc3aa", accent: "#a8523d" },
    teo: { coat: "#685440", pants: "#263344", hair: "#221d1a", skin: "#d8a888", accent: "#e8d6b8" },
    maya: { coat: "#5a3d58", pants: "#262c38", hair: "#6b3e26", skin: "#f2cab8", accent: "#78a496" },
    dad: { coat: "#4a5c68", pants: "#2a2e36", hair: "#888c94", skin: "#eec2aa", accent: "#9e4a3d" },
    mom: { coat: "#3b6154", pants: "#2d323b", hair: "#a67648", skin: "#f2c8b4", accent: "#d8b464" },
    gran: { coat: "#6d4e5a", pants: "#3c3842", hair: "#d4d8df", skin: "#efc7b4", accent: "#b88a44" },
  }
  const look = palettes[id] ?? palettes.alvarez
  const group = new THREE.Group()
  const skin = skinMat(look.skin)
  const coat = clothMat(look.coat, 0.8)
  const pants = clothMat(look.pants, 0.84)
  const accent = clothMat(look.accent, 0.72)
  const hair = hairMat(look.hair)
  const shoeMat = mat("#26211e", 0.48, 0.08)

  const torsoGeo = lathe(
    [
      [0.001, -0.3],
      [0.16, -0.25],
      [0.15, -0.05],
      [0.168, 0.14],
      [0.095, 0.27],
      [0.001, 0.28],
    ],
    20,
  )
  torsoGeo.scale(1.12, 1, 0.78)
  const torso = new THREE.Mesh(torsoGeo, coat)
  torso.position.y = 0.98

  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.145, 0.16, 14), pants)
  pelvis.scale.set(1.06, 1, 0.78)
  pelvis.position.y = 0.69

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.06, 0.14, 12), skin)
  neck.position.y = 1.29

  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.03, 8, 18), accent)
  scarf.rotation.x = Math.PI / 2 - 0.12
  scarf.position.set(0, 1.24, 0.01)

  const head = makeSculptedHead(skin, "#3a2e26", "#c6766c", look.hair)
  head.position.y = 1.44

  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.144, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), hair)
  hairCap.position.set(0, 1.47, -0.01)

  const shoulderL = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 8), coat)
  shoulderL.position.set(-0.175, 1.15, 0)
  const shoulderR = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 8), coat)
  shoulderR.position.set(0.175, 1.15, 0)

  const armL = makeLimb(0.052, 0.044, 0.036, 0.46, coat)
  armL.position.set(-0.195, 0.94, 0)
  const armR = makeLimb(0.052, 0.044, 0.036, 0.46, coat)
  armR.position.set(0.195, 0.94, 0)

  const handL = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), skin)
  handL.position.set(-0.195, 0.69, 0)
  const handR = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), skin)
  handR.position.set(0.195, 0.69, 0)

  const legL = makeLimb(0.075, 0.058, 0.046, 0.64, pants)
  legL.position.set(-0.088, 0.36, 0)
  const legR = makeLimb(0.075, 0.058, 0.046, 0.64, pants)
  legR.position.set(0.088, 0.36, 0)

  const shoeL = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.065, 0.19), shoeMat)
  shoeL.position.set(-0.088, 0.032, 0.03)
  const shoeR = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.065, 0.19), shoeMat)
  shoeR.position.set(0.088, 0.032, 0.03)

  group.add(
    torso,
    pelvis,
    neck,
    scarf,
    head,
    hairCap,
    shoulderL,
    shoulderR,
    armL,
    armR,
    handL,
    handR,
    legL,
    legR,
    shoeL,
    shoeR,
  )

  if (id === "mei" || id === "okada" || id === "pell") {
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.064, 10, 8), hair)
    bun.position.set(0, 1.54, -0.12)
    group.add(bun)
  } else if (id === "chen" || id === "clerk") {
    const apron = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.46, 0.04), accent)
    apron.position.set(0, 0.86, 0.13)
    group.add(apron)
  } else if (id === "alvarez") {
    const satchel = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.2), accent)
    satchel.position.set(-0.18, 0.78, 0)
    group.add(satchel)
  } else {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.19, 0.025, 16), accent)
    brim.position.set(0, 1.57, 0)
    group.add(brim)
  }

  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true
      obj.receiveShadow = true
    }
  })
  return group
}

export function createGhost(): THREE.Group {
  const group = new THREE.Group()
  const ghostMat = new THREE.MeshBasicMaterial({ color: "#9ee8ff", transparent: true, opacity: 0.45 })
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.46, 12), ghostMat)
  torso.position.y = 1.0
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), ghostMat)
  head.position.y = 1.44
  group.add(torso, head)
  group.visible = false
  return group
}
