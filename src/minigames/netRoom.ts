import type { RealtimeChannel } from "@supabase/supabase-js"
import { getSupabaseClient } from "../supabase/client"

export type MinigameId =
  | "mystery"
  | "pinball"
  | "bus-race"
  | "heritage-lift"
  | "butter-stacker"
  | "trivia"
  | "ferry"
  | "carillon-tsunami"
  | "empress-lava"
  | "blue-bridge"

export type MinigamePlayerIdentity = {
  id: string
  name: string
  colour: string
}

export type RoomMember = {
  id: string
  name: string
  colour: string
  joinedAt: number
  ready: boolean
}

export type RoomConnectionStatus = "idle" | "connecting" | "connected" | "offline"

export type RoomBroadcastEnvelope<TPayload = unknown> = {
  type: string
  from: string
  payload: TPayload
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ"
const GUEST_ID_KEY = "lantern-days-mg-guest-id"

export function getOrCreateMinigameGuestId(): string {
  try {
    const existing = localStorage.getItem(GUEST_ID_KEY)
    if (existing && existing.length >= 6) return existing
    const next = `guest_${Math.random().toString(36).slice(2, 10)}`
    localStorage.setItem(GUEST_ID_KEY, next)
    return next
  } catch {
    return `guest_${Math.random().toString(36).slice(2, 10)}`
  }
}

export function fallbackMinigameIdentity(name = "Visitor", colour = "#f4d06f"): MinigamePlayerIdentity {
  return {
    id: getOrCreateMinigameGuestId(),
    name: name.trim().slice(0, 18) || "Visitor",
    colour,
  }
}

/**
 * Normalises a room code to uppercase alphanumeric (max 8 chars).
 * Empty or short inputs fall back to `"PUBLIC"` so friends can drop straight in.
 */
export function normalizeMinigameRoomCode(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8)
  if (!cleaned || cleaned === "PUBLIC" || cleaned.length < 4) return "PUBLIC"
  return cleaned
}

/** Generates a 4-letter unambiguous room code (no I, O, 0, or 1). */
export function createRandomRoomCode(): string {
  let code = ""
  for (let i = 0; i < 4; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]
  }
  return code
}

export function minigameChannelName(gameId: MinigameId, roomCode: string): string {
  return `minigame:${gameId}:${normalizeMinigameRoomCode(roomCode)}`
}

/**
 * Deterministic host election: earliest `joinedAt` wins, breaking ties by lowest `id`.
 * Automatically fails over when the current host leaves the room.
 */
export function electRoomHost(members: readonly RoomMember[]): string | null {
  if (!members.length) return null
  let host = members[0]
  for (let i = 1; i < members.length; i++) {
    const m = members[i]
    if (m.joinedAt < host.joinedAt || (m.joinedAt === host.joinedAt && m.id < host.id)) {
      host = m
    }
  }
  return host.id
}

/** Caps high-frequency broadcast sends while letting critical events bypass immediately. */
export class ThrottledSender {
  private lastSentMs = 0
  private readonly minIntervalMs: number

  constructor(minIntervalMs: number) {
    this.minIntervalMs = Math.max(0, minIntervalMs)
  }

  canSend(nowMs: number, force = false): boolean {
    if (force || nowMs - this.lastSentMs >= this.minIntervalMs) {
      this.lastSentMs = nowMs
      return true
    }
    return false
  }

  reset(): void {
    this.lastSentMs = 0
  }
}

export type MinigameRoomCallbacks = {
  onStatus?: (status: RoomConnectionStatus, roomCode: string) => void
  onMembers?: (members: RoomMember[], hostId: string | null) => void
  onMessage?: (envelope: RoomBroadcastEnvelope) => void
}

/**
 * Reusable zero-sleep Supabase Realtime room client for all 7 minigames.
 * Degrades cleanly to `"offline"` when Supabase env vars are not configured.
 */
export class MinigameRoomClient {
  readonly gameId: MinigameId
  readonly self: MinigamePlayerIdentity
  private readonly callbacks: MinigameRoomCallbacks
  private channel: RealtimeChannel | null = null
  private status: RoomConnectionStatus = "idle"
  private roomCode = ""
  private members: RoomMember[] = []
  private joinedAt = 0
  private ready = false
  private disposed = false

  constructor(gameId: MinigameId, self: MinigamePlayerIdentity, callbacks: MinigameRoomCallbacks = {}) {
    this.gameId = gameId
    this.self = {
      id: self.id || getOrCreateMinigameGuestId(),
      name: self.name.trim().slice(0, 18) || "Visitor",
      colour: self.colour || "#f4d06f",
    }
    this.callbacks = callbacks
  }

  getStatus(): RoomConnectionStatus {
    return this.status
  }

  getRoomCode(): string {
    return this.roomCode
  }

  getMembers(): RoomMember[] {
    return this.members
  }

  getHostId(): string | null {
    return electRoomHost(this.members)
  }

  isHost(): boolean {
    return this.getHostId() === this.self.id
  }

  isConnected(): boolean {
    return this.status === "connected"
  }

  join(rawCode: string): RoomConnectionStatus {
    if (this.disposed) return "idle"
    const code = normalizeMinigameRoomCode(rawCode)
    if (this.channel && this.roomCode === code && (this.status === "connected" || this.status === "connecting")) {
      return this.status
    }
    this.leave()
    this.roomCode = code

    const sb = getSupabaseClient()
    if (!sb) {
      this.status = "offline"
      this.members = [{ ...this.self, joinedAt: Date.now(), ready: true }]
      this.callbacks.onStatus?.("offline", code)
      this.callbacks.onMembers?.(this.members, this.self.id)
      return "offline"
    }

    this.joinedAt = Date.now()
    this.ready = true
    this.status = "connecting"
    this.callbacks.onStatus?.("connecting", code)

    const ch = sb.channel(minigameChannelName(this.gameId, code), {
      config: {
        presence: { key: this.self.id },
        broadcast: { self: false },
      },
    })

    ch.on("presence", { event: "sync" }, () => {
      if (this.disposed || this.channel !== ch) return
      const state = ch.presenceState<RoomMember>()
      const next: RoomMember[] = []
      for (const entries of Object.values(state)) {
        const latest = entries[entries.length - 1]
        if (latest && typeof latest.id === "string") {
          next.push({
            id: latest.id,
            name: typeof latest.name === "string" && latest.name.trim() ? latest.name.trim().slice(0, 18) : "Visitor",
            colour: typeof latest.colour === "string" ? latest.colour : "#f4d06f",
            joinedAt: typeof latest.joinedAt === "number" ? latest.joinedAt : 0,
            ready: latest.ready !== false,
          })
        }
      }
      next.sort((a, b) => a.joinedAt - b.joinedAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      this.members = next
      this.callbacks.onMembers?.(next, electRoomHost(next))
    })

    ch.on("broadcast", { event: "msg" }, ({ payload }) => {
      if (this.disposed || this.channel !== ch) return
      if (!payload || typeof payload !== "object") return
      const env = payload as Partial<RoomBroadcastEnvelope>
      if (typeof env.type !== "string" || typeof env.from !== "string") return
      this.callbacks.onMessage?.({ type: env.type, from: env.from, payload: env.payload })
    })

    ch.subscribe((subStatus) => {
      if (this.disposed || this.channel !== ch) return
      if (subStatus === "SUBSCRIBED") {
        this.status = "connected"
        void ch.track({
          id: this.self.id,
          name: this.self.name,
          colour: this.self.colour,
          joinedAt: this.joinedAt,
          ready: this.ready,
        })
        this.callbacks.onStatus?.("connected", code)
      } else if (subStatus === "CHANNEL_ERROR" || subStatus === "TIMED_OUT") {
        this.status = "offline"
        this.callbacks.onStatus?.("offline", code)
      }
    })

    this.channel = ch
    return this.status
  }

  setReady(ready: boolean): void {
    this.ready = ready
    if (this.channel && this.status === "connected") {
      void this.channel.track({
        id: this.self.id,
        name: this.self.name,
        colour: this.self.colour,
        joinedAt: this.joinedAt,
        ready: this.ready,
      })
    }
  }

  send<TPayload = unknown>(type: string, payload: TPayload): boolean {
    if (this.disposed || !this.channel || this.status !== "connected") return false
    const envelope: RoomBroadcastEnvelope<TPayload> = {
      type,
      from: this.self.id,
      payload,
    }
    void this.channel.send({
      type: "broadcast",
      event: "msg",
      payload: envelope,
    })
    return true
  }

  leave(): void {
    if (this.channel) {
      const ch = this.channel
      this.channel = null
      try {
        void ch.untrack()
      } catch {
        /* ignore */
      }
      const sb = getSupabaseClient()
      if (sb) {
        void sb.removeChannel(ch)
      } else {
        void ch.unsubscribe()
      }
    }
    this.roomCode = ""
    this.members = []
    if (this.status !== "idle") {
      this.status = "idle"
      this.callbacks.onStatus?.("idle", "")
      this.callbacks.onMembers?.([], null)
    }
  }

  dispose(): void {
    this.disposed = true
    this.leave()
  }
}
