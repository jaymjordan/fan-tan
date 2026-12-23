import { describe, expect, it } from "vitest"
import { LOOT_BOXES } from "../src/content/realworld"
import { newGame } from "../src/game/logic"
import { normalizePosterSlots } from "../src/game/posters"
import { AdaptivePixelRatio, pickQuality, pixelCap } from "../src/world/quality"
import {
  approveMarks,
  buyReward,
  ensureBoard,
  exportSave,
  hashPin,
  importSave,
  markDone,
  openBox,
  periodKey,
  redeemVoucher,
  rejectMarks,
  restoreWrittenLists,
  sameHash,
  writeQuest,
} from "../src/game/board"

const day = new Date(2026, 11, 5, 15, 0, 0)
const later = new Date(2026, 11, 6, 15, 0, 0)

function queue(values: number[]): () => number {
  let i = 0
  return () => values[Math.min(i++, values.length - 1)]
}

describe("real-world board", () => {
  it("preserves two-poster saves when adding the third wall space", () => {
    expect(normalizePosterSlots(["blue", "green"])).toEqual(["blue", "green", null])
    const save = newGame("Mina", "Biscuit")
    save.posterSlots = ["blue", "green"] as unknown as typeof save.posterSlots
    const imported = importSave(exportSave(save))
    expect(imported?.posterSlots).toEqual(["blue", "green", null])
  })
  it("approves a marked quest into tokens, once per period", async () => {
    const save = newGame("Mina", "Biscuit")
    const board = ensureBoard(save)
    expect(markDone(board, "homework", day).ok).toBe(true)
    expect(markDone(board, "homework", day).ok).toBe(false)
    const pin = await hashPin("2468")
    expect(pin).not.toContain("2468")
    expect(sameHash(pin, await hashPin("2468"))).toBe(true)
    expect(sameHash(pin, await hashPin("0000"))).toBe(false)
    board.pinHash = pin
    const paid = approveMarks(board, ["homework"], day)
    expect(paid).toEqual({ count: 1, tokens: 4, xp: 8 })
    expect(board.tokens).toBe(4)
    expect(markDone(board, "homework", day).message).toMatch(/already counted/)
    expect(markDone(board, "homework", later).ok).toBe(true)
    expect(periodKey("weekly", day)).toBe(periodKey("weekly", later))
  })

  it("lets a rejected chore be marked again, then pays the shop and a voucher", () => {
    const save = newGame("Mina", "Biscuit")
    const board = ensureBoard(save)
    markDone(board, "dishes", day)
    expect(rejectMarks(board, ["dishes"], day)).toBe(1)
    expect(markDone(board, "dishes", day).ok).toBe(true)
    approveMarks(board, ["dishes", "walk"], day)
    expect(board.tokens).toBe(3)
    board.tokens = 12
    expect(buyReward(board, "energy", day.getTime()).ok).toBe(true)
    expect(board.tokens).toBe(6)
    const voucher = board.vouchers[0]
    expect(voucher.status).toBe("held")
    expect(redeemVoucher(board, voucher.uid, day.getTime()).ok).toBe(true)
    expect(board.vouchers[0].status).toBe("redeemed")
    expect(board.log.some((entry) => entry.text.startsWith("Redeemed"))).toBe(true)
  })

  it("opens a lantern with the printed odds and converts a duplicate", () => {
    for (const box of LOOT_BOXES) {
      expect(box.odds.cosmetic + box.odds.tokens + box.odds.voucher).toBe(100)
    }
    const save = newGame("Mina", "Biscuit")
    const board = ensureBoard(save)
    board.tokens = 40
    const voucher = openBox(save, "paper", queue([0.01, 0, 0]), 1)
    expect(voucher.ok && voucher.reveal.kind).toBe("voucher")
    const tokens = openBox(save, "paper", queue([0.1, 0]), 2)
    expect(tokens.ok && tokens.reveal.kind).toBe("tokens")
    const first = openBox(save, "paper", queue([0.5, 0]), 3)
    expect(first.ok && first.reveal.kind).toBe("cosmetic")
    const owned = board.cosmetics.length
    const again = openBox(save, "paper", queue([0.5, 0]), 4)
    expect(again.ok && again.reveal.kind).toBe("duplicate")
    expect(board.cosmetics.length).toBe(owned)
    expect(again.ok && again.reveal.detail).toMatch(/3 Lantern Tokens/)
  })

  it("keeps parent edits and a save code", () => {
    const save = newGame("Mina", "Biscuit")
    const board = ensureBoard(save)
    expect(writeQuest(board, { id: "plants", name: "Water the fern", description: "The corner one.", tokens: 2, xp: 4, frequency: "weekly" })).toBeNull()
    expect(board.quests.some((quest) => quest.id === "plants")).toBe(true)
    board.tokens = 9
    const code = exportSave(save)
    expect(code).not.toContain("Mina")
    const loaded = importSave(code)
    expect(loaded?.playerName).toBe("Mina")
    expect(loaded?.board.tokens).toBe(9)
    expect(loaded?.board.quests.some((quest) => quest.name === "Water the fern")).toBe(true)
    restoreWrittenLists(loaded!.board, 5)
    expect(loaded?.board.quests.some((quest) => quest.id === "plants")).toBe(false)
    expect(importSave("nope")).toBeNull()
  })
})

describe("graphics quality", () => {
  it("picks a lighter setting for a small phone and high for a desktop", () => {
    expect(pickQuality({ coarse: true, cores: 4, memory: 3 })).toBe("low")
    expect(pickQuality({ coarse: true, cores: 8, memory: 6 })).toBe("medium")
    expect(pickQuality({ coarse: true, cores: 6, memory: 4, phone: true })).toBe("low")
    expect(pickQuality({ coarse: false, cores: 8, memory: 8 })).toBe("medium")
    expect(pixelCap("low")).toBe(1.25)
    expect(pixelCap("medium")).toBe(2)
    expect(pixelCap("high")).toBe(3)
  })

  it("reduces pixel density after sustained slow active frames and resets on a graphics change", () => {
    const adaptive = new AdaptivePixelRatio()
    expect(adaptive.cap("medium")).toBe(2)
    for (let i = 0; i < 200; i++) expect(adaptive.observe(1 / 60, true, "medium")).toBe(false)
    expect(adaptive.observe(0.5, true, "medium")).toBe(false)
    let changed = false
    for (let i = 0; i < 300; i++) changed ||= adaptive.observe(1 / 30, true, "medium")
    expect(changed).toBe(true)
    expect(adaptive.cap("medium")).toBeCloseTo(1.6, 5)
    expect(adaptive.cap("low")).toBe(1.25)
    adaptive.reset()
    expect(adaptive.cap("medium")).toBe(2)
  })

  it("ignores background and one-off pauses when measuring frame pacing", () => {
    const adaptive = new AdaptivePixelRatio()
    for (let i = 0; i < 240; i++) adaptive.observe(1 / 60, true, "medium")
    for (let i = 0; i < 240; i++) adaptive.observe(1 / 30, false, "medium")
    for (let i = 0; i < 240; i++) adaptive.observe(1 / 60, true, "medium")
    expect(adaptive.cap("medium")).toBe(2)
  })
})
