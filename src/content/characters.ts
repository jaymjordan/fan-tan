export type CharacterKind = "preset" | "custom"

export type CharacterSelection = {
  kind: CharacterKind
  presetId: string | null
  name: string
  /** Real Mixamo-rigged GLB model path (100% sculpted PBR, no primitive attachments). */
  baseModelId: string
  /** Optional knit scarf colour (null = no scarf, matching the original hero). */
  scarfColour: string | null
}

export type BaseModelOption = {
  id: string
  label: string
  blurb: string
  modelUrl: string
  heightM: number
  hipsM: number
}

export type FamilyPreset = {
  id: string
  slotNumber: number
  name: string
  tagline: string
  /** Target GLB path under public/characters/ once this person's bespoke Mixamo model is built. */
  modelUrl: string
  /** Set true once public/characters/<id>.glb is added to the repo. */
  hasDedicatedGlb: boolean
  /** Sculpted Mixamo fallback GLB used while hasDedicatedGlb is false. */
  fallbackModelId: string
  heightM: number
  hipsM: number
  access: "invited"
  defaults: {
    name: string
    scarfColour: string | null
  }
}

export type SwatchOption = {
  name: string
  hex: string
}

/**
 * Clean, sculpted Mixamo-rigged base models already in the repo.
 * Every model shares the 65-bone Mixamo skeleton, real PBR textures, and 1024px phone caps.
 */
export const BASE_MODELS: BaseModelOption[] = [
  {
    id: "hero",
    label: "Chinatown Original",
    blurb: "The original Lantern Days hero.",
    modelUrl: "/models/hero_animated.glb",
    heightM: 1.60,
    hipsM: 0.828,
  },
  {
    id: "sofia",
    label: "City Hall Walker",
    blurb: "Casual jacket and backpack for downtown strolls.",
    modelUrl: "/npcs/sofia_reyes.glb",
    heightM: 1.63,
    hipsM: 0.844,
  },
  {
    id: "rowan",
    label: "Harbour Regular",
    blurb: "Relaxed coastal layers for the Inner Harbour.",
    modelUrl: "/npcs/rowan.glb",
    heightM: 1.70,
    hipsM: 0.880,
  },
  {
    id: "leo",
    label: "Centennial Musician",
    blurb: "Warm winter coat for Centennial Square evenings.",
    modelUrl: "/npcs/leo_martins.glb",
    heightM: 1.80,
    hipsM: 0.932,
  },
  {
    id: "ruth",
    label: "Bookshop Reader",
    blurb: "Classic cardigan and winter layers.",
    modelUrl: "/npcs/ruth_calder.glb",
    heightM: 1.65,
    hipsM: 0.854,
  },
  {
    id: "owen",
    label: "Evening Coat",
    blurb: "Tall structured coat for rainy Victoria walks.",
    modelUrl: "/npcs/owen_blake.glb",
    heightM: 1.80,
    hipsM: 0.932,
  },
  {
    id: "keira",
    label: "Harbour Skipper",
    blurb: "Sea-ready jacket from the Inner Harbour dock.",
    modelUrl: "/npcs/keira_joseph.glb",
    heightM: 1.70,
    hipsM: 0.880,
  },
  {
    id: "jamal",
    label: "Fisgard Dog Walker",
    blurb: "Tall casual winter coat for Fisgard Street.",
    modelUrl: "/npcs/jamal_wright.glb",
    heightM: 1.88,
    hipsM: 0.973,
  },
]

export const COLOUR_SWATCHES: SwatchOption[] = [
  { name: "Lantern Red", hex: "#c44536" },
  { name: "Harbour Pine", hex: "#2f6d5a" },
  { name: "Fisgard Gold", hex: "#d49a3a" },
  { name: "Salish Navy", hex: "#2d4c6e" },
  { name: "Plum Dusk", hex: "#7c4d6a" },
  { name: "Warm Wool", hex: "#8c7a66" },
  { name: "Cedar Charcoal", hex: "#2c3138" },
  { name: "Cream Knit", hex: "#e7d8be" },
]

/**
 * First-pass roster of 7 Family & Friends character slots (for invited accounts):
 * Delilah, Jay, Scott, Paula, Duane, Sharon, and Jupiter.
 * Drop a Mixamo-rigged GLB into public/characters/<id>.glb and set hasDedicatedGlb: true
 * to switch any slot to their bespoke sculpted 3D model.
 */
export const FAMILY_PRESETS: FamilyPreset[] = [
  {
    id: "delilah",
    slotNumber: 1,
    name: "Delilah",
    tagline: "Chatham home and Chinatown.",
    modelUrl: "/npcs/delilah.glb",
    hasDedicatedGlb: true,
    fallbackModelId: "hero",
    heightM: 1.66,
    hipsM: 0.8594,
    access: "invited",
    defaults: { name: "Delilah", scarfColour: null },
  },
  {
    id: "jay",
    slotNumber: 2,
    name: "Jay",
    tagline: "Inner Harbour walker.",
    modelUrl: "/npcs/jay.glb",
    hasDedicatedGlb: true,
    fallbackModelId: "leo",
    heightM: 1.78,
    hipsM: 0.9215,
    access: "invited",
    defaults: { name: "Jay", scarfColour: null },
  },
  {
    id: "scott",
    slotNumber: 3,
    name: "Scott",
    tagline: "Market Square explorer.",
    modelUrl: "/characters/scott.glb",
    hasDedicatedGlb: true,
    fallbackModelId: "owen",
    heightM: 1.80,
    hipsM: 1.0158,
    access: "invited",
    defaults: { name: "Scott", scarfColour: null },
  },
  {
    id: "paula",
    slotNumber: 4,
    name: "Paula",
    tagline: "Dragon Alley evenings.",
    modelUrl: "/characters/paula.glb",
    hasDedicatedGlb: true,
    fallbackModelId: "ruth",
    heightM: 1.65,
    hipsM: 0.8931,
    access: "invited",
    defaults: { name: "Paula", scarfColour: null },
  },
  {
    id: "duane",
    slotNumber: 5,
    name: "Duane",
    tagline: "Douglas Street regular.",
    modelUrl: "/characters/duane.glb",
    hasDedicatedGlb: true,
    fallbackModelId: "jamal",
    heightM: 1.88,
    hipsM: 1.0196,
    access: "invited",
    defaults: { name: "Duane", scarfColour: null },
  },
  {
    id: "sharon",
    slotNumber: 6,
    name: "Sharon",
    tagline: "Fan Tan Alley strolls.",
    modelUrl: "/characters/sharon.glb",
    hasDedicatedGlb: true,
    fallbackModelId: "keira",
    heightM: 1.70,
    hipsM: 0.9160,
    access: "invited",
    defaults: { name: "Sharon", scarfColour: null },
  },
  {
    id: "jupiter",
    slotNumber: 7,
    name: "Jupiter",
    tagline: "Harbour causeway wanderer.",
    modelUrl: "/characters/jupiter.glb",
    hasDedicatedGlb: true,
    fallbackModelId: "rowan",
    heightM: 0.95,
    hipsM: 0.4499,
    access: "invited",
    defaults: { name: "Jupiter", scarfColour: null },
  },
]

const CHARACTER_STORAGE_KEY = "lantern-days-character-v2"
const HEX_COLOUR = /^#[0-9a-f]{6}$/i

export function baseModelById(id: string | null | undefined): BaseModelOption {
  return BASE_MODELS.find((m) => m.id === id) ?? BASE_MODELS[0]
}

export function familyPresetById(id: string | null | undefined): FamilyPreset | undefined {
  if (!id) return undefined
  return FAMILY_PRESETS.find((preset) => preset.id === id)
}

export function defaultCharacterSelection(name = "You"): CharacterSelection {
  return {
    kind: "custom",
    presetId: null,
    name: sanitizeCharacterName(name),
    baseModelId: "hero",
    scarfColour: null,
  }
}

export function selectionFromPreset(preset: FamilyPreset): CharacterSelection {
  return {
    kind: "preset",
    presetId: preset.id,
    name: preset.defaults.name,
    baseModelId: preset.fallbackModelId,
    scarfColour: preset.defaults.scarfColour,
  }
}

export function sanitizeCharacterName(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, " ").slice(0, 18)
  return cleaned || "Visitor"
}

function safeOptionalHex(value: unknown): string | null {
  return typeof value === "string" && HEX_COLOUR.test(value) ? value : null
}

export function normalizeCharacterSelection(raw: unknown, fallbackName = "You"): CharacterSelection {
  const base = defaultCharacterSelection(fallbackName)
  if (!raw || typeof raw !== "object") return base
  const obj = raw as Partial<CharacterSelection>
  const preset = obj.kind === "preset" ? familyPresetById(obj.presetId) : undefined
  const modelId =
    typeof obj.baseModelId === "string" && BASE_MODELS.some((m) => m.id === obj.baseModelId)
      ? obj.baseModelId
      : preset
        ? preset.fallbackModelId
        : base.baseModelId
  return {
    kind: preset ? "preset" : "custom",
    presetId: preset ? preset.id : null,
    name: sanitizeCharacterName(typeof obj.name === "string" ? obj.name : base.name),
    baseModelId: modelId,
    scarfColour: safeOptionalHex(obj.scarfColour),
  }
}

export function resolveCharacterModelUrl(selection: CharacterSelection): string {
  if (selection.kind === "preset") {
    const preset = familyPresetById(selection.presetId)
    if (preset) {
      return preset.hasDedicatedGlb ? preset.modelUrl : baseModelById(preset.fallbackModelId).modelUrl
    }
  }
  return baseModelById(selection.baseModelId).modelUrl
}

/** Returns the target height in metres for a preset or custom character selection. */
export function characterHeightM(selection: Partial<CharacterSelection> | null | undefined): number {
  if (selection?.kind === "preset") {
    const preset = familyPresetById(selection.presetId)
    if (preset) return preset.heightM
  }
  return baseModelById(selection?.baseModelId).heightM
}

/** Temporary toggle opening the 7 Family & Friends presets to everyone. Set to false to re-enable invite-only gating. */
export const FAMILY_CAST_PUBLIC = true

/**
 * Checks whether the current session may select the 7 Family & Friends presets.
 * Currently open to everyone while `FAMILY_CAST_PUBLIC` is true; when set to false,
 * requires Supabase profile `family_access`, `?invited=1`, or `?unlock=all`.
 */
export function hasInvitedFamilyAccess(search: string, accountFamilyAccess = false): boolean {
  if (FAMILY_CAST_PUBLIC || accountFamilyAccess) return true
  const raw = search.startsWith("?") ? search.slice(1) : search
  const params = new URLSearchParams(raw)
  return params.get("invited") === "1" || params.get("unlock") === "all"
}

export function loadCharacterSelection(fallbackName = "You"): CharacterSelection | null {
  try {
    const raw = localStorage.getItem(CHARACTER_STORAGE_KEY)
    if (!raw) return null
    return normalizeCharacterSelection(JSON.parse(raw), fallbackName)
  } catch {
    return null
  }
}

export function storeCharacterSelection(selection: CharacterSelection | null): void {
  try {
    if (selection) localStorage.setItem(CHARACTER_STORAGE_KEY, JSON.stringify(selection))
    else localStorage.removeItem(CHARACTER_STORAGE_KEY)
  } catch {
    /* ignore private browsing or full storage */
  }
}
