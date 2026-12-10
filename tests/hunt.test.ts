import { describe, expect, it } from "vitest"
import { HUNT_STOPS, distanceMetres, freshHunt, huntUnlocked, nearStop, nextHuntStop, normalizeHunt, recordVisit } from "../src/game/hunt"

describe("Victoria hunt", () => {
  it("opens after Christmas or after the final chapter", () => {
    expect(huntUnlocked([], new Date(2026, 11, 24))).toBe(false)
    expect(huntUnlocked([], new Date(2026, 11, 5), true)).toBe(true)
    expect(huntUnlocked([24], new Date(2026, 11, 24))).toBe(true)
    expect(huntUnlocked([], new Date(2026, 11, 25))).toBe(true)
    expect(huntUnlocked([], new Date(2027, 0, 2))).toBe(true)
  })

  it("checks a public stop without saving raw coordinates", () => {
    const gate = HUNT_STOPS[0]
    expect(distanceMetres(gate.latitude, gate.longitude, gate.latitude, gate.longitude)).toBe(0)
    expect(nearStop(gate, gate.latitude, gate.longitude, 18).ok).toBe(true)
    expect(nearStop(gate, gate.latitude, gate.longitude, 200).ok).toBe(false)
    expect(nearStop(gate, 48.41944, -123.37028, 18).ok).toBe(false)
    const progress = freshHunt()
    expect(recordVisit(progress, HUNT_STOPS[1].id, "self", 1)).toBe(false)
    expect(recordVisit(progress, gate.id, "location", 1000)).toBe(true)
    expect(recordVisit(progress, gate.id, "location", 1001)).toBe(false)
    expect(nextHuntStop(progress)?.id).toBe(HUNT_STOPS[1].id)
    expect(JSON.stringify(progress)).not.toMatch(/latitude|longitude|accuracy/)
  })

  it("migrates old saves and ignores invalid check-ins", () => {
    expect(normalizeHunt(undefined)).toEqual(freshHunt())
    expect(normalizeHunt({ visits: [{ id: "gate", at: 1, method: "self" }, { id: "gate", at: 2, method: "location" }, { id: "home", at: 3, method: "self" }] })).toEqual({ visits: [{ id: "gate", at: 1, method: "self" }] })
    const olderFinish = normalizeHunt({ visits: ["gate", "fantan", "parliament"].map((id, at) => ({ id, at, method: "self" })) })
    expect(nextHuntStop(olderFinish)?.id).toBe("causeway")
    expect(recordVisit(olderFinish, "causeway", "self", 4)).toBe(true)
    expect(nextHuntStop(olderFinish)).toBeNull()
  })
})
