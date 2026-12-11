import * as THREE from "three"

export type WetGroundEntry = {
  mat: THREE.MeshStandardMaterial
  dryColor: THREE.Color
  dryRoughness: number
  uniform: { value: number }
}

/**
 * Generates a PMREM environment map directly from the live sky-dome shader
 * so glass towers, shop windows, and wet streets reflect the current time of day.
 */
export function buildSkyPmrem(
  renderer: THREE.WebGLRenderer,
  skyMat: THREE.ShaderMaterial,
  prevTarget: THREE.WebGLRenderTarget | null,
): THREE.WebGLRenderTarget {
  const skyScene = new THREE.Scene()
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), skyMat)
  skyScene.add(sphere)
  const pmrem = new THREE.PMREMGenerator(renderer)
  const target = pmrem.fromScene(skyScene, 0.04, 0.1, 100)
  pmrem.dispose()
  prevTarget?.dispose()
  return target
}

/**
 * Darkens & warms road/sidewalk albedo to prevent daylight washout, injects a
 * tiling world-space puddle mask for rain wetness, and lowers glass roughness for reflections.
 */
export function prepareCityMaterials(
  root: THREE.Object3D,
  wetEntries: WetGroundEntry[],
  nightGlows: { x: number; y: number; z: number; kind?: "lamp" | "awning" }[],
): void {
  const seenWet = new Set<THREE.MeshStandardMaterial>()
  const seenGlass = new Set<THREE.MeshStandardMaterial>()
  const mat4 = new THREE.Matrix4()
  const pos = new THREE.Vector3()

  root.traverse((obj) => {
    const anyObj = obj as unknown as {
      name?: string
      userData?: Record<string, unknown>
      isInstancedMesh?: boolean
      count?: number
      getMatrixAt?: (i: number, m: THREE.Matrix4) => void
    }
    if (anyObj.userData?.nightLights === true) {
      if (anyObj.isInstancedMesh && anyObj.count && anyObj.getMatrixAt) {
        obj.updateMatrixWorld()
        for (let i = 0; i < anyObj.count; i++) {
          anyObj.getMatrixAt(i, mat4)
          pos.setFromMatrixPosition(mat4).applyMatrix4(obj.matrixWorld as unknown as THREE.Matrix4)
          nightGlows.push({ x: pos.x, y: pos.y + 3.8, z: pos.z, kind: "lamp" })
        }
      } else {
        obj.getWorldPosition(pos)
        nightGlows.push({ x: pos.x, y: pos.y + 3.8, z: pos.z, kind: "lamp" })
      }
    }

    if (!(obj instanceof THREE.Mesh)) return
    const name = anyObj.name?.toLowerCase() ?? ""
    const parentName = (obj.parent as unknown as { name?: string } | null)?.name?.toLowerCase() ?? ""
    const isGround = name.includes("road") || name.includes("sidewalk") || parentName.includes("road") || parentName.includes("sidewalk")

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
    for (const rawMat of mats) {
      if (!rawMat) continue
      const mat = rawMat as THREE.MeshStandardMaterial & { name?: string }
      const matName = (mat.name ?? "").toLowerCase()

      if (matName.includes("facade_tower_glass") && !seenGlass.has(mat)) {
        seenGlass.add(mat)
        mat.roughness = 0.14
        mat.metalness = Math.max(mat.metalness, 0.35)
        mat.envMapIntensity = 1.65
        mat.needsUpdate = true
      }

      if ((isGround || matName.includes("road") || matName.includes("sidewalk")) && !seenWet.has(mat)) {
        seenWet.add(mat)
        // Darken & slightly warm pale street albedo so daylight never washes out
        mat.color.setRGB(mat.color.r * 0.66, mat.color.g * 0.64, mat.color.b * 0.60)
        const dryColor = mat.color.clone()
        const dryRoughness = Math.max(0.82, mat.roughness || 0.88)
        mat.roughness = dryRoughness
        mat.envMapIntensity = 0.7

        const uWet = { value: 0 }
        mat.customProgramCacheKey = () => `victoria-wet-ground-${matName}`
        mat.onBeforeCompile = (shader) => {
          shader.uniforms.uWetness = uWet
          shader.vertexShader = shader.vertexShader
            .replace("void main() {", "varying vec3 vWetWorldPos;\nvoid main() {")
            .replace(
              "#include <worldpos_vertex>",
              `#include <worldpos_vertex>
              vWetWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
            )
          shader.fragmentShader = shader.fragmentShader
            .replace(
              "void main() {",
              `uniform float uWetness;
              varying vec3 vWetWorldPos;
              float wetHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
              float wetNoise(vec2 p) {
                vec2 i = floor(p);
                vec2 f = fract(p);
                f = f * f * (3.0 - 2.0 * f);
                return mix(mix(wetHash(i), wetHash(i + vec2(1.0, 0.0)), f.x), mix(wetHash(i + vec2(0.0, 1.0)), wetHash(i + vec2(1.0, 1.0)), f.x), f.y);
              }
              void main() {`,
            )
            .replace(
              "#include <roughnessmap_fragment>",
              `#include <roughnessmap_fragment>
              if (uWetness > 0.01) {
                float pNoise = wetNoise(vWetWorldPos.xz * 0.22) * 0.65 + wetNoise(vWetWorldPos.xz * 0.68) * 0.35;
                float puddle = smoothstep(0.56, 0.72, pNoise) * uWetness;
                roughnessFactor = mix(roughnessFactor, 0.15, uWetness * 0.85);
                roughnessFactor = mix(roughnessFactor, 0.05, puddle);
              }`,
            )
            .replace(
              "#include <color_fragment>",
              `#include <color_fragment>
              if (uWetness > 0.01) {
                float cNoise = wetNoise(vWetWorldPos.xz * 0.22) * 0.65 + wetNoise(vWetWorldPos.xz * 0.68) * 0.35;
                float cPuddle = smoothstep(0.56, 0.72, cNoise) * uWetness;
                diffuseColor.rgb *= mix(1.0, 0.75, uWetness) * mix(1.0, 0.88, cPuddle);
              }`,
            )
        }
        mat.needsUpdate = true
        wetEntries.push({ mat, dryColor, dryRoughness, uniform: uWet })
      }
    }
  })
}

function createStreakTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas")
  canvas.width = 64
  canvas.height = 128
  const ctx = canvas.getContext("2d")!
  const grad = ctx.createRadialGradient(32, 64, 2, 32, 64, 32)
  grad.addColorStop(0, "rgba(255, 224, 168, 0.95)")
  grad.addColorStop(0.45, "rgba(255, 198, 128, 0.38)")
  grad.addColorStop(1, "rgba(255, 198, 128, 0)")
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 64, 128)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export type WetReflectionStreaks = {
  update(
    px: number,
    pz: number,
    camX: number,
    camZ: number,
    wetness: number,
    warmGlow: number,
    glows: { x: number; y: number; z: number }[],
    enabled: boolean,
  ): void
}

/** Stretched vertical reflection streaks on wet ground under nearby lamps & lit storefronts. */
export function createWetReflectionStreaks(scene: THREE.Scene, count = 10): WetReflectionStreaks {
  const tex = createStreakTexture()
  const geo = new THREE.PlaneGeometry(0.95, 4.2)
  geo.rotateX(-Math.PI / 2)
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  const meshes = Array.from({ length: count }, () => {
    const m = new THREE.Mesh(geo, mat.clone())
    m.visible = false
    scene.add(m)
    return m
  })

  return {
    update(px, pz, camX, camZ, wetness, warmGlow, glows, enabled) {
      if (!enabled || wetness < 0.12 || warmGlow < 0.08 || !glows.length) {
        for (const m of meshes) m.visible = false
        return
      }
      const nearest = glows
        .map((g) => ({ g, d: (g.x - px) * (g.x - px) + (g.z - pz) * (g.z - pz) }))
        .filter((item) => item.d < 1600)
        .sort((a, b) => a.d - b.d)
      for (let i = 0; i < meshes.length; i++) {
        const m = meshes[i]
        const pick = nearest[i]
        if (!pick) {
          m.visible = false
          continue
        }
        m.visible = true
        m.position.set(pick.g.x, 0.03, pick.g.z)
        m.rotation.y = Math.atan2(camX - pick.g.x, camZ - pick.g.z)
        ;(m.material as THREE.MeshBasicMaterial).opacity = Math.min(0.42, wetness * warmGlow * 0.45)
      }
    },
  }
}

export type RainSplashes = {
  update(dt: number, cx: number, cz: number, active: boolean, opacityScale: number): void
}

/** Soft ground splash particles near the camera only. */
export function createRainSplashes(scene: THREE.Scene, count = 75): RainSplashes {
  const geo = new THREE.BufferGeometry()
  const pos = new Float32Array(count * 3)
  const life = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 18
    pos[i * 3 + 1] = 0.03
    pos[i * 3 + 2] = (Math.random() - 0.5) * 18
    life[i] = Math.random()
  }
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3))
  const mat = new THREE.PointsMaterial({
    color: "#dce8f4",
    size: 0.14,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  })
  const points = new THREE.Points(geo, mat)
  points.frustumCulled = false
  points.visible = false
  scene.add(points)

  return {
    update(dt, cx, cz, active, opacityScale) {
      points.visible = active && opacityScale > 0.02
      if (!points.visible) return
      mat.opacity = 0.35 * opacityScale
      points.position.set(cx, 0, cz)
      const arr = geo.attributes.position as THREE.BufferAttribute
      for (let i = 0; i < count; i++) {
        life[i] -= dt * 2.4
        if (life[i] <= 0) {
          life[i] = 0.5 + Math.random() * 0.5
          arr.setXYZ(i, (Math.random() - 0.5) * 18, 0.03 + Math.random() * 0.05, (Math.random() - 0.5) * 18)
        }
      }
      arr.needsUpdate = true
    },
  }
}
