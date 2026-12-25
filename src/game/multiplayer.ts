import * as THREE from "three"
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js"
import { outfitById } from "../content/config"
import {
  normalizeCharacterSelection,
  resolveCharacterModelUrl,
} from "../content/characters"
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
import { emoteDefById } from "./publicMode"
import {
  PHONE_MAX_UNIQUE_REMOTE_GLBS,
  createEmoteBadgeSprite,
  disposeEmoteBadge,
  type EmoteBadgeEntry,
} from "./publicPlayers"
import type { CommsManager } from "./comms"
import {
  createParty,
  fetchPartyPoses,
  joinParty,
  leaveParty,
  loadParty,
  openPartyStream,
  sendPartyPose,
  storeParty,
  type PartyAvatarSummary,
  type PartyPosesPayload,
  type PartySession,
  type RemoteMember,
  type RemotePose,
} from "./party"

interface SpeechBubbleEntry {
  sprite: THREE.Sprite
  mat: THREE.SpriteMaterial
  tex: THREE.CanvasTexture
  expiresAt: number
}

interface RemoteAvatar {
  id: string
  name: string
  root: THREE.Group
  nameplate: THREE.Sprite
  nameplateCanvas: HTMLCanvasElement
  nameplateTex: THREE.CanvasTexture
  speaking: boolean
  bubble: SpeechBubbleEntry | null
  emoteBadge: EmoteBadgeEntry | null
  modelUrl: string
  loadedUrl: string | null
  loading: boolean
  avatarSummary: PartyAvatarSummary | null
  modelRoot: THREE.Object3D | null
  accessories: AvatarAccessoryRig | null
  mixer: THREE.AnimationMixer | null
  idleAction: THREE.AnimationAction | null
  walkAction: THREE.AnimationAction | null
  sitAction: THREE.AnimationAction | null
  animState: "idle" | "walk" | "sit"
  targetPos: THREE.Vector3
  targetYaw: number
  speed: number
  atSeat: boolean
  map: string
  outfit: string
  lastEmote: string
}

function removeChild(parent: THREE.Group, child: THREE.Object3D): void {
  ;(parent as THREE.Group & { remove(obj: THREE.Object3D): void }).remove(child)
}

function drawNameplateCanvas(canvas: HTMLCanvasElement, name: string, speaking: boolean): void {
  const ctx = canvas.getContext("2d")
  if (!ctx) return
  ctx.clearRect(0, 0, 256, 64)
  ctx.fillStyle = speaking ? "rgba(24, 52, 36, 0.88)" : "rgba(18, 22, 28, 0.78)"
  ctx.beginPath()
  ctx.roundRect(12, 12, 232, 40, 20)
  ctx.fill()
  if (speaking) {
    ctx.strokeStyle = "#7de8a5"
    ctx.lineWidth = 2.5
    ctx.stroke()
    ctx.fillStyle = "#7de8a5"
    ctx.beginPath()
    ctx.arc(34, 32, 6, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.font = "600 24px system-ui, -apple-system, sans-serif"
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.fillStyle = "#f7eedb"
  ctx.fillText(name.slice(0, 14), speaking ? 136 : 128, 33)
}

function makeNameplateSprite(name: string): {
  sprite: THREE.Sprite
  canvas: HTMLCanvasElement
  tex: THREE.CanvasTexture
} {
  const canvas = document.createElement("canvas")
  canvas.width = 256
  canvas.height = 64
  drawNameplateCanvas(canvas, name, false)
  const tex = new THREE.CanvasTexture(canvas)
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })
  const sprite = new THREE.Sprite(mat)
  sprite.position.set(0, 1.88, 0)
  sprite.scale.set(1.2, 0.3, 1)
  return { sprite, canvas, tex }
}

function wrapBubbleLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/)
  const lines: string[] = []
  let current = ""
  for (const word of words) {
    const test = current ? `${current} ${word}` : word
    if (ctx.measureText(test).width <= maxWidth) {
      current = test
    } else {
      if (current) lines.push(current)
      current = word
      if (lines.length >= maxLines) break
    }
  }
  if (current && lines.length < maxLines) lines.push(current)
  if (!lines.length) return [text.slice(0, 24)]
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) {
    const last = lines[maxLines - 1]
    lines[maxLines - 1] = last.length > 3 ? `${last.slice(0, -3)}...` : last
  }
  return lines
}

function createSpeechBubbleEntry(text: string, nowMs: number): SpeechBubbleEntry {
  const canvas = document.createElement("canvas")
  canvas.width = 512
  canvas.height = 192
  const ctx = canvas.getContext("2d")
  if (ctx) {
    ctx.clearRect(0, 0, 512, 192)
    ctx.font = "600 26px system-ui, -apple-system, sans-serif"
    const lines = wrapBubbleLines(ctx, text, 444, 3)
    const boxH = 38 + lines.length * 34
    const boxY = Math.max(10, 152 - boxH)
    ctx.fillStyle = "rgba(24, 21, 18, 0.9)"
    ctx.strokeStyle = "rgba(244, 215, 154, 0.65)"
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.roundRect(18, boxY, 476, boxH, 22)
    ctx.fill()
    ctx.stroke()

    ctx.beginPath()
    ctx.moveTo(244, boxY + boxH - 1)
    ctx.lineTo(256, boxY + boxH + 16)
    ctx.lineTo(268, boxY + boxH - 1)
    ctx.closePath()
    ctx.fill()

    ctx.fillStyle = "#faf3e4"
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    const startY = boxY + 26
    lines.forEach((line, idx) => {
      ctx.fillText(line, 256, startY + idx * 34)
    })
  }
  const tex = new THREE.CanvasTexture(canvas)
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 1 })
  const sprite = new THREE.Sprite(mat)
  sprite.position.set(0, 2.34, 0)
  sprite.scale.set(1.9, 0.72, 1)
  return { sprite, mat, tex, expiresAt: nowMs + 6000 }
}

function disposeSpeechBubble(parent: THREE.Group, entry: SpeechBubbleEntry | null): void {
  if (!entry) return
  removeChild(parent, entry.sprite)
  ;(entry.tex as THREE.CanvasTexture & { dispose(): void }).dispose()
  ;(entry.mat as THREE.SpriteMaterial & { dispose(): void }).dispose()
}

function makeFallbackBody(): THREE.Group {
  const g = new THREE.Group()
  const mat = new THREE.MeshStandardMaterial({ color: "#d7a394", roughness: 0.7 })
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 1.05, 10), mat)
  body.position.y = 0.68
  body.castShadow = true
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), mat)
  head.position.y = 1.4
  head.castShadow = true
  g.add(body, head)
  return g
}

/**
 * Manages live 8-10 player co-op sessions, pose broadcasting, SSE/polling sync,
 * and 3D avatar rendering in the shared Victoria scene.
 */
export class MultiplayerManager {
  private readonly scene: THREE.Scene
  private readonly group = new THREE.Group()
  private readonly avatars = new Map<string, RemoteAvatar>()
  private readonly modelCache = new Map<string, Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>>()
  private readonly phone = isPhoneDevice()
  private readonly onToast: (text: string) => void
  private readonly onChange: () => void
  private session: PartySession | null = null
  private closeStream: (() => void) | null = null
  private pollTimer = 0
  private lastSendMs = 0
  private lastSentKey = ""
  private pendingEmote = ""
  private heroTemplate: THREE.Group | null = null
  private heroClips: THREE.AnimationClip[] = []
  private connected = false
  private comms: CommsManager | null = null
  private localBubble: SpeechBubbleEntry | null = null

  constructor(scene: THREE.Scene, onToast: (text: string) => void, onChange: () => void) {
    this.scene = scene
    this.onToast = onToast
    this.onChange = onChange
    this.scene.add(this.group)
  }

  attachComms(comms: CommsManager): void {
    this.comms = comms
    this.comms.setSession(this.session)
  }

  showSpeechBubble(fromId: string, text: string): void {
    const now = performance.now()
    const avatar = this.avatars.get(fromId)
    if (avatar) {
      disposeSpeechBubble(avatar.root, avatar.bubble)
      const entry = createSpeechBubbleEntry(text, now)
      avatar.root.add(entry.sprite)
      avatar.bubble = entry
      return
    }
    const selfId = this.comms?.getState().selfId
    if (selfId && fromId === selfId) {
      disposeSpeechBubble(this.group, this.localBubble)
      const entry = createSpeechBubbleEntry(text, now)
      this.group.add(entry.sprite)
      this.localBubble = entry
    }
  }

  getPeerPositions(): Map<string, { x: number; y: number; z: number }> {
    const out = new Map<string, { x: number; y: number; z: number }>()
    for (const avatar of this.avatars.values()) {
      out.set(avatar.id, {
        x: avatar.root.position.x,
        y: avatar.root.position.y,
        z: avatar.root.position.z,
      })
    }
    return out
  }

  setHeroTemplate(model: THREE.Group, animations: THREE.AnimationClip[]): void {
    this.heroTemplate = model
    this.heroClips = animations
    for (const avatar of this.avatars.values()) {
      if (!avatar.modelRoot || avatar.loadedUrl === null) {
        void this.upgradeAvatarModel(avatar)
      }
    }
  }

  getSession(): PartySession | null {
    return this.session
  }

  isConnected(): boolean {
    return this.connected && !!this.session
  }

  getPlayerCount(): number {
    return this.session ? 1 + this.avatars.size : 1
  }

  getPeerNames(): string[] {
    return [...this.avatars.values()].map((a) => a.name)
  }

  sendEmote(kind: string): void {
    this.pendingEmote = `${kind}:${Date.now()}`
    this.lastSendMs = 0
  }

  async restoreSavedSession(): Promise<void> {
    const saved = loadParty()
    if (!saved) return
    try {
      const payload = await fetchPartyPoses(saved)
      this.session = saved
      this.connected = true
      this.comms?.setSession(saved)
      this.applyPayload(payload)
      this.startTransport()
      this.onChange()
    } catch {
      /* server unavailable or room expired */
    }
  }

  async createRoom(playerName: string): Promise<string> {
    const { session } = await createParty(playerName || "You")
    this.connectSession(session)
    this.onToast(`Co-op room ${session.code} ready`)
    return session.code
  }

  async joinRoom(code: string, playerName: string): Promise<void> {
    const { session } = await joinParty(code.trim().toUpperCase(), playerName || "You")
    this.connectSession(session)
    this.onToast(`Joined co-op room ${session.code}`)
  }

  async leave(): Promise<void> {
    const current = this.session
    this.disconnectTransport()
    this.session = null
    this.connected = false
    storeParty(null)
    this.comms?.setSession(null)
    this.clearAvatars()
    this.onChange()
    if (current) {
      try {
        await leaveParty(current)
      } catch {
        /* ignore */
      }
    }
  }

  private connectSession(session: PartySession): void {
    this.disconnectTransport()
    this.clearAvatars()
    this.session = session
    this.connected = true
    storeParty(session)
    this.comms?.setSession(session)
    this.startTransport()
    this.onChange()
  }

  private startTransport(): void {
    if (!this.session) return
    const sess = this.session
    this.closeStream = openPartyStream(
      sess,
      (payload) => {
        this.connected = true
        this.applyPayload(payload)
      },
      () => {
        // Fallback polling if SSE disconnects
        if (!this.pollTimer && this.session) {
          this.pollTimer = window.setInterval(() => {
            if (!this.session) return
            void fetchPartyPoses(this.session)
              .then((p) => this.applyPayload(p))
              .catch(() => {})
          }, 220)
        }
      },
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      {
        onMembers: (p) => this.comms?.handleMembersPayload(p),
        onChat: (p) => this.comms?.handleChatPayload(p),
        onDm: (p) => this.comms?.handleDmPayload(p),
        onSignal: (p) => void this.comms?.handleSignalPayload(p),
      },
    )
  }

  private disconnectTransport(): void {
    if (this.closeStream) {
      this.closeStream()
      this.closeStream = null
    }
    if (this.pollTimer) {
      window.clearInterval(this.pollTimer)
      this.pollTimer = 0
    }
  }

  private disposeAvatar(avatar: RemoteAvatar): void {
    disposeSpeechBubble(avatar.root, avatar.bubble)
    avatar.bubble = null
    disposeEmoteBadge(avatar.root, avatar.emoteBadge)
    avatar.emoteBadge = null
    this.unloadAvatarModel(avatar)
    ;(avatar.nameplateTex as THREE.CanvasTexture & { dispose(): void }).dispose()
    ;(avatar.nameplate.material as THREE.SpriteMaterial & { dispose(): void }).dispose()
    removeChild(this.group, avatar.root)
  }

  private unloadAvatarModel(avatar: RemoteAvatar): void {
    const prevUrl = avatar.loadedUrl
    if (avatar.accessories) {
      avatar.accessories.dispose()
      avatar.accessories = null
    }
    if (avatar.modelRoot) {
      removeChild(avatar.root, avatar.modelRoot)
      avatar.modelRoot = null
    }
    avatar.mixer = null
    avatar.idleAction = null
    avatar.walkAction = null
    avatar.sitAction = null
    avatar.loadedUrl = null
    if (prevUrl) this.releaseUnusedCache(prevUrl)
  }

  private releaseUnusedCache(url: string): void {
    if (url === "/models/hero_animated.glb") return
    const stillUsed = [...this.avatars.values()].some(
      (a) => a.loadedUrl === url || (a.loading && a.modelUrl === url),
    )
    if (stillUsed) return
    const cached = this.modelCache.get(url)
    this.modelCache.delete(url)
    if (!cached) return
    void cached.then((gltf) => disposeObject3D(gltf.scene)).catch(() => {})
  }

  private uniqueLoadedUrlCount(): number {
    const urls = new Set<string>()
    for (const a of this.avatars.values()) {
      if (a.loadedUrl && a.loadedUrl !== "/models/hero_animated.glb") urls.add(a.loadedUrl)
    }
    return urls.size
  }

  private clearAvatars(): void {
    for (const avatar of this.avatars.values()) {
      this.disposeAvatar(avatar)
    }
    this.avatars.clear()
    disposeSpeechBubble(this.group, this.localBubble)
    this.localBubble = null
  }

  private applyPayload(payload: PartyPosesPayload): void {
    const seen = new Set<string>()
    for (const member of payload.members) {
      seen.add(member.id)
      this.upsertAvatar(member)
    }
    let changed = false
    for (const [id, avatar] of this.avatars) {
      if (!seen.has(id)) {
        this.disposeAvatar(avatar)
        this.avatars.delete(id)
        changed = true
      }
    }
    if (changed || seen.size !== this.avatars.size) {
      this.onChange()
    }
  }

  private upsertAvatar(member: RemoteMember): void {
    const summary = member.pose.avatar ?? null
    const targetUrl = summary
      ? resolveCharacterModelUrl(normalizeCharacterSelection(summary, member.name))
      : "/models/hero_animated.glb"
    let avatar = this.avatars.get(member.id)
    if (!avatar) {
      const root = new THREE.Group()
      root.position.set(member.pose.x, member.pose.y, member.pose.z)
      root.rotation.y = member.pose.yaw
      const np = makeNameplateSprite(member.name)
      root.add(np.sprite)
      this.group.add(root)
      avatar = {
        id: member.id,
        name: member.name,
        root,
        nameplate: np.sprite,
        nameplateCanvas: np.canvas,
        nameplateTex: np.tex,
        speaking: false,
        bubble: null,
        emoteBadge: null,
        modelUrl: targetUrl,
        loadedUrl: null,
        loading: false,
        avatarSummary: summary,
        modelRoot: null,
        accessories: null,
        mixer: null,
        idleAction: null,
        walkAction: null,
        sitAction: null,
        animState: "idle",
        targetPos: new THREE.Vector3(member.pose.x, member.pose.y, member.pose.z),
        targetYaw: member.pose.yaw,
        speed: member.pose.speed,
        atSeat: member.pose.atSeat,
        map: member.pose.map,
        outfit: member.pose.outfit,
        lastEmote: "",
      }
      this.avatars.set(member.id, avatar)
      void this.upgradeAvatarModel(avatar)
      this.onChange()
    }

    avatar.targetPos.set(member.pose.x, member.pose.y, member.pose.z)
    avatar.targetYaw = member.pose.yaw
    avatar.speed = member.pose.speed
    avatar.atSeat = member.pose.atSeat
    avatar.map = member.pose.map
    const urlChanged = avatar.modelUrl !== targetUrl
    avatar.avatarSummary = summary
    avatar.modelUrl = targetUrl
    avatar.outfit = member.pose.outfit
    if (urlChanged && avatar.modelRoot) {
      this.unloadAvatarModel(avatar)
    } else {
      this.applyScarf(avatar)
    }
    if (member.pose.emote && member.pose.emote !== avatar.lastEmote) {
      avatar.lastEmote = member.pose.emote
      const kind = member.pose.emote.split(":")[0]
      const def = emoteDefById(kind)
      if (def) {
        if (typeof document !== "undefined") {
          disposeEmoteBadge(avatar.root, avatar.emoteBadge)
          avatar.emoteBadge = createEmoteBadgeSprite(def.badgeText, performance.now())
          avatar.root.add(avatar.emoteBadge.sprite)
        }
        this.onToast(`${avatar.name} ${def.toastSuffix}`)
      }
    }
  }

  private async upgradeAvatarModel(avatar: RemoteAvatar): Promise<void> {
    if (avatar.loading || avatar.modelRoot) return
    avatar.loading = true
    try {
      const wantUrl = avatar.modelUrl
      const useFallbackTemplate =
        wantUrl === "/models/hero_animated.glb" ||
        (this.phone && this.uniqueLoadedUrlCount() >= PHONE_MAX_UNIQUE_REMOTE_GLBS && !this.modelCache.has(wantUrl))

      let cloned: THREE.Group | null = null
      let clips: THREE.AnimationClip[] = []
      let resolvedUrl: string | null = null

      if (useFallbackTemplate && this.heroTemplate) {
        cloned = cloneSkinned(this.heroTemplate) as THREE.Group
        clips = this.heroClips
        resolvedUrl = "/models/hero_animated.glb"
      } else if (wantUrl !== "/models/hero_animated.glb") {
        let cached = this.modelCache.get(wantUrl)
        if (!cached) {
          cached = loadGameGltf(wantUrl)
          this.modelCache.set(wantUrl, cached)
        }
        const gltf = await cached
        if (!this.avatars.has(avatar.id) || avatar.modelUrl !== wantUrl) {
          this.releaseUnusedCache(wantUrl)
          return
        }
        cloned = cloneSkinned(gltf.scene) as THREE.Group
        clips = gltf.animations
        resolvedUrl = wantUrl
      }

      if (!cloned) {
        if (!avatar.modelRoot) {
          const fallback = makeFallbackBody()
          avatar.root.add(fallback)
          avatar.modelRoot = fallback
          avatar.loadedUrl = null
        }
        return
      }

      cloned.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = true
          obj.receiveShadow = true
          obj.frustumCulled = false
        }
      })
      avatar.root.add(cloned)
      avatar.modelRoot = cloned
      avatar.loadedUrl = resolvedUrl

      const mixer = new THREE.AnimationMixer(cloned)
      const clipMap = Object.fromEntries(clips.map((c) => [c.name, c]))
      const procedural = buildProceduralHeroClips(cloned)
      const walkClip = clipMap.walk ?? clips[0]
      const idleClip = clipMap.idle ?? (procedural.idle.tracks.length ? procedural.idle : null)
      const sitClip = clipMap.sit ?? (procedural.sit.tracks.length ? procedural.sit : null)

      avatar.walkAction = walkClip ? mixer.clipAction(walkClip) : null
      avatar.idleAction = idleClip ? mixer.clipAction(idleClip) : null
      avatar.sitAction = sitClip ? mixer.clipAction(sitClip) : null
      avatar.walkAction?.setLoop(THREE.LoopRepeat, Infinity)
      avatar.idleAction?.setLoop(THREE.LoopRepeat, Infinity)
      avatar.sitAction?.setLoop(THREE.LoopRepeat, Infinity)
      avatar.idleAction?.play()
      avatar.animState = "idle"
      avatar.mixer = mixer

      avatar.accessories = attachAvatarAccessories(cloned)
      this.applyScarf(avatar)
    } catch {
      /* ignore failed remote model fetch */
    } finally {
      avatar.loading = false
    }
  }

  private applyScarf(avatar: RemoteAvatar): void {
    if (!avatar.accessories) return
    if (avatar.avatarSummary) {
      avatar.accessories.apply(normalizeCharacterSelection(avatar.avatarSummary, avatar.name))
      return
    }
    const outfit = outfitById(avatar.outfit)
    const tint = outfit.scarf ?? (outfit.id !== "casual" ? outfit.shirt : null)
    avatar.accessories.setScarfTint(tint)
  }

  update(dt: number, nowMs: number, local: Omit<RemotePose, "emote">, hideAll: boolean): void {
    this.group.visible = !hideAll && this.isConnected()

    if (this.session) {
      const avKey = local.avatar
        ? `${local.avatar.kind}:${local.avatar.presetId ?? ""}:${local.avatar.baseModelId}:${local.avatar.scarfColour ?? ""}`
        : ""
      const key = `${local.x.toFixed(2)}|${local.y.toFixed(2)}|${local.z.toFixed(2)}|${local.yaw.toFixed(2)}|${local.speed.toFixed(1)}|${local.atSeat ? 1 : 0}|${local.map}|${local.outfit}|${avKey}|${this.pendingEmote}`
      const interval = local.speed > 0.1 || key !== this.lastSentKey ? 95 : 1500
      if (nowMs - this.lastSendMs >= interval) {
        this.lastSendMs = nowMs
        this.lastSentKey = key
        const emote = this.pendingEmote
        this.pendingEmote = ""
        void sendPartyPose(this.session, { ...local, emote }).catch(() => {})
      }
    }

    const posEase = 1 - Math.exp(-dt * 12)
    if (this.localBubble) {
      this.localBubble.sprite.position.set(local.x, local.y + 2.34, local.z)
      const remaining = this.localBubble.expiresAt - nowMs
      if (remaining <= 0) {
        disposeSpeechBubble(this.group, this.localBubble)
        this.localBubble = null
      } else if (remaining < 1000) {
        this.localBubble.mat.opacity = Math.max(0, remaining / 1000)
      }
    }
    const peerVoiceStates = this.comms?.getState().peerStates
    for (const avatar of this.avatars.values()) {
      const isSpeaking = Boolean(peerVoiceStates?.[avatar.id]?.voice.speaking)
      if (isSpeaking !== avatar.speaking) {
        avatar.speaking = isSpeaking
        drawNameplateCanvas(avatar.nameplateCanvas, avatar.name, isSpeaking)
        avatar.nameplateTex.needsUpdate = true
      }
      if (avatar.bubble) {
        const remaining = avatar.bubble.expiresAt - nowMs
        if (remaining <= 0) {
          disposeSpeechBubble(avatar.root, avatar.bubble)
          avatar.bubble = null
        } else if (remaining < 1000) {
          avatar.bubble.mat.opacity = Math.max(0, remaining / 1000)
        }
      }
      if (avatar.emoteBadge) {
        const remaining = avatar.emoteBadge.expiresAt - nowMs
        if (remaining <= 0) {
          disposeEmoteBadge(avatar.root, avatar.emoteBadge)
          avatar.emoteBadge = null
        } else {
          const ageSec = Math.max(0, (nowMs - avatar.emoteBadge.startedAt) / 1000)
          const rise = Math.min(0.24, ageSec * 0.14)
          avatar.emoteBadge.sprite.position.set(0, 2.34 + rise, 0)
          avatar.emoteBadge.mat.opacity = remaining < 800 ? Math.max(0, remaining / 800) : 1
        }
      }
      const sameSpace = avatar.map === local.map
      avatar.root.visible = sameSpace
      if (!sameSpace) continue

      const dist = Math.hypot(avatar.targetPos.x - local.x, avatar.targetPos.z - local.z)
      if ((!avatar.modelRoot || avatar.loadedUrl === null) && !avatar.loading && shouldLoadNpc(dist)) {
        void this.upgradeAvatarModel(avatar)
      } else if (avatar.loadedUrl !== null && shouldUnloadNpc(dist)) {
        this.unloadAvatarModel(avatar)
      }

      const yOffset = avatar.atSeat && avatar.modelRoot && avatar.mixer ? -0.34 : 0
      avatar.root.position.x += (avatar.targetPos.x - avatar.root.position.x) * posEase
      avatar.root.position.y += (avatar.targetPos.y + yOffset - avatar.root.position.y) * posEase
      avatar.root.position.z += (avatar.targetPos.z - avatar.root.position.z) * posEase
      let dYaw = (avatar.targetYaw - avatar.root.rotation.y + Math.PI) % (Math.PI * 2)
      if (dYaw < 0) dYaw += Math.PI * 2
      avatar.root.rotation.y += (dYaw - Math.PI) * posEase

      if (avatar.mixer) {
        const nextState: "idle" | "walk" | "sit" = avatar.atSeat ? "sit" : avatar.speed >= 0.15 ? "walk" : "idle"
        if (nextState !== avatar.animState) {
          const prev =
            avatar.animState === "sit"
              ? avatar.sitAction
              : avatar.animState === "walk"
                ? avatar.walkAction
                : avatar.idleAction
          const next =
            nextState === "sit"
              ? avatar.sitAction
              : nextState === "walk"
                ? avatar.walkAction
                : avatar.idleAction
          if (next) {
            next.enabled = true
            next.paused = false
            next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play()
            if (prev && prev !== next) prev.crossFadeTo(next, 0.2, false)
            avatar.animState = nextState
          }
        }
        if (avatar.animState === "walk" && avatar.walkAction) {
          avatar.walkAction.setEffectiveTimeScale(heroTimeScaleForSpeed(avatar.speed))
        }
        avatar.mixer.update(dt)
      }
    }
  }
}
