import * as THREE from "three"
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js"
import { outfitById } from "../content/config"
import type { CharacterSelection } from "../content/characters"
import { attachAvatarAccessories } from "./avatarFactory"
import { dogGaitForSpeed, heroTimeScaleForSpeed } from "../game/controls"
import { prepareCityMaterials, type WetGroundEntry } from "./atmosphere"
import { loadBuildingDetails } from "./buildingDetails"
import { buildBusPackExcludes, fetchBusPackManifest, loadBusPack } from "./busPack"
import { setBusPackEnabled } from "./busPackGeometry"
import { cullDragonAlley } from "./cullDragonAlley.js"
import { cullReplacedBuildings } from "./cullReplacedBuildings.js"
import {
  buildDragonAlleyExcludes,
  fetchDragonAlleyManifest,
  loadDragonAlley,
  type DragonAlleyController,
} from "./dragonAlley"
import { buildHomeDetailExcludes, fetchHomeMeta, loadHomeLayer, type HomeInteriorController } from "./home"
import {
  fetchInteriorsAManifest,
  RoomInteriorController as BatchARoomController,
  type InteriorARoomKey,
} from "./interiorsBatchA"
import {
  createRoomControllers,
  fetchInteriorsManifest,
  type RoomInteriorController as BatchBRoomController,
} from "./interiorRooms"
import { fetchLandmarksMeta, loadLandmarks } from "./landmarks"
import { buildLandmarksV2Excludes, fetchLandmarksV2Manifest, loadLandmarksV2 } from "./landmarksV2"
import { downscaleTexture, isPhoneDevice, loadGameGltf, releaseTexture, worldTextureCap } from "./memory"
import { loadStreetProps, type PropBox, type PropCircle, type PropColliderHash, type StreetPropsController } from "./streetProps"
import { createDouglasSidewalks } from "./douglasSidewalks"
import { CARILLON_DETAIL_EXCLUDES, cullCarillonBuilding, loadCarillonTower } from "./carillonTower"
import { cullThriftShopBuilding, loadThriftShop, THRIFT_DETAIL_EXCLUDES } from "./thriftShop"
import { createEmpressHotel, cullEmpressBuilding, cullEmpressRoofs } from "./empressHotel"
import { createBlueBridge, cullBlueBridgeBuildings } from "./blueBridge"
import type { Scenery } from "./scenery"
import { createFoodCourt } from "./foodCourt"
import { buildProceduralHeroClips } from "./heroAnims"
import {
  VictoriaWorld,
  createBusStopMarker,
  createDouglasBusController,
  createFanTanPlaceholder,
  createLandmarkLabels,
  createMissingBuildingBases,
  type BusController,
  type BusState,
  type VictoriaMapData,
} from "./victoriaMap"

export type HeroAnimState = "idle" | "walk" | "run" | "sit"

export type RiggedHero = {
  model: THREE.Group
  mixer: THREE.AnimationMixer
  animations: THREE.AnimationClip[]
  updateMotion(speedNorm: number, atSeat: boolean, dt: number): void
  setOutfit?(outfitId: string): void
  applyCharacter?(selection: CharacterSelection): void
}

/** Loads a Mixamo-rigged character GLB (default `/models/hero_animated.glb`, 1.6m, +Z forward) and drives its AnimationMixer. */
export async function loadHeroModel(modelUrl = "/models/hero_animated.glb"): Promise<RiggedHero | null> {
  try {
    const gltf = await loadGameGltf(modelUrl)
    const model = gltf.scene
    model.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true
        obj.receiveShadow = true
        obj.frustumCulled = false
      }
    })
    const mixer = new THREE.AnimationMixer(model)
    const clips = Object.fromEntries(gltf.animations.map((c) => [c.name, c]))
    const procedural = buildProceduralHeroClips(model)
    const walkClip = clips.walk ?? gltf.animations[0]
    const walk = walkClip ? mixer.clipAction(walkClip) : null
    const idleClip = clips.idle ?? (procedural.idle.tracks.length ? procedural.idle : null)
    const idle = idleClip ? mixer.clipAction(idleClip) : null
    const run = clips.run ? mixer.clipAction(clips.run) : null
    const sitClip = clips.sit ?? (procedural.sit.tracks.length ? procedural.sit : null)
    const sit = sitClip ? mixer.clipAction(sitClip) : null
    walk?.setLoop(THREE.LoopRepeat, Infinity)
    idle?.setLoop(THREE.LoopRepeat, Infinity)
    run?.setLoop(THREE.LoopRepeat, Infinity)
    sit?.setLoop(THREE.LoopRepeat, Infinity)

    let active: THREE.AnimationAction | null = null
    let currentState: HeroAnimState = "idle"
    let walkWeight = 0
    if (idle) {
      idle.play()
      active = idle
    } else if (walk) {
      walk.enabled = true
      walk.play()
      walk.setEffectiveWeight(0)
      walk.paused = true
      walk.time = 0
      active = walk
    }

    const crossfadeTo = (next: THREE.AnimationAction | null, state: HeroAnimState) => {
      if (!next || state === currentState) return
      next.enabled = true
      next.paused = false
      next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play()
      if (active && active !== next) active.crossFadeTo(next, 0.2, false)
      active = next
      currentState = state
    }

    const accessories = attachAvatarAccessories(model)

    return {
      model,
      mixer,
      animations: gltf.animations,
      setOutfit(outfitId: string) {
        const outfit = outfitById(outfitId)
        const tint = outfit.scarf ?? (outfit.id !== "casual" ? outfit.shirt : null)
        accessories.setScarfTint(tint)
      },
      applyCharacter(selection: CharacterSelection) {
        accessories.apply(selection)
      },
      updateMotion(speedMps, atSeat, dt) {
        if (atSeat && sit) {
          crossfadeTo(sit, "sit")
        } else if (speedMps < 0.12) {
          if (idle) {
            crossfadeTo(idle, "idle")
          } else if (walk) {
            currentState = "idle"
            walkWeight = Math.max(0, walkWeight - dt / 0.2)
            walk.enabled = true
            walk.setEffectiveWeight(walkWeight)
            if (walkWeight <= 0) {
              walk.paused = true
              walk.time = 0
            }
          }
        } else if (speedMps >= 5.2 && run) {
          crossfadeTo(run, "run")
          run.setEffectiveTimeScale(heroTimeScaleForSpeed(speedMps, 5.2))
        } else if (walk) {
          if (idle || sit) {
            crossfadeTo(walk, "walk")
          } else {
            currentState = "walk"
            walkWeight = Math.min(1, walkWeight + dt / 0.15)
            walk.enabled = true
            walk.paused = false
            walk.setEffectiveWeight(walkWeight)
          }
          walk.setEffectiveTimeScale(heroTimeScaleForSpeed(speedMps))
        }
        mixer.update(dt)
      },
    }
  } catch {
    return null
  }
}

export type RiggedDog = {
  model: THREE.Group
  mixer: THREE.AnimationMixer
  updateMotion(speedMps: number, dt: number, showFur?: boolean, forceSit?: boolean): void
}

function createFurNoiseTexture(): THREE.DataTexture {
  const size = 256
  const cell = 4
  const grid = size / cell
  const tuftHeight = new Float32Array(grid * grid)
  const tuftLength = new Float32Array(grid * grid)
  for (let i = 0; i < grid * grid; i++) {
    tuftHeight[i] = Math.random()
    tuftLength[i] = Math.random()
  }
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    const gy = Math.floor(y / cell)
    for (let x = 0; x < size; x++) {
      const gx = Math.floor(x / cell)
      const gi = gy * grid + gx
      const jitter = (Math.random() - 0.5) * 0.16
      const r = Math.min(255, Math.max(0, Math.round((tuftHeight[gi] + jitter) * 255)))
      const g = Math.min(255, Math.max(0, Math.round(tuftLength[gi] * 255)))
      const o = (y * size + x) * 4
      data[o] = r
      data[o + 1] = g
      data[o + 2] = r
      data[o + 3] = 255
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.NearestFilter
  tex.minFilter = THREE.NearestFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  return tex
}

/** Loads `/models/dog_animated.glb` (0.61m, +Z forward), adds 12 shell-fur layers, and drives its AnimationMixer. */
export async function loadDogModel(): Promise<RiggedDog | null> {
  try {
    const gltf = await loadGameGltf("/models/dog_animated.glb?v=2")
    const model = gltf.scene
    let baseMesh: THREE.SkinnedMesh | null = null
    model.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true
        obj.receiveShadow = true
        obj.frustumCulled = false
        if (!baseMesh && "skeleton" in obj) baseMesh = obj as THREE.SkinnedMesh
      }
    })

    const shells: THREE.SkinnedMesh[] = []
    const headWorldPos = new THREE.Vector3()
    let headBone: { getWorldPosition(target: THREE.Vector3): THREE.Vector3 } | null = null
    if (baseMesh) {
      const mesh = baseMesh as THREE.SkinnedMesh
      const baseMat = mesh.material as THREE.MeshPhysicalMaterial
      if (baseMat.specularColor) {
        baseMat.specularColor.setRGB(
          Math.min(1, baseMat.specularColor.r),
          Math.min(1, baseMat.specularColor.g),
          Math.min(1, baseMat.specularColor.b),
        )
      }
      if (typeof baseMat.specularIntensity === "number") {
        baseMat.specularIntensity = Math.min(1, baseMat.specularIntensity)
      }
      const layers = isPhoneDevice() ? 0 : 12
      const furNoiseTex = layers > 0 ? createFurNoiseTexture() : null
      headBone = mesh.skeleton.bones.find((b) => b.name === "head") ?? null
      const parent = mesh.parent ?? model
      for (let i = 1; i <= layers; i++) {
        const frac = i / layers
        const offset = frac * 0.018
        const shellMat = baseMat.clone()
        shellMat.transparent = false
        shellMat.depthWrite = true
        shellMat.alphaTest = 0
        shellMat.customProgramCacheKey = () => "dog-fur-shell-v2"
        shellMat.onBeforeCompile = (shader) => {
          shader.uniforms.uShellOffset = { value: offset }
          shader.uniforms.uShellFrac = { value: frac }
          shader.uniforms.uFurNoise = { value: furNoiseTex }
          shader.uniforms.uHeadBonePos = { value: headWorldPos }
          shader.vertexShader = shader.vertexShader
            .replace(
              "void main() {",
              `uniform float uShellOffset;
uniform float uShellFrac;
uniform vec3 uHeadBonePos;
varying float vFurMask;
void main() {`,
            )
            .replace(
              "#include <skinning_vertex>",
              `#include <skinning_vertex>
float furMask = 1.0;
// 18 mm on head, beard, and legs; ~12 mm on the back/torso (0.67 * 18 mm)
if (position.y > 0.24 && position.z < 0.25) {
  furMask *= 0.67;
}
float noseDist = length(position - vec3(0.0, 0.462, 0.478));
furMask *= smoothstep(0.022, 0.042, noseDist);
float eyeDistL = length(position - vec3(0.036, 0.505, 0.415));
float eyeDistR = length(position - vec3(-0.036, 0.505, 0.415));
furMask *= smoothstep(0.016, 0.030, min(eyeDistL, eyeDistR));
furMask *= mix(0.15, 1.0, smoothstep(0.012, 0.055, position.y));
if (abs(position.x) > 0.055 && position.y > 0.45 && position.z > 0.22 && position.z < 0.39 && normal.y < -0.1) {
  furMask *= 0.25;
}
vec3 worldPt = (modelMatrix * vec4(transformed, 1.0)).xyz;
float headDist = length(worldPt - uHeadBonePos);
float isBeard = step(0.37, position.z) * (1.0 - step(0.45, position.y));
float isBrow = step(0.36, position.z) * step(0.505, position.y) * (1.0 - step(0.565, position.y)) * step(0.014, abs(position.x));
if (headDist < 0.16 && position.z > 0.34 && isBeard < 0.5 && isBrow < 0.5) {
  furMask *= 0.45;
}
vFurMask = furMask;
transformed += objectNormal * (uShellOffset * furMask);
transformed.y -= pow(uShellFrac, 2.0) * 0.003 * furMask;`,
            )
          shader.fragmentShader = shader.fragmentShader
            .replace(
              "void main() {",
              `uniform float uShellFrac;
uniform sampler2D uFurNoise;
varying float vFurMask;
void main() {`,
            )
            .replace(
              "#include <map_fragment>",
              `#include <map_fragment>
vec2 furSample = texture2D(uFurNoise, vMapUv * 18.0).rg;
float furNoise = furSample.r;
float tuftLen = mix(0.6, 1.4, furSample.g);
float effectiveMask = min(1.0, vFurMask * tuftLen);
if (vFurMask < 0.02 || furNoise < (uShellFrac / max(effectiveMask, 0.001))) discard;
diffuseColor.rgb *= mix(0.6, 1.0, uShellFrac);`,
            )
            .replace(
              "#include <opaque_fragment>",
              `float furRim = pow(1.0 - saturate(dot(normalize(normal), normalize(vViewPosition))), 2.5);
vec3 tipBoost = diffuseColor.rgb * (furRim * 0.15 * uShellFrac);
outgoingLight = min(outgoingLight + tipBoost, outgoingLight * 1.15);
#include <opaque_fragment>`,
            )
        }
        const shell = new THREE.SkinnedMesh(mesh.geometry, shellMat)
        shell.bind(mesh.skeleton, mesh.bindMatrix)
        shell.frustumCulled = false
        shell.castShadow = false
        shell.receiveShadow = true
        parent.add(shell)
        shells.push(shell)
      }
    }

    const mixer = new THREE.AnimationMixer(model)
    const clips = Object.fromEntries(gltf.animations.map((c) => [c.name, c]))
    const idle = clips.idle ? mixer.clipAction(clips.idle) : null
    const walk = clips.walk ? mixer.clipAction(clips.walk) : null
    const trot = clips.trot ? mixer.clipAction(clips.trot) : null
    const run = clips.run ? mixer.clipAction(clips.run) : null
    const sit = clips.sit ? mixer.clipAction(clips.sit) : null
    const sitDown = clips.sit_down ? mixer.clipAction(clips.sit_down) : null
    idle?.setLoop(THREE.LoopRepeat, Infinity)
    walk?.setLoop(THREE.LoopRepeat, Infinity)
    trot?.setLoop(THREE.LoopRepeat, Infinity)
    run?.setLoop(THREE.LoopRepeat, Infinity)
    sit?.setLoop(THREE.LoopRepeat, Infinity)
    if (sitDown) {
      sitDown.setLoop(THREE.LoopOnce, 1)
      sitDown.clampWhenFinished = true
    }

    let active: THREE.AnimationAction | null = null
    let currentState: "idle" | "walk" | "trot" | "run" | "sit_down" | "sit" = "idle"
    let stillTime = 0
    let lookClock = 0
    if (idle) {
      idle.play()
      active = idle
    } else if (walk) {
      walk.play()
      active = walk
      currentState = "walk"
    }

    const crossfadeTo = (
      next: THREE.AnimationAction | null,
      state: "idle" | "walk" | "trot" | "run" | "sit_down" | "sit",
      fade = 0.2,
    ) => {
      if (!next || state === currentState) return
      next.enabled = true
      next.paused = false
      next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play()
      if (active && active !== next) active.crossFadeTo(next, fade, true)
      active = next
      currentState = state
    }

    return {
      model,
      mixer,
      updateMotion(speedMps, dt, showFur = true, forceSit = false) {
        lookClock += dt
        if (forceSit || speedMps < 0.15) {
          stillTime += dt
          const shouldSit = forceSit || stillTime >= 3.0
          if (currentState === "sit_down" && sitDown) {
            const dur = sitDown.getClip().duration
            if (sit && dur > 0 && sitDown.time >= dur - 0.02) {
              crossfadeTo(sit, "sit", 0.2)
            }
          } else if (currentState !== "sit") {
            if (shouldSit && sitDown) {
              crossfadeTo(sitDown, "sit_down", 0.2)
            } else if (shouldSit && sit) {
              crossfadeTo(sit, "sit", 0.2)
            } else {
              crossfadeTo(idle, "idle", 0.2)
            }
          }
        } else {
          stillTime = 0
          const fromSit = currentState === "sit" || currentState === "sit_down"
          const pick = dogGaitForSpeed(speedMps, !!trot, !!run)
          if (pick.clip === "run" && run) {
            crossfadeTo(run, "run", fromSit ? 0.25 : 0.2)
            run.setEffectiveTimeScale(pick.timeScale)
          } else if (pick.clip === "trot" && trot) {
            crossfadeTo(trot, "trot", fromSit ? 0.25 : 0.2)
            trot.setEffectiveTimeScale(pick.timeScale)
          } else if (walk) {
            crossfadeTo(walk, "walk", fromSit ? 0.25 : 0.2)
            walk.setEffectiveTimeScale(pick.timeScale)
          } else if (fromSit && idle) {
            crossfadeTo(idle, "idle", 0.3)
          }
        }
        mixer.update(dt)
        if (headBone && currentState === "sit") {
          const glance = Math.max(0, Math.sin(lookClock * 0.85))
          ;(headBone as unknown as { rotation: { x: number } }).rotation.x = -0.25 * glance
        }
        if (showFur && headBone) headBone.getWorldPosition(headWorldPos)
        for (const shell of shells) {
          if (shell.visible !== showFur) shell.visible = showFur
        }
      },
    }
  } catch {
    return null
  }
}

type PbrEntry = {
  diff: THREE.CanvasTexture
  nor: THREE.CanvasTexture | null
  rough: THREE.CanvasTexture | null
  ao: THREE.CanvasTexture | null
}

function configureRepeat(tex: THREE.CanvasTexture, srgb: boolean): THREE.CanvasTexture {
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.anisotropy = 8
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  tex.needsUpdate = true
  return tex
}

function deriveAoTexture(diff: THREE.CanvasTexture): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null
  const img = (diff as unknown as { image?: HTMLImageElement | HTMLCanvasElement }).image
  if (!img || !("width" in img) || !img.width) return null
  const w = Math.min(256, img.width)
  const h = Math.min(256, img.height)
  const canvas = document.createElement("canvas")
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext("2d")
  if (!ctx) return null
  ctx.drawImage(img as CanvasImageSource, 0, 0, w, h)
  const data = ctx.getImageData(0, 0, w, h)
  const px = data.data
  for (let i = 0; i < px.length; i += 4) {
    const lum = (px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114) / 255
    const ao = Math.round(Math.min(255, Math.max(95, 110 + lum * 145)))
    px[i] = ao
    px[i + 1] = ao
    px[i + 2] = ao
  }
  ctx.putImageData(data, 0, 0)
  return configureRepeat(new THREE.CanvasTexture(canvas), false)
}

export type WorldAssetHandle = {
  victoriaWorld: VictoriaWorld
  wetGroundEntries: WetGroundEntry[]
  getStreetProps(): StreetPropsController | null
  getHomeInterior(): HomeInteriorController | null
  getDragonAlley(): DragonAlleyController | null
  getInteriorsARooms(): BatchARoomController[]
  whenInteriorsAReady(): Promise<BatchARoomController[]>
  getInteriorsBRooms(): BatchBRoomController[]
  whenInteriorsBReady(): Promise<BatchBRoomController[]>
  updateBus(dt: number): void
  getBusState(): BusState | null
  getBusDoorPos(out: THREE.Vector3): THREE.Vector3 | null
  getBusSeatPose(): ReturnType<BusController["getSeatWorldPose"]> | null
  boardBusRide(onArrive: (arrivedLeg: "north" | "south") => void): boolean
  snapBusToStart(): void
  snapBusToStop(leg: "north" | "south"): void
}

/**
 * Asynchronously loads the real downtown Victoria GLB, map_data.json,
 * Douglas St bus, and external HDRI sky lighting from `/public`.
 */
export function loadWorldAssets(opts: {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  scenery: Scenery
  onMapDataLoaded?: (data: VictoriaMapData) => void
  onBusLoaded?: (bus: THREE.Group) => void
  onCityLoaded?: () => void
}): WorldAssetHandle {
  const { renderer, scene, scenery } = opts
  scenery.group.add(createFoodCourt())
  const victoriaWorld = new VictoriaWorld()
  const wetGroundEntries: WetGroundEntry[] = []
  let busController: BusController | null = null
  let busObj: THREE.Group | null = null
  let loadedMapData: VictoriaMapData | null = null
  let streetProps: StreetPropsController | null = null
  const pendingPropsAttach: ((ctrl: StreetPropsController) => void)[] = []
  let propsColliderHash: PropColliderHash | null = null
  let pendingLandmarkColliders: { circles: PropCircle[]; boxes: PropBox[] } | null = null

  const searchParams = typeof location !== "undefined" ? new URLSearchParams(location.search) : null
  const skipDetails = searchParams?.get("details") === "0"
  const skipLandmarks = searchParams?.get("landmarks") === "0"
  const skipLandmarksV2 = searchParams?.get("landmarks_v2") === "0"
  const skipDragonAlley = searchParams?.get("dragon_alley") === "0"
  const skipInteriorsA = searchParams?.get("interiors_a") === "0"
  const skipInteriorsB = searchParams?.get("interiors_b") === "0"
  const skipBusPack = searchParams?.get("bus_pack") === "0"
  setBusPackEnabled(!skipBusPack)
  const landmarksMetaPromise = !skipLandmarks ? fetchLandmarksMeta() : null
  const landmarksV2ManifestPromise = !skipLandmarksV2 ? fetchLandmarksV2Manifest() : null
  const busPackManifestPromise = !skipBusPack ? fetchBusPackManifest() : null
  const dragonAlleyManifestPromise = !skipDragonAlley ? fetchDragonAlleyManifest() : null
  const homeMetaPromise = fetchHomeMeta()
  let homeInterior: HomeInteriorController | null = null
  let dragonAlley: DragonAlleyController | null = null
  const interiorsARooms: BatchARoomController[] = []
  const interiorsAReadyPromise: Promise<BatchARoomController[]> = !skipInteriorsA
    ? fetchInteriorsAManifest().then((manifest) => {
        if (!manifest) return []
        for (const key of ["pace", "claremont", "ballet"] as InteriorARoomKey[]) {
          const spec = manifest.rooms?.[key]
          if (spec) interiorsARooms.push(new BatchARoomController(key, spec, scene))
        }
        return interiorsARooms
      })
    : Promise.resolve([])
  const interiorsBRooms: BatchBRoomController[] = []
  const interiorsBReadyPromise: Promise<BatchBRoomController[]> = !skipInteriorsB
    ? fetchInteriorsManifest("b").then((manifest) => {
        if (!manifest) return []
        const ctrls = createRoomControllers(manifest, "b")
        for (const c of ctrls) {
          scene.add(c.group)
          interiorsBRooms.push(c)
        }
        return interiorsBRooms
      })
    : Promise.resolve([])

  const lv2ExcludesPromise = landmarksV2ManifestPromise
    ? landmarksV2ManifestPromise.then((m) => buildLandmarksV2Excludes(m))
    : Promise.resolve(null)
  const busPackExcludesPromise = busPackManifestPromise
    ? busPackManifestPromise.then((m) => buildBusPackExcludes(m))
    : Promise.resolve(null)
  const daExcludesPromise = dragonAlleyManifestPromise
    ? dragonAlleyManifestPromise.then((m) => buildDragonAlleyExcludes(m))
    : Promise.resolve(null)

  const propExcludesPromise = Promise.all([
    landmarksMetaPromise ?? Promise.resolve(null),
    lv2ExcludesPromise,
    daExcludesPromise,
    busPackExcludesPromise,
  ]).then(([lm, lv2, da, bp]) => {
    const props = new Set<string>()
    const propXZ = new Set<string>()
    if (lm) {
      for (const k of lm.excludes.props) props.add(k)
      for (const k of lm.excludes.propXZ) propXZ.add(k)
    }
    if (lv2) {
      for (const k of lv2.props) props.add(k)
      for (const k of lv2.propXZ) propXZ.add(k)
    }
    if (da) {
      for (const k of da.props) props.add(k)
      for (const k of da.propXZ) propXZ.add(k)
    }
    if (bp) {
      for (const k of bp.props) props.add(k)
      for (const k of bp.propXZ) propXZ.add(k)
    }
    return { props, propXZ }
  })

  const detailExcludesPromise = Promise.all([
    landmarksMetaPromise ?? Promise.resolve(null),
    homeMetaPromise,
    lv2ExcludesPromise,
    daExcludesPromise,
    busPackExcludesPromise,
  ]).then(([lm, hm, lv2, da, bp]) => {
    const merged = new Set<string>()
    if (lm?.excludes.details) {
      for (const k of lm.excludes.details) merged.add(k)
    }
    for (const k of buildHomeDetailExcludes(hm)) merged.add(k)
    if (lv2) {
      for (const k of lv2.details) merged.add(k)
    }
    if (da) {
      for (const k of da.details) merged.add(k)
    }
    if (bp) {
      for (const k of bp.details) merged.add(k)
    }
    for (const k of THRIFT_DETAIL_EXCLUDES) merged.add(k)
    for (const k of CARILLON_DETAIL_EXCLUDES) merged.add(k)
    return merged
  })

  void loadStreetProps(
    scene,
    (hash) => {
      propsColliderHash = hash
      if (pendingLandmarkColliders) {
        hash.add(pendingLandmarkColliders.circles, pendingLandmarkColliders.boxes)
        pendingLandmarkColliders = null
      }
      victoriaWorld.setPropColliders(hash)
    },
    propExcludesPromise,
  ).then((ctrl) => {
    streetProps = ctrl
    if (ctrl && pendingPropsAttach.length) {
      for (const fn of pendingPropsAttach) fn(ctrl)
      pendingPropsAttach.length = 0
    }
  })

  if (!skipDetails) {
    void loadBuildingDetails({
      scene,
      cityGroup: scenery.group,
      windowMats: scenery.windows,
      propsCtrl: streetProps,
      onWindowsUpdated: opts.onCityLoaded,
      excludeInstances: detailExcludesPromise,
      onDetailsLoaded: (attach) => {
        if (streetProps) attach(streetProps)
        else pendingPropsAttach.push(attach)
      },
      onRoofsLoaded: (roofs) => {
        const removed = cullEmpressRoofs(roofs)
        console.info(`cullEmpressRoofs: removed ${removed} triangles`)
      },
    })
  }

  if (!skipLandmarks) {
    const empress = createEmpressHotel()
    scenery.group.add(empress.group)
    for (const wm of empress.windowMats) {
      if (!scenery.windows.includes(wm)) scenery.windows.push(wm)
    }
    const attachEmpress = (ctrl: StreetPropsController) => {
      ctrl.addNightMats(empress.nightMats)
      ctrl.addLampPoints(empress.lampPoints)
    }
    if (streetProps) attachEmpress(streetProps)
    else pendingPropsAttach.push(attachEmpress)

    const blueBridge = createBlueBridge()
    scenery.group.add(blueBridge.group)
    const attachBlueBridge = (ctrl: StreetPropsController) => {
      ctrl.addNightMats(blueBridge.nightMats)
      ctrl.addLampPoints(blueBridge.lampPoints)
    }
    if (streetProps) attachBlueBridge(streetProps)
    else pendingPropsAttach.push(attachBlueBridge)
  }

  loadThriftShop({
    cityGroup: scenery.group,
    windowMats: scenery.windows,
    signMats: scenery.signs,
    onWindowsUpdated: opts.onCityLoaded,
    onPropsAttach: (attach) => {
      if (streetProps) attach(streetProps)
      else pendingPropsAttach.push(attach)
    },
  })

  loadCarillonTower({
    cityGroup: scenery.group,
    windowMats: scenery.windows,
    onWindowsUpdated: opts.onCityLoaded,
    onPropsAttach: (attach) => {
      if (streetProps) attach(streetProps)
      else pendingPropsAttach.push(attach)
    },
  })

  if (landmarksMetaPromise) {
    void loadLandmarks({
      cityGroup: scenery.group,
      victoriaWorld,
      windowMats: scenery.windows,
      metaPromise: landmarksMetaPromise,
      onWindowsUpdated: opts.onCityLoaded,
      onPropsAttach: (attach) => {
        if (streetProps) attach(streetProps)
        else pendingPropsAttach.push(attach)
      },
      onCollidersReady: (circles, boxes) => {
        if (propsColliderHash) propsColliderHash.add(circles, boxes)
        else pendingLandmarkColliders = { circles, boxes }
      },
    })
  }

  if (landmarksV2ManifestPromise) {
    void loadLandmarksV2({
      cityGroup: scenery.group,
      windowMats: scenery.windows,
      manifestPromise: landmarksV2ManifestPromise,
      hideNodes: skipDragonAlley ? [] : ["harts_block"],
      onWindowsUpdated: opts.onCityLoaded,
      onPropsAttach: (attach) => {
        if (streetProps) attach(streetProps)
        else pendingPropsAttach.push(attach)
      },
      onCollidersReady: (circles, boxes) => {
        if (propsColliderHash) propsColliderHash.add(circles, boxes)
        else {
          const prev = pendingLandmarkColliders ?? { circles: [], boxes: [] }
          prev.circles.push(...circles)
          prev.boxes.push(...boxes)
          pendingLandmarkColliders = prev
        }
      },
    })
  }

  if (dragonAlleyManifestPromise) {
    void loadDragonAlley({
      scene,
      cityGroup: scenery.group,
      victoriaWorld,
      windowMats: scenery.windows,
      manifestPromise: dragonAlleyManifestPromise,
      onWindowsUpdated: opts.onCityLoaded,
      onPropsAttach: (attach) => {
        if (streetProps) attach(streetProps)
        else pendingPropsAttach.push(attach)
      },
      onCollidersReady: (circles, boxes) => {
        if (propsColliderHash) propsColliderHash.add(circles, boxes)
        else {
          const prev = pendingLandmarkColliders ?? { circles: [], boxes: [] }
          prev.circles.push(...circles)
          prev.boxes.push(...boxes)
          pendingLandmarkColliders = prev
        }
      },
    }).then((ctrl) => {
      dragonAlley = ctrl
    })
  }

  if (!skipBusPack && busPackManifestPromise) {
    void loadBusPack({
      cityGroup: scenery.group,
      manifestPromise: busPackManifestPromise,
      onPropsAttach: (attach) => {
        if (streetProps) attach(streetProps)
        else pendingPropsAttach.push(attach)
      },
      onCollidersReady: (circles, boxes) => {
        if (propsColliderHash) propsColliderHash.add(circles, boxes)
        else {
          const prev = pendingLandmarkColliders ?? { circles: [], boxes: [] }
          prev.circles.push(...circles)
          prev.boxes.push(...boxes)
          pendingLandmarkColliders = prev
        }
      },
    })
  }

  void loadHomeLayer({
    scene,
    cityGroup: scenery.group,
    victoriaWorld,
    windowMats: scenery.windows,
    metaPromise: homeMetaPromise,
    onWindowsUpdated: opts.onCityLoaded,
    onPropsAttach: (attach) => {
      if (streetProps) attach(streetProps)
      else pendingPropsAttach.push(attach)
    },
    onCollidersReady: (boxes) => {
      if (propsColliderHash) propsColliderHash.add([], boxes)
      else {
        const prev = pendingLandmarkColliders ?? { circles: [], boxes: [] }
        prev.boxes.push(...boxes)
        pendingLandmarkColliders = prev
      }
    },
  }).then((ctrl) => {
    homeInterior = ctrl
  })

  const tryInitBus = () => {
    if (busObj && loadedMapData && !busController) {
      busController = createDouglasBusController(busObj, loadedMapData.bus_paths)
      scenery.group.add(busObj)
    }
  }

  void loadGameGltf("/map/victoria_downtown_merged.glb")
    .then(async (gltf) => {
      const root = gltf.scene
      if (landmarksV2ManifestPromise) {
        const manifest = await landmarksV2ManifestPromise
        if (manifest?.cull) {
          const removed = cullReplacedBuildings(root, manifest.cull)
          console.info(`cullReplacedBuildings: removed ${removed} triangles`)
        }
      }
      if (dragonAlleyManifestPromise) {
        const daManifest = await dragonAlleyManifestPromise
        if (daManifest?.cull) {
          const removed = cullDragonAlley(root, daManifest.cull)
          console.info(`cullDragonAlley: removed ${removed} triangles`)
        }
      }
      const thriftRemoved = cullThriftShopBuilding(root)
      console.info(`cullThriftShopBuilding: removed ${thriftRemoved} triangles`)
      const carillonRemoved = cullCarillonBuilding(root)
      console.info(`cullCarillonBuilding: removed ${carillonRemoved} triangles`)
      if (!skipLandmarks) {
        const empressRemoved = cullEmpressBuilding(root)
        console.info(`cullEmpressBuilding: removed ${empressRemoved} triangles`)
        const bridgeRemoved = cullBlueBridgeBuildings(root)
        console.info(`cullBlueBridgeBuildings: removed ${bridgeRemoved} triangles`)
      }
      const maxAniso = Math.min(8, renderer.capabilities?.getMaxAnisotropy?.() ?? 8)
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          let isGround = false
          let p: THREE.Object3D | null = obj
          while (p) {
            const pName = (p as { name?: string }).name
            if (pName === "roads" || pName === "sidewalks" || pName === "water") {
              isGround = true
              break
            }
            p = p.parent
          }
          obj.castShadow = !isGround
          obj.receiveShadow = true
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
          for (const mat of mats) {
            if (!mat) continue
            const std = mat as THREE.MeshStandardMaterial & { userData?: Record<string, unknown> }
            for (const tex of [std.map, std.normalMap, std.roughnessMap, std.emissiveMap]) {
              if (tex) {
                tex.anisotropy = maxAniso
                tex.needsUpdate = true
              }
            }
            if (std.userData?.nightWindows === true && !scenery.windows.includes(std)) {
              std.emissive.setRGB(1, 1, 1)
              std.emissiveIntensity = 0.04
              scenery.windows.push(std)
            }
          }
        }
      })
      prepareCityMaterials(root, wetGroundEntries, scenery.glows)
      victoriaWorld.setGlbRoot(root)
      scenery.group.add(root)
      opts.onCityLoaded?.()
    })
    .catch((err) => {
      console.error("Failed to load victoria_downtown_merged.glb", err)
    })

  void fetch("/map/map_data.json")
    .then((res) => res.json() as Promise<VictoriaMapData>)
    .then((data) => {
      loadedMapData = data
      victoriaWorld.setMapData(data)
      scenery.group.add(createMissingBuildingBases(data.buildings ?? []))
      const douglasSw = createDouglasSidewalks(data.streets ?? [])
      if (douglasSw.spanCount > 0) {
        scenery.group.add(douglasSw.group)
        for (const m of douglasSw.walkMeshes) victoriaWorld.addWalkMesh(m)
      }
      if (searchParams?.get("labels") === "1") {
        scenery.group.add(createLandmarkLabels(data.landmarks))
        if (skipLandmarks) scenery.group.add(createFanTanPlaceholder(data.spawn_points))
      }
      const douglasStop = data.spawn_points.find((s) => s.id === "bus_stop_douglas_northbound")
      if (douglasStop) {
        scenery.group.add(createBusStopMarker(douglasStop.pos))
      }
      const uptownStop = data.spawn_points.find((s) => s.id === "uptown_bus_stop_northbound")
      if (uptownStop) {
        scenery.group.add(createBusStopMarker(uptownStop.pos))
      }
      opts.onMapDataLoaded?.(data)
      tryInitBus()
    })
    .catch((err) => {
      console.error("Failed to load map_data.json", err)
    })

  void loadGameGltf("/models/bus.glb")
    .then((gltf) => {
      const bus = gltf.scene
      bus.traverse((obj) => {
        if ("name" in obj && typeof (obj as { name?: string }).name === "string" && (obj as { name: string }).name.startsWith("wheel_")) {
          obj.position.x += Math.sign(obj.position.x) * 0.05
        }
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = true
          obj.receiveShadow = true
          obj.frustumCulled = false
          const mat = obj.material as THREE.MeshStandardMaterial
          if (mat?.name === "bus_tyre") {
            mat.color.set("#2f3338")
            mat.roughness = 0.75
            mat.side = THREE.DoubleSide
            mat.needsUpdate = true
          }
        }
      })
      busObj = bus
      opts.onBusLoaded?.(bus)
      tryInitBus()
    })
    .catch(() => {
      /* ignore missing bus model */
    })

  if (!isPhoneDevice()) {
    const hdrLoader = new HDRLoader()
    void hdrLoader
      .loadAsync("/env/victoria_sky.hdr")
      .then((hdr) => {
        const pmrem = new THREE.PMREMGenerator(renderer)
        pmrem.compileEquirectangularShader()
        const envRT = pmrem.fromEquirectangular(hdr)
        scene.environment = envRT.texture
        hdr.dispose()
        pmrem.dispose()
      })
      .catch(() => {
        /* keep procedural environment map when offline */
      })
  }

  const texLoader = new THREE.TextureLoader()
  const phone = isPhoneDevice()
  const loadPbr = async (prefix: string): Promise<PbrEntry | null> => {
    try {
      const cap = worldTextureCap()
      if (phone) {
        const diff = await texLoader.loadAsync(`/textures/${prefix}_diff.jpg`)
        const cappedDiff = cap ? downscaleTexture(diff, cap) : diff
        if (cappedDiff !== diff) releaseTexture(diff)
        return {
          diff: configureRepeat(cappedDiff, true),
          nor: null,
          rough: null,
          ao: null,
        }
      }
      const [diff, nor, rough] = await Promise.all([
        texLoader.loadAsync(`/textures/${prefix}_diff.jpg`),
        texLoader.loadAsync(`/textures/${prefix}_nor.jpg`),
        texLoader.loadAsync(`/textures/${prefix}_rough.jpg`),
      ])
      const cappedDiff = cap ? downscaleTexture(diff, cap) : diff
      const cappedNor = cap ? downscaleTexture(nor, cap) : nor
      const cappedRough = cap ? downscaleTexture(rough, cap) : rough
      if (cappedDiff !== diff) releaseTexture(diff)
      if (cappedNor !== nor) releaseTexture(nor)
      if (cappedRough !== rough) releaseTexture(rough)
      return {
        diff: configureRepeat(cappedDiff, true),
        nor: configureRepeat(cappedNor, false),
        rough: configureRepeat(cappedRough, false),
        ao: deriveAoTexture(cappedDiff),
      }
    } catch {
      return null
    }
  }

  const loadAllPbr = async () => {
    const prefixes = ["brick", "paving", "asphalt", "masonry", "wood"] as const
    const results: (PbrEntry | null)[] = []
    if (phone) {
      for (const prefix of prefixes) {
        results.push(await loadPbr(prefix))
      }
    } else {
      results.push(...(await Promise.all(prefixes.map((p) => loadPbr(p)))))
    }
    const [brick, paving, asphalt, masonry, wood] = results
    const mapping: Record<string, PbrEntry | null> = {
      redbrick: brick,
      pavement: paving,
      asphalt,
      masonry,
      wood,
      floorboards: wood,
    }
    for (const mesh of scenery.pbrMeshes) {
      const kind = mesh.userData.pbrKind as string | undefined
      const pbr = kind ? mapping[kind] : null
      if (!pbr) continue
      const mat = mesh.material as THREE.MeshStandardMaterial
      mat.map = pbr.diff
      if (pbr.nor) {
        mat.normalMap = pbr.nor
        mat.normalScale = new THREE.Vector2(0.95, 0.95)
      }
      mat.bumpMap = null
      if (pbr.rough) {
        mat.roughnessMap = pbr.rough
      }
      if (pbr.ao) {
        mat.aoMap = pbr.ao
        mat.aoMapIntensity = 0.72
      }
      mat.envMapIntensity = kind === "pavement" ? 1.3 : 1.15
      if (kind === "pavement") {
        mat.roughness = 0.52
        mat.metalness = 0.08
      } else if (kind === "redbrick") {
        if (!mesh.userData.paintedBrick) mat.color.lerp(new THREE.Color("#ffffff"), 0.32)
        mat.roughness = 0.92
        mat.metalness = 0.02
      } else if (kind === "masonry") {
        mat.roughness = 0.9
        mat.metalness = 0.02
      }
      mat.needsUpdate = true
    }
  }
  void loadAllPbr()

  return {
    victoriaWorld,
    wetGroundEntries,
    getStreetProps() {
      return streetProps
    },
    getHomeInterior() {
      return homeInterior
    },
    getDragonAlley() {
      return dragonAlley
    },
    getInteriorsARooms() {
      return interiorsARooms
    },
    whenInteriorsAReady() {
      return interiorsAReadyPromise
    },
    getInteriorsBRooms() {
      return interiorsBRooms
    },
    whenInteriorsBReady() {
      return interiorsBReadyPromise
    },
    updateBus(dt: number) {
      busController?.update(dt)
    },
    getBusState() {
      return busController ? busController.getState() : null
    },
    getBusDoorPos(out: THREE.Vector3) {
      return busController ? busController.getDoorWorldPos(out) : null
    },
    getBusSeatPose() {
      return busController ? busController.getSeatWorldPose() : null
    },
    boardBusRide(onArrive: (arrivedLeg: "north" | "south") => void) {
      return busController ? busController.startRide(onArrive) : false
    },
    snapBusToStart() {
      busController?.snapToStart()
    },
    snapBusToStop(leg: "north" | "south") {
      busController?.snapToStop(leg)
    },
  }
}
