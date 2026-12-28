import * as THREE from "three"
import { loadGameGltf } from "./memory"
import type { Quality } from "./quality"

export type PropCircle = [number, number, number] // [x, z, r]
export type PropBox = [number, number, number, number, number] // [x, z, halfX, halfZ, yaw]
export type PropInstance = [number, number, number, number, number] // [x, y, z, yaw, scale]

export type PropTypeData = {
  node: string
  count: number
  castShadow: boolean
  drawDistance: number
  materials: string[]
  nightLights?: boolean
  instances: PropInstance[]
}

export type PropsPlacementsData = {
  types: Record<string, PropTypeData>
  colliders: {
    circles: PropCircle[]
    boxes: PropBox[]
  }
}

const CELL_SIZE = 16
const CHUNK_SIZE = 128

/** Spatial hash for O(1) nearby 2D collision checks against 3,865+ street props. */
export class PropColliderHash {
  private readonly circleCells = new Map<string, PropCircle[]>()
  private readonly boxCells = new Map<string, PropBox[]>()

  constructor(circles: PropCircle[] = [], boxes: PropBox[] = []) {
    this.add(circles, boxes)
  }

  add(circles: PropCircle[] = [], boxes: PropBox[] = []): void {
    for (const c of circles) {
      const [x, z, r] = c
      this.insertRange(this.circleCells, x, z, r + 0.5, c)
    }
    for (const b of boxes) {
      const [x, z, hx, hz] = b
      const extent = Math.hypot(hx, hz) + 0.5
      this.insertRange(this.boxCells, x, z, extent, b)
    }
  }

  private insertRange<T>(map: Map<string, T[]>, x: number, z: number, pad: number, item: T): void {
    const minCx = Math.floor((x - pad) / CELL_SIZE)
    const maxCx = Math.floor((x + pad) / CELL_SIZE)
    const minCz = Math.floor((z - pad) / CELL_SIZE)
    const maxCz = Math.floor((z + pad) / CELL_SIZE)
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const key = `${cx},${cz}`
        let list = map.get(key)
        if (!list) {
          list = []
          map.set(key, list)
        }
        list.push(item)
      }
    }
  }

  blocked(x: number, z: number, radius = 0.3): boolean {
    const cx = Math.floor(x / CELL_SIZE)
    const cz = Math.floor(z / CELL_SIZE)
    const checkedC = new Set<PropCircle>()
    const checkedB = new Set<PropBox>()

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const key = `${cx + dx},${cz + dz}`
        const circles = this.circleCells.get(key)
        if (circles) {
          for (const c of circles) {
            if (checkedC.has(c)) continue
            checkedC.add(c)
            const [px, pz, pr] = c
            const rr = pr + radius
            const ddx = x - px
            const ddz = z - pz
            if (ddx * ddx + ddz * ddz < rr * rr) return true
          }
        }
        const boxes = this.boxCells.get(key)
        if (boxes) {
          for (const b of boxes) {
            if (checkedB.has(b)) continue
            checkedB.add(b)
            const [bx, bz, halfX, halfZ, yaw] = b
            const vx = x - bx
            const vz = z - bz
            const cos = Math.cos(yaw)
            const sin = Math.sin(yaw)
            // Local X = (cos yaw, -sin yaw), Local Z = (sin yaw, cos yaw)
            const lx = vx * cos - vz * sin
            const lz = vx * sin + vz * cos
            const clampedX = Math.max(-halfX, Math.min(halfX, lx))
            const clampedZ = Math.max(-halfZ, Math.min(halfZ, lz))
            const ex = lx - clampedX
            const ez = lz - clampedZ
            if (ex * ex + ez * ez < radius * radius) return true
          }
        }
      }
    }
    return false
  }
}

export type PropChunk = {
  meshes: THREE.Object3D[]
  cx: number
  cy: number
  cz: number
  radius: number
  drawDistance: number
}

export type NightMatEntry = {
  mat: THREE.MeshStandardMaterial
  maxIntensity: number
}

export type LampPoint = {
  x: number
  y: number
  z: number
  color?: string
}

export type StreetPropsController = {
  colliderHash: PropColliderHash
  setDrawScale(scale: number): void
  addChunks(newChunks: PropChunk[]): void
  addNightMats(mats: NightMatEntry[]): void
  addLampPoints(pts: LampPoint[]): void
  getLampPoints(): LampPoint[]
  setOverrideLampPoints(pts: LampPoint[] | null): void
  setHidden(hidden: boolean): void
  update(
    now: number,
    camX: number,
    camY: number,
    camZ: number,
    heroX: number,
    heroZ: number,
    heroYaw: number,
    quality: Quality,
    nightWeight: number,
    duskWeight: number,
  ): void
}

function smoothstep(x: number, lo: number, hi: number): number {
  const t = Math.max(0, Math.min(1, (x - lo) / (hi - lo)))
  return t * t * (3 - 2 * t)
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

export async function createChunkedInstancedLayer(opts: {
  glbUrl: string
  placementsUrl: string
  scene: THREE.Scene
  onColliders?: (colliders: PropsPlacementsData["colliders"]) => void
  onMaterial?: (mat: THREE.MeshStandardMaterial & { name?: string; userData?: Record<string, unknown> }) => void
  onTypeInstances?: (typeName: string, typeSpec: PropTypeData, activeInstances: PropInstance[]) => void
  drawDistanceTransform?: (typeName: string, dist: number) => number
  excludeInstances?: Set<string> | Promise<Set<string> | null>
}): Promise<{ chunks: PropChunk[]; nightMats: NightMatEntry[] }> {
  const [gltf, data, resolvedExcludes] = await Promise.all([
    loadGameGltf(opts.glbUrl),
    fetch(opts.placementsUrl).then((r) => r.json() as Promise<PropsPlacementsData>),
    opts.excludeInstances instanceof Promise ? opts.excludeInstances : Promise.resolve(opts.excludeInstances ?? null),
  ])

  if (data.colliders) opts.onColliders?.(data.colliders)

  const rootGroup = new THREE.Group()
  const chunks: PropChunk[] = []
  const nightMats: NightMatEntry[] = []
  const seenNight = new Set<THREE.MeshStandardMaterial>()

  const prototypes = new Map<string, THREE.Object3D>()
  for (const child of gltf.scene.children) {
    const nm = (child as unknown as { name?: string }).name
    if (nm) prototypes.set(nm, child)
  }

  const dummy = new THREE.Object3D()

  for (const [typeName, typeSpec] of Object.entries(data.types)) {
    const proto = prototypes.get(typeSpec.node || typeName)
    if (!proto || !typeSpec.instances?.length) continue

    const protoMeshes: THREE.Mesh[] = []
    proto.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        protoMeshes.push(obj)
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
        for (const rawMat of mats) {
          if (!rawMat) continue
          const mat = rawMat as THREE.MeshStandardMaterial & { name?: string; userData?: Record<string, unknown> }
          opts.onMaterial?.(mat)
          if (mat.userData?.nightLights === true && !seenNight.has(mat)) {
            seenNight.add(mat)
            const matName = (mat.name ?? "").toLowerCase()
            const maxIntensity = matName.includes("lantern") ? 1.0 : matName.includes("det_glow") ? 1.4 : 1.6
            nightMats.push({ mat, maxIntensity })
          }
        }
      }
    })
    if (!protoMeshes.length) continue

    const activeInstances = resolvedExcludes?.size
      ? typeSpec.instances.filter(
          ([x, , z]) => !resolvedExcludes.has(`${typeName}|${x.toFixed(2)}|${z.toFixed(2)}`),
        )
      : typeSpec.instances
    if (!activeInstances.length) continue

    opts.onTypeInstances?.(typeName, typeSpec, activeInstances)

    const byChunk = new Map<string, PropInstance[]>()
    for (const inst of activeInstances) {
      const kx = Math.floor(inst[0] / CHUNK_SIZE)
      const kz = Math.floor(inst[2] / CHUNK_SIZE)
      const key = `${kx},${kz}`
      let arr = byChunk.get(key)
      if (!arr) {
        arr = []
        byChunk.set(key, arr)
      }
      arr.push(inst)
    }

    for (const chunkInsts of byChunk.values()) {
      let minX = Infinity
      let minY = Infinity
      let minZ = Infinity
      let maxX = -Infinity
      let maxY = -Infinity
      let maxZ = -Infinity
      for (const [x, y, z] of chunkInsts) {
        if (x < minX) minX = x
        if (y < minY) minY = y
        if (z < minZ) minZ = z
        if (x > maxX) maxX = x
        if (y > maxY) maxY = y
        if (z > maxZ) maxZ = z
      }
      const cx = (minX + maxX) * 0.5
      const cy = (minY + maxY) * 0.5 + 2
      const cz = (minZ + maxZ) * 0.5
      const radius = Math.max(8, Math.hypot(maxX - cx, maxZ - cz) + 8)

      const chunkMeshes: THREE.InstancedMesh[] = []
      for (const srcMesh of protoMeshes) {
        const instMesh = new THREE.InstancedMesh(srcMesh.geometry, srcMesh.material, chunkInsts.length)
        instMesh.castShadow = !!typeSpec.castShadow
        instMesh.receiveShadow = true
        instMesh.frustumCulled = true
        instMesh.matrixAutoUpdate = false

        for (let i = 0; i < chunkInsts.length; i++) {
          const [x, y, z, yaw, scale] = chunkInsts[i]
          dummy.position.set(x, y, z)
          dummy.rotation.set(0, yaw, 0)
          dummy.scale.set(scale, scale, scale)
          dummy.updateMatrix()
          instMesh.setMatrixAt(i, dummy.matrix)
        }
        instMesh.instanceMatrix.needsUpdate = true
        instMesh.computeBoundingSphere()
        rootGroup.add(instMesh)
        chunkMeshes.push(instMesh)
      }

      const rawDist = typeSpec.drawDistance || 150
      chunks.push({
        meshes: chunkMeshes,
        cx,
        cy,
        cz,
        radius,
        drawDistance: opts.drawDistanceTransform ? opts.drawDistanceTransform(typeName, rawDist) : rawDist,
      })
    }
  }

  opts.scene.add(rootGroup)
  return { chunks, nightMats }
}

export async function loadStreetProps(
  scene: THREE.Scene,
  onCollidersReady?: (hash: PropColliderHash) => void,
  excludesPromise?: Promise<{ props: Set<string>; propXZ: Set<string> } | null>,
): Promise<StreetPropsController | null> {
  try {
    let colliderHash = new PropColliderHash()
    const lampPoints: LampPoint[] = []
    let rawColliders: PropsPlacementsData["colliders"] | null = null

    const { chunks, nightMats } = await createChunkedInstancedLayer({
      glbUrl: "/props/props.glb",
      placementsUrl: "/props/props_placements.json",
      scene,
      excludeInstances: excludesPromise ? excludesPromise.then((e) => e?.props ?? null) : undefined,
      onColliders: (c) => {
        rawColliders = c
      },
      onMaterial: (mat) => {
        const matName = (mat.name ?? "").toLowerCase()
        if (matName === "glass") {
          mat.transparent = true
          mat.depthWrite = false
          mat.needsUpdate = true
        }
      },
      onTypeInstances: (typeName, _typeSpec, activeInstances) => {
        if (typeName === "lamp_heritage" || typeName === "lamp_heritage_twin" || typeName === "lamp_cobra") {
          const yOff = typeName === "lamp_cobra" ? 8.2 : 4.5
          for (const [x, y, z] of activeInstances) {
            lampPoints.push({ x, y: y + yOff, z })
          }
        }
      },
      drawDistanceTransform: (typeName, dist) =>
        typeName.startsWith("tree_") || typeName.startsWith("lamp_") ? dist * 0.5 : dist,
    })

    if (rawColliders) {
      const resolvedExcludes = excludesPromise ? await excludesPromise : null
      const propXZ = resolvedExcludes?.propXZ
      const circles = propXZ?.size
        ? (rawColliders as PropsPlacementsData["colliders"]).circles.filter(
            ([x, z]) => !propXZ.has(`${x.toFixed(2)}|${z.toFixed(2)}`),
          )
        : (rawColliders as PropsPlacementsData["colliders"]).circles
      const boxes = propXZ?.size
        ? (rawColliders as PropsPlacementsData["colliders"]).boxes.filter(
            ([x, z]) => !propXZ.has(`${x.toFixed(2)}|${z.toFixed(2)}`),
          )
        : (rawColliders as PropsPlacementsData["colliders"]).boxes
      colliderHash = new PropColliderHash(circles, boxes)
      onCollidersReady?.(colliderHash)
    }

    // Pool of 6 warm shadowless PointLights snapping to nearest lamps ahead of hero
    const pool = Array.from({ length: 6 }, () => {
      const light = new THREE.PointLight("#ffb870", 0, 18, 2)
      light.castShadow = false
      light.visible = false
      scene.add(light)
      return light
    })

    let lastCullAt = -1
    let lastLightsAt = -1
    let drawScale = 1
    let hidden = false
    let overrideLampPoints: LampPoint[] | null = null

    return {
      colliderHash,
      setDrawScale(s: number) {
        drawScale = s
      },
      setHidden(h: boolean) {
        if (hidden !== h) {
          hidden = h
          lastCullAt = -1
        }
      },
      addChunks(newChunks: PropChunk[]) {
        chunks.push(...newChunks)
        lastCullAt = -1
      },
      addNightMats(mats: NightMatEntry[]) {
        nightMats.push(...mats)
      },
      addLampPoints(pts: LampPoint[]) {
        lampPoints.push(...pts)
        lastLightsAt = -1
      },
      getLampPoints() {
        return lampPoints
      },
      setOverrideLampPoints(pts: LampPoint[] | null) {
        overrideLampPoints = pts
        lastLightsAt = -1
      },
      update(now, camX, camY, camZ, heroX, heroZ, heroYaw, quality, nightWeight, duskWeight) {
        // Night emissives
        const k = smoothstep(nightWeight + duskWeight * 0.45, 0.12, 0.88)
        for (const entry of nightMats) {
          entry.mat.emissiveIntensity = lerp(0, entry.maxIntensity, k)
        }

        // Distance culling every 0.25 s
        if (lastCullAt < 0 || now - lastCullAt >= 250) {
          lastCullAt = now
          const qMult = (quality === "low" ? 0.7 : 1.0) * drawScale
          for (const ch of chunks) {
            const limit = ch.drawDistance * qMult + ch.radius
            const dx = ch.cx - camX
            const dy = ch.cy - camY
            const dz = ch.cz - camZ
            const vis = !hidden && dx * dx + dy * dy + dz * dz < limit * limit
            for (const m of ch.meshes) {
              if (m.visible !== vis) m.visible = vis
            }
          }
        }

        // Snap 6 warm PointLights to nearest lamps ahead of hero every 0.5 s
        if (lastLightsAt < 0 || now - lastLightsAt >= 500) {
          lastLightsAt = now
          const activePoints = overrideLampPoints ?? lampPoints
          const lightK = overrideLampPoints ? Math.max(0.55, k) : k
          if (lightK <= 0.02 || !activePoints.length) {
            for (const l of pool) {
              l.visible = false
              l.intensity = 0
            }
          } else {
            const fwdX = Math.sin(heroYaw)
            const fwdZ = Math.cos(heroYaw)
            const candidates: { pt: LampPoint; d2: number }[] = []
            for (const pt of activePoints) {
              const dx = pt.x - heroX
              const dz = pt.z - heroZ
              const d2 = dx * dx + dz * dz
              if (d2 > 3600) continue
              if (!overrideLampPoints) {
                const dot = dx * fwdX + dz * fwdZ
                if (dot < -2) continue
              }
              candidates.push({ pt, d2 })
            }
            candidates.sort((a, b) => a.d2 - b.d2)
            const intensity = lerp(0, overrideLampPoints ? 6.5 : 9.5, lightK)
            for (let i = 0; i < pool.length; i++) {
              const light = pool[i]
              const pick = candidates[i]
              if (!pick) {
                light.visible = false
                light.intensity = 0
              } else {
                light.visible = true
                light.intensity = intensity
                light.color.set(pick.pt.color ?? "#ffb870")
                light.position.set(pick.pt.x, pick.pt.y, pick.pt.z)
              }
            }
          }
        }
      },
    }
  } catch (err) {
    console.warn("Failed to load street props:", err)
    return null
  }
}
