/**
 * REAL-WORLD QUESTS AND REWARDS.
 * Edit the lists below. A parent can also change them in Parent mode on the device;
 * those edits live in the save, and "Restore the written list" copies this file again.
 * Tokens are the in-world currency. Nothing here costs real money.
 */

export type QuestFrequency = "daily" | "weekly"

export type RealQuest = {
  id: string
  name: string
  description: string
  tokens: number
  xp: number
  frequency: QuestFrequency
}

export type RealReward = {
  id: string
  name: string
  detail: string
  price: number
}

export type CosmeticKind = "outfit" | "poster" | "decor" | "dog"

export type CosmeticDef = {
  id: string
  name: string
  kind: CosmeticKind
  blurb: string
  outfitId?: string
  posterId?: string
}

export type LootBoxDef = {
  id: string
  name: string
  blurb: string
  cost: number
  odds: { cosmetic: number; tokens: number; voucher: number }
  tokenPayout: number
  duplicateTokens: number
}

export const DEFAULT_QUESTS: RealQuest[] = [
  {
    id: "homework",
    name: "Do your homework",
    description: "The assignment, finished enough that you would show it to a teacher.",
    tokens: 4,
    xp: 8,
    frequency: "daily",
  },
  {
    id: "walk",
    name: "Walk the dog",
    description: "A real walk, not a lap of the kitchen. Raincoat weather counts.",
    tokens: 3,
    xp: 6,
    frequency: "daily",
  },
  {
    id: "room",
    name: "Clean your room",
    description: "Floor visible, bed attempted, the mug situation resolved.",
    tokens: 4,
    xp: 8,
    frequency: "daily",
  },
  {
    id: "dishes",
    name: "Help with the dishes",
    description: "Wash, dry, or put away. The sink should look less like a plot.",
    tokens: 3,
    xp: 6,
    frequency: "daily",
  },
  {
    id: "voice",
    name: "Practise voice",
    description: "A real practice, the kind Ms. Okada would nod at. Once this week.",
    tokens: 8,
    xp: 14,
    frequency: "weekly",
  },
  {
    id: "ballet",
    name: "Practise ballet",
    description: "Barre, or the combination you have been avoiding. Once this week.",
    tokens: 8,
    xp: 14,
    frequency: "weekly",
  },
]

export const DEFAULT_REWARDS: RealReward[] = [
  { id: "starbucks", name: "Starbucks drink", detail: "One drink, your order, on a parent.", price: 12 },
  { id: "village", name: "Value Village trip ($20)", detail: "Twenty dollars to spend at Value Village.", price: 24 },
  { id: "dinner", name: "Pick dinner", detail: "You choose what the house eats tonight.", price: 10 },
  { id: "bedtime", name: "Late bedtime on a weekend", detail: "One weekend night, a later lights-out.", price: 14 },
  { id: "energy", name: "Energy drink", detail: "One can. The jitter rule in December still applies.", price: 6 },
  { id: "mall", name: "Mall trip", detail: "A trip to Mayfair or Uptown with a parent.", price: 20 },
]

export const COSMETICS: CosmeticDef[] = [
  { id: "mac", name: "Harbour raincoat", kind: "outfit", outfitId: "mac", blurb: "A pale yellow coat for the kind of rain Victoria means." },
  { id: "poster-gold", name: "Gold squares poster", kind: "poster", posterId: "gold", blurb: "Four warm squares. Same Weezer mood, late-afternoon version." },
  { id: "poster-green", name: "Green squares poster", kind: "poster", posterId: "green", blurb: "Mossy squares for the second hook on the wall." },
  { id: "poster-pink", name: "Pink squares poster", kind: "poster", posterId: "pink", blurb: "Spotlight pink. Nobody at rehearsal claimed it, so you did." },
  { id: "lights", name: "String lights", kind: "decor", blurb: "A line of warm bulbs along the apartment ceiling." },
  { id: "fern", name: "Corner fern", kind: "decor", blurb: "A fern that expects you to remember it." },
  { id: "rug", name: "Harbour rug", kind: "decor", blurb: "A soft rug where the dog will immediately lie." },
  { id: "bandana-red", name: "Red bandana", kind: "dog", blurb: "A red bandana. The dog considers this a promotion." },
  { id: "bandana-gold", name: "Gold bandana", kind: "dog", blurb: "A gold bandana for important errands." },
]

export const LOOT_BOXES: LootBoxDef[] = [
  {
    id: "paper",
    name: "Paper lantern",
    blurb: "A small lantern. Mostly a keepsake. Sometimes a voucher. Odds are on the tag.",
    cost: 8,
    odds: { cosmetic: 74, tokens: 18, voucher: 8 },
    tokenPayout: 3,
    duplicateTokens: 3,
  },
  {
    id: "harbour",
    name: "Harbour gift",
    blurb: "A bigger box from the inner harbour. Better chance of a real-world voucher, still mostly a keepsake.",
    cost: 14,
    odds: { cosmetic: 62, tokens: 20, voucher: 18 },
    tokenPayout: 5,
    duplicateTokens: 4,
  },
]

export function cosmeticById(id: string): CosmeticDef | undefined {
  return COSMETICS.find((item) => item.id === id)
}
