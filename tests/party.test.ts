import { describe, expect, it } from "vitest"
import { inviteCodeFromSearch, partyProgress, shareableInviteUrl, type PartyState, type RemotePose } from "../src/game/party"

const stops = ["gate", "fantan", "parliament", "causeway"] as const
const visit = (id: string) => ({ id, at: 1, method: "self" as const })

describe("shared family route", () => {
  it("shares a room locator without a private player token or preview override", () => {
    expect(inviteCodeFromSearch("?room=abcdefgh")).toBe("ABCDEFGH")
    expect(inviteCodeFromSearch("?room=not-a-code")).toBeNull()
    expect(shareableInviteUrl("http://192.168.1.20:8735/?day=26&debug=1", "ABCDEFGH"))
      .toBe("http://192.168.1.20:8735/?room=ABCDEFGH")
    expect(shareableInviteUrl("http://localhost:8735/", "ABCDEFGH")).toBeNull()
    expect(shareableInviteUrl("file:///tmp/lantern.html", "ABCDEFGH")).toBeNull()
  })

  it("waits for every current room member at each stop", () => {
    const state: PartyState = { code: "ABCDEFGH", members: [
      { id: "one", name: "Mina", visits: stops.map(visit) },
      { id: "two", name: "Cousin", visits: [visit("gate")] },
    ] }
    expect(partyProgress(state, stops)).toEqual({ counts: [2, 1, 1, 1], together: 1, finished: false })
    state.members[1].visits.push(visit("fantan"), visit("parliament"))
    expect(partyProgress(state, stops)).toEqual({ counts: [2, 2, 2, 1], together: 3, finished: false })
    state.members[1].visits.push(visit("causeway"))
    expect(partyProgress(state, stops)).toEqual({ counts: [2, 2, 2, 2], together: 4, finished: true })
  })

  it("includes a newly joined player and never completes an empty room", () => {
    const state: PartyState = { code: "ABCDEFGH", members: [] }
    expect(partyProgress(state, stops)).toEqual({ counts: [0, 0, 0, 0], together: 0, finished: false })
    state.members.push({ id: "one", name: "Mina", visits: stops.map(visit) })
    expect(partyProgress(state, stops).finished).toBe(true)
    state.members.push({ id: "two", name: "Cousin", visits: [] })
    expect(partyProgress(state, stops)).toEqual({ counts: [1, 1, 1, 1], together: 0, finished: false })
  })

  it("supports optional avatar summary on RemotePose", () => {
    const pose: RemotePose = {
      x: 1,
      y: 0,
      z: 2,
      yaw: 0,
      speed: 1.4,
      atSeat: false,
      map: "victoria",
      outfit: "casual",
      emote: "cheer:123",
      avatar: {
        kind: "preset",
        presetId: "jay",
        baseModelId: "leo",
        scarfColour: "#2f6d5a",
      },
    }
    expect(pose.avatar?.presetId).toBe("jay")
    expect(pose.avatar?.scarfColour).toBe("#2f6d5a")
  })
})
