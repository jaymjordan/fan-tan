import { beforeEach, describe, expect, it, vi } from "vitest"
import {
  ALL_PLAYED_KEEPSAKE_ID,
  ARCADE_GAMES,
  ARCADE_STORAGE_KEY,
  formatArcadeBest,
  loadArcadeProgress,
  milestoneReached,
  recordArcadeResult,
} from "../src/game/arcade"

describe("story arcade keepsakes", () => {
  const data = new Map<string, string>()

  beforeEach(() => {
    data.clear()
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        data.set(key, value)
      },
    })
  })

  it("lists all seven Victoria minigames", () => {
    expect(ARCADE_GAMES).toHaveLength(7)
    expect(ARCADE_GAMES.map((game) => game.id)).toEqual([
      "ferry",
      "bus-race",
      "pinball",
      "heritage-lift",
      "butter-stacker",
      "trivia",
      "mystery",
    ])
  })

  it("hydrates legacy minigame best scores", () => {
    data.set("lantern-days-bus-race-v1", "68.40")
    data.set("lantern-days-pinball-v1", JSON.stringify({ dragon_alley: 1200, route_30: 5400 }))
    data.set("lantern-days-heritage-lift-v1", JSON.stringify({ bestScore: 880 }))
    data.set("lantern-days-butter-stacker-v1", JSON.stringify({ bestPieces: 6 }))
    data.set("lantern-days-ydkv-v1", "3200")
    data.set("lantern-days-mystery-streak", "2")
    const progress = loadArcadeProgress()
    expect(progress.best["bus-race"]).toBe(68.4)
    expect(progress.best.pinball).toBe(5400)
    expect(progress.best["heritage-lift"]).toBe(880)
    expect(progress.best["butter-stacker"]).toBe(6)
    expect(progress.best.trivia).toBe(3200)
    expect(progress.best.mystery).toBe(2)
  })

  it("records plays, wins, and keeps lower bus times as better", () => {
    recordArcadeResult("bus-race", { score: 80, won: false })
    const second = recordArcadeResult("bus-race", { score: 70, won: true })
    expect(second.progress.plays["bus-race"]).toBe(2)
    expect(second.progress.wins["bus-race"]).toBe(1)
    expect(second.progress.best["bus-race"]).toBe(70)
    expect(second.newKeepsakes.map((item) => item.keepsakeId)).toContain("keepsake-bus-race")
  })

  it("awards a keepsake once when a milestone is reached", () => {
    expect(milestoneReached("butter-stacker", { score: 8, won: true }, 8)).toBe(true)
    const first = recordArcadeResult("butter-stacker", { score: 8, won: true })
    expect(first.newKeepsakes).toHaveLength(1)
    const again = recordArcadeResult("butter-stacker", { score: 9, won: true })
    expect(again.newKeepsakes).toHaveLength(0)
    expect(again.progress.keepsakes).toContain("keepsake-butter-stacker")
  })

  it("earns the December Arcade Card after every game has been played", () => {
    for (const game of ARCADE_GAMES) {
      recordArcadeResult(game.id, { score: 1, won: false })
    }
    const progress = loadArcadeProgress()
    expect(progress.keepsakes).toContain(ALL_PLAYED_KEEPSAKE_ID)
    expect(data.get(ARCADE_STORAGE_KEY)).toBeTruthy()
  })

  it("formats empty and numeric best scores", () => {
    const bus = ARCADE_GAMES.find((game) => game.id === "bus-race")!
    expect(formatArcadeBest(bus, undefined)).toBe("No score yet")
    expect(formatArcadeBest(bus, 71.2)).toBe("71.2 s")
  })
})
