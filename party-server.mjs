import { randomBytes, randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import http from "node:http"
import { fileURLToPath } from "node:url"

const HTML = fileURLToPath(new URL("./dist/index.html", import.meta.url))
const STOPS = ["gate", "fantan", "parliament", "causeway"]
const ROOM_AGE_MS = 12 * 60 * 60 * 1000
const MAX_MEMBERS = 10
const POSE_TTL_MS = 20 * 1000
const MAX_BODY_BYTES = 32768
const MAX_CHAT_HISTORY = 80
const MAX_DM_HISTORY = 200
const CHAT_RATE_LIMIT_MS = 5000
const CHAT_RATE_LIMIT_COUNT = 5
const SIGNAL_KINDS = new Set(["offer", "answer", "ice", "voice_state"])
const rooms = new Map()
const ferryRooms = new Map()

const FERRY_ROLES = [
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
const FERRY_PANEL_SIZE = 6

const FERRY_CONTROLS = [
  { id: "engine-telegraph", name: "Engine Telegraph", department: "bridge", verb: "SET", positions: ["Astern", "Stop", "Slow", "Half", "Full"] },
  { id: "helm-trim", name: "Helm Trim", department: "bridge", verb: "TRIM", positions: ["Port", "Centre", "Starboard"] },
  { id: "harbour-horn", name: "Harbour Horn", department: "bridge", verb: "PRESS" },
  { id: "floatplane-yield", name: "Floatplane Yield", department: "bridge", verb: "PRESS" },
  { id: "foghorn", name: "Foghorn", department: "bridge", verb: "PRESS" },
  { id: "ships-bell", name: "Ship's Bell", department: "bridge", verb: "RING" },
  { id: "running-lights", name: "Running Lights", department: "bridge", verb: "TOGGLE", positions: ["Off", "On"] },
  { id: "searchlight", name: "Searchlight", department: "bridge", verb: "TOGGLE", positions: ["Off", "On"] },
  { id: "radar-range", name: "Radar Range", department: "bridge", verb: "SET", positions: ["Near", "Harbour", "Strait"] },
  { id: "bow-thruster-port", name: "Bow Thruster Port", department: "bridge", verb: "PRESS" },
  { id: "bow-thruster-starboard", name: "Bow Thruster Starboard", department: "bridge", verb: "PRESS" },
  { id: "anchor-windlass", name: "Anchor Windlass", department: "bridge", verb: "TOGGLE", positions: ["Hold", "Heave"] },
  { id: "bridge-wipers", name: "Bridge Wipers", department: "bridge", verb: "TOGGLE", positions: ["Park", "Sweep"] },
  { id: "radio-channel", name: "Radio Channel", department: "bridge", verb: "SET", positions: ["Harbour", "Traffic", "Coast"] },
  { id: "chart-lamp", name: "Chart Lamp", department: "bridge", verb: "TOGGLE", positions: ["Dim", "Bright"] },
  { id: "whistle-signal", name: "Whistle Signal", department: "bridge", verb: "SOUND" },
  { id: "collision-alarm", name: "Collision Alarm", department: "bridge", verb: "PRESS" },
  { id: "pilot-ladder", name: "Pilot Ladder", department: "bridge", verb: "TOGGLE", positions: ["Stowed", "Ready"] },
  { id: "main-rpm", name: "Main Engine RPM", department: "engine", verb: "SET", positions: ["Idle", "Slow", "Cruise", "Full"] },
  { id: "fuel-transfer", name: "Fuel Transfer", department: "engine", verb: "TOGGLE", positions: ["Shut", "Open"] },
  { id: "bilge-pump", name: "Bilge Pump", department: "engine", verb: "TOGGLE", positions: ["Off", "On"] },
  { id: "cooling-water", name: "Cooling Water", department: "engine", verb: "TOGGLE", positions: ["Bypass", "Flow"] },
  { id: "generator-a", name: "Generator A", department: "engine", verb: "TOGGLE", positions: ["Off", "On"] },
  { id: "generator-b", name: "Generator B", department: "engine", verb: "TOGGLE", positions: ["Off", "On"] },
  { id: "shaft-brake", name: "Shaft Brake", department: "engine", verb: "TOGGLE", positions: ["Free", "Set"] },
  { id: "lube-pressure", name: "Lube Oil Pressure", department: "engine", verb: "SET", positions: ["Low", "Normal", "High"] },
  { id: "exhaust-damper", name: "Exhaust Damper", department: "engine", verb: "SET", positions: ["Closed", "Half", "Open"] },
  { id: "emergency-stop", name: "Emergency Stop", department: "engine", verb: "PRESS" },
  { id: "engine-klaxon", name: "Engine Klaxon", department: "engine", verb: "SOUND" },
  { id: "battery-bank", name: "Battery Bank", department: "engine", verb: "TOGGLE", positions: ["Isolate", "Online"] },
  { id: "steering-gear", name: "Steering Gear", department: "engine", verb: "SET", positions: ["Hand", "Power", "Emergency"] },
  { id: "fire-pump", name: "Fire Pump", department: "engine", verb: "TOGGLE", positions: ["Off", "On"] },
  { id: "vent-fan", name: "Vent Fan", department: "engine", verb: "TOGGLE", positions: ["Off", "On"] },
  { id: "fuel-heater", name: "Fuel Heater", department: "engine", verb: "TOGGLE", positions: ["Off", "On"] },
  { id: "shaft-tach", name: "Shaft Tach", department: "engine", verb: "SET", positions: ["Astern", "Stop", "Ahead"] },
  { id: "blackout-reset", name: "Blackout Reset", department: "engine", verb: "PRESS" },
  { id: "ramp-hydraulics", name: "Ramp Hydraulics", department: "galley", verb: "SET", positions: ["Lower", "Hold", "Raise"] },
  { id: "car-deck-lights", name: "Car Deck Lights", department: "galley", verb: "TOGGLE", positions: ["Off", "On"] },
  { id: "tie-down-check", name: "Tie-Down Check", department: "galley", verb: "PRESS" },
  { id: "coffee-urn", name: "Coffee Urn", department: "galley", verb: "POUR" },
  { id: "chowder-kettle", name: "Chowder Kettle", department: "galley", verb: "STIR" },
  { id: "tray-rack-latch", name: "Tray Rack Latch", department: "galley", verb: "TOGGLE", positions: ["Open", "Latched"] },
  { id: "galley-steam", name: "Galley Steam", department: "galley", verb: "TOGGLE", positions: ["Off", "On"] },
  { id: "passenger-bell", name: "Passenger Bell", department: "galley", verb: "RING" },
  { id: "lifejacket-locker", name: "Lifejacket Locker", department: "galley", verb: "TOGGLE", positions: ["Shut", "Open"] },
  { id: "deck-drain", name: "Deck Drain", department: "galley", verb: "TOGGLE", positions: ["Shut", "Open"] },
  { id: "snack-warmer", name: "Snack Warmer", department: "galley", verb: "TOGGLE", positions: ["Off", "On"] },
  { id: "soup-ladle", name: "Soup Ladle", department: "galley", verb: "SERVE" },
  { id: "dishwasher", name: "Dishwasher", department: "galley", verb: "TOGGLE", positions: ["Idle", "Wash"] },
  { id: "galley-hood", name: "Galley Hood", department: "galley", verb: "TOGGLE", positions: ["Off", "On"] },
  { id: "ice-machine", name: "Ice Machine", department: "galley", verb: "TOGGLE", positions: ["Off", "On"] },
  { id: "passenger-count", name: "Passenger Count", department: "galley", verb: "SET", positions: ["Light", "Busy", "Full"] },
  { id: "vehicle-lane-a", name: "Vehicle Lane A", department: "galley", verb: "TOGGLE", positions: ["Hold", "Load"] },
  { id: "vehicle-lane-b", name: "Vehicle Lane B", department: "galley", verb: "TOGGLE", positions: ["Hold", "Load"] },
  { id: "stern-ramp-lock", name: "Stern Ramp Lock", department: "galley", verb: "TOGGLE", positions: ["Open", "Locked"] },
]

const FERRY_LEGS = [
  { name: "Victoria Inner Harbour Departure", manoeuvre: "Backing stern-first", callout: "BACKING STERN-FIRST INTO THE BASIN", weather: "clear-day", durationSec: 42 },
  { name: "Race Rocks and Juan de Fuca Strait", manoeuvre: "Holding the strait course", callout: "RACE ROCKS LIGHT AHEAD", weather: "coastal", durationSec: 42 },
  { name: "Port Angeles Timed Turnaround", manoeuvre: "Car-deck rush", callout: "PORT ANGELES TURNAROUND", weather: "overcast", durationSec: 38 },
  { name: "Stormy Return to Victoria", manoeuvre: "Squall crossing", callout: "SQUALL ON THE RETURN CROSSING", weather: "storm", durationSec: 42 },
  { name: "Victoria Inner Harbour", manoeuvre: "Night berth", callout: "NIGHT RETURN TO INNER HARBOUR", weather: "night-fog", durationSec: 28 },
]

function ferryFormatLabel(control, target) {
  const name = String(control.name ?? "").toUpperCase()
  const setting = String(target ?? "").toUpperCase()
  if (!control.positions?.length) return `${control.verb} ${name}`
  if (control.positions.length === 2) return `${control.verb} ${name} ${setting}`
  return `${control.verb} ${name} TO ${setting}`
}

function ferryShuffle(ids) {
  const next = ids.slice()
  for (let i = next.length - 1; i > 0; i--) {
    const j = randomBytes(1)[0] % (i + 1)
    const swap = next[i]
    next[i] = next[j]
    next[j] = swap
  }
  return next
}

function ferryVipId(room) {
  const humans = room.players.filter((player) => player.human)
  return humans.find((player) => player.id !== room.hostId)?.id ?? room.hostId
}

function ferryCanCastOff(room, memberId) {
  return memberId === room.hostId || memberId === ferryVipId(room)
}

function ferryAssignPanels(room, fresh = false) {
  for (const player of room.players) {
    if (player.standingBy || fresh) player.panel = []
  }
  const used = new Set(room.players.flatMap((player) => player.panel ?? []))
  const pool = ferryShuffle(FERRY_CONTROLS.map((item) => item.id).filter((id) => !used.has(id)))
  for (const player of room.players) {
    if (player.standingBy) continue
    if (!player.panel) player.panel = []
    if (!fresh && player.panel.length > 0) continue
    while (player.panel.length < FERRY_PANEL_SIZE && pool.length) player.panel.push(pool.shift())
  }
}

function allowedOriginsList() {
  const raw = process.env.ALLOWED_ORIGINS
  if (!raw || !raw.trim()) return null
  const list = raw.split(",").map((item) => item.trim()).filter(Boolean)
  return list.length ? list : null
}

function isLoopbackHost(hostname) {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1"
}

function applyCors(req, res) {
  const origin = req.headers.origin
  const allowed = allowedOriginsList()
  if (!allowed) {
    if (origin) {
      try {
        const originUrl = new URL(origin)
        const reqHost = (req.headers.host ?? "").split(":")[0]
        if (originUrl.host !== req.headers.host && !(isLoopbackHost(originUrl.hostname) && isLoopbackHost(reqHost))) {
          return false
        }
      } catch {
        return false
      }
    }
    return true
  }
  if (!origin) return true
  const normalizedOrigin = origin.replace(/\/$/, "")
  let sameHost = false
  try {
    sameHost = new URL(origin).host === req.headers.host
  } catch {
    return false
  }
  const wildcard = allowed.includes("*")
  if (!wildcard && !sameHost && !allowed.some((item) => item.replace(/\/$/, "") === normalizedOrigin)) return false
  res.setHeader("Access-Control-Allow-Origin", wildcard ? "*" : normalizedOrigin)
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
  res.setHeader("Access-Control-Allow-Headers", "Content-Type")
  res.setHeader("Vary", "Origin")
  return true
}

function sanitizeText(value, maxLen) {
  if (typeof value !== "string") return null
  const cleaned = value.replace(/[\x00-\x1f\x7f]/g, " ").trim().replace(/\s+/g, " ").slice(0, maxLen)
  return cleaned || null
}

function code() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
  return [...randomBytes(8)].map((byte) => alphabet[byte % alphabet.length]).join("")
}

function send(res, status, value) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" })
  res.end(JSON.stringify(value))
}

function cleanRooms() {
  const now = Date.now()
  for (const [id, room] of rooms) if (now - room.touched > ROOM_AGE_MS) rooms.delete(id)
  for (const [id, room] of ferryRooms) if (now - room.touched > ROOM_AGE_MS) ferryRooms.delete(id)
}

function nameOf(value) {
  if (typeof value !== "string") return null
  const name = value.trim().replace(/\s+/g, " ").slice(0, 18)
  return name || null
}

async function bodyOf(req) {
  let text = ""
  for await (const chunk of req) {
    text += chunk
    if (text.length > MAX_BODY_BYTES) throw new Error("Request too large")
  }
  return JSON.parse(text)
}

function access(roomCode, token) {
  if (typeof roomCode !== "string" || typeof token !== "string") return null
  const room = rooms.get(roomCode.toUpperCase())
  const member = room?.members.find((item) => item.token === token)
  if (!room || !member) return null
  room.touched = Date.now()
  return { room, member }
}

function state(room) {
  return {
    code: room.code,
    members: room.members.map(({ id, name, visits }) => ({ id, name, visits })),
  }
}

function posesPayload(room, selfId) {
  const cutoff = Date.now() - POSE_TTL_MS
  return {
    code: room.code,
    selfId,
    members: room.members
      .filter((m) => m.id !== selfId && m.pose && m.poseAt >= cutoff)
      .map(({ id, name, pose, poseAt }) => ({ id, name, pose, poseAt })),
  }
}

function broadcastPoses(room) {
  if (!room.streams?.size) return
  for (const client of room.streams) {
    if (client.res.writableEnded) {
      room.streams.delete(client)
      continue
    }
    client.res.write(`event: poses\ndata: ${JSON.stringify(posesPayload(room, client.memberId))}\n\n`)
  }
}

function racePayload(room, selfId) {
  const cutoff = Date.now() - POSE_TTL_MS
  return {
    code: room.code,
    selfId,
    startAt: room.raceStartAt ?? 0,
    racers: room.members
      .filter((m) => m.race && m.raceAt >= cutoff)
      .map(({ id, name, race, raceAt }) => ({ id, name, race, raceAt })),
  }
}

function broadcastRace(room) {
  if (!room.streams?.size) return
  for (const client of room.streams) {
    if (client.res.writableEnded) {
      room.streams.delete(client)
      continue
    }
    client.res.write(`event: race\ndata: ${JSON.stringify(racePayload(room, client.memberId))}\n\n`)
  }
}

function sanitizeRace(input) {
  return {
    dist: clampNum(input?.dist, 0, 5000, 0),
    laneX: clampNum(input?.laneX, -1, 1, 0),
    speed: clampNum(input?.speed, 0, 80, 0),
    finishedSec: typeof input?.finishedSec === "number" && Number.isFinite(input.finishedSec) ? Math.max(0, input.finishedSec) : null,
    attack: typeof input?.attack === "string" ? input.attack.slice(0, 32) : "",
    attackLane: clampNum(input?.attackLane, -1, 1, 0),
    attackDist: clampNum(input?.attackDist, 0, 5000, 0),
  }
}

function liftPayload(room, selfId) {
  const cutoff = Date.now() - POSE_TTL_MS
  return {
    code: room.code,
    selfId,
    startAt: room.liftStartAt ?? 0,
    floors: Array.isArray(room.liftFloors) ? room.liftFloors : [0, 1, 2, 3, 4],
    players: room.members
      .filter((m) => m.lift && m.liftAt >= cutoff)
      .map(({ id, name, lift, liftAt }) => ({ id, name, lift, liftAt })),
  }
}

function broadcastLift(room) {
  if (!room.streams?.size) return
  for (const client of room.streams) {
    if (client.res.writableEnded) {
      room.streams.delete(client)
      continue
    }
    client.res.write(`event: lift\ndata: ${JSON.stringify(liftPayload(room, client.memberId))}\n\n`)
  }
}

function sanitizeLift(input) {
  return {
    x: clampNum(input?.x, -1, 1, 0),
    y: clampNum(input?.y, -1, 2, 0),
    alive: input?.alive !== false,
    floor: Math.round(clampNum(input?.floor, 0, 5, 0)),
    score: Math.round(clampNum(input?.score, 0, 100000, 0)),
  }
}

function butterPayload(room, selfId) {
  const cutoff = Date.now() - POSE_TTL_MS
  return {
    code: room.code,
    selfId,
    startAt: room.butterStartAt ?? 0,
    endAt: room.butterEndAt ?? 0,
    players: room.members
      .filter((m) => m.butter && m.butterAt >= cutoff)
      .map(({ id, name, butter, butterAt }) => ({ id, name, butter, butterAt })),
  }
}

function broadcastButter(room) {
  if (!room.streams?.size) return
  for (const client of room.streams) {
    if (client.res.writableEnded) {
      room.streams.delete(client)
      continue
    }
    client.res.write(`event: butter\ndata: ${JSON.stringify(butterPayload(room, client.memberId))}\n\n`)
  }
}

function sanitizeButter(input) {
  return {
    heightM: clampNum(input?.heightM, 0, 100, 0),
    pieces: Math.round(clampNum(input?.pieces, 0, 500, 0)),
    collapsed: input?.collapsed === true,
  }
}

function triviaPayload(room, selfId) {
  const cutoff = Date.now() - POSE_TTL_MS * 15
  const tr = room.trivia ?? { seed: 1, startAt: 0, lies: {}, screwTargetId: null, screwerId: null, screwAt: 0 }
  return {
    code: room.code,
    selfId,
    seed: tr.seed,
    startAt: tr.startAt,
    lies: Object.values(tr.lies ?? {}),
    screwTargetId: tr.screwTargetId ?? null,
    screwerId: tr.screwerId ?? null,
    screwAt: tr.screwAt ?? 0,
    players: room.members
      .filter((m) => m.trivia && m.triviaAt >= cutoff)
      .map(({ id, name, trivia, triviaAt }) => ({ id, name, trivia, triviaAt })),
  }
}

function broadcastTrivia(room) {
  if (!room.streams?.size) return
  for (const client of room.streams) {
    if (client.res.writableEnded) {
      room.streams.delete(client)
      continue
    }
    client.res.write(`event: trivia\ndata: ${JSON.stringify(triviaPayload(room, client.memberId))}\n\n`)
  }
}

function mysteryPayload(room, selfId) {
  const cutoff = Date.now() - POSE_TTL_MS * 15
  const my = room.mystery ?? { seed: 1, startAt: 0, roles: {}, droppedLantern: null, winner: null, winReason: "" }
  const revealed = Boolean(my.winner)
  const selfRole = my.roles?.[selfId] ?? "innocent"
  return {
    code: room.code,
    selfId,
    selfRole,
    seed: my.seed,
    startAt: my.startAt,
    droppedLantern: my.droppedLantern ?? null,
    winner: my.winner ?? null,
    winReason: my.winReason ?? "",
    roles: revealed ? my.roles ?? {} : {},
    players: room.members
      .filter((m) => m.mystery && m.mysteryAt >= cutoff)
      .map(({ id, name, mystery, mysteryAt }) => ({
        id,
        name,
        mystery: {
          x: mystery.x,
          y: mystery.y,
          alive: mystery.alive,
          armed: mystery.armed,
          coins: mystery.coins,
          hero: Boolean(mystery.hero),
          role: revealed || id === selfId ? my.roles?.[id] ?? "innocent" : undefined,
        },
        mysteryAt,
      })),
  }
}

function broadcastMystery(room) {
  if (!room.streams?.size) return
  for (const client of room.streams) {
    if (client.res.writableEnded) {
      room.streams.delete(client)
      continue
    }
    client.res.write(`event: mystery\ndata: ${JSON.stringify(mysteryPayload(room, client.memberId))}\n\n`)
  }
}

function ferryCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ"
  return [...randomBytes(4)].map((byte) => alphabet[byte % alphabet.length]).join("")
}

function ferryPlayer(index, name, human) {
  const role = FERRY_ROLES[index % FERRY_ROLES.length]
  return {
    id: randomUUID(),
    token: human ? randomBytes(24).toString("base64url") : "",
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

function ferryPublicPlayer(player) {
  const { token, ...rest } = player
  return rest
}

function ferryMode(room) {
  const humans = room.players.filter((p) => p.human).length
  if (room.solo || humans <= 1) return "solo"
  if (humans >= 7) return "departments"
  return "crew"
}

function ferryState(room) {
  tickFerry(room)
  return {
    code: room.code,
    phase: room.phase,
    mode: room.mode,
    hostId: room.hostId,
    vipId: ferryVipId(room),
    players: room.players.map(ferryPublicPlayer),
    orders: room.orders,
    hull: room.hull,
    comfort: room.comfort,
    streak: room.streak,
    bestStreak: room.bestStreak,
    score: room.score,
    ordersNailed: room.ordersNailed,
    startedAt: room.startedAt,
    turnaroundSec: room.turnaroundSec,
    legIndex: room.legIndex,
    legName: room.legName,
    manoeuvre: room.manoeuvre,
    callout: room.callout,
    weather: room.weather,
    emergency: room.emergency,
    toast: room.toast,
    awards: room.awards,
    anchorRating: room.anchorRating,
    mutedHint: "",
    departments: room.mode === "departments",
    maxLiveOrders: room.mode === "departments" ? 6 : Math.min(6, Math.max(2, room.players.filter((p) => p.human).length + 1)),
    missHullDamage: room.players.filter((p) => p.human).length >= 7 ? 3 : 6,
  }
}

function makeFerryRoom(hostName, solo = false) {
  const host = ferryPlayer(0, hostName, true)
  const room = {
    code: ferryCode(),
    hostId: host.id,
    solo,
    phase: "lobby",
    mode: solo ? "solo" : "crew",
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
    legName: FERRY_LEGS[0].name,
    manoeuvre: FERRY_LEGS[0].manoeuvre,
    callout: "WHEELHOUSE LOBBY",
    weather: "clear-day",
    emergency: null,
    toast: "Share the room code, or start Solo Practice.",
    awards: [],
    anchorRating: 0,
    lastTick: Date.now(),
    orderSeq: 1,
    streams: new Set(),
    touched: Date.now(),
  }
  while (ferryRooms.has(room.code) || rooms.has(room.code)) room.code = ferryCode()
  ferryRooms.set(room.code, room)
  return { room, host }
}

function ferryAccess(roomCode, token) {
  if (typeof roomCode !== "string" || typeof token !== "string") return null
  const room = ferryRooms.get(roomCode.toUpperCase())
  const member = room?.players.find((item) => item.token === token)
  if (!room || !member) return null
  room.touched = Date.now()
  return { room, member }
}

function ferryBroadcast(room) {
  if (!room.streams?.size) return
  const payload = ferryState(room)
  for (const client of room.streams) {
    if (client.res.writableEnded) {
      room.streams.delete(client)
      continue
    }
    client.res.write(`event: ferry\ndata: ${JSON.stringify(payload)}\n\n`)
  }
}

function ferryMaxOrders(room) {
  const humans = room.players.filter((p) => p.human).length || 1
  return humans >= 7 ? 6 : Math.min(6, Math.max(2, humans + 1))
}

function ferryPickOwner(room, viewer) {
  const live = room.players.filter((player) => !player.standingBy)
  const humans = live.filter((player) => player.human)
  if (room.mode === "solo" || humans.length < 2) return viewer
  const others = live.filter((player) => player.id !== viewer.id && player.panel?.length)
  const humanOthers = others.filter((player) => player.human)
  const pool = humanOthers.length ? humanOthers : others
  return pool[randomBytes(1)[0] % pool.length] ?? viewer
}

function ferryMakeOrder(room, player, now) {
  const owner = ferryPickOwner(room, player)
  const panel = owner.panel?.length ? owner.panel : FERRY_CONTROLS.slice(0, FERRY_PANEL_SIZE).map((item) => item.id)
  const controlId = panel[randomBytes(1)[0] % panel.length]
  const control = FERRY_CONTROLS.find((item) => item.id === controlId) ?? FERRY_CONTROLS[0]
  const target = control.positions?.length ? control.positions[randomBytes(1)[0] % control.positions.length] : "Ready"
  const durationMs = room.mode === "departments" ? 11000 : 9000
  return {
    id: `ord${room.orderSeq++}`,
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
    label: ferryFormatLabel(control, target),
    expiresAt: now + durationMs,
    durationMs,
  }
}

function ferryRefill(room, now) {
  const cap = ferryMaxOrders(room)
  const busy = new Set(room.orders.map((order) => order.playerId))
  const candidates = room.players.filter((player) => !player.standingBy && !busy.has(player.id))
  candidates.sort((a, b) => Number(b.human) - Number(a.human))
  while (room.orders.length < cap && candidates.length) {
    const player = candidates.shift()
    room.orders.push(ferryMakeOrder(room, player, now))
  }
}

function ferryApplyStanding(room) {
  const humans = room.players.filter((p) => p.human)
  room.players.forEach((player, index) => {
    player.standingBy = room.mode === "departments" && player.human ? index >= 6 : false
  })
  if (room.mode === "departments" && humans.length >= 7) {
    room.players.filter((p) => p.human).forEach((player, index) => {
      player.standingBy = index >= 6
    })
  }
}

function ferryStart(room, solo) {
  room.solo = Boolean(solo)
  if (solo) {
    const host = room.players.find((p) => p.human) ?? room.players[0]
    room.players = [host]
    while (room.players.length < 10) {
      const role = FERRY_ROLES[room.players.length]
      room.players.push(ferryPlayer(room.players.length, role.name, false))
    }
  }
  room.mode = ferryMode(room)
  ferryApplyStanding(room)
  ferryAssignPanels(room, true)
  room.phase = "playing"
  room.hull = 100
  room.comfort = 100
  room.streak = 1
  room.bestStreak = 1
  room.score = 0
  room.ordersNailed = 0
  room.startedAt = Date.now()
  room.turnaroundSec = 0
  room.legIndex = 0
  room.legName = FERRY_LEGS[0].name
  room.manoeuvre = FERRY_LEGS[0].manoeuvre
  room.callout = FERRY_LEGS[0].callout
  room.weather = FERRY_LEGS[0].weather
  room.orders = []
  room.emergency = null
  room.toast = "BACKING STERN-FIRST"
  room.awards = []
  room.anchorRating = 0
  room.lastTick = Date.now()
  ferryRefill(room, Date.now())
}

function ferryStartEmergency(room, kind) {
  const humans = Math.max(1, room.players.filter((p) => p.human).length)
  const titles = {
    "rogue-wave": "ROGUE WAVE BRACE",
    "foghorn-salute": "FOGHORN SALUTE",
    "tray-avalanche": "CAFETERIA TRAY AVALANCHE",
  }
  room.emergency = {
    kind,
    title: titles[kind] ?? "ALL HANDS",
    needed: Math.max(6, humans * 4),
    taps: 0,
    startedAt: Date.now(),
  }
  room.toast = room.emergency.title
  room.callout = room.emergency.title
}

function ferryResetPlayer(player) {
  player.standingBy = false
  player.score = 0
  player.hits = 0
  player.misses = 0
  player.helmFixes = 0
  player.emergencyHits = 0
  player.traysCaught = 0
  player.whaleCalls = 0
  player.hornBlasts = 0
  player.coffeeCalls = 0
  player.chowderSaves = 0
  player.missedOrders = 0
  player.panel = []
}

function ferryReset(room) {
  room.players = room.players.filter((player) => player.human)
  room.players.forEach(ferryResetPlayer)
  if (!room.players.some((player) => player.id === room.hostId) && room.players[0]) {
    room.hostId = room.players[0].id
  }
  room.solo = false
  room.phase = "lobby"
  room.mode = ferryMode(room)
  room.orders = []
  room.hull = 100
  room.comfort = 100
  room.streak = 1
  room.bestStreak = 1
  room.score = 0
  room.ordersNailed = 0
  room.startedAt = 0
  room.turnaroundSec = 0
  room.legIndex = 0
  room.legName = FERRY_LEGS[0].name
  room.manoeuvre = FERRY_LEGS[0].manoeuvre
  room.callout = "WHEELHOUSE LOBBY"
  room.weather = "clear-day"
  room.emergency = null
  room.toast = "Share the room code, or start Solo Practice."
  room.awards = []
  room.anchorRating = 0
  room.lastTick = Date.now()
}

function ferrySeatJoin(room, name) {
  const humans = room.players.filter((player) => player.human)
  if (humans.length >= 10) return { error: "This ferry is full.", status: 409 }
  let inherited = []
  if (room.phase === "playing" && room.players.length >= 10) {
    const simIndex = room.players.findIndex((player) => !player.human)
    if (simIndex < 0) return { error: "This ferry is full.", status: 409 }
    const sim = room.players[simIndex]
    inherited = (sim.panel ?? []).slice()
    room.orders = room.orders.filter((order) => order.playerId !== sim.id && order.ownerId !== sim.id)
    room.players.splice(simIndex, 1)
  }
  const member = ferryPlayer(humans.length, name, true)
  member.panel = inherited
  if (room.phase === "playing") {
    const liveHumans = room.players.filter((player) => player.human && !player.standingBy).length
    member.standingBy = room.mode === "departments" && liveHumans >= 6
    room.players.push(member)
    ferryAssignPanels(room, false)
    ferryRefill(room, Date.now())
  } else {
    room.players.push(member)
  }
  room.touched = Date.now()
  return { member }
}

function ferryFinish(room) {
  room.phase = "debrief"
  room.orders = []
  room.emergency = null
  room.callout = "VOYAGE DEBRIEF"
  room.legName = "Victoria Inner Harbour"
  const ratingHull = room.hull >= 90 ? 2 : room.hull >= 70 ? 1 : 0
  const ratingComfort = room.comfort >= 90 ? 2 : room.comfort >= 70 ? 1 : 0
  const ratingOrders = room.ordersNailed >= 40 ? 1 : 0
  room.anchorRating = Math.max(1, Math.min(5, 1 + ratingHull + ratingComfort + ratingOrders))
  const best = (pick) => room.players.slice().sort((a, b) => pick(b) - pick(a))[0]
  room.awards = [
    ["Steadiest Helm", (p) => p.helmFixes, (p) => `${p.helmFixes} helm corrections`],
    ["Panic Button Champion", (p) => p.emergencyHits, (p) => `${p.emergencyHits} emergency hits`],
    ["Tray Acrobat", (p) => p.traysCaught, (p) => `${p.traysCaught} trays caught`],
    ["Whale Whisperer", (p) => p.whaleCalls, (p) => `${p.whaleCalls} whale ${p.whaleCalls === 1 ? "call" : "calls"}`],
    ["Foghorn Virtuoso", (p) => p.hornBlasts, (p) => `${p.hornBlasts} horn blasts`],
    ["Chowder Commander", (p) => p.chowderSaves, (p) => `${p.chowderSaves} chowder saves`],
    ["Galley Hero", (p) => p.coffeeCalls, (p) => `${p.coffeeCalls} coffee urn calls`],
    ["Seagull Magnet", (p) => p.missedOrders, (p) => `${p.missedOrders} missed orders`],
  ].map(([title, pick, detail]) => {
    const player = best(pick)
    return { title, playerName: player.roleName, department: player.department, detail: detail(player) }
  })
  room.toast = "Round trip complete. Made fast in Victoria Inner Harbour."
}

function tickFerry(room) {
  if (!room || room.phase !== "playing") return
  const now = Date.now()
  if (now - room.lastTick < 120) return
  room.lastTick = now
  const humans = room.players.filter((p) => p.human).length || 1
  const expired = room.orders.filter((order) => order.expiresAt <= now)
  for (const order of expired) {
    const player = room.players.find((item) => item.id === order.playerId)
    if (player) {
      player.misses += 1
      player.missedOrders += 1
    }
    room.hull = Math.max(0, room.hull - (humans >= 7 ? 3 : 6))
    room.comfort = Math.max(0, room.comfort - (humans >= 7 ? 2 : 4))
    room.streak = 1
    room.toast = `${order.roleName} missed ${order.controlName}`
  }
  room.orders = room.orders.filter((order) => order.expiresAt > now)
  if (room.emergency && now - room.emergency.startedAt > 9000) {
    room.hull = Math.max(0, room.hull - 8)
    room.emergency = null
  }
  const elapsed = (now - room.startedAt) / 1000
  let acc = 0
  let legIndex = 0
  for (let i = 0; i < FERRY_LEGS.length; i++) {
    acc += FERRY_LEGS[i].durationSec
    if (elapsed < acc) {
      legIndex = i
      break
    }
    legIndex = i
  }
  if (elapsed >= FERRY_LEGS.reduce((sum, leg) => sum + leg.durationSec, 0) || room.hull <= 0) {
    ferryFinish(room)
    return
  }
  if (legIndex !== room.legIndex) {
    room.legIndex = legIndex
    const leg = FERRY_LEGS[legIndex]
    room.legName = leg.name
    room.manoeuvre = leg.manoeuvre
    room.callout = leg.callout
    room.weather = leg.weather
    if (legIndex === 2) room.turnaroundSec = 3
    const kinds = ["rogue-wave", "foghorn-salute", "tray-avalanche"]
    ferryStartEmergency(room, kinds[(legIndex - 1) % kinds.length])
  }
  ferryRefill(room, now)
}

function clampNum(v, lo, hi, fallback = 0) {
  return typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fallback
}

const HEX_COLOUR_RE = /^#[0-9a-f]{6}$/i

function normalizeAvatar(input) {
  if (!input || typeof input !== "object") return null
  return {
    kind: input.kind === "preset" ? "preset" : "custom",
    presetId: typeof input.presetId === "string" ? input.presetId.slice(0, 24) : null,
    baseModelId: typeof input.baseModelId === "string" ? input.baseModelId.slice(0, 24) : "hero",
    scarfColour:
      typeof input.scarfColour === "string" && HEX_COLOUR_RE.test(input.scarfColour)
        ? input.scarfColour
        : null,
  }
}

function sanitizePose(input) {
  const pose = {
    x: clampNum(input?.x, -10000, 10000, 0),
    y: clampNum(input?.y, -100, 200, 0),
    z: clampNum(input?.z, -10000, 10000, 0),
    yaw: clampNum(input?.yaw, -100, 100, 0),
    speed: clampNum(input?.speed, 0, 20, 0),
    atSeat: input?.atSeat === true,
    map: typeof input?.map === "string" ? input.map.slice(0, 24) : "chinatown",
    outfit: typeof input?.outfit === "string" ? input.outfit.slice(0, 24) : "casual",
    emote: typeof input?.emote === "string" ? input.emote.slice(0, 28) : "",
    avatar: normalizeAvatar(input?.avatar),
  }
  const nextName = nameOf(input?.name)
  if (nextName) pose.name = nextName
  return pose
}

function makeMember(name) {
  return { id: randomUUID(), token: randomBytes(24).toString("base64url"), name, visits: [], pose: null, poseAt: 0 }
}

function membersPayload(room, selfId) {
  return {
    code: room.code,
    selfId,
    members: room.members.map((m) => ({
      id: m.id,
      name: m.name,
      voice: m.voice ?? { speaking: false, muted: false, enabled: false },
    })),
  }
}

function broadcastMembers(room) {
  if (!room.streams?.size) return
  for (const client of room.streams) {
    if (client.res.writableEnded) {
      room.streams.delete(client)
      continue
    }
    client.res.write(`event: members\ndata: ${JSON.stringify(membersPayload(room, client.memberId))}\n\n`)
  }
}

function broadcastEvent(room, eventName, payload, filterFn) {
  if (!room.streams?.size) return
  const line = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`
  for (const client of room.streams) {
    if (client.res.writableEnded) {
      room.streams.delete(client)
      continue
    }
    if (filterFn && !filterFn(client)) continue
    client.res.write(line)
  }
}

export function createPartyServer() {
  return http.createServer(async (req, res) => {
    try {
      if (!applyCors(req, res)) return send(res, 403, { error: "This room only accepts its own page." })
      if (req.method === "OPTIONS") {
        res.writeHead(204)
        return res.end()
      }
      const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`)
      cleanRooms()
      if (req.method === "GET" && url.pathname === "/api/party/health") return send(res, 200, { ok: true })
      if (req.method === "GET" && url.pathname === "/api/party/state") {
        const found = access(url.searchParams.get("code"), url.searchParams.get("token"))
        return found ? send(res, 200, state(found.room)) : send(res, 404, { error: "Room or player not found." })
      }
      if (req.method === "GET" && url.pathname === "/api/party/poses") {
        const found = access(url.searchParams.get("code"), url.searchParams.get("token"))
        return found ? send(res, 200, posesPayload(found.room, found.member.id)) : send(res, 404, { error: "Room or player not found." })
      }
      if (req.method === "GET" && url.pathname === "/api/party/race") {
        const found = access(url.searchParams.get("code"), url.searchParams.get("token"))
        return found ? send(res, 200, racePayload(found.room, found.member.id)) : send(res, 404, { error: "Room or player not found." })
      }
      if (req.method === "GET" && url.pathname === "/api/party/lift") {
        const found = access(url.searchParams.get("code"), url.searchParams.get("token"))
        return found ? send(res, 200, liftPayload(found.room, found.member.id)) : send(res, 404, { error: "Room or player not found." })
      }
      if (req.method === "GET" && url.pathname === "/api/party/butter") {
        const found = access(url.searchParams.get("code"), url.searchParams.get("token"))
        return found ? send(res, 200, butterPayload(found.room, found.member.id)) : send(res, 404, { error: "Room or player not found." })
      }
      if (req.method === "GET" && url.pathname === "/api/party/trivia") {
        const found = access(url.searchParams.get("code"), url.searchParams.get("token"))
        return found ? send(res, 200, triviaPayload(found.room, found.member.id)) : send(res, 404, { error: "Room or player not found." })
      }
      if (req.method === "GET" && url.pathname === "/api/party/mystery") {
        const found = access(url.searchParams.get("code"), url.searchParams.get("token"))
        return found ? send(res, 200, mysteryPayload(found.room, found.member.id)) : send(res, 404, { error: "Room or player not found." })
      }
      if (req.method === "GET" && url.pathname === "/api/party/ferry") {
        const found = ferryAccess(url.searchParams.get("code"), url.searchParams.get("token"))
        return found ? send(res, 200, ferryState(found.room)) : send(res, 404, { error: "Ferry room or player not found." })
      }
      if (req.method === "GET" && url.pathname === "/api/party/ferry/stream") {
        const found = ferryAccess(url.searchParams.get("code"), url.searchParams.get("token"))
        if (!found) return send(res, 404, { error: "Ferry room or player not found." })
        res.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
        })
        const client = { res, memberId: found.member.id }
        found.room.streams.add(client)
        res.write(`event: ferry\ndata: ${JSON.stringify(ferryState(found.room))}\n\n`)
        const keepalive = setInterval(() => {
          if (!res.writableEnded) res.write(": keepalive\n\n")
        }, 15000)
        req.on("close", () => {
          clearInterval(keepalive)
          found.room.streams.delete(client)
        })
        return
      }
      if (req.method === "GET" && url.pathname === "/api/party/stream") {
        const found = access(url.searchParams.get("code"), url.searchParams.get("token"))
        if (!found) return send(res, 404, { error: "Room or player not found." })
        res.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
        })
        if (!found.room.streams) found.room.streams = new Set()
        const client = { res, memberId: found.member.id }
        found.room.streams.add(client)
        res.write(`event: poses\ndata: ${JSON.stringify(posesPayload(found.room, found.member.id))}\n\n`)
        res.write(`event: members\ndata: ${JSON.stringify(membersPayload(found.room, found.member.id))}\n\n`)
        res.write(`event: chat\ndata: ${JSON.stringify({ code: found.room.code, history: found.room.chat ?? [] })}\n\n`)
        const myDms = (found.room.dms ?? []).filter((d) => d.fromId === found.member.id || d.toId === found.member.id)
        res.write(`event: dm\ndata: ${JSON.stringify({ code: found.room.code, history: myDms })}\n\n`)
        res.write(`event: race\ndata: ${JSON.stringify(racePayload(found.room, found.member.id))}\n\n`)
        res.write(`event: lift\ndata: ${JSON.stringify(liftPayload(found.room, found.member.id))}\n\n`)
        res.write(`event: butter\ndata: ${JSON.stringify(butterPayload(found.room, found.member.id))}\n\n`)
        res.write(`event: trivia\ndata: ${JSON.stringify(triviaPayload(found.room, found.member.id))}\n\n`)
        res.write(`event: mystery\ndata: ${JSON.stringify(mysteryPayload(found.room, found.member.id))}\n\n`)
        res.write(`event: ferry\ndata: ${JSON.stringify({ code: found.room.code, phase: "idle" })}\n\n`)
        const keepalive = setInterval(() => {
          if (!res.writableEnded) res.write(": keepalive\n\n")
        }, 15000)
        req.on("close", () => {
          clearInterval(keepalive)
          found.room.streams?.delete(client)
        })
        return
      }
      if (req.method === "POST" && url.pathname.startsWith("/api/party/")) {
        if (!req.headers["content-type"]?.startsWith("application/json")) return send(res, 415, { error: "JSON required." })
        const input = await bodyOf(req)
        if (url.pathname === "/api/party/ferry") {
          const action = typeof input.action === "string" ? input.action : ""
          if (action === "create" || action === "solo") {
            const name = nameOf(input.name) ?? "First Mate"
            const { room, host } = makeFerryRoom(name, action === "solo")
            if (action === "solo") ferryStart(room, true)
            return send(res, 201, { token: host.token, code: room.code, selfId: host.id, state: ferryState(room) })
          }
          if (action === "join") {
            const name = nameOf(input.name)
            const roomCode = typeof input.code === "string" ? input.code.trim().toUpperCase() : ""
            const room = ferryRooms.get(roomCode)
            if (!name || !room) return send(res, 404, { error: "Ferry room not found. Ask the bridge for a fresh code." })
            const seated = ferrySeatJoin(room, name)
            if (seated.error) return send(res, seated.status, { error: seated.error })
            ferryBroadcast(room)
            return send(res, 201, { token: seated.member.token, code: room.code, selfId: seated.member.id, state: ferryState(room) })
          }
          if (action === "resume") {
            const foundResume = ferryAccess(input.code, input.token)
            if (!foundResume) return send(res, 404, { error: "Ferry room or player not found." })
            return send(res, 200, {
              token: foundResume.member.token,
              code: foundResume.room.code,
              selfId: foundResume.member.id,
              state: ferryState(foundResume.room),
            })
          }
          const found = ferryAccess(input.code, input.token)
          if (!found) return send(res, 404, { error: "Ferry room or player not found." })
          if (action === "start") {
            if (!ferryCanCastOff(found.room, found.member.id)) return send(res, 403, { error: "Only the bridge or VIP phone can cast off." })
            if (found.room.phase === "playing") return send(res, 200, { ok: true, state: ferryState(found.room) })
            ferryStart(found.room, found.room.players.filter((p) => p.human).length <= 1)
            ferryBroadcast(found.room)
            return send(res, 200, { ok: true, state: ferryState(found.room) })
          }
          if (action === "again") {
            if (!ferryCanCastOff(found.room, found.member.id)) return send(res, 403, { error: "Only the bridge or VIP phone can sail again." })
            if (found.room.phase === "playing") return send(res, 409, { error: "Finish the voyage before sailing again." })
            ferryReset(found.room)
            ferryBroadcast(found.room)
            return send(res, 200, { ok: true, state: ferryState(found.room) })
          }
          if (action === "leave") {
            if (found.room.phase === "lobby" && found.member.id !== found.room.hostId) {
              found.room.players = found.room.players.filter((player) => player.id !== found.member.id)
              found.room.touched = Date.now()
              ferryBroadcast(found.room)
            }
            return send(res, 200, { ok: true, state: ferryState(found.room) })
          }
          if (action === "force-finish") {
            if (found.room.phase === "playing") ferryFinish(found.room)
            ferryBroadcast(found.room)
            return send(res, 200, { ok: true, state: ferryState(found.room) })
          }
          if (action === "input") {
            const controlId = typeof input.controlId === "string" ? input.controlId.slice(0, 40) : ""
            const value = typeof input.value === "string" ? input.value.slice(0, 24) : "Ready"
            const order = found.room.orders.find((item) => (item.ownerId || item.playerId) === found.member.id && item.controlId === controlId)
            let result = "idle"
            if (order && found.room.phase === "playing" && !found.member.standingBy) {
              const control = FERRY_CONTROLS.find((item) => item.id === controlId)
              const ok = !control?.positions?.length || value === order.target
              if (ok) {
                found.room.orders = found.room.orders.filter((item) => item.id !== order.id)
                found.member.hits += 1
                found.room.ordersNailed += 1
                found.room.streak = found.room.ordersNailed >= 18 ? 4 : found.room.ordersNailed >= 10 ? 3 : found.room.ordersNailed >= 4 ? 2 : 1
                found.room.bestStreak = Math.max(found.room.bestStreak, found.room.streak)
                const gained = 100 * found.room.streak
                found.member.score += gained
                found.room.score += gained
                if (controlId === "helm-trim") found.member.helmFixes += 1
                if (controlId === "foghorn" || controlId === "harbour-horn") found.member.hornBlasts += 1
                if (controlId === "coffee-urn") found.member.coffeeCalls += 1
                if (controlId === "chowder-kettle") found.member.chowderSaves += 1
                found.room.toast = `${found.member.roleName} nailed ${order.controlName}`
                ferryRefill(found.room, Date.now())
                result = "hit"
              } else {
                found.room.toast = `${found.member.roleName} needs ${order.target}`
                result = "miss"
              }
            } else if (found.room.phase === "playing") {
              result = "miss"
            }
            ferryBroadcast(found.room)
            return send(res, 200, { ok: true, result, state: ferryState(found.room) })
          }
          if (action === "emergency") {
            if (!found.room.emergency && found.room.phase === "playing") ferryStartEmergency(found.room, "rogue-wave")
            if (found.room.emergency) {
              found.room.emergency.taps += 1
              found.member.emergencyHits += 1
              if (found.room.emergency.kind === "tray-avalanche") found.member.traysCaught += 1
              if (found.room.emergency.taps >= found.room.emergency.needed) {
                found.room.score += 400 * found.room.streak
                found.room.toast = `${found.room.emergency.title} cleared`
                found.room.emergency = null
              }
            }
            ferryBroadcast(found.room)
            return send(res, 200, { ok: true, state: ferryState(found.room) })
          }
          if (action === "force-emergency") {
            const kind = input.kind === "foghorn-salute" || input.kind === "tray-avalanche" ? input.kind : "rogue-wave"
            ferryStartEmergency(found.room, kind)
            ferryBroadcast(found.room)
            return send(res, 200, { ok: true, state: ferryState(found.room) })
          }
          return send(res, 200, { ok: true, state: ferryState(found.room) })
        }
        if (url.pathname === "/api/party/create") {
          const name = nameOf(input.name)
          if (!name) return send(res, 400, { error: "Enter a player name." })
          let roomCode = code()
          while (rooms.has(roomCode)) roomCode = code()
          const member = makeMember(name)
          const room = { code: roomCode, members: [member], touched: Date.now(), streams: new Set() }
          rooms.set(roomCode, room)
          return send(res, 201, { token: member.token, state: state(room) })
        }
        if (url.pathname === "/api/party/join") {
          const name = nameOf(input.name)
          const roomCode = typeof input.code === "string" ? input.code.trim().toUpperCase() : ""
          if (!name || !/^[A-HJ-NP-Z2-9]{8}$/.test(roomCode)) return send(res, 400, { error: "Enter a name and an eight-character room code." })
          const room = rooms.get(roomCode)
          if (!room) return send(res, 404, { error: "Room not found. Ask the host for a fresh code." })
          if (room.members.length >= MAX_MEMBERS) return send(res, 409, { error: "This room is full." })
          const member = makeMember(name)
          room.members.push(member)
          room.touched = Date.now()
          broadcastMembers(room)
          return send(res, 201, { token: member.token, state: state(room) })
        }
        const found = access(input.code, input.token)
        if (!found) return send(res, 404, { error: "Room or player not found." })
        if (url.pathname === "/api/party/leave") {
          found.room.members = found.room.members.filter((item) => item !== found.member)
          broadcastPoses(found.room)
          broadcastMembers(found.room)
          if (!found.room.members.length) rooms.delete(found.room.code)
          return send(res, 200, { ok: true })
        }
        if (url.pathname === "/api/party/chat") {
          const text = sanitizeText(input.text, 180)
          if (!text) return send(res, 400, { error: "Enter a message to send." })
          const now = Date.now()
          found.member.chatTimes = (found.member.chatTimes ?? []).filter((t) => now - t < CHAT_RATE_LIMIT_MS)
          if (found.member.chatTimes.length >= CHAT_RATE_LIMIT_COUNT) {
            return send(res, 429, { error: "Slow down a moment before sending another message." })
          }
          found.member.chatTimes.push(now)
          const msg = {
            id: randomUUID(),
            fromId: found.member.id,
            fromName: found.member.name,
            text,
            at: now,
          }
          if (!found.room.chat) found.room.chat = []
          found.room.chat.push(msg)
          if (found.room.chat.length > MAX_CHAT_HISTORY) {
            found.room.chat.splice(0, found.room.chat.length - MAX_CHAT_HISTORY)
          }
          found.room.touched = now
          broadcastEvent(found.room, "chat", { code: found.room.code, message: msg })
          return send(res, 200, { ok: true, message: msg })
        }
        if (url.pathname === "/api/party/dm") {
          const toId = typeof input.toId === "string" ? input.toId.trim() : ""
          const target = found.room.members.find((m) => m.id === toId)
          if (!target) return send(res, 404, { error: "Recipient not found in room." })
          const text = sanitizeText(input.text, 240)
          if (!text) return send(res, 400, { error: "Enter a direct message to send." })
          const now = Date.now()
          const dm = {
            id: randomUUID(),
            fromId: found.member.id,
            fromName: found.member.name,
            toId: target.id,
            toName: target.name,
            text,
            at: now,
          }
          if (!found.room.dms) found.room.dms = []
          found.room.dms.push(dm)
          if (found.room.dms.length > MAX_DM_HISTORY) {
            found.room.dms.splice(0, found.room.dms.length - MAX_DM_HISTORY)
          }
          found.room.touched = now
          broadcastEvent(
            found.room,
            "dm",
            { code: found.room.code, message: dm },
            (client) => client.memberId === found.member.id || client.memberId === target.id,
          )
          return send(res, 200, { ok: true, message: dm })
        }
        if (url.pathname === "/api/party/signal") {
          const kind = typeof input.kind === "string" ? input.kind : ""
          if (!SIGNAL_KINDS.has(kind)) return send(res, 400, { error: "Invalid voice signal kind." })
          const now = Date.now()
          found.room.touched = now
          if (kind === "voice_state") {
            const voice = {
              speaking: Boolean(input.payload?.speaking),
              muted: Boolean(input.payload?.muted),
              enabled: Boolean(input.payload?.enabled),
            }
            found.member.voice = voice
            broadcastEvent(found.room, "signal", {
              code: found.room.code,
              kind: "voice_state",
              fromId: found.member.id,
              ...voice,
            })
            return send(res, 200, { ok: true })
          }
          const toId = typeof input.toId === "string" ? input.toId.trim() : ""
          const target = found.room.members.find((m) => m.id === toId)
          if (!target) return send(res, 404, { error: "Voice peer not found in room." })
          broadcastEvent(
            found.room,
            "signal",
            {
              code: found.room.code,
              kind,
              fromId: found.member.id,
              toId: target.id,
              payload: input.payload ?? null,
            },
            (client) => client.memberId === target.id,
          )
          return send(res, 200, { ok: true })
        }
        if (url.pathname === "/api/party/pose") {
          const nextPose = sanitizePose(input)
          found.member.pose = nextPose
          found.member.poseAt = Date.now()
          if (nextPose.name && nextPose.name !== found.member.name) {
            found.member.name = nextPose.name
            broadcastMembers(found.room)
          }
          broadcastPoses(found.room)
          return send(res, 200, { ok: true })
        }
        if (url.pathname === "/api/party/race") {
          if (input.action === "start") {
            found.room.raceStartAt = Date.now() + 2600
            for (const m of found.room.members) {
              m.race = { dist: 0, laneX: 0, speed: 0, finishedSec: null, attack: "", attackLane: 0, attackDist: 0 }
              m.raceAt = Date.now()
            }
            broadcastRace(found.room)
            return send(res, 200, { ok: true, startAt: found.room.raceStartAt })
          }
          found.member.race = sanitizeRace(input)
          found.member.raceAt = Date.now()
          broadcastRace(found.room)
          return send(res, 200, { ok: true })
        }
        if (url.pathname === "/api/party/lift") {
          if (input.action === "start") {
            const pool = [0, 1, 2, 3, 4, 5]
            for (let i = pool.length - 1; i > 0; i--) {
              const j = randomBytes(1)[0] % (i + 1)
              ;[pool[i], pool[j]] = [pool[j], pool[i]]
            }
            found.room.liftFloors = pool.slice(0, 5)
            found.room.liftStartAt = Date.now() + 2600
            for (const m of found.room.members) {
              m.lift = { x: 0, y: 0, alive: true, floor: 0, score: 0 }
              m.liftAt = Date.now()
            }
            broadcastLift(found.room)
            return send(res, 200, { ok: true, startAt: found.room.liftStartAt, floors: found.room.liftFloors })
          }
          found.member.lift = sanitizeLift(input)
          found.member.liftAt = Date.now()
          broadcastLift(found.room)
          return send(res, 200, { ok: true })
        }
        if (url.pathname === "/api/party/butter") {
          if (input.action === "start") {
            const now = Date.now()
            found.room.butterStartAt = now + 2000
            found.room.butterEndAt = now + 62000
            for (const m of found.room.members) {
              m.butter = { heightM: 0, pieces: 0, collapsed: false }
              m.butterAt = now
            }
            broadcastButter(found.room)
            return send(res, 200, { ok: true, startAt: found.room.butterStartAt, endAt: found.room.butterEndAt })
          }
          found.member.butter = sanitizeButter(input)
          found.member.butterAt = Date.now()
          broadcastButter(found.room)
          return send(res, 200, { ok: true })
        }
        if (url.pathname === "/api/party/trivia") {
          const now = Date.now()
          if (input.action === "start") {
            const seed = randomBytes(4).readUInt32BE(0)
            found.room.trivia = { seed, startAt: now + 1800, lies: {}, screwTargetId: null, screwerId: null, screwAt: 0 }
            for (const m of found.room.members) {
              m.trivia = { score: 0, round: 1, title: "Contestant" }
              m.triviaAt = now
            }
            broadcastTrivia(found.room)
            return send(res, 200, { ok: true, seed, startAt: found.room.trivia.startAt })
          }
          if (!found.room.trivia) {
            found.room.trivia = { seed: 1, startAt: now, lies: {}, screwTargetId: null, screwerId: null, screwAt: 0 }
          }
          if (input.action === "lie" && typeof input.text === "string") {
            const clean = input.text.trim().replace(/\s+/g, " ").slice(0, 48)
            if (clean) {
              found.room.trivia.lies[found.member.id] = { id: found.member.id, name: found.member.name, text: clean }
            }
            broadcastTrivia(found.room)
            return send(res, 200, { ok: true })
          }
          if (input.action === "screw" && typeof input.targetId === "string") {
            found.room.trivia.screwTargetId = input.targetId.slice(0, 64)
            found.room.trivia.screwerId = found.member.id
            found.room.trivia.screwAt = now
            broadcastTrivia(found.room)
            return send(res, 200, { ok: true })
          }
          found.member.trivia = {
            score: Math.round(clampNum(input?.score, -50000, 200000, 0)),
            round: Math.round(clampNum(input?.round, 1, 6, 1)),
            title: typeof input?.title === "string" ? input.title.slice(0, 32) : "Contestant",
          }
          found.member.triviaAt = now
          broadcastTrivia(found.room)
          return send(res, 200, { ok: true })
        }
        if (url.pathname === "/api/party/mystery") {
          const now = Date.now()
          if (input.action === "start") {
            const seed = randomBytes(4).readUInt32BE(0)
            const ids = found.room.members.map((m) => m.id)
            for (let i = ids.length - 1; i > 0; i--) {
              const j = randomBytes(4).readUInt32BE(0) % (i + 1)
              ;[ids[i], ids[j]] = [ids[j], ids[i]]
            }
            const roles = {}
            if (ids.length >= 1) roles[ids[0]] = "culprit"
            if (ids.length >= 2) roles[ids[1]] = "detective"
            for (let i = 2; i < ids.length; i++) roles[ids[i]] = "innocent"
            found.room.mystery = {
              seed,
              startAt: now + 1800,
              roles,
              droppedLantern: null,
              winner: null,
              winReason: "",
            }
            for (const m of found.room.members) {
              m.mystery = { x: 0, y: 0, alive: true, armed: false, coins: 0, hero: false }
              m.mysteryAt = now
            }
            broadcastMystery(found.room)
            return send(res, 200, {
              ok: true,
              seed,
              startAt: found.room.mystery.startAt,
              selfRole: roles[found.member.id] ?? "innocent",
            })
          }
          if (!found.room.mystery) {
            found.room.mystery = {
              seed: 1,
              startAt: now,
              roles: { [found.member.id]: "innocent" },
              droppedLantern: null,
              winner: null,
              winReason: "",
            }
          }
          if (input.action === "drop_lantern") {
            found.room.mystery.droppedLantern = {
              x: clampNum(input?.x, -2000, 2000, 0),
              y: clampNum(input?.y, -2000, 2000, 0),
              pickedBy: null,
            }
            broadcastMystery(found.room)
            return send(res, 200, { ok: true })
          }
          if (input.action === "pickup_lantern" && found.room.mystery.droppedLantern) {
            found.room.mystery.droppedLantern.pickedBy = found.member.id
            if (found.member.mystery) found.member.mystery.hero = true
            broadcastMystery(found.room)
            return send(res, 200, { ok: true })
          }
          if (input.action === "finish") {
            const w = input.winner === "culprit" || input.winner === "hero" || input.winner === "innocents" ? input.winner : "innocents"
            found.room.mystery.winner = w
            found.room.mystery.winReason = typeof input.winReason === "string" ? input.winReason.slice(0, 120) : ""
            broadcastMystery(found.room)
            return send(res, 200, { ok: true })
          }
          found.member.mystery = {
            x: clampNum(input?.x, -2000, 2000, 0),
            y: clampNum(input?.y, -2000, 2000, 0),
            alive: input?.alive !== false,
            armed: Boolean(input?.armed),
            coins: Math.round(clampNum(input?.coins, 0, 500, 0)),
            hero: Boolean(input?.hero),
          }
          found.member.mysteryAt = now
          broadcastMystery(found.room)
          return send(res, 200, { ok: true })
        }
        if (url.pathname === "/api/party/visit") {
          const { stopId, method } = input
          if (!STOPS.includes(stopId) || (method !== "location" && method !== "self")) return send(res, 400, { error: "Invalid stop." })
          if (found.member.visits.some((visit) => visit.id === stopId)) return send(res, 200, state(found.room))
          if (STOPS[found.member.visits.length] !== stopId) return send(res, 409, { error: "Visit the stops in route order." })
          found.member.visits.push({ id: stopId, method, at: Date.now() })
          return send(res, 200, state(found.room))
        }
      }
      if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
        const html = await readFile(HTML)
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" })
        return res.end(html)
      }
      send(res, 404, { error: "Not found." })
    } catch (error) {
      send(res, error instanceof SyntaxError ? 400 : 500, { error: error instanceof SyntaxError ? "Invalid JSON." : "Could not handle that request." })
    }
  })
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fileURLToPath(new URL(`file://${process.argv[1]}`))) {
  const port = Number(process.env.PORT || 8735)
  createPartyServer().listen(port, "0.0.0.0", () => {
    process.stdout.write(`Lantern Days family room: http://localhost:${port}\n`)
  })
}
