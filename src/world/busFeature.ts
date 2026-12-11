import * as THREE from "three"
import type { Save } from "../content/types"
import { BUS_FARE, getEveningStep } from "../game/eveningLoop"
import type { GamePluginContext } from "../game/hooks"
import type { BusState } from "./victoriaMap"

export { BUS_FARE }

export type BusLeg = "north" | "south"

export const BUS_BOARD_MAX_DIST = 4.8

/** Human-readable route label for the Douglas St bus leg. */
export function getBusRouteLabel(leg: BusLeg): string {
  return leg === "north" ? "30 Uptown" : "30 Downtown"
}

/** Formats the boarding prompt for the given bus leg and fare availability. */
export function getBusBoardingPrompt(leg: BusLeg, hasFare = true): string {
  const route = getBusRouteLabel(leg)
  if (!hasFare) return `Need $${BUS_FARE.toFixed(2)} for ${route}`
  return `Press E to board · ${route} ($${BUS_FARE.toFixed(2)})`
}

export type BusBoardStatus =
  | { ok: true; leg: BusLeg; dist: number | null }
  | {
      ok: false
      reason: "no_save" | "not_dwelling" | "no_door" | "too_far" | "insufficient_funds"
    }

/** Evaluates whether the player can currently board the bus, with a structured reason. */
export function getBusBoardStatus(
  save: Save | null,
  busState: BusState | null,
  heroPos?: { x: number; z: number } | null,
  doorPos?: { x: number; z: number } | null,
  maxDist = BUS_BOARD_MAX_DIST,
): BusBoardStatus {
  if (!save) return { ok: false, reason: "no_save" }
  if (!busState?.dwelling) return { ok: false, reason: "not_dwelling" }

  let dist: number | null = null
  if (heroPos !== undefined || doorPos !== undefined) {
    if (!heroPos || !doorPos) return { ok: false, reason: "no_door" }
    dist = Math.hypot(doorPos.x - heroPos.x, doorPos.z - heroPos.z)
    if (dist > maxDist) return { ok: false, reason: "too_far" }
  }

  if (save.money < BUS_FARE) return { ok: false, reason: "insufficient_funds" }
  return { ok: true, leg: busState.leg, dist }
}

/** Returns true when the player has fare, the bus is dwelling, and the door is in range. */
export function canBoardBus(
  save: Save | null,
  busState: BusState | null,
  heroPos?: { x: number; z: number } | null,
  doorPos?: { x: number; z: number } | null,
  maxDist = BUS_BOARD_MAX_DIST,
): boolean {
  return getBusBoardStatus(save, busState, heroPos, doorPos, maxDist).ok
}

/**
 * Registers the Douglas St bus state/arrival observer hook without overriding
 * `engine.ts` boarding or ride camera control.
 */
export function initBusFeature(ctx: GamePluginContext): void {
  const doorVec = new THREE.Vector3()
  let wasDwelling = false
  let lastAnnouncedKey = ""

  ctx.registerFrameHook(() => {
    const save = ctx.getSave()
    const busState = ctx.worldAssets.getBusState()
    if (!save || !busState) {
      wasDwelling = false
      return
    }

    const justArrived = !wasDwelling && busState.dwelling
    wasDwelling = busState.dwelling

    if (!busState.dwelling) return

    const doorPos = ctx.worldAssets.getBusDoorPos(doorVec)
    if (!doorPos) return

    const step = getEveningStep(save)
    const matchesLeg =
      (busState.leg === "north" && (step === "leave_home" || step === "catch_bus_north")) ||
      (busState.leg === "south" && step === "catch_bus_south")
    if (!matchesLeg) return

    const hero = ctx.getHeroPose()
    const dist = Math.hypot(doorPos.x - hero.x, doorPos.z - hero.z)
    if (!justArrived && dist > 14) return

    const key = `${busState.leg}:${step}`
    if (lastAnnouncedKey === key) return
    lastAnnouncedKey = key

    const route = getBusRouteLabel(busState.leg)
    if (save.money >= BUS_FARE) {
      ctx.toast(`${route} is at the stop ($${BUS_FARE.toFixed(2)}).`)
    } else {
      ctx.toast(`${route} is at the stop (need $${BUS_FARE.toFixed(2)} fare).`)
    }
  })
}
