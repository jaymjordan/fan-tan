import { describe, expect, it } from "vitest"
import { birthdayChoice, recordBirthday } from "../src/game/birthday"
import { birthdayAge, birthdayUnlocked, readOverride, unlockedThrough } from "../src/game/calendar"
import { newGame } from "../src/game/logic"

describe("fifteenth birthday", () => {
  it("opens on New Year's Eve and remains available for catch-up", () => {
    const dec30 = new Date(2026, 11, 30)
    expect(birthdayUnlocked(dec30)).toBe(false)
    expect(birthdayUnlocked(new Date(2026, 11, 31))).toBe(true)
    expect(birthdayUnlocked(new Date(2027, 0, 1))).toBe(true)
    expect(birthdayUnlocked(dec30, readOverride("?day=24"))).toBe(false)
    expect(birthdayUnlocked(dec30, readOverride("?day=31"))).toBe(true)
    expect(birthdayUnlocked(dec30, readOverride("?unlock=all"))).toBe(true)
    expect(unlockedThrough(dec30, readOverride("?day=31"))).toBe(24)
    expect(birthdayAge(new Date(2026, 11, 31))).toBe(15)
    expect(birthdayAge(new Date(2027, 0, 1))).toBe(15)
    expect(birthdayAge(new Date(2027, 11, 31))).toBe(16)
  })

  it("saves one chosen memory without depending on the present clue", () => {
    const save = newGame("Mina", "Biscuit")
    expect(recordBirthday(save, "unknown", 15)).toBe(false)
    expect(recordBirthday(save, "together", 15)).toBe(true)
    expect(birthdayChoice(save, 15)).toBe("together")
    expect(save.mood).toBe(80)
    expect(save.journal.at(-1)).toMatchObject({ day: 31, title: "15 · New Year's Eve" })
    expect(recordBirthday(save, "quiet", 15)).toBe(false)
    expect(recordBirthday(save, "quiet", 16)).toBe(true)
    expect(save.journal).toHaveLength(2)
  })
})
