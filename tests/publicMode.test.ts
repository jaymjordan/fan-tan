import { describe, expect, it } from "vitest"
import {
  LANDMARK_STAMPS,
  MINIGAME_SPOT_PROMPTS,
  PASSPORT_SCARF_UNLOCKS,
  PASSPORT_STAMPS,
  PUBLIC_EMOTES,
  QUICK_JUMP_SPOTS,
  canAccessDecemberStory,
  checkNearbyLandmark,
  collectedLandmarkIds,
  collectedMinigameIds,
  emoteDefById,
  formatPassportBest,
  metNpcIds,
  minigamePromptForSpot,
  nextPassportUnlock,
  recordNpcMet,
  recordPassportStamp,
  totalPassportStamps,
  unlockedPassportScarves,
} from "../src/game/publicMode"
import { MINIGAME_SIGN_PLACEMENTS, createMinigameSigns } from "../src/world/minigameSigns"
import { zoneAt } from "../src/world/city"
import { characterHeightM } from "../src/content/characters"
import {
  PHONE_MAX_UNIQUE_REMOTE_GLBS,
  PublicPlayersManager,
  smoothRemotePose,
} from "../src/game/publicPlayers"
import { MultiplayerManager } from "../src/game/multiplayer"
import { createNameplate } from "../src/world/nameplate"
import * as THREE from "three"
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

    expect(
      shouldBroadcastPose({
        nowMs: 1010,
        lastSentMs: 1000,
        peerCount: 25,
        moving: false,
        wasMoving: false,
        yawDelta: 0,
        emote: "",
        seatChanged: false,
        force: true,
      }),
    ).toBe(true)
  })
})

describe("character height and nameplate synchronization", () => {
  it("resolves heights accurately for presets and custom base models", () => {
    expect(characterHeightM({ kind: "preset", presetId: "duane", baseModelId: "jamal" })).toBe(1.88)
    expect(characterHeightM({ kind: "preset", presetId: "jupiter", baseModelId: "rowan" })).toBe(0.95)
    expect(characterHeightM({ kind: "preset", presetId: "scott", baseModelId: "owen" })).toBe(1.8)
    expect(characterHeightM({ kind: "preset", presetId: "delilah", baseModelId: "hero" })).toBe(1.66)
    expect(characterHeightM({ kind: "custom", presetId: null, baseModelId: "hero" })).toBe(1.6)
    expect(characterHeightM({ kind: "custom", presetId: null, baseModelId: "jamal" })).toBe(1.88)
    expect(characterHeightM(null)).toBe(1.6)
  })

  it("positions nameplates above each character height and supports 18-char names", () => {
    const np = createNameplate("MaximilianVictoria", 1.88)
    expect(np.sprite.position.y).toBeCloseTo(2.16, 2)
    expect(np.tex.colorSpace).toBe(THREE.SRGBColorSpace)
    np.update("Jupiter", 0.95, true)
    expect(np.sprite.position.y).toBeCloseTo(1.23, 2)
    np.dispose()
  })

  it("does not expose or reuse local heroTemplate in remote player managers", () => {
    const scene = new THREE.Scene()
    const pub = new PublicPlayersManager(scene, () => {}, () => {})
    const mp = new MultiplayerManager(scene, () => {}, () => {})
    expect("setHeroTemplate" in pub).toBe(false)
    expect("setHeroTemplate" in mp).toBe(false)
    expect(typeof mp.forceSyncNow).toBe("function")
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
    expect(PASSPORT_STAMPS.length).toBe(10)
    expect(QUICK_JUMP_SPOTS.length).toBeGreaterThanOrEqual(8)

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

  it("provides uniform Play prompts and brass-and-lantern signs for all 10 minigames", () => {
    expect(Object.keys(MINIGAME_SPOT_PROMPTS).length).toBe(10)
    expect(MINIGAME_SIGN_PLACEMENTS.length).toBe(10)
    for (const stamp of PASSPORT_STAMPS) {
      const prompt = minigamePromptForSpot(stamp.spotId)
      expect(prompt).toMatch(/^Play /)
      expect(MINIGAME_SIGN_PLACEMENTS.some((s) => s.spotId === stamp.spotId)).toBe(true)
    }
    expect(minigamePromptForSpot("nonexistent_spot")).toBeNull()
    expect(formatPassportBest(PASSPORT_STAMPS[0], 5)).toBe("Best rating: 5 / 5")
    expect(formatPassportBest(PASSPORT_STAMPS[2], 12500)).toBe("High score: 12,500 pts")

    // Safe to construct in Node without DOM canvas
    const signs = createMinigameSigns()
    expect(signs.group.children.length).toBe(10)
    signs.update(1000, 0.5)
  })

  it("tracks landmarks, neighbours met, and zero-texture scarf reward unlocks", () => {
    const prog = defaultPublicProgress()
    expect(checkNearbyLandmark(prog, 999, 999)).toBeNull()

    const gate = checkNearbyLandmark(prog, 0, -2)
    expect(gate?.id).toBe("landmark:gate")
    expect(checkNearbyLandmark(prog, 0, -2)).toBeNull() // no duplicate stamp

    expect(recordNpcMet(prog, "june_lau")).toBe(true)
    expect(recordNpcMet(prog, "june_lau")).toBe(false)
    expect(recordNpcMet(prog, "walter_leung")).toBe(true)
    recordPassportStamp(prog, "ferry", 4)

    expect(LANDMARK_STAMPS.length).toBe(9)
    expect(collectedLandmarkIds(prog)).toEqual(["landmark:gate"])
    expect(metNpcIds(prog)).toEqual(["june_lau", "walter_leung"])
    expect(collectedMinigameIds(prog)).toEqual(["ferry"])
    expect(totalPassportStamps(prog.stamps)).toBe(4)

    expect(PASSPORT_SCARF_UNLOCKS.map((s) => s.requiredStamps)).toEqual([3, 6, 9, 12])
    expect(unlockedPassportScarves(2).length).toBe(0)
    expect(unlockedPassportScarves(4).map((s) => s.id)).toEqual(["copper"])
    expect(nextPassportUnlock(4)?.id).toBe("seafoam")
    expect(nextPassportUnlock(12)).toBeNull()
  })

  it("defines all 4 non-verbal cozy emotes", () => {
    expect(PUBLIC_EMOTES.map((e) => e.id)).toEqual(["wave", "cheer", "drink", "sit"])
    expect(emoteDefById("wave")?.toastSuffix).toBe("waves hello")
    expect(emoteDefById("drink")?.badgeText).toContain("Warm drink")
    expect(emoteDefById("unknown")).toBeUndefined()
  })

  it("reports accurate downtown Victoria neighbourhood names for minigame hubs", () => {
    expect(zoneAt(-115, 142).id).toBe("market_square")
    expect(zoneAt(116, 72).id).toBe("centennial")
    expect(zoneAt(-96, -10.5).id).toBe("fisgard_west")
    expect(zoneAt(-194.3, 920.4).id).toBe("harbour_ferry")
    expect(zoneAt(-32.2, -196.2).id).toBe("douglas_stop")
    // Smaller bus interior zone still wins inside Douglas Street stop
    expect(zoneAt(-24, -193).id).toBe("bus")
  })
})
