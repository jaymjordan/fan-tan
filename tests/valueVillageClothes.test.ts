// @ts-expect-error node:fs used in Vitest only
import fs from "node:fs"
// @ts-expect-error node:path used in Vitest only
import path from "node:path"
import { describe, expect, it } from "vitest"
import { storyNodeVisible } from "../src/world/interiorRooms"

// @ts-expect-error process used in Vitest only
const PACK_DIR = path.resolve(process.cwd(), "public/value_village_clothes_v1")

describe("value_village_clothes_v1 pack", () => {
  it("parses manifest.json with 34 standalone garments (4 quest, 15 womens, 15 mens) and 4 bundles", () => {
    const manifestPath = path.join(PACK_DIR, "manifest.json")
    expect(fs.existsSync(manifestPath)).toBe(true)
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as {
      standaloneGarments: Array<{ file: string; category: string }>
      bundles: Array<{ file: string }>
    }
    expect(manifest.standaloneGarments.length).toBe(34)
    expect(manifest.standaloneGarments.filter((g) => g.category === "quest").length).toBe(4)
    expect(manifest.standaloneGarments.filter((g) => g.category === "womens").length).toBe(15)
    expect(manifest.standaloneGarments.filter((g) => g.category === "mens").length).toBe(15)
    expect(manifest.bundles.length).toBe(4)
  })

  it("has every referenced GLB on disk with a valid binary glTF magic header", () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(PACK_DIR, "manifest.json"), "utf8")) as {
      standaloneGarments: Array<{ file: string }>
      bundles: Array<{ file: string }>
    }
    const files = [
      ...manifest.standaloneGarments.map((g) => g.file),
      ...manifest.bundles.map((b) => b.file),
    ]
    expect(files.length).toBe(38)
    for (const rel of files) {
      const full = path.join(PACK_DIR, rel)
      expect(fs.existsSync(full), rel).toBe(true)
      const buf = fs.readFileSync(full)
      expect(buf.subarray(0, 4).toString("ascii"), rel).toBe("glTF")
    }
  })

  it("gates village_cardigan visibility via hideWhenOutfit and checkout bag via showWhenOutfit", () => {
    const cardiganUd = { storyHook: "village_tag", hideWhenOutfit: "wool" }
    expect(storyNodeVisible(cardiganUd, { activeDay: 9, flags: {}, outfits: ["casual"] })).toBe(true)
    expect(storyNodeVisible(cardiganUd, { activeDay: 9, flags: {}, outfits: ["casual", "wool"] })).toBe(false)

    const bagUd = { showWhenOutfit: "wool" }
    expect(storyNodeVisible(bagUd, { activeDay: 9, flags: {}, outfits: ["casual"] })).toBe(false)
    expect(storyNodeVisible(bagUd, { activeDay: 9, flags: {}, outfits: ["casual", "wool"] })).toBe(true)
  })
})
