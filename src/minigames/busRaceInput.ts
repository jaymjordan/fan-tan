/** Keyboard and touch input helpers for the Douglas Bus Race. */

export type BusRaceTouchState = {
  left: boolean
  right: boolean
  gas: boolean
  brake: boolean
  boost: boolean
  autoGas: boolean
}

export type BusRaceDriveInput = {
  accel: boolean
  brake: boolean
  left: boolean
  right: boolean
  boost: boolean
}

export function emptyBusRaceTouch(): BusRaceTouchState {
  return { left: false, right: false, gas: false, brake: false, boost: false, autoGas: false }
}

export function wantsTouchRaceControls(input?: {
  coarse?: boolean
  maxTouchPoints?: number
  width?: number
}): boolean {
  const coarse =
    input?.coarse ?? (typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches)
  const maxTouchPoints =
    input?.maxTouchPoints ?? (typeof navigator !== "undefined" ? navigator.maxTouchPoints || 0 : 0)
  const width = input?.width ?? (typeof window !== "undefined" ? window.innerWidth : 1024)
  return Boolean(coarse) || (maxTouchPoints > 0 && width < 920)
}

export function busRaceControlsHint(touch: boolean): string {
  return touch
    ? "Hold Gas, tap Brake, steer with the arrows, Boost, then use Item"
    : "W/Up gas · S/Down brake · A/D steer · Space boost · E use item"
}

export function mergeBusRaceInput(keys: Iterable<string>, touch: BusRaceTouchState): BusRaceDriveInput {
  const held = keys instanceof Set ? keys : new Set(keys)
  const brake = held.has("KeyS") || held.has("ArrowDown") || touch.brake
  const gasHeld = held.has("KeyW") || held.has("ArrowUp") || touch.gas
  const accel = !brake && (gasHeld || touch.autoGas)
  return {
    accel,
    brake,
    left: held.has("KeyA") || held.has("ArrowLeft") || touch.left,
    right: held.has("KeyD") || held.has("ArrowRight") || touch.right,
    boost: held.has("Space") || touch.boost,
  }
}
