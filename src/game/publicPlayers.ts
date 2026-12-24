import * as THREE from "three"
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js"
import {
  normalizeCharacterSelection,
  resolveCharacterModelUrl,
  type CharacterSelection,
} from "../content/characters"
import {
  PublicRealtimeClient,
  type PublicPosePacket,
  type PublicPresenceMeta,
} from "../supabase/realtime"
import { attachAvatarAccessories, type AvatarAccessoryRig } from "../world/avatarFactory"
import { buildProceduralHeroClips } from "../world/heroAnims"
import {
  disposeObject3D,
  isPhoneDevice,
  loadGameGltf,
  shouldLoadNpc,
  shouldUnloadNpc,
} from "../world/memory"
import { heroTimeScaleForSpeed } from "./controls"
import { emoteDefById, type PublicEmoteKind } from "./publicMode"

/** Phone cap on simultaneously loaded unique remote character GLBs to protect iPhone Safari memory. */
export const PHONE_MAX_UNIQUE_REMOTE_GLBS = 6

const EMOTE_BADGE_DURATION_MS = 3500
const EMOTE_BADGE_FADE_MS = 800

export type EmoteBadgeEntry = {
  sprite: THREE.Sprite
  mat: THREE.SpriteMaterial
  tex: THREE.CanvasTexture
  startedAt: number
  expiresAt: number
}

/** Builds a lightweight warm lantern-styled overhead pill sprite for public-world emotes. */
export function createEmoteBadgeSprite(text: string, nowMs: number): EmoteBadgeEntry {
  const canvas = document.createElement("canvas")
  canvas.width = 256
  canvas.height = 64
  const ctx = canvas.getContext("2d")
  if (ctx) {
    ctx.clearRect(0, 0, 256, 64)
    ctx.fillStyle = "rgba(22, 18, 15, 0.9)"
    ctx.strokeStyle = "#f0d78a"
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.roundRect(10, 10, 236, 44, 22)
    ctx.fill()
    ctx.stroke()
    ctx.font = "600 22px system-ui, -apple-system, sans-serif"
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.fillStyle = "#faf3e4"
    ctx.fillText(text.slice(0, 22), 128, 33)
  }
  const tex = new THREE.CanvasTexture(canvas)
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 1 })
  const sprite = new THREE.Sprite(mat)
  sprite.position.set(0, 2.34, 0)
  sprite.scale.set(1.45, 0.36, 1)
  return {
    sprite,
    mat,
    tex,
    startedAt: nowMs,
    expiresAt: nowMs + EMOTE_BADGE_DURATION_MS,
  }
}

export function disposeEmoteBadge(parent: THREE.Object3D, entry: EmoteBadgeEntry | null): void {
  if (!entry) return
  parent.remove(entry.sprite)
  entry.tex.dispose()
  entry.mat.dispose()
}

function animateEmoteBadge(
  parent: THREE.Object3D,
  entry: EmoteBadgeEntry | null,
  baseX: number,
  baseY: number,
  baseZ: number,
  nowMs: number,
): EmoteBadgeEntry | null {
  if (!entry) return null
  const remaining = entry.expiresAt - nowMs
  if (remaining <= 0) {
    disposeEmoteBadge(parent, entry)
    return null
  }
  const ageSec = Math.max(0, (nowMs - entry.startedAt) / 1000)
  const rise = Math.min(0.24, ageSec * 0.14)
  entry.sprite.position.set(baseX, baseY + 2.34 + rise, baseZ)
  entry.mat.opacity = remaining < EMOTE_BADGE_FADE_MS ? Math.max(0, remaining / EMOTE_BADGE_FADE_MS) : 1
  return entry
}

export type SmoothedPoseInput = {
  curX: number
  curY: number
  curZ: number
  curYaw: number
  targetX: number
  targetY: number
  targetZ: number
  targetYaw: number
  vx: number
  vz: number
  ageMs: number
  dt: number
}

/**
 * Pure dead-reckoning + exponential smoothing step for remote public-world players.
 * Clamps extrapolation to 180 ms so lag spikes never launch an avatar through walls.
 */
export function smoothRemotePose(input: SmoothedPoseInput): {
  x: number
  y: number
  z: number
  yaw: number
} {
  const leadSec = Math.min(0.18, Math.max(0, input.ageMs / 1000))
  const goalX = input.targetX + input.vx * leadSec
  const goalZ = input.targetZ + input.vz * leadSec
  const ease = 1 - Math.exp(-Math.max(0, input.dt) * 10)

  const x = input.curX + (goalX - input.curX) * ease
  const y = input.curY + (input.targetY - input.curY) * ease
  const z = input.curZ + (goalZ - input.curZ) * ease

  let dYaw = (input.targetYaw - input.curYaw + Math.PI) % (Math.PI * 2)
  if (dYaw < 0) dYaw += Math.PI * 2
  const yaw = input.curYaw + (dYaw - Math.PI) * ease
  return { x, y, z, yaw }
}

type RemotePublicPlayer = {
  uid: string
  meta: PublicPresenceMeta
  modelUrl: string
  loadedUrl: string | null
  loading: boolean
  root: THREE.Group
  nameplate: THREE.Sprite
  nameplateTex: THREE.CanvasTexture
  emoteBadge: EmoteBadgeEntry | null
  modelRoot: THREE.Object3D | null
  accessories: AvatarAccessoryRig | null
  mixer: THREE.AnimationMixer | null
  idleAction: THREE.AnimationAction | null
  walkAction: THREE.AnimationAction | null
  sitAction: THREE.AnimationAction | null
  animState: "idle" | "walk" | "sit"
  targetX: number
  targetY: number
  targetZ: number
  targetYaw: number
  vx: number
  vz: number
  speed: number
  atSeat: boolean
  map: string
  hasPose: boolean
  lastPoseMs: number
  lastEmote: string
}

function makeNameplate(name: string): { sprite: THREE.Sprite; tex: THREE.CanvasTexture } {
  const canvas = document.createElement("canvas")
  canvas.width = 256
  canvas.height = 64
  const ctx = canvas.getContext("2d")
  if (ctx) {
    ctx.clearRect(0, 0, 256, 64)
    ctx.fillStyle = "rgba(18, 22, 28, 0.78)"
    ctx.beginPath()
    ctx.roundRect(12, 12, 232, 40, 20)
    ctx.fill()
    ctx.font = "600 24px system-ui, -apple-system, sans-serif"
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.fillStyle = "#f7eedb"
    ctx.fillText(name.slice(0, 14), 128, 33)
  }
  const tex = new THREE.CanvasTexture(canvas)
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })
  const sprite = new THREE.Sprite(mat)
  sprite.position.set(0, 1.92, 0)
  sprite.scale.set(1.2, 0.3, 1)
  return { sprite, tex }
}

export class PublicPlayersManager {
  private readonly scene: THREE.Scene
  private readonly group = new THREE.Group()
  private readonly players = new Map<string, RemotePublicPlayer>()
  private readonly modelCache = new Map<string, Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>>()
  private readonly realtime: PublicRealtimeClient
  private readonly onToast: (text: string) => void
  private readonly onStatus: (connected: boolean, count: number) => void
  private selfUid = ""
  private heroTemplate: THREE.Group | null = null
  private heroClips: THREE.AnimationClip[] = []
  private pendingEmote = ""
  private localEmoteBadge: EmoteBadgeEntry | null = null
  private active = false
  private currentMap = "chinatown"
  private readonly phone = isPhoneDevice()

  constructor(
    scene: THREE.Scene,
    onToast: (text: string) => void,
    onStatus: (connected: boolean, count: number) => void,
  ) {
    this.scene = scene
    this.onToast = onToast
    this.onStatus = onStatus
    this.scene.add(this.group)
    this.realtime = new PublicRealtimeClient({
      onPresenceSync: (members) => this.handlePresence(members),
      onPose: (packet) => this.handlePose(packet),
      onStatusChange: (connected, count) => this.onStatus(connected, count),
    })
  }

  setHeroTemplate(model: THREE.Group, animations: THREE.AnimationClip[]): void {
    this.heroTemplate = model
    this.heroClips = animations
  }

  start(uid: string, map: string, selection: CharacterSelection): void {
    this.selfUid = uid
    this.active = true
    this.currentMap = map
    this.realtime.connect(map, this.metaFromSelection(uid, selection))
  }

  switchMap(map: string, selection: CharacterSelection): void {
    if (!this.active || !this.selfUid) return
    if (map === this.currentMap) return
    this.currentMap = map
    this.clearAll()
    this.realtime.connect(map, this.metaFromSelection(this.selfUid, selection))
  }

  updateSelfCharacter(selection: CharacterSelection): void {
    if (!this.active) return
    this.realtime.updatePresenceCharacter(selection)
  }

  sendEmote(kind: PublicEmoteKind): void {
    if (!this.active) return
    this.showLocalEmoteBadge(kind)
    this.pendingEmote = `${kind}:${Date.now()}`
  }

  showLocalEmoteBadge(kind: PublicEmoteKind): void {
    const def = emoteDefById(kind)
    if (!def || typeof document === "undefined") return
    disposeEmoteBadge(this.group, this.localEmoteBadge)
    const entry = createEmoteBadgeSprite(def.badgeText, performance.now())
    this.group.add(entry.sprite)
    this.localEmoteBadge = entry
  }

  stop(): void {
    this.active = false
    this.realtime.disconnect()
    this.clearAll()
  }

  getOnlineCount(): number {
    return this.active ? this.realtime.getOnlineCount() : 1
  }

  isConnected(): boolean {
    return this.active && this.realtime.isConnected()
  }

  private metaFromSelection(uid: string, sel: CharacterSelection): PublicPresenceMeta {
    return {
      uid,
      name: sel.name,
      kind: sel.kind,
      presetId: sel.presetId,
      baseModelId: sel.baseModelId,
      scarfColour: sel.scarfColour,
    }
  }

  private handlePresence(members: PublicPresenceMeta[]): void {
    const seen = new Set<string>()
    for (const meta of members) {
      if (meta.uid === this.selfUid) continue
      seen.add(meta.uid)
      const normalized = normalizeCharacterSelection(meta)
      const targetUrl = resolveCharacterModelUrl(normalized)
      let entry = this.players.get(meta.uid)
      if (!entry) {
        const root = new THREE.Group()
        root.visible = false
        const np = makeNameplate(meta.name)
        root.add(np.sprite)
        this.group.add(root)
        entry = {
          uid: meta.uid,
          meta,
          modelUrl: targetUrl,
          loadedUrl: null,
          loading: false,
          root,
          nameplate: np.sprite,
          nameplateTex: np.tex,
          emoteBadge: null,
          modelRoot: null,
          accessories: null,
          mixer: null,
          idleAction: null,
          walkAction: null,
          sitAction: null,
          animState: "idle",
          targetX: 34.91,
          targetY: 0,
          targetZ: -10.03,
          targetYaw: 0,
          vx: 0,
          vz: 0,
          speed: 0,
          atSeat: false,
          map: this.currentMap,
          hasPose: false,
          lastPoseMs: performance.now(),
          lastEmote: "",
        }
        this.players.set(meta.uid, entry)
      } else {
        const urlChanged = entry.modelUrl !== targetUrl
        entry.meta = meta
        entry.modelUrl = targetUrl
        if (urlChanged && entry.modelRoot) {
          this.unloadPlayerModel(entry)
        } else if (entry.accessories) {
          entry.accessories.apply(normalized)
        }
      }
    }

    for (const [uid, entry] of this.players) {
      if (!seen.has(uid)) {
        this.disposePlayer(entry)
        this.players.delete(uid)
      }
    }
  }

  private handlePose(packet: PublicPosePacket): void {
    if (packet.id === this.selfUid) return
    const entry = this.players.get(packet.id)
    if (!entry) return
    if (!entry.hasPose) {
      entry.root.position.set(packet.x, packet.y, packet.z)
      entry.root.rotation.y = packet.yaw
      entry.hasPose = true
    }
    entry.targetX = packet.x
    entry.targetY = packet.y
    entry.targetZ = packet.z
    entry.targetYaw = packet.yaw
    entry.vx = packet.vx
    entry.vz = packet.vz
    entry.speed = packet.s
    entry.atSeat = packet.seat
    entry.map = packet.map
    entry.lastPoseMs = performance.now()

    if (packet.em && packet.em !== entry.lastEmote) {
      entry.lastEmote = packet.em
      const kind = packet.em.split(":")[0]
      const def = emoteDefById(kind)
      if (def) {
        if (typeof document !== "undefined") {
          disposeEmoteBadge(entry.root, entry.emoteBadge)
          const badge = createEmoteBadgeSprite(def.badgeText, performance.now())
          entry.root.add(badge.sprite)
          entry.emoteBadge = badge
        }
        this.onToast(`${entry.meta.name} ${def.toastSuffix}`)
      }
    }
  }

  private uniqueLoadedUrlCount(): number {
    const urls = new Set<string>()
    for (const p of this.players.values()) {
      if (p.loadedUrl && p.loadedUrl !== "/models/hero_animated.glb") urls.add(p.loadedUrl)
    }
    return urls.size
  }

  private async ensurePlayerModel(entry: RemotePublicPlayer): Promise<void> {
    if (entry.loading || entry.modelRoot) return
    entry.loading = true
    try {
      const wantUrl = entry.modelUrl
      const useFallbackTemplate =
        wantUrl === "/models/hero_animated.glb" ||
        (this.phone && this.uniqueLoadedUrlCount() >= PHONE_MAX_UNIQUE_REMOTE_GLBS && !this.modelCache.has(wantUrl))

      let cloned: THREE.Group | null = null
      let clips: THREE.AnimationClip[] = []
      let resolvedUrl = "/models/hero_animated.glb"

      if (useFallbackTemplate && this.heroTemplate) {
        cloned = cloneSkinned(this.heroTemplate) as THREE.Group
        clips = this.heroClips
        resolvedUrl = "/models/hero_animated.glb"
      } else {
        let cached = this.modelCache.get(wantUrl)
        if (!cached) {
          cached = loadGameGltf(wantUrl)
          this.modelCache.set(wantUrl, cached)
        }
        const gltf = await cached
        if (!this.players.has(entry.uid)) {
          this.releaseUnusedCache(wantUrl)
          return
        }
        cloned = cloneSkinned(gltf.scene) as THREE.Group
        clips = gltf.animations
        resolvedUrl = wantUrl
      }

      cloned.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = true
          obj.receiveShadow = true
          obj.frustumCulled = false
        }
      })

      const accessories = attachAvatarAccessories(cloned)
      accessories.apply(normalizeCharacterSelection(entry.meta))

      const mixer = new THREE.AnimationMixer(cloned)
      const clipMap = Object.fromEntries(clips.map((c) => [c.name, c]))
      const procedural = buildProceduralHeroClips(cloned)
      const walkClip = clipMap.walk ?? clips[0]
      const idleClip = clipMap.idle ?? (procedural.idle.tracks.length ? procedural.idle : null)
      const sitClip = clipMap.sit ?? (procedural.sit.tracks.length ? procedural.sit : null)

      entry.walkAction = walkClip ? mixer.clipAction(walkClip) : null
      entry.idleAction = idleClip ? mixer.clipAction(idleClip) : null
      entry.sitAction = sitClip ? mixer.clipAction(sitClip) : null
      entry.walkAction?.setLoop(THREE.LoopRepeat, Infinity)
      entry.idleAction?.setLoop(THREE.LoopRepeat, Infinity)
      entry.sitAction?.setLoop(THREE.LoopRepeat, Infinity)
      entry.idleAction?.play()
      entry.animState = "idle"
      entry.mixer = mixer
      entry.accessories = accessories
      entry.modelRoot = cloned
      entry.loadedUrl = resolvedUrl
      entry.root.add(cloned)
    } catch {
      /* ignore failed remote model fetch */
    } finally {
      entry.loading = false
    }
  }

  private unloadPlayerModel(entry: RemotePublicPlayer): void {
    const prevUrl = entry.loadedUrl
    if (entry.accessories) {
      entry.accessories.dispose()
      entry.accessories = null
    }
    if (entry.modelRoot) {
      entry.root.remove(entry.modelRoot)
      entry.modelRoot = null
    }
    entry.mixer = null
    entry.idleAction = null
    entry.walkAction = null
    entry.sitAction = null
    entry.loadedUrl = null
    if (prevUrl) this.releaseUnusedCache(prevUrl)
  }

  private releaseUnusedCache(url: string): void {
    if (url === "/models/hero_animated.glb") return
    const stillUsed = [...this.players.values()].some(
      (p) => p.loadedUrl === url || (p.loading && p.modelUrl === url),
    )
    if (stillUsed) return
    const cached = this.modelCache.get(url)
    this.modelCache.delete(url)
    if (!cached) return
    void cached.then((gltf) => disposeObject3D(gltf.scene)).catch(() => {})
  }

  private disposePlayer(entry: RemotePublicPlayer): void {
    disposeEmoteBadge(entry.root, entry.emoteBadge)
    entry.emoteBadge = null
    this.unloadPlayerModel(entry)
    entry.nameplateTex.dispose()
    ;(entry.nameplate.material as THREE.SpriteMaterial).dispose()
    this.group.remove(entry.root)
  }

  private clearAll(): void {
    disposeEmoteBadge(this.group, this.localEmoteBadge)
    this.localEmoteBadge = null
    for (const entry of this.players.values()) {
      this.disposePlayer(entry)
    }
    this.players.clear()
  }

  update(
    dt: number,
    nowMs: number,
    local: {
      x: number
      y: number
      z: number
      yaw: number
      vx: number
      vz: number
      speed: number
      atSeat: boolean
      map: string
    },
    hideAll: boolean,
  ): void {
    this.group.visible = this.active && !hideAll
    if (!this.active) return

    const emote = this.pendingEmote
    const sent = this.realtime.maybeBroadcastPose(nowMs, { ...local, emote })
    if (sent && emote) this.pendingEmote = ""

    this.localEmoteBadge = animateEmoteBadge(
      this.group,
      this.localEmoteBadge,
      local.x,
      local.y,
      local.z,
      nowMs,
    )

    for (const entry of this.players.values()) {
      const sameMap = entry.hasPose && entry.map === local.map
      entry.root.visible = sameMap
      if (!sameMap) continue

      entry.emoteBadge = animateEmoteBadge(entry.root, entry.emoteBadge, 0, 0, 0, nowMs)

      const dist = Math.hypot(entry.targetX - local.x, entry.targetZ - local.z)
      if (!entry.modelRoot && !entry.loading && shouldLoadNpc(dist)) {
        void this.ensurePlayerModel(entry)
      } else if (entry.modelRoot && shouldUnloadNpc(dist)) {
        this.unloadPlayerModel(entry)
      }

      const smoothed = smoothRemotePose({
        curX: entry.root.position.x,
        curY: entry.root.position.y,
        curZ: entry.root.position.z,
        curYaw: entry.root.rotation.y,
        targetX: entry.targetX,
        targetY: entry.targetY + (entry.atSeat && entry.mixer ? -0.34 : 0),
        targetZ: entry.targetZ,
        targetYaw: entry.targetYaw,
        vx: entry.vx,
        vz: entry.vz,
        ageMs: nowMs - entry.lastPoseMs,
        dt,
      })

      entry.root.position.set(smoothed.x, smoothed.y, smoothed.z)
      entry.root.rotation.y = smoothed.yaw

      if (entry.mixer && dist <= 40) {
        const nextState: "idle" | "walk" | "sit" = entry.atSeat ? "sit" : entry.speed >= 0.15 ? "walk" : "idle"
        if (nextState !== entry.animState) {
          const prev =
            entry.animState === "sit"
              ? entry.sitAction
              : entry.animState === "walk"
                ? entry.walkAction
                : entry.idleAction
          const next =
            nextState === "sit"
              ? entry.sitAction
              : nextState === "walk"
                ? entry.walkAction
                : entry.idleAction
          if (next) {
            next.enabled = true
            next.paused = false
            next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play()
            if (prev && prev !== next) prev.crossFadeTo(next, 0.2, false)
            entry.animState = nextState
          }
        }
        if (entry.animState === "walk" && entry.walkAction) {
          entry.walkAction.setEffectiveTimeScale(heroTimeScaleForSpeed(entry.speed))
        }
        entry.mixer.update(dt)
      }
    }
  }
}
