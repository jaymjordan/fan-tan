import { describe, expect, it } from "vitest"
import {
  PASSPORT_STAMPS,
  QUICK_JUMP_SPOTS,
  canAccessDecemberStory,
  recordPassportStamp,
} from "../src/game/publicMode"
import {
  PHONE_MAX_UNIQUE_REMOTE_GLBS,
  smoothRemotePose,
} from "../src/game/publicPlayers"
import {
  broadcastIntervalMs,
  realtimeChannelName,
  shouldBroadcastPose,
} from "../src/supabase/realtime"
import { defaultPublicProgress, normalizePublicProgress } from "../src/supabase/storage"

describe("private December story gate", () => {
  it("keeps the December story hidden from regular public visitors", () => {
    expect(
      canAccessDecemberStory({
        search: "",
        accountStoryAccess: false,
        configuredStoryToken: "lantern-secret-2026",
      }),
    ).toBe(false)

    expect(
      canAccessDecemberStory({
        search: "?story=wrong-token",
        accountStoryAccess: false,
        configuredStoryToken: "lantern-secret-2026",
      }),
    ).toBe(false)
  })

  it("opens the December story for her account or matching private link", () => {
    expect(
      canAccessDecemberStory({
        search: "",
        accountStoryAccess: true,
        configuredStoryToken: "",
      }),
    ).toBe(true)

    expect(
      canAccessDecemberStory({
        search: "?story=lantern-secret-2026",
        accountStoryAccess: false,
        configuredStoryToken: "lantern-secret-2026",
      }),
    ).toBe(true)

    expect(
      canAccessDecemberStory({
        search: "?day=24",
        accountStoryAccess: false,
        configuredStoryToken: "",
      }),
    ).toBe(true)
  })
})

describe("Supabase Realtime rate limiting and channel scoping", () => {
  it("scopes outdoor zones together and isolates interior rooms", () => {
    expect(realtimeChannelName("chinatown")).toBe("public:victoria:outdoor")
    expect(realtimeChannelName("victoria")).toBe("public:victoria:outdoor")
    expect(realtimeChannelName("claremont")).toBe("public:victoria:room:claremont")
    expect(realtimeChannelName("village")).toBe("public:victoria:room:village")
    expect(realtimeChannelName("studio")).toBe("public:victoria:room:studio")
  })

  it("scales broadcast interval down as player count rises", () => {
    expect(broadcastIntervalMs(1)).toBe(250)
    expect(broadcastIntervalMs(14)).toBe(250)
    expect(broadcastIntervalMs(15)).toBe(400)
    expect(broadcastIntervalMs(29)).toBe(400)
    expect(broadcastIntervalMs(30)).toBe(500)
  })

  it("suppresses stationary spam while sending stop packets and emotes immediately", () => {
    expect(
      shouldBroadcastPose({
        nowMs: 1000,
        lastSentMs: 900,
        peerCount: 4,
        moving: true,
        wasMoving: true,
        yawDelta: 0,
        emote: "",
        seatChanged: false,
      }),
    ).toBe(false)

    expect(
      shouldBroadcastPose({
        nowMs: 1200,
        lastSentMs: 900,
        peerCount: 4,
        moving: true,
        wasMoving: true,
        yawDelta: 0,
        emote: "",
        seatChanged: false,
      }),
    ).toBe(true)

    // One settled packet when stopping, then silent while standing still
    expect(
      shouldBroadcastPose({
        nowMs: 1000,
        lastSentMs: 950,
        peerCount: 4,
        moving: false,
        wasMoving: true,
        yawDelta: 0,
        emote: "",
        seatChanged: false,
      }),
    ).toBe(true)

    expect(
      shouldBroadcastPose({
        nowMs: 5000,
        lastSentMs: 1000,
        peerCount: 4,
        moving: false,
        wasMoving: false,
        yawDelta: 0,
        emote: "",
        seatChanged: false,
      }),
    ).toBe(false)

    expect(
      shouldBroadcastPose({
        nowMs: 1010,
        lastSentMs: 1000,
        peerCount: 25,
        moving: false,
        wasMoving: false,
        yawDelta: 0,
        emote: "wave:123",
        seatChanged: false,
      }),
    ).toBe(true)
  })
})

describe("remote player smoothing, phone caps, and Victoria Passport", () => {
  it("smooths positions with clamped dead-reckoning and shortest-angle yaw", () => {
    const out = smoothRemotePose({
      curX: 0,
      curY: 0,
      curZ: 0,
      curYaw: Math.PI - 0.1,
      targetX: 2,
      targetY: 0,
      targetZ: 0,
      targetYaw: -Math.PI + 0.1,
      vx: 10,
      vz: 0,
      ageMs: 2000, // clamped to 180 ms -> goalX = 2 + 1.8 = 3.8
      dt: 0.05,
    })
    expect(out.x).toBeGreaterThan(1.0)
    expect(out.x).toBeLessThan(3.8)
    // Shortest angle from PI - 0.1 toward -PI + 0.1 moves positively across PI
    expect(out.yaw).toBeGreaterThan(Math.PI - 0.1)
    expect(PHONE_MAX_UNIQUE_REMOTE_GLBS).toBe(6)
  })

  it("tracks Victoria Passport stamps and personal bests", () => {
    expect(PASSPORT_STAMPS.length).toBe(7)
    expect(QUICK_JUMP_SPOTS.length).toBeGreaterThanOrEqual(5)

    const prog = defaultPublicProgress()
    const first = recordPassportStamp(prog, "pinball", 12500)
    expect(first).toEqual({ addedStamp: true, newBest: true })
    expect(recordPassportStamp(prog, "pinball", 9000)).toEqual({ addedStamp: false, newBest: false })
    expect(recordPassportStamp(prog, "pinball", 18400)).toEqual({ addedStamp: false, newBest: true })
    expect(prog.bestScores.pinball).toBe(18400)

    // Bus race is lower-is-better (seconds)
    expect(recordPassportStamp(prog, "bus-race", 48.2)).toEqual({ addedStamp: true, newBest: true })
    expect(recordPassportStamp(prog, "bus-race", 52.0)).toEqual({ addedStamp: false, newBest: false })
    expect(recordPassportStamp(prog, "bus-race", 41.6)).toEqual({ addedStamp: false, newBest: true })
    expect(prog.bestScores["bus-race"]).toBe(41.6)

    const normalized = normalizePublicProgress({ stamps: ["pinball", "pinball", "ferry"], bestScores: { pinball: 18400 } })
    expect(normalized.stamps).toEqual(["pinball", "ferry"])
    expect(normalized.bestScores.pinball).toBe(18400)
  })
})
