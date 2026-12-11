import type { FoodCourtSeat } from "../world/foodCourt"

export const RAIN_WATCH_DURATION_SECONDS = 60
export const WINDOW_DRIFT_SECONDS = 14
export const WINDOW_SWAY_FREQ = 0.16
export const WINDOW_SWAY_AMPLITUDE = 0.28
export const RAIN_WATCH_MOOD_RATE = 0.55

export type RainWatchState = {
  active: boolean
  elapsed: number
  duration: number
  seat: FoodCourtSeat | null
}

export type WindowDriftPose = {
  camPos: [number, number, number]
  lookTarget: [number, number, number]
  drift: number
  sway: number
}

export type RainWatchTickResult = {
  completed: boolean
  progress: number
  moodDelta: number
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/** Creates a fresh 60 s calm rain-watching state tracker. */
export function createRainWatchState(duration = RAIN_WATCH_DURATION_SECONDS): RainWatchState {
  return {
    active: false,
    elapsed: 0,
    duration,
    seat: null,
  }
}

/** Begins rain-watching from a food court seat. */
export function startRainWatchState(state: RainWatchState, seat: FoodCourtSeat): void {
  state.active = true
  state.elapsed = 0
  state.seat = seat
}

/** Ends rain-watching and clears the active seat. */
export function stopRainWatchState(state: RainWatchState): void {
  state.active = false
  state.seat = null
}

/** Computes the gentle camera drift and window sway pose while watching the rain. */
export function computeWindowDrift(seat: FoodCourtSeat, elapsed: number): WindowDriftPose {
  const drift = Math.min(1, Math.max(0, elapsed / WINDOW_DRIFT_SECONDS))
  const sway = Math.sin(elapsed * WINDOW_SWAY_FREQ) * WINDOW_SWAY_AMPLITUDE
  const camPos: [number, number, number] = [
    lerpNum(seat.x, seat.windowLookPos[0] + sway, drift * 0.45),
    lerpNum(1.55, 1.85, drift),
    lerpNum(seat.z - 0.8, seat.z + 1.15, drift),
  ]
  const lookTarget: [number, number, number] = [
    seat.windowLookPos[0] + sway * 0.6,
    seat.windowLookPos[1],
    seat.windowLookPos[2],
  ]
  return { camPos, lookTarget, drift, sway }
}

/** Advances the 60 s calm mood-rising state by `dt` seconds. */
export function stepRainWatchState(state: RainWatchState, dt: number): RainWatchTickResult {
  if (!state.active || dt <= 0) {
    const progress = state.duration > 0 ? Math.min(1, state.elapsed / state.duration) : 0
    return { completed: false, progress, moodDelta: 0 }
  }
  state.elapsed += dt
  const progress = state.duration > 0 ? Math.min(1, state.elapsed / state.duration) : 1
  const completed = state.elapsed >= state.duration
  if (completed) {
    state.active = false
  }
  return {
    completed,
    progress,
    moodDelta: RAIN_WATCH_MOOD_RATE * dt,
  }
}
