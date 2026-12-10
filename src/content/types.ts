export type Dir = "up" | "down" | "left" | "right"
export type Dest = "school" | "pace" | "ballet" | "mayfair" | "uptown" | "village" | "home"

export type Pos = { map: string; x: number; y: number; facing: Dir; yaw?: number }

import type { RealQuest, RealReward } from "./realworld"
import type { PosterSlots } from "../game/posters"
import type { HuntProgress } from "../game/hunt"

export type Daily = { caffeine: number; jittery: boolean; found: string[] }

export type BoardMark = {
  questId: string
  period: string
  status: "pending" | "approved" | "rejected"
  at: number
}

export type BoardVoucher = {
  uid: string
  rewardId: string
  status: "held" | "redeemed"
  at: number
  redeemedAt?: number
}

export type BoardLog = { at: number; text: string }

export type BoardState = {
  pinHash: string | null
  tokens: number
  xp: number
  quests: RealQuest[]
  rewards: RealReward[]
  marks: BoardMark[]
  cosmetics: string[]
  equippedDecor: string[]
  dogAccessory: string | null
  vouchers: BoardVoucher[]
  log: BoardLog[]
}

export type JournalEntry = { day: number; title: string; body: string }

export type Save = {
  v: 1
  playerName: string
  dogName: string
  energy: number
  mood: number
  money: number
  outfit: string
  posters: string[]
  posterSlots: PosterSlots
  completedDays: number[]
  activeDay: number | null
  pos: Pos | null
  memory: Record<string, Pos>
  dog: { x: number; y: number; facing: Dir }
  outfits: string[]
  flags: Record<string, boolean>
  objectives: Record<string, boolean>
  journal: JournalEntry[]
  clues: string[]
  daily: Record<string, Daily>
  board: BoardState
  hunt: HuntProgress
}

export type Action =
  | { type: "say"; text: string; speaker?: string }
  | { type: "choose"; prompt?: string; options: { label: string; actions: Action[] }[] }
  | { type: "ifFlag"; flag: string; then: Action[]; else?: Action[] }
  | { type: "ifNotFlag"; flag: string; then: Action[]; else?: Action[] }
  | { type: "ifDay"; day: number; then: Action[]; else?: Action[] }
  | { type: "switchDay"; cases: Partial<Record<number, Action[]>> }
  | { type: "ifJittery"; then: Action[]; else?: Action[] }
  | { type: "ifMoney"; amount: number; then: Action[]; else?: Action[] }
  | { type: "ifPoster"; id: string; then: Action[]; else?: Action[] }
  | { type: "setFlag"; flag: string }
  | { type: "objective"; quest: string; id: string }
  | { type: "clue"; id: string }
  | { type: "stat"; energy?: number; mood?: number; money?: number; caffeine?: number }
  | { type: "outfit"; id: string }
  | { type: "giveOutfit"; id: string }
  | { type: "ifOutfit"; id: string; then: Action[]; else?: Action[] }
  | { type: "givePoster"; id: string }
  | { type: "hangPoster"; id: string }
  | { type: "setDest"; dest: Dest }
  | { type: "goto"; map: string; x: number; y: number; facing: Dir }
  | { type: "ride" }
  | { type: "journal"; title: string; body: string }
  | { type: "endDay" }
  | { type: "toast"; text: string }
  | { type: "hearts" }
  | { type: "fx"; name: "fadeGhost" }
  | { type: "destSwitch"; school: Action[]; pace: Action[]; ballet?: Action[]; mayfair?: Action[]; uptown?: Action[]; village?: Action[]; home: Action[]; none: Action[] }

export type GameObject = {
  id: string
  x: number
  y: number
  w?: number
  h?: number
  sprite: string
  label: string
  who?: string
  solid?: boolean
  step?: boolean
  decorative?: boolean
  line?: string
  flicker?: boolean
  script?: string
  days?: number[]
  requireFlag?: string
  hideFlag?: string
}

export type Lighting = "warm" | "dusk" | "flat" | "dim" | "stage"

export type GameMap = {
  id: string
  name: string
  theme: "home" | "alley" | "studio" | "bus" | "school" | "stage"
  lighting: Lighting
  music: "home" | "alley" | "bus" | "school" | "rehearsal"
  snow?: boolean
  rows: string[]
  objects: GameObject[]
}

export type Objective = { id: string; text: string; optional?: boolean }

export type Quest = {
  id: string
  name: string
  kind: "main" | "side" | "mystery"
  detail: string
  objectives: Objective[]
}

export type Guide = {
  objectId: string
  until: string
  after?: string
  onlyIfMap?: string
  side?: boolean
}

export type DayDef = {
  id: number
  title: string
  teaser: string
  playable: boolean
  start?: Pos
  opening?: Action[]
  quests?: Quest[]
  guides?: Guide[]
  golden?: string[]
  wrap?: string
}

export type ClueDef = {
  id: string
  title: string
  text: string
  found: string
  journal: string
  mystery: string
}

export type Outfit = {
  id: string
  name: string
  shirt: string
  pants: string
  scarf: string | null
  blurb: string
}

export type Poster = {
  id: string
  name: string
  colors: [string, string, string, string]
  blurb: string
}

export type Summary = {
  day: number
  title: string
  allowance: number
  clueIds: string[]
  jitteryCleared: boolean
  wrap: string
}

export type ApplyResult = {
  prepend?: Action[]
  say?: { speaker?: string; text: string }
  choice?: { prompt?: string; options: { label: string; actions: Action[] }[] }
  toasts?: string[]
  moved?: boolean
  ended?: Summary
  fx?: "fadeGhost" | "hearts"
}
