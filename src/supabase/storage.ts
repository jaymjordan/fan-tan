import {
  loadCharacterSelection,
  normalizeCharacterSelection,
  storeCharacterSelection,
  type CharacterSelection,
} from "../content/characters"
import { getSupabaseClient } from "./client"

export type PublicProgress = {
  lastMap: string
  lastX: number
  lastY: number
  lastZ: number
  lastYaw: number
  stamps: string[]
  bestScores: Record<string, number>
}

const PROGRESS_STORAGE_KEY = "lantern-days-public-progress-v1"

export function defaultPublicProgress(): PublicProgress {
  return {
    lastMap: "chinatown",
    lastX: 34.91,
    lastY: 0,
    lastZ: -10.03,
    lastYaw: -1.291,
    stamps: [],
    bestScores: {},
  }
}

export function normalizePublicProgress(raw: unknown): PublicProgress {
  const base = defaultPublicProgress()
  if (!raw || typeof raw !== "object") return base
  const obj = raw as Partial<PublicProgress>
  const stamps = Array.isArray(obj.stamps)
    ? [...new Set(obj.stamps.filter((s): s is string => typeof s === "string" && s.length > 0))].slice(0, 64)
    : []
  const bestScores: Record<string, number> = {}
  if (obj.bestScores && typeof obj.bestScores === "object") {
    for (const [k, v] of Object.entries(obj.bestScores)) {
      if (typeof v === "number" && Number.isFinite(v)) bestScores[k] = v
    }
  }
  return {
    lastMap: typeof obj.lastMap === "string" && obj.lastMap ? obj.lastMap : base.lastMap,
    lastX: typeof obj.lastX === "number" && Number.isFinite(obj.lastX) ? obj.lastX : base.lastX,
    lastY: typeof obj.lastY === "number" && Number.isFinite(obj.lastY) ? obj.lastY : base.lastY,
    lastZ: typeof obj.lastZ === "number" && Number.isFinite(obj.lastZ) ? obj.lastZ : base.lastZ,
    lastYaw: typeof obj.lastYaw === "number" && Number.isFinite(obj.lastYaw) ? obj.lastYaw : base.lastYaw,
    stamps,
    bestScores,
  }
}

export function loadLocalPublicProgress(): PublicProgress {
  try {
    const raw = localStorage.getItem(PROGRESS_STORAGE_KEY)
    if (!raw) return defaultPublicProgress()
    return normalizePublicProgress(JSON.parse(raw))
  } catch {
    return defaultPublicProgress()
  }
}

export function storeLocalPublicProgress(progress: PublicProgress): void {
  try {
    localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(progress))
  } catch {
    /* ignore */
  }
}

export async function loadCloudCharacter(userId: string): Promise<CharacterSelection | null> {
  const sb = getSupabaseClient()
  if (!sb) return loadCharacterSelection()
  try {
    const { data, error } = await sb
      .from("characters")
      .select("name, kind, preset_id, base_model_id, scarf_colour")
      .eq("user_id", userId)
      .eq("is_active", true)
      .maybeSingle()
    if (error || !data) return loadCharacterSelection()
    const normalized = normalizeCharacterSelection({
      name: data.name,
      kind: data.kind,
      presetId: data.preset_id,
      baseModelId: data.base_model_id,
      scarfColour: data.scarf_colour,
    })
    storeCharacterSelection(normalized)
    return normalized
  } catch {
    return loadCharacterSelection()
  }
}

export async function saveCloudCharacter(userId: string | null, selection: CharacterSelection): Promise<void> {
  storeCharacterSelection(selection)
  if (!userId) return
  const sb = getSupabaseClient()
  if (!sb) return
  try {
    await sb.from("characters").upsert(
      {
        user_id: userId,
        name: selection.name,
        kind: selection.kind,
        preset_id: selection.presetId,
        base_model_id: selection.baseModelId,
        scarf_colour: selection.scarfColour,
        is_active: true,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,is_active" },
    )
    await sb
      .from("profiles")
      .update({ display_name: selection.name })
      .eq("id", userId)
  } catch {
    /* keep local copy even if cloud is temporarily paused */
  }
}

export async function loadCloudProgress(userId: string): Promise<PublicProgress> {
  const local = loadLocalPublicProgress()
  const sb = getSupabaseClient()
  if (!sb) return local
  try {
    const { data, error } = await sb
      .from("player_progress")
      .select("last_map, last_x, last_y, last_z, last_yaw, stamps, best_scores")
      .eq("user_id", userId)
      .maybeSingle()
    if (error || !data) return local
    const merged = normalizePublicProgress({
      lastMap: data.last_map,
      lastX: data.last_x,
      lastY: data.last_y,
      lastZ: data.last_z,
      lastYaw: data.last_yaw,
      stamps: data.stamps,
      bestScores: data.best_scores,
    })
    storeLocalPublicProgress(merged)
    return merged
  } catch {
    return local
  }
}

export async function saveCloudProgress(userId: string | null, progress: PublicProgress): Promise<void> {
  storeLocalPublicProgress(progress)
  if (!userId) return
  const sb = getSupabaseClient()
  if (!sb) return
  try {
    await sb.from("player_progress").upsert(
      {
        user_id: userId,
        last_map: progress.lastMap,
        last_x: progress.lastX,
        last_y: progress.lastY,
        last_z: progress.lastZ,
        last_yaw: progress.lastYaw,
        stamps: progress.stamps,
        best_scores: progress.bestScores,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    )
  } catch {
    /* keep local copy if offline or paused */
  }
}
