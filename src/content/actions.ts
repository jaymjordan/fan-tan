import type { Action, Dest, Dir } from "./types"

export const say = (text: string, speaker?: string): Action => ({ type: "say", text, speaker })

export const choose = (prompt: string | null, options: [string, Action[]][]): Action => ({
  type: "choose",
  prompt: prompt ?? undefined,
  options: options.map(([label, actions]) => ({ label, actions })),
})

/** Run `then` when the flag is set. */
export const when = (flag: string, then: Action[], otherwise: Action[] = []): Action => ({
  type: "ifFlag",
  flag,
  then,
  else: otherwise,
})

/** Run `then` when the flag is missing. */
export const unless = (flag: string, then: Action[], otherwise: Action[] = []): Action => ({
  type: "ifNotFlag",
  flag,
  then,
  else: otherwise,
})

/** Extra actions on one day. Keep these synchronous (no dialogue), or use onDay. */
export const ifDay = (day: number, then: Action[], otherwise?: Action[]): Action => ({
  type: "ifDay",
  day,
  then,
  else: otherwise,
})

/** Exactly one day's script. Use this when the lines differ. */
export const onDay = (cases: Partial<Record<number, Action[]>>): Action => ({
  type: "switchDay",
  cases,
})

export const onDest = (cases: { school: Action[]; pace: Action[]; ballet?: Action[]; mayfair?: Action[]; uptown?: Action[]; village?: Action[]; home: Action[]; none: Action[] }): Action => ({
  type: "destSwitch",
  ...cases,
})

export const flag = (name: string): Action => ({ type: "setFlag", flag: name })

export const objective = (quest: string, id: string): Action => ({ type: "objective", quest, id })

export const clue = (id: string): Action => ({ type: "clue", id })

export const stat = (partial: { energy?: number; mood?: number; money?: number; caffeine?: number }): Action => ({
  type: "stat",
  ...partial,
})

export const wear = (id: string): Action => ({ type: "outfit", id })

export const giveOutfit = (id: string): Action => ({ type: "giveOutfit", id })

export const ifOutfit = (id: string, then: Action[], otherwise: Action[] = []): Action => ({
  type: "ifOutfit",
  id,
  then,
  else: otherwise,
})

export const givePoster = (id: string): Action => ({ type: "givePoster", id })

export const hang = (id: string): Action => ({ type: "hangPoster", id })

export const dest = (name: Dest): Action => ({ type: "setDest", dest: name })

export const go = (room: { map: string; x: number; y: number; facing: Dir }): Action => ({
  type: "goto",
  map: room.map,
  x: room.x,
  y: room.y,
  facing: room.facing,
})

export const ride = (): Action => ({ type: "ride" })

export const journal = (title: string, body: string): Action => ({ type: "journal", title, body })

export const endDay = (): Action => ({ type: "endDay" })

export const toast = (text: string): Action => ({ type: "toast", text })

export const hearts = (): Action => ({ type: "hearts" })

export const fx = (name: "fadeGhost"): Action => ({ type: "fx", name })

export const ifMoney = (amount: number, then: Action[], otherwise: Action[]): Action => ({
  type: "ifMoney",
  amount,
  then,
  else: otherwise,
})

export const ifPoster = (id: string, then: Action[], otherwise: Action[]): Action => ({
  type: "ifPoster",
  id,
  then,
  else: otherwise,
})

export const ifJittery = (then: Action[], otherwise: Action[] = []): Action => ({
  type: "ifJittery",
  then,
  else: otherwise,
})
