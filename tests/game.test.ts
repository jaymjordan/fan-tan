import { describe, expect, it } from "vitest"
import { finalReveal } from "../src/content/config"
import { DAYS } from "../src/content/days"
import {
  adventYear,
  calendarBanner,
  isDoorUnlocked,
  isTodayDoor,
  readOverride,
  unlockedThrough,
  weekdayFor,
} from "../src/game/calendar"
import {
  apply,
  currentLead,
  enterDay,
  newGame,
  questViews,
  scriptFor,
} from "../src/game/logic"
import { pumpQueue } from "../src/game/runner"
import type { Action, Save } from "../src/content/types"

function pump(save: Save, actions: Action[], choiceIndex = 0): void {
  const queue = [...actions]
  while (queue.length) {
    const outcome = pumpQueue(
      save,
      queue,
      {
        onSay: () => {},
        onChoice: (_prompt, options) => {
          const sleep = options.findIndex((option) => option.label === "Sleep")
          const selected = sleep >= 0 ? sleep : Math.min(choiceIndex, options.length - 1)
          queue.unshift(...options[selected].actions)
        },
        onEnded: () => {},
      },
      400,
    )
    if (outcome === "ended" || outcome === "done") return
  }
}

function play(save: Save, day: number, choiceIndex = 0): void {
  pump(save, enterDay(save, day), choiceIndex)
  const def = DAYS.find((item) => item.id === day)!
  for (const id of def.golden ?? []) {
    pump(save, scriptFor(id), choiceIndex)
    if (!save.pos) throw new Error(`${id} cleared the player`)
  }
}

describe("calendar", () => {
  const dec5 = new Date(2026, 11, 5)
  const dec1 = new Date(2026, 11, 1)
  const dec24 = new Date(2026, 11, 24)
  const dec31 = new Date(2026, 11, 31)
  const jan = new Date(2027, 0, 3)
  const nov = new Date(2026, 10, 30)

  it("unlocks through today's December date and catches up after", () => {
    expect(unlockedThrough(dec5)).toBe(5)
    expect(unlockedThrough(dec1)).toBe(1)
    expect(unlockedThrough(dec24)).toBe(24)
    expect(unlockedThrough(dec31)).toBe(24)
    expect(unlockedThrough(jan)).toBe(24)
    expect(unlockedThrough(nov)).toBe(24)
    expect(isDoorUnlocked(5, dec5)).toBe(true)
    expect(isDoorUnlocked(6, dec5)).toBe(false)
    expect(isTodayDoor(5, dec5)).toBe(true)
    expect(isTodayDoor(4, dec5)).toBe(false)
  })

  it("lets a hidden override pretend", () => {
    expect(unlockedThrough(dec5, { mode: "all" })).toBe(24)
    expect(unlockedThrough(dec5, readOverride("?unlock=all"))).toBe(24)
    expect(unlockedThrough(dec5, readOverride("?day=3"))).toBe(3)
    expect(unlockedThrough(dec5, readOverride("?day=0"))).toBe(0)
    expect(unlockedThrough(dec5, readOverride("?day=99"))).toBe(24)
    expect(isTodayDoor(3, dec5, readOverride("?day=3"))).toBe(true)
    expect(calendarBanner(dec5, readOverride("?day=3"))).toMatch(/December 3/)
    expect(adventYear(dec5)).toBe(2026)
    expect(adventYear(jan)).toBe(2026)
    expect(weekdayFor(1, 2026)).toBe("Tuesday")
  })
})

describe("december 1 to 24", () => {
  it("finishes each chapter through its alternate choices", () => {
    for (const choiceIndex of [1, 2]) {
      for (const day of DAYS) {
        const save = newGame("Mina", "Biscuit")
        play(save, day.id, choiceIndex)
        expect(save.completedDays, `Day ${day.id} option ${choiceIndex + 1}`).toContain(day.id)
      }
    }
  })

  it("finishes the full month when alternate choices carry forward", () => {
    for (const choiceIndex of [1, 2]) {
      const save = newGame("Mina", "Biscuit")
      for (const day of DAYS) play(save, day.id, choiceIndex)
      expect(save.completedDays, `Month with option ${choiceIndex + 1}`).toEqual(DAYS.map((day) => day.id))
      expect(save.objectives["song.later"]).toBe(true)
    }
  })

  it("plays each day to sleep, keeps clues, and does not repeat the gift line", () => {
    const save = newGame("Mina", "Biscuit")
    expect(finalReveal.length).toBeGreaterThan(10)
    for (const day of DAYS) {
      expect(day.teaser.includes(finalReveal)).toBe(false)
      expect(day.title.includes(finalReveal)).toBe(false)
    }
    expect(DAYS.filter((day) => day.playable).map((day) => day.id)).toEqual(Array.from({ length: 24 }, (_, i) => i + 1))

    play(save, 1)
    expect(save.outfits).toContain("floral")
    expect(save.completedDays).toEqual([1])
    expect(save.clues).toEqual(["lyric"])
    expect(save.objectives["d1.sleep"]).toBe(true)
    expect(save.objectives["d1s.pet"]).toBe(true)
    expect(save.energy).toBe(100)
    expect(currentLead(save)).toMatch(/wrapped/i)

    play(save, 2)
    expect(save.outfits).toContain("stage")
    expect(save.completedDays).toEqual([1, 2])
    expect(save.clues).toContain("program")
    expect(save.posters).toContain("green")
    expect(save.objectives["d2.library"]).toBe(true)

    play(save, 3)
    expect(save.outfits).toContain("dance")
    expect(save.completedDays).toEqual([1, 2, 3])
    expect(save.clues).toEqual(["lyric", "program", "note"])
    expect(save.posters).toContain("pink")
    expect(save.objectives["song.c1"]).toBe(true)
    expect(save.objectives["song.c2"]).toBe(true)
    expect(save.objectives["song.c3"]).toBe(true)
    expect(save.objectives["song.later"]).toBeUndefined()
    expect(save.objectives["d3s.sam"]).toBe(true)
    expect(save.money).toBe(42 + 8 * 3)
    const mystery = questViews(save).find((quest) => quest.id === "song")
    expect(mystery?.done).toBe(false)
    expect(mystery?.objectives.find((item) => item.id === "later")?.done).toBe(false)

    play(save, 4)
    expect(save.completedDays).toEqual([1, 2, 3, 4])
    expect(save.objectives["d4.bus"]).toBe(true)
    expect(save.objectives["d4.barre"]).toBe(true)
    expect(save.objectives["d4.mirror"]).toBe(true)
    expect(save.objectives["d4.home"]).toBe(true)
    expect(save.objectives["d4.sleep"]).toBe(true)
    expect(save.journal.some((entry) => entry.title === "After barre")).toBe(true)
    expect(save.money).toBe(42 + 8 * 4)

    play(save, 5)
    expect(save.completedDays).toEqual([1, 2, 3, 4, 5])
    for (const id of ["bus", "coats", "pretzel", "home", "sleep"]) expect(save.objectives[`d5.${id}`]).toBe(true)
    expect(save.journal.some((entry) => entry.title === "A coat in the window")).toBe(true)
    expect(save.money).toBe(42 + 8 * 5 - 5)

    play(save, 6)
    expect(save.completedDays).toEqual([1, 2, 3, 4, 5, 6])
    for (const id of ["bus", "rehearse", "light", "home", "sleep"]) expect(save.objectives[`d6.${id}`]).toBe(true)
    expect(save.journal.some((entry) => entry.title === "The held beat")).toBe(true)

    play(save, 7)
    expect(save.completedDays).toEqual([1, 2, 3, 4, 5, 6, 7])
    for (const id of ["bus", "food", "window", "home", "sleep"]) expect(save.objectives[`d7.${id}`]).toBe(true)
    expect(save.journal.some((entry) => entry.title === "Uptown window")).toBe(true)

    play(save, 8)
    expect(save.completedDays).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    for (const id of ["lesson", "piano", "lamp", "home", "sleep"]) expect(save.objectives[`d8.${id}`]).toBe(true)
    expect(save.journal.some((entry) => entry.title === "A note in the alley")).toBe(true)

    play(save, 9)
    expect(save.completedDays).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
    for (const id of ["bus", "rack", "tag", "home", "sleep"]) expect(save.objectives[`d9.${id}`]).toBe(true)
    expect(save.outfits).toContain("wool")

    play(save, 10)
    expect(save.completedDays).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    for (const id of ["bus", "assembly", "program", "home", "sleep"]) expect(save.objectives[`d10.${id}`]).toBe(true)

    play(save, 11)
    expect(save.completedDays).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
    for (const id of ["alley", "window", "gate", "home", "sleep"]) expect(save.objectives[`d11.${id}`]).toBe(true)
    expect(save.journal.some((entry) => entry.title === "Fan Tan, evening")).toBe(true)

    play(save, 12)
    expect(save.completedDays).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
    for (const id of ["bus", "warmup", "variation", "home", "sleep"]) expect(save.objectives[`d12.${id}`]).toBe(true)

    play(save, 13)
    expect(save.completedDays).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13])
    for (const id of ["bus", "mirror", "piano", "home", "sleep"]) expect(save.objectives[`d13.${id}`]).toBe(true)
    expect(save.clues).toContain("mirror")
    expect(save.objectives["song.c4"]).toBe(true)
    expect(questViews(save).find((quest) => quest.id === "song")?.done).toBe(false)

    play(save, 14)
    expect(save.completedDays).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14])
    for (const id of ["miss", "bus", "shelter", "home", "sleep"]) expect(save.objectives[`d14.${id}`]).toBe(true)

    play(save, 15)
    expect(save.completedDays).toEqual(Array.from({ length: 15 }, (_, i) => i + 1))
    for (const id of ["bus", "page", "alvarez", "home", "sleep"]) expect(save.objectives[`d15.${id}`]).toBe(true)
    expect(save.clues).toContain("bridge")
    expect(save.objectives["song.c5"]).toBe(true)

    play(save, 16)
    expect(save.completedDays).toEqual(Array.from({ length: 16 }, (_, i) => i + 1))
    for (const id of ["bus", "jacket", "bench", "home", "sleep"]) expect(save.objectives[`d16.${id}`]).toBe(true)

    play(save, 17)
    expect(save.completedDays).toEqual(Array.from({ length: 17 }, (_, i) => i + 1))
    for (const id of ["bus", "sam", "light", "home", "sleep"]) expect(save.objectives[`d17.${id}`]).toBe(true)
    expect(questViews(save).find((quest) => quest.id === "song")?.done).toBe(false)

    play(save, 18)
    expect(save.completedDays).toEqual(Array.from({ length: 18 }, (_, i) => i + 1))
    for (const id of ["stairs", "home", "line", "sleep"]) expect(save.objectives[`d18.${id}`]).toBe(true)
    expect(save.clues).toContain("lastline")
    expect(save.objectives["song.c6"]).toBe(true)

    play(save, 19)
    expect(save.completedDays).toEqual(Array.from({ length: 19 }, (_, i) => i + 1))
    for (const id of ["lesson", "piano", "home", "sleep"]) expect(save.objectives[`d19.${id}`]).toBe(true)

    play(save, 20)
    expect(save.completedDays).toEqual(Array.from({ length: 20 }, (_, i) => i + 1))
    for (const id of ["folder", "blue", "green", "pink", "dog", "sleep"]) expect(save.objectives[`d20.${id}`]).toBe(true)
    expect(save.posterSlots).toEqual(["blue", "green", "pink"])

    play(save, 21)
    expect(save.completedDays).toEqual(Array.from({ length: 21 }, (_, i) => i + 1))
    for (const id of ["bus", "tag", "ren", "home", "sleep"]) expect(save.objectives[`d21.${id}`]).toBe(true)
    expect(save.clues).toContain("hem")
    expect(save.objectives["song.c7"]).toBe(true)

    play(save, 22)
    expect(save.completedDays).toEqual(Array.from({ length: 22 }, (_, i) => i + 1))
    for (const id of ["bus", "ren", "piano", "home", "sleep"]) expect(save.objectives[`d22.${id}`]).toBe(true)

    play(save, 23)
    expect(save.completedDays).toEqual(Array.from({ length: 23 }, (_, i) => i + 1))
    for (const id of ["bus", "sam", "ren", "light", "home", "sleep"]) expect(save.objectives[`d23.${id}`]).toBe(true)

    play(save, 24)
    expect(save.completedDays).toEqual(Array.from({ length: 24 }, (_, i) => i + 1))
    for (const id of ["bus", "ren", "light", "song", "home", "sleep"]) expect(save.objectives[`d24.${id}`]).toBe(true)
    expect(save.objectives["song.later"]).toBe(true)
  })

  it("will not let December 1 end before the lamp", () => {
    const save = newGame("", "Biscuit")
    pump(save, enterDay(save, 1))
    pump(save, scriptFor("apt_bed"))
    expect(save.completedDays).toEqual([])
    expect(save.playerName).toBe("")
  })

  it("keeps the Christmas Eve performance behind Ren and the work light", () => {
    const save = newGame("Mina", "Biscuit")
    pump(save, enterDay(save, 24))
    pump(save, scriptFor("pace_piano"))
    expect(save.objectives["d24.song"]).toBeUndefined()
    pump(save, scriptFor("pace_exit"))
    expect(save.flags["d24.left"]).toBeUndefined()
    pump(save, scriptFor("pace_ren24"))
    pump(save, scriptFor("pace_light"))
    pump(save, scriptFor("pace_piano"))
    expect(save.objectives["d24.song"]).toBe(true)
    expect(save.journal.filter((entry) => entry.title === "The Lantern Song")).toHaveLength(1)
    pump(save, scriptFor("pace_piano"))
    expect(save.journal.filter((entry) => entry.title === "The Lantern Song")).toHaveLength(1)
  })

  it("does not let December 4 end before ballet and the return trip", () => {
    const save = newGame("Mina", "Biscuit")
    pump(save, enterDay(save, 4))
    pump(save, scriptFor("apt_bed"))
    expect(save.completedDays).toEqual([])
    pump(save, scriptFor("ballet_mirror"))
    expect(save.objectives["d4.mirror"]).toBeUndefined()
    pump(save, scriptFor("ballet_exit"))
    expect(save.pos?.map).toBe("apartment")
  })

  it("keeps the Mayfair trip open until its stops and return ride are done", () => {
    const save = newGame("Mina", "Biscuit")
    pump(save, enterDay(save, 5))
    pump(save, scriptFor("apt_bed"))
    expect(save.completedDays).toEqual([])
    pump(save, scriptFor("mayfair_pretzel"))
    expect(save.objectives["d5.pretzel"]).toBeUndefined()
    pump(save, scriptFor("mayfair_exit"))
    expect(save.pos?.map).toBe("apartment")
  })

  it("finishes the Mayfair outing without requiring a purchase", () => {
    const save = newGame("Mina", "Biscuit")
    save.money = 0
    play(save, 5)
    expect(save.completedDays).toEqual([5])
    expect(save.objectives["d5.pretzel"]).toBe(true)
    expect(save.money).toBe(8)
  })

  it("keeps the second rehearsal open until the song and light are heard", () => {
    const save = newGame("Mina", "Biscuit")
    pump(save, enterDay(save, 6))
    pump(save, scriptFor("pace_light"))
    expect(save.objectives["d6.light"]).toBeUndefined()
    pump(save, scriptFor("pace_exit"))
    expect(save.pos?.map).toBe("apartment")
    pump(save, scriptFor("apt_bed"))
    expect(save.completedDays).toEqual([])
  })

  it("does not close the Uptown outing before the window and ride home", () => {
    const save = newGame("Mina", "Biscuit")
    pump(save, enterDay(save, 7))
    pump(save, scriptFor("uptown_window"))
    expect(save.objectives["d7.window"]).toBeUndefined()
    pump(save, scriptFor("uptown_exit"))
    expect(save.pos?.map).toBe("apartment")
    pump(save, scriptFor("apt_bed"))
    expect(save.completedDays).toEqual([])
  })

  it("keeps the second voice lesson in order", () => {
    const save = newGame("Mina", "Biscuit")
    pump(save, enterDay(save, 8))
    pump(save, scriptFor("studio_piano"))
    pump(save, scriptFor("chin_lamp"))
    expect(save.objectives["d8.piano"]).toBeUndefined()
    expect(save.objectives["d8.lamp"]).toBeUndefined()
    pump(save, scriptFor("studio_exit"))
    expect(save.pos?.map).toBe("apartment")
    pump(save, scriptFor("apt_bed"))
    expect(save.completedDays).toEqual([])
  })

  it("lets players return from optional places on another day", () => {
    for (const id of ["school_exit", "pace_exit", "ballet_exit", "mayfair_exit", "uptown_exit", "village_exit", "studio_exit"]) {
      const save = newGame("Mina", "Biscuit")
      pump(save, enterDay(save, 1))
      pump(save, scriptFor(id))
      expect(save.pos?.map, id).toBe(id === "studio_exit" ? "chinatown" : "bus")
    }
  })

  it("does not require buying the cardigan to finish December 9", () => {
    const save = newGame("Mina", "Biscuit")
    save.money = 0
    play(save, 9)
    expect(save.completedDays).toEqual([9])
    expect(save.objectives["d9.tag"]).toBe(true)
    expect(save.outfits).not.toContain("wool")
  })

  it("holds the assembly and Fan Tan conclusions until their scenes finish", () => {
    const save = newGame("Mina", "Biscuit")
    pump(save, enterDay(save, 10))
    pump(save, scriptFor("school_program10"))
    expect(save.objectives["d10.program"]).toBeUndefined()
    pump(save, scriptFor("school_exit"))
    expect(save.pos?.map).toBe("apartment")
    pump(save, scriptFor("apt_bed"))
    expect(save.completedDays).toEqual([])

    pump(save, enterDay(save, 11))
    pump(save, scriptFor("chin_gate11"))
    expect(save.objectives["d11.gate"]).toBeUndefined()
    pump(save, scriptFor("apt_bed"))
    expect(save.completedDays).toEqual([])
  })

  it("does not award a future day's clues or bus objective during optional travel", () => {
    const save = newGame("Mina", "Biscuit")
    pump(save, enterDay(save, 1))
    pump(save, scriptFor("school_cart"))
    expect(save.clues).not.toContain("program")
    pump(save, [{ type: "setDest", dest: "village" }])
    pump(save, scriptFor("bus_cord"))
    expect(save.pos?.map).toBe("village")
    expect(save.objectives["d9.bus"]).toBeUndefined()
  })

  it("keeps ballet's second variation and mirror notes in order", () => {
    const save = newGame("Mina", "Biscuit")
    pump(save, enterDay(save, 12))
    pump(save, scriptFor("ballet_pell"))
    expect(save.objectives["d12.variation"]).toBeUndefined()
    pump(save, scriptFor("ballet_exit"))
    expect(save.pos?.map).toBe("apartment")

    pump(save, enterDay(save, 13))
    pump(save, scriptFor("ballet_piano13"))
    expect(save.objectives["d13.piano"]).toBeUndefined()
    pump(save, scriptFor("ballet_exit"))
    expect(save.pos?.map).toBe("apartment")
  })

  it("waits for the second bus on December 14", () => {
    const save = newGame("Mina", "Biscuit")
    pump(save, enterDay(save, 14))
    pump(save, scriptFor("apt_door"))
    pump(save, scriptFor("chin_bus"))
    expect(save.objectives["d14.miss"]).toBe(true)
    expect(save.flags["d14.boarded"]).toBeUndefined()
    expect(save.pos?.map).toBe("chinatown")
    pump(save, scriptFor("chin_bus"))
    expect(save.flags["d14.boarded"]).toBe(true)
    expect(save.pos?.map).toBe("bus")
  })

  it("keeps the new school page and PACE lecture in order", () => {
    const school = newGame("Mina", "Biscuit")
    pump(school, enterDay(school, 15))
    pump(school, scriptFor("school_alvarez"))
    expect(school.objectives["d15.alvarez"]).toBeUndefined()
    pump(school, scriptFor("school_exit"))
    expect(school.pos?.map).toBe("apartment")

    const pace = newGame("Mina", "Biscuit")
    pump(pace, enterDay(pace, 17))
    pump(pace, scriptFor("pace_light"))
    expect(pace.objectives["d17.light"]).toBeUndefined()
    pump(pace, scriptFor("pace_exit"))
    expect(pace.pos?.map).toBe("apartment")
  })

  it("keeps the stairwell line until it returns to the desk", () => {
    const save = newGame("Mina", "Biscuit")
    pump(save, enterDay(save, 18))
    pump(save, scriptFor("apt_desk"))
    expect(save.objectives["d18.line"]).toBeUndefined()
    pump(save, scriptFor("apt_bed"))
    expect(save.completedDays).toEqual([])
  })

  it("lets a player catch up on December 15 before the mirror day", () => {
    const save = newGame("Mina", "Biscuit")
    play(save, 15)
    expect(save.completedDays).toEqual([15])
    expect(save.clues).toContain("bridge")
    expect(save.clues).not.toContain("mirror")
    expect(save.objectives["d15.sleep"]).toBe(true)
  })

  it("completes the three-poster wall from a fresh save", () => {
    const save = newGame("Mina", "Biscuit")
    play(save, 20)
    expect(save.completedDays).toEqual([20])
    expect(save.posterSlots).toEqual(["blue", "green", "pink"])
    expect(save.objectives["d20.dog"]).toBe(true)
  })

  it("lets the unfinished voice lesson work before the last line is found", () => {
    const save = newGame("Mina", "Biscuit")
    play(save, 19)
    expect(save.completedDays).toEqual([19])
    expect(save.clues).not.toContain("lastline")
  })

  it("keeps the costume conversation behind the tag", () => {
    const save = newGame("Mina", "Biscuit")
    pump(save, enterDay(save, 21))
    pump(save, scriptFor("pace_ren21"))
    expect(save.objectives["d21.ren"]).toBeUndefined()
    pump(save, scriptFor("pace_exit"))
    expect(save.pos?.map).toBe("apartment")
  })

  it("gets jittery on the third caffeinated drink and won't spend money you don't have", () => {
    const save = newGame("A", "Biscuit")
    enterDay(save, 1)
    const before = save.energy
    apply(save, { type: "stat", caffeine: 1, energy: 28 })
    apply(save, { type: "stat", caffeine: 1, energy: 28 })
    expect(save.daily["1"].jittery).toBe(false)
    save.energy = 40
    apply(save, { type: "stat", caffeine: 1, energy: 28, mood: 4 })
    expect(save.daily["1"].jittery).toBe(true)
    expect(save.energy).toBe(54)
    expect(save.mood).toBeLessThan(74)
    expect(before).toBe(80)

    save.money = 3
    const broke = apply(save, { type: "ifMoney", amount: 7, then: [{ type: "stat", money: -7 }], else: [{ type: "toast", text: "nope" }] })
    expect(broke.prepend?.[0]).toMatchObject({ type: "toast" })
    expect(save.money).toBe(3)
  })

  it("fires prepend branches, movement hooks, and heart FX through the shared runner", () => {
    const save = newGame("Mina", "Biscuit")
    enterDay(save, 1)
    const fx: string[] = []
    let moved = 0
    const queue = [...scriptFor("apt_door")]
    while (queue.length) {
      const outcome = pumpQueue(save, queue, {
        onFx: (name) => fx.push(name),
        onMoved: () => moved++,
        onSay: () => {},
        onChoice: () => {},
        onEnded: () => {},
      })
      if (outcome !== "paused") break
    }
    expect(save.objectives["d1.leave"]).toBe(true)
    expect(moved).toBe(1)
    expect(save.pos?.map).toBe("chinatown")

    const dogQueue = [...scriptFor("apt_dog")]
    while (dogQueue.length) {
      const outcome = pumpQueue(save, dogQueue, {
        onFx: (name) => fx.push(name),
        onSay: () => {},
        onChoice: (_prompt, options) => dogQueue.unshift(...options[0].actions),
        onEnded: () => {},
      })
      if (outcome !== "paused") break
    }
    expect(fx).toContain("hearts")
  })
})
