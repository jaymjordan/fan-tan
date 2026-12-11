import type { Save } from "../content/types"
import { FOOD_COST, applyMeal, getEveningStep, setEveningStep } from "../game/eveningLoop"
import { isInsideFoodCourt, nearestFoodCourtSeat, type FoodCourtSeat } from "../world/foodCourt"

export type FoodCourtMenuItem = {
  id: string
  label: string
  cost: number
  description: string
}

export const UPTOWN_FOOD_MENU: FoodCourtMenuItem[] = [
  {
    id: "butter_chicken_bowl",
    label: "Butter chicken bowl",
    cost: FOOD_COST,
    description: "Warm spiced tomato gravy over steamed basmati rice.",
  },
  {
    id: "chai_and_samosa",
    label: "Masala chai & samosa",
    cost: FOOD_COST,
    description: "Crisp potato samosas with a steaming paper cup of chai.",
  },
  {
    id: "hot_ramen_bowl",
    label: "Hot miso ramen",
    cost: FOOD_COST,
    description: "Rich broth and noodles while the rain taps the glass.",
  },
]

export type MealServiceResult = {
  ok: boolean
  energyGain: number
  moodGain: number
}

/** Returns true when `(x, z)` is inside the Uptown food court bounds. */
export function isInUptownFoodCourt(x: number, z: number): boolean {
  return isInsideFoodCourt(x, z)
}

/** Finds the closest food court seat within `maxDist`. */
export function findNearestSeat(x: number, z: number, maxDist = 2.0): { seat: FoodCourtSeat; dist: number } | null {
  return nearestFoodCourtSeat(x, z, maxDist)
}

/** Returns a concise interaction prompt label for a food court seat. */
export function getSeatPromptLabel(seat: FoodCourtSeat): string {
  return seat.isWindowSeat ? "Sit by rain window" : "Sit at food court table"
}

/** Checks whether the player can afford a meal at the Uptown food court. */
export function canAffordUptownMeal(save: Save): boolean {
  return save.money >= FOOD_COST
}

/** Purchases and applies a warm Uptown meal, advancing the evening loop if needed. */
export function serveUptownMeal(save: Save): MealServiceResult {
  const prevEnergy = save.energy
  const prevMood = save.mood
  if (!applyMeal(save)) {
    return { ok: false, energyGain: 0, moodGain: 0 }
  }
  const step = getEveningStep(save)
  if (step === "walk_to_food_court" || step === "sit_and_eat") {
    setEveningStep(save, "watch_rain")
  }
  return {
    ok: true,
    energyGain: save.energy - prevEnergy,
    moodGain: save.mood - prevMood,
  }
}
