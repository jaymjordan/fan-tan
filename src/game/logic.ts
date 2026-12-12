import { freshBoard } from "./board"
import { freshHunt } from "./hunt"
import { CLUES, MYSTERY, OUTFITS, tuning } from "../content/config"
import { dayById, DAYS } from "../content/days"
import { DOG_HOME, RIDE } from "../content/maps"
import { scriptFor } from "../content/scripts"
import { spotById, spotVisible } from "../world/city"
import type {
  Action,
  ApplyResult,
  Daily,
  DayDef,
  Guide,
  Pos,
  Quest,
  Save,
  Summary,
} from "../content/types"

export { scriptFor }

export function displayName(save: Save): string {
  return save.playerName.trim() || "You"
}

export function fill(text: string, save: Save): string {
  return text.replaceAll("{{name}}", displayName(save)).replaceAll("{{dog}}", save.dogName)
}

export function clamp(n: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, n))
}

export function newGame(playerName: string, dogName: string): Save {
  return {
    v: 1,
    playerName: playerName.trim().slice(0, 18),
    dogName: (dogName.trim() || "Biscuit").slice(0, 18),
    energy: tuning.startingEnergy,
    mood: tuning.startingMood,
    money: tuning.startingMoney,
    outfit: "casual",
    outfits: ["casual"],
    posters: ["blue"],
    posterSlots: ["blue", null, null],
    completedDays: [],
    activeDay: null,
    pos: null,
    memory: {},
    dog: { ...DOG_HOME },
    flags: {},
    objectives: {},
    journal: [],
    clues: [],
    daily: {},
    board: freshBoard(),
    hunt: freshHunt(),
  }
}

export function isJittery(save: Save): boolean {
  const day = save.activeDay
  if (!day) return false
  return !!save.daily[String(day)]?.jittery
}

function ensureDaily(save: Save): Daily {
  const key = String(save.activeDay ?? 0)
  if (!save.daily[key]) save.daily[key] = { caffeine: 0, jittery: false, found: [] }
  return save.daily[key]
}

function syncJitteryFlag(save: Save): void {
  if (isJittery(save)) save.flags.jittery = true
  else delete save.flags.jittery
}

function allQuests(): Quest[] {
  const list: Quest[] = [MYSTERY]
  for (const day of DAYS) if (day.quests) list.push(...day.quests)
  return list
}

export function questById(id: string): Quest | undefined {
  return allQuests().find((quest) => quest.id === id)
}

function remember(save: Save): void {
  if (save.activeDay && save.pos) save.memory[String(save.activeDay)] = { ...save.pos }
}

function move(save: Save, pos: Pos): void {
  save.pos = { ...pos }
  remember(save)
}

export function enterDay(save: Save, day: number): Action[] {
  const def = dayById(day)
  if (!def.playable || !def.start) throw new Error(`Day ${day} isn't playable`)
  save.activeDay = day
  const key = String(day)
  const first = !save.flags[`opened.${day}`]
  if (first) {
    save.flags[`opened.${day}`] = true
    delete save.flags.kettle
    delete save.flags.lunch
    save.energy = Math.max(save.energy, 78)
    save.daily[key] = { caffeine: 0, jittery: false, found: [] }
    save.pos = { ...def.start }
    save.dog = { ...DOG_HOME }
    remember(save)
    syncJitteryFlag(save)
    return def.opening ?? []
  }
  if (!save.daily[key]) save.daily[key] = { caffeine: 0, jittery: false, found: [] }
  save.pos = save.memory[key] ? { ...save.memory[key] } : { ...def.start }
  syncJitteryFlag(save)
  return []
}

function clearDest(save: Save): void {
  for (const key of Object.keys(save.flags)) {
    if (key.startsWith("dest.")) delete save.flags[key]
  }
}

export function currentDest(save: Save): "school" | "pace" | "ballet" | "mayfair" | "uptown" | "village" | "home" | null {
  if (save.flags["dest.school"]) return "school"
  if (save.flags["dest.pace"]) return "pace"
  if (save.flags["dest.ballet"]) return "ballet"
  if (save.flags["dest.mayfair"]) return "mayfair"
  if (save.flags["dest.uptown"]) return "uptown"
  if (save.flags["dest.village"]) return "village"
  if (save.flags["dest.home"]) return "home"
  return null
}

function addJournal(save: Save, title: string, body: string): void {
  save.journal.push({ day: save.activeDay ?? 0, title: fill(title, save), body: fill(body, save) })
  if (save.journal.length > 80) save.journal.splice(0, save.journal.length - 80)
}

function markObjective(save: Save, questId: string, id: string, toasts: string[]): void {
  const quest = questById(questId)
  if (!quest) throw new Error(`Unknown quest ${questId}`)
  const objective = quest.objectives.find((item) => item.id === id)
  if (!objective) throw new Error(`Unknown objective ${questId}.${id}`)
  const key = `${questId}.${id}`
  if (save.objectives[key]) return
  save.objectives[key] = true
  save.flags[key] = true
  if (id !== "sleep") toasts.push(`Updated: ${fill(objective.text, save)}`)
  const required = quest.objectives.filter((item) => !item.optional)
  const done = required.every((item) => save.objectives[`${quest.id}.${item.id}`])
  if (done && id !== "sleep" && quest.kind !== "mystery") toasts.push(`Complete: ${quest.name}`)
}

export type QuestView = {
  id: string
  name: string
  kind: Quest["kind"]
  detail: string
  done: boolean
  objectives: { id: string; text: string; done: boolean; optional: boolean }[]
}

export function questViews(save: Save): QuestView[] {
  const opened = DAYS.filter((day) => save.flags[`opened.${day.id}`])
  const quests: Quest[] = []
  if (opened.length || save.clues.length) quests.push(MYSTERY)
  for (const day of opened) quests.push(...(day.quests ?? []))
  return quests.map((quest) => {
    const objectives = quest.objectives.map((objective) => ({
      id: objective.id,
      text: fill(objective.text, save),
      done: !!save.objectives[`${quest.id}.${objective.id}`],
      optional: !!objective.optional,
    }))
    const required = objectives.filter((item) => !item.optional)
    return {
      id: quest.id,
      name: quest.name,
      kind: quest.kind,
      detail: fill(quest.detail, save),
      done: required.length > 0 && required.every((item) => item.done),
      objectives,
    }
  })
}

export function currentLead(save: Save): string {
  const day = save.activeDay
  if (!day) return ""
  const def = dayById(day)
  const main = def.quests?.find((quest) => quest.kind === "main")
  if (!main) return ""
  for (const objective of main.objectives) {
    if (!objective.optional && !save.objectives[`${main.id}.${objective.id}`]) return fill(objective.text, save)
  }
  return "Today is wrapped. Wander, or open the calendar."
}

export function activeGuides(save: Save): Guide[] {
  const day = save.activeDay
  if (!day || !save.pos) return []
  const guides = dayById(day).guides ?? []
  return guides.filter((guide) => {
    if (guide.after && !save.flags[guide.after]) return false
    if (save.flags[guide.until]) return false
    if (guide.onlyIfMap && save.pos?.map !== guide.onlyIfMap) return false
    return true
  })
}

export function guideMarkers(save: Save): { x: number; z: number; side: boolean; id: string }[] {
  if (!save.activeDay) return []
  const marks = []
  for (const guide of activeGuides(save)) {
    if (guide.objectId === "apt_dog") {
      marks.push({ x: save.dog.x, z: save.dog.y, side: true, id: "apt_dog" })
      continue
    }
    const spot = spotById(guide.objectId)
    if (!spot || !spotVisible(spot, save.activeDay, save.flags)) continue
    marks.push({ x: spot.x, z: spot.z, side: !!guide.side, id: spot.id })
  }
  return marks
}

function toastStat(label: string, amount: number, toasts: string[]): void {
  if (!amount) return
  const sign = amount > 0 ? "+" : "−"
  toasts.push(`${label} ${sign}${Math.abs(amount)}`)
}

export function apply(save: Save, action: Action): ApplyResult {
  switch (action.type) {
    case "say":
      return { say: { speaker: action.speaker ? fill(action.speaker, save) : undefined, text: fill(action.text, save) } }
    case "choose":
      return {
        choice: {
          prompt: action.prompt ? fill(action.prompt, save) : undefined,
          options: action.options.map((option) => ({ label: fill(option.label, save), actions: option.actions })),
        },
      }
    case "ifFlag":
      return { prepend: save.flags[action.flag] ? action.then : (action.else ?? []) }
    case "ifNotFlag":
      return { prepend: !save.flags[action.flag] ? action.then : (action.else ?? []) }
    case "ifDay":
      return { prepend: save.activeDay === action.day ? action.then : (action.else ?? []) }
    case "switchDay": {
      const branch = save.activeDay ? action.cases[save.activeDay] : undefined
      return { prepend: branch ?? [] }
    }
    case "ifJittery":
      return { prepend: isJittery(save) ? action.then : (action.else ?? []) }
    case "ifMoney":
      return { prepend: save.money >= action.amount ? action.then : (action.else ?? []) }
    case "ifPoster":
      return { prepend: save.posters.includes(action.id) ? action.then : (action.else ?? []) }
    case "setFlag":
      save.flags[action.flag] = true
      return {}
    case "objective": {
      const toasts: string[] = []
      markObjective(save, action.quest, action.id, toasts)
      return { toasts }
    }
    case "clue": {
      const def = CLUES[action.id]
      if (!def) throw new Error(`Unknown clue ${action.id}`)
      if (save.clues.includes(action.id)) return {}
      save.clues.push(action.id)
      save.flags[`clue.${action.id}`] = true
      ensureDaily(save).found.push(action.id)
      addJournal(save, def.title, def.journal)
      const toasts = [`Clue — ${def.title}`]
      markObjective(save, "song", def.mystery, toasts)
      return { toasts }
    }
    case "stat": {
      const toasts: string[] = []
      const daily = ensureDaily(save)
      if (action.caffeine) {
        daily.caffeine += action.caffeine
        if (daily.caffeine >= tuning.jitteryAt && !daily.jittery) {
          daily.jittery = true
          save.flags.jittery = true
          save.mood = clamp(save.mood - tuning.jitteryMood)
          toasts.push("Jittery. Your thoughts hired a hi-hat.")
        }
      }
      if (action.energy) {
        let gain = action.energy
        if (daily.jittery && gain > 0) gain = Math.max(1, Math.floor(gain / 2))
        save.energy = clamp(save.energy + gain)
        toastStat("Energy", gain, toasts)
      }
      if (action.mood) {
        save.mood = clamp(save.mood + action.mood)
        toastStat("Mood", action.mood, toasts)
      }
      if (action.money) {
        const next = save.money + action.money
        save.money = Math.max(0, next)
        if (action.money < 0) toasts.push(`−$${Math.abs(action.money)}`)
        else toasts.push(`+$${action.money}`)
      }
      return { toasts }
    }
    case "outfit":
      if (save.outfits.includes(action.id)) save.outfit = action.id
      return {}
    case "giveOutfit":
      if (!OUTFITS.some((outfit) => outfit.id === action.id)) return {}
      if (!save.outfits.includes(action.id)) {
        save.outfits.push(action.id)
        return { toasts: ["New outfit in the wardrobe."] }
      }
      return {}
    case "ifOutfit":
      return { prepend: save.outfits.includes(action.id) ? action.then : (action.else ?? []) }
    case "givePoster":
      if (!save.posters.includes(action.id)) save.posters.push(action.id)
      return { toasts: [`Poster — ${action.id === "green" ? "green squares" : action.id === "pink" ? "pink squares" : action.id}`] }
    case "hangPoster": {
      if (!save.posters.includes(action.id)) return { toasts: ["You don't have that poster yet."] }
      if (save.posterSlots.includes(action.id)) return { toasts: ["Already on the wall."] }
      const empty = save.posterSlots.findIndex((slot) => slot === null)
      if (empty >= 0) save.posterSlots[empty] = action.id
      else save.posterSlots[0] = action.id
      return { toasts: ["Hung on the wall."] }
    }
    case "setDest":
      clearDest(save)
      save.flags[`dest.${action.dest}`] = true
      return {}
    case "goto":
      move(save, { map: action.map, x: action.x, y: action.y, facing: action.facing })
      return { moved: true }
    case "ride": {
      const dest = currentDest(save)
      if (!dest) return { say: { text: "The bus idles. Nobody has named a stop." } }
      clearDest(save)
      move(save, { ...RIDE[dest] })
      return { moved: true }
    }
    case "journal":
      addJournal(save, action.title, action.body)
      return {}
    case "toast":
      return { toasts: [fill(action.text, save)] }
    case "hearts":
      return { fx: "hearts" }
    case "fx":
      return { fx: action.name }
    case "destSwitch": {
      const dest = currentDest(save)
      if (dest === "school") return { prepend: action.school }
      if (dest === "pace") return { prepend: action.pace }
      if (dest === "ballet") return { prepend: action.ballet ?? action.none }
      if (dest === "mayfair") return { prepend: action.mayfair ?? action.none }
      if (dest === "uptown") return { prepend: action.uptown ?? action.none }
      if (dest === "village") return { prepend: action.village ?? action.none }
      if (dest === "home") return { prepend: action.home }
      return { prepend: action.none }
    }
    case "endDay":
      return { ended: finishDay(save) }
    default:
      return {}
  }
}

function finishDay(save: Save): Summary {
  const day = save.activeDay
  if (!day) throw new Error("No day to finish")
  const def: DayDef = dayById(day)
  const daily = ensureDaily(save)
  const clueIds = [...daily.found]
  const jitteryCleared = daily.jittery
  let allowance = 0
  const outfitReward = day === 1 ? "floral" : day === 2 ? "stage" : day === 3 ? "dance" : ""
  if (!save.completedDays.includes(day)) {
    save.completedDays.push(day)
    allowance = tuning.dayAllowance
    save.money += allowance
    save.mood = clamp(save.mood + 4)
    if (outfitReward && OUTFITS.some((outfit) => outfit.id === outfitReward) && !save.outfits.includes(outfitReward)) {
      save.outfits.push(outfitReward)
    }
    addJournal(save, `December ${day} wrapped`, def.wrap ?? "You sleep. The day stays done.")
  }
  save.energy = 100
  daily.caffeine = 0
  daily.jittery = false
  daily.found = []
  delete save.flags.jittery
  clearDest(save)
  remember(save)
  return {
    day,
    title: def.title,
    allowance,
    clueIds,
    jitteryCleared,
    wrap: fill(def.wrap ?? "You sleep. December keeps the page.", save),
  }
}

