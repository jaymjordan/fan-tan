/** A small public-space route. Coordinates are used only for a one-time local check. */
export type HuntStop = {
  id: string
  name: string
  area: string
  latitude: number
  longitude: number
  radiusMetres: number
  prompt: string
  question: string
  answers: [string, string, string]
  correct: number
  journal: string
  mark: string
  sourceUrl: string
}

export type HuntVisit = { id: string; at: number; method: "location" | "self" }
export type HuntProgress = { visits: HuntVisit[] }

export const HUNT_STOPS: HuntStop[] = [
  {
    id: "gate", name: "Gate of Harmonious Interest", area: "Fisgard and Government",
    latitude: 48.429379, longitude: -123.367334, radiusMetres: 45,
    prompt: "Start on the public sidewalk. Look at the gate before choosing an answer.",
    question: "What stands on either side of the gate?", answers: ["Stone lions", "Blue whales", "Copper bells"], correct: 0,
    journal: "The gate opens the route. Its lions have watched a lot of people come and go; today we came together.",
    mark: "Lion", sourceUrl: "https://www.tourismvictoria.com/statues-landmarks/gate-of-harmonious-interest",
  },
  {
    id: "fantan", name: "Fan Tan Alley", area: "Between Fisgard and Pandora",
    latitude: 48.4289, longitude: -123.368, radiusMetres: 45,
    prompt: "Stay in the public lane. Make room for other people and the shops.",
    question: "What makes this alley famous?", answers: ["It is the widest street", "It is unusually narrow", "It has no doors"], correct: 1,
    journal: "Fan Tan narrows the whole city to a conversation. The next clue points toward open sky and water.",
    mark: "Thread", sourceUrl: "https://www.tourismvictoria.com/plan-your-trip/neighbourhoods/chinatown",
  },
  {
    id: "parliament", name: "Parliament Buildings", area: "Public grounds on Belleville Street",
    latitude: 48.41944, longitude: -123.37028, radiusMetres: 160,
    prompt: "Visit the public grounds, with the harbour nearby. No ticket or entry is needed.",
    question: "What is nearby across Belleville Street?", answers: ["The Inner Harbour", "A ski lift", "An airport runway"], correct: 0,
    journal: "The grounds open toward the harbour. The song is over, but we have one more stretch of the city to walk together.",
    mark: "Song", sourceUrl: "https://www.leg.bc.ca/learn-about-us/visiting-the-legislature/",
  },
  {
    id: "causeway", name: "Inner Harbour Lower Causeway", area: "Public waterfront walkway",
    latitude: 48.42187, longitude: -123.36878, radiusMetres: 65,
    prompt: "Follow the public waterfront path and leave room for others. The causeway has a history clue.",
    question: "Why was the Lower Causeway built?", answers: ["To give pedestrians a route away from traffic", "To store boats", "To land planes"], correct: 0,
    journal: "The last lantern faces the water. The route ends here, but the people who walked it with me are the part I want to keep.",
    mark: "Tide", sourceUrl: "https://gvha.ca/marinas-facilities/causeway-inner-harbour/",
  },
]

export function freshHunt(): HuntProgress { return { visits: [] } }

export function normalizeHunt(value: unknown): HuntProgress {
  const raw = value && typeof value === "object" && "visits" in value ? (value as HuntProgress).visits : null
  if (!Array.isArray(raw)) return freshHunt()
  const seen = new Set<string>()
  const visits = raw.filter((visit): visit is HuntVisit => {
    if (!visit || !HUNT_STOPS.some((stop) => stop.id === visit.id) || seen.has(visit.id)) return false
    if (!Number.isFinite(visit.at) || (visit.method !== "location" && visit.method !== "self")) return false
    seen.add(visit.id)
    return true
  })
  return { visits }
}

export function nextHuntStop(progress: HuntProgress): HuntStop | null {
  return HUNT_STOPS.find((stop) => !progress.visits.some((visit) => visit.id === stop.id)) ?? null
}

export function recordVisit(progress: HuntProgress, id: string, method: HuntVisit["method"], at: number): boolean {
  if (nextHuntStop(progress)?.id !== id || !Number.isFinite(at)) return false
  progress.visits.push({ id, at, method })
  return true
}

export function distanceMetres(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180
  const dLat = (lat2 - lat1) * rad
  const dLon = (lon2 - lon1) * rad
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

export function nearStop(stop: HuntStop, latitude: number, longitude: number, accuracy: number): { ok: boolean; distance: number } {
  if (![latitude, longitude, accuracy].every(Number.isFinite) || accuracy < 0) return { ok: false, distance: Infinity }
  const distance = distanceMetres(latitude, longitude, stop.latitude, stop.longitude)
  return { ok: accuracy <= 50 && distance <= stop.radiusMetres + Math.min(accuracy, 15), distance }
}

export function huntUnlocked(completedDays: number[], now: Date, testUnlock = false): boolean {
  if (testUnlock) return true
  if (completedDays.includes(24)) return true
  const month = now.getMonth()
  return month === 11 ? now.getDate() >= 25 : month < 11
}
