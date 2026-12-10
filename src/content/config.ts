import type { ClueDef, Outfit, Poster, Quest } from "./types"

/**
 * THE GIFT LINE.
 * December 24's ending shows this string after she sings the Lantern Song.
 * Change it before you wrap the present. It should tell her where the real
 * gift is. Keep it out of the calendar teasers — those are visible in-game.
 */
export const finalReveal =
  "The ghost's thank-you is still a placeholder. Edit finalReveal in src/content/config.ts so it points her to the real present."

export const tuning = {
  startingMoney: 42,
  startingEnergy: 80,
  startingMood: 74,
  dayAllowance: 8,
  mochaCost: 7,
  cocoaCost: 5,
  energyDrinkCost: 4,
  lunchCost: 8,
  jitteryAt: 3,
  jitteryMood: 8,
}

export const CLUES: Record<string, ClueDef> = {
  lyric: {
    id: "lyric",
    title: "Lyric scrap",
    found: "Dragon Alley, under the lamp",
    text: "the last note waited\nwhere the alley keeps its dark",
    journal:
      "Found on the brick under the lamp in Dragon Alley. The handwriting isn't anyone I know. It feels like the middle of a song, the part where the singer hasn't decided to be brave yet.",
    mystery: "c1",
  },
  program: {
    id: "program",
    title: "Youth-night program",
    found: "Claremont library cart",
    text: "L. M. Hale\nThe Lantern Song (unfinished)\nLantern Hall Youth Night\naccompaniment: piano, and a light that will not stay",
    journal:
      "It fell out of a donated book, not a catalogue. L. M. Hale never finished The Lantern Song. I don't think this is a prank. I also don't think I should say that out loud in the library.",
    mystery: "c2",
  },
  note: {
    id: "note",
    title: "Note on the piano",
    found: "PACE rehearsal room",
    text: "If you find the bridge, sing it gently.\nI was too afraid to finish.\n— H.",
    journal:
      "Same handwriting as the alley. They were in the room and then they weren't, like a lamp deciding to be only a lamp. I'm not scared. I'm invited, which is stranger.",
    mystery: "c3",
  },
  mirror: {
    id: "mirror",
    title: "Four pencilled notes",
    found: "Victoria Academy of Ballet studio mirror",
    text: "Four notes, pencilled low on the mirror. One measure, then a held rest. Initialled H.",
    journal:
      "Four small notes were pencilled at the mirror's edge, followed by a rest long enough to breathe. The H matches the piano note. I copied them before the glass was wiped clean.",
    mystery: "c4",
  },
  bridge: {
    id: "bridge",
    title: "Bridge page",
    found: "Claremont donation cart",
    text: "The Lantern Song — bridge. Four notes, a held rest, then: let the room answer before the last line.",
    journal:
      "A second music page was tucked in the donation cart. Four notes lead to a rest, and Hale wrote a reminder to let the room answer before the last line. I copied the page before leaving the original at school.",
    mystery: "c5",
  },
  lastline: {
    id: "lastline",
    title: "Crossed-out last line",
    found: "Home stairwell, then the desk",
    text: "We can leave one light for whoever comes next.",
    journal:
      "I wrote the line in the stairwell, crossed it out at the desk, then copied it into the journal anyway: We can leave one light for whoever comes next. It might be too plain. It might be the truth.",
    mystery: "c6",
  },
  hem: {
    id: "hem",
    title: "Costume tag",
    found: "PACE costume rail",
    text: "An H, inked on a costume tag, then crossed through so lightly it can still be read.",
    journal:
      "A costume tag at PACE has an H inked and almost erased. A person wore this once. I copied the mark and left the coat on the rail until I can ask where it came from.",
    mystery: "c7",
  },
}

export const MYSTERY: Quest = {
  id: "song",
  name: "The Unfinished Song",
  kind: "mystery",
  detail:
    "Someone shy is leaving pages around your December. A song was started and never sung through. You do not have to be afraid of it.",
  objectives: [
    { id: "c1", text: "Find the first fragment" },
    { id: "c2", text: "Find out who the song belonged to" },
    { id: "c3", text: "Read the note they left behind" },
    { id: "c4", text: "Copy the notes from the mirror" },
    { id: "c5", text: "Find the bridge page" },
    { id: "c6", text: "Keep the crossed-out last line" },
    { id: "c7", text: "Find the initial in the costume hem" },
    { id: "later", text: "December still has pages in it" },
  ],
}

export const OUTFITS: Outfit[] = [
  {
    id: "casual",
    name: "Pink tee and jeans",
    shirt: "#d7a394",
    pants: "#2a3854",
    scarf: null,
    blurb: "The dusty-pink off-shoulder tee and dark jeans. Your ordinary December.",
  },
  {
    id: "floral",
    name: "Floral tea dress",
    shirt: "#7ea0c8",
    pants: "#1c1c1c",
    scarf: "#f4f1ea",
    blurb: "Blue and white flowers, a collar, little buttons, black character shoes. Value Village, and then it was yours.",
  },
  {
    id: "stage",
    name: "Propeller stage kit",
    shirt: "#f2c21a",
    pants: "#d62828",
    scarf: "#c1121f",
    blurb: "Yellow tee, red suspenders, red shorts, a bow tie, rainbow socks, and the beanie with the propeller.",
  },
  {
    id: "dance",
    name: "Rehearsal pink",
    shirt: "#1c1c1e",
    pants: "#222228",
    scarf: "#ff4f93",
    blurb: "Black wrap top, black pants, hot-pink waistband, hot-pink headband. The work light likes this one.",
  },
  {
    id: "wool",
    name: "Secondhand wool cardigan",
    shirt: "#81766a",
    pants: "#2a3854",
    scarf: "#d2c3a9",
    blurb: "A warm cardigan from the long rack at Value Village. The tag remembers another winter; the pockets are yours.",
  },
  {
    id: "mac",
    name: "Harbour raincoat",
    shirt: "#e2b84a",
    pants: "#2a3854",
    scarf: null,
    blurb: "A pale yellow coat for Victoria rain. It comes out of a lantern, not a shop window.",
  },
]

export const POSTERS: Poster[] = [
  {
    id: "blue",
    name: "Blue squares",
    colors: ["#0d47a1", "#1565c0", "#90caf9", "#e8eef8"],
    blurb: "Four blocks of blue. You painted it in that Weezer mood — not their cover, yours. You hear the band anyway.",
  },
  {
    id: "green",
    name: "Green squares",
    colors: ["#1b5e20", "#2e7d32", "#81c784", "#e8f5e9"],
    blurb: "Mossy squares from the art-room reject pile. Same idea, different weather.",
  },
  {
    id: "pink",
    name: "Pink squares",
    colors: ["#ad1457", "#ec407a", "#f48fb1", "#fce4ec"],
    blurb: "The colour of a throat lozenge and a spotlight. Nobody at rehearsal claimed it.",
  },
  {
    id: "gold",
    name: "Gold squares",
    colors: ["#8a5a12", "#e2b84a", "#f6e2a8", "#fff6df"],
    blurb: "Four warm squares. Same idea as the blue one, later in the afternoon.",
  },
]

export function outfitById(id: string): Outfit {
  return OUTFITS.find((o) => o.id === id) ?? OUTFITS[0]
}

export function posterById(id: string): Poster | undefined {
  return POSTERS.find((p) => p.id === id)
}
