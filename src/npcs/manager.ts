import * as THREE from "three"
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js"
import {
  NPC_CAST,
  npcStorySpotIds,
  resolveNpcPosition,
  storyNpcVisible,
  type LandmarkLike,
  type NpcConfig,
  type StoryNpcPresence,
} from "./cast"
import { createBookProp, createCounterProp, createGuitarProp, createLeashProp } from "./props"
import { hipsHeight, retargetClip } from "./retarget"
import {
  disposeObject3D,
  isPhoneDevice,
  loadGameGltf,
  NPC_LOAD_DISTANCE,
  PHONE_MAX_RESIDENT_NPCS,
  PHONE_NPC_LOAD_DISTANCE,
  PHONE_NPC_UNLOAD_DISTANCE,
  shouldLoadNpc,
  shouldUnloadNpc,
} from "../world/memory"

export { retargetClip, hipsHeight } from "./retarget"

const LOAD_DISTANCE = NPC_LOAD_DISTANCE
const MIXER_UPDATE_DISTANCE = 40
const HEAD_LOOK_DISTANCE = 5.5
const PATROL_SPEED = 1.25
const PATROL_PAUSE_SECONDS = 2.6

type NpcInstance = {
  cfg: NpcConfig
  basePos: THREE.Vector3
  root: THREE.Group | null
  mixer: THREE.AnimationMixer | null
  clips: Record<string, THREE.AnimationClip>
  actions: Record<string, THREE.AnimationAction>
  currentAction: THREE.AnimationAction | null
  currentClipName: string
  headBone: THREE.Object3D | null
  headYaw: number
  loading: boolean
  loaded: boolean
  propAttached: boolean
  counterMesh: THREE.Group | null
  patrolPoints: THREE.Vector3[]
  patrolIndex: number
  patrolPause: number
  worldPos: THREE.Vector3
  facingYaw: number
  dialogueCursor: number
  wantedVisible: boolean
}

export type NpcTalkHit = {
  id: string
  name: string
  role: string
  distance: number
}

function createContactShadow(): THREE.Mesh {
  const canvas = document.createElement("canvas")
  canvas.width = 64
  canvas.height = 64
  const ctx = canvas.getContext("2d")
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30)
    g.addColorStop(0, "rgba(18, 14, 10, 0.55)")
    g.addColorStop(1, "rgba(18, 14, 10, 0)")
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 64, 64)
  }
  const tex = new THREE.CanvasTexture(canvas)
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  })
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.42, 18), mat)
  disc.rotation.x = -Math.PI / 2
  disc.position.y = 0.025
  return disc
}

export class NpcManager {
  private readonly scene: THREE.Scene
  private readonly entries: NpcInstance[]
  private readonly modelCache = new Map<string, Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>>()
  private busObject: THREE.Object3D | null = null
  private lastHeroX = 0
  private lastHeroZ = 0
  private lastCamX = 0
  private lastCamZ = 0
  private publicMode = false
  private surfaceSampler: ((x: number, z: number) => number) | null = null
  private worldBlocked: ((x: number, z: number, radius: number) => boolean) | null = null
  private shadowDiscTemplate: THREE.Mesh | null = null

  constructor(scene: THREE.Scene, cast: NpcConfig[] = NPC_CAST) {
    this.scene = scene
    this.entries = cast.map((cfg) => {
      const [x, y, z] = resolveNpcPosition(cfg, null)
      const basePos = new THREE.Vector3(x, y, z)
      const patrolPoints = (cfg.patrolOffsets ?? []).map(
        ([dx, dz]) => new THREE.Vector3(x + dx, y, z + dz),
      )
      return {
        cfg,
        basePos,
        root: null,
        mixer: null,
        clips: {},
        actions: {},
        currentAction: null,
        currentClipName: cfg.roleClip || cfg.defaultClip || "idle",
        headBone: null,
        headYaw: 0,
        loading: false,
        loaded: false,
        propAttached: false,
        counterMesh: null,
        patrolPoints,
        patrolIndex: 0,
        patrolPause: Math.random() * PATROL_PAUSE_SECONDS,
        worldPos: basePos.clone(),
        facingYaw: cfg.yaw,
        dialogueCursor: 0,
        wantedVisible: true,
      }
    })
  }

  /** Sets a ground-height sampler so NPCs snap cleanly to sidewalks, roads, and plazas. */
  setSurfaceSampler(sampler: (x: number, z: number) => number): void {
    this.surfaceSampler = sampler
    for (const entry of this.entries) {
      if (entry.cfg.attachToBus) continue
      const y = this.sampleGround(entry.basePos.x, entry.basePos.z, entry.basePos.y)
      entry.basePos.y = y
      entry.worldPos.y = this.sampleGround(entry.worldPos.x, entry.worldPos.z, y)
      if (entry.root) entry.root.position.y = entry.worldPos.y
      if (entry.counterMesh) this.placeCounter(entry)
    }
  }

  /** Sets a static obstacle predicate so patrolling NPCs avoid buildings and street props. */
  setWorldBlocked(fn: (x: number, z: number, radius: number) => boolean): void {
    this.worldBlocked = fn
  }

  /** Returns true when a circle at (x, z) overlaps a visible non-bus NPC capsule. */
  blocked(x: number, z: number, radius = 0.3, feetY = 0): boolean {
    const hitR = 0.38 + radius
    const hitRSq = hitR * hitR
    for (const entry of this.entries) {
      if (!entry.wantedVisible || entry.cfg.attachToBus) continue
      if (Math.abs(entry.worldPos.y - feetY) > 1.8) continue
      const dx = x - entry.worldPos.x
      const dz = z - entry.worldPos.z
      if (dx * dx + dz * dz < hitRSq) return true
    }
    return false
  }

  /** Shares the cached GLB loader for story-spot NPCs. */
  loadModel(url: string): Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }> {
    let cached = this.modelCache.get(url)
    if (!cached) {
      cached = loadGameGltf(url)
      this.modelCache.set(url, cached)
    }
    return cached
  }

  private sampleGround(x: number, z: number, fallbackY = 0): number {
    if (!this.surfaceSampler) return fallbackY
    const y = this.surfaceSampler(x, z)
    return Number.isFinite(y) ? y : fallbackY
  }

  /** Updates anchor positions once `map_data.json` landmarks are available. */
  setLandmarks(landmarks: LandmarkLike[]): void {
    for (const entry of this.entries) {
      if (entry.cfg.attachToBus) continue
      const [x, rawY, z] = resolveNpcPosition(entry.cfg, landmarks)
      const y = this.sampleGround(x, z, rawY)
      entry.basePos.set(x, y, z)
      entry.worldPos.set(x, y, z)
      entry.patrolPoints = (entry.cfg.patrolOffsets ?? []).map(
        ([dx, dz]) => new THREE.Vector3(x + dx, this.sampleGround(x + dx, z + dz, y), z + dz),
      )
      if (entry.root) entry.root.position.copy(entry.worldPos)
      if (entry.counterMesh) this.placeCounter(entry)
    }
  }

  /** Attaches Denise (or any bus-mounted NPC) once `bus.glb` is loaded. */
  setBus(bus: THREE.Object3D): void {
    this.busObject = bus
    for (const entry of this.entries) {
      if (!entry.cfg.attachToBus || !entry.root) continue
      const [lx, ly, lz] = entry.cfg.busLocalPos ?? [0.72, 0.48, 1.95]
      entry.root.position.set(lx, ly, lz)
      entry.root.rotation.set(0, entry.cfg.yaw, 0)
      bus.add(entry.root)
    }
  }

  /** In Public Victoria mode, ambient NPCs stay visible while December story quest triggers stay hidden. */
  setPublicMode(enabled: boolean): void {
    this.publicMode = enabled
  }

  /** Shows or hides story GLBs from day, flags, home, and the active interior room. */
  syncStoryPresence(
    day: number,
    flags: Record<string, boolean>,
    opts: StoryNpcPresence = {},
  ): void {
    for (const entry of this.entries) {
      if (this.publicMode) {
        if (entry.cfg.interiorRoom === "home") {
          entry.wantedVisible = !!opts.inHome
        } else if (entry.cfg.interiorRoom && entry.cfg.interiorRoom !== "bus") {
          entry.wantedVisible = opts.activeRoom === entry.cfg.interiorRoom
        } else {
          entry.wantedVisible = !opts.inHome
        }
      } else {
        entry.wantedVisible = storyNpcVisible(entry.cfg, day, flags, opts)
      }
      if (entry.root) entry.root.visible = entry.wantedVisible
    }
  }

  /** Loads nearby NPCs, updates mixers within 40 m, runs patrol loops, and turns heads toward the hero. */
  update(dt: number, heroX: number, heroY: number, heroZ: number, camX: number, camZ: number): void {
    this.lastHeroX = heroX
    this.lastHeroZ = heroZ
    this.lastCamX = camX
    this.lastCamZ = camZ
    const phone = isPhoneDevice()
    const loadLimit = phone ? PHONE_NPC_LOAD_DISTANCE : LOAD_DISTANCE
    const unloadLimit = phone ? PHONE_NPC_UNLOAD_DISTANCE : Number.POSITIVE_INFINITY

    const scored: Array<{ entry: NpcInstance; distHero: number; minDist: number }> = []
    for (const entry of this.entries) {
      if (entry.cfg.attachToBus && this.busObject) {
        this.busObject.getWorldPosition(entry.worldPos)
      }
      const distHero = Math.hypot(entry.worldPos.x - heroX, entry.worldPos.z - heroZ)
      const distCam = Math.hypot(entry.worldPos.x - camX, entry.worldPos.z - camZ)
      scored.push({ entry, distHero, minDist: Math.min(distHero, distCam) })
    }

    let allowedPhoneEntries: Set<NpcInstance> | null = null
    if (phone) {
      allowedPhoneEntries = new Set<NpcInstance>()
      const visibleCandidates = scored
        .filter(({ entry }) => entry.wantedVisible && (!entry.cfg.attachToBus || !!this.busObject))
        .sort((a, b) => a.minDist - b.minDist)
      for (let i = 0; i < visibleCandidates.length && allowedPhoneEntries.size < PHONE_MAX_RESIDENT_NPCS; i++) {
        if (visibleCandidates[i].minDist <= unloadLimit) {
          allowedPhoneEntries.add(visibleCandidates[i].entry)
        }
      }
    }

    for (const { entry, distHero, minDist } of scored) {
      const canStayLoaded = !phone || (entry.wantedVisible && allowedPhoneEntries!.has(entry))
      if (entry.loaded && (!canStayLoaded || (phone ? minDist > unloadLimit : shouldUnloadNpc(minDist)))) {
        this.unloadNpc(entry)
        continue
      }

      const wantLoad =
        entry.wantedVisible &&
        canStayLoaded &&
        (phone ? minDist <= loadLimit : shouldLoadNpc(minDist)) &&
        (!entry.cfg.attachToBus || !!this.busObject)
      if (!entry.loaded && !entry.loading && wantLoad) {
        void this.loadNpc(entry)
      }

      if (entry.root) entry.root.visible = entry.wantedVisible
      if (!entry.wantedVisible) continue
      if (!entry.loaded || !entry.root || !entry.mixer) continue

      // Patrol loop for walking NPCs (Jamal, Owen)
      if (entry.patrolPoints.length >= 2 && minDist <= loadLimit) {
        this.updatePatrol(entry, dt)
      }

      // Skip animation mixer updates beyond 40 m for performance
      if (minDist <= MIXER_UPDATE_DISTANCE) {
        entry.mixer.update(dt)
        this.updateHeadLook(entry, dt, heroX, heroY, heroZ, distHero)
      }
    }
  }

  /** Finds the closest talkable NPC within `maxDist` (prioritizing NPCs in front of the hero). */
  nearestTalkable(heroX: number, heroZ: number, heroYaw: number, maxDist = 2.8): NpcTalkHit | null {
    let best: NpcTalkHit | null = null
    let bestScore = Number.POSITIVE_INFINITY
    for (const entry of this.entries) {
      if (entry.cfg.attachToBus) continue
      if (!this.publicMode && npcStorySpotIds(entry.cfg).length) continue
      if (!entry.wantedVisible) continue
      const dx = entry.worldPos.x - heroX
      const dz = entry.worldPos.z - heroZ
      const dist = Math.hypot(dx, dz)
      if (dist > maxDist) continue
      const ahead = Math.cos(heroYaw) * dz + Math.sin(heroYaw) * dx
      const score = dist - (ahead > 0 ? 0.35 : 0)
      if (score < bestScore) {
        bestScore = score
        best = {
          id: entry.cfg.id,
          name: entry.cfg.name,
          role: entry.cfg.role,
          distance: dist,
        }
      }
    }
    return best
  }

  /** Returns the NPC's next dialogue line (cycles through their 2–4 lines). */
  nextDialogue(id: string): { speaker: string; text: string } | null {
    const entry = this.entries.find((e) => e.cfg.id === id)
    if (!entry || !entry.cfg.dialogue.length) return null
    const text = entry.cfg.dialogue[entry.dialogueCursor % entry.cfg.dialogue.length]
    entry.dialogueCursor += 1
    return { speaker: entry.cfg.name, text }
  }

  getStats(): { total: number; loaded: number; activeMixers: number } {
    return {
      total: this.entries.length,
      loaded: this.entries.filter((e) => e.loaded).length,
      activeMixers: this.entries.filter((e) => e.loaded && e.mixer !== null).length,
    }
  }

  private async loadNpc(entry: NpcInstance): Promise<void> {
    entry.loading = true
    try {
      let cached = this.modelCache.get(entry.cfg.model)
      if (!cached) {
        cached = loadGameGltf(entry.cfg.model)
        this.modelCache.set(entry.cfg.model, cached)
      }
      const gltf = await cached
      const model = SkeletonUtils.clone(gltf.scene)
      model.traverse((obj) => {
        const mesh = obj as THREE.Mesh
        if ("isMesh" in mesh && (mesh as { isMesh?: boolean }).isMesh) {
          obj.castShadow = true
          obj.receiveShadow = true
          obj.frustumCulled = false
        }
      })

      const mixer = new THREE.AnimationMixer(model)
      const clips: Record<string, THREE.AnimationClip> = {}
      const actions: Record<string, THREE.AnimationAction> = {}
      const armature = model.getObjectByName("Armature")
      if (armature && typeof armature.userData?.hips_height_m !== "number") {
        armature.userData.hips_height_m = entry.cfg.hipsM
      }
      const sourceHips = hipsHeight(gltf.scene, entry.cfg.hipsM)
      const targetHips = hipsHeight(model, entry.cfg.hipsM)
      for (const clip of gltf.animations) {
        // Own clips already match this rig. Retarget only if a clone lost the hips tag.
        const bound =
          Math.abs(sourceHips - targetHips) > 1e-4 ? retargetClip(clip, gltf.scene, model) : clip
        clips[clip.name] = bound
        actions[clip.name] = mixer.clipAction(bound)
      }

      const startClipName = actions[entry.cfg.roleClip]
        ? entry.cfg.roleClip
        : actions[entry.cfg.defaultClip]
          ? entry.cfg.defaultClip
          : Object.keys(actions)[0]

      const startAction = startClipName ? actions[startClipName] : null
      if (startAction) {
        startAction.play()
        // Evaluate frame 0 first so bone.attach() binds at the exact rest pose
        mixer.update(0)
        model.updateMatrixWorld()
      }

      this.attachProps(entry, model)

      // Offset loop phase randomly so NPCs never move in lockstep
      if (startAction) {
        const dur = startAction.getClip().duration || 2
        startAction.time = Math.random() * dur
        mixer.update(0)
      }

      if (entry.cfg.attachToBus && this.busObject) {
        const [lx, ly, lz] = entry.cfg.busLocalPos ?? [0.72, 0.48, 1.95]
        model.position.set(lx, ly, lz)
        model.rotation.set(0, entry.cfg.yaw, 0)
        this.busObject.add(model)
      } else {
        entry.worldPos.y = this.sampleGround(entry.worldPos.x, entry.worldPos.z, entry.worldPos.y)
        model.position.copy(entry.worldPos)
        model.rotation.set(0, entry.facingYaw, 0)
        if (!this.shadowDiscTemplate) this.shadowDiscTemplate = createContactShadow()
        const disc = this.shadowDiscTemplate.clone()
        model.add(disc)
        this.scene.add(model)
      }

      entry.root = model
      entry.mixer = mixer
      entry.clips = clips
      entry.actions = actions
      entry.currentAction = startAction
      entry.currentClipName = startClipName ?? "idle"
      entry.headBone = model.getObjectByName("mixamorigHead") ?? null
      entry.loaded = true
      model.visible = entry.wantedVisible
    } catch (err) {
      console.warn(`Failed to load NPC ${entry.cfg.id}:`, err)
    } finally {
      entry.loading = false
    }
    if (!entry.loaded) return
    const distHero = Math.hypot(entry.worldPos.x - this.lastHeroX, entry.worldPos.z - this.lastHeroZ)
    const distCam = Math.hypot(entry.worldPos.x - this.lastCamX, entry.worldPos.z - this.lastCamZ)
    if (shouldUnloadNpc(Math.min(distHero, distCam))) this.unloadNpc(entry)
  }

  /** Drops a distant clone and frees the cached GLB once no nearby NPC still needs it. */
  private unloadNpc(entry: NpcInstance): void {
    if (entry.root) {
      entry.root.parent?.remove(entry.root)
      entry.root = null
    }
    if (entry.counterMesh) {
      this.scene.remove(entry.counterMesh)
      disposeObject3D(entry.counterMesh)
      entry.counterMesh = null
    }
    entry.mixer = null
    entry.clips = {}
    entry.actions = {}
    entry.currentAction = null
    entry.headBone = null
    entry.headYaw = 0
    entry.loaded = false
    entry.propAttached = false
    this.releaseUnusedModel(entry.cfg.model)
  }

  private releaseUnusedModel(url: string): void {
    const stillNeeded = this.entries.some(
      (entry) => entry.cfg.model === url && (entry.loaded || entry.loading),
    )
    if (stillNeeded) return
    const cached = this.modelCache.get(url)
    this.modelCache.delete(url)
    if (!cached) return
    void cached
      .then((gltf) => {
        disposeObject3D(gltf.scene)
      })
      .catch(() => {
        /* load already failed */
      })
  }

  private attachProps(entry: NpcInstance, model: THREE.Group): void {
    if (entry.propAttached) return
    entry.propAttached = true

    if (entry.cfg.prop === "counter") {
      entry.counterMesh = createCounterProp()
      this.placeCounter(entry)
      this.scene.add(entry.counterMesh)
      return
    }

    if (!entry.cfg.prop || !entry.cfg.propBone || !entry.cfg.propRestPos) return
    const bone = model.getObjectByName(entry.cfg.propBone)
    if (!bone) return

    let prop: THREE.Group | null = null
    if (entry.cfg.prop === "guitar") prop = createGuitarProp()
    else if (entry.cfg.prop === "book") prop = createBookProp()
    else if (entry.cfg.prop === "leash") prop = createLeashProp()
    if (!prop) return

    const [px, py, pz] = entry.cfg.propRestPos
    prop.position.set(px, py, pz)
    if (entry.cfg.propRestRot) {
      prop.rotation.set(entry.cfg.propRestRot[0], entry.cfg.propRestRot[1], entry.cfg.propRestRot[2])
    }
    model.add(prop)
    model.updateMatrixWorld()
    bone.attach(prop)
  }

  private placeCounter(entry: NpcInstance): void {
    if (!entry.counterMesh) return
    // LOADING_NOTE.md: worktop 0.95 m high, near edge 0.36 m in front (+0.67 m to counter centre)
    const dist = 0.67
    const cx = entry.basePos.x + Math.sin(entry.cfg.yaw) * dist
    const cz = entry.basePos.z + Math.cos(entry.cfg.yaw) * dist
    entry.counterMesh.position.set(cx, entry.basePos.y, cz)
    entry.counterMesh.rotation.y = entry.cfg.yaw
  }

  private playClip(entry: NpcInstance, clipName: string, fade = 0.3): void {
    const next = entry.actions[clipName]
    if (!next || next === entry.currentAction) return
    next.reset().fadeIn(fade).play()
    entry.currentAction?.fadeOut(fade)
    entry.currentAction = next
    entry.currentClipName = clipName
  }

  private updatePatrol(entry: NpcInstance, dt: number): void {
    if (!entry.root) return
    if (entry.patrolPause > 0) {
      entry.patrolPause = Math.max(0, entry.patrolPause - dt)
      this.playClip(entry, entry.cfg.roleClip, 0.35)
      return
    }

    const target = entry.patrolPoints[entry.patrolIndex]
    const dx = target.x - entry.worldPos.x
    const dz = target.z - entry.worldPos.z
    const dist = Math.hypot(dx, dz)

    if (dist < 0.15) {
      entry.patrolIndex = (entry.patrolIndex + 1) % entry.patrolPoints.length
      entry.patrolPause = PATROL_PAUSE_SECONDS
      this.playClip(entry, entry.cfg.roleClip, 0.35)
      return
    }

    this.playClip(entry, "walk", 0.25)
    const step = Math.min(dist, PATROL_SPEED * dt)
    const dirX = dx / dist
    const dirZ = dz / dist
    let nextX = entry.worldPos.x + dirX * step
    let nextZ = entry.worldPos.z + dirZ * step

    // Yield politely if the hero is standing right in the NPC's path
    const heroDx = this.lastHeroX - entry.worldPos.x
    const heroDz = this.lastHeroZ - entry.worldPos.z
    const heroDist = Math.hypot(heroDx, heroDz)
    const heroAhead = heroDx * dirX + heroDz * dirZ
    if (heroDist < 1.05 && heroAhead > 0.1) {
      this.playClip(entry, entry.cfg.roleClip, 0.3)
      return
    }

    // Avoid walking through static buildings or street props
    if (this.worldBlocked?.(nextX, nextZ, 0.34)) {
      const perpX = -dirZ
      const perpZ = dirX
      const leftX = entry.worldPos.x + perpX * 0.5
      const leftZ = entry.worldPos.z + perpZ * 0.5
      const rightX = entry.worldPos.x - perpX * 0.5
      const rightZ = entry.worldPos.z - perpZ * 0.5
      if (!this.worldBlocked(leftX, leftZ, 0.34)) {
        nextX = entry.worldPos.x + perpX * Math.min(0.5, step)
        nextZ = entry.worldPos.z + perpZ * Math.min(0.5, step)
      } else if (!this.worldBlocked(rightX, rightZ, 0.34)) {
        nextX = entry.worldPos.x - perpX * Math.min(0.5, step)
        nextZ = entry.worldPos.z - perpZ * Math.min(0.5, step)
      } else {
        entry.patrolPause = PATROL_PAUSE_SECONDS * 0.5
        entry.patrolIndex = (entry.patrolIndex + 1) % entry.patrolPoints.length
        this.playClip(entry, entry.cfg.roleClip, 0.35)
        return
      }
    }

    this.playClip(entry, "walk", 0.25)
    entry.worldPos.x = nextX
    entry.worldPos.z = nextZ
    entry.worldPos.y = this.sampleGround(entry.worldPos.x, entry.worldPos.z, entry.worldPos.y)

    const targetYaw = Math.atan2(dx, dz)
    const diff = Math.atan2(Math.sin(targetYaw - entry.facingYaw), Math.cos(targetYaw - entry.facingYaw))
    entry.facingYaw += diff * (1 - Math.exp(-dt * 8))

    entry.root.position.copy(entry.worldPos)
    entry.root.rotation.y = entry.facingYaw
  }

  private updateHeadLook(
    entry: NpcInstance,
    dt: number,
    heroX: number,
    _heroY: number,
    heroZ: number,
    distHero: number,
  ): void {
    if (!entry.headBone || entry.cfg.attachToBus || entry.cfg.seated) return
    let targetYaw = 0
    if (distHero <= HEAD_LOOK_DISTANCE && distHero > 0.2) {
      const worldAngle = Math.atan2(heroX - entry.worldPos.x, heroZ - entry.worldPos.z)
      const rel = Math.atan2(
        Math.sin(worldAngle - entry.facingYaw),
        Math.cos(worldAngle - entry.facingYaw),
      )
      targetYaw = Math.max(-0.65, Math.min(0.65, rel))
    }
    entry.headYaw += (targetYaw - entry.headYaw) * (1 - Math.exp(-dt * 6))
    entry.headBone.rotation.y = entry.headYaw
  }
}
