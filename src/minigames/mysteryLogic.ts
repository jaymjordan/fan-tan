export type AmongUsRole = "townsfolk" | "culprit"

export type TaskStation = {
  id: string
  title: string
  place: string
  prompt: string
  x: number
  y: number
  colour: string
}

export type VentNode = {
  id: string
  place: string
  x: number
  y: number
  nextId: string
}

export type QuickChatTemplate = {
  id: string
  label: string
  template: string
}

export type AmongUsSuspectStatus = {
  id: string
  role: AmongUsRole
  alive: boolean
}

export type VoteTallyResult = {
  ejectedId: string | null
  skipped: boolean
  tied: boolean
  counts: Record<string, number>
}

export const EMERGENCY_BELL_POS = { x: 468, y: 310 }
export const SABOTAGE_FIX_STATION_ID = "archway"
export const TASKS_PER_TOWNSFOLK = 4

export const TASK_STATIONS: TaskStation[] = [
  {
    id: "tea",
    title: "Steep Jasmine Tea",
    place: "Tea House",
    prompt: "Tap each teacup to pour hot jasmine tea.",
    x: 180,
    y: 175,
    colour: "#7ec8e3",
  },
  {
    id: "spices",
    title: "Sort Spice Jars",
    place: "Apothecary",
    prompt: "Tap the 3 spice jars in order from mild to bold.",
    x: 635,
    y: 195,
    colour: "#9ad1a6",
  },
  {
    id: "lanterns",
    title: "Hang Red Lanterns",
    place: "Silk Store",
    prompt: "Tap each glowing lantern to raise it onto the wire.",
    x: 295,
    y: 435,
    colour: "#e8998d",
  },
  {
    id: "antiques",
    title: "Dust Brass Antiques",
    place: "Curio Hall",
    prompt: "Tap each brass trinket until it shines.",
    x: 640,
    y: 445,
    colour: "#f4d06f",
  },
  {
    id: "chimes",
    title: "Tune Wind Chimes",
    place: "South Courtyard",
    prompt: "Tap the 3 bamboo chimes to tune the alley.",
    x: 210,
    y: 540,
    colour: "#c6a8e8",
  },
  {
    id: "archway",
    title: "Lantern Fuse Box",
    place: "Archway",
    prompt: "Flip the 3 brass switches to restore alley lights.",
    x: 835,
    y: 135,
    colour: "#f2a65a",
  },
]

export const VENT_NODES: VentNode[] = [
  { id: "v_west", place: "Tea House Grate", x: 76, y: 170, nextId: "v_ne" },
  { id: "v_ne", place: "Archway Grate", x: 845, y: 76, nextId: "v_se" },
  { id: "v_se", place: "Fountain Court Grate", x: 845, y: 535, nextId: "v_sw" },
  { id: "v_sw", place: "Silk Lane Grate", x: 80, y: 520, nextId: "v_west" },
]

export const QUICK_CHAT_TEMPLATES: QuickChatTemplate[] = [
  { id: "where", label: "Where?", template: "Where was the fallen cloak?" },
  { id: "saw_sus", label: "Saw them near", template: "I saw {target} near {place}." },
  { id: "vouch", label: "Vouch safe", template: "{target} was doing tasks with me." },
  { id: "vent", label: "Used shortcut!", template: "I saw {target} pop out of a grate!" },
  { id: "skip", label: "Let's skip", template: "Not enough proof yet. Skip vote." },
  { id: "lights", label: "Fix lights!", template: "Fix the fuse box at the Archway!" },
]

export function formatQuickChat(templateId: string, targetName?: string, placeName?: string): string {
  const found = QUICK_CHAT_TEMPLATES.find((t) => t.id === templateId)
  if (!found) return ""
  return found.template
    .replace("{target}", targetName?.trim() || "someone")
    .replace("{place}", placeName?.trim() || "the alley")
}

export function nearestPlaceName(x: number, y: number): string {
  let best = "Fan Tan Alley"
  let bestDist = Infinity
  const spots: Array<{ place: string; x: number; y: number }> = [
    ...TASK_STATIONS.map((s) => ({ place: s.place, x: s.x, y: s.y })),
    { place: "Lantern Bell", x: EMERGENCY_BELL_POS.x, y: EMERGENCY_BELL_POS.y },
    { place: "Fountain Court", x: 746, y: 301 },
  ]
  for (const s of spots) {
    const d = Math.hypot(x - s.x, y - s.y)
    if (d < bestDist) {
      bestDist = d
      best = s.place
    }
  }
  return best
}

function seededRng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function assignAmongUsRoles(
  suspectIds: readonly string[],
  opts: {
    seed: number
    culpritCount?: number
    forcedSelfId?: string
    forcedSelfRole?: AmongUsRole
  },
): {
  roles: Record<string, AmongUsRole>
  tasksByPlayer: Record<string, string[]>
} {
  const rng = seededRng(opts.seed)
  const roles: Record<string, AmongUsRole> = {}
  const pool = [...suspectIds]
  for (const id of pool) roles[id] = "townsfolk"

  const wantedCulprits = Math.max(
    1,
    Math.min(pool.length >= 7 ? 2 : 1, opts.culpritCount ?? (pool.length >= 7 ? 2 : 1)),
  )

  let assigned = 0
  if (opts.forcedSelfId && opts.forcedSelfRole && roles[opts.forcedSelfId]) {
    roles[opts.forcedSelfId] = opts.forcedSelfRole
    if (opts.forcedSelfRole === "culprit") assigned++
  }

  const candidates = pool.filter(
    (id) => !(opts.forcedSelfId && opts.forcedSelfRole && id === opts.forcedSelfId),
  )
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[candidates[i], candidates[j]] = [candidates[j], candidates[i]]
  }
  for (const id of candidates) {
    if (assigned >= wantedCulprits) break
    roles[id] = "culprit"
    assigned++
  }

  const tasksByPlayer: Record<string, string[]> = {}
  for (const id of pool) {
    if (roles[id] === "culprit") {
      tasksByPlayer[id] = []
      continue
    }
    const taskIds = TASK_STATIONS.map((t) => t.id)
    for (let i = taskIds.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      ;[taskIds[i], taskIds[j]] = [taskIds[j], taskIds[i]]
    }
    tasksByPlayer[id] = taskIds.slice(0, Math.min(TASKS_PER_TOWNSFOLK, taskIds.length))
  }

  return { roles, tasksByPlayer }
}

/**
 * Counts votes strictly among living suspects.
 * Plurality wins; ties or a leading/tied "skip" eject nobody.
 */
export function tallyMeetingVotes(
  livingIds: readonly string[],
  votes: Record<string, string>,
): VoteTallyResult {
  const allowed = new Set(livingIds)
  const counts: Record<string, number> = {}
  for (const id of livingIds) {
    const choice = votes[id]
    if (!choice) continue
    const target = choice === "skip" || allowed.has(choice) ? choice : "skip"
    counts[target] = (counts[target] ?? 0) + 1
  }

  const entries = Object.entries(counts)
  if (!entries.length) {
    return { ejectedId: null, skipped: true, tied: false, counts }
  }
  let topCount = 0
  let leaders: string[] = []
  for (const [target, c] of entries) {
    if (c > topCount) {
      topCount = c
      leaders = [target]
    } else if (c === topCount) {
      leaders.push(target)
    }
  }
  if (leaders.length > 1) {
    return { ejectedId: null, skipped: false, tied: true, counts }
  }
  if (leaders[0] === "skip") {
    return { ejectedId: null, skipped: true, tied: false, counts }
  }
  return { ejectedId: leaders[0], skipped: false, tied: false, counts }
}

export function checkAmongUsWinner(
  suspects: readonly AmongUsSuspectStatus[],
  completedTasks: number,
  totalTasks: number,
  timeLeftSec: number,
): { winner: AmongUsRole; reason: string } | null {
  const aliveCulprits = suspects.filter((s) => s.alive && s.role === "culprit").length
  const aliveTownsfolk = suspects.filter((s) => s.alive && s.role === "townsfolk").length

  if (aliveCulprits === 0) {
    return { winner: "townsfolk", reason: "Every Shadow Culprit was discovered!" }
  }
  if (totalTasks > 0 && completedTasks >= totalTasks) {
    return { winner: "townsfolk", reason: "All Chinatown lantern tasks are complete!" }
  }
  if (aliveCulprits >= aliveTownsfolk) {
    return { winner: "culprit", reason: "Shadow Culprits outnumber the Townsfolk." }
  }
  if (timeLeftSec <= 0) {
    return { winner: "townsfolk", reason: "Dawn broke over Fan Tan Alley!" }
  }
  return null
}

export function nextVentNode(ventId: string): VentNode | null {
  const cur = VENT_NODES.find((v) => v.id === ventId)
  if (!cur) return null
  return VENT_NODES.find((v) => v.id === cur.nextId) ?? null
}
