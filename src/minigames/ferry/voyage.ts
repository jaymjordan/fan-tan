import {
  CONTROLS,
  CREW_ROLES,
  LEGS,
  PANEL_SIZE,
  controlById,
  departmentById,
  emergencyTapTarget,
  formatOrderLabel,
  maxLiveOrders,
  missHullDamage,
  ordersPerLeg,
  playModeForCount,
  roleForIndex,
} from "./controls"
import type {
  DepartmentId,
  EmergencyKind,
  FerryAward,
  FerryOrder,
  FerryPlayer,
  FerryState,
  PlayMode,
} from "./types"

let orderSeq = 1

function nowMs(): number {
  return Date.now()
}

function cloneState(state: FerryState): FerryState {
  return structuredClone(state)
}

function makePlayer(index: number, name: string, human: boolean): FerryPlayer {
  const role = roleForIndex(index)
  return {
    id: human ? `p${index + 1}` : `sim${index + 1}`,
    name,
    roleId: role.id,
    roleName: role.name,
    department: role.department,
    standingBy: false,
    score: 0,
    hits: 0,
    misses: 0,
    helmFixes: 0,
    emergencyHits: 0,
    traysCaught: 0,
    whaleCalls: 0,
    hornBlasts: 0,
    coffeeCalls: 0,
    chowderSaves: 0,
    missedOrders: 0,
    human,
    panel: [],
  }
}

export function vipIdFor(players: FerryPlayer[], hostId: string): string {
  const humans = players.filter((player) => player.human)
  return humans.find((player) => player.id !== hostId)?.id ?? hostId
}

export function canCastOff(state: FerryState, selfId: string): boolean {
  return selfId === state.hostId || selfId === state.vipId || selfId === vipIdFor(state.players, state.hostId)
}

function shuffleIds(ids: string[]): string[] {
  const next = ids.slice()
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const swap = next[i]
    next[i] = next[j]
    next[j] = swap
  }
  return next
}

export function assignPanels(players: FerryPlayer[], fresh = false): void {
  for (const player of players) {
    if (player.standingBy || fresh) player.panel = []
  }
  const used = new Set(players.flatMap((player) => player.panel))
  const pool = shuffleIds(CONTROLS.map((item) => item.id).filter((id) => !used.has(id)))
  for (const player of players) {
    if (player.standingBy) continue
    if (!fresh && player.panel.length > 0) continue
    while (player.panel.length < PANEL_SIZE && pool.length) player.panel.push(pool.shift()!)
  }
}

export function createLobbyState(code: string, hostName: string): FerryState {
  const host = makePlayer(0, hostName, true)
  host.id = "host"
  return {
    code,
    phase: "lobby",
    mode: "crew",
    hostId: host.id,
    vipId: host.id,
    players: [host],
    orders: [],
    hull: 100,
    comfort: 100,
    streak: 1,
    bestStreak: 1,
    score: 0,
    ordersNailed: 0,
    startedAt: 0,
    turnaroundSec: 0,
    legIndex: 0,
    legName: LEGS[0].name,
    manoeuvre: LEGS[0].manoeuvre,
    callout: "WHEELHOUSE LOBBY",
    weather: "clear-day",
    emergency: null,
    toast: "Share the room code, or start Solo Practice.",
    awards: [],
    anchorRating: 0,
    mutedHint: "",
  }
}

function resetPlayerStats(player: FerryPlayer): FerryPlayer {
  return {
    ...player,
    standingBy: false,
    score: 0,
    hits: 0,
    misses: 0,
    helmFixes: 0,
    emergencyHits: 0,
    traysCaught: 0,
    whaleCalls: 0,
    hornBlasts: 0,
    coffeeCalls: 0,
    chowderSaves: 0,
    missedOrders: 0,
    panel: [],
  }
}

export function resetLobbyState(state: FerryState, hostName = "First Mate"): FerryState {
  const humans = state.players.filter((player) => player.human).map(resetPlayerStats)
  const next = createLobbyState(state.code, humans[0]?.name ?? hostName)
  next.hostId = state.hostId || next.hostId
  if (humans.length) {
    next.players = humans
    if (!next.players.some((player) => player.id === next.hostId)) next.hostId = next.players[0].id
  }
  next.vipId = vipIdFor(next.players, next.hostId)
  return next
}

export function addLobbyPlayer(state: FerryState, name: string): FerryState {
  const next = cloneState(state)
  if (next.players.length >= 10) return next
  const player = makePlayer(next.players.length, name, true)
  next.players.push(player)
  next.vipId = vipIdFor(next.players, next.hostId)
  return next
}

export function seatVoyagePlayer(state: FerryState, name: string, existingId?: string): FerryState {
  const next = cloneState(state)
  if (existingId) {
    const seated = next.players.find((player) => player.id === existingId)
    if (seated) return next
  }
  const humans = next.players.filter((player) => player.human)
  if (humans.length >= 10) return next
  let inherited: string[] = []
  if (next.phase === "playing" && next.players.length >= 10) {
    const simIndex = next.players.findIndex((player) => !player.human)
    if (simIndex < 0) return next
    inherited = next.players[simIndex].panel.slice()
    next.orders = next.orders.filter((order) => order.playerId !== next.players[simIndex].id && order.ownerId !== next.players[simIndex].id)
    next.players.splice(simIndex, 1)
  }
  const player = makePlayer(humans.length, name, true)
  player.panel = inherited
  if (existingId) player.id = existingId
  if (next.phase === "playing") {
    const liveHumans = next.players.filter((item) => item.human && !item.standingBy).length
    player.standingBy = next.mode === "departments" && liveHumans >= 6
    next.players.push(player)
    assignPanels(next.players)
    refillOrders(next, nowMs())
  } else {
    next.players.push(player)
  }
  next.vipId = vipIdFor(next.players, next.hostId)
  return next
}

export function removeLobbyPlayer(state: FerryState, playerId: string): FerryState {
  const next = cloneState(state)
  if (next.phase !== "lobby" || playerId === next.hostId) return next
  next.players = next.players.filter((player) => player.id !== playerId)
  next.vipId = vipIdFor(next.players, next.hostId)
  return next
}

function fillSimCrew(players: FerryPlayer[]): FerryPlayer[] {
  const next = players.slice()
  while (next.length < 10) {
    const role = roleForIndex(next.length)
    next.push(makePlayer(next.length, role.name, false))
  }
  return next
}

function applyStandingBy(players: FerryPlayer[], mode: PlayMode): void {
  const liveCap = mode === "departments" ? 6 : players.filter((p) => p.human).length || players.length
  players.forEach((player, index) => {
    player.standingBy = mode === "departments" ? index >= liveCap : false
  })
}

function pickTarget(controlId: string): string {
  const control = controlById(controlId)
  if (!control) return "Ready"
  if (control.positions?.length) return control.positions[Math.floor(Math.random() * control.positions.length)]
  return "Ready"
}

function pickOwner(viewer: FerryPlayer, live: FerryPlayer[], solo: boolean): FerryPlayer {
  if (solo || live.filter((player) => player.human).length < 2) return viewer
  const others = live.filter((player) => player.id !== viewer.id && player.panel.length)
  const humans = others.filter((player) => player.human)
  const pool = humans.length ? humans : others
  return pool[Math.floor(Math.random() * pool.length)] ?? viewer
}

function makeOrder(player: FerryPlayer, now: number, durationMs: number, live: FerryPlayer[], solo: boolean): FerryOrder {
  const owner = pickOwner(player, live, solo)
  const panel = owner.panel.length ? owner.panel : CONTROLS.slice(0, PANEL_SIZE).map((item) => item.id)
  const controlId = panel[Math.floor(Math.random() * panel.length)] ?? CONTROLS[0].id
  const control = controlById(controlId) ?? CONTROLS[0]
  const target = pickTarget(control.id)
  return {
    id: `ord${orderSeq++}`,
    playerId: player.id,
    playerName: player.name,
    ownerId: owner.id,
    ownerName: owner.name,
    roleName: player.roleName,
    department: owner.department,
    controlId: control.id,
    controlName: control.name,
    verb: control.verb,
    target,
    label: formatOrderLabel(control, target),
    expiresAt: now + durationMs,
    durationMs,
  }
}

function livePlayers(state: FerryState): FerryPlayer[] {
  return state.players.filter((player) => !player.standingBy)
}

function refillOrders(state: FerryState, now: number): void {
  const cap = maxLiveOrders(state.players.filter((p) => p.human).length || state.players.length)
  const duration = state.mode === "departments" ? 11000 : 9000
  const busy = new Set(state.orders.map((order) => order.playerId))
  const candidates = livePlayers(state).filter((player) => !busy.has(player.id))
  candidates.sort((a, b) => Number(b.human) - Number(a.human))
  const live = livePlayers(state)
  const solo = state.mode === "solo" || state.players.filter((player) => player.human).length < 2
  while (state.orders.length < cap && candidates.length) {
    const player = candidates.shift()!
    state.orders.push(makeOrder(player, now, duration, live, solo))
  }
}

function rotateStanding(state: FerryState): void {
  if (state.mode !== "departments") return
  const humans = state.players.filter((p) => p.human)
  if (humans.length < 7) return
  const standing = humans.filter((p) => p.standingBy)
  const live = humans.filter((p) => !p.standingBy)
  if (!standing.length || !live.length) return
  const incoming = standing[0]
  const outgoing = live[live.length - 1]
  incoming.standingBy = false
  outgoing.standingBy = true
  state.orders = state.orders.filter((order) => order.playerId !== outgoing.id)
}

export function startVoyage(state: FerryState, solo: boolean): FerryState {
  const next = cloneState(state)
  const humanCount = Math.max(1, next.players.filter((p) => p.human).length)
  next.mode = playModeForCount(humanCount, solo)
  if (solo || next.mode === "solo") {
    next.players = fillSimCrew(next.players.filter((p) => p.human).slice(0, 1))
    next.mode = "solo"
  }
  applyStandingBy(next.players, next.mode)
  assignPanels(next.players, true)
  next.vipId = vipIdFor(next.players, next.hostId)
  next.phase = "playing"
  next.hull = 100
  next.comfort = 100
  next.streak = 1
  next.bestStreak = 1
  next.score = 0
  next.ordersNailed = 0
  next.startedAt = nowMs()
  next.turnaroundSec = 0
  next.legIndex = 0
  next.legName = LEGS[0].name
  next.manoeuvre = LEGS[0].manoeuvre
  next.callout = LEGS[0].callout
  next.weather = LEGS[0].weather
  next.orders = []
  next.emergency = null
  next.toast = "BACKING STERN-FIRST"
  next.awards = []
  next.anchorRating = 0
  refillOrders(next, nowMs())
  return next
}

function bumpStreak(state: FerryState): void {
  const nailed = state.ordersNailed
  state.streak = nailed >= 18 ? 4 : nailed >= 10 ? 3 : nailed >= 4 ? 2 : 1
  state.bestStreak = Math.max(state.bestStreak, state.streak)
}

function noteControlStats(player: FerryPlayer, controlId: string): void {
  if (controlId === "helm-trim") player.helmFixes += 1
  if (controlId === "foghorn" || controlId === "harbour-horn" || controlId === "whistle-signal") player.hornBlasts += 1
  if (controlId === "coffee-urn") player.coffeeCalls += 1
  if (controlId === "chowder-kettle" || controlId === "soup-ladle") player.chowderSaves += 1
  if (controlId === "floatplane-yield" || controlId === "radar-range") player.whaleCalls += 1
}

export function applyControl(
  state: FerryState,
  playerId: string,
  controlId: string,
  value: string,
): FerryState {
  const next = cloneState(state)
  if (next.phase !== "playing") return next
  const player = next.players.find((item) => item.id === playerId)
  if (!player || player.standingBy) return next
  const order = next.orders.find((item) => (item.ownerId || item.playerId) === playerId && item.controlId === controlId)
  if (!order) return next
  const control = controlById(controlId)
  const ok = !control?.positions?.length || value === order.target || control.kind === "button"
  if (!ok && control?.kind !== "button") {
    next.toast = `${player.roleName} needs ${order.target}`
    return next
  }
  next.orders = next.orders.filter((item) => item.id !== order.id)
  player.hits += 1
  next.ordersNailed += 1
  bumpStreak(next)
  const gained = 100 * next.streak
  player.score += gained
  next.score += gained
  noteControlStats(player, controlId)
  next.toast = `${player.roleName} nailed ${order.controlName}`
  refillOrders(next, nowMs())
  return next
}

function missOrder(state: FerryState, order: FerryOrder): void {
  const player = state.players.find((item) => item.id === order.playerId)
  if (player) {
    player.misses += 1
    player.missedOrders += 1
  }
  const humans = state.players.filter((p) => p.human).length || 1
  state.hull = Math.max(0, state.hull - missHullDamage(humans))
  state.comfort = Math.max(0, state.comfort - (humans >= 7 ? 2 : 4))
  state.streak = 1
  state.toast = `${order.roleName} missed ${order.controlName}`
}

export function startEmergency(state: FerryState, kind: EmergencyKind): FerryState {
  const next = cloneState(state)
  const humans = Math.max(1, next.players.filter((p) => p.human).length)
  const titles: Record<EmergencyKind, string> = {
    "rogue-wave": "ROGUE WAVE BRACE",
    "foghorn-salute": "FOGHORN SALUTE",
    "tray-avalanche": "CAFETERIA TRAY AVALANCHE",
  }
  next.emergency = {
    kind,
    title: titles[kind],
    needed: emergencyTapTarget(humans),
    taps: 0,
    startedAt: nowMs(),
  }
  next.toast = titles[kind]
  next.callout = titles[kind]
  return next
}

export function tapEmergency(state: FerryState, playerId: string): FerryState {
  const next = cloneState(state)
  if (!next.emergency || next.phase !== "playing") return next
  const player = next.players.find((item) => item.id === playerId)
  if (!player) return next
  next.emergency.taps += 1
  player.emergencyHits += 1
  if (next.emergency.kind === "tray-avalanche") player.traysCaught += 1
  if (next.emergency.taps >= next.emergency.needed) {
    next.score += 400 * next.streak
    next.toast = `${next.emergency.title} cleared`
    next.emergency = null
    next.callout = LEGS[next.legIndex]?.callout ?? next.callout
  }
  return next
}

function finishVoyage(state: FerryState): void {
  state.phase = "debrief"
  state.orders = []
  state.emergency = null
  state.callout = "VOYAGE DEBRIEF"
  state.legName = "Victoria Inner Harbour"
  const ratingHull = state.hull >= 90 ? 2 : state.hull >= 70 ? 1 : 0
  const ratingComfort = state.comfort >= 90 ? 2 : state.comfort >= 70 ? 1 : 0
  const ratingOrders = state.ordersNailed >= 40 ? 1 : 0
  state.anchorRating = Math.max(1, Math.min(5, 1 + ratingHull + ratingComfort + ratingOrders))
  state.awards = buildAwards(state.players)
  state.toast = "Round trip complete. Made fast in Victoria Inner Harbour."
}

function bestBy(players: FerryPlayer[], pick: (player: FerryPlayer) => number): FerryPlayer {
  return players.slice().sort((a, b) => pick(b) - pick(a) || a.name.localeCompare(b.name))[0]
}

function buildAwards(players: FerryPlayer[]): FerryAward[] {
  if (!players.length) return []
  const rows: Array<[string, (p: FerryPlayer) => number, (p: FerryPlayer) => string]> = [
    ["Steadiest Helm", (p) => p.helmFixes, (p) => `${p.helmFixes} helm corrections`],
    ["Panic Button Champion", (p) => p.emergencyHits, (p) => `${p.emergencyHits} emergency hits`],
    ["Tray Acrobat", (p) => p.traysCaught, (p) => `${p.traysCaught} trays caught`],
    ["Whale Whisperer", (p) => p.whaleCalls, (p) => `${p.whaleCalls} whale ${p.whaleCalls === 1 ? "call" : "calls"}`],
    ["Foghorn Virtuoso", (p) => p.hornBlasts, (p) => `${p.hornBlasts} horn blasts`],
    ["Chowder Commander", (p) => p.chowderSaves, (p) => `${p.chowderSaves} chowder saves`],
    ["Galley Hero", (p) => p.coffeeCalls, (p) => `${p.coffeeCalls} coffee urn calls`],
    ["Seagull Magnet", (p) => p.missedOrders, (p) => `${p.missedOrders} missed orders`],
  ]
  return rows.map(([title, pick, detail]) => {
    const player = bestBy(players, pick)
    return {
      title,
      playerName: player.roleName,
      department: player.department,
      detail: detail(player),
    }
  })
}

export function tickVoyage(state: FerryState, dt: number, now = nowMs()): FerryState {
  const next = cloneState(state)
  if (next.phase !== "playing") return next
  const expired = next.orders.filter((order) => order.expiresAt <= now)
  for (const order of expired) missOrder(next, order)
  next.orders = next.orders.filter((order) => order.expiresAt > now)

  if (next.emergency && now - next.emergency.startedAt > 9000) {
    next.hull = Math.max(0, next.hull - 8)
    next.comfort = Math.max(0, next.comfort - 6)
    next.toast = `${next.emergency.title} timed out`
    next.emergency = null
  }

  const humans = next.players.filter((p) => p.human)
  for (const player of next.players) {
    if (player.human) continue
    const order = next.orders.find((item) => (item.ownerId || item.playerId) === player.id)
    if (order && now > order.expiresAt - order.durationMs + 1800 + Math.random() * 2200) {
      const applied = applyControl(next, player.id, order.controlId, order.target)
      Object.assign(next, applied)
    }
  }

  if (next.emergency) {
    for (const player of next.players) {
      if (!player.human && Math.random() < dt * 1.8) {
        const tapped = tapEmergency(next, player.id)
        Object.assign(next, tapped)
      }
    }
  }

  const elapsed = (now - next.startedAt) / 1000
  let acc = 0
  let legIndex = 0
  for (let i = 0; i < LEGS.length; i++) {
    acc += LEGS[i].durationSec
    if (elapsed < acc) {
      legIndex = i
      break
    }
    legIndex = i
  }
  if (elapsed >= LEGS.reduce((sum, leg) => sum + leg.durationSec, 0) || next.hull <= 0) {
    finishVoyage(next)
    return next
  }

  if (legIndex !== next.legIndex) {
    next.legIndex = legIndex
    const leg = LEGS[legIndex]
    next.legName = leg.name
    next.manoeuvre = leg.manoeuvre
    next.callout = leg.callout
    next.weather = leg.weather
    next.toast = leg.callout
    if (leg.id === "port-angeles") next.turnaroundSec = Math.max(3, Math.round(LEGS[2].durationSec * 0.08))
    rotateStanding(next)
    const kinds: EmergencyKind[] = ["rogue-wave", "foghorn-salute", "tray-avalanche"]
    const started = startEmergency(next, kinds[(legIndex - 1) % kinds.length])
    Object.assign(next, started)
  } else if (!next.emergency && Math.random() < dt * 0.035) {
    const kinds: EmergencyKind[] = ["rogue-wave", "foghorn-salute", "tray-avalanche"]
    const started = startEmergency(next, kinds[Math.floor(Math.random() * kinds.length)])
    Object.assign(next, started)
  }

  const targetOrders = ordersPerLeg(humans.length || 1)
  if (next.ordersNailed < targetOrders * (next.legIndex + 1)) refillOrders(next, now)
  else refillOrders(next, now)

  if (next.weather === "storm") next.comfort = Math.max(0, next.comfort - dt * 0.15)
  return next
}

export function previewDebrief(state: FerryState): FerryState {
  const next = startVoyage(state, true)
  next.ordersNailed = 143
  next.bestStreak = 143
  next.hull = 100
  next.comfort = 100
  next.score = 105488
  next.turnaroundSec = 3
  next.players.forEach((player, index) => {
    player.helmFixes = index === 0 ? 27 : 0
    player.emergencyHits = index === 1 ? 11 : 0
    player.traysCaught = index === 2 ? 12 : 0
    player.whaleCalls = index === 3 ? 1 : 0
    player.hornBlasts = index === 4 ? 0 : 0
    player.chowderSaves = index === 5 ? 5 : index === 8 ? 2 : 0
    player.coffeeCalls = index === 6 ? 0 : 0
    player.missedOrders = index === 7 ? 0 : 0
    player.score = 1000 + index * 50
  })
  finishVoyage(next)
  return next
}

export function orderTimeLeft(order: FerryOrder, now = nowMs()): number {
  return Math.max(0, (order.expiresAt - now) / order.durationMs)
}

export function departmentColour(id: DepartmentId): string {
  return departmentById(id).colour
}

export { CREW_ROLES, LEGS, formatOrderLabel }
