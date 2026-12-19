import * as THREE from "three"
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js"
import { outfitById } from "../content/config"
import { buildProceduralHeroClips } from "../world/heroAnims"
import { heroTimeScaleForSpeed } from "./controls"
import {
  createParty,
  fetchPartyPoses,
  joinParty,
  leaveParty,
  loadParty,
  openPartyStream,
  sendPartyPose,
  storeParty,
  type PartyPosesPayload,
  type PartySession,
  type RemoteMember,
  type RemotePose,
} from "./party"

interface RemoteAvatar {
  id: string
  name: string
  root: THREE.Group
  modelRoot: THREE.Object3D | null
  mixer: THREE.AnimationMixer | null
  idleAction: THREE.AnimationAction | null
  walkAction: THREE.AnimationAction | null
  sitAction: THREE.AnimationAction | null
  animState: "idle" | "walk" | "sit"
  scarfGroup: THREE.Group | null
  scarfMat: THREE.MeshStandardMaterial | null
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

function makeNameplateSprite(name: string): THREE.Sprite {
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
    ctx.fillText(name.slice(0, 16), 128, 33)
  }
  const tex = new THREE.CanvasTexture(canvas)
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })
  const sprite = new THREE.Sprite(mat)
  sprite.position.set(0, 1.88, 0)
  sprite.scale.set(1.2, 0.3, 1)
  return sprite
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

  constructor(scene: THREE.Scene, onToast: (text: string) => void, onChange: () => void) {
    this.scene = scene
    this.onToast = onToast
    this.onChange = onChange
    this.scene.add(this.group)
  }

  setHeroTemplate(model: THREE.Group, animations: THREE.AnimationClip[]): void {
    this.heroTemplate = model
    this.heroClips = animations
    for (const avatar of this.avatars.values()) {
      this.upgradeAvatarModel(avatar)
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

  private clearAvatars(): void {
    for (const avatar of this.avatars.values()) {
      removeChild(this.group, avatar.root)
    }
    this.avatars.clear()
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
        removeChild(this.group, avatar.root)
        this.avatars.delete(id)
        changed = true
      }
    }
    if (changed || seen.size !== this.avatars.size) {
      this.onChange()
    }
  }

  private upsertAvatar(member: RemoteMember): void {
    let avatar = this.avatars.get(member.id)
    if (!avatar) {
      const root = new THREE.Group()
      root.position.set(member.pose.x, member.pose.y, member.pose.z)
      root.rotation.y = member.pose.yaw
      root.add(makeNameplateSprite(member.name))
      this.group.add(root)
      avatar = {
        id: member.id,
        name: member.name,
        root,
        modelRoot: null,
        mixer: null,
        idleAction: null,
        walkAction: null,
        sitAction: null,
        animState: "idle",
        scarfGroup: null,
        scarfMat: null,
        targetPos: new THREE.Vector3(member.pose.x, member.pose.y, member.pose.z),
        targetYaw: member.pose.yaw,
        speed: member.pose.speed,
        atSeat: member.pose.atSeat,
        map: member.pose.map,
        outfit: member.pose.outfit,
        lastEmote: "",
      }
      this.avatars.set(member.id, avatar)
      this.upgradeAvatarModel(avatar)
      this.onChange()
    }

    avatar.targetPos.set(member.pose.x, member.pose.y, member.pose.z)
    avatar.targetYaw = member.pose.yaw
    avatar.speed = member.pose.speed
    avatar.atSeat = member.pose.atSeat
    avatar.map = member.pose.map
    if (avatar.outfit !== member.pose.outfit) {
      avatar.outfit = member.pose.outfit
      this.applyScarf(avatar)
    }
    if (member.pose.emote && member.pose.emote !== avatar.lastEmote) {
      avatar.lastEmote = member.pose.emote
      const kind = member.pose.emote.split(":")[0]
      if (kind === "wave") this.onToast(`${avatar.name} waves hello`)
    }
  }

  private upgradeAvatarModel(avatar: RemoteAvatar): void {
    if (avatar.modelRoot) {
      removeChild(avatar.root, avatar.modelRoot)
      avatar.modelRoot = null
      avatar.mixer = null
    }
    if (!this.heroTemplate) {
      const fallback = makeFallbackBody()
      avatar.root.add(fallback)
      avatar.modelRoot = fallback
      return
    }
    const cloned = cloneSkinned(this.heroTemplate) as THREE.Group
    cloned.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true
        obj.receiveShadow = true
        obj.frustumCulled = false
      }
    })
    avatar.root.add(cloned)
    avatar.modelRoot = cloned

    const mixer = new THREE.AnimationMixer(cloned)
    const clipMap = Object.fromEntries(this.heroClips.map((c) => [c.name, c]))
    const procedural = buildProceduralHeroClips(cloned)
    const walkClip = clipMap.walk ?? this.heroClips[0]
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

    let neckBone: THREE.Object3D | null = null
    cloned.traverse((obj) => {
      const named = obj as THREE.Object3D & { name?: string }
      if (!neckBone && (named.name === "mixamorigNeck" || named.name === "mixamorig:Neck")) {
        neckBone = obj
      }
    })
    if (neckBone) {
      const scarfMat = new THREE.MeshStandardMaterial({ color: "#81766a", roughness: 0.85, metalness: 0.02 })
      const scarfGroup = new THREE.Group()
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.026, 8, 20), scarfMat)
      collar.rotation.x = Math.PI / 2 - 0.12
      collar.position.set(0, 0.02, 0.01)
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.22, 0.022), scarfMat)
      tail.position.set(0.045, -0.09, 0.095)
      tail.rotation.set(-0.18, 0, -0.1)
      scarfGroup.add(collar, tail)
      ;(neckBone as THREE.Object3D).add(scarfGroup)
      avatar.scarfGroup = scarfGroup
      avatar.scarfMat = scarfMat
      this.applyScarf(avatar)
    }
  }

  private applyScarf(avatar: RemoteAvatar): void {
    if (!avatar.scarfGroup || !avatar.scarfMat) return
    const outfit = outfitById(avatar.outfit)
    const tint = outfit.scarf ?? (outfit.id !== "casual" ? outfit.shirt : null)
    avatar.scarfGroup.visible = !!tint
    if (tint) avatar.scarfMat.color.set(tint)
  }

  update(dt: number, nowMs: number, local: Omit<RemotePose, "emote">, hideAll: boolean): void {
    this.group.visible = !hideAll && this.isConnected()

    if (this.session) {
      const key = `${local.x.toFixed(2)}|${local.y.toFixed(2)}|${local.z.toFixed(2)}|${local.yaw.toFixed(2)}|${local.speed.toFixed(1)}|${local.atSeat ? 1 : 0}|${local.map}|${local.outfit}|${this.pendingEmote}`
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
    for (const avatar of this.avatars.values()) {
      const sameSpace = avatar.map === local.map
      avatar.root.visible = sameSpace
      if (!sameSpace) continue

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
