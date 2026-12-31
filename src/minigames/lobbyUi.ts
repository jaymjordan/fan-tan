import {
  createRandomRoomCode,
  MinigameRoomClient,
  normalizeMinigameRoomCode,
  type MinigameId,
  type MinigamePlayerIdentity,
  type RoomBroadcastEnvelope,
  type RoomConnectionStatus,
  type RoomMember,
} from "./netRoom"

export type MinigameLobbyOptions = {
  overlay: HTMLElement
  stageEl: HTMLElement
  topbarGroup: HTMLElement
  gameId: MinigameId
  gameTitle: string
  identity: MinigamePlayerIdentity
  defaultCode?: string
  description?: string
  startLabel?: string
  idleLabel?: string
  settingsHtml?: string
  onStartMatch: (ctx: {
    members: RoomMember[]
    hostId: string | null
    isHost: boolean
    roomCode: string
    settingsRoot: HTMLElement
  }) => void
  onSolo?: () => void
  onStatus?: (status: RoomConnectionStatus, roomCode: string) => void
  onMembers?: (members: RoomMember[], hostId: string | null) => void
  onMessage?: (envelope: RoomBroadcastEnvelope) => void
}

export type MinigameLobbyHandle = {
  client: MinigameRoomClient
  button: HTMLButtonElement
  modal: HTMLDivElement
  open: () => void
  close: () => void
  isOpen: () => boolean
  getMembers: () => RoomMember[]
  getHostId: () => string | null
  isHost: () => boolean
  dispose: () => void
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] ?? ch,
  )
}

/**
 * Mounts a phone-friendly "Play Together" button and shared Supabase Realtime
 * room lobby inside any minigame overlay.
 */
export function mountMinigameMultiplayerUi(opts: MinigameLobbyOptions): MinigameLobbyHandle {
  const {
    stageEl,
    topbarGroup,
    gameId,
    gameTitle,
    identity,
    defaultCode,
    description = "Join the Public Victoria lobby or share a 4-letter private code with family and friends.",
    startLabel = "Start Match",
    idleLabel = "Play Together",
    settingsHtml = "",
  } = opts

  const btn = document.createElement("button")
  btn.type = "button"
  btn.className = "mg-btn accent"
  btn.dataset.mgLobbyBtn = gameId
  btn.textContent = idleLabel
  topbarGroup.insertBefore(btn, topbarGroup.firstChild)

  const modal = document.createElement("div")
  modal.className = "mg-modal"
  modal.dataset.mgLobbyModal = gameId
  modal.style.display = "none"
  modal.style.zIndex = "28"
  modal.innerHTML = `
    <div style="width:min(520px,96%);display:flex;flex-direction:column;gap:10px;text-align:center;align-items:center;">
      <div style="color:#e8c06f;font-size:0.74rem;letter-spacing:0.1em;text-transform:uppercase;">Multiplayer Room · ${escapeHtml(gameTitle)}</div>
      <h2 style="margin:0;font-family:Georgia,serif;font-size:1.45rem;color:#f7eedb;">Play Together</h2>
      <p style="margin:0;font-size:0.84rem;color:#d6c7b4;line-height:1.4;max-width:440px;">${escapeHtml(description)}</p>
      <div data-lb-status style="font-size:0.8rem;color:#a8b8c8;">Not connected yet</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;width:100%;">
        <button type="button" class="mg-btn accent" data-lb-public style="min-height:42px;padding:8px 14px;">Public Victoria</button>
        <button type="button" class="mg-btn" data-lb-create style="min-height:42px;padding:8px 14px;">New Private Code</button>
      </div>
      <div style="display:flex;gap:6px;justify-content:center;align-items:center;flex-wrap:wrap;width:100%;">
        <input type="text" maxlength="8" data-lb-code placeholder="CODE" value="${escapeHtml(defaultCode ?? "")}"
          style="width:128px;min-height:40px;border-radius:10px;border:1px solid rgba(240,215,138,0.45);background:rgba(16,20,28,0.92);color:#f7eedb;padding:6px 10px;font-size:0.86rem;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;text-align:center;" />
        <button type="button" class="mg-btn" data-lb-join style="min-height:40px;padding:6px 14px;">Join Code</button>
        <button type="button" class="mg-btn" data-lb-copy style="min-height:40px;padding:6px 12px;display:none;">Copy Code</button>
      </div>
      <div data-lb-roster style="display:flex;gap:6px;flex-wrap:wrap;justify-content:center;width:100%;min-height:30px;"></div>
      <div data-lb-settings style="width:100%;">${settingsHtml}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:4px;">
        <button type="button" class="mg-btn accent" data-lb-start style="min-height:44px;padding:8px 20px;font-size:0.92rem;display:none;">${escapeHtml(startLabel)}</button>
        <button type="button" class="mg-btn" data-lb-solo style="min-height:44px;padding:8px 16px;">${opts.onSolo ? "Play Solo" : "Back to Game"}</button>
        <button type="button" class="mg-btn danger" data-lb-leave style="min-height:44px;padding:8px 14px;display:none;">Leave Room</button>
      </div>
    </div>
  `
  stageEl.appendChild(modal)

  const statusEl = modal.querySelector<HTMLElement>("[data-lb-status]")!
  const rosterEl = modal.querySelector<HTMLElement>("[data-lb-roster]")!
  const codeInput = modal.querySelector<HTMLInputElement>("[data-lb-code]")!
  const copyBtn = modal.querySelector<HTMLButtonElement>("[data-lb-copy]")!
  const startBtn = modal.querySelector<HTMLButtonElement>("[data-lb-start]")!
  const leaveBtn = modal.querySelector<HTMLButtonElement>("[data-lb-leave]")!
  const settingsRoot = modal.querySelector<HTMLElement>("[data-lb-settings]")!

  let latestMembers: RoomMember[] = []
  let latestHostId: string | null = null
  let latestStatus: RoomConnectionStatus = "idle"

  function render(): void {
    const code = client.getRoomCode()
    const count = latestMembers.length
    if (latestStatus === "connected") {
      btn.textContent = `${code === "PUBLIC" ? "Public" : code} · ${count}`
      statusEl.textContent = `Connected to room ${code} · ${count} player${count === 1 ? "" : "s"}`
      statusEl.style.color = "#7dcea0"
      copyBtn.style.display = "inline-flex"
      leaveBtn.style.display = "inline-flex"
      startBtn.style.display = "inline-flex"
      const isHost = latestHostId === client.self.id
      startBtn.textContent = isHost ? startLabel : "Waiting for Host"
      startBtn.disabled = !isHost
      startBtn.style.opacity = isHost ? "1" : "0.65"
    } else if (latestStatus === "connecting") {
      btn.textContent = "Joining..."
      statusEl.textContent = `Connecting to room ${code}...`
      statusEl.style.color = "#f4d06f"
      copyBtn.style.display = "none"
      leaveBtn.style.display = "inline-flex"
      startBtn.style.display = "none"
    } else if (latestStatus === "offline") {
      btn.textContent = "Offline Mode"
      statusEl.textContent = "Realtime room offline on this device. You can still play solo or with bots."
      statusEl.style.color = "#e8998d"
      copyBtn.style.display = "none"
      leaveBtn.style.display = "inline-flex"
      startBtn.style.display = "inline-flex"
      startBtn.textContent = startLabel
      startBtn.disabled = false
      startBtn.style.opacity = "1"
    } else {
      btn.textContent = idleLabel
      statusEl.textContent = "Join Public Victoria or enter a 4-letter private room code."
      statusEl.style.color = "#a8b8c8"
      copyBtn.style.display = "none"
      leaveBtn.style.display = "none"
      startBtn.style.display = "none"
    }

    if (!latestMembers.length) {
      rosterEl.innerHTML = `<span style="font-size:0.78rem;color:#938a7c;">You will appear here as ${escapeHtml(identity.name)}.</span>`
    } else {
      rosterEl.innerHTML = latestMembers
        .map((m) => {
          const hostTag = m.id === latestHostId ? ` <strong style="color:#f4d06f;">HOST</strong>` : ""
          const selfTag = m.id === client.self.id ? " (you)" : ""
          return `<span class="mg-pill" style="gap:6px;"><span style="width:10px;height:10px;border-radius:999px;background:${escapeHtml(m.colour)};display:inline-block;"></span>${escapeHtml(m.name)}${selfTag}${hostTag}</span>`
        })
        .join("")
    }
  }

  const client = new MinigameRoomClient(gameId, identity, {
    onStatus: (status, roomCode) => {
      latestStatus = status
      render()
      opts.onStatus?.(status, roomCode)
    },
    onMembers: (members, hostId) => {
      latestMembers = members
      latestHostId = hostId
      render()
      opts.onMembers?.(members, hostId)
    },
    onMessage: (env) => {
      opts.onMessage?.(env)
    },
  })

  function open(): void {
    modal.style.display = "flex"
    render()
  }

  function close(): void {
    modal.style.display = "none"
  }

  const onBtnClick = () => open()
  btn.addEventListener("click", onBtnClick)

  modal.querySelector("[data-lb-public]")?.addEventListener("click", () => {
    codeInput.value = "PUBLIC"
    client.join("PUBLIC")
  })
  modal.querySelector("[data-lb-create]")?.addEventListener("click", () => {
    const code = createRandomRoomCode()
    codeInput.value = code
    client.join(code)
  })
  modal.querySelector("[data-lb-join]")?.addEventListener("click", () => {
    const code = normalizeMinigameRoomCode(codeInput.value)
    codeInput.value = code
    client.join(code)
  })
  copyBtn.addEventListener("click", () => {
    const code = client.getRoomCode() || normalizeMinigameRoomCode(codeInput.value)
    void navigator.clipboard?.writeText(code).catch(() => {})
    copyBtn.textContent = "Copied!"
    window.setTimeout(() => {
      copyBtn.textContent = "Copy Code"
    }, 1400)
  })
  startBtn.addEventListener("click", () => {
    close()
    opts.onStartMatch({
      members: client.getMembers(),
      hostId: client.getHostId(),
      isHost: client.isHost() || client.getStatus() === "offline",
      roomCode: client.getRoomCode() || "PUBLIC",
      settingsRoot,
    })
  })
  modal.querySelector("[data-lb-solo]")?.addEventListener("click", () => {
    close()
    opts.onSolo?.()
  })
  leaveBtn.addEventListener("click", () => {
    client.leave()
  })

  render()

  return {
    client,
    button: btn,
    modal,
    open,
    close,
    isOpen: () => modal.style.display !== "none",
    getMembers: () => client.getMembers(),
    getHostId: () => client.getHostId(),
    isHost: () => client.isHost(),
    dispose: () => {
      btn.removeEventListener("click", onBtnClick)
      client.dispose()
      btn.remove()
      modal.remove()
    },
  }
}
