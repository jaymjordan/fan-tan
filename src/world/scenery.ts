import * as THREE from "three"
import { type Glow } from "./props"
import { glowSpriteTexture, posterTexture } from "./textures"

export type Scenery = {
  group: THREE.Group
  water: THREE.Mesh
  sky: THREE.ShaderMaterial
  lamps: THREE.InstancedMesh
  posters: [THREE.Mesh, THREE.Mesh, THREE.Mesh]
  wet: THREE.Mesh[]
  pbrMeshes: THREE.Mesh[]
  glows: Glow[]
  windows: THREE.MeshStandardMaterial[]
  signs: THREE.MeshStandardMaterial[]
  puddleMat: THREE.MeshStandardMaterial
  halos: THREE.Sprite[]
  decor: { lights: THREE.Group; fern: THREE.Group; rug: THREE.Group }
}

export function createScenery(): Scenery {
  const group = new THREE.Group()
  const wet: THREE.Mesh[] = []
  const pbrMeshes: THREE.Mesh[] = []
  const windows: THREE.MeshStandardMaterial[] = []
  const signs: THREE.MeshStandardMaterial[] = []
  const glows: Glow[] = [
    // Subtle streetlamp/lantern glows along Fisgard St & Douglas St
    { x: -30, y: 4.5, z: -8, kind: "lamp" },
    { x: -10, y: 4.5, z: -8, kind: "lamp" },
    { x: 10, y: 4.5, z: -8, kind: "lamp" },
    { x: 30, y: 4.5, z: -8, kind: "lamp" },
    { x: 219.5, y: 4.5, z: 173.5, kind: "lamp" },
  ]

  // Placeholder water mesh so existing engine uniform updates remain compatible
  // (Real harbour water comes from victoria_downtown_merged.glb)
  const waterMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSkyTop: { value: new THREE.Color("#4e88bc") },
      uSkyColor: { value: new THREE.Color("#b8c7d4") },
      uSunDir: { value: new THREE.Vector3(-0.45, 0.55, -0.35).normalize() },
    },
    vertexShader: `void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `void main() { discard; }`,
  })
  const water = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), waterMat)
  water.visible = false

  // Streetlamp glow bulbs
  const lampGeo = new THREE.SphereGeometry(0.18, 8, 6)
  const lampMat = new THREE.MeshBasicMaterial({ color: "#ffdfa8" })
  const lamps = new THREE.InstancedMesh(lampGeo, lampMat, glows.length)
  const dummy = new THREE.Object3D()
  glows.forEach((g, i) => {
    dummy.position.set(g.x, g.y, g.z)
    dummy.updateMatrix()
    lamps.setMatrixAt(i, dummy.matrix)
  })
  lamps.instanceMatrix.needsUpdate = true
  group.add(lamps)

  const haloTex = glowSpriteTexture()
  const halos: THREE.Sprite[] = []
  for (const g of glows) {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: haloTex,
        color: g.kind === "awning" ? "#ff9248" : "#ffca78",
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    )
    sprite.position.set(g.x, g.y, g.z)
    sprite.scale.set(2.4, 2.4, 1)
    halos.push(sprite)
    group.add(sprite)
  }

  const makePosterStub = () => new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.1), new THREE.MeshStandardMaterial())
  const posters: [THREE.Mesh, THREE.Mesh, THREE.Mesh] = [makePosterStub(), makePosterStub(), makePosterStub()]
  posters.forEach((p) => {
    p.visible = false
  })

  // Atmospheric Pacific sky dome sized for the 3km downtown Victoria map
  const sky = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color("#4e88bc") },
      uHorizon: { value: new THREE.Color("#cfe3f2") },
      uSunDir: { value: new THREE.Vector3(-0.45, 0.55, -0.35).normalize() },
      uSunColor: { value: new THREE.Color("#fff3d6") },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTop;
      uniform vec3 uHorizon;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uTime;
      varying vec3 vDir;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        float h = clamp(vDir.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uTop, pow(h, 0.55));
        float sunAmt = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);
        col += uSunColor * (pow(sunAmt, 14.0) * 0.25 + pow(sunAmt, 220.0) * 0.85);
        if (vDir.y > 0.04) {
          vec2 uv = vDir.xz / (vDir.y + 0.18) * 1.4 + vec2(uTime * 0.015, uTime * 0.005);
          float c = noise(uv) * 0.6 + noise(uv * 2.3) * 0.4;
          float cloud = smoothstep(0.56, 0.82, c) * smoothstep(0.04, 0.25, vDir.y);
          col = mix(col, mix(uHorizon, vec3(1.0, 0.97, 0.92), 0.7), cloud * 0.42);
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(2200, 32, 20), sky)
  group.add(skyDome)

  const puddleMat = new THREE.MeshStandardMaterial({
    color: "#384858",
    map: haloTex,
    roughness: 0.02,
    metalness: 0.65,
    envMapIntensity: 2.8,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  })

  const decor = { lights: new THREE.Group(), fern: new THREE.Group(), rug: new THREE.Group() }
  return { group, water, sky, lamps, posters, wet, pbrMeshes, glows, windows, signs, puddleMat, halos, decor }
}

const posterCache = new Map<string, THREE.CanvasTexture>()
export function paintPoster(mesh: THREE.Mesh, colors: [string, string, string, string] | null): void {
  const key = colors?.join(":") ?? "empty"
  if (mesh.userData.posterKey === key) return
  let texture = posterCache.get(key)
  if (!texture) {
    texture = posterTexture(colors)
    posterCache.set(key, texture)
  }
  const art = mesh.userData.art as THREE.Mesh | undefined
  if (art) {
    const mat = art.material as THREE.MeshStandardMaterial
    mat.map = texture
    mat.needsUpdate = true
  }
  mesh.userData.posterKey = key
}
