// @ts-expect-error node:fs used in Vitest only
import fs from "node:fs"
// @ts-expect-error node:path used in Vitest only
import path from "node:path"
import { describe, expect, it } from "vitest"
import { NPC_CAST, resolveNpcPosition } from "../src/npcs/cast"

describe("supporting cast NPCs", () => {
  it("defines all 13 unique NPCs with clips and 2-4 dialogue lines", () => {
    expect(NPC_CAST).toHaveLength(13)
    const ids = new Set(NPC_CAST.map((n) => n.id))
    expect(ids.size).toBe(13)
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

  it("places Amy in the Voice Studio with her own idle, walk, and wave model", () => {
    const amy = NPC_CAST.find((n) => n.id === "amy")
    expect(amy).toBeTruthy()
    expect(amy!.name).toBe("Amy")
    expect(amy!.role).toBe("Voice teacher")
    expect(amy!.model).toBe("/npcs/amy.glb")
    expect(amy!.defaultClip).toBe("idle")
    expect(amy!.roleClip).toBe("wave")
    expect(amy!.storySpot).toBe("studio_okada")
    expect(amy!.heightM).toBeCloseTo(1.66, 2)
    expect(amy!.hipsM).toBeCloseTo(0.859, 3)
    expect(resolveNpcPosition(amy!, null)).toEqual([-72.583, 0, -56.486])
    const modelPath = path.resolve(
      // @ts-expect-error process used in Vitest only
      process.cwd(),
      "public/npcs/amy.glb",
    )
    expect(fs.existsSync(modelPath)).toBe(true)
    expect(fs.statSync(modelPath).size).toBeGreaterThan(1_000_000)
  })
})
