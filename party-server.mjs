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

function clampNum(v, lo, hi, fallback = 0) {
  return typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fallback
}

function sanitizePose(input) {
  return {
    x: clampNum(input?.x, -10000, 10000, 0),
    y: clampNum(input?.y, -100, 200, 0),
    z: clampNum(input?.z, -10000, 10000, 0),
    yaw: clampNum(input?.yaw, -100, 100, 0),
    speed: clampNum(input?.speed, 0, 20, 0),
    atSeat: input?.atSeat === true,
    map: typeof input?.map === "string" ? input.map.slice(0, 24) : "chinatown",
    outfit: typeof input?.outfit === "string" ? input.outfit.slice(0, 24) : "casual",
    emote: typeof input?.emote === "string" ? input.emote.slice(0, 16) : "",
  }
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
          found.member.pose = sanitizePose(input)
          found.member.poseAt = Date.now()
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
