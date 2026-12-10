import { COSMETICS, LOOT_BOXES } from "../content/realworld"
import type { Save } from "../content/types"
import { ensureBoard, lanternLevel, oddsLabel, questStatus, type Reveal } from "./board"

export type BoardTab = "quests" | "shop" | "bag" | "parent"

function esc(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;")
}

export function boardHtml(
  save: Save,
  opts: { tab: BoardTab; authed: boolean; note: string | null; reveal: Reveal | null; now: Date },
): string {
  const board = ensureBoard(save)
  const level = lanternLevel(board.xp)
  const tabs = (["quests", "shop", "bag", "parent"] as const)
    .map((tab) => {
      const label = tab === "quests" ? "Quests" : tab === "shop" ? "Shop" : tab === "bag" ? "Bag" : "Parent"
      return `<button type="button" data-board="tab" data-tab="${tab}" class="${opts.tab === tab ? "on" : ""}">${label}</button>`
    })
    .join("")
  const reveal = opts.reveal
    ? `<div class="loot" data-kind="${opts.reveal.kind}">
        <div class="lantern-3d" aria-hidden="true"><div class="lantern-lid"></div><div class="lantern-body"></div></div>
        <p class="kind">${esc(opts.reveal.kind === "duplicate" ? "Already yours" : opts.reveal.kind === "voucher" ? "Real-world voucher" : opts.reveal.kind === "tokens" ? "Tokens" : "Keepsake")}</p>
        <h3>${esc(opts.reveal.heading)}</h3>
        <p>${esc(opts.reveal.detail)}</p>
        <button type="button" class="btn" data-board="close-reveal">Tuck it away</button>
      </div>`
    : ""
  return `
    <header class="board-head">
      <div>
        <p class="eyebrow">Real-world board</p>
        <h2>${board.tokens} lantern tokens</h2>
        <p class="fine">Level ${level} · ${board.xp} XP · family promises, not purchases</p>
      </div>
      <button type="button" class="mini" data-board="close">Close</button>
    </header>
    ${opts.note ? `<p class="banner">${esc(opts.note)}</p>` : ""}
    <div class="tabs">${tabs}</div>
    <div class="board-body">${panel(save, opts)}</div>
    ${reveal}`
}

function panel(save: Save, opts: { tab: BoardTab; authed: boolean; now: Date }): string {
  const board = ensureBoard(save)
  if (opts.tab === "shop") {
    const boxes = LOOT_BOXES.map(
      (box) => `<article class="quest">
        <h3>${esc(box.name)} · ${box.cost} tokens</h3>
        <p>${esc(box.blurb)}</p>
        <p class="odds">${esc(oddsLabel(box))}</p>
        <p class="fine">A duplicate keepsake becomes ${box.duplicateTokens} tokens. You can also buy a reward outright, below.</p>
        <button type="button" class="btn" data-board="open-box" data-id="${esc(box.id)}">Open for ${box.cost}</button>
      </article>`,
    ).join("")
    const rewards = board.rewards
      .map(
        (reward) => `<article class="quest">
          <h3>${esc(reward.name)} · ${reward.price} tokens</h3>
          <p>${esc(reward.detail)}</p>
          <button type="button" class="btn" data-board="buy" data-id="${esc(reward.id)}">Trade ${reward.price} tokens</button>
        </article>`,
      )
      .join("")
    return `<p>Odds stay on the tag. The shop is the sure way, if you would rather not leave it to the lantern.</p>${boxes}<h3 class="shop-label">Reward shop</h3>${rewards}`
  }
  if (opts.tab === "bag") {
    const owned = COSMETICS.filter((item) => board.cosmetics.includes(item.id))
    const cosmetics = owned.length
      ? owned
          .map((item) => {
            const equipped =
              (item.kind === "outfit" && save.outfit === item.outfitId) ||
              (item.kind === "poster" && save.posterSlots.includes(item.posterId ?? "")) ||
              (item.kind === "decor" && board.equippedDecor.includes(item.id)) ||
              (item.kind === "dog" && board.dogAccessory === item.id)
            return `<article class="quest"><h3>${esc(item.name)}</h3><p>${esc(item.blurb)}</p><button type="button" class="btn" data-board="equip" data-id="${esc(item.id)}">${equipped ? "Using it" : "Use it"}</button></article>`
          })
          .join("")
      : `<p>No keepsakes yet. Lanterns are mostly full of these.</p>`
    const vouchers = board.vouchers.length
      ? board.vouchers
          .map((voucher) => {
            const reward = board.rewards.find((item) => item.id === voucher.rewardId)
            const name = reward?.name ?? "Reward"
            if (voucher.status === "redeemed") return `<article class="quest done"><h3>${esc(name)}</h3><p>Redeemed with a parent.</p></article>`
            return `<article class="quest"><h3>${esc(name)}</h3><p>${esc(reward?.detail ?? "Redeem with a parent.")}</p><button type="button" class="btn" data-board="redeem" data-id="${esc(voucher.uid)}">Redeem with a parent</button></article>`
          })
          .join("")
      : `<p>No vouchers yet.</p>`
    return `<h3 class="shop-label">Keepsakes</h3>${cosmetics}<h3 class="shop-label">Vouchers</h3>${vouchers}`
  }
  if (opts.tab === "parent") return parentPanel(save, opts.authed)
  const cards = board.quests
    .map((quest) => {
      const status = questStatus(board, quest, opts.now)
      const when = quest.frequency === "daily" ? "Once today" : "Once this week"
      const button =
        status === "approved"
          ? `<p class="fine">Counted.</p>`
          : status === "pending"
            ? `<p class="fine">Waiting for a parent.</p>`
            : `<button type="button" class="btn" data-board="mark" data-id="${esc(quest.id)}">${status === "rejected" ? "Try again" : "I did this"}</button>`
      return `<article class="quest ${status === "approved" ? "done" : ""}">
        <p class="kind">${esc(when)} · ${quest.tokens} tokens · ${quest.xp} XP</p>
        <h3>${esc(quest.name)}</h3>
        <p>${esc(quest.description)}</p>
        ${button}
      </article>`
    })
    .join("")
  return `<p>Mark a chore when it is really done. A parent approves it on this phone. Nothing is timed, and nothing costs money.</p>
    <p class="fine">The corkboard in your room opens this too. Hold Look on it for Parent mode.</p>${cards}`
}

function parentPanel(save: Save, authed: boolean): string {
  const board = ensureBoard(save)
  if (!board.pinHash) {
    return `<p>Set a 4-digit PIN the first time. The game stores a hash, not the number.</p>
      <label>New PIN <input data-field="pin" inputmode="numeric" maxlength="4" autocomplete="off"></label>
      <label>Again <input data-field="pin2" inputmode="numeric" maxlength="4" autocomplete="off"></label>
      <button type="button" class="btn" data-board="set-pin">Set PIN</button>`
  }
  if (!authed) {
    return `<p>Parent mode. The PIN stays on this device.</p>
      <label>PIN <input data-field="pin" inputmode="numeric" maxlength="4" autocomplete="off"></label>
      <button type="button" class="btn" data-board="enter-pin">Unlock</button>
      <p class="fine">Forgot it? Type the word from the README and clear it. That is written in the log.</p>
      <label>Reset word <input data-field="reset" autocomplete="off"></label>
      <button type="button" class="btn ghost" data-board="forgot">Clear PIN</button>`
  }
  const pending = board.marks.filter((mark) => mark.status === "pending")
  const waiting = pending.length
    ? pending
        .map((mark) => {
          const quest = board.quests.find((item) => item.id === mark.questId)
          return `<label class="check"><input type="checkbox" data-pending="${esc(mark.questId)}" checked> ${esc(quest?.name ?? mark.questId)} · ${quest?.tokens ?? 0} tokens</label>`
        })
        .join("")
    : `<p>Nothing is waiting.</p>`
  const quests = board.quests
    .map(
      (quest) => `<div class="edit-row" data-id="${esc(quest.id)}">
        <input data-field="name" value="${esc(quest.name)}" maxlength="40">
        <input data-field="description" value="${esc(quest.description)}" maxlength="180">
        <input data-field="tokens" inputmode="numeric" value="${quest.tokens}">
        <input data-field="xp" inputmode="numeric" value="${quest.xp}">
        <select data-field="frequency"><option value="daily" ${quest.frequency === "daily" ? "selected" : ""}>Daily</option><option value="weekly" ${quest.frequency === "weekly" ? "selected" : ""}>Weekly</option></select>
        <button type="button" data-board="save-quest">Save</button>
        <button type="button" data-board="delete-quest">Remove</button>
      </div>`,
    )
    .join("")
  const rewards = board.rewards
    .map(
      (reward) => `<div class="edit-row" data-id="${esc(reward.id)}">
        <input data-field="name" value="${esc(reward.name)}" maxlength="48">
        <input data-field="description" value="${esc(reward.detail)}" maxlength="180">
        <input data-field="price" inputmode="numeric" value="${reward.price}">
        <button type="button" data-board="save-reward">Save</button>
        <button type="button" data-board="delete-reward">Remove</button>
      </div>`,
    )
    .join("")
  const log = [...board.log].reverse().slice(0, 12).map((entry) => `<li>${esc(entry.text)}</li>`).join("") || `<li>No approvals yet.</li>`
  return `
    <h3 class="shop-label">Waiting</h3>
    ${waiting}
    <div class="row">
      <button type="button" class="btn" data-board="approve">Approve checked</button>
      <button type="button" class="btn ghost" data-board="reject">Send back</button>
    </div>
    <h3 class="shop-label">Quests</h3>
    ${quests}
    <div class="edit-row" data-id="new">
      <input data-field="name" placeholder="New quest" maxlength="40">
      <input data-field="description" placeholder="What counts as done" maxlength="180">
      <input data-field="tokens" inputmode="numeric" value="3">
      <input data-field="xp" inputmode="numeric" value="6">
      <select data-field="frequency"><option value="daily">Daily</option><option value="weekly">Weekly</option></select>
      <button type="button" data-board="add-quest">Add quest</button>
    </div>
    <h3 class="shop-label">Rewards</h3>
    ${rewards}
    <div class="edit-row" data-id="new">
      <input data-field="name" placeholder="New reward" maxlength="48">
      <input data-field="description" placeholder="What a parent actually does" maxlength="180">
      <input data-field="price" inputmode="numeric" value="10">
      <button type="button" data-board="add-reward">Add reward</button>
    </div>
    <button type="button" class="btn ghost" data-board="restore">Restore the written list</button>
    <h3 class="shop-label">Change PIN</h3>
    <label>Current <input data-field="current" inputmode="numeric" maxlength="4" autocomplete="off"></label>
    <label>New <input data-field="pin" inputmode="numeric" maxlength="4" autocomplete="off"></label>
    <button type="button" class="btn" data-board="change-pin">Change PIN</button>
    <h3 class="shop-label">Save code</h3>
    <p class="fine">Copy this to another device, or paste one below. It includes the whole December, tokens included. The PIN is only a hash.</p>
    <textarea data-field="export" readonly rows="3"></textarea>
    <textarea data-field="import" rows="3" placeholder="Paste a save code"></textarea>
    <button type="button" class="btn" data-board="import">Import save</button>
    <h3 class="shop-label">Log</h3>
    <ul class="log">${log}</ul>`
}

export function pinFields(source: HTMLElement): { pin: string; pin2: string; reset: string; current: string } {
  const root = source.closest(".board-panel") ?? source
  const value = (field: string) => root.querySelector<HTMLInputElement>(`[data-field="${field}"]`)?.value.trim() ?? ""
  return { pin: value("pin"), pin2: value("pin2"), reset: value("reset"), current: value("current") }
}

export function rowFields(source: HTMLElement): { id: string; name: string; description: string; tokens: number; xp: number; price: number; frequency: "daily" | "weekly" } {
  const row = source.closest<HTMLElement>(".edit-row")
  const read = (field: string) => row?.querySelector<HTMLInputElement | HTMLSelectElement>(`[data-field="${field}"]`)?.value ?? ""
  const frequency = read("frequency") === "weekly" ? "weekly" : "daily"
  return {
    id: row?.dataset.id ?? "new",
    name: read("name"),
    description: read("description"),
    tokens: Number(read("tokens")),
    xp: Number(read("xp")),
    price: Number(read("price")),
    frequency,
  }
}

export function importText(source: HTMLElement): string {
  const root = source.closest(".board-panel") ?? source
  return root.querySelector<HTMLTextAreaElement>('[data-field="import"]')?.value ?? ""
}

export function checkedPending(source: HTMLElement): string[] {
  const root = source.closest(".board-panel") ?? source
  return [...root.querySelectorAll<HTMLInputElement>("[data-pending]:checked")].map((input) => input.dataset.pending ?? "").filter(Boolean)
}

// Filled by the engine so the textarea shows a real code without importing the encoder twice.
export function withExport(html: string, code: string): string {
  return html.replace(`<textarea data-field="export" readonly rows="3"></textarea>`, `<textarea data-field="export" readonly rows="3">${esc(code)}</textarea>`)
}
