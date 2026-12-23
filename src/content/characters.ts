export type CharacterKind = "preset" | "custom"

export type CharacterBodyId = "compact" | "standard" | "tall"

export type CharacterOutfitId = "casual" | "harbour" | "studio" | "weekend" | "rain"

export type CharacterHatId = "none" | "beanie" | "cap"

export type CharacterBagId = "none" | "backpack" | "tote"

export type CharacterColours = {
  scarf: string
  hat: string
  bag: string
  accent: string
}

export type CharacterSelection = {
  kind: CharacterKind
  presetId: string | null
  name: string
  bodyId: CharacterBodyId
  outfitId: CharacterOutfitId
  colours: CharacterColours
  hat: CharacterHatId
  glasses: boolean
  bag: CharacterBagId
}

export type FamilyPreset = {
  id: string
  slotNumber: number
  name: string
  tagline: string
  /** Target GLB path under public/characters/ once this person's Mixamo model is built. */
  modelUrl: string
  /** Set true once public/characters/<id>.glb is added to the repo. */
  hasDedicatedGlb: boolean
  /** Fallback Mixamo GLB used while hasDedicatedGlb is false (keeps 0 extra GPU textures on phones). */
  fallbackModelUrl: string
  heightM: number
  hipsM: number
  access: "invited"
  defaults: Omit<CharacterSelection, "kind" | "presetId">
}

export type BodyOption = {
  id: CharacterBodyId
  label: string
  scaleY: number
  scaleXZ: number
}

export type OutfitOption = {
  id: CharacterOutfitId
  label: string
  scarfColour: string
  blurb: string
}

export type SwatchOption = {
  name: string
  hex: string
}

export const BODY_OPTIONS: BodyOption[] = [
  { id: "compact", label: "Compact", scaleY: 0.94, scaleXZ: 0.97 },
  { id: "standard", label: "Standard", scaleY: 1.0, scaleXZ: 1.0 },
  { id: "tall", label: "Tall", scaleY: 1.08, scaleXZ: 1.02 },
]

export const OUTFIT_OPTIONS: OutfitOption[] = [
  { id: "casual", label: "Chinatown Casual", scarfColour: "#b84a39", blurb: "Everyday jacket and knit scarf for Fisgard Street." },
  { id: "harbour", label: "Inner Harbour", scarfColour: "#2f6d5a", blurb: "Pine green knit built for the causeway breeze." },
  { id: "studio", label: "Dragon Alley", scarfColour: "#7c4d6a", blurb: "Warm plum accent for voice studio evenings." },
  { id: "weekend", label: "Market Square", scarfColour: "#d49a3a", blurb: "Golden ochre scarf for weekend wandering." },
  { id: "rain", label: "December Rain", scarfColour: "#3b5f82", blurb: "Coastal slate tones for misty Victoria afternoons." },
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

export const HAT_OPTIONS: { id: CharacterHatId; label: string }[] = [
  { id: "none", label: "No hat" },
  { id: "beanie", label: "Knit beanie" },
  { id: "cap", label: "Harbour cap" },
]

export const BAG_OPTIONS: { id: CharacterBagId; label: string }[] = [
  { id: "none", label: "No bag" },
  { id: "backpack", label: "Daypack" },
  { id: "tote", label: "Canvas tote" },
]

/**
 * First-pass roster of 7 Family & Friends character slots (for invited accounts):
 * Delilah, Jay, Scott, Paula, Duane, Sharon, and Jupiter.
 * Drop a Mixamo-rigged GLB into public/characters/<id>.glb and set hasDedicatedGlb: true
 * to switch any slot from the shared base rig to their bespoke 3D model.
 */
export const FAMILY_PRESETS: FamilyPreset[] = [
  {
    id: "delilah",
    slotNumber: 1,
    name: "Delilah",
    tagline: "Chinatown regular with warm lantern tones.",
    modelUrl: "/characters/delilah.glb",
    hasDedicatedGlb: false,
    fallbackModelUrl: "/models/hero_animated.glb",
    heightM: 1.62,
    hipsM: 0.84,
    access: "invited",
    defaults: {
      name: "Delilah",
      bodyId: "compact",
      outfitId: "casual",
      colours: { scarf: "#c44536", hat: "#e7d8be", bag: "#7c4d6a", accent: "#c44536" },
      hat: "none",
      glasses: false,
      bag: "tote",
    },
  },
  {
    id: "jay",
    slotNumber: 2,
    name: "Jay",
    tagline: "Inner Harbour walker in pine and wool.",
    modelUrl: "/characters/jay.glb",
    hasDedicatedGlb: false,
    fallbackModelUrl: "/models/hero_animated.glb",
    heightM: 1.78,
    hipsM: 0.92,
    access: "invited",
    defaults: {
      name: "Jay",
      bodyId: "tall",
      outfitId: "harbour",
      colours: { scarf: "#2f6d5a", hat: "#2c3138", bag: "#8c7a66", accent: "#2f6d5a" },
      hat: "beanie",
      glasses: true,
      bag: "backpack",
    },
  },
  {
    id: "scott",
    slotNumber: 3,
    name: "Scott",
    tagline: "Market Square explorer in harbour navy.",
    modelUrl: "/characters/scott.glb",
    hasDedicatedGlb: false,
    fallbackModelUrl: "/models/hero_animated.glb",
    heightM: 1.78,
    hipsM: 0.92,
    access: "invited",
    defaults: {
      name: "Scott",
      bodyId: "tall",
      outfitId: "rain",
      colours: { scarf: "#2d4c6e", hat: "#2d4c6e", bag: "#2c3138", accent: "#2d4c6e" },
      hat: "cap",
      glasses: false,
      bag: "backpack",
    },
  },
  {
    id: "paula",
    slotNumber: 4,
    name: "Paula",
    tagline: "Dragon Alley evenings in plum and cream.",
    modelUrl: "/characters/paula.glb",
    hasDedicatedGlb: false,
    fallbackModelUrl: "/models/hero_animated.glb",
    heightM: 1.66,
    hipsM: 0.86,
    access: "invited",
    defaults: {
      name: "Paula",
      bodyId: "standard",
      outfitId: "studio",
      colours: { scarf: "#7c4d6a", hat: "#e7d8be", bag: "#8c7a66", accent: "#7c4d6a" },
      hat: "none",
      glasses: false,
      bag: "tote",
    },
  },
  {
    id: "duane",
    slotNumber: 5,
    name: "Duane",
    tagline: "Douglas Street commuter in warm ochre.",
    modelUrl: "/characters/duane.glb",
    hasDedicatedGlb: false,
    fallbackModelUrl: "/models/hero_animated.glb",
    heightM: 1.76,
    hipsM: 0.91,
    access: "invited",
    defaults: {
      name: "Duane",
      bodyId: "tall",
      outfitId: "weekend",
      colours: { scarf: "#d49a3a", hat: "#8c7a66", bag: "#2c3138", accent: "#d49a3a" },
      hat: "beanie",
      glasses: true,
      bag: "none",
    },
  },
  {
    id: "sharon",
    slotNumber: 6,
    name: "Sharon",
    tagline: "Fan Tan Alley strolls in cream and pine.",
    modelUrl: "/characters/sharon.glb",
    hasDedicatedGlb: false,
    fallbackModelUrl: "/models/hero_animated.glb",
    heightM: 1.65,
    hipsM: 0.85,
    access: "invited",
    defaults: {
      name: "Sharon",
      bodyId: "standard",
      outfitId: "harbour",
      colours: { scarf: "#e7d8be", hat: "#2f6d5a", bag: "#8c7a66", accent: "#2f6d5a" },
      hat: "beanie",
      glasses: false,
      bag: "tote",
    },
  },
  {
    id: "jupiter",
    slotNumber: 7,
    name: "Jupiter",
    tagline: "Harbour causeway wanderer in lantern gold.",
    modelUrl: "/characters/jupiter.glb",
    hasDedicatedGlb: false,
    fallbackModelUrl: "/models/hero_animated.glb",
    heightM: 1.64,
    hipsM: 0.85,
    access: "invited",
    defaults: {
      name: "Jupiter",
      bodyId: "compact",
      outfitId: "weekend",
      colours: { scarf: "#d49a3a", hat: "#c44536", bag: "#2d4c6e", accent: "#d49a3a" },
      hat: "beanie",
      glasses: false,
      bag: "backpack",
    },
  },
]

const CHARACTER_STORAGE_KEY = "lantern-days-character-v1"
const HEX_COLOUR = /^#[0-9a-f]{6}$/i

export function defaultCharacterSelection(name = "Visitor"): CharacterSelection {
  return {
    kind: "custom",
    presetId: null,
    name: sanitizeCharacterName(name),
    bodyId: "standard",
    outfitId: "casual",
    colours: {
      scarf: "#c44536",
      hat: "#2d4c6e",
      bag: "#8c7a66",
      accent: "#c44536",
    },
    hat: "none",
    glasses: false,
    bag: "none",
  }
}

export function selectionFromPreset(preset: FamilyPreset): CharacterSelection {
  return {
    kind: "preset",
    presetId: preset.id,
    name: preset.defaults.name,
    bodyId: preset.defaults.bodyId,
    outfitId: preset.defaults.outfitId,
    colours: { ...preset.defaults.colours },
    hat: preset.defaults.hat,
    glasses: preset.defaults.glasses,
    bag: preset.defaults.bag,
  }
}

export function familyPresetById(id: string | null | undefined): FamilyPreset | undefined {
  if (!id) return undefined
  return FAMILY_PRESETS.find((preset) => preset.id === id)
}

export function bodyOptionById(id: CharacterBodyId): BodyOption {
  return BODY_OPTIONS.find((option) => option.id === id) ?? BODY_OPTIONS[1]
}

export function outfitOptionById(id: CharacterOutfitId): OutfitOption {
  return OUTFIT_OPTIONS.find((option) => option.id === id) ?? OUTFIT_OPTIONS[0]
}

export function sanitizeCharacterName(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, " ").slice(0, 18)
  return cleaned || "Visitor"
}

function safeHex(value: unknown, fallback: string): string {
  return typeof value === "string" && HEX_COLOUR.test(value) ? value : fallback
}

export function normalizeCharacterSelection(raw: unknown, fallbackName = "Visitor"): CharacterSelection {
  const base = defaultCharacterSelection(fallbackName)
  if (!raw || typeof raw !== "object") return base
  const obj = raw as Partial<CharacterSelection>
  const preset = obj.kind === "preset" ? familyPresetById(obj.presetId) : undefined
  const bodyId: CharacterBodyId =
    obj.bodyId === "compact" || obj.bodyId === "standard" || obj.bodyId === "tall" ? obj.bodyId : base.bodyId
  const outfitId: CharacterOutfitId = OUTFIT_OPTIONS.some((o) => o.id === obj.outfitId)
    ? (obj.outfitId as CharacterOutfitId)
    : base.outfitId
  const hat: CharacterHatId = obj.hat === "none" || obj.hat === "beanie" || obj.hat === "cap" ? obj.hat : base.hat
  const bag: CharacterBagId = obj.bag === "none" || obj.bag === "backpack" || obj.bag === "tote" ? obj.bag : base.bag
  const colours = obj.colours && typeof obj.colours === "object" ? obj.colours : base.colours
  return {
    kind: preset ? "preset" : "custom",
    presetId: preset ? preset.id : null,
    name: sanitizeCharacterName(typeof obj.name === "string" ? obj.name : base.name),
    bodyId,
    outfitId,
    colours: {
      scarf: safeHex(colours.scarf, base.colours.scarf),
      hat: safeHex(colours.hat, base.colours.hat),
      bag: safeHex(colours.bag, base.colours.bag),
      accent: safeHex(colours.accent, base.colours.accent),
    },
    hat,
    glasses: Boolean(obj.glasses),
    bag,
  }
}

export function resolveCharacterModelUrl(selection: CharacterSelection): string {
  if (selection.kind === "preset") {
    const preset = familyPresetById(selection.presetId)
    if (preset) {
      return preset.hasDedicatedGlb ? preset.modelUrl : preset.fallbackModelUrl
    }
  }
  return "/models/hero_animated.glb"
}

/**
 * Checks whether the current session may select the 6 Family & Friends presets.
 * In Phase 2 this will also accept Supabase profile `family_access`.
 * For Phase 1 local review, `?invited=1` or `?unlock=all` unlocks the invited tab.
 */
export function hasInvitedFamilyAccess(search: string, accountFamilyAccess = false): boolean {
  if (accountFamilyAccess) return true
  const raw = search.startsWith("?") ? search.slice(1) : search
  const params = new URLSearchParams(raw)
  return params.get("invited") === "1" || params.get("unlock") === "all"
}

export function loadCharacterSelection(fallbackName = "Visitor"): CharacterSelection | null {
  try {
    const raw = localStorage.getItem(CHARACTER_STORAGE_KEY)
    if (!raw) return null
    return normalizeCharacterSelection(JSON.parse(raw), fallbackName)
  } catch {
    return null
  }
}

export function storeCharacterSelection(selection: CharacterSelection): void {
  try {
    localStorage.setItem(CHARACTER_STORAGE_KEY, JSON.stringify(selection))
  } catch {
    /* ignore private browsing or full storage */
  }
}
