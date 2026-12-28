import { describe, expect, it } from "vitest"
import { CREW_ROLES, controlById, formatOrderLabel } from "../src/minigames/ferry/controls"
import {
  addLobbyPlayer,
  applyControl,
  canCastOff,
  createLobbyState,
  previewDebrief,
  resetLobbyState,
  seatVoyagePlayer,
  startVoyage,
} from "../src/minigames/ferry/voyage"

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

  it("prints the required target on every bridge order and routes multiplayer shouts to another panel", () => {
    const telegraph = controlById("engine-telegraph")!
    const helm = controlById("helm-trim")!
    const pump = controlById("bilge-pump")!
    const horn = controlById("harbour-horn")!
    expect(formatOrderLabel(telegraph, "Full")).toBe("SET ENGINE TELEGRAPH TO FULL")
    expect(formatOrderLabel(helm, "Starboard")).toBe("TRIM HELM TRIM TO STARBOARD")
    expect(formatOrderLabel(pump, "On")).toBe("TOGGLE BILGE PUMP ON")
    expect(formatOrderLabel(horn, "Ready")).toBe("PRESS HARBOUR HORN")

    const roles = Object.fromEntries(CREW_ROLES.map((role) => [role.name, role.department]))
    expect(roles["Helmsman"]).toBe("bridge")
    expect(roles["Lookout"]).toBe("bridge")
    expect(roles["Oiler"]).toBe("engine")
    expect(roles["Wiper"]).toBe("engine")
    expect(roles["Galley Hand"]).toBe("galley")
    expect(roles["Steward"]).toBe("galley")

    let lobby = createLobbyState("SALM", "First Mate")
    lobby = addLobbyPlayer(lobby, "Deckhand")
    expect(canCastOff(lobby, lobby.hostId)).toBe(true)
    expect(canCastOff(lobby, lobby.vipId)).toBe(true)
    expect(lobby.vipId).not.toBe(lobby.hostId)

    const crew = startVoyage(lobby, false)
    expect(crew.mode).toBe("crew")
    const live = crew.players.filter((player) => !player.standingBy)
    const used = live.flatMap((player) => player.panel)
    expect(live.every((player) => player.panel.length >= 5 && player.panel.length <= 6)).toBe(true)
    expect(new Set(used).size).toBe(used.length)
    expect(crew.orders.length).toBeGreaterThan(0)
    for (const order of crew.orders) {
      expect(order.label.toUpperCase()).toContain(order.controlName.toUpperCase())
      expect(order.ownerId).not.toBe(order.playerId)
      const owner = crew.players.find((player) => player.id === order.ownerId)
      expect(owner?.panel).toContain(order.controlId)
      if (order.target !== "Ready") expect(order.label.toUpperCase()).toContain(order.target.toUpperCase())
      const wrong = applyControl(crew, order.ownerId, order.controlId, order.target === "Full" ? "Stop" : "Nope")
      if (order.target !== "Ready") expect(wrong.ordersNailed).toBe(0)
      const hit = applyControl(crew, order.ownerId, order.controlId, order.target)
      expect(hit.ordersNailed).toBe(1)
    }

    const solo = startVoyage(createLobbyState("SOLO", "You"), true)
    expect(solo.mode).toBe("solo")
    const human = solo.players.find((player) => player.human)!
    expect(human.panel.length).toBeGreaterThanOrEqual(5)
    const own = solo.orders.find((order) => order.playerId === human.id)
    expect(own).toBeTruthy()
    expect(own?.ownerId).toBe(human.id)
    expect(own?.label.toUpperCase()).toContain(own?.controlName.toUpperCase() ?? "")
  })

  it("seats a player who joins after cast off without dropping the voyage", () => {
    const playing = startVoyage(createLobbyState("LATE", "First Mate"), true)
    expect(playing.phase).toBe("playing")
    expect(playing.players).toHaveLength(10)
    const seated = seatVoyagePlayer(playing, "Late Crew")
    expect(seated.phase).toBe("playing")
    expect(seated.players.filter((player) => player.human).map((player) => player.name)).toEqual(["First Mate", "Late Crew"])
    expect(seated.players).toHaveLength(10)
    const late = seated.players.find((player) => player.name === "Late Crew")
    expect(late?.panel.length).toBeGreaterThanOrEqual(5)
    expect(seated.code).toBe("LATE")
  })
})
