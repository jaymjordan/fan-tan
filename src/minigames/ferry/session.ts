export interface FerrySeat {
  code: string
  token: string
  selfId: string
}

const NAME_KEY = "lantern-days-ferry-crew-name"
const HOST_KEY = "lantern-days-ferry-host-code"
const SEAT_PREFIX = "lantern-days-ferry-seat:"

function seatKey(code: string): string {
  return `${SEAT_PREFIX}${code.trim().toUpperCase()}`
}

export function loadCrewName(): string {
  try {
    const value = localStorage.getItem(NAME_KEY)?.trim() ?? ""
    return value.slice(0, 18)
  } catch {
    return ""
  }
}

export function storeCrewName(name: string): void {
  try {
    const cleaned = name.trim().replace(/\s+/g, " ").slice(0, 18)
    if (cleaned) localStorage.setItem(NAME_KEY, cleaned)
  } catch {
    /* private browsing */
  }
}

export function loadFerrySeat(code: string): FerrySeat | null {
  try {
    const raw = sessionStorage.getItem(seatKey(code))
    if (!raw) return null
    const value = JSON.parse(raw) as FerrySeat
    if (
      value &&
      typeof value.code === "string" &&
      typeof value.token === "string" &&
      typeof value.selfId === "string" &&
      value.token.length >= 16 &&
      value.code.toUpperCase() === code.trim().toUpperCase()
    ) {
      return { code: value.code.toUpperCase(), token: value.token, selfId: value.selfId }
    }
  } catch {
    /* ignore */
  }
  return null
}

export function storeFerrySeat(seat: FerrySeat): void {
  try {
    const code = seat.code.trim().toUpperCase()
    sessionStorage.setItem(seatKey(code), JSON.stringify({ code, token: seat.token, selfId: seat.selfId }))
  } catch {
    /* private browsing */
  }
}

export function clearFerrySeat(code: string): void {
  try {
    sessionStorage.removeItem(seatKey(code))
  } catch {
    /* ignore */
  }
}

export function loadHostedFerryCode(): string | null {
  try {
    const code = sessionStorage.getItem(HOST_KEY)?.trim().toUpperCase() ?? ""
    return /^[A-HJ-NP-Z]{4}$/.test(code) ? code : null
  } catch {
    return null
  }
}

export function storeHostedFerryCode(code: string): void {
  try {
    sessionStorage.setItem(HOST_KEY, code.trim().toUpperCase())
  } catch {
    /* ignore */
  }
}

export function clearHostedFerryCode(): void {
  try {
    sessionStorage.removeItem(HOST_KEY)
  } catch {
    /* ignore */
  }
}

export function normalizeRoomCode(value: string): string {
  return value.trim().toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4)
}

export function isFerryRoomCode(value: string): boolean {
  return /^[A-HJ-NP-Z]{4}$/.test(normalizeRoomCode(value))
}
