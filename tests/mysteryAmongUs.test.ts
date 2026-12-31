import { describe, expect, it } from "vitest"
import {
  assignAmongUsRoles,
  checkAmongUsWinner,
  EMERGENCY_BELL_POS,
  formatQuickChat,
  nearestPlaceName,
  nextVentNode,
  SABOTAGE_FIX_STATION_ID,
  tallyMeetingVotes,
  TASK_STATIONS,
  TASKS_PER_TOWNSFOLK,
  VENT_NODES,
} from "../src/minigames/mysteryLogic"

describe("Fan Tan Mystery (Among Us style social deduction)", () => {
  it("assigns culprits and 4 unique tasks per townsfolk deterministically", () => {
    const ids6 = ["a", "b", "c", "d", "e", "f"]
    const res6 = assignAmongUsRoles(ids6, { seed: 42 })
    const culprits6 = ids6.filter((id) => res6.roles[id] === "culprit")
    const towns6 = ids6.filter((id) => res6.roles[id] === "townsfolk")
    expect(culprits6.length).toBe(1)
    expect(towns6.length).toBe(5)
    for (const id of culprits6) expect(res6.tasksByPlayer[id]).toEqual([])
    for (const id of towns6) {
      expect(res6.tasksByPlayer[id].length).toBe(TASKS_PER_TOWNSFOLK)
      expect(new Set(res6.tasksByPlayer[id]).size).toBe(TASKS_PER_TOWNSFOLK)
    }

    // 7+ suspects default to 2 culprits
    const ids8 = ["a", "b", "c", "d", "e", "f", "g", "h"]
    const res8 = assignAmongUsRoles(ids8, { seed: 99 })
    expect(ids8.filter((id) => res8.roles[id] === "culprit").length).toBe(2)

    // Forced solo role works cleanly
    const forced = assignAmongUsRoles(ids6, { seed: 7, forcedSelfId: "a", forcedSelfRole: "culprit" })
    expect(forced.roles.a).toBe("culprit")
    expect(forced.tasksByPlayer.a).toEqual([])
  })

  it("tallies meeting votes with plurality ejection, ties, and skip rules", () => {
    const living = ["a", "b", "c", "d", "e"]

    // Clear plurality ejects c
    const ejected = tallyMeetingVotes(living, { a: "c", b: "c", d: "skip", e: "b" })
    expect(ejected.ejectedId).toBe("c")
    expect(ejected.tied).toBe(false)
    expect(ejected.skipped).toBe(false)

    // Tie between a and b ejects nobody
    const tied = tallyMeetingVotes(living, { a: "b", b: "a", c: "b", d: "a" })
    expect(tied.ejectedId).toBeNull()
    expect(tied.tied).toBe(true)

    // Skip plurality ejects nobody
    const skipped = tallyMeetingVotes(living, { a: "skip", b: "skip", c: "d" })
    expect(skipped.ejectedId).toBeNull()
    expect(skipped.skipped).toBe(true)

    // Dead voters are ignored
    const ignoreDead = tallyMeetingVotes(["a", "b", "c"], { a: "b", z: "a", y: "a" })
    expect(ignoreDead.ejectedId).toBe("b")
  })

  it("evaluates all 4 win conditions correctly", () => {
    expect(
      checkAmongUsWinner(
        [
          { id: "a", role: "townsfolk", alive: true },
          { id: "b", role: "townsfolk", alive: true },
          { id: "c", role: "culprit", alive: true },
        ],
        2,
        8,
        120,
      ),
    ).toBeNull()

    // Culprit eliminated -> townsfolk win
    expect(
      checkAmongUsWinner(
        [
          { id: "a", role: "townsfolk", alive: true },
          { id: "c", role: "culprit", alive: false },
        ],
        1,
        8,
        90,
      )?.winner,
    ).toBe("townsfolk")

    // Tasks 100% complete -> townsfolk win
    expect(
      checkAmongUsWinner(
        [
          { id: "a", role: "townsfolk", alive: true },
          { id: "b", role: "townsfolk", alive: true },
          { id: "c", role: "culprit", alive: true },
        ],
        8,
        8,
        90,
      )?.winner,
    ).toBe("townsfolk")

    // Culprits >= townsfolk -> culprit win
    expect(
      checkAmongUsWinner(
        [
          { id: "a", role: "townsfolk", alive: true },
          { id: "b", role: "townsfolk", alive: false },
          { id: "c", role: "culprit", alive: true },
        ],
        2,
        8,
        90,
      )?.winner,
    ).toBe("culprit")

    // Timer expired -> townsfolk outlast the night
    expect(
      checkAmongUsWinner(
        [
          { id: "a", role: "townsfolk", alive: true },
          { id: "b", role: "townsfolk", alive: true },
          { id: "c", role: "culprit", alive: true },
        ],
        2,
        8,
        0,
      )?.winner,
    ).toBe("townsfolk")
  })

  it("cycles through all 4 secret alley shortcuts and formats quick-chat callouts", () => {
    expect(TASK_STATIONS.some((s) => s.id === SABOTAGE_FIX_STATION_ID)).toBe(true)
    let cur = VENT_NODES[0].id
    const visited = new Set<string>()
    for (let i = 0; i < VENT_NODES.length; i++) {
      visited.add(cur)
      cur = nextVentNode(cur)!.id
    }
    expect(visited.size).toBe(4)
    expect(cur).toBe(VENT_NODES[0].id)
    expect(nearestPlaceName(EMERGENCY_BELL_POS.x, EMERGENCY_BELL_POS.y)).toBe("Lantern Bell")
    expect(formatQuickChat("saw_sus", "Arthur", "Tea House")).toBe("I saw Arthur near Tea House.")
    expect(formatQuickChat("skip")).toBe("Not enough proof yet. Skip vote.")
  })
})
