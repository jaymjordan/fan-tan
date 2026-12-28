import * as THREE from "three"

export type GlowPoint = { x: number; y: number; z: number }

const LAMP_POOL = 12
const WINDOW_POOL = 8

/** Tiny shared radial texture so Low-quality phones keep a warm lantern glow without bloom. */
export function makeLowGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas")
  canvas.width = 64
  canvas.height = 64
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("Canvas is unavailable")
  const grad = ctx.createRadialGradient(32, 32, 1, 32, 32, 31)
  grad.addColorStop(0, "rgba(255, 236, 196, 0.95)")
  grad.addColorStop(0.32, "rgba(255, 176, 88, 0.38)")
  grad.addColorStop(0.7, "rgba(255, 128, 56, 0.1)")
  grad.addColorStop(1, "rgba(255, 120, 48, 0)")
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 64, 64)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.needsUpdate = true
  return texture
}

function makeSprite(map: THREE.CanvasTexture, colour: string, scale: number): THREE.Sprite {
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map,
      color: colour,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  )
  sprite.scale.set(scale, scale, 1)
    sprite.visible = false
    sprite.frustumCulled = false
    return sprite
}

function nearestPoints(points: GlowPoint[], px: number, pz: number, count: number, maxDistSq: number): GlowPoint[] {
  return points
    .map((point) => ({ point, d: (point.x - px) * (point.x - px) + (point.z - pz) * (point.z - pz) }))
    .filter((entry) => entry.d < maxDistSq)
    .sort((a, b) => a.d - b.d)
    .slice(0, count)
    .map((entry) => entry.point)
}

export type LowGlowField = {
  group: THREE.Group
  setLamps: (points: GlowPoint[]) => void
  setWindows: (points: GlowPoint[]) => void
  update: (px: number, pz: number, warmGlow: number, enabled: boolean) => void
  visibleCount: () => number
  windowPointCount: () => number
  nearestWindowDistance: () => number
  dispose: () => void
}

export function createLowGlowField(): LowGlowField {
  const group = new THREE.Group()
  const texture = makeLowGlowTexture()
  const lamps = Array.from({ length: LAMP_POOL }, () => {
    const sprite = makeSprite(texture, "#ffca78", 2.6)
    group.add(sprite)
    return sprite
  })
  const windows = Array.from({ length: WINDOW_POOL }, () => {
    const sprite = makeSprite(texture, "#ffb45a", 1.7)
    group.add(sprite)
    return sprite
  })

  let lampPoints: GlowPoint[] = []
  let windowPoints: GlowPoint[] = []
  let visible = 0
  let nearestWindow = Number.POSITIVE_INFINITY

  function place(sprites: THREE.Sprite[], points: GlowPoint[], opacity: number): number {
    let shown = 0
    for (let i = 0; i < sprites.length; i++) {
      const sprite = sprites[i]
      const point = points[i]
      const on = Boolean(point) && opacity > 0.03
      sprite.visible = on
      sprite.material.opacity = on ? opacity : 0
      if (point && on) {
        sprite.position.set(point.x, point.y, point.z)
        shown++
      }
    }
    return shown
  }

  return {
    group,
    setLamps(points) {
      lampPoints = points
    },
    setWindows(points) {
      windowPoints = points
    },
    update(px, pz, warmGlow, enabled) {
      nearestWindow = Number.POSITIVE_INFINITY
      for (const point of windowPoints) {
        const d = Math.hypot(point.x - px, point.z - pz)
        if (d < nearestWindow) nearestWindow = d
      }
      if (!enabled || warmGlow <= 0.04) {
        visible = place(lamps, [], 0) + place(windows, [], 0)
        return
      }
      const lampOpacity = 0.22 + warmGlow * 0.5
      const windowOpacity = 0.12 + warmGlow * 0.28
      visible =
        place(lamps, nearestPoints(lampPoints, px, pz, LAMP_POOL, 3600), lampOpacity) +
        place(windows, nearestPoints(windowPoints, px, pz, WINDOW_POOL, 6400), windowOpacity)
    },
    visibleCount() {
      return visible
    },
    windowPointCount() {
      return windowPoints.length
    },
    nearestWindowDistance() {
      return nearestWindow
    },
    dispose() {
      texture.dispose()
      for (const sprite of [...lamps, ...windows]) {
        sprite.material.dispose()
      }
    },
  }
}

/** Collect world positions for night-window meshes, including instanced city windows. */
export function collectNightWindowPoints(root: THREE.Object3D, limit = 4000): GlowPoint[] {
  const points: GlowPoint[] = []
  const pos = new THREE.Vector3()
  const mat4 = new THREE.Matrix4()
  root.updateMatrixWorld()
  root.traverse((obj) => {
    if (points.length >= limit) return
    let shown: THREE.Object3D | null = obj
    let hidden = false
    while (shown) {
      if (!shown.visible) {
        hidden = true
        break
      }
      shown = shown.parent
    }
    if (hidden) return
    const mesh = obj as THREE.Object3D & {
      isInstancedMesh?: boolean
      count?: number
      material?: THREE.Material | THREE.Material[]
      getMatrixAt?: (i: number, m: THREE.Matrix4) => void
    }
    if (!mesh.material) return
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    const night = mats.some((mat) => {
      const data = (mat as THREE.Material & { userData?: Record<string, unknown> }).userData
      return data?.nightWindows === true
    })
    if (!night) return
    if (mesh.isInstancedMesh && mesh.count && mesh.getMatrixAt) {
      const step = Math.max(1, Math.floor(mesh.count / 24))
      for (let i = 0; i < mesh.count && points.length < limit; i += step) {
        mesh.getMatrixAt(i, mat4)
        pos.setFromMatrixPosition(mat4).applyMatrix4(mesh.matrixWorld)
        points.push({ x: pos.x, y: pos.y, z: pos.z })
      }
      return
    }
    const geometry = (mesh as THREE.Object3D & { geometry?: THREE.BufferGeometry }).geometry
    const attr = geometry?.attributes.position
    if (attr && attr.count > 0) {
      const step = Math.max(1, Math.floor(attr.count / 36))
      for (let i = 0; i < attr.count && points.length < limit; i += step) {
        pos.set(attr.getX(i), attr.getY(i), attr.getZ(i)).applyMatrix4(mesh.matrixWorld)
        if (pos.y < 1.2 || pos.y > 14) continue
        points.push({ x: pos.x, y: pos.y, z: pos.z })
      }
      return
    }
    const box = new THREE.Box3()
    box.setFromObject(mesh as THREE.Object3D)
    const cx = (box.min.x + box.max.x) * 0.5
    const cy = (box.min.y + box.max.y) * 0.5
    const cz = (box.min.z + box.max.z) * 0.5
    if (Number.isFinite(cx) && Number.isFinite(cy) && Number.isFinite(cz)) {
      points.push({ x: cx, y: Math.max(cy, 1.6), z: cz })
    } else {
      mesh.getWorldPosition(pos)
      points.push({ x: pos.x, y: pos.y + 1.4, z: pos.z })
    }
  })
  return points
}
