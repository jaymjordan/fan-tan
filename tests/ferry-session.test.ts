import { afterEach, describe, expect, it, vi } from "vitest"
import {
  clearFerrySeat,
  isFerryRoomCode,
  loadCrewName,
  loadFerrySeat,
  normalizeRoomCode,
  storeCrewName,
  storeFerrySeat,
} from "../src/minigames/ferry/session"

afterEach(() => vi.unstubAllGlobals())

describe("ferry crew session", () => {
  it("remembers a crew name and reconnects the same seat for a room code", () => {
    const local = new Map<string, string>()
    const session = new Map<string, string>()
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => local.get(key) ?? null,
      setItem: (key: string, value: string) => local.set(key, value),
      removeItem: (key: string) => local.delete(key),
    })
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => session.get(key) ?? null,
      setItem: (key: string, value: string) => session.set(key, value),
      removeItem: (key: string) => session.delete(key),
    })

    expect(normalizeRoomCode(" ab12 ")).toBe("AB")
    expect(isFerryRoomCode("salm")).toBe(true)
    expect(isFerryRoomCode("SAL")).toBe(false)
    storeCrewName("  Harbour Mate  ")
    expect(loadCrewName()).toBe("Harbour Mate")
    storeFerrySeat({ code: "salm", token: "token-token-token-1", selfId: "crew-1" })
    expect(loadFerrySeat("SALM")).toEqual({ code: "SALM", token: "token-token-token-1", selfId: "crew-1" })
    expect(loadFerrySeat("OTHR")).toBeNull()
    clearFerrySeat("SALM")
    expect(loadFerrySeat("SALM")).toBeNull()
  })
})