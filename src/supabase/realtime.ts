import type { RealtimeChannel } from "@supabase/supabase-js"
import type { CharacterSelection } from "../content/characters"
import { getSupabaseClient } from "./client"

export type PublicPresenceMeta = {
  uid: string
  name: string
  kind: "preset" | "custom"
  presetId: string | null
  baseModelId: string
  scarfColour: string | null
}

/** Compact position broadcast packet to stay well under Supabase Realtime limits. */
export type PublicPosePacket = {
  id: string
  x: number
  y: number
  z: number
  yaw: number
  vx: number
  vz: number
  s: number
  seat: boolean
  map: string
  em: string
  name?: string
  av?: {
    kind: "preset" | "custom"
    presetId: string | null
    baseModelId: string
    scarfColour: string | null
  }
}

const INTERIOR_MAPS = new Set(["claremont", "pace", "ballet", "mayfair", "uptown", "village", "studio"])

/** Maps a world zone to its Realtime channel so indoor players do not consume outdoor bandwidth. */
export function realtimeChannelName(map: string): string {
  if (INTERIOR_MAPS.has(map)) return `public:victoria:room:${map}`
  return "public:victoria:outdoor"
}

/**
 * Adaptive broadcast interval to keep total Realtime traffic well below 100 msg/s.
 * - < 15 players: 250 ms (4 Hz)
 * - 15 to 29 players: 400 ms (2.5 Hz)
 * - 30+ players: 500 ms (2 Hz)
 */
export function broadcastIntervalMs(peerCount: number): number {
  if (peerCount >= 30) return 500
  if (peerCount >= 15) return 400
  return 250
}

/** Returns true when a pose packet should be broadcast (suppresses repeated stationary packets). */
export function shouldBroadcastPose(input: {
  nowMs: number
  lastSentMs: number
  peerCount: number
  moving: boolean
  wasMoving: boolean
  yawDelta: number
  emote: string
  seatChanged: boolean
  force?: boolean
}): boolean {
  if (input.force || input.emote || input.seatChanged) return true
  const interval = broadcastIntervalMs(input.peerCount)
  if (input.moving) return input.nowMs - input.lastSentMs >= interval
  if (input.wasMoving) return true // Send one final settled speed=0 packet when stopping
  if (Math.abs(input.yawDelta) >= 0.35 && input.nowMs - input.lastSentMs >= interval) return true
  return false
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100
}

export type PublicRealtimeCallbacks = {
  onPresenceSync: (members: PublicPresenceMeta[]) => void
  onPose: (packet: PublicPosePacket) => void
  onStatusChange?: (connected: boolean, count: number) => void
}

export class PublicRealtimeClient {
  private channel: RealtimeChannel | null = null
  private currentChannelName = ""
  private selfMeta: PublicPresenceMeta | null = null
  private callbacks: PublicRealtimeCallbacks
  private peerCount = 1
  private connected = false
  private lastSentMs = 0
  private lastSentYaw = 0
  private wasMoving = false
  private lastSeat = false
  private forcePoseNext = false
  private knownPeerUids = new Set<string>()

  constructor(callbacks: PublicRealtimeCallbacks) {
    this.callbacks = callbacks
  }

  isConnected(): boolean {
    return this.connected
  }

  getOnlineCount(): number {
    return this.peerCount
  }

  connect(map: string, meta: PublicPresenceMeta): void {
    const sb = getSupabaseClient()
    if (!sb) return
    this.selfMeta = meta
    const nextName = realtimeChannelName(map)
    if (this.channel && this.currentChannelName === nextName) {
      void this.channel.track(meta)
      return
    }
    this.disconnect()
    this.currentChannelName = nextName
    const ch = sb.channel(nextName, {
      config: {
        presence: { key: meta.uid },
        broadcast: { self: false },
      },
    })

    ch.on("presence", { event: "sync" }, () => {
      const state = ch.presenceState<PublicPresenceMeta>()
      const list: PublicPresenceMeta[] = []
      const nextUids = new Set<string>()
      for (const entries of Object.values(state)) {
        const latest = entries[entries.length - 1]
        if (latest && typeof latest.uid === "string") {
          list.push(latest)
          if (latest.uid !== meta.uid) {
            nextUids.add(latest.uid)
            if (!this.knownPeerUids.has(latest.uid)) this.forcePoseNext = true
          }
        }
      }
      this.knownPeerUids = nextUids
      this.peerCount = Math.max(1, list.length)
      this.callbacks.onPresenceSync(list)
      this.callbacks.onStatusChange?.(this.connected, this.peerCount)
    })

    ch.on("broadcast", { event: "pos" }, ({ payload }) => {
      if (!payload || typeof payload !== "object") return
      const p = payload as Partial<PublicPosePacket>
      if (typeof p.id !== "string" || typeof p.x !== "number" || typeof p.z !== "number") return
      const av =
        p.av && typeof p.av === "object"
          ? {
              kind: (p.av.kind === "preset" ? "preset" : "custom") as "preset" | "custom",
              presetId: typeof p.av.presetId === "string" ? p.av.presetId : null,
              baseModelId: typeof p.av.baseModelId === "string" ? p.av.baseModelId : "hero",
              scarfColour: typeof p.av.scarfColour === "string" ? p.av.scarfColour : null,
            }
          : undefined
      this.callbacks.onPose({
        id: p.id,
        x: p.x,
        y: typeof p.y === "number" ? p.y : 0,
        z: p.z,
        yaw: typeof p.yaw === "number" ? p.yaw : 0,
        vx: typeof p.vx === "number" ? p.vx : 0,
        vz: typeof p.vz === "number" ? p.vz : 0,
        s: typeof p.s === "number" ? p.s : 0,
        seat: Boolean(p.seat),
        map: typeof p.map === "string" ? p.map : "chinatown",
        em: typeof p.em === "string" ? p.em : "",
        name: typeof p.name === "string" && p.name.trim() ? p.name.trim() : undefined,
        av,
      })
    })

    ch.subscribe((status) => {
      this.connected = status === "SUBSCRIBED"
      if (this.connected && this.selfMeta) {
        this.forcePoseNext = true
        void ch.track(this.selfMeta)
      }
      this.callbacks.onStatusChange?.(this.connected, this.peerCount)
    })

    this.channel = ch
  }

  updatePresenceCharacter(selection: CharacterSelection): void {
    if (!this.selfMeta || !this.channel || !this.connected) return
    this.selfMeta = {
      ...this.selfMeta,
      name: selection.name,
      kind: selection.kind,
      presetId: selection.presetId,
      baseModelId: selection.baseModelId,
      scarfColour: selection.scarfColour,
    }
    this.forcePoseNext = true
    void this.channel.track(this.selfMeta)
  }

  maybeBroadcastPose(
    nowMs: number,
    pose: {
      x: number
      y: number
      z: number
      yaw: number
      vx: number
      vz: number
      speed: number
      atSeat: boolean
      map: string
      emote: string
    },
  ): boolean {
    if (!this.channel || !this.connected || !this.selfMeta) return false
    const moving = pose.speed >= 0.08
    const yawDelta = Math.atan2(
      Math.sin(pose.yaw - this.lastSentYaw),
      Math.cos(pose.yaw - this.lastSentYaw),
    )
    const seatChanged = pose.atSeat !== this.lastSeat
    const ok = shouldBroadcastPose({
      nowMs,
      lastSentMs: this.lastSentMs,
      peerCount: this.peerCount,
      moving,
      wasMoving: this.wasMoving,
      yawDelta,
      emote: pose.emote,
      seatChanged,
      force: this.forcePoseNext,
    })
    if (!ok) return false

    this.lastSentMs = nowMs
    this.lastSentYaw = pose.yaw
    this.wasMoving = moving
    this.lastSeat = pose.atSeat
    this.forcePoseNext = false

    const packet: PublicPosePacket = {
      id: this.selfMeta.uid,
      x: round2(pose.x),
      y: round2(pose.y),
      z: round2(pose.z),
      yaw: round2(pose.yaw),
      vx: round2(pose.vx),
      vz: round2(pose.vz),
      s: round2(pose.speed),
      seat: pose.atSeat,
      map: pose.map,
      em: pose.emote,
      name: this.selfMeta.name,
      av: {
        kind: this.selfMeta.kind,
        presetId: this.selfMeta.presetId,
        baseModelId: this.selfMeta.baseModelId,
        scarfColour: this.selfMeta.scarfColour,
      },
    }
    void this.channel.send({ type: "broadcast", event: "pos", payload: packet })
    return true
  }

  disconnect(): void {
    if (this.channel) {
      const sb = getSupabaseClient()
      void sb?.removeChannel(this.channel)
      this.channel = null
    }
    this.currentChannelName = ""
    this.connected = false
    this.peerCount = 1
    this.forcePoseNext = false
    this.knownPeerUids.clear()
    this.callbacks.onStatusChange?.(false, 1)
  }
}
