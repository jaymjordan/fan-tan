import type { Save } from "../content/types"

export const BIRTHDAY_CHOICES = [
  { id: "quiet", label: "A quiet wish", journal: "I took a minute by the window before the countdown. A new age can begin softly." },
  { id: "together", label: "Call everyone in", journal: "I found the people who wanted to be here and let the room get noisy for one song." },
  { id: "walk", label: "One more walk", journal: "I went out under the city lights and came back with cold cheeks and a new year." },
] as const

export type BirthdayChoice = typeof BIRTHDAY_CHOICES[number]["id"]

export function birthdayChoice(save: Save, age: number): BirthdayChoice | null {
  return BIRTHDAY_CHOICES.find((choice) => save.flags[`birthday.${age}.${choice.id}`])?.id ?? null
}

export function recordBirthday(save: Save, id: string, age: number): boolean {
  const choice = BIRTHDAY_CHOICES.find((item) => item.id === id)
  if (!choice || !Number.isInteger(age) || age < 1 || birthdayChoice(save, age)) return false
  save.flags[`birthday.${age}.${choice.id}`] = true
  save.mood = Math.min(100, save.mood + 6)
  save.journal.push({ day: 31, title: `${age} · New Year's Eve`, body: choice.journal })
  if (save.journal.length > 80) save.journal.splice(0, save.journal.length - 80)
  return true
}
