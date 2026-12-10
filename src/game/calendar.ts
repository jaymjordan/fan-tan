export type UnlockOverride = { mode: "real" } | { mode: "day"; day: number } | { mode: "all" }

/** `?unlock=all` opens every door. `?day=N` pretends today is December N, through New Year's Eve. */
export function readOverride(search: string): UnlockOverride {
  const raw = search.startsWith("?") ? search.slice(1) : search
  const q = new URLSearchParams(raw)
  if (q.get("unlock") === "all") return { mode: "all" }
  const day = q.get("day")
  if (day !== null && /^\d+$/.test(day)) {
    return { mode: "day", day: Math.max(0, Math.min(31, Number(day))) }
  }
  return { mode: "real" }
}

export function wantsRevealPreview(search: string): boolean {
  const raw = search.startsWith("?") ? search.slice(1) : search
  return new URLSearchParams(raw).get("reveal") === "1"
}

/**
 * In December, doors open through today's date (the 25th–31st leave all 24 open).
 * January through November, last December has already passed, so every door is
 * open for catch-up. `override` replaces the real date.
 */
export function unlockedThrough(now: Date, override: UnlockOverride = { mode: "real" }): number {
  if (override.mode === "all") return 24
  if (override.mode === "day") return Math.min(24, override.day)
  if (now.getMonth() === 11) return Math.min(24, now.getDate())
  return 24
}

export function isDoorUnlocked(day: number, now: Date, override: UnlockOverride = { mode: "real" }): boolean {
  return day >= 1 && day <= 24 && day <= unlockedThrough(now, override)
}

export function isTodayDoor(day: number, now: Date, override: UnlockOverride = { mode: "real" }): boolean {
  if (override.mode === "day") return day === override.day && day >= 1
  if (override.mode === "all") return false
  return now.getMonth() === 11 && now.getDate() === day
}

export function birthdayUnlocked(now: Date, override: UnlockOverride = { mode: "real" }): boolean {
  if (override.mode === "all") return true
  if (override.mode === "day") return override.day >= 31
  return now.getMonth() !== 11 || now.getDate() >= 31
}

/** She turns fifteen on December 31, 2026. January–November belong to that last December. */
export function birthdayAge(now: Date): number {
  return 15 + adventYear(now) - 2026
}

/** The December this date belongs to. In January–November, that's last December. */
export function adventYear(now: Date): number {
  return now.getMonth() === 11 ? now.getFullYear() : now.getFullYear() - 1
}

export function weekdayFor(day: number, year: number): string {
  return new Intl.DateTimeFormat("en-CA", { weekday: "long" }).format(new Date(year, 11, day))
}

export function calendarBanner(now: Date, override: UnlockOverride): string | null {
  if (override.mode === "all") return "Test unlock: every door is open."
  if (override.mode === "day") {
    if (override.day <= 0) return "Test calendar: pretending it's before December 1."
    return `Test calendar: pretending it's December ${override.day}.`
  }
  if (now.getMonth() !== 11) return "It's not December, so every door is open for catch-up."
  return null
}
