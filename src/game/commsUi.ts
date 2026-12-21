import type { CommsManager, CommsState } from "./comms"

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
}

function formatTime(at: number): string {
  const d = new Date(at)
  const hh = String(d.getHours()).padStart(2, "0")
  const mm = String(d.getMinutes()).padStart(2, "0")
  return `${hh}:${mm}`
}

export type CommsUiHandle = {
  render: () => void
  focusChatInput: () => void
  setVisible: (visible: boolean) => void
  isExpanded: () => boolean
  setExpanded: (open: boolean) => void
}

export function mountCommsUi(
  stageEl: HTMLElement,
  comms: CommsManager,
  opts: {
    onOpenCoop: () => void
    onBlurToGame: () => void
  },
): CommsUiHandle {
  const root = document.createElement("div")
  root.className = "comms-dock"
  root.innerHTML = `
    <button type="button" class="comms-pill" data-comms="toggle" aria-label="Open Comms">
      <span class="comms-pill-dot" hidden></span>
      <span class="comms-pill-label">Comms</span>
      <span class="comms-badge" hidden>0</span>
    </button>
    <aside class="comms-panel" hidden aria-label="Room chat, inbox, and voice">
      <header class="comms-head">
        <div class="comms-tabs">
          <button type="button" class="comms-tab on" data-comms-tab="chat">Chat</button>
          <button type="button" class="comms-tab" data-comms-tab="inbox">Inbox <span class="comms-tab-badge" hidden>0</span></button>
        </div>
        <button type="button" class="comms-close" data-comms="toggle" aria-label="Collapse Comms">Hide</button>
      </header>
      <div class="comms-body-chat">
        <div class="comms-empty" data-comms-chat-empty hidden>
          <p>Join or create a Family Room to chat with players nearby.</p>
          <button type="button" class="mini" data-comms="open-coop">Open Co-op</button>
        </div>
        <div class="comms-list" data-comms-chat-list></div>
        <form class="comms-form" data-comms-form="chat">
          <input class="comms-input" data-comms-input="chat" maxlength="180" autocomplete="off" placeholder="Say something... (Enter)" />
          <button type="submit" class="mini">Send</button>
        </form>
      </div>
      <div class="comms-body-inbox" hidden>
        <div class="comms-peers" data-comms-dm-peers></div>
        <div class="comms-list" data-comms-dm-list></div>
        <form class="comms-form" data-comms-form="dm">
          <input class="comms-input" data-comms-input="dm" maxlength="240" autocomplete="off" placeholder="Direct message..." />
          <button type="submit" class="mini">Send</button>
        </form>
      </div>
      <footer class="comms-voice" data-comms-voice></footer>
    </aside>
  `
  stageEl.appendChild(root)

  const pillBtn = root.querySelector<HTMLButtonElement>('[data-comms="toggle"]')!
  const pillDot = root.querySelector<HTMLElement>(".comms-pill-dot")!
  const pillBadge = root.querySelector<HTMLElement>(".comms-badge")!
  const panelEl = root.querySelector<HTMLElement>(".comms-panel")!
  const tabChatBtn = root.querySelector<HTMLButtonElement>('[data-comms-tab="chat"]')!
  const tabInboxBtn = root.querySelector<HTMLButtonElement>('[data-comms-tab="inbox"]')!
  const tabBadge = root.querySelector<HTMLElement>(".comms-tab-badge")!

  const chatBody = root.querySelector<HTMLElement>(".comms-body-chat")!
  const chatEmpty = root.querySelector<HTMLElement>("[data-comms-chat-empty]")!
  const chatList = root.querySelector<HTMLElement>("[data-comms-chat-list]")!
  const chatForm = root.querySelector<HTMLFormElement>('[data-comms-form="chat"]')!
  const chatInput = root.querySelector<HTMLInputElement>('[data-comms-input="chat"]')!

  const inboxBody = root.querySelector<HTMLElement>(".comms-body-inbox")!
  const dmPeers = root.querySelector<HTMLElement>("[data-comms-dm-peers]")!
  const dmList = root.querySelector<HTMLElement>("[data-comms-dm-list]")!
  const dmForm = root.querySelector<HTMLFormElement>('[data-comms-form="dm"]')!
  const dmInput = root.querySelector<HTMLInputElement>('[data-comms-input="dm"]')!
  const voiceEl = root.querySelector<HTMLElement>("[data-comms-voice]")!

  let expanded = false
  let activeTab: "chat" | "inbox" = "chat"
  let lastChatCount = -1
  let lastDmKey = ""
  let lastVoiceKey = ""

  function collectDmPeers(state: CommsState): Array<{ id: string; name: string; inRoom: boolean; unread: number }> {
    const map = new Map<string, { id: string; name: string; inRoom: boolean; unread: number }>()
    for (const m of state.members) {
      if (m.id === state.selfId) continue
      map.set(m.id, {
        id: m.id,
        name: m.name,
        inRoom: true,
        unread: state.unreadByPeer[m.id] ?? 0,
      })
    }
    for (const dm of state.dmMessages) {
      const otherId = dm.fromId === state.selfId ? dm.toId : dm.fromId
      const otherName = dm.fromId === state.selfId ? dm.toName : dm.fromName
      if (!otherId || otherId === state.selfId) continue
      if (!map.has(otherId)) {
        map.set(otherId, {
          id: otherId,
          name: otherName || "Player",
          inRoom: false,
          unread: state.unreadByPeer[otherId] ?? 0,
        })
      }
    }
    return [...map.values()]
  }

  function render(): void {
    const state = comms.getState()
    comms.setPanelView(expanded, activeTab)

    pillBtn.hidden = expanded
    panelEl.hidden = !expanded

    pillDot.hidden = !state.voiceEnabled
    pillDot.classList.toggle("speaking", state.selfSpeaking)
    pillBadge.hidden = state.totalUnread <= 0
    pillBadge.textContent = String(state.totalUnread)

    tabChatBtn.classList.toggle("on", activeTab === "chat")
    tabInboxBtn.classList.toggle("on", activeTab === "inbox")
    tabBadge.hidden = state.totalUnread <= 0
    tabBadge.textContent = String(state.totalUnread)

    chatBody.hidden = activeTab !== "chat"
    inboxBody.hidden = activeTab !== "inbox"

    // Chat tab
    chatEmpty.hidden = state.inRoom
    chatList.hidden = !state.inRoom
    chatForm.hidden = !state.inRoom
    if (state.inRoom && lastChatCount !== state.chatMessages.length) {
      lastChatCount = state.chatMessages.length
      chatList.innerHTML = state.chatMessages.length
        ? state.chatMessages
            .map(
              (m) =>
                `<div class="comms-msg${m.fromId === state.selfId ? " mine" : ""}"><b>${escapeHtml(m.fromName)}</b><span>${escapeHtml(m.text)}</span></div>`,
            )
            .join("")
        : `<p class="comms-hint">No messages yet. Say hello!</p>`
      chatList.scrollTop = chatList.scrollHeight
    }

    // Inbox tab
    const peers = collectDmPeers(state)
    let selectedPeer = state.activeDmPeerId
    if (!selectedPeer || !peers.some((p) => p.id === selectedPeer)) {
      selectedPeer = peers[0]?.id ?? null
      if (selectedPeer !== state.activeDmPeerId) {
        comms.setActiveDmPeer(selectedPeer)
      }
    }
    const thread = selectedPeer
      ? state.dmMessages.filter(
          (d) =>
            (d.fromId === selectedPeer && d.toId !== selectedPeer) ||
            (d.toId === selectedPeer && d.fromId !== selectedPeer),
        )
      : []
    const dmKey = `${state.inRoom}|${selectedPeer ?? ""}|${peers.map((p) => `${p.id}:${p.unread}:${p.inRoom}`).join(",")}|${thread.length}`
    if (dmKey !== lastDmKey) {
      lastDmKey = dmKey
      dmPeers.innerHTML = peers.length
        ? peers
            .map(
              (p) =>
                `<button type="button" class="comms-peer-pill${p.id === selectedPeer ? " on" : ""}" data-comms-dm-peer="${escapeHtml(p.id)}">${escapeHtml(p.name)}${p.unread > 0 ? ` <b>${p.unread}</b>` : ""}</button>`,
            )
            .join("")
        : `<p class="comms-hint">No players to message yet.</p>`

      dmList.innerHTML = selectedPeer
        ? thread.length
          ? thread
              .map((d) => {
                const mine = d.fromId !== selectedPeer
                return `<div class="comms-msg${mine ? " mine" : ""}"><b>${mine ? "You" : escapeHtml(d.fromName)} · ${formatTime(d.at)}</b><span>${escapeHtml(d.text)}</span></div>`
              })
              .join("")
          : `<p class="comms-hint">No direct messages with this player yet.</p>`
        : `<p class="comms-hint">Join a Family Room to send direct messages.</p>`
      dmList.scrollTop = dmList.scrollHeight
    }
    const activePeerObj = peers.find((p) => p.id === selectedPeer)
    dmForm.hidden = !state.inRoom || !activePeerObj || !activePeerObj.inRoom

    // Voice bar
    const peersKey = Object.values(state.peerStates)
      .map((p) => `${p.id}:${p.voice.speaking ? 1 : 0}:${p.voice.muted ? 1 : 0}:${p.voice.enabled ? 1 : 0}:${p.localMuted ? 1 : 0}`)
      .join(",")
    const voiceKey = `${state.inRoom}|${state.voiceEnabled}|${state.voiceMode}|${state.pttActive}|${state.selfMuted}|${state.deafened}|${state.selfSpeaking}|${state.proximityEnabled}|${state.micError}|${peersKey}`
    if (voiceKey !== lastVoiceKey) {
      lastVoiceKey = voiceKey
      if (!state.inRoom) {
        voiceEl.innerHTML = `<p class="comms-hint">Join a Family Room to use voice chat.</p>`
      } else if (!state.voiceEnabled) {
        voiceEl.innerHTML = `
          <div class="comms-voice-row">
            <button type="button" class="mini" data-comms="voice-join">Join Voice</button>
            <span class="comms-hint">Push-to-talk (V) or Open Mic</span>
          </div>
          ${state.micError ? `<p class="comms-err">${escapeHtml(state.micError)}</p>` : ""}
        `
      } else {
        const peerRows = Object.values(state.peerStates)
          .map(
            (p) => `
              <div class="comms-voice-peer">
                <span class="comms-dot${p.voice.speaking ? " on" : ""}"></span>
                <span>${escapeHtml(p.name)}${p.voice.muted ? " (muted)" : ""}</span>
                <button type="button" class="comms-mini-btn${p.localMuted ? " on" : ""}" data-comms-peer-mute="${escapeHtml(p.id)}">${p.localMuted ? "Unmute" : "Mute"}</button>
              </div>
            `,
          )
          .join("")
        voiceEl.innerHTML = `
          <div class="comms-voice-row">
            <button type="button" class="mini" data-comms="voice-mode">${state.voiceMode === "ptt" ? "PTT (V)" : "Open Mic"}</button>
            ${
              state.voiceMode === "ptt"
                ? `<button type="button" class="mini${state.pttActive ? " on" : ""}" data-comms="voice-ptt">${state.pttActive ? "Talking..." : "Hold to Talk"}</button>`
                : ""
            }
            <button type="button" class="mini${state.selfMuted ? " on" : ""}" data-comms="voice-mute">${state.selfMuted ? "Unmute" : "Mute"}</button>
            <button type="button" class="mini${state.deafened ? " on" : ""}" data-comms="voice-deafen">${state.deafened ? "Undeafen" : "Deafen"}</button>
            <button type="button" class="mini" data-comms="voice-prox">${state.proximityEnabled ? "Proximity" : "Room-wide"}</button>
            <button type="button" class="mini" data-comms="voice-leave">Leave</button>
          </div>
          ${peerRows ? `<div class="comms-voice-peers">${peerRows}</div>` : ""}
        `
      }
    }
  }

  root.addEventListener("click", (ev) => {
    const target = ev.target as HTMLElement
    const act = target.closest<HTMLElement>("[data-comms]")?.dataset.comms
    if (act === "toggle") {
      expanded = !expanded
      render()
      if (!expanded) opts.onBlurToGame()
      return
    }
    if (act === "open-coop") {
      opts.onOpenCoop()
      return
    }
    if (act === "voice-join") {
      void comms.enableVoice()
      return
    }
    if (act === "voice-leave") {
      comms.disableVoice()
      return
    }
    if (act === "voice-mode") {
      const s = comms.getState()
      comms.setVoiceMode(s.voiceMode === "ptt" ? "open" : "ptt")
      return
    }
    if (act === "voice-mute") {
      comms.toggleMute()
      return
    }
    if (act === "voice-deafen") {
      comms.toggleDeafen()
      return
    }
    if (act === "voice-prox") {
      const s = comms.getState()
      comms.setProximityEnabled(!s.proximityEnabled)
      return
    }
    const tab = target.closest<HTMLElement>("[data-comms-tab]")?.dataset.commsTab
    if (tab === "chat" || tab === "inbox") {
      activeTab = tab
      comms.setPanelView(expanded, activeTab)
      render()
      return
    }
    const dmPeer = target.closest<HTMLElement>("[data-comms-dm-peer]")?.dataset.commsDmPeer
    if (dmPeer) {
      comms.setActiveDmPeer(dmPeer)
      render()
      return
    }
    const mutePeer = target.closest<HTMLElement>("[data-comms-peer-mute]")?.dataset.commsPeerMute
    if (mutePeer) {
      const cur = comms.getState().peerStates[mutePeer]?.localMuted ?? false
      comms.setPeerMuted(mutePeer, !cur)
    }
  })

  root.addEventListener("pointerdown", (ev) => {
    const target = ev.target as HTMLElement
    if (target.closest('[data-comms="voice-ptt"]')) {
      comms.setPttActive(true)
    }
  })
  const releasePtt = () => {
    if (comms.getState().pttActive) comms.setPttActive(false)
  }
  root.addEventListener("pointerup", releasePtt)
  root.addEventListener("pointercancel", releasePtt)

  chatForm.addEventListener("submit", async (ev) => {
    ev.preventDefault()
    const val = chatInput.value
    if (!val.trim()) return
    const ok = await comms.sendChat(val)
    if (ok) chatInput.value = ""
  })

  dmForm.addEventListener("submit", async (ev) => {
    ev.preventDefault()
    const peerId = comms.getState().activeDmPeerId
    const val = dmInput.value
    if (!peerId || !val.trim()) return
    const ok = await comms.sendDm(peerId, val)
    if (ok) dmInput.value = ""
  })

  render()

  return {
    render,
    focusChatInput() {
      expanded = true
      activeTab = "chat"
      render()
      if (comms.getState().inRoom) {
        chatInput.focus()
      }
    },
    setVisible(visible: boolean) {
      root.hidden = !visible
    },
    isExpanded() {
      return expanded
    },
    setExpanded(open: boolean) {
      expanded = open
      render()
    },
  }
}
