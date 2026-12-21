export type NpcPropKind = "guitar" | "book" | "leash" | "counter" | "bus_seat"

export type NpcAnchor = {
  /** Optional `map_data.json` landmark name (e.g. "Market Square", "Uptown (mall)"). */
  landmark?: string
  /** Named fallback anchor key for environments without `map_data.json`. */
  anchorName: string
  /** World-space offset from the landmark [dx, dy, dz], or absolute fallback [x, y, z]. */
  offset: [number, number, number]
  /** Absolute fallback world position [x, y, z] if `map_data.json` is absent. */
  fallbackPos: [number, number, number]
}

export type NpcConfig = {
  id: string
  name: string
  role: string
  model: string
  heightM: number
  hipsM: number
  defaultClip: string
  roleClip: string
  yaw: number
  attachToBus?: boolean
  busLocalPos?: [number, number, number]
  /** Story interaction id. When set, Look uses that spot instead of generic NPC talk. */
  storySpot?: string
  anchor: NpcAnchor
  patrolOffsets?: [number, number][]
  prop?: NpcPropKind
  propBone?: string
  propRestPos?: [number, number, number]
  dialogue: string[]
}

export const NPC_CAST: NpcConfig[] = [
  {
    id: "amy",
    name: "Amy",
    role: "Voice teacher",
    model: "/npcs/amy.glb",
    heightM: 1.66,
    hipsM: 0.859,
    defaultClip: "idle",
    roleClip: "wave",
    yaw: -2.27,
    storySpot: "studio_okada",
    anchor: {
      anchorName: "dragon_alley_voice_studio",
      offset: [0, 0, 0],
      fallbackPos: [-72.583, 0, -56.486],
    },
    dialogue: [
      "Come in out of the alley. We can start with a quiet hum and see where the breath wants to go.",
      "Leave a little space after the last note. The silence is part of the phrase.",
      "Water after, please. The sweet stuff can wait until you've sung.",
    ],
  },
  {
    id: "denise_okada",
    name: "Denise Okada",
    role: "Bus driver",
    model: "/npcs/denise_okada.glb",
    heightM: 1.65,
    hipsM: 0.854,
    defaultClip: "sit_drive",
    roleClip: "sit_drive",
    yaw: 0,
    attachToBus: true,
    busLocalPos: [0.72, 0.48, 1.95],
    anchor: {
      anchorName: "douglas_bus_driver",
      offset: [0, 0, 0],
      fallbackPos: [219.51, 0, 173.5],
    },
    prop: "bus_seat",
    dialogue: [
      "Morning — watch your step on the wet stairs. Douglas gets slick right after the mist rolls in.",
      "I do the run up to Uptown and back all afternoon. Same corners, different coats every hour.",
      "If you're heading out past dusk, sit near the front. The reflections on the windshield are half the trip.",
    ],
  },
  {
    id: "arjun_gill",
    name: "Arjun Gill",
    role: "Food court cook",
    model: "/npcs/arjun_gill.glb",
    heightM: 1.75,
    hipsM: 0.906,
    defaultClip: "idle_counter",
    roleClip: "idle_counter",
    yaw: 0,
    anchor: {
      landmark: "Uptown (mall)",
      anchorName: "uptown_food_court",
      offset: [-54.05, 0, 203.2],
      fallbackPos: [-590.5, 0, -2680.5],
    },
    prop: "counter",
    dialogue: [
      "Still warm back here. Nothing beats a bright food-court counter when the rain settles in outside.",
      "People rush past Uptown with their collars turned up, then slow right down once they smell cardamom and broth.",
      "Take a minute if you need one. There's no hurry out there tonight.",
    ],
  },
  {
    id: "owen_blake",
    name: "Owen Blake",
    role: "Night security",
    model: "/npcs/owen_blake.glb",
    heightM: 1.8,
    hipsM: 0.932,
    defaultClip: "idle_patrol",
    roleClip: "idle_patrol",
    yaw: 0,
    anchor: {
      landmark: "Centennial Square",
      anchorName: "downtown_centennial_patrol",
      offset: [-4, 0, -2],
      fallbackPos: [111.74, 0, 68.78],
    },
    patrolOffsets: [
      [0, 0],
      [0, 10],
      [6, 10],
      [6, 0],
    ],
    dialogue: [
      "Quiet loop tonight. You start noticing every puddle reflection when you walk the same square four times an hour.",
      "The stonework around City Hall holds the streetlights long after everyone heads home.",
      "All clear down this block — mind the kerb by the fountain.",
    ],
  },
  {
    id: "june_lau",
    name: "June Lau",
    role: "Chinatown baker",
    model: "/npcs/june_lau.glb",
    heightM: 1.55,
    hipsM: 0.802,
    defaultClip: "idle_counter",
    roleClip: "idle_counter",
    yaw: 0,
    anchor: {
      landmark: "Gate of Harmonious Interest",
      anchorName: "chinatown_bakery",
      offset: [-18, 0, -10.5],
      fallbackPos: [-18, 0, -10.5],
    },
    prop: "counter",
    dialogue: [
      "First tray of pineapple buns came out ten minutes ago. The whole counter smells like butter and warm sugar.",
      "Fisgard looks different every December — quieter in the mornings, softer under the lanterns by four.",
      "Take a look down the block if you're wandering; the old brick holds the warmth longer than you'd think.",
    ],
  },
  {
    id: "walter_leung",
    name: "Walter Leung",
    role: "Chinatown neighbour",
    model: "/npcs/walter_leung.glb",
    heightM: 1.8,
    hipsM: 0.932,
    defaultClip: "tai_chi",
    roleClip: "tai_chi",
    yaw: 0.25,
    anchor: {
      landmark: "Gate of Harmonious Interest",
      anchorName: "chinatown_fisgard_plaza",
      offset: [-26, 0, -10.5],
      fallbackPos: [-26, 0, -10.5],
    },
    dialogue: [
      "Slow shoulders, steady knees. If you rush the opening form, you miss the whole point of the morning.",
      "My father used to say Chinatown wakes up brick by brick, starting with the gate and ending at the alley.",
      "Walk easy today. The harbour air is cool, even when the sun breaks through.",
    ],
  },
  {
    id: "noor_haddad",
    name: "Noor Haddad",
    role: "Market Square busker",
    model: "/npcs/noor_haddad.glb",
    heightM: 1.66,
    hipsM: 0.859,
    defaultClip: "busk_play",
    roleClip: "busk_play",
    yaw: 0.6,
    anchor: {
      landmark: "Market Square",
      anchorName: "market_square_courtyard",
      offset: [0, 0, 0],
      fallbackPos: [-109.93, 0, 148.24],
    },
    prop: "guitar",
    propBone: "mixamorigSpine",
    propRestPos: [-0.04, 1.01, 0.11],
    dialogue: [
      "The brick courtyard in Market Square gives an acoustic guitar a whole extra room to ring in.",
      "Half the folks passing through only catch four bars, so I try to make those four bars feel unhurried.",
      "Stay a song if you like — my fingers don't mind the coastal chill once I'm moving.",
    ],
  },
  {
    id: "hana_kim",
    name: "Hana Kim",
    role: "Downtown barista",
    model: "/npcs/hana_kim.glb",
    heightM: 1.57,
    hipsM: 0.813,
    defaultClip: "idle_counter",
    roleClip: "idle_counter",
    yaw: -Math.PI / 2,
    anchor: {
      landmark: "Market Square",
      anchorName: "downtown_cafe_counter",
      offset: [14.7, 0, -13.6],
      fallbackPos: [-95.23, 0, 134.64],
    },
    prop: "counter",
    dialogue: [
      "Espresso machine's been humming since seven. Everybody orders something hot when the clouds sit low over the island.",
      "I like watching people shake their umbrellas out on the mat and immediately look two shades calmer.",
      "If you're walking far today, keep your hands warm — the breeze off the water sneaks up on you.",
    ],
  },
  {
    id: "leo_martins",
    name: "Leo Martins",
    role: "Downtown musician",
    model: "/npcs/leo_martins.glb",
    heightM: 1.8,
    hipsM: 0.932,
    defaultClip: "play_guitar",
    roleClip: "play_guitar",
    yaw: -0.4,
    anchor: {
      landmark: "Centennial Square",
      anchorName: "downtown_plaza_bench",
      offset: [5, 0, 3],
      fallbackPos: [120.74, 0, 73.78],
    },
    prop: "guitar",
    propBone: "mixamorigSpine",
    propRestPos: [-0.04, 1.08, 0.14],
    dialogue: [
      "Working out a quiet chord progression before tonight's rehearsal. Slow tunes fit downtown better in winter.",
      "You hear the gulls and the buses underneath everything here — it's like a natural metronome.",
      "Drop by anytime if you want to hear how the bridge turns out.",
    ],
  },
  {
    id: "ruth_calder",
    name: "Ruth Calder",
    role: "Bookshop reader",
    model: "/npcs/ruth_calder.glb",
    heightM: 1.65,
    hipsM: 0.854,
    defaultClip: "read",
    roleClip: "read",
    yaw: 0.8,
    anchor: {
      landmark: "The Bay Centre",
      anchorName: "downtown_bookshop",
      offset: [-8, 0, -14],
      fallbackPos: [52.04, 0, 452.58],
    },
    prop: "book",
    propBone: "mixamorigLeftHand",
    propRestPos: [0, 1.03, 0.34],
    dialogue: [
      "Oh, hello — I only meant to check the first chapter on the steps, and somehow I'm forty pages in.",
      "Downtown Victoria is built for reading weather. Grey sky, cedar smell, nowhere you strictly have to sprint to.",
      "If a book feels slow in the first ten pages, give it another block.",
    ],
  },
  {
    id: "sofia_reyes",
    name: "Sofia Reyes",
    role: "Classmate",
    model: "/npcs/sofia_reyes.glb",
    heightM: 1.63,
    hipsM: 0.844,
    defaultClip: "wave",
    roleClip: "wave",
    yaw: -0.9,
    anchor: {
      landmark: "Victoria City Hall",
      anchorName: "downtown_city_hall",
      offset: [-10, 0, -6],
      fallbackPos: [148.63, 0, 108.51],
    },
    dialogue: [
      "Hey! Thought I spotted your coat from across the square.",
      "I'm just cutting through downtown after class — my backpack weighs twice as much when it rains.",
      "See you around Chinatown later if the lanterns are lit!",
    ],
  },
  {
    id: "jamal_wright",
    name: "Jamal Wright",
    role: "Dog walker",
    model: "/npcs/jamal_wright.glb",
    heightM: 1.88,
    hipsM: 0.973,
    defaultClip: "idle_leash",
    roleClip: "idle_leash",
    yaw: -Math.PI / 2,
    anchor: {
      landmark: "Gate of Harmonious Interest",
      anchorName: "chinatown_dog_walk",
      offset: [-8, 0, -10.5],
      fallbackPos: [-8, 0, -10.5],
    },
    patrolOffsets: [
      [0, 0],
      [-8, 0],
      [-8, 1.0],
      [0, 1.0],
    ],
    prop: "leash",
    propBone: "mixamorigRightHand",
    propRestPos: [-0.2, 0.99, 0.31],
    dialogue: [
      "Hey there, Olly looks like he's got his own agenda today too.",
      "We do a slow loop along Fisgard before the afternoon rush. Every lamp post gets inspected twice.",
      "Take it steady out here; the cobbles by the gate are always a bit damp.",
    ],
  },
  {
    id: "keira_joseph",
    name: "Keira Joseph",
    role: "Ferry skipper",
    model: "/npcs/keira_joseph.glb",
    heightM: 1.7,
    hipsM: 0.88,
    defaultClip: "wave",
    roleClip: "wave",
    yaw: 0.2,
    anchor: {
      landmark: "BC Parliament Buildings (Legislature)",
      anchorName: "inner_harbour_ferry_dock",
      offset: [24, 0, -140],
      fallbackPos: [-194.33, 0, 967.53],
    },
    dialogue: [
      "Ahoy there — tide's calm in the Inner Harbour today, just a light ripple off the seawall.",
      "From the dock you can watch the whole skyline turn warm gold right around four-thirty.",
      "Watch your footing near the water's edge when the mist comes in.",
    ],
  },
]

export type LandmarkLike = { name: string; pos: [number, number] | [number, number, number] }

/** Resolves an NPC's world-space [x, y, z] from `map_data.json` landmarks or its fallback anchor. */
export function resolveNpcPosition(
  cfg: NpcConfig,
  landmarks?: LandmarkLike[] | null,
): [number, number, number] {
  if (cfg.anchor.landmark && landmarks?.length) {
    const found = landmarks.find((l) => l.name === cfg.anchor.landmark)
    if (found) {
      const lx = found.pos[0]
      const lz = (found.pos.length >= 3 ? found.pos[2] : found.pos[1]) ?? 0
      return [
        lx + cfg.anchor.offset[0],
        cfg.anchor.offset[1],
        lz + cfg.anchor.offset[2],
      ]
    }
  }
  return [...cfg.anchor.fallbackPos]
}
