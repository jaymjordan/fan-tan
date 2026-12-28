/**
 * Story-mode arcade keepsakes. Best scores still live in each minigame's localStorage key.
 * Plays, wins, and earned keepsakes are stored together for the Journal Arcade tab.
 */

export type ArcadeGameId =
  | "ferry"
  | "bus-race"
  | "pinball"
  | "heritage-lift"
  | "butter-stacker"
  | "trivia"
  | "mystery"

export type ArcadeGameDef = {
  id: ArcadeGameId
  title: string
  place: string
  scoreLabel: string
  unit?: string
  lowerIsBetter?: boolean
  keepsakeId: string
  keepsakeTitle: string
  keepsakeDetail: string
  milestoneHint: string
}

export type ArcadeProgress = {
  plays: Record<string, number>
  wins: Record<string, number>
  best: Record<string, number>
  keepsakes: string[]
}

export type ArcadeResult = {
  score: number
  won: boolean
}

export type ArcadeRecordOutcome = {
  progress: ArcadeProgress
  newKeepsakes: ArcadeGameDef[]
  earnedAllPlayed: boolean
}

export const ARCADE_STORAGE_KEY = "lantern-days-arcade-v1"
export const ALL_PLAYED_KEEPSAKE_ID = "all-played"

export const ARCADE_GAMES: ArcadeGameDef[] = [
  {
    id: "ferry",
    title: "MV Salish Crossing",
    place: "Inner Harbour Berth",
    scoreLabel: "Best rating",
    unit: "/ 5",
    keepsakeId: "keepsake-ferry",
    keepsakeTitle: "Salish Crossing Badge",
    keepsakeDetail: "Earned with an Anchor Rating of 4 or better.",
    milestoneHint: "Anchor Rating 4 or better",
  },
  {
    id: "bus-race",
    title: "Douglas Bus Race",
    place: "Douglas Street Stop",
    scoreLabel: "Best time",
    unit: "s",
    lowerIsBetter: true,
    keepsakeId: "keepsake-bus-race",
    keepsakeTitle: "Douglas Dash Ticket",
    keepsakeDetail: "Earned by winning the Douglas run, or finishing in 72 seconds or less.",
    milestoneHint: "Win, or finish in 72 s or less",
  },
  {
    id: "pinball",
    title: "516 Fisgard Pinball",
    place: "Fisgard Arcade",
    scoreLabel: "High score",
    unit: "pts",
    keepsakeId: "keepsake-pinball",
    keepsakeTitle: "Fisgard Bumper Token",
    keepsakeDetail: "Earned with a pinball score of 4,000 or more.",
    milestoneHint: "Score 4,000 pts",
  },
  {
    id: "heritage-lift",
    title: "The Heritage Lift",
    place: "Market Square",
    scoreLabel: "High score",
    unit: "pts",
    keepsakeId: "keepsake-heritage-lift",
    keepsakeTitle: "Market Square Lift Charm",
    keepsakeDetail: "Earned by riding all five floors.",
    milestoneHint: "Survive all 5 floors",
  },
  {
    id: "butter-stacker",
    title: "Butter Stacker",
    place: "Market Square Diner",
    scoreLabel: "Tallest stack",
    unit: "pcs",
    keepsakeId: "keepsake-butter-stacker",
    keepsakeTitle: "Butter Tower Ribbon",
    keepsakeDetail: "Earned by stacking 8 pieces.",
    milestoneHint: "Stack 8 pieces",
  },
  {
    id: "trivia",
    title: "You Don't Know Victoria",
    place: "Market Square Stage",
    scoreLabel: "High score",
    unit: "pts",
    keepsakeId: "keepsake-trivia",
    keepsakeTitle: "Victoria Quiz Pin",
    keepsakeDetail: "Earned with a trivia score of 3,000 or more.",
    milestoneHint: "Score 3,000 pts",
  },
  {
    id: "mystery",
    title: "Fan Tan Mystery",
    place: "Fan Tan Alley",
    scoreLabel: "Best streak",
    keepsakeId: "keepsake-mystery",
    keepsakeTitle: "Fan Tan Lantern Charm",
    keepsakeDetail: "Earned by solving a Fan Tan Mystery.",
    milestoneHint: "Solve the mystery",
  },
]

const PINBALL_TABLE_IDS = ["dragon_alley", "route_30", "harbour_ferry", "chinatown_midnight"]

function emptyProgress(): ArcadeProgress {
  return { plays: {}, wins: {}, best: {}, keepsakes: [] }
}

function readNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null
}

function storageGet(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function storageSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* private mode */
  }
}

export function arcadeGameById(id: string): ArcadeGameDef | undefined {
  return ARCADE_GAMES.find((game) => game.id === id)
}

export function loadArcadeProgress(): ArcadeProgress {
  const raw = storageGet(ARCADE_STORAGE_KEY)
  if (!raw) return hydrateLegacyBests(emptyProgress())
  try {
    const parsed = JSON.parse(raw) as Partial<ArcadeProgress>
    const progress: ArcadeProgress = {
      plays: parsed.plays && typeof parsed.plays === "object" ? { ...parsed.plays } : {},
      wins: parsed.wins && typeof parsed.wins === "object" ? { ...parsed.wins } : {},
      best: parsed.best && typeof parsed.best === "object" ? { ...parsed.best } : {},
      keepsakes: Array.isArray(parsed.keepsakes) ? parsed.keepsakes.filter((id) => typeof id === "string") : [],
    }
    return hydrateLegacyBests(progress)
  } catch {
    return hydrateLegacyBests(emptyProgress())
  }
}

export function saveArcadeProgress(progress: ArcadeProgress): void {
  storageSet(ARCADE_STORAGE_KEY, JSON.stringify(progress))
}

/** Pull best scores already saved by each minigame so the Arcade tab is never blank after old plays. */
export function hydrateLegacyBests(progress: ArcadeProgress): ArcadeProgress {
  const next: ArcadeProgress = {
    plays: { ...progress.plays },
    wins: { ...progress.wins },
    best: { ...progress.best },
    keepsakes: [...progress.keepsakes],
  }

  const busRaw = storageGet("lantern-days-bus-race-v1")
  const busBest = busRaw ? Number(busRaw) : Number.NaN
  if (Number.isFinite(busBest) && busBest > 0) {
    next.best["bus-race"] = betterScore("bus-race", next.best["bus-race"], busBest)
  }

  try {
    const pinball = JSON.parse(storageGet("lantern-days-pinball-v1") ?? "{}") as Record<string, number>
    let pinballBest = 0
    for (const tableId of PINBALL_TABLE_IDS) {
      const value = readNumber(pinball[tableId])
      if (value !== null) pinballBest = Math.max(pinballBest, value)
    }
    if (pinballBest > 0) next.best.pinball = betterScore("pinball", next.best.pinball, pinballBest)
  } catch {
    /* ignore */
  }

  try {
    const lift = JSON.parse(storageGet("lantern-days-heritage-lift-v1") ?? "{}") as { bestScore?: number }
    const liftBest = readNumber(lift.bestScore)
    if (liftBest !== null && liftBest > 0) {
      next.best["heritage-lift"] = betterScore("heritage-lift", next.best["heritage-lift"], liftBest)
    }
  } catch {
    /* ignore */
  }

  try {
    const butter = JSON.parse(storageGet("lantern-days-butter-stacker-v1") ?? "{}") as { bestPieces?: number }
    const butterBest = readNumber(butter.bestPieces)
    if (butterBest !== null && butterBest > 0) {
      next.best["butter-stacker"] = betterScore("butter-stacker", next.best["butter-stacker"], butterBest)
    }
  } catch {
    /* ignore */
  }

  const triviaRaw = storageGet("lantern-days-ydkv-v1")
  const triviaBest = triviaRaw ? Number(triviaRaw) : Number.NaN
  if (Number.isFinite(triviaBest) && triviaBest > 0) {
    next.best.trivia = betterScore("trivia", next.best.trivia, triviaBest)
  }

  const mysteryRaw = storageGet("lantern-days-mystery-streak")
  const mysteryBest = mysteryRaw ? Number(mysteryRaw) : Number.NaN
  if (Number.isFinite(mysteryBest) && mysteryBest > 0) {
    next.best.mystery = betterScore("mystery", next.best.mystery, mysteryBest)
  }

  return next
}

export function betterScore(id: ArcadeGameId, prev: number | undefined, next: number): number {
  if (prev === undefined) return next
  const def = arcadeGameById(id)
  return def?.lowerIsBetter ? Math.min(prev, next) : Math.max(prev, next)
}

export function milestoneReached(id: ArcadeGameId, result: ArcadeResult, best: number | undefined): boolean {
  if (id === "ferry") return result.score >= 4
  if (id === "bus-race") return result.won || (result.score > 0 && result.score <= 72) || (best !== undefined && best <= 72)
  if (id === "pinball") return result.score >= 4000 || (best !== undefined && best >= 4000)
  if (id === "heritage-lift") return result.won
  if (id === "butter-stacker") return result.score >= 8 || (best !== undefined && best >= 8)
  if (id === "trivia") return result.score >= 3000 || (best !== undefined && best >= 3000)
  if (id === "mystery") return result.won
  return false
}

export function allGamesPlayed(progress: ArcadeProgress): boolean {
  return ARCADE_GAMES.every((game) => (progress.plays[game.id] ?? 0) > 0)
}

export function recordArcadeResult(id: ArcadeGameId, result: ArcadeResult): ArcadeRecordOutcome {
  const progress = loadArcadeProgress()
  progress.plays[id] = (progress.plays[id] ?? 0) + 1
  if (result.won) progress.wins[id] = (progress.wins[id] ?? 0) + 1
  if (Number.isFinite(result.score)) {
    progress.best[id] = betterScore(id, progress.best[id], result.score)
  }

  const newKeepsakes: ArcadeGameDef[] = []
  const def = arcadeGameById(id)
  if (def && milestoneReached(id, result, progress.best[id]) && !progress.keepsakes.includes(def.keepsakeId)) {
    progress.keepsakes.push(def.keepsakeId)
    newKeepsakes.push(def)
  }

  let earnedAllPlayed = false
  if (allGamesPlayed(progress) && !progress.keepsakes.includes(ALL_PLAYED_KEEPSAKE_ID)) {
    progress.keepsakes.push(ALL_PLAYED_KEEPSAKE_ID)
    earnedAllPlayed = true
  }

  saveArcadeProgress(progress)
  return { progress, newKeepsakes, earnedAllPlayed }
}

export function formatArcadeBest(def: ArcadeGameDef, value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value) || value <= 0) return "No score yet"
  const formatted = Number.isInteger(value) ? value.toLocaleString("en-CA") : value.toFixed(1)
  return def.unit ? `${formatted} ${def.unit}` : formatted
}

export function keepsakeTitle(id: string): string {
  if (id === ALL_PLAYED_KEEPSAKE_ID) return "December Arcade Card"
  return ARCADE_GAMES.find((game) => game.keepsakeId === id)?.keepsakeTitle ?? id
}
