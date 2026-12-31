import * as THREE from "three"

export type MinigameSignPlacement = {
  spotId: string
  title: string
  subtitle: string
  x: number
  z: number
  yaw: number
}

/**
 * Uniform Victorian brass-and-lantern signposts beside each of the 10 outdoor minigames.
 * No real modern business logos, trademarks, or brand text.
 */
export const MINIGAME_SIGN_PLACEMENTS: MinigameSignPlacement[] = [
  {
    spotId: "fisgard_pinball",
    title: "516 Fisgard Pinball",
    subtitle: "Chinatown Arcade",
    x: -97.6,
    z: -10.5,
    yaw: 0,
  },
  {
    spotId: "market_lift",
    title: "The Heritage Lift",
    subtitle: "Market Square",
    x: -110.2,
    z: 130.0,
    yaw: 0,
  },
  {
    spotId: "market_butter",
    title: "Butter Stacker",
    subtitle: "Market Square Diner",
    x: -110.4,
    z: 154.8,
    yaw: Math.PI,
  },
  {
    spotId: "market_trivia",
    title: "Victoria Trivia",
    subtitle: "Courtyard Stage",
    x: -128.5,
    z: 140.4,
    yaw: Math.PI / 2,
  },
  {
    spotId: "fantan_mystery",
    title: "Fan Tan Mystery",
    subtitle: "Alley Noticeboard",
    x: -41.4,
    z: 84.4,
    yaw: -Math.PI / 2,
  },
  {
    spotId: "harbour_ferry_berth",
    title: "Salish Crossing",
    subtitle: "Inner Harbour Berth",
    x: -192.4,
    z: 920.4,
    yaw: -Math.PI / 2,
  },
  {
    spotId: "douglas_bus_race",
    title: "Douglas Bus Race",
    subtitle: "Express Stop",
    x: -33.4,
    z: -196.2,
    yaw: 0,
  },
  {
    spotId: "carillon_tsunami",
    title: "Tsunami Climb",
    subtitle: "Carillon Tower",
    x: -87.0,
    z: 990.0,
    yaw: -2.5,
  },
  {
    spotId: "empress_lava",
    title: "Floor Is Lava",
    subtitle: "Empress Parlour",
    x: -64.5,
    z: 852.0,
    yaw: -1.55,
  },
  {
    spotId: "blue_bridge_dash",
    title: "Blue Bridge Dash",
    subtitle: "Johnson St Bridge",
    x: -263.5,
    z: 108.0,
    yaw: -1.4,
  },
]

export type MinigameSignsController = {
  group: THREE.Group
  update(nowMs: number, nightWeight: number): void
}

function makePlacardTexture(title: string, subtitle: string): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null
  const canvas = document.createElement("canvas")
  canvas.width = 256
  canvas.height = 128
  const ctx = canvas.getContext("2d")
  if (!ctx) return null

  ctx.fillStyle = "#1c1814"
  ctx.fillRect(0, 0, 256, 128)

  ctx.strokeStyle = "#d9b466"
  ctx.lineWidth = 6
  ctx.strokeRect(8, 8, 240, 112)

  ctx.strokeStyle = "rgba(217, 180, 102, 0.45)"
  ctx.lineWidth = 2
  ctx.strokeRect(16, 16, 224, 96)

  ctx.fillStyle = "#c44536"
  ctx.beginPath()
  ctx.roundRect(88, 24, 80, 24, 12)
  ctx.fill()

  ctx.font = "700 13px system-ui, -apple-system, sans-serif"
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.fillStyle = "#fff8ea"
  ctx.fillText("PLAY", 128, 36)

  ctx.font = "600 22px Georgia, serif"
  ctx.fillStyle = "#f7eedb"
  ctx.fillText(title, 128, 71, 212)

  ctx.font = "500 13px system-ui, -apple-system, sans-serif"
  ctx.fillStyle = "#d9c293"
  ctx.fillText(subtitle, 128, 96, 212)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

/**
 * Builds matching Victorian wrought-iron, brass, and glowing lantern signposts
 * for all 10 outdoor minigame locations using shared geometries and materials
 * (zero shadow casting, light on phone memory).
 */
export function createMinigameSigns(): MinigameSignsController {
  const group = new THREE.Group()
  const ironMat = new THREE.MeshStandardMaterial({ color: "#232528", roughness: 0.55, metalness: 0.65 })
  const brassMat = new THREE.MeshStandardMaterial({ color: "#c9a050", roughness: 0.32, metalness: 0.78 })
  const lanternMat = new THREE.MeshStandardMaterial({
    color: "#ffe29a",
    emissive: "#ffb84d",
    emissiveIntensity: 1.0,
    roughness: 0.25,
  })
  const ringMat = new THREE.MeshBasicMaterial({
    color: "#ffd97d",
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
    depthWrite: false,
  })

  const baseGeo = new THREE.CylinderGeometry(0.16, 0.2, 0.14, 10)
  const postGeo = new THREE.CylinderGeometry(0.042, 0.055, 2.35, 8)
  const capGeo = new THREE.ConeGeometry(0.17, 0.12, 8)
  const finialGeo = new THREE.SphereGeometry(0.04, 8, 6)
  const lanternGeo = new THREE.OctahedronGeometry(0.115, 1)
  const armGeo = new THREE.BoxGeometry(0.58, 0.045, 0.045)
  const frameGeo = new THREE.BoxGeometry(0.76, 0.42, 0.065)
  const plaqueGeo = new THREE.PlaneGeometry(0.7, 0.36)
  const ringGeo = new THREE.TorusGeometry(0.42, 0.032, 6, 24)

  const rings: THREE.Mesh[] = []

  MINIGAME_SIGN_PLACEMENTS.forEach((p, idx) => {
    const sign = new THREE.Group()
    sign.position.set(p.x, 0, p.z)
    sign.rotation.y = p.yaw

    const base = new THREE.Mesh(baseGeo, ironMat)
    base.position.set(0, 0.07, 0)

    const post = new THREE.Mesh(postGeo, ironMat)
    post.position.set(0, 1.24, 0)

    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.015, 6, 12), brassMat)
    collar.rotation.x = Math.PI / 2
    collar.position.set(0, 2.38, 0)

    const lantern = new THREE.Mesh(lanternGeo, lanternMat)
    lantern.scale.set(0.9, 1.15, 0.9)
    lantern.position.set(0, 2.52, 0)

    const cap = new THREE.Mesh(capGeo, brassMat)
    cap.position.set(0, 2.66, 0)

    const finial = new THREE.Mesh(finialGeo, brassMat)
    finial.position.set(0, 2.75, 0)

    const arm = new THREE.Mesh(armGeo, brassMat)
    arm.position.set(0.28, 2.02, 0)

    const frame = new THREE.Mesh(frameGeo, brassMat)
    frame.position.set(0.36, 1.78, 0)

    const tex = makePlacardTexture(p.title, p.subtitle)
    const faceMat = tex
      ? new THREE.MeshBasicMaterial({ map: tex })
      : new THREE.MeshStandardMaterial({ color: "#1c1814", roughness: 0.7 })

    const front = new THREE.Mesh(plaqueGeo, faceMat)
    front.position.set(0.36, 1.78, 0.036)

    const back = new THREE.Mesh(plaqueGeo, faceMat)
    back.position.set(0.36, 1.78, -0.036)
    back.rotation.y = Math.PI

    const ring = new THREE.Mesh(ringGeo, ringMat)
    ring.rotation.x = -Math.PI / 2
    ring.position.set(0, 0.03, 0)
    ring.userData.phase = idx * 0.9
    rings.push(ring)

    sign.add(base, post, collar, lantern, cap, finial, arm, frame, front, back, ring)
    group.add(sign)
  })

  return {
    group,
    update(nowMs: number, nightWeight: number): void {
      const t = nowMs * 0.0022
      lanternMat.emissiveIntensity = 0.85 + nightWeight * 0.95 + Math.sin(t) * 0.08
      ringMat.opacity = 0.32 + nightWeight * 0.25 + Math.sin(t * 1.1) * 0.1
      for (const ring of rings) {
        const phase = Number(ring.userData.phase) || 0
        const pulse = 1 + Math.sin(t + phase) * 0.08
        ring.scale.set(pulse, pulse, 1)
      }
    },
  }
}
