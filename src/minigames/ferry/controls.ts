import type { ControlDef, CrewRoleDef, DepartmentDef, DepartmentId, LegDef } from "./types"

export const DEPARTMENTS: DepartmentDef[] = [
  { id: "bridge", label: "BRIDGE", colour: "#d4a017" },
  { id: "engine", label: "ENGINE ROOM", colour: "#4f8fd6" },
  { id: "galley", label: "CAR DECK & GALLEY", colour: "#2aa89a" },
]

export const CREW_ROLES: CrewRoleDef[] = [
  { id: "first-mate", name: "First Mate", department: "bridge" },
  { id: "deckhand", name: "Deckhand", department: "engine" },
  { id: "lookout", name: "Lookout", department: "bridge" },
  { id: "bosun", name: "Bosun", department: "bridge" },
  { id: "helmsman", name: "Helmsman", department: "bridge" },
  { id: "purser", name: "Purser", department: "galley" },
  { id: "wiper", name: "Wiper", department: "engine" },
  { id: "galley-hand", name: "Galley Hand", department: "galley" },
  { id: "oiler", name: "Oiler", department: "engine" },
  { id: "steward", name: "Steward", department: "galley" },
]

export const PANEL_SIZE = 6

export const CONTROLS: ControlDef[] = [
  { id: "engine-telegraph", name: "Engine Telegraph", department: "bridge", kind: "slider", verb: "SET", positions: ["Astern", "Stop", "Slow", "Half", "Full"] },
  { id: "helm-trim", name: "Helm Trim", department: "bridge", kind: "dial", verb: "TRIM", positions: ["Port", "Centre", "Starboard"] },
  { id: "harbour-horn", name: "Harbour Horn", department: "bridge", kind: "button", verb: "PRESS" },
  { id: "floatplane-yield", name: "Floatplane Yield", department: "bridge", kind: "button", verb: "PRESS" },
  { id: "foghorn", name: "Foghorn", department: "bridge", kind: "button", verb: "PRESS" },
  { id: "ships-bell", name: "Ship's Bell", department: "bridge", kind: "button", verb: "RING" },
  { id: "running-lights", name: "Running Lights", department: "bridge", kind: "toggle", verb: "TOGGLE", positions: ["Off", "On"] },
  { id: "searchlight", name: "Searchlight", department: "bridge", kind: "toggle", verb: "TOGGLE", positions: ["Off", "On"] },
  { id: "radar-range", name: "Radar Range", department: "bridge", kind: "dial", verb: "SET", positions: ["Near", "Harbour", "Strait"] },
  { id: "bow-thruster-port", name: "Bow Thruster Port", department: "bridge", kind: "button", verb: "PRESS" },
  { id: "bow-thruster-starboard", name: "Bow Thruster Starboard", department: "bridge", kind: "button", verb: "PRESS" },
  { id: "anchor-windlass", name: "Anchor Windlass", department: "bridge", kind: "toggle", verb: "TOGGLE", positions: ["Hold", "Heave"] },
  { id: "bridge-wipers", name: "Bridge Wipers", department: "bridge", kind: "toggle", verb: "TOGGLE", positions: ["Park", "Sweep"] },
  { id: "radio-channel", name: "Radio Channel", department: "bridge", kind: "dial", verb: "SET", positions: ["Harbour", "Traffic", "Coast"] },
  { id: "chart-lamp", name: "Chart Lamp", department: "bridge", kind: "toggle", verb: "TOGGLE", positions: ["Dim", "Bright"] },
  { id: "whistle-signal", name: "Whistle Signal", department: "bridge", kind: "button", verb: "SOUND" },
  { id: "collision-alarm", name: "Collision Alarm", department: "bridge", kind: "button", verb: "PRESS" },
  { id: "pilot-ladder", name: "Pilot Ladder", department: "bridge", kind: "toggle", verb: "TOGGLE", positions: ["Stowed", "Ready"] },
  { id: "main-rpm", name: "Main Engine RPM", department: "engine", kind: "slider", verb: "SET", positions: ["Idle", "Slow", "Cruise", "Full"] },
  { id: "fuel-transfer", name: "Fuel Transfer", department: "engine", kind: "toggle", verb: "TOGGLE", positions: ["Shut", "Open"] },
  { id: "bilge-pump", name: "Bilge Pump", department: "engine", kind: "toggle", verb: "TOGGLE", positions: ["Off", "On"] },
  { id: "cooling-water", name: "Cooling Water", department: "engine", kind: "toggle", verb: "TOGGLE", positions: ["Bypass", "Flow"] },
  { id: "generator-a", name: "Generator A", department: "engine", kind: "toggle", verb: "TOGGLE", positions: ["Off", "On"] },
  { id: "generator-b", name: "Generator B", department: "engine", kind: "toggle", verb: "TOGGLE", positions: ["Off", "On"] },
  { id: "shaft-brake", name: "Shaft Brake", department: "engine", kind: "toggle", verb: "TOGGLE", positions: ["Free", "Set"] },
  { id: "lube-pressure", name: "Lube Oil Pressure", department: "engine", kind: "dial", verb: "SET", positions: ["Low", "Normal", "High"] },
  { id: "exhaust-damper", name: "Exhaust Damper", department: "engine", kind: "slider", verb: "SET", positions: ["Closed", "Half", "Open"] },
  { id: "emergency-stop", name: "Emergency Stop", department: "engine", kind: "button", verb: "PRESS" },
  { id: "engine-klaxon", name: "Engine Klaxon", department: "engine", kind: "button", verb: "SOUND" },
  { id: "battery-bank", name: "Battery Bank", department: "engine", kind: "toggle", verb: "TOGGLE", positions: ["Isolate", "Online"] },
  { id: "steering-gear", name: "Steering Gear", department: "engine", kind: "dial", verb: "SET", positions: ["Hand", "Power", "Emergency"] },
  { id: "fire-pump", name: "Fire Pump", department: "engine", kind: "toggle", verb: "TOGGLE", positions: ["Off", "On"] },
  { id: "vent-fan", name: "Vent Fan", department: "engine", kind: "toggle", verb: "TOGGLE", positions: ["Off", "On"] },
  { id: "fuel-heater", name: "Fuel Heater", department: "engine", kind: "toggle", verb: "TOGGLE", positions: ["Off", "On"] },
  { id: "shaft-tach", name: "Shaft Tach", department: "engine", kind: "dial", verb: "SET", positions: ["Astern", "Stop", "Ahead"] },
  { id: "blackout-reset", name: "Blackout Reset", department: "engine", kind: "button", verb: "PRESS" },
  { id: "ramp-hydraulics", name: "Ramp Hydraulics", department: "galley", kind: "slider", verb: "SET", positions: ["Lower", "Hold", "Raise"] },
  { id: "car-deck-lights", name: "Car Deck Lights", department: "galley", kind: "toggle", verb: "TOGGLE", positions: ["Off", "On"] },
  { id: "tie-down-check", name: "Tie-Down Check", department: "galley", kind: "button", verb: "PRESS" },
  { id: "coffee-urn", name: "Coffee Urn", department: "galley", kind: "button", verb: "POUR" },
  { id: "chowder-kettle", name: "Chowder Kettle", department: "galley", kind: "button", verb: "STIR" },
  { id: "tray-rack-latch", name: "Tray Rack Latch", department: "galley", kind: "toggle", verb: "TOGGLE", positions: ["Open", "Latched"] },
  { id: "galley-steam", name: "Galley Steam", department: "galley", kind: "toggle", verb: "TOGGLE", positions: ["Off", "On"] },
  { id: "passenger-bell", name: "Passenger Bell", department: "galley", kind: "button", verb: "RING" },
  { id: "lifejacket-locker", name: "Lifejacket Locker", department: "galley", kind: "toggle", verb: "TOGGLE", positions: ["Shut", "Open"] },
  { id: "deck-drain", name: "Deck Drain", department: "galley", kind: "toggle", verb: "TOGGLE", positions: ["Shut", "Open"] },
  { id: "snack-warmer", name: "Snack Warmer", department: "galley", kind: "toggle", verb: "TOGGLE", positions: ["Off", "On"] },
  { id: "soup-ladle", name: "Soup Ladle", department: "galley", kind: "button", verb: "SERVE" },
  { id: "dishwasher", name: "Dishwasher", department: "galley", kind: "toggle", verb: "TOGGLE", positions: ["Idle", "Wash"] },
  { id: "galley-hood", name: "Galley Hood", department: "galley", kind: "toggle", verb: "TOGGLE", positions: ["Off", "On"] },
  { id: "ice-machine", name: "Ice Machine", department: "galley", kind: "toggle", verb: "TOGGLE", positions: ["Off", "On"] },
  { id: "passenger-count", name: "Passenger Count", department: "galley", kind: "dial", verb: "SET", positions: ["Light", "Busy", "Full"] },
  { id: "vehicle-lane-a", name: "Vehicle Lane A", department: "galley", kind: "toggle", verb: "TOGGLE", positions: ["Hold", "Load"] },
  { id: "vehicle-lane-b", name: "Vehicle Lane B", department: "galley", kind: "toggle", verb: "TOGGLE", positions: ["Hold", "Load"] },
  { id: "stern-ramp-lock", name: "Stern Ramp Lock", department: "galley", kind: "toggle", verb: "TOGGLE", positions: ["Open", "Locked"] },
]

export const LEGS: LegDef[] = [
  {
    id: "victoria-depart",
    name: "Victoria Inner Harbour Departure",
    manoeuvre: "Backing stern-first",
    callout: "BACKING STERN-FIRST INTO THE BASIN",
    weather: "clear-day",
    durationSec: 42,
  },
  {
    id: "race-rocks",
    name: "Race Rocks and Juan de Fuca Strait",
    manoeuvre: "Holding the strait course",
    callout: "RACE ROCKS LIGHT AHEAD",
    weather: "coastal",
    durationSec: 42,
  },
  {
    id: "port-angeles",
    name: "Port Angeles Timed Turnaround",
    manoeuvre: "Car-deck rush",
    callout: "PORT ANGELES TURNAROUND",
    weather: "overcast",
    durationSec: 38,
  },
  {
    id: "storm-return",
    name: "Stormy Return to Victoria",
    manoeuvre: "Squall crossing",
    callout: "SQUALL ON THE RETURN CROSSING",
    weather: "storm",
    durationSec: 42,
  },
  {
    id: "victoria-night",
    name: "Victoria Inner Harbour",
    manoeuvre: "Night berth",
    callout: "NIGHT RETURN TO INNER HARBOUR",
    weather: "night-fog",
    durationSec: 28,
  },
]

export function departmentById(id: DepartmentId): DepartmentDef {
  return DEPARTMENTS.find((item) => item.id === id) ?? DEPARTMENTS[0]
}

export function controlById(id: string): ControlDef | undefined {
  return CONTROLS.find((item) => item.id === id)
}

export function controlsForDepartment(id: DepartmentId): ControlDef[] {
  return CONTROLS.filter((item) => item.department === id)
}

export function controlsForPanel(panel: string[] | undefined, department: DepartmentId): ControlDef[] {
  const ids = panel?.length ? panel : controlsForDepartment(department).slice(0, PANEL_SIZE).map((item) => item.id)
  return ids.map((id) => controlById(id)).filter((item): item is ControlDef => Boolean(item))
}

export function formatOrderLabel(control: ControlDef, target: string): string {
  const name = control.name.toUpperCase()
  const setting = target.toUpperCase()
  if (control.kind === "button") return `${control.verb} ${name}`
  if (control.kind === "toggle") return `${control.verb} ${name} ${setting}`
  return `${control.verb} ${name} TO ${setting}`
}

export function voyageDurationSec(): number {
  return LEGS.reduce((sum, leg) => sum + leg.durationSec, 0)
}

export function roleForIndex(index: number): CrewRoleDef {
  return CREW_ROLES[index % CREW_ROLES.length]
}

export function playModeForCount(count: number, solo: boolean): "solo" | "crew" | "departments" {
  if (solo || count <= 1) return "solo"
  if (count >= 7) return "departments"
  return "crew"
}

export function maxLiveOrders(count: number): number {
  return count >= 7 ? 6 : Math.min(6, Math.max(2, count + 1))
}

export function ordersPerLeg(count: number): number {
  if (count >= 7) return 18
  if (count >= 4) return 14
  if (count >= 2) return 12
  return 10
}

export function missHullDamage(count: number): number {
  return count >= 7 ? 3 : 6
}

export function emergencyTapTarget(humanCount: number): number {
  return Math.max(6, humanCount * 4)
}
