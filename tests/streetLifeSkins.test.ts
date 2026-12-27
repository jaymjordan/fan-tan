// @ts-expect-error node:fs used in Vitest only
import fs from "node:fs"
// @ts-expect-error node:path used in Vitest only
import path from "node:path"
import { describe, expect, it } from "vitest"
import { NPC_CAST } from "../src/npcs/cast"
import { isCharacterAssetUrl } from "../src/world/memory"
import {
  DESKTOP_CROWD_MODELS,
  PHONE_CROWD_MODELS,
  crowdModelPool,
  maxSkinnedCrowdCount,
  pickCrowdModelUrl,
} from "../src/world/streetLifeSkins"

describe("skinned street-life crowd pool", () => {
  it("caps phone and low-graphics devices to 4 smallest indoor models and 8 active clones", () => {
    expect(crowdModelPool("low", false)).toEqual(PHONE_CROWD_MODELS)
    expect(crowdModelPool("high", true)).toEqual(PHONE_CROWD_MODELS)
    expect(crowdModelPool("medium", false)).toEqual(DESKTOP_CROWD_MODELS)
    expect(crowdModelPool("high", false)).toEqual(DESKTOP_CROWD_MODELS)
    expect(PHONE_CROWD_MODELS).toHaveLength(4)
    expect(DESKTOP_CROWD_MODELS).toHaveLength(6)

    expect(maxSkinnedCrowdCount("low", false)).toBe(8)
    expect(maxSkinnedCrowdCount("low", true)).toBe(0)
    expect(maxSkinnedCrowdCount("high", true)).toBe(0)
    expect(maxSkinnedCrowdCount("medium", false)).toBe(16)
    expect(maxSkinnedCrowdCount("high", false)).toBe(28)

    expect(pickCrowdModelUrl(0, "low", false)).toBe(PHONE_CROWD_MODELS[0])
    expect(pickCrowdModelUrl(5, "low", false)).toBe(PHONE_CROWD_MODELS[1])
  })

  it("uses only existing indoor-only Mixamo GLBs covered by phone 1024 px texture caps", () => {
    const outdoorUrls = new Set(
      NPC_CAST.filter((n) => !n.interiorRoom && !n.attachToBus && n.id !== "amy" && n.id !== "rowan").map((n) => n.model),
    )
    for (const url of DESKTOP_CROWD_MODELS) {
      expect(isCharacterAssetUrl(url), url).toBe(true)
      expect(outdoorUrls.has(url), `${url} should not duplicate an outdoor street NPC`).toBe(false)
      const file = path.resolve(
        // @ts-expect-error process used in Vitest only
        process.cwd(),
        "public",
        url.replace(/^\//, ""),
      )
      expect(fs.existsSync(file), file).toBe(true)
      expect(fs.statSync(file).size, url).toBeGreaterThan(1_000_000)
    }
  })
})
