import { getEveningStep } from "../game/eveningLoop"
import type { GamePluginContext } from "../game/hooks"
import { isInUptownFoodCourt } from "./seating"

export {
  RAIN_WATCH_DURATION_SECONDS,
  RAIN_WATCH_MOOD_RATE,
  WINDOW_DRIFT_SECONDS,
  WINDOW_SWAY_AMPLITUDE,
  WINDOW_SWAY_FREQ,
  computeWindowDrift,
  createRainWatchState,
  startRainWatchState,
  stepRainWatchState,
  stopRainWatchState,
  type RainWatchState,
  type RainWatchTickResult,
  type WindowDriftPose,
} from "./rainWatch"

export {
  UPTOWN_FOOD_MENU,
  canAffordUptownMeal,
  findNearestSeat,
  getSeatPromptLabel,
  isInUptownFoodCourt,
  serveUptownMeal,
  type FoodCourtMenuItem,
  type MealServiceResult,
} from "./seating"

const ENTERED_UPTOWN_TOAST_FLAG = "uptown.entered_toast"

/** Registers Uptown food court atmospheric hooks without conflicting with core engine state. */
export function initUptownFeature(ctx: GamePluginContext): void {
  let wasInFoodCourt = false

  ctx.registerFrameHook(() => {
    const save = ctx.getSave()
    if (!save) return

    const pose = ctx.getHeroPose()
    const inFoodCourt = isInUptownFoodCourt(pose.x, pose.z)

    if (inFoodCourt && !wasInFoodCourt) {
      const step = getEveningStep(save)
      if ((save.activeDay === 7 || step === "walk_to_food_court" || step === "sit_and_eat") && !save.flags[ENTERED_UPTOWN_TOAST_FLAG]) {
        save.flags[ENTERED_UPTOWN_TOAST_FLAG] = true
        ctx.toast("Warmth and cardamom drift from the stalls. Grab a bite or find a window seat.")
        ctx.persist()
      }
    }

    wasInFoodCourt = inFoodCourt
  })
}
