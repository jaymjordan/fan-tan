import type { PublicProgress } from "../supabase/storage"

export type GameMode = "public" | "story"

export type PublicEmoteKind = "wave" | "cheer" | "drink" | "sit"

export type PublicEmoteDef = {
  id: PublicEmoteKind
  icon: string
  label: string
  badgeText: string
  selfToast: string
  toastSuffix: string
}

export const PUBLIC_EMOTES: PublicEmoteDef[] = [
  { id: "wave", icon: "👋", label: "Wave", badgeText: "👋 Hello!", selfToast: "You wave hello", toastSuffix: "waves hello" },
  { id: "cheer", icon: "✨", label: "Cheer", badgeText: "✨ Cheers!", selfToast: "You cheer!", toastSuffix: "cheers" },
  { id: "drink", icon: "☕", label: "Warm drink", badgeText: "☕ Warm drink", selfToast: "You sip a warm drink", toastSuffix: "sips a warm drink" },
  { id: "sit", icon: "🪑", label: "Sit", badgeText: "🪑 Taking a breather", selfToast: "You take a seat", toastSuffix: "takes a seat" },
]

export function emoteDefById(id: string): PublicEmoteDef | undefined {
  return PUBLIC_EMOTES.find((e) => e.id === id)
}

export type PassportStampDef = {
  id: string
  spotId: string
  title: string
  place: string
  kind: "minigame"
  scoreLabel: string
  unit?: string
  lowerIsBetter?: boolean
  jump: { map: string; x: number; z: number; yaw: number }
}

export type LandmarkStampDef = {
  id: string
  title: string
  neighbourhood: string
  x: number
  z: number
  radius: number
  yaw: number
}

export type PassportScarfUnlock = {
  id: string
  name: string
  hex: string
  requiredStamps: number
}

export type QuickJumpSpot = {
  id: string
  label: string
  map: string
  x: number
  z: number
  yaw: number
}

export const PASSPORT_STAMPS: PassportStampDef[] = [
  {
    id: "ferry",
    spotId: "harbour_ferry_berth",
    title: "MV Salish Crossing",
    place: "Inner Harbour Berth",
    kind: "minigame",
    scoreLabel: "Best rating",
    unit: "/ 5",
    jump: { map: "chinatown", x: -194.3, z: 917.2, yaw: 0 },
  },
  {
    id: "bus-race",
    spotId: "douglas_bus_race",
    title: "Douglas Bus Race",
    place: "Douglas Street Stop",
    kind: "minigame",
    scoreLabel: "Best time",
    unit: "s",
    lowerIsBetter: true,
    jump: { map: "chinatown", x: -32.2, z: -196.2, yaw: 0.4 },
  },
  {
    id: "pinball",
    spotId: "fisgard_pinball",
    title: "516 Fisgard Pinball",
    place: "Fisgard Arcade",
    kind: "minigame",
    scoreLabel: "High score",
    unit: "pts",
    jump: { map: "chinatown", x: -96, z: -8.2, yaw: Math.PI },
  },
  {
    id: "heritage-lift",
    spotId: "market_lift",
    title: "The Heritage Lift",
    place: "Market Square",
    kind: "minigame",
    scoreLabel: "High score",
    unit: "pts",
    jump: { map: "chinatown", x: -111.58, z: 132.4, yaw: Math.PI },
  },
  {
    id: "butter-stacker",
    spotId: "market_butter",
    title: "Butter Stacker",
    place: "Market Square Diner",
    kind: "minigame",
    scoreLabel: "Tallest stack",
    unit: "pcs",
    jump: { map: "chinatown", x: -112.0, z: 152.2, yaw: 0 },
  },
  {
    id: "trivia",
    spotId: "market_trivia",
    title: "You Don't Know Victoria",
    place: "Market Square Stage",
    kind: "minigame",
    scoreLabel: "High score",
    unit: "pts",
    jump: { map: "chinatown", x: -126.2, z: 142.6, yaw: -Math.PI / 2 },
  },
  {
    id: "mystery",
    spotId: "fantan_mystery",
    title: "Fan Tan Mystery",
    place: "Fan Tan Alley",
    kind: "minigame",
    scoreLabel: "Best streak",
    jump: { map: "chinatown", x: -42.6, z: 81.8, yaw: 0 },
  },
  {
    id: "tsunami",
    spotId: "carillon_tsunami",
    title: "Carillon Tsunami Climb",
    place: "Netherlands Carillon Tower",
    kind: "minigame",
    scoreLabel: "Best climb",
    unit: "m",
    jump: { map: "chinatown", x: -92.0, z: 987.0, yaw: 0.65 },
  },
  {
    id: "lava",
    spotId: "empress_lava",
    title: "Empress Floor Is Lava",
    place: "Fairmont Empress Parlour",
    kind: "minigame",
    scoreLabel: "Best survival",
    unit: "pts",
    jump: { map: "chinatown", x: -72.0, z: 854.0, yaw: 1.55 },
  },
  {
    id: "blue-bridge",
    spotId: "blue_bridge_dash",
    title: "Blue Bridge Dash",
    place: "Johnson Street Bridge",
    kind: "minigame",
    scoreLabel: "Best time",
    unit: "s",
    lowerIsBetter: true,
    jump: { map: "chinatown", x: -256.0, z: 113.5, yaw: -1.75 },
  },
]

export const LANDMARK_STAMPS: LandmarkStampDef[] = [
  {
    id: "landmark:gate",
    title: "Gate of Harmonious Interest",
    neighbourhood: "Fisgard Street · Chinatown",
    x: 0,
    z: -3,
    radius: 18,
    yaw: 0,
  },
  {
    id: "landmark:fantan",
    title: "Fan Tan Alley",
    neighbourhood: "Chinatown",
    x: -43.4,
    z: 42.6,
    radius: 18,
    yaw: 0,
  },
  {
    id: "landmark:dragon",
    title: "Dragon Alley",
    neighbourhood: "Voice Studio Lane",
    x: -76.5,
    z: -48,
    radius: 18,
    yaw: 0,
  },
  {
    id: "landmark:market",
    title: "Market Square Courtyard",
    neighbourhood: "Lower Johnson",
    x: -115,
    z: 142,
    radius: 22,
    yaw: 0,
  },
  {
    id: "landmark:centennial",
    title: "Centennial Square",
    neighbourhood: "Victoria City Hall",
    x: 116,
    z: 72,
    radius: 22,
    yaw: 0,
  },
  {
    id: "landmark:harbour",
    title: "Inner Harbour Causeway",
    neighbourhood: "Inner Harbour",
    x: -194.3,
    z: 920.4,
    radius: 26,
    yaw: 0.2,
  },
  {
    id: "landmark:carillon",
    title: "Netherlands Carillon Tower",
    neighbourhood: "Royal BC Museum Plaza",
    x: -82.3,
    z: 997.0,
    radius: 22,
    yaw: 0.65,
  },
  {
    id: "landmark:empress",
    title: "Fairmont Empress Hotel",
    neighbourhood: "Inner Harbour Front",
    x: -50.7,
    z: 857.5,
    radius: 28,
    yaw: 1.55,
  },
  {
    id: "landmark:blue_bridge",
    title: "The Blue Bridge",
    neighbourhood: "Johnson Street · Inner Harbour",
    x: -328.3,
    z: 115.6,
    radius: 42,
    yaw: -1.75,
  },
]

/** Zero-texture scarf colour unlocks earned by collecting Victoria Passport stamps. */
export const PASSPORT_SCARF_UNLOCKS: PassportScarfUnlock[] = [
  { id: "copper", name: "Empress Copper", hex: "#b86b35", requiredStamps: 3 },
  { id: "seafoam", name: "Salish Seafoam", hex: "#4b8f8c", requiredStamps: 6 },
  { id: "vermilion", name: "Chinatown Vermilion", hex: "#d93829", requiredStamps: 9 },
  { id: "lantern-gold", name: "Harbour Lantern Gold", hex: "#e8c05a", requiredStamps: 12 },
]

export const QUICK_JUMP_SPOTS: QuickJumpSpot[] = [
  { id: "chinatown", label: "Chinatown Gate", map: "chinatown", x: 18, z: -10, yaw: -1.55 },
  { id: "fantan", label: "Fan Tan Alley", map: "chinatown", x: -43.84, z: 10.6, yaw: 0.02 },
  { id: "market", label: "Market Square", map: "chinatown", x: -115, z: 142, yaw: 0 },
  { id: "centennial", label: "Centennial Square", map: "chinatown", x: 116, z: 72, yaw: 0 },
  { id: "bus-stop", label: "Douglas Bus Stop", map: "chinatown", x: -32.2, z: -196.2, yaw: 0.4 },
  { id: "harbour", label: "Inner Harbour Ferry", map: "chinatown", x: -194.3, z: 917.2, yaw: 0 },
  { id: "carillon", label: "Carillon Tower", map: "chinatown", x: -92.0, z: 987.0, yaw: 0.65 },
  { id: "empress", label: "Fairmont Empress", map: "chinatown", x: -72.0, z: 854.0, yaw: 1.55 },
  { id: "blue-bridge", label: "The Blue Bridge", map: "chinatown", x: -256.0, z: 113.5, yaw: -1.75 },
]

/** Uniform prompt text for all 10 outdoor minigame spots. */
export const MINIGAME_SPOT_PROMPTS: Record<string, string> = {
  fisgard_pinball: "Play 516 Fisgard Pinball",
  market_lift: "Play The Heritage Lift",
  market_butter: "Play Butter Stacker",
  market_trivia: "Play You Don't Know Victoria",
  fantan_mystery: "Play Fan Tan Mystery",
  harbour_ferry_berth: "Play MV Salish Crossing",
  douglas_bus_race: "Play Douglas Bus Race",
  carillon_tsunami: "Play Carillon Tsunami Climb",
  empress_lava: "Play Empress Floor Is Lava",
  blue_bridge_dash: "Play Blue Bridge Dash",
}

export function minigamePromptForSpot(spotId: string): string | null {
  return MINIGAME_SPOT_PROMPTS[spotId] ?? null
}

export function formatPassportBest(def: PassportStampDef, value: number): string {
  const formatted = Number.isInteger(value) ? value.toLocaleString("en-CA") : value.toFixed(1)
  return def.unit ? `${def.scoreLabel}: ${formatted} ${def.unit}` : `${def.scoreLabel}: ${formatted}`
}

/**
 * Keeps the daughter's December story private:
 * Public visitors never land in it. Access opens only for:
 * 1. A signed-in Supabase account with `profiles.story_access = true`, or
 * 2. A private link `?story=<token>` matching `VITE_STORY_TOKEN`, or
 * 3. Explicit developer preview flags (`?day=N` or `?unlock=all`).
 */
export function canAccessDecemberStory(opts: {
  search: string
  accountStoryAccess: boolean
  configuredStoryToken: string
}): boolean {
  if (opts.accountStoryAccess) return true
  const raw = opts.search.startsWith("?") ? opts.search.slice(1) : opts.search
  const params = new URLSearchParams(raw)
  if (params.get("unlock") === "all") return true
  const day = params.get("day")
  if (day !== null && /^\d+$/.test(day)) return true
  const expected = opts.configuredStoryToken.trim()
  if (expected) {
    const provided = (params.get("story") ?? "").trim()
    if (provided && provided === expected) return true
  }
  return false
}

export function recordPassportStamp(
  progress: PublicProgress,
  stampId: string,
  score?: number,
): { addedStamp: boolean; newBest: boolean } {
  let addedStamp = false
  if (!progress.stamps.includes(stampId)) {
    progress.stamps.push(stampId)
    addedStamp = true
  }
  let newBest = false
  if (typeof score === "number" && Number.isFinite(score)) {
    const def = PASSPORT_STAMPS.find((s) => s.id === stampId)
    const prev = progress.bestScores[stampId]
    const better =
      prev === undefined
        ? true
        : def?.lowerIsBetter
          ? score < prev
          : score > prev
    if (better) {
      progress.bestScores[stampId] = Math.round(score * 10) / 10
      newBest = true
    }
  }
  return { addedStamp, newBest }
}

/** Auto-stamps a Victoria landmark when a Public Mode player walks within range. */
export function checkNearbyLandmark(
  progress: PublicProgress,
  x: number,
  z: number,
): LandmarkStampDef | null {
  for (const lm of LANDMARK_STAMPS) {
    if (progress.stamps.includes(lm.id)) continue
    if (Math.hypot(lm.x - x, lm.z - z) <= lm.radius) {
      progress.stamps.push(lm.id)
      return lm
    }
  }
  return null
}

/** Records a Victoria neighbour met in Public Mode (stored cleanly as `npc:<id>` in stamps). */
export function recordNpcMet(progress: PublicProgress, npcId: string): boolean {
  const key = `npc:${npcId}`
  if (progress.stamps.includes(key)) return false
  progress.stamps.push(key)
  return true
}

export function metNpcIds(progress: PublicProgress): string[] {
  return progress.stamps
    .filter((s) => s.startsWith("npc:"))
    .map((s) => s.slice(4))
}

export function collectedLandmarkIds(progress: PublicProgress): string[] {
  return progress.stamps.filter((s) => s.startsWith("landmark:"))
}

export function collectedMinigameIds(progress: PublicProgress): string[] {
  const valid = new Set(PASSPORT_STAMPS.map((s) => s.id))
  return progress.stamps.filter((s) => valid.has(s))
}

/** Total Passport stamps earned across minigames, landmarks, and neighbours met. */
export function totalPassportStamps(stamps: readonly string[]): number {
  return stamps.length
}

export function unlockedPassportScarves(stampCount: number): PassportScarfUnlock[] {
  return PASSPORT_SCARF_UNLOCKS.filter((u) => stampCount >= u.requiredStamps)
}

export function nextPassportUnlock(stampCount: number): PassportScarfUnlock | null {
  return PASSPORT_SCARF_UNLOCKS.find((u) => stampCount < u.requiredStamps) ?? null
}
