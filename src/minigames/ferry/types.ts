import type { MinigamePlayerIdentity } from "../netRoom"

export type DepartmentId = "bridge" | "engine" | "galley"

export type ControlKind = "slider" | "toggle" | "button" | "dial"

export type WeatherId = "clear-day" | "coastal" | "overcast" | "storm" | "night-fog"

export type FerryPhase = "lobby" | "playing" | "debrief"

export type PlayMode = "solo" | "crew" | "departments"

export type EmergencyKind = "rogue-wave" | "foghorn-salute" | "tray-avalanche"

export interface DepartmentDef {
  id: DepartmentId
  label: string
  colour: string
}

export interface CrewRoleDef {
  id: string
  name: string
  department: DepartmentId
}

export interface ControlDef {
  id: string
  name: string
  department: DepartmentId
  kind: ControlKind
  verb: string
  positions?: string[]
}

export interface LegDef {
  id: string
  name: string
  manoeuvre: string
  callout: string
  weather: WeatherId
  durationSec: number
}

export interface FerryOrder {
  id: string
  playerId: string
  playerName: string
  ownerId: string
  ownerName: string
  roleName: string
  department: DepartmentId
  controlId: string
  controlName: string
  verb: string
  target: string
  label: string
  expiresAt: number
  durationMs: number
}

export interface FerryPlayer {
  id: string
  name: string
  roleId: string
  roleName: string
  department: DepartmentId
  standingBy: boolean
  score: number
  hits: number
  misses: number
  helmFixes: number
  emergencyHits: number
  traysCaught: number
  whaleCalls: number
  hornBlasts: number
  coffeeCalls: number
  chowderSaves: number
  missedOrders: number
  human: boolean
  panel: string[]
}

export interface FerryEmergency {
  kind: EmergencyKind
  title: string
  needed: number
  taps: number
  startedAt: number
}

export interface FerryAward {
  title: string
  playerName: string
  department: DepartmentId
  detail: string
}

export interface FerryState {
  code: string
  phase: FerryPhase
  mode: PlayMode
  hostId: string
  vipId: string
  players: FerryPlayer[]
  orders: FerryOrder[]
  hull: number
  comfort: number
  streak: number
  bestStreak: number
  score: number
  ordersNailed: number
  startedAt: number
  turnaroundSec: number
  legIndex: number
  legName: string
  manoeuvre: string
  callout: string
  weather: WeatherId
  emergency: FerryEmergency | null
  toast: string
  awards: FerryAward[]
  anchorRating: number
  mutedHint: string
}

export interface FerryLaunchOpts {
  mode?: string | null
  room?: string | null
  view?: string | null
  preview?: string | null
  playerIdentity?: MinigamePlayerIdentity
}
