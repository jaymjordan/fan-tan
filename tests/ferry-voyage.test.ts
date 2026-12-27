import { describe, expect, it } from "vitest"
import { addLobbyPlayer, createLobbyState, previewDebrief, resetLobbyState, startVoyage } from "../src/minigames/ferry/voyage"

describe("Salish Crossing lobby reset", () => {
  it("returns a finished voyage to the same lobby crew without looping debrief stats", () => {
    let lobby = createLobbyState("EVND", "First Mate")
    lobby = addLobbyPlayer(lobby, "Deckhand")
    const playing = startVoyage(lobby, false)
    const debrief = {
      ...playing,
      phase: "debrief" as const,
      score: 2400,
      ordersNailed: 18,
      hull: 82,
      comfort: 77,
    }
    debrief.players[0].score = 900
    debrief.players[0].hits = 9

    const reset = resetLobbyState(debrief)
    expect(reset.phase).toBe("lobby")
    expect(reset.code).toBe("EVND")
    expect(reset.hostId).toBe(debrief.hostId)
    expect(reset.players.map((player) => player.id)).toEqual(["host", "p2"])
    expect(reset.players.every((player) => player.human && player.score === 0 && player.hits === 0)).toBe(true)
    expect(reset.orders).toEqual([])
    expect(reset.score).toBe(0)
    expect(reset.hull).toBe(100)
    expect(reset.awards).toEqual([])
    expect(reset.callout).toBe("WHEELHOUSE LOBBY")

    const again = startVoyage(reset, false)
    expect(again.phase).toBe("playing")
    expect(again.mode).toBe("crew")
    expect(again.ordersNailed).toBe(0)
    expect(again.players.filter((player) => player.human).map((player) => player.name)).toEqual(["First Mate", "Deckhand"])
  })

  it("lets Solo Practice sail again from a clean lobby", () => {
    const debrief = previewDebrief(createLobbyState("SOLO", "You"))
    expect(debrief.phase).toBe("debrief")
    expect(debrief.players.some((player) => player.human === false)).toBe(true)
    const reset = resetLobbyState(debrief)
    expect(reset.phase).toBe("lobby")
    expect(reset.code).toBe("SOLO")
    expect(reset.players).toHaveLength(1)
    expect(reset.players[0]?.human).toBe(true)
    const restarted = startVoyage(reset, true)
    expect(restarted.phase).toBe("playing")
    expect(restarted.mode).toBe("solo")
    expect(restarted.players).toHaveLength(10)
  })
})
