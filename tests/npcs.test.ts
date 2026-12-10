import { describe, expect, it } from "vitest"
import { NPC_CAST, resolveNpcPosition } from "../src/npcs/cast"

describe("supporting cast NPCs", () => {
  it("defines all 12 unique NPCs with clips and 2-4 dialogue lines", () => {
    expect(NPC_CAST).toHaveLength(12)
    const ids = new Set(NPC_CAST.map((n) => n.id))
    expect(ids.size).toBe(12)
    for (const npc of NPC_CAST) {
      expect(npc.model).toMatch(/^\/npcs\/[a-z_]+\.glb$/)
      expect(npc.roleClip.length).toBeGreaterThan(0)
      expect(npc.dialogue.length).toBeGreaterThanOrEqual(2)
      expect(npc.dialogue.length).toBeLessThanOrEqual(4)
    }
  })

  it("resolves positions from map_data landmarks and falls back cleanly", () => {
    const noor = NPC_CAST.find((n) => n.id === "noor_haddad")!
    const fromLandmark = resolveNpcPosition(noor, [{ name: "Market Square", pos: [-109.93, 148.24] }])
    expect(fromLandmark).toEqual([-109.93, 0, 148.24])

    const fallback = resolveNpcPosition(noor, null)
    expect(fallback).toEqual(noor.anchor.fallbackPos)
  })
})
