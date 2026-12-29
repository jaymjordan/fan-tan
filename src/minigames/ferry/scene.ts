import * as THREE from "three"
import { minigamePixelRatio, minigameShadowMapSize } from "../viewport"
import type { WeatherId } from "./types"

export interface FerrySceneHandle {
  canvas: HTMLCanvasElement
  setWeather(weather: WeatherId): void
  setRadarSweep(angle: number): void
  pulseControl(controlId: string, value: string): void
  hitHull(): void
  setEmergency(active: boolean): void
  render(dt: number, now: number): void
  resize(width: number, height: number): void
  dispose(): void
}

function mat(colour: string, extras: Record<string, unknown> = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: colour, roughness: 0.72, metalness: 0.08, ...extras })
}

function addMesh(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  cast = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(x, y, z)
  mesh.castShadow = cast
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

function clearGroup(group: THREE.Group): void {
  while (group.children.length) group.children.pop()
}

function disposeThreeScene(scene: THREE.Scene, renderer: THREE.WebGLRenderer): void {
  scene.traverse((obj) => {
    const meshObj = obj as unknown as {
      geometry?: { dispose?: () => void }
      material?: THREE.Material | THREE.Material[]
    }
    meshObj.geometry?.dispose?.()
    const mats = Array.isArray(meshObj.material) ? meshObj.material : meshObj.material ? [meshObj.material] : []
    for (const material of mats) {
      for (const value of Object.values(material)) {
        if (value && typeof value === "object" && "isTexture" in value) {
          ;(value as { dispose?: () => void }).dispose?.()
        }
      }
      ;(material as unknown as { dispose?: () => void }).dispose?.()
    }
  })
  ;(renderer as unknown as { dispose?: () => void }).dispose?.()
}

function makeSkyTexture(weather: WeatherId): THREE.CanvasTexture {
  const canvas = document.createElement("canvas")
  canvas.width = 16
  canvas.height = 256
  const ctx = canvas.getContext("2d")!
  const gradient = ctx.createLinearGradient(0, 0, 0, 256)
  if (weather === "storm" || weather === "night-fog") {
    gradient.addColorStop(0, weather === "night-fog" ? "#0b1220" : "#2a3340")
    gradient.addColorStop(1, weather === "night-fog" ? "#1a2433" : "#4a5562")
  } else if (weather === "overcast") {
    gradient.addColorStop(0, "#8ea0b0")
    gradient.addColorStop(1, "#c5d0d8")
  } else {
    gradient.addColorStop(0, "#7eafd4")
    gradient.addColorStop(0.55, "#c5d8e8")
    gradient.addColorStop(1, "#e7eef3")
  }
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 16, 256)
  const texture = new THREE.CanvasTexture(canvas)
  texture.needsUpdate = true
  return texture
}

export function createFerryScene(host: HTMLElement): FerrySceneHandle {
  const canvas = document.createElement("canvas")
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;"
  host.appendChild(canvas)

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" })
  renderer.setPixelRatio(minigamePixelRatio())
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.outputColorSpace = THREE.SRGBColorSpace

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.08, 420)
  camera.position.set(0, 1.55, 0.55)
  camera.lookAt(0, 0.85, -28)

  const hemi = new THREE.HemisphereLight("#d7e6f2", "#3b4a3a", 0.85)
  scene.add(hemi)
  const sun = new THREE.DirectionalLight("#fff1d2", 1.35)
  sun.position.set(-18, 28, 12)
  sun.castShadow = true
  const shadowSize = minigameShadowMapSize()
  sun.shadow.mapSize.set(shadowSize, shadowSize)
  sun.shadow.camera.near = 2
  sun.shadow.camera.far = 90
  sun.shadow.camera.left = -30
  sun.shadow.camera.right = 30
  sun.shadow.camera.top = 30
  sun.shadow.camera.bottom = -30
  scene.add(sun)

  const world = new THREE.Group()
  scene.add(world)

  const waterMat = mat("#2f6f86", { roughness: 0.28, metalness: 0.22 })
  const water = addMesh(world, new THREE.PlaneGeometry(360, 360, 24, 24), waterMat, 0, -1.4, -80, false)
  water.rotation.x = -Math.PI / 2

  const skyTex = makeSkyTexture("clear-day")
  const sky = addMesh(world, new THREE.SphereGeometry(240, 20, 12), new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide }), 0, 0, -40, false)

  const landmarks = new THREE.Group()
  world.add(landmarks)

  function buildVictoria(): void {
    clearGroup(landmarks)
    const limestone = mat("#e6e0d2")
    const verdigris = mat("#3f8f78", { metalness: 0.35, roughness: 0.4 })
    const brick = mat("#8d4336")
    const slate = mat("#3d4450")
    const granite = mat("#8b8680")
    addMesh(landmarks, new THREE.BoxGeometry(52, 11, 16), limestone, -10, 4.6, -78)
    addMesh(landmarks, new THREE.BoxGeometry(12, 7, 10), limestone, -10, 13.2, -78)
    for (let i = 0; i < 9; i++) {
      addMesh(landmarks, new THREE.BoxGeometry(1.4, 3.2, 0.3), mat("#cfc6b4"), -30 + i * 5, 4.4, -69.8, false)
    }
    const domeL = addMesh(landmarks, new THREE.SphereGeometry(3.4, 16, 12), verdigris, -22, 12.1, -78)
    domeL.scale.y = 0.72
    const domeR = addMesh(landmarks, new THREE.SphereGeometry(3.4, 16, 12), verdigris, 2, 12.1, -78)
    domeR.scale.y = 0.72
    addMesh(landmarks, new THREE.CylinderGeometry(2.4, 2.6, 5.2, 12), limestone, -10, 16.4, -78)
    const domeC = addMesh(landmarks, new THREE.SphereGeometry(3.8, 16, 12), verdigris, -10, 19.4, -78)
    domeC.scale.y = 0.7
    addMesh(landmarks, new THREE.BoxGeometry(24, 18, 13), brick, 24, 8.2, -70)
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 5; col++) {
        addMesh(landmarks, new THREE.BoxGeometry(1.3, 1.8, 0.25), mat("#d9c7a2"), 15.2 + col * 4.2, 3.4 + row * 3.4, -63.3, false)
      }
    }
    const roof = addMesh(landmarks, new THREE.ConeGeometry(15, 10, 4), slate, 24, 21.2, -70)
    roof.rotation.y = Math.PI / 4
    addMesh(landmarks, new THREE.CylinderGeometry(1.5, 1.7, 8, 8), brick, 34, 16, -68)
    addMesh(landmarks, new THREE.ConeGeometry(2.1, 3.4, 8), slate, 34, 21.4, -68)
    addMesh(landmarks, new THREE.BoxGeometry(70, 1.2, 8), granite, 0, 0.1, -52)
    for (let i = 0; i < 8; i++) {
      addMesh(landmarks, new THREE.CylinderGeometry(0.08, 0.1, 4.2, 6), mat("#d8d2c4"), -28 + i * 8, 2.2, -50)
      addMesh(landmarks, new THREE.SphereGeometry(0.28, 8, 8), mat("#f4efe2"), -28 + i * 8, 4.4, -50)
    }
    for (let i = 0; i < 7; i++) {
      addMesh(landmarks, new THREE.ConeGeometry(1.3, 6.5, 7), mat("#1f4a32"), -30 + i * 3.2, 2.4, -62)
    }
    const ferry = addMesh(landmarks, new THREE.BoxGeometry(8, 1.6, 2.4), mat("#d9dde2"), -26, -0.4, -46)
    ferry.rotation.y = 0.3
    addMesh(landmarks, new THREE.BoxGeometry(3.2, 1.1, 1.6), mat("#cfd6de"), -26, 0.8, -46)
    const plane = addMesh(landmarks, new THREE.BoxGeometry(3.4, 0.35, 0.7), mat("#f2f4f6"), 10, 1.1, -44)
    plane.rotation.y = -0.4
    addMesh(landmarks, new THREE.BoxGeometry(0.2, 0.2, 4.2), mat("#d0d5da"), 10, 1.2, -44)
  }

  function buildRaceRocks(): void {
    clearGroup(landmarks)
    const rock = mat("#5c5852")
    addMesh(landmarks, new THREE.CylinderGeometry(10, 13, 2.4, 10), rock, 0, -0.4, -70)
    const tower = addMesh(landmarks, new THREE.CylinderGeometry(1.5, 1.8, 12, 16), mat("#f2f2f0"), 0, 6.4, -70)
    tower.castShadow = true
    for (let i = 0; i < 5; i++) {
      addMesh(landmarks, new THREE.CylinderGeometry(1.62, 1.62, 1.1, 16), mat(i % 2 ? "#1a1a1a" : "#f4f4f2"), 0, 2.2 + i * 2.1, -70)
    }
    addMesh(landmarks, new THREE.CylinderGeometry(1.7, 1.7, 1.2, 12), mat("#b4232a"), 0, 12.8, -70)
    addMesh(landmarks, new THREE.SphereGeometry(0.7, 10, 8), mat("#f0d78a"), 0, 13.7, -70)
    addMesh(landmarks, new THREE.BoxGeometry(4.2, 2.2, 3.2), mat("#d8c7a4"), -6, 1.4, -66)
    addMesh(landmarks, new THREE.BoxGeometry(3.4, 2.0, 2.8), mat("#cbb892"), 6.2, 1.3, -67)
    for (let i = 0; i < 10; i++) {
      addMesh(landmarks, new THREE.SphereGeometry(0.45, 8, 6), mat("#3d6b3a"), -8 + i * 1.6, -0.2, -62)
    }
    for (let i = 0; i < 4; i++) {
      const lion = addMesh(landmarks, new THREE.SphereGeometry(0.55, 8, 6), mat("#6b5340"), -3 + i * 1.8, 0.15, -64)
      lion.scale.set(1.4, 0.6, 0.8)
    }
    const orca = addMesh(landmarks, new THREE.SphereGeometry(1.1, 10, 8), mat("#1b1f24"), 12, 0.4, -58)
    orca.scale.set(2.4, 0.7, 0.8)
    addMesh(landmarks, new THREE.ConeGeometry(0.5, 1.4, 6), mat("#f4f4f4"), 12.8, 1.1, -58)
    for (let i = 0; i < 6; i++) {
      const peak = addMesh(landmarks, new THREE.ConeGeometry(8 + i, 16 + i * 2, 5), mat("#8ea0ae"), -40 + i * 16, 6, -130)
      peak.rotation.y = i
    }
  }

  function buildPortAngeles(): void {
    clearGroup(landmarks)
    addMesh(landmarks, new THREE.BoxGeometry(80, 1.4, 10), mat("#6d675e"), 0, 0.1, -50)
    addMesh(landmarks, new THREE.BoxGeometry(18, 8, 10), mat("#7a6a58"), -16, 4, -62)
    addMesh(landmarks, new THREE.BoxGeometry(14, 6, 8), mat("#5d6a72"), 10, 3.2, -60)
    addMesh(landmarks, new THREE.BoxGeometry(6, 10, 6), mat("#8a8174"), 24, 5, -64)
    for (let i = 0; i < 5; i++) {
      addMesh(landmarks, new THREE.BoxGeometry(2.2, 1.1, 4.2), mat(i % 2 ? "#b4453a" : "#d8d2c4"), -20 + i * 8, 0.8, -48)
    }
  }

  function buildNightHarbour(): void {
    buildVictoria()
    scene.fog = new THREE.FogExp2("#1a2433", 0.018)
  }

  const wheelhouse = new THREE.Group()
  scene.add(wheelhouse)
  const wood = mat("#6a4a2c", { roughness: 0.6 })
  const brass = mat("#c6a15a", { metalness: 0.7, roughness: 0.32 })
  addMesh(wheelhouse, new THREE.BoxGeometry(4.6, 0.12, 2.4), wood, 0, 0.72, -0.7)
  addMesh(wheelhouse, new THREE.BoxGeometry(4.8, 1.5, 0.12), wood, 0, 1.5, 1.15)
  addMesh(wheelhouse, new THREE.BoxGeometry(0.12, 2.4, 2.6), wood, -2.3, 1.6, -0.1)
  addMesh(wheelhouse, new THREE.BoxGeometry(0.12, 2.4, 2.6), wood, 2.3, 1.6, -0.1)
  addMesh(wheelhouse, new THREE.BoxGeometry(0.16, 2.5, 0.16), mat("#1a1a1a"), 0, 1.7, -1.15)
  addMesh(wheelhouse, new THREE.BoxGeometry(4.6, 0.12, 0.16), mat("#1a1a1a"), 0, 2.85, -1.15)
  addMesh(wheelhouse, new THREE.CylinderGeometry(0.18, 0.22, 0.7, 12), brass, 0, 1.05, -0.55)
  const helm = addMesh(wheelhouse, new THREE.TorusGeometry(0.28, 0.035, 8, 18), brass, 0, 1.28, -0.55)
  helm.rotation.x = 0.4
  const searchBeam = new THREE.SpotLight("#f4e2a8", 0, 80, 0.42, 0.35, 1.1)
  searchBeam.position.set(0.9, 1.7, -0.4)
  searchBeam.target.position.set(0.4, 0.2, -28)
  scene.add(searchBeam)
  scene.add(searchBeam.target)
  const hitFlash = addMesh(
    scene,
    new THREE.PlaneGeometry(8, 5),
    new THREE.MeshBasicMaterial({ color: "#c44536", transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
    0,
    1.4,
    0.2,
    false,
  )

  const wiperL = addMesh(wheelhouse, new THREE.BoxGeometry(0.04, 1.15, 0.03), mat("#222"), -0.7, 1.9, -1.12, false)
  const wiperR = addMesh(wheelhouse, new THREE.BoxGeometry(0.04, 1.15, 0.03), mat("#222"), 0.7, 1.9, -1.12, false)
  wiperL.rotation.z = 0.5
  wiperR.rotation.z = -0.5

  const rainCount = 700
  const rainGeo = new THREE.BufferGeometry()
  const rainPos = new Float32Array(rainCount * 3)
  for (let i = 0; i < rainCount; i++) {
    rainPos[i * 3] = (Math.random() - 0.5) * 40
    rainPos[i * 3 + 1] = Math.random() * 18
    rainPos[i * 3 + 2] = -Math.random() * 50
  }
  rainGeo.setAttribute("position", new THREE.Float32BufferAttribute(rainPos, 3))
  const rain = new THREE.Points(rainGeo, new THREE.PointsMaterial({ color: "#d7e4ee", size: 0.08 }))
  rain.visible = false
  scene.add(rain)

  let weather: WeatherId = "clear-day"
  let lightning = 0
  let hullFlash = 0
  let shake = 0
  let hornPulse = 0
  let emergency = false
  let wipersOn = true
  let searchOn = false
  buildVictoria()

  function applyWeather(next: WeatherId): void {
    weather = next
    sky.material = new THREE.MeshBasicMaterial({ map: makeSkyTexture(next), side: THREE.BackSide })
    rain.visible = next === "storm" || next === "night-fog"
    if (next === "clear-day") {
      scene.fog = new THREE.Fog("#c5d8e8", 70, 220)
      hemi.intensity = 0.9
      sun.intensity = 1.35
      sun.color.set("#fff1d2")
      buildVictoria()
    } else if (next === "coastal") {
      scene.fog = new THREE.Fog("#b7c6d2", 50, 200)
      hemi.intensity = 0.8
      sun.intensity = 1.15
      buildRaceRocks()
    } else if (next === "overcast") {
      scene.fog = new THREE.Fog("#9aa8b3", 40, 160)
      hemi.intensity = 0.7
      sun.intensity = 0.7
      buildPortAngeles()
    } else if (next === "storm") {
      scene.fog = new THREE.FogExp2("#4a5560", 0.02)
      hemi.intensity = 0.4
      sun.intensity = 0.35
      sun.color.set("#c9d3de")
      buildRaceRocks()
    } else {
      hemi.intensity = 0.28
      sun.intensity = 0.18
      sun.color.set("#9bb0d0")
      buildNightHarbour()
    }
  }

  applyWeather("clear-day")

  return {
    canvas,
    setWeather(next) {
      if (next !== weather) applyWeather(next)
    },
    setRadarSweep() {
      /* HUD radar is drawn in overlay canvas */
    },
    pulseControl(controlId, value) {
      if (controlId === "searchlight") searchOn = value === "On"
      if (controlId === "bridge-wipers") wipersOn = value === "Sweep"
      if (controlId === "foghorn" || controlId === "harbour-horn" || controlId === "whistle-signal") hornPulse = 0.45
      if (controlId === "collision-alarm" || controlId === "engine-klaxon") shake = Math.max(shake, 0.28)
    },
    hitHull() {
      hullFlash = 0.38
      shake = Math.max(shake, 0.42)
    },
    setEmergency(active) {
      emergency = active
      if (active) shake = Math.max(shake, 0.22)
    },
    render(dt, now) {
      const rough = weather === "storm" ? 0.09 : weather === "night-fog" ? 0.05 : weather === "coastal" ? 0.035 : weather === "overcast" ? 0.024 : 0.014
      const rock = emergency ? rough * 1.45 : rough
      world.rotation.z = Math.sin(now * 0.0011) * rock
      world.rotation.x = Math.sin(now * 0.0008) * rock * 0.6
      camera.position.y = 1.55 + Math.sin(now * 0.0013) * rock * 1.4
      if (shake > 0) {
        shake = Math.max(0, shake - dt)
        camera.position.x = (Math.random() - 0.5) * shake * 0.35
        camera.position.y += (Math.random() - 0.5) * shake * 0.2
      } else {
        camera.position.x = 0
      }
      camera.lookAt(0, 0.85, -28)
      const sweep = Math.sin(now * 0.004)
      if (wipersOn) {
        wiperL.rotation.z = 0.15 + sweep * 0.7
        wiperR.rotation.z = -0.15 - sweep * 0.7
      } else {
        wiperL.rotation.z = 0.55
        wiperR.rotation.z = -0.55
      }
      searchBeam.intensity = searchOn ? 3.4 : 0
      helm.rotation.z = Math.sin(now * 0.0007) * 0.2
      water.position.y = -1.4 + Math.sin(now * 0.0016) * (weather === "storm" ? 0.12 : 0.05)
      const baseHemi = weather === "night-fog" ? 0.28 : weather === "storm" ? 0.4 : weather === "overcast" ? 0.7 : weather === "coastal" ? 0.8 : 0.9
      if (hornPulse > 0) {
        hornPulse = Math.max(0, hornPulse - dt)
        hemi.intensity = baseHemi + hornPulse * 1.4
      } else {
        hemi.intensity = baseHemi
      }
      if (hullFlash > 0) {
        hullFlash = Math.max(0, hullFlash - dt)
        ;(hitFlash.material as THREE.MeshBasicMaterial).opacity = hullFlash * 1.4
      } else {
        ;(hitFlash.material as THREE.MeshBasicMaterial).opacity = 0
      }
      if (rain.visible) {
        const attr = rainGeo.attributes.position
        for (let i = 0; i < rainCount; i++) {
          let y = attr.getY(i) - dt * (weather === "storm" ? 18 : 10)
          if (y < -1) y = 16
          attr.setY(i, y)
        }
        attr.needsUpdate = true
      }
      if (weather === "storm" && Math.random() < dt * 0.35) lightning = 0.18
      if (lightning > 0) {
        lightning -= dt
        sun.intensity = 2.4
      } else if (weather === "storm") {
        sun.intensity = 0.35
      }
      renderer.render(scene, camera)
    },
    resize(width, height) {
      const w = Math.max(1, width)
      const h = Math.max(1, height)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h, false)
    },
    dispose() {
      ;(rainGeo as unknown as { dispose?: () => void }).dispose?.()
      ;(skyTex as unknown as { dispose?: () => void }).dispose?.()
      disposeThreeScene(scene, renderer)
      canvas.remove()
    },
  }
}
