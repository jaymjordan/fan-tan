import { describe, expect, it } from "vitest"
import {
  isRainyStoryDay,
  occasionalShowerStrength,
  rainForceFromSearch,
  rainIsActive,
  rainTargetStrength,
  showerCycleLength,
  DEFAULT_SHOWER_CYCLE,
} from "../src/game/rain"

describe("Victoria December rain schedule", () => {
  it("marks the story days that explicitly call for rain", () => {
    expect(isRainyStoryDay(7)).toBe(true)
    expect(isRainyStoryDay(9)).toBe(true)
    expect(isRainyStoryDay(14)).toBe(true)
    expect(isRainyStoryDay(1)).toBe(false)
    expect(isRainyStoryDay(24)).toBe(false)
    expect(isRainyStoryDay(null)).toBe(false)
  })

  it("reads URL rain force flags", () => {
    expect(rainForceFromSearch("?rain=1")).toBe("on")
    expect(rainForceFromSearch("rain=0")).toBe("off")
    expect(rainForceFromSearch("?day=14")).toBe(null)
  })

  it("keeps rainy story days wet unless rain is forced off", () => {
    expect(
      rainTargetStrength({
        force: null,
        storyDay: 14,
        elapsedSec: 3,
      }),
    ).toBe(1)
    expect(
      rainTargetStrength({
        force: "off",
        storyDay: 14,
        elapsedSec: 3,
      }),
    ).toBe(0)
    expect(
      rainTargetStrength({
        force: "on",
        storyDay: 1,
        elapsedSec: 3,
      }),
    ).toBe(1)
  })

  it("lets rain-watch override a forced dry sky", () => {
    expect(
      rainTargetStrength({
        force: "off",
        storyDay: 1,
        elapsedSec: 0,
        watchingRain: true,
      }),
    ).toBe(1)
  })

  it("fades occasional showers in and out on dry days", () => {
    const cycle = DEFAULT_SHOWER_CYCLE
    expect(occasionalShowerStrength(0)).toBe(0)
    expect(occasionalShowerStrength(cycle.drySec - 1)).toBe(0)
    const fadeMid = cycle.drySec + cycle.fadeInSec / 2
    expect(occasionalShowerStrength(fadeMid)).toBeGreaterThan(0.4)
    expect(occasionalShowerStrength(fadeMid)).toBeLessThan(0.6)
    expect(occasionalShowerStrength(cycle.drySec + cycle.fadeInSec + 2)).toBe(1)
    const fadeOutMid = cycle.drySec + cycle.fadeInSec + cycle.wetSec + cycle.fadeOutSec / 2
    expect(occasionalShowerStrength(fadeOutMid)).toBeGreaterThan(0.4)
    expect(occasionalShowerStrength(fadeOutMid)).toBeLessThan(0.6)
    expect(occasionalShowerStrength(showerCycleLength() + 1)).toBe(0)
  })

  it("uses occasional showers in free exploration and public Victoria", () => {
    const wetAt = DEFAULT_SHOWER_CYCLE.drySec + DEFAULT_SHOWER_CYCLE.fadeInSec + 1
    expect(
      rainTargetStrength({
        force: null,
        storyDay: null,
        elapsedSec: wetAt,
      }),
    ).toBe(1)
    expect(
      rainTargetStrength({
        force: null,
        storyDay: 3,
        elapsedSec: 4,
      }),
    ).toBe(0)
    expect(rainIsActive(0.2)).toBe(true)
    expect(rainIsActive(0.01)).toBe(false)
  })

  it("lets the debug rain toggle override the schedule", () => {
    expect(
      rainTargetStrength({
        force: null,
        storyDay: 14,
        elapsedSec: 0,
        debugOverride: false,
      }),
    ).toBe(0)
    expect(
      rainTargetStrength({
        force: null,
        storyDay: 2,
        elapsedSec: 0,
        debugOverride: true,
      }),
    ).toBe(1)
  })
})
