import { describe, expect, it } from "vitest"
import {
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
      expect(preset.modelUrl).toBe(`/characters/${preset.id}.glb`)
      expect(preset.heightM).toBeGreaterThanOrEqual(1.5)
      expect(preset.heightM).toBeLessThanOrEqual(2.0)
    }
  })

  it("applies the 1024 phone character texture cap to /characters/ GLBs", () => {
    for (const preset of FAMILY_PRESETS) {
      expect(isCharacterAssetUrl(preset.modelUrl)).toBe(true)
      expect(textureCapForUrl(preset.modelUrl, true)).toBe(PHONE_CHARACTER_TEXTURE_MAX)
      expect(textureCapForUrl(preset.modelUrl, false)).toBeNull()
    }
  })

  it("gates family presets to invited accounts or preview query flag", () => {
    expect(hasInvitedFamilyAccess("")).toBe(false)
    expect(hasInvitedFamilyAccess("?day=1")).toBe(false)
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
      bodyId: "giant" as never,
      outfitId: "unknown" as never,
      hat: "crown" as never,
      bag: "trunk" as never,
      glasses: true,
      colours: { scarf: "not-a-hex", hat: "#123456", bag: "#abcdef", accent: "oops" },
    })

    const fallback = defaultCharacterSelection("Alex")
    expect(normalized.kind).toBe("custom")
    expect(normalized.presetId).toBeNull()
    expect(normalized.name).toBe("Alex")
    expect(normalized.bodyId).toBe(fallback.bodyId)
    expect(normalized.outfitId).toBe(fallback.outfitId)
    expect(normalized.hat).toBe(fallback.hat)
    expect(normalized.bag).toBe(fallback.bag)
    expect(normalized.glasses).toBe(true)
    expect(normalized.colours.scarf).toBe(fallback.colours.scarf)
    expect(normalized.colours.hat).toBe("#123456")
    expect(normalized.colours.bag).toBe("#abcdef")
  })

  it("resolves fallback model URL while dedicated GLB is not yet added", () => {
    const jay = familyPresetById("jay")!
    const sel = selectionFromPreset(jay)
    expect(sel.kind).toBe("preset")
    expect(sel.presetId).toBe("jay")
    expect(resolveCharacterModelUrl(sel)).toBe("/models/hero_animated.glb")
  })
})
