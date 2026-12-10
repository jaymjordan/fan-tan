import {
  COSMETICS,
  DEFAULT_QUESTS,
  DEFAULT_REWARDS,
  LOOT_BOXES,
  cosmeticById,
  type CosmeticDef,
  type LootBoxDef,
  type RealQuest,
  type RealReward,
} from "../content/realworld"
import type { BoardState, Save } from "../content/types"
import { normalizePosterSlots } from "./posters"
import { normalizeHunt } from "./hunt"

export type { BoardState }

export type Reveal = {
  heading: string
  detail: string
  kind: "cosmetic" | "tokens" | "voucher" | "duplicate"
}

const SALT = "lantern-days-parent-v1"

export function freshBoard(): BoardState {
  return {
    pinHash: null,
    tokens: 0,
    xp: 0,
    quests: DEFAULT_QUESTS.map((quest) => ({ ...quest })),
    rewards: DEFAULT_REWARDS.map((reward) => ({ ...reward })),
    marks: [],
    cosmetics: [],
    equippedDecor: [],
    dogAccessory: null,
    vouchers: [],
    log: [],
  }
}

export function ensureBoard(save: Save): BoardState {
  if (!save.board) save.board = freshBoard()
  const board = save.board
  if (!Array.isArray(board.quests)) board.quests = freshBoard().quests
  if (!Array.isArray(board.rewards)) board.rewards = freshBoard().rewards
  if (!Array.isArray(board.marks)) board.marks = []
  if (!Array.isArray(board.cosmetics)) board.cosmetics = []
  if (!Array.isArray(board.equippedDecor)) board.equippedDecor = []
  if (!Array.isArray(board.vouchers)) board.vouchers = []
  if (!Array.isArray(board.log)) board.log = []
  if (typeof board.tokens !== "number") board.tokens = 0
  if (typeof board.xp !== "number") board.xp = 0
  return board
}

export function lanternLevel(xp: number): number {
  return 1 + Math.floor(Math.max(0, xp) / 20)
}

export function periodKey(frequency: "daily" | "weekly", date: Date): string {
  const y = date.getFullYear()
  const m = date.getMonth() + 1
  const d = date.getDate()
  if (frequency === "daily") return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`
  const utc = new Date(Date.UTC(y, date.getMonth(), d))
  const day = utc.getUTCDay() || 7
  utc.setUTCDate(utc.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1))
  const week = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7)
  return `${utc.getUTCFullYear()}-W${String(week).padStart(2, "0")}`
}

export function questStatus(board: BoardState, quest: RealQuest, now: Date): "open" | "pending" | "approved" | "rejected" {
  const period = periodKey(quest.frequency, now)
  return board.marks.find((mark) => mark.questId === quest.id && mark.period === period)?.status ?? "open"
}

function pushLog(board: BoardState, at: number, text: string): void {
  board.log.push({ at, text })
  if (board.log.length > 80) board.log.splice(0, board.log.length - 80)
}

export async function hashPin(pin: string): Promise<string> {
  if (!/^\d{4}$/.test(pin)) throw new Error("PIN needs 4 digits")
  const data = new TextEncoder().encode(`${SALT}:${pin}`)
  const digest = await crypto.subtle.digest("SHA-256", data)
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("")
}

export function sameHash(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

export function markDone(board: BoardState, questId: string, now: Date): { ok: boolean; message: string } {
  const quest = board.quests.find((item) => item.id === questId)
  if (!quest) return { ok: false, message: "That chore isn't on the board." }
  const period = periodKey(quest.frequency, now)
  const existing = board.marks.find((mark) => mark.questId === questId && mark.period === period)
  if (existing?.status === "approved") return { ok: false, message: `${quest.name} is already counted.` }
  if (existing?.status === "pending") return { ok: false, message: `${quest.name} is waiting on a parent.` }
  if (existing) {
    existing.status = "pending"
    existing.at = now.getTime()
  } else {
    board.marks.push({ questId, period, status: "pending", at: now.getTime() })
  }
  pushLog(board, now.getTime(), `Marked done: ${quest.name}. Waiting on a parent.`)
  return { ok: true, message: `${quest.name} is waiting on a parent.` }
}

export function approveMarks(board: BoardState, questIds: string[], now: Date): { count: number; tokens: number; xp: number } {
  let tokens = 0
  let xp = 0
  let count = 0
  for (const mark of board.marks) {
    if (mark.status !== "pending" || !questIds.includes(mark.questId)) continue
    const quest = board.quests.find((item) => item.id === mark.questId)
    if (!quest) continue
    mark.status = "approved"
    tokens += quest.tokens
    xp += quest.xp
    count += 1
    pushLog(board, now.getTime(), `Approved ${quest.name}: +${quest.tokens} tokens.`)
  }
  board.tokens += tokens
  board.xp += xp
  return { count, tokens, xp }
}

export function rejectMarks(board: BoardState, questIds: string[], now: Date): number {
  let count = 0
  for (const mark of board.marks) {
    if (mark.status !== "pending" || !questIds.includes(mark.questId)) continue
    mark.status = "rejected"
    count += 1
    const quest = board.quests.find((item) => item.id === mark.questId)
    pushLog(board, now.getTime(), `Sent back: ${quest?.name ?? mark.questId}.`)
  }
  return count
}

export function oddsLabel(box: LootBoxDef): string {
  return `${box.odds.cosmetic}% keepsake · ${box.odds.tokens}% a few tokens back · ${box.odds.voucher}% a real-world voucher`
}

function grantCosmetic(save: Save, item: CosmeticDef): void {
  if (item.outfitId && !save.outfits.includes(item.outfitId)) save.outfits.push(item.outfitId)
  if (item.posterId && !save.posters.includes(item.posterId)) save.posters.push(item.posterId)
}

export function openBox(save: Save, boxId: string, random: () => number, now: number): { ok: true; reveal: Reveal } | { ok: false; message: string } {
  const box = LOOT_BOXES.find((item) => item.id === boxId)
  if (!box) return { ok: false, message: "That box isn't on the shelf." }
  const total = box.odds.cosmetic + box.odds.tokens + box.odds.voucher
  if (total !== 100) return { ok: false, message: "This box's odds don't add up. Leave it closed." }
  const board = ensureBoard(save)
  if (board.tokens < box.cost) return { ok: false, message: `A ${box.name} costs ${box.cost} tokens. You have ${board.tokens}.` }
  board.tokens -= box.cost
  const roll = random()
  const voucherCut = box.odds.voucher / 100
  const tokenCut = voucherCut + box.odds.tokens / 100
  if (roll < voucherCut) {
    const reward = board.rewards[Math.floor(random() * board.rewards.length)] ?? board.rewards[0]
    if (!reward) {
      board.tokens += box.cost
      return { ok: false, message: "There are no rewards to put in a voucher." }
    }
    const uid = `v-${now}-${Math.floor(random() * 10000)}`
    board.vouchers.push({ uid, rewardId: reward.id, status: "held", at: now })
    pushLog(board, now, `Opened a ${box.name}: voucher for ${reward.name}.`)
    return {
      ok: true,
      reveal: {
        kind: "voucher",
        heading: reward.name,
        detail: "A real-world voucher. It waits in your bag until a parent redeems it with you. The odds were on the box.",
      },
    }
  }
  if (roll < tokenCut) {
    board.tokens += box.tokenPayout
    pushLog(board, now, `Opened a ${box.name}: ${box.tokenPayout} tokens back.`)
    return {
      ok: true,
      reveal: {
        kind: "tokens",
        heading: `${box.tokenPayout} Lantern Tokens`,
        detail: "The lantern was full of spare light. Those tokens are back in your pocket.",
      },
    }
  }
  const item = COSMETICS[Math.floor(random() * COSMETICS.length)]
  if (!item) {
    board.tokens += box.cost
    return { ok: false, message: "The keepsake shelf is empty." }
  }
  if (board.cosmetics.includes(item.id)) {
    board.tokens += box.duplicateTokens
    pushLog(board, now, `Opened a ${box.name}: already had ${item.name}, +${box.duplicateTokens} tokens.`)
    return {
      ok: true,
      reveal: {
        kind: "duplicate",
        heading: `You already have ${item.name}`,
        detail: `Duplicates aren't stacked. It folded into ${box.duplicateTokens} Lantern Tokens.`,
      },
    }
  }
  board.cosmetics.push(item.id)
  grantCosmetic(save, item)
  pushLog(board, now, `Opened a ${box.name}: ${item.name}.`)
  return { ok: true, reveal: { kind: "cosmetic", heading: item.name, detail: item.blurb } }
}

export function buyReward(board: BoardState, rewardId: string, now: number): { ok: boolean; message: string } {
  const reward = board.rewards.find((item) => item.id === rewardId)
  if (!reward) return { ok: false, message: "That reward isn't in the shop." }
  if (board.tokens < reward.price) return { ok: false, message: `${reward.name} is ${reward.price} tokens. You have ${board.tokens}.` }
  board.tokens -= reward.price
  const uid = `v-${now}-${board.vouchers.length}`
  board.vouchers.push({ uid, rewardId: reward.id, status: "held", at: now })
  pushLog(board, now, `Bought a voucher: ${reward.name} for ${reward.price} tokens.`)
  return { ok: true, message: `${reward.name} is in your bag. A parent redeems it with you.` }
}

export function redeemVoucher(board: BoardState, uid: string, now: number): { ok: boolean; message: string } {
  const voucher = board.vouchers.find((item) => item.uid === uid)
  if (!voucher || voucher.status !== "held") return { ok: false, message: "That voucher is already settled." }
  const reward = board.rewards.find((item) => item.id === voucher.rewardId)
  voucher.status = "redeemed"
  voucher.redeemedAt = now
  const name = reward?.name ?? "A reward"
  pushLog(board, now, `Redeemed ${name}.`)
  return { ok: true, message: `${name} is redeemed. It's in the parent log.` }
}

export function equipCosmetic(save: Save, id: string): string {
  const item = cosmeticById(id)
  const board = ensureBoard(save)
  if (!item || !board.cosmetics.includes(id)) return "That keepsake isn't yours yet."
  if (item.kind === "outfit" && item.outfitId) {
    grantCosmetic(save, item)
    save.outfit = item.outfitId
    return `Wearing ${item.name}.`
  }
  if (item.kind === "poster" && item.posterId) {
    grantCosmetic(save, item)
    const empty = save.posterSlots.findIndex((slot) => slot === null)
    if (empty >= 0) save.posterSlots[empty] = item.posterId
    else save.posterSlots[0] = item.posterId
    return `${item.name} is on the wall.`
  }
  if (item.kind === "decor") {
    if (board.equippedDecor.includes(id)) board.equippedDecor = board.equippedDecor.filter((decor) => decor !== id)
    else board.equippedDecor.push(id)
    return board.equippedDecor.includes(id) ? `${item.name} is out in the room.` : `${item.name} is packed away.`
  }
  board.dogAccessory = board.dogAccessory === id ? null : id
  return board.dogAccessory ? `${save.dogName} is wearing ${item.name}.` : "Bandana off."
}

export function writeQuest(board: BoardState, quest: RealQuest): string | null {
  const name = quest.name.trim()
  const description = quest.description.trim()
  if (!name || name.length > 40) return "Name needs 1–40 characters."
  if (!description || description.length > 180) return "Description needs 1–180 characters."
  if (!Number.isInteger(quest.tokens) || quest.tokens < 1 || quest.tokens > 50) return "Token reward should be 1–50."
  if (!Number.isInteger(quest.xp) || quest.xp < 1 || quest.xp > 40) return "XP should be 1–40."
  if (quest.frequency !== "daily" && quest.frequency !== "weekly") return "Choose daily or weekly."
  const clean = { ...quest, name, description }
  const index = board.quests.findIndex((item) => item.id === quest.id)
  if (index >= 0) board.quests[index] = clean
  else board.quests.push(clean)
  return null
}

export function writeReward(board: BoardState, reward: RealReward): string | null {
  const name = reward.name.trim()
  const detail = reward.detail.trim()
  if (!name || name.length > 48) return "Name needs 1–48 characters."
  if (!detail || detail.length > 180) return "Detail needs 1–180 characters."
  if (!Number.isInteger(reward.price) || reward.price < 1 || reward.price > 200) return "Price should be 1–200 tokens."
  const clean = { ...reward, name, detail }
  const index = board.rewards.findIndex((item) => item.id === reward.id)
  if (index >= 0) board.rewards[index] = clean
  else board.rewards.push(clean)
  return null
}

export function restoreWrittenLists(board: BoardState, now: number): void {
  board.quests = DEFAULT_QUESTS.map((quest) => ({ ...quest }))
  board.rewards = DEFAULT_REWARDS.map((reward) => ({ ...reward }))
  pushLog(board, now, "Restored quests and rewards from the written list.")
}

export function exportSave(save: Save): string {
  const bytes = new TextEncoder().encode(JSON.stringify(save))
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

export function importSave(code: string): Save | null {
  try {
    const binary = atob(code.trim())
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Save
    if (!parsed || parsed.v !== 1 || typeof parsed.playerName !== "string" || !parsed.flags) return null
    parsed.posterSlots = normalizePosterSlots(parsed.posterSlots)
    parsed.hunt = normalizeHunt(parsed.hunt)
    ensureBoard(parsed)
    return parsed
  } catch {
    return null
  }
}

export function lootBoxes(): LootBoxDef[] {
  return LOOT_BOXES
}
