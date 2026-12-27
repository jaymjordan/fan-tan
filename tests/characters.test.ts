// @ts-expect-error node:fs used in Vitest only
import fs from "node:fs"
// @ts-expect-error node:path used in Vitest only
import path from "node:path"
import { describe, expect, it } from "vitest"
import {
  BASE_MODELS,
  FAMILY_CAST_PUBLIC,
  FAMILY_PRESETS,
  defaultCharacterSelection,
  familyPresetById,
  hasInvitedFamilyAccess,
  normalizeCharacterSelection,
  resolveCharacterModelUrl,
  sanitizeCharacterName,
  selectionFromPreset,
} from "../src/content/characters"
import {
  PHONE_CHARACTER_TEXTURE_MAX,
  isCharacterAssetUrl,
  textureCapForUrl,
} from "../src/world/memory"

describe("characters registry and phone memory caps", () => {
  it("defines the 7 invited family and friends presets", () => {
    expect(FAMILY_PRESETS.map((p) => p.name)).toEqual([
      "Delilah",
      "Jay",
      "Scott",
      "Paula",
      "Duane",
      "Sharon",
      "Jupiter",
    ])
    for (const preset of FAMILY_PRESETS) {
      expect(preset.access).toBe("invited")
      expect(preset.hasDedicatedGlb).toBe(true)
      const expectedDir = preset.id === "delilah" || preset.id === "jay" ? "npcs" : "characters"
      expect(preset.modelUrl).toBe(`/${expectedDir}/${preset.id}.glb`)
      // @ts-expect-error process used in Vitest only
      const file = path.resolve(process.cwd(), "public", preset.modelUrl.replace(/^\//, ""))
      expect(fs.existsSync(file), file).toBe(true)
      expect(fs.statSync(file).size, preset.modelUrl).toBeGreaterThan(1_000_000)
      expect(preset.heightM).toBeGreaterThanOrEqual(0.85)
      expect(preset.heightM).toBeLessThanOrEqual(2.0)
    }
  })

  it("applies the 1024 phone character texture cap to /characters/ and base GLBs", () => {
    for (const preset of FAMILY_PRESETS) {
      expect(isCharacterAssetUrl(preset.modelUrl)).toBe(true)
      expect(textureCapForUrl(preset.modelUrl, true)).toBe(PHONE_CHARACTER_TEXTURE_MAX)
      expect(textureCapForUrl(preset.modelUrl, false)).toBeNull()
    }
    for (const model of BASE_MODELS) {
      expect(isCharacterAssetUrl(model.modelUrl)).toBe(true)
      expect(textureCapForUrl(model.modelUrl, true)).toBe(PHONE_CHARACTER_TEXTURE_MAX)
    }
  })

  it("opens family presets to everyone while FAMILY_CAST_PUBLIC is enabled", () => {
    expect(FAMILY_CAST_PUBLIC).toBe(true)
    expect(hasInvitedFamilyAccess("")).toBe(true)
    expect(hasInvitedFamilyAccess("?day=1")).toBe(true)
    expect(hasInvitedFamilyAccess("?invited=1")).toBe(true)
    expect(hasInvitedFamilyAccess("?unlock=all")).toBe(true)
    expect(hasInvitedFamilyAccess("", true)).toBe(true)
  })

  it("sanitizes names and normalizes invalid character payloads safely", () => {
    expect(sanitizeCharacterName("   ")).toBe("Visitor")
    expect(sanitizeCharacterName("  Very   Long   Victoria   Walker  ")).toBe("Very Long Victoria")

    const normalized = normalizeCharacterSelection({
      kind: "preset",
      presetId: "nonexistent",
      name: "  Alex  ",
      baseModelId: "unknown_model",
      scarfColour: "not-a-hex",
    })

    const fallback = defaultCharacterSelection("Alex")
    expect(normalized.kind).toBe("custom")
    expect(normalized.presetId).toBeNull()
    expect(normalized.name).toBe("Alex")
    expect(normalized.baseModelId).toBe(fallback.baseModelId)
    expect(normalized.scarfColour).toBeNull()
  })

  it("resolves dedicated Mixamo GLBs for all 7 family and friends presets", () => {
    expect(resolveCharacterModelUrl(selectionFromPreset(familyPresetById("delilah")!))).toBe("/npcs/delilah.glb")
    expect(resolveCharacterModelUrl(selectionFromPreset(familyPresetById("jay")!))).toBe("/npcs/jay.glb")
    expect(resolveCharacterModelUrl(selectionFromPreset(familyPresetById("scott")!))).toBe("/characters/scott.glb")
    expect(resolveCharacterModelUrl(selectionFromPreset(familyPresetById("paula")!))).toBe("/characters/paula.glb")
    expect(resolveCharacterModelUrl(selectionFromPreset(familyPresetById("duane")!))).toBe("/characters/duane.glb")
    expect(resolveCharacterModelUrl(selectionFromPreset(familyPresetById("sharon")!))).toBe("/characters/sharon.glb")
    expect(resolveCharacterModelUrl(selectionFromPreset(familyPresetById("jupiter")!))).toBe("/characters/jupiter.glb")
  })
})
