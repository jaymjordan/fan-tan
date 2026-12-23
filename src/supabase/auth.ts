import type { User } from "@supabase/supabase-js"
import { getSupabaseClient } from "./client"

export type AccountProfile = {
  userId: string
  email: string | null
  isAnonymous: boolean
  displayName: string
  familyAccess: boolean
  storyAccess: boolean
}

export type AuthActionResult = {
  ok: boolean
  message: string
  profile?: AccountProfile | null
}

async function loadProfileForUser(user: User): Promise<AccountProfile> {
  const fallback: AccountProfile = {
    userId: user.id,
    email: user.email ?? null,
    isAnonymous: Boolean((user as User & { is_anonymous?: boolean }).is_anonymous),
    displayName:
      typeof user.user_metadata?.display_name === "string" && user.user_metadata.display_name.trim()
        ? user.user_metadata.display_name.trim().slice(0, 18)
        : "Visitor",
    familyAccess: false,
    storyAccess: false,
  }
  const sb = getSupabaseClient()
  if (!sb) return fallback
  try {
    const { data, error } = await sb
      .from("profiles")
      .select("display_name, family_access, story_access")
      .eq("id", user.id)
      .maybeSingle()
    if (error || !data) return fallback
    return {
      ...fallback,
      displayName: typeof data.display_name === "string" && data.display_name.trim() ? data.display_name.trim().slice(0, 18) : fallback.displayName,
      familyAccess: Boolean(data.family_access),
      storyAccess: Boolean(data.story_access),
    }
  } catch {
    return fallback
  }
}

export async function getCurrentAccount(): Promise<AccountProfile | null> {
  const sb = getSupabaseClient()
  if (!sb) return null
  try {
    const { data } = await sb.auth.getSession()
    const user = data.session?.user
    if (!user) return null
    return await loadProfileForUser(user)
  } catch {
    return null
  }
}

export function subscribeAccountChanges(onChange: (profile: AccountProfile | null) => void): () => void {
  const sb = getSupabaseClient()
  if (!sb) return () => {}
  const { data } = sb.auth.onAuthStateChange((_event, session) => {
    const user = session?.user
    if (!user) {
      onChange(null)
      return
    }
    void loadProfileForUser(user).then(onChange)
  })
  return () => data.subscription.unsubscribe()
}

export async function sendMagicLink(email: string): Promise<AuthActionResult> {
  const sb = getSupabaseClient()
  if (!sb) {
    return { ok: false, message: "Cloud accounts are not configured in this build yet." }
  }
  const cleaned = email.trim().toLowerCase()
  if (!cleaned || !cleaned.includes("@")) {
    return { ok: false, message: "Enter a valid email address." }
  }
  try {
    const redirectTo =
      typeof window !== "undefined" ? `${window.location.origin}${window.location.pathname}` : undefined
    const { error } = await sb.auth.signInWithOtp({
      email: cleaned,
      options: { emailRedirectTo: redirectTo },
    })
    if (error) return { ok: false, message: error.message }
    return { ok: true, message: `Sign-in link sent to ${cleaned}. Check your email on this device.` }
  } catch {
    return { ok: false, message: "Could not reach the sign-in service right now." }
  }
}

export async function signInAsGuest(): Promise<AuthActionResult> {
  const sb = getSupabaseClient()
  if (!sb) {
    return { ok: true, message: "Playing in local guest mode.", profile: null }
  }
  try {
    const { data, error } = await sb.auth.signInAnonymously()
    if (error) return { ok: false, message: error.message }
    const profile = data.user ? await loadProfileForUser(data.user) : null
    return { ok: true, message: "Signed in as a Victoria guest.", profile }
  } catch {
    return { ok: false, message: "Could not start a guest session right now." }
  }
}

export async function signOutAccount(): Promise<void> {
  const sb = getSupabaseClient()
  if (!sb) return
  try {
    await sb.auth.signOut()
  } catch {
    /* ignore */
  }
}
