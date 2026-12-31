import { describe, expect, it } from "vitest"
import {
  createRandomRoomCode,
  electRoomHost,
  minigameChannelName,
  MinigameRoomClient,
  normalizeMinigameRoomCode,
  ThrottledSender,
  type RoomMember,
} from "../src/minigames/netRoom"
import { sortPinballStandings, type PinballStanding } from "../src/minigames/pinball"

describe("minigame shared multiplayer room helpers", () => {
  it("normalises room codes and generates unambiguous 4-letter private codes", () => {
    expect(normalizeMinigameRoomCode("")).toBe("PUBLIC")
    expect(normalizeMinigameRoomCode("  ab  ")).toBe("PUBLIC")
    expect(normalizeMinigameRoomCode("public")).toBe("PUBLIC")
    expect(normalizeMinigameRoomCode("k4m9!")).toBe("K4M9")
    expect(normalizeMinigameRoomCode("abcdefghijkl")).toBe("ABCDEFGH")

    const code = createRandomRoomCode()
    expect(code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/)

    expect(minigameChannelName("mystery", "")).toBe("minigame:mystery:PUBLIC")
    expect(minigameChannelName("pinball", "fntn")).toBe("minigame:pinball:FNTN")
    expect(minigameChannelName("ferry", "crew")).toBe("minigame:ferry:CREW")
  })

  it("elects deterministic host by earliest joinedAt and fails over cleanly", () => {
    expect(electRoomHost([])).toBeNull()
    const members: RoomMember[] = [
      { id: "p2", name: "Jay", colour: "#7ec8e3", joinedAt: 200, ready: true },
      { id: "p1", name: "Delilah", colour: "#f4d06f", joinedAt: 100, ready: true },
      { id: "p3", name: "Scott", colour: "#9ad1a6", joinedAt: 100, ready: true },
    ]
    expect(electRoomHost(members)).toBe("p1")
    // When p1 leaves, p3 wins tie-break on joinedAt === 100? Wait: p3 has 100 < 200 -> p3!
    expect(electRoomHost(members.filter((m) => m.id !== "p1"))).toBe("p3")
    expect(electRoomHost(members.filter((m) => m.id !== "p1" && m.id !== "p3"))).toBe("p2")
  })

  it("throttles high-frequency sends while allowing forced events", () => {
    const sender = new ThrottledSender(200)
    expect(sender.canSend(1000)).toBe(true)
    expect(sender.canSend(1050)).toBe(false)
    expect(sender.canSend(1060, true)).toBe(true)
    expect(sender.canSend(1200)).toBe(false)
    expect(sender.canSend(1265)).toBe(true)
    sender.reset()
    expect(sender.canSend(1270)).toBe(true)
  })

  it("degrades gracefully to offline mode when Supabase is not configured", () => {
    const client = new MinigameRoomClient("pinball", { id: "u1", name: "Delilah", colour: "#f4d06f" })
    expect(client.getStatus()).toBe("idle")
    const status = client.join("ABCD")
    expect(["offline", "connecting"]).toContain(status)
    client.dispose()
    expect(client.getStatus()).toBe("idle")
  })
})

describe("Pinball multiplayer standings", () => {
  it("ranks by score desc, active players ahead on ties, then fewest balls used", () => {
    const entries: PinballStanding[] = [
      { id: "a", name: "Scott", colour: "#9ad1a6", score: 12000, ballNumber: 3, gameOver: true, multiball: false },
      { id: "b", name: "Duane", colour: "#7ec8e3", score: 24500, ballNumber: 2, gameOver: false, multiball: true },
      { id: "c", name: "Paula", colour: "#e8998d", score: 12000, ballNumber: 2, gameOver: false, multiball: false },
      { id: "d", name: "Jay", colour: "#f4d06f", score: 12000, ballNumber: 1, gameOver: false, multiball: false },
    ]
    const sorted = sortPinballStandings(entries)
    expect(sorted.map((e) => e.id)).toEqual(["b", "d", "c", "a"])
  })
})
