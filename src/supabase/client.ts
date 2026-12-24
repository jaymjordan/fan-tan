import { createClient, type SupabaseClient } from "@supabase/supabase-js"

const DEFAULT_PROJECT_URL = "https://srqesrhrofevukdtndoq.supabase.co"

type ViteEnv = {
  VITE_SUPABASE_URL?: string
  VITE_SUPABASE_ANON_KEY?: string
  VITE_STORY_TOKEN?: string
}

function readEnv(): ViteEnv {
  return ((import.meta as { env?: ViteEnv }).env ?? {}) as ViteEnv
}

export function supabaseConfig(): { url: string; anonKey: string } | null {
  const env = readEnv()
  const anonKey = (env.VITE_SUPABASE_ANON_KEY ?? "").trim()
  if (!anonKey) return null
  const url = (env.VITE_SUPABASE_URL ?? DEFAULT_PROJECT_URL).trim() || DEFAULT_PROJECT_URL
  return { url, anonKey }
}

export function configuredStoryToken(): string {
  return (readEnv().VITE_STORY_TOKEN ?? "").trim()
}

export function isSupabaseConfigured(): boolean {
  return supabaseConfig() !== null
}

let cachedClient: SupabaseClient | null | undefined

export function getSupabaseClient(): SupabaseClient | null {
  if (cachedClient !== undefined) return cachedClient
  const cfg = supabaseConfig()
  if (!cfg) {
    cachedClient = null
    return null
  }
  cachedClient = createClient(cfg.url, cfg.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
    realtime: {
      params: {
        eventsPerSecond: 6,
      },
    },
  })
  return cachedClient
}
