import type { PublicProgress } from "../supabase/storage"

export type GameMode = "public" | "story"

export type PassportStampDef = {
  id: string
  title: string
  place: string
  kind: "minigame" | "landmark"
  scoreLabel?: string
  lowerIsBetter?: boolean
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
  { id: "ferry", title: "MV Salish Crossing", place: "Inner Harbour Berth", kind: "minigame", scoreLabel: "Best rating" },
  { id: "bus-race", title: "Douglas Bus Race", place: "Douglas Street", kind: "minigame", scoreLabel: "Best time (s)", lowerIsBetter: true },
  { id: "pinball", title: "516 Fisgard Pinball", place: "Chinatown", kind: "minigame", scoreLabel: "High score" },
  { id: "heritage-lift", title: "The Heritage Lift", place: "Market Square", kind: "minigame", scoreLabel: "High score" },
  { id: "butter-stacker", title: "Butter Stacker", place: "Market Square Diner", kind: "minigame", scoreLabel: "Most pieces" },
  { id: "trivia", title: "You Don't Know Victoria", place: "Market Square Stage", kind: "minigame", scoreLabel: "High score" },
  { id: "mystery", title: "Fan Tan Mystery", place: "Fan Tan Alley", kind: "minigame", scoreLabel: "Best streak" },
]

export const QUICK_JUMP_SPOTS: QuickJumpSpot[] = [
  { id: "chinatown", label: "Chinatown Gate", map: "chinatown", x: 18, z: -10, yaw: -1.55 },
  { id: "fantan", label: "Fan Tan Alley", map: "chinatown", x: -42.5, z: 79, yaw: 0 },
  { id: "market", label: "Market Square", map: "chinatown", x: -112, z: 142, yaw: 0 },
  { id: "centennial", label: "Centennial Square", map: "chinatown", x: 116, z: 72, yaw: 0 },
  { id: "harbour", label: "Inner Harbour Ferry", map: "chinatown", x: -194, z: 960, yaw: 0.2 },
]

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
