import type { Save } from "../content/types"

export type EveningStepId =
  | "leave_home"
  | "catch_bus_north"
  | "walk_to_food_court"
  | "sit_and_eat"
  | "watch_rain"
  | "catch_bus_south"
  | "home_dry_sleep"
  | "done"

export type EveningStepDef = {
  id: EveningStepId
  label: string
}

export const EVENING_STEPS: EveningStepDef[] = [
  { id: "leave_home", label: "Walk to the Douglas bus stop" },
  { id: "catch_bus_north", label: "Catch the northbound bus ($2.50)" },
  { id: "walk_to_food_court", label: "Walk into the Uptown food court" },
  { id: "sit_and_eat", label: "Find a seat (or grab food from Arjun)" },
  { id: "watch_rain", label: "Hold E to watch the rain" },
  { id: "catch_bus_south", label: "Catch the bus back downtown ($2.50)" },
  { id: "home_dry_sleep", label: "Walk home, dry off, and sleep" },
  { id: "done", label: "Evening complete" },
]

export const BUS_FARE = 2.5
export const FOOD_COST = 9

export function getEveningStep(save: Save): EveningStepId {
  for (const s of EVENING_STEPS) {
    if (save.flags[`evening.step.${s.id}`]) return s.id
  }
  return "leave_home"
}

export function getEveningStepLabel(save: Save): string {
  const id = getEveningStep(save)
  return EVENING_STEPS.find((s) => s.id === id)?.label ?? EVENING_STEPS[0].label
}

export function setEveningStep(save: Save, step: EveningStepId): void {
  for (const s of EVENING_STEPS) delete save.flags[`evening.step.${s.id}`]
  save.flags[`evening.step.${step}`] = true
  if (step === "walk_to_food_court" || step === "sit_and_eat") {
    save.objectives["d7.bus"] = true
  }
  if (step === "watch_rain") {
    save.objectives["d7.bus"] = true
    save.objectives["d7.food"] = true
  }
  if (step === "catch_bus_south") {
    save.objectives["d7.bus"] = true
    save.objectives["d7.food"] = true
    save.objectives["d7.window"] = true
  }
  if (step === "home_dry_sleep") {
    save.objectives["d7.bus"] = true
    save.objectives["d7.food"] = true
    save.objectives["d7.window"] = true
    save.objectives["d7.home"] = true
  }
  if (step === "done") {
    save.objectives["d7.bus"] = true
    save.objectives["d7.food"] = true
    save.objectives["d7.window"] = true
    save.objectives["d7.home"] = true
    save.objectives["d7.sleep"] = true
  }
}

export function clampStat(value: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, value))
}

/** Deducts cash safely; returns false if insufficient funds, never goes below 0. */
export function spendCash(save: Save, amount: number): boolean {
  if (amount <= 0) return true
  if (save.money < amount) return false
  save.money = Math.max(0, Math.round((save.money - amount) * 100) / 100)
  return true
}

export function adjustEnergy(save: Save, delta: number): void {
  save.energy = clampStat(save.energy + delta)
}

export function adjustMood(save: Save, delta: number): void {
  save.mood = clampStat(save.mood + delta)
}

/** Per-frame continuous energy & mood update based on activity and shelter. */
export function tickEveningStats(
  save: Save,
  opts: {
    dt: number
    walking: boolean
    running?: boolean
    speedMps?: number
    raining: boolean
    sheltered: boolean
    seated: boolean
    watchingRain: boolean
  },
): { lowEnergyHint: boolean } {
  const { dt, walking, running, speedMps, raining, sheltered, seated, watchingRain } = opts
  let energyDelta = 0
  let moodDelta = 0

  if (running) {
    energyDelta -= 1.35 * dt
  } else if (walking) {
    if (typeof speedMps === "number" && speedMps <= 2.75) energyDelta += 0.22 * dt
    else energyDelta -= 0.3 * dt
  }
  if (raining && !sheltered) {
    energyDelta -= 0.25 * dt
    moodDelta -= 0.18 * dt
  }
  if (seated) energyDelta += 1.1 * dt
  if (watchingRain) moodDelta += 0.55 * dt

  adjustEnergy(save, energyDelta)
  adjustMood(save, moodDelta)

  return { lowEnergyHint: save.energy < 22 }
}

export function applyMeal(save: Save): boolean {
  if (!spendCash(save, FOOD_COST)) return false
  adjustEnergy(save, 32)
  adjustMood(save, 12)
  return true
}

export function applyPetDog(save: Save): void {
  adjustMood(save, 5)
}

export function applyNpcTalk(save: Save): void {
  adjustMood(save, 3)
}
