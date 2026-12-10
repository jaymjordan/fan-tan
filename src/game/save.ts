import { ensureBoard } from "./board"
import { newGame } from "./logic"
import { normalizePosterSlots } from "./posters"
import { normalizeHunt } from "./hunt"
import type { Save } from "../content/types"

const KEY = "lantern-days-v1"

export function loadSave(): Save | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Save
    if (!parsed || parsed.v !== 1 || typeof parsed.playerName !== "string" || !parsed.flags || !parsed.daily) return null
    parsed.posterSlots = normalizePosterSlots(parsed.posterSlots)
    parsed.hunt = normalizeHunt(parsed.hunt)
    if (!parsed.memory) parsed.memory = {}
    if (!parsed.journal) parsed.journal = []
    if (!parsed.clues) parsed.clues = []
    if (!parsed.dog) parsed.dog = { x: 3, y: 3, facing: "down" }
    ensureBoard(parsed)
    return parsed
  } catch {
    return null
  }
}

export function writeSave(save: Save): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(save))
  } catch {
    /* private mode or a full disk — the day stays in memory */
  }
}

export function clearSave(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
}

export function hasSave(): boolean {
  return loadSave() !== null
}

export { newGame }
