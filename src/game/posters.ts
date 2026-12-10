export type PosterSlots = [string | null, string | null, string | null]

/** Keep older two-poster saves while making room for the December 20 wall. */
export function normalizePosterSlots(value: unknown): PosterSlots {
  if (!Array.isArray(value)) return ["blue", null, null]
  const slot = (index: number): string | null => typeof value[index] === "string" ? value[index] : null
  return [slot(0), slot(1), slot(2)]
}
