import { describe, expect, it } from "vitest"
import { newGame } from "../src/game/logic"
import { selectNearestInteractable } from "../src/game/hooks"
import {
  applyMeal,
  applyNpcTalk,
  applyPetDog,
  BUS_FARE,
  FOOD_COST,
  getEveningStep,
  getEveningStepLabel,
  setEveningStep,
  spendCash,
  tickEveningStats,
} from "../src/game/eveningLoop"

describe("evening loop quest & stats", () => {
  it("tracks quest steps and syncs d7 objectives", () => {
    const save = newGame("Maya", "Biscuit")
    expect(getEveningStep(save)).toBe("leave_home")
    expect(getEveningStepLabel(save)).toContain("Douglas bus stop")

    setEveningStep(save, "walk_to_food_court")
    expect(save.objectives["d7.bus"]).toBe(true)

    setEveningStep(save, "watch_rain")
    expect(save.objectives["d7.food"]).toBe(true)

    setEveningStep(save, "catch_bus_south")
    expect(save.objectives["d7.window"]).toBe(true)

    setEveningStep(save, "home_dry_sleep")
    expect(save.objectives["d7.home"]).toBe(true)

    setEveningStep(save, "done")
    expect(save.objectives["d7.sleep"]).toBe(true)
  })

  it("enforces cash, energy, and mood rules without going below zero", () => {
    const save = newGame("Maya", "Biscuit")
    expect(save.money).toBe(42)

    expect(spendCash(save, BUS_FARE)).toBe(true)
    expect(save.money).toBe(39.5)

    expect(applyMeal(save)).toBe(true)
    expect(save.money).toBe(42 - BUS_FARE - FOOD_COST)

    // Cannot spend more than available cash
    expect(spendCash(save, 999)).toBe(false)
    expect(save.money).toBeGreaterThanOrEqual(0)

    const beforeMood = save.mood
    applyPetDog(save)
    expect(save.mood).toBeGreaterThan(beforeMood)

    const afterPet = save.mood
    applyNpcTalk(save)
    expect(save.mood).toBeGreaterThanOrEqual(afterPet)

    // Walking in rain drains energy and lowers mood slightly
    save.energy = 18
    const { lowEnergyHint } = tickEveningStats(save, {
      dt: 2,
      walking: true,
      raining: true,
      sheltered: false,
      seated: false,
      watchingRain: false,
    })
    expect(lowEnergyHint).toBe(true)
    expect(save.energy).toBeLessThan(18)

    // Watching rain seated restores energy and raises mood
    const rainMoodBefore = save.mood
    const rainEnergyBefore = save.energy
    tickEveningStats(save, {
      dt: 4,
      walking: false,
      raining: true,
      sheltered: true,
      seated: true,
      watchingRain: true,
    })
    expect(save.energy).toBeGreaterThan(rainEnergyBefore)
    expect(save.mood).toBeGreaterThan(rainMoodBefore)
  })

  it("selects the nearest interactable within range", () => {
    const picked = selectNearestInteractable(
      [
        () => ({ id: "far", label: "Far", x: 10, z: 0, maxDist: 4, onInteract: () => {} }),
        () => ({ id: "near", label: "Near", x: 1.5, z: 0, maxDist: 3, onInteract: () => {} }),
        () => null,
      ],
      0,
      0,
    )
    expect(picked?.target.id).toBe("near")
    expect(picked?.dist).toBeCloseTo(1.5, 4)
  })
})
