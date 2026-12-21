import {
  sendPartyChat,
  sendPartyDm,
  sendPartySignal,
  type PartyChatMessage,
  type PartyChatPayload,
  type PartyDmMessage,
  type PartyDmPayload,
  type PartyMemberSummary,
  type PartyMembersPayload,
  type PartySession,
  type PartySignalPayload,
  type PartyVoiceState,
} from "./party"

export const INBOX_STORAGE_KEY = "lantern_days_inbox_v1"

export type VoiceMode = "ptt" | "open"

export type StoredInbox = {
  messages: PartyDmMessage[]
  unreadByPeer: Record<string, number>
}

export type PeerVoiceInfo = {
  id: string
  name: string
  voice: PartyVoiceState
  connected: boolean
  localMuted: boolean
}

export type CommsState = {
  inRoom: boolean
  selfId: string
  selfName: string
  members: PartyMemberSummary[]
  chatMessages: PartyChatMessage[]
  dmMessages: PartyDmMessage[]
  unreadByPeer: Record<string, number>
  totalUnread: number
  activeDmPeerId: string | null
  voiceEnabled: boolean
  voiceMode: VoiceMode
  pttActive: boolean
  selfMuted: boolean
  deafened: boolean
  selfSpeaking: boolean
  proximityEnabled: boolean
  forceRoomWide: boolean
  micError: string
  peerStates: Record<string, PeerVoiceInfo>
}

const ICE_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
}

interface PeerConnectionEntry {
  peerId: string
  pc: RTCPeerConnection
  makingOffer: boolean
  ignoreOffer: boolean
  audioEl: HTMLAudioElement | null
  gainNode: GainNode | null
  sourceNode: MediaStreamAudioSourceNode | null
  remoteStream: MediaStream | null
}

function loadInbox(): StoredInbox {
  try {
    const raw = localStorage.getItem(INBOX_STORAGE_KEY)
    if (!raw) return { messages: [], unreadByPeer: {} }
    const parsed = JSON.parse(raw) as Partial<StoredInbox>
    return {
      messages: Array.isArray(parsed.messages) ? parsed.messages.slice(-200) : [],
      unreadByPeer: parsed.unreadByPeer && typeof parsed.unreadByPeer === "object" ? { ...parsed.unreadByPeer } : {},
    }
  } catch {
    return { messages: [], unreadByPeer: {} }
  }
}

function saveInbox(inbox: StoredInbox): void {
  try {
    localStorage.setItem(
      INBOX_STORAGE_KEY,
      JSON.stringify({
        messages: inbox.messages.slice(-200),
        unreadByPeer: inbox.unreadByPeer,
      }),
    )
  } catch {
    /* ignore storage quota errors */
  }
}

/**
 * Pure helper for proximity voice gain (1.0 within 8 m, smooth fade to 0.0 at 40 m).
 */
export function computeProximityGain(distanceM: number, proximityEnabled: boolean, forceRoomWide: boolean): number {
  if (!proximityEnabled || forceRoomWide) return 1
  if (!Number.isFinite(distanceM) || distanceM <= 8) return 1
  if (distanceM >= 40) return 0
  const t = (distanceM - 8) / (40 - 8)
  return 1 - t * t * (3 - 2 * t)
}

/**
 * Coordinates live room chat, persisted DM inbox, and WebRTC mesh voice chat.
 */
export class CommsManager {
  private session: PartySession | null = null
  private selfId = ""
  private selfName = ""
  private members: PartyMemberSummary[] = []
  private chatMessages: PartyChatMessage[] = []
  private readonly chatIds = new Set<string>()
  private inbox: StoredInbox = loadInbox()
  private readonly dmIds = new Set<string>(this.inbox.messages.map((m) => m.id))
  private activeDmPeerId: string | null = null
  private panelOpen = false
  private activeTab: "chat" | "inbox" = "chat"

  // Voice state
  private voiceEnabled = false
  private voiceMode: VoiceMode = "ptt"
  private pttActive = false
  private selfMuted = false
  private deafened = false
  private selfSpeaking = false
  private proximityEnabled = true
  private forceRoomWide = false
  private micError = ""

  private localStream: MediaStream | null = null
  private audioCtx: AudioContext | null = null
  private analyser: AnalyserNode | null = null
  private analyserData: Uint8Array<ArrayBuffer> | null = null
  private speakingTimer: ReturnType<typeof setInterval> | null = null
  private readonly peers = new Map<string, PeerConnectionEntry>()
  private readonly localPeerMuted = new Map<string, boolean>()
  private readonly peerVoiceState = new Map<string, PartyVoiceState>()
  private lastSentVoiceKey = ""

  private readonly onStateChange: () => void
  private readonly onBubbleMessage: (msg: PartyChatMessage) => void
  private readonly onToast: (text: string) => void

  constructor(opts: {
    onStateChange: () => void
    onBubbleMessage: (msg: PartyChatMessage) => void
    onToast: (text: string) => void
  }) {
    this.onStateChange = opts.onStateChange
    this.onBubbleMessage = opts.onBubbleMessage
    this.onToast = opts.onToast
  }

  setPanelView(open: boolean, tab: "chat" | "inbox"): void {
    this.panelOpen = open
    this.activeTab = tab
    if (open && tab === "inbox" && this.activeDmPeerId) {
      this.markThreadRead(this.activeDmPeerId)
    }
  }

  setActiveDmPeer(peerId: string | null): void {
    this.activeDmPeerId = peerId
    if (peerId && this.panelOpen && this.activeTab === "inbox") {
      this.markThreadRead(peerId)
    }
    this.onStateChange()
  }

  markThreadRead(peerId: string): void {
    if (!this.inbox.unreadByPeer[peerId]) return
    delete this.inbox.unreadByPeer[peerId]
    saveInbox(this.inbox)
    this.onStateChange()
  }

  setSession(session: PartySession | null, selfName = ""): void {
    const changed = this.session?.code !== session?.code || this.session?.token !== session?.token
    this.session = session
    if (selfName) this.selfName = selfName
    if (!session) {
      this.disableVoice()
      this.selfId = ""
      this.members = []
      this.chatMessages = []
      this.chatIds.clear()
      this.peerVoiceState.clear()
      this.onStateChange()
      return
    }
    if (changed) {
      this.chatMessages = []
      this.chatIds.clear()
      this.members = []
      this.peerVoiceState.clear()
      this.onStateChange()
    }
  }

  handleMembersPayload(payload: PartyMembersPayload): void {
    if (payload.selfId) this.selfId = payload.selfId
    this.members = payload.members
    const activeIds = new Set(payload.members.map((m) => m.id))
    for (const m of payload.members) {
      this.peerVoiceState.set(m.id, m.voice)
      if (m.id === this.selfId) this.selfName = m.name
    }
    for (const [peerId] of this.peers) {
      if (!activeIds.has(peerId)) this.closePeer(peerId)
    }
    if (this.voiceEnabled) {
      this.syncPeerConnections()
    }
    this.onStateChange()
  }

  handleChatPayload(payload: PartyChatPayload): void {
    if (Array.isArray(payload.history)) {
      for (const msg of payload.history) {
        if (!this.chatIds.has(msg.id)) {
          this.chatIds.add(msg.id)
          this.chatMessages.push(msg)
        }
      }
      if (this.chatMessages.length > 80) {
        this.chatMessages.splice(0, this.chatMessages.length - 80)
      }
      this.onStateChange()
      return
    }
    if (payload.message && !this.chatIds.has(payload.message.id)) {
      this.chatIds.add(payload.message.id)
      this.chatMessages.push(payload.message)
      if (this.chatMessages.length > 80) this.chatMessages.shift()
      this.onBubbleMessage(payload.message)
      this.onStateChange()
    }
  }

  handleDmPayload(payload: PartyDmPayload): void {
    const incoming = Array.isArray(payload.history)
      ? payload.history
      : payload.message
        ? [payload.message]
        : []
    let added = false
    const isHistory = Array.isArray(payload.history)
    for (const dm of incoming) {
      if (this.dmIds.has(dm.id)) continue
      this.dmIds.add(dm.id)
      this.inbox.messages.push(dm)
      added = true
      if (!isHistory && dm.fromId !== this.selfId) {
        const viewingThread = this.panelOpen && this.activeTab === "inbox" && this.activeDmPeerId === dm.fromId
        if (!viewingThread) {
          this.inbox.unreadByPeer[dm.fromId] = (this.inbox.unreadByPeer[dm.fromId] ?? 0) + 1
          this.onToast(`New DM from ${dm.fromName}`)
        }
      }
    }
    if (added) {
      if (this.inbox.messages.length > 200) {
        this.inbox.messages.splice(0, this.inbox.messages.length - 200)
      }
      saveInbox(this.inbox)
      this.onStateChange()
    }
  }

  async handleSignalPayload(signal: PartySignalPayload): Promise<void> {
    if (signal.kind === "voice_state") {
      this.peerVoiceState.set(signal.fromId, {
        speaking: Boolean(signal.speaking),
        muted: Boolean(signal.muted),
        enabled: Boolean(signal.enabled),
      })
      if (this.voiceEnabled && signal.enabled && signal.fromId !== this.selfId && !this.peers.has(signal.fromId)) {
        this.ensurePeerConnection(signal.fromId)
      }
      this.onStateChange()
      return
    }
    if (!this.voiceEnabled || !this.session || signal.fromId === this.selfId) return
    const entry = this.ensurePeerConnection(signal.fromId)
    if (!entry) return
    const pc = entry.pc
    try {
      if (signal.kind === "offer" || signal.kind === "answer") {
        const description = signal.payload as RTCSessionDescriptionInit
        const polite = this.selfId < signal.fromId
        const offerCollision = description.type === "offer" && (entry.makingOffer || pc.signalingState !== "stable")
        entry.ignoreOffer = !polite && offerCollision
        if (entry.ignoreOffer) return
        await pc.setRemoteDescription(description)
        if (description.type === "offer") {
          await pc.setLocalDescription()
          if (pc.localDescription) {
            await sendPartySignal(this.session, "answer", {
              toId: signal.fromId,
              payload: pc.localDescription.toJSON(),
            })
          }
        }
      } else if (signal.kind === "ice" && signal.payload) {
        try {
          await pc.addIceCandidate(signal.payload as RTCIceCandidateInit)
        } catch (err) {
          if (!entry.ignoreOffer) throw err
        }
      }
    } catch {
      /* ignore transient WebRTC negotiation error */
    }
  }

  async sendChat(text: string): Promise<boolean> {
    if (!this.session) {
      this.onToast("Join or create a Family Room first.")
      return false
    }
    const clean = text.trim()
    if (!clean) return false
    try {
      const msg = await sendPartyChat(this.session, clean)
      if (!this.chatIds.has(msg.id)) {
        this.chatIds.add(msg.id)
        this.chatMessages.push(msg)
        if (this.chatMessages.length > 80) this.chatMessages.shift()
        this.onBubbleMessage(msg)
        this.onStateChange()
      }
      return true
    } catch (err) {
      this.onToast(err instanceof Error ? err.message : "Could not send chat message.")
      return false
    }
  }

  async sendDm(toId: string, text: string): Promise<boolean> {
    if (!this.session) {
      this.onToast("Join or create a Family Room first.")
      return false
    }
    const clean = text.trim()
    if (!clean || !toId) return false
    try {
      const dm = await sendPartyDm(this.session, toId, clean)
      if (!this.dmIds.has(dm.id)) {
        this.dmIds.add(dm.id)
        this.inbox.messages.push(dm)
        if (this.inbox.messages.length > 200) this.inbox.messages.shift()
        saveInbox(this.inbox)
        this.onStateChange()
      }
      return true
    } catch (err) {
      this.onToast(err instanceof Error ? err.message : "Could not send direct message.")
      return false
    }
  }

  async enableVoice(): Promise<boolean> {
    if (!this.session) {
      this.onToast("Join a Family Room to use voice chat.")
      return false
    }
    if (this.voiceEnabled) return true
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === "undefined") {
      this.micError = "Voice chat is not supported in this browser."
      this.onToast(this.micError)
      this.onStateChange()
      return false
    }
    try {
      this.micError = ""
      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
      const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (AudioCtor) {
        this.audioCtx = new AudioCtor()
        if (this.audioCtx.state === "suspended") await this.audioCtx.resume().catch(() => {})
        const src = this.audioCtx.createMediaStreamSource(this.localStream)
        this.analyser = this.audioCtx.createAnalyser()
        this.analyser.fftSize = 256
        this.analyserData = new Uint8Array(new ArrayBuffer(this.analyser.fftSize))
        src.connect(this.analyser)
      }
      this.voiceEnabled = true
      this.applyLocalTrackEnabled()
      this.startSpeakingMonitor()
      this.syncPeerConnections()
      this.broadcastVoiceState()
      this.onStateChange()
      return true
    } catch {
      this.micError = "Microphone permission was denied or unavailable."
      this.onToast(this.micError)
      this.disableVoice()
      return false
    }
  }

  disableVoice(): void {
    const wasEnabled = this.voiceEnabled
    this.voiceEnabled = false
    this.selfSpeaking = false
    this.pttActive = false
    if (this.speakingTimer) {
      clearInterval(this.speakingTimer)
      this.speakingTimer = null
    }
    for (const peerId of [...this.peers.keys()]) {
      this.closePeer(peerId)
    }
    if (this.localStream) {
      for (const track of this.localStream.getTracks()) track.stop()
      this.localStream = null
    }
    this.analyser = null
    this.analyserData = null
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {})
      this.audioCtx = null
    }
    if (wasEnabled && this.session) {
      this.broadcastVoiceState()
    }
    this.onStateChange()
  }

  setVoiceMode(mode: VoiceMode): void {
    this.voiceMode = mode
    this.applyLocalTrackEnabled()
    this.broadcastVoiceState()
    this.onStateChange()
  }

  setPttActive(active: boolean): void {
    if (this.pttActive === active) return
    this.pttActive = active
    this.applyLocalTrackEnabled()
    this.broadcastVoiceState()
    this.onStateChange()
  }

  toggleMute(): void {
    this.selfMuted = !this.selfMuted
    this.applyLocalTrackEnabled()
    this.broadcastVoiceState()
    this.onStateChange()
  }

  toggleDeafen(): void {
    this.deafened = !this.deafened
    this.onStateChange()
  }

  setPeerMuted(peerId: string, muted: boolean): void {
    this.localPeerMuted.set(peerId, muted)
    this.onStateChange()
  }

  setProximityEnabled(enabled: boolean): void {
    this.proximityEnabled = enabled
    this.onStateChange()
  }

  setForceRoomWide(force: boolean): void {
    if (this.forceRoomWide === force) return
    this.forceRoomWide = force
  }

  updateProximity(
    selfPos: { x: number; y: number; z: number },
    peerPositions: Map<string, { x: number; y: number; z: number }>,
  ): void {
    for (const [peerId, entry] of this.peers) {
      const muted = this.deafened || Boolean(this.localPeerMuted.get(peerId))
      let gain = muted ? 0 : 1
      if (!muted) {
        const other = peerPositions.get(peerId)
        const dist = other
          ? Math.hypot(selfPos.x - other.x, selfPos.y - other.y, selfPos.z - other.z)
          : 0
        gain = computeProximityGain(dist, this.proximityEnabled, this.forceRoomWide)
      }
      if (entry.gainNode && this.audioCtx) {
        entry.gainNode.gain.setTargetAtTime(gain, this.audioCtx.currentTime, 0.05)
      } else if (entry.audioEl) {
        entry.audioEl.volume = gain
        entry.audioEl.muted = gain <= 0.001
      }
    }
  }

  getState(): CommsState {
    const totalUnread = Object.values(this.inbox.unreadByPeer).reduce((acc, n) => acc + n, 0)
    const peerStates: Record<string, PeerVoiceInfo> = {}
    for (const m of this.members) {
      if (m.id === this.selfId) continue
      peerStates[m.id] = {
        id: m.id,
        name: m.name,
        voice: this.peerVoiceState.get(m.id) ?? m.voice ?? { speaking: false, muted: false, enabled: false },
        connected: this.peers.get(m.id)?.pc.connectionState === "connected",
        localMuted: Boolean(this.localPeerMuted.get(m.id)),
      }
    }
    return {
      inRoom: Boolean(this.session),
      selfId: this.selfId,
      selfName: this.selfName,
      members: this.members,
      chatMessages: this.chatMessages,
      dmMessages: this.inbox.messages,
      unreadByPeer: { ...this.inbox.unreadByPeer },
      totalUnread,
      activeDmPeerId: this.activeDmPeerId,
      voiceEnabled: this.voiceEnabled,
      voiceMode: this.voiceMode,
      pttActive: this.pttActive,
      selfMuted: this.selfMuted,
      deafened: this.deafened,
      selfSpeaking: this.selfSpeaking,
      proximityEnabled: this.proximityEnabled,
      forceRoomWide: this.forceRoomWide,
      micError: this.micError,
      peerStates,
    }
  }

  private applyLocalTrackEnabled(): void {
    if (!this.localStream) return
    const txAllowed = this.voiceEnabled && !this.selfMuted && (this.voiceMode === "open" || this.pttActive)
    for (const track of this.localStream.getAudioTracks()) {
      track.enabled = txAllowed
    }
    if (!txAllowed) this.selfSpeaking = false
  }

  private startSpeakingMonitor(): void {
    if (this.speakingTimer) clearInterval(this.speakingTimer)
    this.speakingTimer = setInterval(() => {
      const txAllowed = this.voiceEnabled && !this.selfMuted && (this.voiceMode === "open" || this.pttActive)
      let speaking = false
      if (txAllowed && this.analyser && this.analyserData) {
        this.analyser.getByteTimeDomainData(this.analyserData)
        let sum = 0
        for (let i = 0; i < this.analyserData.length; i++) {
          const v = (this.analyserData[i] - 128) / 128
          sum += v * v
        }
        const rms = Math.sqrt(sum / this.analyserData.length)
        speaking = rms > 0.035
      }
      if (speaking !== this.selfSpeaking) {
        this.selfSpeaking = speaking
        this.broadcastVoiceState()
        this.onStateChange()
      }
    }, 110)
  }

  private broadcastVoiceState(): void {
    if (!this.session) return
    const key = `${this.selfSpeaking}|${this.selfMuted}|${this.voiceEnabled}`
    if (key === this.lastSentVoiceKey) return
    this.lastSentVoiceKey = key
    sendPartySignal(this.session, "voice_state", {
      payload: { speaking: this.selfSpeaking, muted: this.selfMuted, enabled: this.voiceEnabled },
    }).catch(() => {})
  }

  private syncPeerConnections(): void {
    if (!this.voiceEnabled) return
    for (const m of this.members) {
      if (m.id === this.selfId) continue
      const peerVoice = this.peerVoiceState.get(m.id) ?? m.voice
      if (peerVoice?.enabled || this.selfId > m.id) {
        this.ensurePeerConnection(m.id)
      }
    }
  }

  private ensurePeerConnection(peerId: string): PeerConnectionEntry | null {
    const existing = this.peers.get(peerId)
    if (existing) return existing
    if (!this.session || typeof RTCPeerConnection === "undefined") return null
    const pc = new RTCPeerConnection(ICE_CONFIG)
    const entry: PeerConnectionEntry = {
      peerId,
      pc,
      makingOffer: false,
      ignoreOffer: false,
      audioEl: null,
      gainNode: null,
      sourceNode: null,
      remoteStream: null,
    }
    this.peers.set(peerId, entry)

    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        pc.addTrack(track, this.localStream)
      }
    }

    pc.onnegotiationneeded = async () => {
      if (!this.session || !this.voiceEnabled) return
      try {
        entry.makingOffer = true
        await pc.setLocalDescription()
        if (pc.localDescription) {
          await sendPartySignal(this.session, "offer", {
            toId: peerId,
            payload: pc.localDescription.toJSON(),
          })
        }
      } catch {
        /* ignore negotiation errors */
      } finally {
        entry.makingOffer = false
      }
    }

    pc.onicecandidate = (ev) => {
      if (!ev.candidate || !this.session) return
      sendPartySignal(this.session, "ice", {
        toId: peerId,
        payload: ev.candidate.toJSON(),
      }).catch(() => {})
    }

    pc.ontrack = (ev) => {
      const stream = ev.streams[0] ?? new MediaStream([ev.track])
      entry.remoteStream = stream
      if (!entry.audioEl && typeof document !== "undefined") {
        const audio = document.createElement("audio")
        audio.autoplay = true
        audio.srcObject = stream
        // Keep DOM audio muted when routed through AudioContext GainNode so we don't double-play.
        if (this.audioCtx) {
          audio.muted = true
          try {
            const src = this.audioCtx.createMediaStreamSource(stream)
            const gain = this.audioCtx.createGain()
            src.connect(gain)
            gain.connect(this.audioCtx.destination)
            entry.sourceNode = src
            entry.gainNode = gain
          } catch {
            audio.muted = false
          }
        }
        audio.play().catch(() => {})
        entry.audioEl = audio
      }
    }

    pc.onconnectionstatechange = () => {
      this.onStateChange()
    }

    return entry
  }

  private closePeer(peerId: string): void {
    const entry = this.peers.get(peerId)
    if (!entry) return
    this.peers.delete(peerId)
    entry.pc.onnegotiationneeded = null
    entry.pc.onicecandidate = null
    entry.pc.ontrack = null
    entry.pc.onconnectionstatechange = null
    entry.pc.close()
    try {
      entry.sourceNode?.disconnect()
      entry.gainNode?.disconnect()
    } catch {
      /* ignore */
    }
    if (entry.audioEl) {
      entry.audioEl.pause()
      entry.audioEl.srcObject = null
    }
  }
}
