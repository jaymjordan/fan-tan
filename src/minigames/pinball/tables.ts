export const PLAYFIELD_W = 400
export const PLAYFIELD_H = 620
export const WORLD_SCALE = 0.024
export const PLAYFIELD_CENTRE_X = 183
export const SHOOTER_DIVIDER_X = 344
export const SHOOTER_X = 363
export const SHOOTER_REST_Y = 550
export const BALL_RADIUS = 9

export function toWorldX(x: number): number {
  return (x - PLAYFIELD_W * 0.5) * WORLD_SCALE
}

export function toWorldZ(y: number): number {
  return (y - PLAYFIELD_H * 0.5) * WORLD_SCALE
}

export type TableToyKind = "dragon" | "bus" | "lighthouse" | "moongate"
export type TableDifficulty = "Classic" | "Fast" | "Technical" | "Pro"

export interface RampPoint {
  x: number
  y: number
  zH: number
}

export interface PinballRampSpec {
  id: string
  name: string
  entryX: number
  entryY: number
  entryRadius: number
  minVy: number
  points: RampPoint[]
  exitVx: number
  exitVy: number
  returnLane: "left" | "right"
  colour: string
}

export interface PinballDropTargetSpec {
  x: number
  y: number
  w: number
  h: number
  bank: "left" | "right"
}

export interface PinballMissionSpec {
  id: string
  title: string
  targetHits: number
  reward: number
  hint: string
}

export interface PinballTableSpec {
  id: string
  name: string
  subtitle: string
  bg: string
  accent: string
  secondaryAccent: string
  cabinetWood: string
  dmdColour: string
  bumperColour: string
  toyKind: TableToyKind
  difficulty: TableDifficulty
  bumpers: Array<{ x: number; y: number; r: number; pts: number }>
  targets: Array<{ x: number; y: number; w: number; h: number }>
  rollovers: Array<{ x: number; y: number; label: string }>
  dropTargets: PinballDropTargetSpec[]
  ramps: PinballRampSpec[]
  spinner: { x: number; y: number; width: number }
  lockScoop: { x: number; y: number; r: number; kickVx: number; kickVy: number }
  upperFlipper?: { px: number; py: number; len: number; side: "left" | "right" }
  missions: PinballMissionSpec[]
}

export interface WallSeg {
  ax: number
  ay: number
  bx: number
  by: number
  bounce: number
  slingIndex?: number
  oneWayLeft?: boolean
}

function arcPoints(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  startAng: number,
  endAng: number,
  steps: number,
): Array<[number, number]> {
  const pts: Array<[number, number]> = []
  for (let i = 0; i <= steps; i++) {
    const a = startAng + (endAng - startAng) * (i / steps)
    pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry])
  }
  return pts
}

export function buildPlayfieldWalls(): WallSeg[] {
  const walls: WallSeg[] = []

  // Smooth upper outer arch from left wall (22,165) around top to right shooter wall (382,165)
  const arch = arcPoints(202, 165, 180, 142, Math.PI, Math.PI * 2, 18)
  for (let i = 0; i < arch.length - 1; i++) {
    walls.push({
      ax: arch[i][0],
      ay: arch[i][1],
      bx: arch[i + 1][0],
      by: arch[i + 1][1],
      bounce: 0.72,
    })
  }

  // Outer left & right shooter walls
  walls.push(
    { ax: 22, ay: 165, bx: 22, by: 492, bounce: 0.72 },
    { ax: 382, ay: 165, bx: 382, by: 582, bounce: 0.72 },
    { ax: 344, ay: 582, bx: 382, by: 582, bounce: 0.3 },
    // Shooter lane inner divider
    { ax: SHOOTER_DIVIDER_X, ay: 158, bx: SHOOTER_DIVIDER_X, by: 582, bounce: 0.72 },
    // One-way gate so launched balls never fall back into shooter lane
    { ax: SHOOTER_DIVIDER_X, ay: 158, bx: 358, by: 88, bounce: 0.7, oneWayLeft: true },
  )

  // Upper rollover lane dividers (between lanes at 132, 183, 234)
  for (const dx of [106, 157, 209, 260]) {
    walls.push({ ax: dx, ay: 86, bx: dx, by: 132, bounce: 0.65 })
  }

  // Outlane / inlane dividers
  walls.push(
    { ax: 54, ay: 430, bx: 54, by: 496, bounce: 0.68 },
    { ax: 312, ay: 430, bx: 312, by: 496, bounce: 0.68 },
  )

  // Outlane bottom kick funnels (into drain below flippers)
  walls.push(
    { ax: 22, ay: 492, bx: 120, by: 588, bounce: 0.55 },
    { ax: SHOOTER_DIVIDER_X, ay: 492, bx: 246, by: 588, bounce: 0.55 },
  )

  // Inlane ramps feeding directly to left & right flipper pivots
  walls.push(
    { ax: 54, ay: 496, bx: 113, by: 536, bounce: 0.45 },
    { ax: 312, ay: 496, bx: 253, by: 536, bounce: 0.45 },
  )

  // Left slingshot triangle (active kicker face is diagonal)
  walls.push(
    { ax: 76, ay: 416, bx: 118, by: 486, bounce: 1.55, slingIndex: 0 },
    { ax: 76, ay: 416, bx: 76, by: 468, bounce: 0.65 },
    { ax: 76, ay: 468, bx: 118, by: 486, bounce: 0.65 },
  )

  // Right slingshot triangle (active kicker face is diagonal)
  walls.push(
    { ax: 290, ay: 416, bx: 248, by: 486, bounce: 1.55, slingIndex: 1 },
    { ax: 290, ay: 416, bx: 290, by: 468, bounce: 0.65 },
    { ax: 290, ay: 468, bx: 248, by: 486, bounce: 0.65 },
  )

  return walls
}

export const PLAYFIELD_WALLS: WallSeg[] = buildPlayfieldWalls()

export const MAIN_FLIPPERS = {
  left: { px: 113, py: 536, len: 56, restAng: 0.46, upAng: -0.54 },
  right: { px: 253, py: 536, len: 56, restAng: Math.PI - 0.46, upAng: Math.PI + 0.54 },
} as const

export const KICKBACK_POS = { x: 38, y: 472 }

export const PINBALL_TABLES: PinballTableSpec[] = [
  {
    id: "dragon_alley",
    name: "Dragon Alley",
    subtitle: "Red lantern bumpers, pagoda lock & twin habitrail ramps",
    bg: "#1d1012",
    accent: "#e55b48",
    secondaryAccent: "#f4c85b",
    cabinetWood: "#3b1c14",
    dmdColour: "#ffb347",
    bumperColour: "#f5c24c",
    toyKind: "dragon",
    difficulty: "Classic",
    bumpers: [
      { x: 146, y: 202, r: 21, pts: 250 },
      { x: 222, y: 202, r: 21, pts: 250 },
      { x: 184, y: 268, r: 23, pts: 400 },
    ],
    targets: [
      { x: 30, y: 280, w: 12, h: 30 },
      { x: 322, y: 280, w: 12, h: 30 },
    ],
    rollovers: [
      { x: 132, y: 108, label: "F" },
      { x: 183, y: 108, label: "A" },
      { x: 234, y: 108, label: "N" },
    ],
    dropTargets: [
      { x: 36, y: 318, w: 10, h: 24, bank: "left" },
      { x: 36, y: 348, w: 10, h: 24, bank: "left" },
      { x: 36, y: 378, w: 10, h: 24, bank: "left" },
      { x: 318, y: 318, w: 10, h: 24, bank: "right" },
      { x: 318, y: 348, w: 10, h: 24, bank: "right" },
      { x: 318, y: 378, w: 10, h: 24, bank: "right" },
    ],
    ramps: [
      {
        id: "lantern_left",
        name: "Lantern Arch",
        entryX: 88,
        entryY: 228,
        entryRadius: 23,
        minVy: -190,
        points: [
          { x: 88, y: 228, zH: 0.1 },
          { x: 74, y: 146, zH: 0.72 },
          { x: 108, y: 68, zH: 1.15 },
          { x: 64, y: 92, zH: 1.12 },
          { x: 46, y: 210, zH: 0.85 },
          { x: 64, y: 365, zH: 0.45 },
          { x: 66, y: 454, zH: 0.08 },
        ],
        exitVx: 10,
        exitVy: 175,
        returnLane: "left",
        colour: "#e55b48",
      },
      {
        id: "pagoda_right",
        name: "Pagoda Spiral",
        entryX: 278,
        entryY: 228,
        entryRadius: 23,
        minVy: -190,
        points: [
          { x: 278, y: 228, zH: 0.1 },
          { x: 294, y: 148, zH: 0.76 },
          { x: 262, y: 74, zH: 1.18 },
          { x: 310, y: 112, zH: 1.05 },
          { x: 318, y: 245, zH: 0.78 },
          { x: 300, y: 378, zH: 0.4 },
          { x: 298, y: 454, zH: 0.08 },
        ],
        exitVx: -10,
        exitVy: 175,
        returnLane: "right",
        colour: "#f4c85b",
      },
    ],
    spinner: { x: 296, y: 282, width: 32 },
    lockScoop: { x: 184, y: 158, r: 16, kickVx: -85, kickVy: 310 },
    missions: [
      { id: "light_lanterns", title: "Light the Lanterns", targetHits: 3, reward: 50000, hint: "Shoot ramps to light the alley" },
      { id: "wake_dragon", title: "Wake the Dragon", targetHits: 4, reward: 85000, hint: "Hit ramps or Lock Scoop" },
      { id: "midnight_festival", title: "Midnight Festival", targetHits: 5, reward: 150000, hint: "Wizard Mode! Chain shots" },
    ],
  },
  {
    id: "route_30",
    name: "Route 30 Uptown",
    subtitle: "High-speed Douglas St ramps, double-decker toy & express spinner",
    bg: "#0e1b18",
    accent: "#54c986",
    secondaryAccent: "#f2d26d",
    cabinetWood: "#1f2e28",
    dmdColour: "#74f0a8",
    bumperColour: "#f2d26d",
    toyKind: "bus",
    difficulty: "Fast",
    bumpers: [
      { x: 136, y: 194, r: 20, pts: 280 },
      { x: 184, y: 168, r: 19, pts: 350 },
      { x: 232, y: 194, r: 20, pts: 280 },
      { x: 184, y: 256, r: 22, pts: 420 },
    ],
    targets: [
      { x: 30, y: 264, w: 12, h: 30 },
      { x: 322, y: 264, w: 12, h: 30 },
    ],
    rollovers: [
      { x: 132, y: 108, label: "B" },
      { x: 183, y: 108, label: "U" },
      { x: 234, y: 108, label: "S" },
    ],
    dropTargets: [
      { x: 36, y: 318, w: 10, h: 24, bank: "left" },
      { x: 36, y: 348, w: 10, h: 24, bank: "left" },
      { x: 36, y: 378, w: 10, h: 24, bank: "left" },
      { x: 318, y: 318, w: 10, h: 24, bank: "right" },
      { x: 318, y: 348, w: 10, h: 24, bank: "right" },
      { x: 318, y: 378, w: 10, h: 24, bank: "right" },
    ],
    ramps: [
      {
        id: "douglas_north",
        name: "Douglas Express",
        entryX: 86,
        entryY: 220,
        entryRadius: 24,
        minVy: -185,
        points: [
          { x: 86, y: 220, zH: 0.1 },
          { x: 68, y: 130, zH: 0.78 },
          { x: 118, y: 60, zH: 1.2 },
          { x: 62, y: 104, zH: 1.1 },
          { x: 46, y: 235, zH: 0.8 },
          { x: 66, y: 374, zH: 0.38 },
          { x: 66, y: 454, zH: 0.08 },
        ],
        exitVx: 10,
        exitVy: 185,
        returnLane: "left",
        colour: "#54c986",
      },
      {
        id: "uptown_loop",
        name: "Uptown Overpass",
        entryX: 280,
        entryY: 220,
        entryRadius: 24,
        minVy: -185,
        points: [
          { x: 280, y: 220, zH: 0.1 },
          { x: 298, y: 134, zH: 0.78 },
          { x: 248, y: 60, zH: 1.22 },
          { x: 312, y: 116, zH: 1.04 },
          { x: 320, y: 262, zH: 0.74 },
          { x: 298, y: 382, zH: 0.38 },
          { x: 298, y: 454, zH: 0.08 },
        ],
        exitVx: -10,
        exitVy: 185,
        returnLane: "right",
        colour: "#f2d26d",
      },
    ],
    spinner: { x: 74, y: 282, width: 32 },
    lockScoop: { x: 184, y: 320, r: 16, kickVx: 90, kickVy: 300 },
    missions: [
      { id: "green_wave", title: "Green Light Wave", targetHits: 3, reward: 55000, hint: "Hit ramps before the red light" },
      { id: "express_run", title: "Express Rush", targetHits: 4, reward: 95000, hint: "Spin & chain Douglas ramps" },
      { id: "fare_free", title: "Midnight Last Bus", targetHits: 5, reward: 165000, hint: "Wizard Mode! All shots lit" },
    ],
  },
  {
    id: "harbour_ferry",
    name: "Harbour Ferry",
    subtitle: "Rotating lighthouse beacon, causeway ramp & heavy bumper cove",
    bg: "#0d1626",
    accent: "#5ba4e5",
    secondaryAccent: "#ffd07a",
    cabinetWood: "#192638",
    dmdColour: "#74d4ff",
    bumperColour: "#ffd07a",
    toyKind: "lighthouse",
    difficulty: "Technical",
    bumpers: [
      { x: 184, y: 214, r: 26, pts: 450 },
      { x: 132, y: 274, r: 19, pts: 240 },
      { x: 236, y: 274, r: 19, pts: 240 },
    ],
    targets: [
      { x: 30, y: 256, w: 12, h: 30 },
      { x: 322, y: 256, w: 12, h: 30 },
    ],
    rollovers: [
      { x: 132, y: 108, label: "S" },
      { x: 183, y: 108, label: "E" },
      { x: 234, y: 108, label: "A" },
    ],
    dropTargets: [
      { x: 36, y: 318, w: 10, h: 24, bank: "left" },
      { x: 36, y: 348, w: 10, h: 24, bank: "left" },
      { x: 36, y: 378, w: 10, h: 24, bank: "left" },
      { x: 318, y: 318, w: 10, h: 24, bank: "right" },
      { x: 318, y: 348, w: 10, h: 24, bank: "right" },
      { x: 318, y: 378, w: 10, h: 24, bank: "right" },
    ],
    ramps: [
      {
        id: "breakwater",
        name: "Breakwater Run",
        entryX: 88,
        entryY: 224,
        entryRadius: 23,
        minVy: -190,
        points: [
          { x: 88, y: 224, zH: 0.1 },
          { x: 74, y: 140, zH: 0.78 },
          { x: 130, y: 62, zH: 1.18 },
          { x: 70, y: 98, zH: 1.08 },
          { x: 46, y: 225, zH: 0.8 },
          { x: 66, y: 376, zH: 0.4 },
          { x: 66, y: 454, zH: 0.08 },
        ],
        exitVx: 10,
        exitVy: 180,
        returnLane: "left",
        colour: "#5ba4e5",
      },
      {
        id: "causeway_arc",
        name: "Causeway Return",
        entryX: 278,
        entryY: 224,
        entryRadius: 23,
        minVy: -190,
        points: [
          { x: 278, y: 224, zH: 0.1 },
          { x: 294, y: 142, zH: 0.78 },
          { x: 242, y: 62, zH: 1.16 },
          { x: 306, y: 108, zH: 1.06 },
          { x: 318, y: 246, zH: 0.78 },
          { x: 298, y: 376, zH: 0.4 },
          { x: 298, y: 454, zH: 0.08 },
        ],
        exitVx: -10,
        exitVy: 180,
        returnLane: "right",
        colour: "#ffd07a",
      },
    ],
    spinner: { x: 296, y: 282, width: 32 },
    lockScoop: { x: 184, y: 158, r: 16, kickVx: 75, kickVy: 310 },
    missions: [
      { id: "foghorn_alert", title: "Clear the Fog", targetHits: 3, reward: 60000, hint: "Light the beacon via ramps" },
      { id: "docking_run", title: "Inner Harbour Dock", targetHits: 4, reward: 100000, hint: "Hit Lock Scoop & ramps" },
      { id: "salish_gale", title: "Salish Gale", targetHits: 5, reward: 175000, hint: "Wizard Mode! Hold the line" },
    ],
  },
  {
    id: "chinatown_midnight",
    name: "Chinatown Midnight",
    subtitle: "Upper-right flipper, neon moon gate & pro-speed combo ramps",
    bg: "#171022",
    accent: "#e062aa",
    secondaryAccent: "#ffa252",
    cabinetWood: "#2a182d",
    dmdColour: "#ff88d1",
    bumperColour: "#ffa252",
    toyKind: "moongate",
    difficulty: "Pro",
    bumpers: [
      { x: 146, y: 186, r: 19, pts: 350 },
      { x: 222, y: 186, r: 19, pts: 350 },
      { x: 146, y: 256, r: 19, pts: 350 },
      { x: 222, y: 256, r: 19, pts: 350 },
    ],
    targets: [
      { x: 30, y: 274, w: 12, h: 30 },
      { x: 322, y: 274, w: 12, h: 30 },
    ],
    rollovers: [
      { x: 132, y: 108, label: "L" },
      { x: 183, y: 108, label: "I" },
      { x: 234, y: 108, label: "T" },
    ],
    dropTargets: [
      { x: 36, y: 318, w: 10, h: 24, bank: "left" },
      { x: 36, y: 348, w: 10, h: 24, bank: "left" },
      { x: 36, y: 378, w: 10, h: 24, bank: "left" },
      { x: 318, y: 318, w: 10, h: 24, bank: "right" },
      { x: 318, y: 348, w: 10, h: 24, bank: "right" },
      { x: 318, y: 378, w: 10, h: 24, bank: "right" },
    ],
    ramps: [
      {
        id: "moon_cross",
        name: "Moon Gate Cross",
        entryX: 88,
        entryY: 226,
        entryRadius: 24,
        minVy: -185,
        points: [
          { x: 88, y: 226, zH: 0.1 },
          { x: 74, y: 142, zH: 0.8 },
          { x: 140, y: 58, zH: 1.24 },
          { x: 70, y: 100, zH: 1.1 },
          { x: 46, y: 230, zH: 0.82 },
          { x: 66, y: 376, zH: 0.4 },
          { x: 66, y: 454, zH: 0.08 },
        ],
        exitVx: 12,
        exitVy: 190,
        returnLane: "left",
        colour: "#e062aa",
      },
      {
        id: "fortune_orbit",
        name: "Fortune Orbit",
        entryX: 278,
        entryY: 226,
        entryRadius: 24,
        minVy: -185,
        points: [
          { x: 278, y: 226, zH: 0.1 },
          { x: 294, y: 142, zH: 0.8 },
          { x: 234, y: 58, zH: 1.24 },
          { x: 306, y: 110, zH: 1.1 },
          { x: 318, y: 252, zH: 0.82 },
          { x: 298, y: 378, zH: 0.4 },
          { x: 298, y: 454, zH: 0.08 },
        ],
        exitVx: -12,
        exitVy: 190,
        returnLane: "right",
        colour: "#ffa252",
      },
    ],
    spinner: { x: 74, y: 282, width: 32 },
    lockScoop: { x: 184, y: 152, r: 16, kickVx: -95, kickVy: 325 },
    upperFlipper: { px: 286, py: 328, len: 42, side: "right" },
    missions: [
      { id: "open_gate", title: "Open the Moon Gate", targetHits: 3, reward: 65000, hint: "Use upper flipper for combos" },
      { id: "fortune_spin", title: "Wheel of Fortune", targetHits: 4, reward: 115000, hint: "Chain Moon Gate & Spinner" },
      { id: "midnight_crown", title: "Midnight Crown", targetHits: 5, reward: 200000, hint: "Wizard Mode! Double Jackpots" },
    ],
  },
]
