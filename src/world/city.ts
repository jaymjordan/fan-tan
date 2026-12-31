import type { Dest, Dir, Pos } from "../content/types"
import { busFloorY, busInteriorBlocked, spotLevelOk } from "./busPackGeometry"
export { busFloorY, busInteriorBlocked, spotLevelOk }

/** World X and Z. Save `pos.y` is world Z so older fields still travel. */

export type AABB = { minX: number; maxX: number; minZ: number; maxZ: number }

export type Spot = {
  id: string
  x: number
  z: number
  radius: number
  label: string
  script?: string
  step?: boolean
  decorative?: boolean
  line?: string
  days?: number[]
  requireFlag?: string
  hideFlag?: string
  /** Optional deck gate for double-decker bus spots ("lower" | "upper"). */
  level?: "lower" | "upper"
}

export type Zone = {
  id: string
  name: string
  music: "home" | "alley" | "bus" | "school" | "rehearsal"
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export const APARTMENT_START: Pos = { map: "apartment", x: -22, y: 4, facing: "down" }
export const DOG_HOME = { x: -23.4, y: 3.2, facing: "down" as Dir }

export const ROOMS = {
  leaveHome: { map: "chinatown", x: -22, y: 11, facing: "right" },
  comeHome: { map: "apartment", x: -22, y: 5.2, facing: "up" },
  studioIn: { map: "studio", x: -74.423, y: -58.039, facing: "down" },
  studioOut: { map: "chinatown", x: -74.818, y: -63.631, facing: "left" },
  bus: { map: "bus", x: -28.403, y: -193.527, facing: "right" },
  school: { map: "claremont", x: 4508.2, y: 4560.8, facing: "left" },
  pace: { map: "pace", x: 4494.8, y: 4501.0, facing: "right" },
  harbour: { map: "harbour", x: 0, y: 54, facing: "down" },
  ballet: { map: "ballet", x: 4494.8, y: 4621.5, facing: "right" },
  mayfair: { map: "mayfair", x: 4512.6, y: 4682.6, facing: "left" },
  uptown: { map: "uptown", x: 4510.0, y: 4741.8, facing: "left" },
  village: { map: "village", x: 4508.4, y: 4801.8, facing: "left" },
} as const

export const RIDE: Record<Dest, { map: string; x: number; y: number; facing: Dir }> = {
  school: ROOMS.school,
  pace: ROOMS.pace,
  ballet: ROOMS.ballet,
  mayfair: ROOMS.mayfair,
  uptown: ROOMS.uptown,
  village: ROOMS.village,
  home: ROOMS.comeHome,
}

export function yawFromFacing(facing: Dir): number {
  if (facing === "down") return 0
  if (facing === "up") return Math.PI
  if (facing === "right") return Math.PI / 2
  return -Math.PI / 2
}

export type Wall = {
  x: number
  z: number
  w: number
  d: number
  h?: number
  color: string
  roof: string
  solid?: boolean
  visual?: "home"
  door?: { side: "n" | "s" | "e" | "w"; at: number; width: number }
}

function wallBox(x: number, z: number, w: number, d: number): AABB {
  return { minX: x, maxX: x + w, minZ: z, maxZ: z + d }
}

function hollow(b: Wall, t = 0.55): AABB[] {
  const x2 = b.x + b.w
  const z2 = b.z + b.d
  const blocks: AABB[] = []
  const spanX = (x0: number, x1: number, z0: number, z1: number, side: "n" | "s") => {
    const gap = b.door?.side === side ? b.door : undefined
    if (!gap) {
      if (x1 - x0 > 0.12) blocks.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1 })
      return
    }
    const g0 = gap.at - gap.width / 2
    const g1 = gap.at + gap.width / 2
    if (Math.min(x1, g0) - x0 > 0.12) blocks.push({ minX: x0, maxX: Math.min(x1, g0), minZ: z0, maxZ: z1 })
    if (x1 - Math.max(x0, g1) > 0.12) blocks.push({ minX: Math.max(x0, g1), maxX: x1, minZ: z0, maxZ: z1 })
  }
  const spanZ = (z0: number, z1: number, x0: number, x1: number, side: "e" | "w") => {
    const gap = b.door?.side === side ? b.door : undefined
    if (!gap) {
      if (z1 - z0 > 0.12) blocks.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1 })
      return
    }
    const g0 = gap.at - gap.width / 2
    const g1 = gap.at + gap.width / 2
    if (Math.min(z1, g0) - z0 > 0.12) blocks.push({ minX: x0, maxX: x1, minZ: z0, maxZ: Math.min(z1, g0) })
    if (z1 - Math.max(z0, g1) > 0.12) blocks.push({ minX: x0, maxX: x1, minZ: Math.max(z0, g1), maxZ: z1 })
  }
  spanX(b.x, x2, b.z, b.z + t, "n")
  spanX(b.x, x2, z2 - t, z2, "s")
  spanZ(b.z + t, z2 - t, b.x, b.x + t, "w")
  spanZ(b.z + t, z2 - t, x2 - t, x2, "e")
  return blocks
}

export const BUILDINGS: Wall[] = [
  { x: -40.4, z: 0.4, w: 12, d: 7.2, h: 6.4, color: "#8d4038", roof: "#5c2e2a", solid: true },
  { x: -28, z: 0.4, w: 12, d: 7.6, h: 3.4, color: "#efe2d0", roof: "#d5d8dc", visual: "home", door: { side: "s", at: -22, width: 2.1 } },
  { x: -14, z: 0, w: 52, d: 7.8, h: 4.2, color: "#a24b42", roof: "#6e342e" },
  // Chatham-Herald block (south of 555 Chatham St, north of Herald St)
  { x: -40, z: 16.0, w: 38, d: 5.4, h: 4.2, color: "#8e3d38", roof: "#5e2c28" },
  // Voice studio & corner cafe (east Chinatown)
  { x: 16.2, z: 15.8, w: 8.6, d: 8.2, h: 3.5, color: "#e6d3b4", roof: "#8d4540", door: { side: "w", at: 19.4, width: 2.1 } },
  { x: 26, z: 16.6, w: 12, d: 8.4, h: 3.6, color: "#e7f0e4", roof: "#1f6b45", door: { side: "n", at: 31, width: 2.2 } },
  // Herald-Fisgard block, split N-S by Dragon Alley (x=5..8.2)
  { x: -40, z: 25.6, w: 45, d: 8.0, h: 4.4, color: "#944640", roof: "#62322c" },
  { x: 8.2, z: 25.6, w: 30, d: 8.0, h: 4.4, color: "#a24b42", roof: "#6e342e" },
  // Gate of Harmonious Interest pillars spanning Fisgard St (z=34.4..37.6)
  { x: 11.4, z: 33.2, w: 2.2, d: 1.2, h: 5.2, color: "#d23b32", roof: "#e6b34a" },
  { x: 11.4, z: 37.6, w: 2.2, d: 1.2, h: 5.2, color: "#d23b32", roof: "#e6b34a" },
  // Fisgard-Pandora block, split N-S by Fan Tan Alley (x=-1.5..+1.5)
  { x: -40, z: 38.4, w: 38.5, d: 9.0, h: 4.4, color: "#8e3d38", roof: "#5e2c28" },
  { x: 1.5, z: 38.4, w: 36.7, d: 9.0, h: 4.4, color: "#7d3c38", roof: "#4e2824" },
  { x: -80, z: -2, w: 24, d: 22, h: 5, color: "#e4dcc8", roof: "#1f4d40", door: { side: "e", at: 10, width: 2.6 } },
  { x: -80, z: 34, w: 22, d: 16, h: 4, color: "#6d8f72", roof: "#3e5c48", door: { side: "e", at: 42, width: 2.4 } },
  { x: -82, z: 60, w: 30, d: 24, h: 7, color: "#d5dde6", roof: "#8ea0b4", door: { side: "e", at: 72, width: 3 } },
  { x: 50, z: -4, w: 26, d: 20, h: 4.4, color: "#2c2630", roof: "#1a1620", door: { side: "w", at: 7, width: 2.6 } },
  { x: 52, z: 26, w: 22, d: 16, h: 4.6, color: "#f3e4ea", roof: "#c47a8a", door: { side: "w", at: 34, width: 2.4 } },
  { x: 50, z: 60, w: 30, d: 24, h: 7.2, color: "#d5dde6", roof: "#8ea0b4", door: { side: "w", at: 72, width: 3 } },
]

function buildSolids(): AABB[] {
  const solids: AABB[] = [
    wallBox(-92, -16, 184, 4),
    wallBox(-92, -16, 4, 132),
    wallBox(88, -16, 4, 132),
    wallBox(-92, 110, 184, 4),
    wallBox(-34, 56, 29, 54),
    wallBox(5, 56, 29, 54),
    wallBox(-5, 74, 10, 36),
  ]
  const buildings: Wall[] = BUILDINGS
  for (const building of buildings) {
    if (building.solid || building.w < 4 || building.d < 4) solids.push(wallBox(building.x, building.z, building.w, building.d))
    else solids.push(...hollow(building))
  }
  solids.push(
    wallBox(-70, 4, 1.2, 4),
    wallBox(-58, 6, 3, 1.1),
    wallBox(56, 2, 1.2, 5),
    wallBox(66, 5, 3.2, 1.1),
    // Apartment furniture
    wallBox(-26.06, 1.1, 1.72, 2.3),
    wallBox(-26.08, 4.81, 1.75, 0.78),
    wallBox(-27.28, 5.82, 0.85, 1.55),
    wallBox(-17.11, 4.02, 0.62, 1.15),
    wallBox(-17.14, 5.84, 0.64, 0.72),
    wallBox(-19.82, 6.86, 1.25, 0.52),
    // Street props, vehicles, Gate lions, trees, and Inner Harbour seawall
    wallBox(-45.66, 24.1, 1.72, 3.8),
    wallBox(-45.66, 60.1, 1.72, 3.8),
    wallBox(43.34, 32.1, 1.72, 3.8),
    wallBox(43.34, 66.1, 1.72, 3.8),
    wallBox(-16.72, 9.98, 1.45, 0.44),
    wallBox(3.28, 10.18, 1.45, 0.44),
    wallBox(21.28, 9.98, 1.45, 0.44),
    wallBox(10.12, 33.32, 0.95, 0.95),
    wallBox(10.12, 37.72, 0.95, 0.95),
    wallBox(-34, 59.28, 68, 0.65),
    // Interior pianos, counters, racks, and kiosks
    wallBox(22.44, 18.8, 0.72, 1.6),
    wallBox(21.68, 19.16, 0.34, 0.88),
    wallBox(22.21, 16.91, 0.38, 0.38),
    wallBox(71.08, 3.08, 1.45, 1.85),
    wallBox(70.11, 3.55, 0.38, 0.9),
    wallBox(62.74, 2.74, 0.52, 0.52),
    wallBox(-75.72, 7.9, 0.65, 1.2),
    wallBox(-57.39, 7.61, 0.78, 0.78),
    wallBox(-62.1, 16.92, 4.2, 0.95),
    wallBox(-74.5, 14.9, 6.0, 3.2),
    wallBox(-75.4, 41.3, 0.4, 2.4),
    wallBox(-75.4, 45.8, 0.4, 2.4),
    wallBox(-69.4, 39.38, 2.4, 0.85),
    wallBox(-76.2, 77.4, 1.4, 3.2),
    wallBox(-65.1, 64.85, 2.2, 1.1),
    wallBox(64.8, 63.05, 2.4, 1.1),
    wallBox(60.1, 79.92, 1.8, 0.55),
  )
  for (const [tx, tz] of [[-26, 10.6], [-18.5, 10.8], [-32, 20], [-36, 44], [36, 44], [-30, 50], [28, 50], [-48, 30], [48, 30], [-48, 90], [48, 90], [0, 70]]) {
    solids.push(wallBox(tx - 0.22, tz - 0.22, 0.44, 0.44))
  }
  return solids
}

export const SOLIDS: AABB[] = buildSolids()

export function blocked(x: number, z: number, radius = 0.32): boolean {
  for (const box of SOLIDS) {
    const cx = Math.max(box.minX, Math.min(x, box.maxX))
    const cz = Math.max(box.minZ, Math.min(z, box.maxZ))
    const dx = x - cx
    const dz = z - cz
    if (dx * dx + dz * dz < radius * radius) return true
  }
  return false
}

export function freeSpot(x: number, z: number, radius = 0.32): { x: number; z: number } {
  if (!blocked(x, z, radius)) return { x, z }
  for (let ring = 0.4; ring <= 8; ring += 0.4) {
    for (let step = 0; step < 12; step++) {
      const angle = (step / 12) * Math.PI * 2
      const nx = x + Math.cos(angle) * ring
      const nz = z + Math.sin(angle) * ring
      if (!blocked(nx, nz, radius)) return { x: nx, z: nz }
    }
  }
  return { x, z }
}

export function slide(x: number, z: number, dx: number, dz: number, radius = 0.32, y = 0): { x: number; z: number } {
  let nx = x
  let nz = z
  if (!blocked(x + dx, z, radius) && !busInteriorBlocked(x + dx, z, y, radius)) nx = x + dx
  if (!blocked(nx, z + dz, radius) && !busInteriorBlocked(nx, z + dz, y, radius)) nz = z + dz
  return { x: nx, z: nz }
}

export const SPOTS: Spot[] = [
  { id: "apt_bed", x: -23.9, z: 2.2, radius: 1.5, label: "Bed" },
  { id: "apt_board", x: -20.6, z: 1.9, radius: 1.35, label: "Corkboard", decorative: true, line: "A corkboard of ordinary heroics." },
  { id: "apt_poster", x: -22, z: 1.3, radius: 1.6, label: "Poster wall" },
  { id: "apt_window", x: -18.2, z: 1.3, radius: 1.4, label: "Window" },
  { id: "apt_desk", x: -23.9, z: 5.2, radius: 1.5, label: "Desk" },
  { id: "apt_kettle", x: -17.4, z: 4.6, radius: 1.3, label: "Kettle" },
  { id: "apt_fridge", x: -17.4, z: 6.1, radius: 1.3, label: "Fridge" },
  { id: "apt_sofa", x: -25.2, z: 6.4, radius: 1.4, label: "Sofa" },
  { id: "apt_wardrobe", x: -19.2, z: 6.2, radius: 1.4, label: "Wardrobe" },
  { id: "apt_door", x: -22, z: 7.2, radius: 1.6, label: "Door out" },
  { id: "chin_home", x: -22, z: 9.2, radius: 1.8, label: "555 Chatham St" },
  { id: "chin_dragon", x: -80.035, z: -84.35, radius: 1.6, label: "Dragon Alley" },
  { id: "chin_fantan", x: -43.881, z: 11.809, radius: 1.6, label: "Fan Tan Alley" },
  { id: "chin_window11", x: -43.452, z: 42.633, radius: 1.5, label: "Kitchen window", days: [11] },
  { id: "chin_gate11", x: 0, z: 0, radius: 2.2, label: "The Gate", days: [11] },
  { id: "chin_lamp", x: -77.39, z: -62.514, radius: 1.6, label: "Flickering lamp" },
  { id: "chin_studio", x: -74.783, z: -62.281, radius: 1, label: "Voice studio", step: true },
  { id: "chin_starbucks", x: 31, z: 18.6, radius: 1.6, label: "Counter" },
  { id: "chin_bus", x: -29.04, z: -195.602, radius: 1.8, label: "Bus stop" },
  { id: "bus_routes", x: -26.966, z: -196.289, radius: 1.6, label: "Route board", script: "bus_routes" },
  { id: "studio_okada", x: -72.583, z: -56.486, radius: 1.6, label: "Amy" },
  { id: "studio_piano", x: -72.266, z: -57.906, radius: 1.5, label: "Piano" },
  { id: "studio_water", x: -71.114, z: -59.375, radius: 1.3, label: "Water" },
  { id: "studio_exit", x: -74.719, z: -59.782, radius: 0.85, label: "To the alley", step: true },
  { id: "bus_driver", x: -28.654, z: -192.346, radius: 1.8, label: "Driver", level: "lower" },
  { id: "bus_cord", x: -22.342, z: -193.41, radius: 1.5, label: "Stop cord" },
  { id: "bus_window", x: -28.287, z: -193.162, radius: 1.5, label: "Window", level: "upper" },
  { id: "school_jules", x: 4501.8, z: 4562.4, radius: 1.6, label: "Jules" },
  { id: "school_alvarez", x: 4500.4, z: 4554.6, radius: 1.6, label: "Mr. Alvarez" },
  { id: "school_cart", x: 4498.1, z: 4553.65, radius: 1.6, label: "History cart" },
  { id: "school_assembly", x: 4491.8, z: 4560.9, radius: 1.6, label: "Assembly stage", days: [10] },
  { id: "school_program10", x: 4495.4, z: 4564.3, radius: 1.5, label: "Folded program", days: [10] },
  { id: "school_lunch", x: 4506.1, z: 4565.9, radius: 1.6, label: "Lunch counter" },
  { id: "school_energy", x: 4509.3, z: 4564.7, radius: 1.5, label: "Drink fridge" },
  { id: "school_exit", x: 4510.1, z: 4560.0, radius: 1.6, label: "Front doors" },
  { id: "school_board", x: 4510.0, z: 4556.6, radius: 1.4, label: "Claremont", decorative: true, line: "Claremont Secondary. The sign is greener than the weather, and that is its job." },
  { id: "pace_ren", x: 4502.6, z: 4500.6, radius: 1.6, label: "Ren", days: [3], hideFlag: "d3.rehearse" },
  { id: "pace_ren6", x: 4502.6, z: 4500.6, radius: 1.6, label: "Ren", days: [6] },
  { id: "pace_ren21", x: 4502.6, z: 4500.6, radius: 1.6, label: "Ren", days: [21] },
  { id: "pace_ren22", x: 4502.6, z: 4500.6, radius: 1.6, label: "Ren", days: [22] },
  { id: "pace_ren23", x: 4502.6, z: 4500.6, radius: 1.6, label: "Ren", days: [23] },
  { id: "pace_ren24", x: 4502.6, z: 4500.6, radius: 1.6, label: "Ren", days: [24] },
  { id: "pace_sam", x: 4498.4, z: 4497.6, radius: 1.6, label: "Sam", days: [3], hideFlag: "d3.rehearse" },
  { id: "pace_sam17", x: 4498.4, z: 4497.6, radius: 1.6, label: "Sam", days: [17] },
  { id: "pace_sam23", x: 4498.4, z: 4497.6, radius: 1.6, label: "Sam", days: [23] },
  { id: "pace_piano", x: 4501.4, z: 4503.8, radius: 1.6, label: "Piano" },
  { id: "pace_light", x: 4503.7, z: 4503.0, radius: 1.5, label: "Work light" },
  { id: "pace_ghost", x: 4506.6, z: 4496.4, radius: 1.8, label: "Figure", days: [3], requireFlag: "d3.rehearse", hideFlag: "d3.seen" },
  { id: "pace_poster", x: 4496.0, z: 4495.7, radius: 1.4, label: "Colour test" },
  { id: "pace_costume21", x: 4496.7, z: 4504.1, radius: 1.6, label: "Costume rail", days: [21] },
  { id: "pace_exit", x: 4492.8, z: 4501.0, radius: 1.6, label: "Door" },
  { id: "harbour_rowan", x: 6, z: 55, radius: 1.7, label: "Rowan", script: "harbour_rowan" },
  { id: "ballet_pell", x: 4501.2, z: 4620.6, radius: 1.6, label: "Ms. Pell", script: "ballet_pell" },
  { id: "ballet_barre12", x: 4500.5, z: 4615.7, radius: 1.6, label: "Studio barre", days: [12] },
  { id: "ballet_mirror", x: 4506.7, z: 4619.4, radius: 1.6, label: "Studio mirror" },
  { id: "ballet_piano13", x: 4504.35, z: 4623.2, radius: 1.6, label: "Studio piano", days: [13] },
  { id: "ballet_exit", x: 4492.8, z: 4621.5, radius: 1.6, label: "Front doors" },
  { id: "mayfair_coats", x: 4493.8, z: 4675.25, radius: 1.8, label: "Coat window" },
  { id: "mayfair_pretzel", x: 4504.0, z: 4679.4, radius: 1.7, label: "Pretzel stand" },
  { id: "mayfair_canopy14", x: 4512.3, z: 4674.5, radius: 1.6, label: "Rain shelter", days: [14] },
  { id: "mayfair_exit", x: 4510.35, z: 4680.0, radius: 1.7, label: "Mall doors" },
  { id: "uptown_food", x: 4493.7, z: 4739.45, radius: 1.8, label: "Food court" },
  { id: "uptown_window", x: 4498.6, z: 4732.2, radius: 1.8, label: "Rainy window" },
  { id: "uptown_jacket16", x: 4505.6, z: 4745.6, radius: 1.5, label: "Jacket window", days: [16] },
  { id: "uptown_bench16", x: 4505.5, z: 4732.9, radius: 1.6, label: "Mall bench", days: [16] },
  { id: "uptown_exit", x: 4511.9, z: 4740.0, radius: 1.7, label: "Mall doors" },
  { id: "village_clerk", x: 4504.4, z: 4795.0, radius: 1.6, label: "Clerk", script: "village_clerk" },
  { id: "village_rack", x: 4498.0, z: 4799.9, radius: 1.7, label: "Long rack", days: [9] },
  { id: "village_tag", x: 4491.6, z: 4799.9, radius: 1.5, label: "Wool cardigan", days: [9] },
  { id: "village_exit", x: 4510.1, z: 4800.0, radius: 1.6, label: "Front doors" },
  { id: "thrift_door", x: -184.52, z: -122.18, radius: 1.8, label: "Thrift shop", decorative: true, line: "Store St. Thrift. Warm windows, a striped canopy, and a donations hatch around the corner." },
  { id: "gate_sign", x: 0, z: -3.0, radius: 1.8, label: "The Gate", decorative: true, line: "The Gate of Harmonious Interest on Fisgard Street. Red, gold, and stone lions watching Government Street." },
  { id: "fisgard_pinball", x: -96, z: -10.5, radius: 2.0, label: "516 Fisgard Arcade" },
  { id: "market_lift", x: -111.58, z: 130.2, radius: 2.2, label: "The Heritage Lift" },
  { id: "market_butter", x: -112.0, z: 154.5, radius: 2.2, label: "Butter Stacker" },
  { id: "market_trivia", x: -128.5, z: 142.6, radius: 2.4, label: "You Don't Know Victoria" },
  { id: "fantan_mystery", x: -42.627, z: 84.397, radius: 2.2, label: "Fan Tan Mystery" },
  { id: "harbour_ferry_berth", x: -194.3, z: 920.4, radius: 3.2, label: "MV Salish Crossing Ferry Berth" },
  { id: "douglas_bus_race", x: -32.2, z: -196.2, radius: 2.2, label: "Douglas Bus Race" },
  { id: "carillon_tsunami", x: -88.5, z: 991.5, radius: 3.0, label: "Carillon Tsunami Climb" },
  { id: "empress_lava", x: -66.0, z: 855.0, radius: 3.2, label: "Empress Floor Is Lava" },
  { id: "blue_bridge_dash", x: -265.0, z: 110.5, radius: 3.2, label: "Blue Bridge Dash" },
]

export const ZONES: Zone[] = [
  { id: "apartment", name: "555 Chatham · Home", music: "home", minX: -27.5, maxX: -16.2, minZ: 0.6, maxZ: 8.2 },
  { id: "studio", name: "Voice Studio", music: "home", minX: -77.572, maxX: -69.891, minZ: -60.832, maxZ: -52.511 },
  { id: "bus", name: "The bus", music: "bus", minX: -29.74, maxX: -18.14, minZ: -194.9, maxZ: -191.75 },
  { id: "claremont", name: "Claremont Secondary", music: "school", minX: 4488.8, maxX: 4511.2, minZ: 4551.8, maxZ: 4568.2 },
  { id: "pace", name: "PACE rehearsal room", music: "rehearsal", minX: 4491.8, maxX: 4508.2, minZ: 4493.8, maxZ: 4506.2 },
  { id: "ballet", name: "Victoria Academy of Ballet", music: "rehearsal", minX: 4491.8, maxX: 4508.2, minZ: 4614.3, maxZ: 4625.7 },
  { id: "village", name: "Value Village", music: "alley", minX: 4488.8, maxX: 4511.2, minZ: 4791.8, maxZ: 4808.2 },
  { id: "thrift", name: "Store St. Thrift", music: "alley", minX: -188.5, maxX: -162.5, minZ: -152.5, maxZ: -92.5 },
  { id: "mayfair", name: "Mayfair Mall", music: "school", minX: 4484.8, maxX: 4515.2, minZ: 4671.8, maxZ: 4688.2 },
  { id: "uptown", name: "Uptown Mall", music: "school", minX: 4486.8, maxX: 4513.2, minZ: 4730.8, maxZ: 4749.2 },
  { id: "fantan", name: "Fan Tan Alley", music: "alley", minX: -45.6, maxX: -41.6, minZ: 7.5, maxZ: 88.5 },
  { id: "dragon", name: "Dragon Alley", music: "alley", minX: -86.4, maxX: -70.3, minZ: -83.426, maxZ: -7.919 },
  { id: "herald", name: "Herald St · Chinatown", music: "alley", minX: -42, maxX: 40, minZ: 21.4, maxZ: 25.6 },
  { id: "fisgard", name: "Fisgard St · Chinatown", music: "alley", minX: -42, maxX: 40, minZ: 33.6, maxZ: 38.4 },
  { id: "pandora", name: "Pandora Ave · Chinatown", music: "alley", minX: -42, maxX: 40, minZ: 47.4, maxZ: 51.6 },
  { id: "harbour", name: "Inner Harbour", music: "alley", minX: -40, maxX: 40, minZ: 51.6, maxZ: 74 },
  { id: "market_square", name: "Market Square · Lower Johnson", music: "alley", minX: -145, maxX: -85, minZ: 115, maxZ: 170 },
  { id: "centennial", name: "Centennial Square · City Hall", music: "alley", minX: 90, maxX: 165, minZ: 50, maxZ: 125 },
  { id: "fisgard_west", name: "516 Fisgard · Chinatown", music: "alley", minX: -115, maxX: -60, minZ: -24, maxZ: 6 },
  { id: "harbour_ferry", name: "Inner Harbour · Ferry Berth", music: "alley", minX: -240, maxX: -145, minZ: 880, maxZ: 990 },
  { id: "blue_bridge", name: "Johnson St · The Blue Bridge", music: "alley", minX: -395, maxX: -245, minZ: 88, maxZ: 140 },
  { id: "douglas_stop", name: "Douglas Street · Bus Stop", music: "alley", minX: -48, maxX: -12, minZ: -210, maxZ: -180 },
  { id: "chinatown", name: "Chatham St · Chinatown", music: "alley", minX: -45, maxX: 44, minZ: -2, maxZ: 51.6 },
]

export function zoneAt(x: number, z: number): Zone {
  let best: Zone = ZONES[ZONES.length - 1]
  let area = Infinity
  for (const zone of ZONES) {
    if (x < zone.minX || x > zone.maxX || z < zone.minZ || z > zone.maxZ) continue
    const size = (zone.maxX - zone.minX) * (zone.maxZ - zone.minZ)
    if (size < area) {
      area = size
      best = zone
    }
  }
  return best
}

export function spotVisible(spot: Spot, day: number, flags: Record<string, boolean>): boolean {
  if (spot.days && !spot.days.includes(day)) return false
  if (spot.requireFlag && !flags[spot.requireFlag]) return false
  if (spot.hideFlag && flags[spot.hideFlag]) return false
  return true
}

export function spotById(id: string): Spot | undefined {
  return SPOTS.find((spot) => spot.id === id)
}
