// @ts-expect-error node:fs used in Vitest only
import fs from "node:fs"
// @ts-expect-error node:path used in Vitest only
import path from "node:path"
import { afterEach, describe, expect, it, vi } from "vitest"
import { createParty, inviteCodeFromSearch, partyProgress, shareableInviteUrl, type PartyState, type RemotePose } from "../src/game/party"

afterEach(() => {
  vi.unstubAllGlobals()
})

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

  it("supports optional name and avatar summary on RemotePose", () => {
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
      name: "Jay",
      avatar: {
        kind: "preset",
        presetId: "jay",
        baseModelId: "leo",
        scarfColour: "#2f6d5a",
      },
    }
    expect(pose.name).toBe("Jay")
    expect(pose.avatar?.presetId).toBe("jay")
    expect(pose.avatar?.scarfColour).toBe("#2f6d5a")
  })

  it("explains missing VITE_PARTY_ORIGIN when /api/party/create returns an HTML 404", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("<!doctype html><title>404</title>", { status: 404 })),
    )
    await expect(createParty("Jay")).rejects.toThrow("VITE_PARTY_ORIGIN")
  })

  it("routes ferry multiplayer through partyApiUrl instead of hardcoded /api/party/ferry", () => {
    // @ts-expect-error process used in Vitest only
    const src = fs.readFileSync(path.resolve(process.cwd(), "src/minigames/salishCrossing.ts"), "utf8")
    expect(src).toContain("partyApiUrl(")
    expect(src).not.toContain('"/api/party/ferry')
    expect(src).not.toContain("`/api/party/ferry")
  })

  it("asks the party server to reset the ferry room on Sail Again", () => {
    // @ts-expect-error process used in Vitest only
    const src = fs.readFileSync(path.resolve(process.cwd(), "src/minigames/salishCrossing.ts"), "utf8")
    expect(src).toContain('action: "again"')
    expect(src).toContain("resetLobbyState(")
    expect(src).toContain("Waiting for the bridge to cast off.")
    expect(src).toContain("Waiting for the bridge to sail again.")
    expect(src).not.toContain("window.prompt")
    expect(src).toContain("Waking party server...")
    expect(src).toContain("Board the Ferry")
    expect(src).toContain("Copy Invite Link")
    expect(src).toContain("Join with Room Code")
    expect(src).toContain('action: "resume"')
  })
})
