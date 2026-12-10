import { randomBytes, randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import http from "node:http"
import { fileURLToPath } from "node:url"

const HTML = fileURLToPath(new URL("./dist/index.html", import.meta.url))
const STOPS = ["gate", "fantan", "parliament", "causeway"]
const ROOM_AGE_MS = 12 * 60 * 60 * 1000
const MAX_MEMBERS = 12
const rooms = new Map()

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
    if (text.length > 2048) throw new Error("Request too large")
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

function makeMember(name) {
  return { id: randomUUID(), token: randomBytes(24).toString("base64url"), name, visits: [] }
}

export function createPartyServer() {
  return http.createServer(async (req, res) => {
    try {
      const origin = req.headers.origin
      if (origin && new URL(origin).host !== req.headers.host) return send(res, 403, { error: "This room only accepts its own page." })
      const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`)
      cleanRooms()
      if (req.method === "GET" && url.pathname === "/api/party/health") return send(res, 200, { ok: true })
      if (req.method === "GET" && url.pathname === "/api/party/state") {
        const found = access(url.searchParams.get("code"), url.searchParams.get("token"))
        return found ? send(res, 200, state(found.room)) : send(res, 404, { error: "Room or player not found." })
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
          const room = { code: roomCode, members: [member], touched: Date.now() }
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
          return send(res, 201, { token: member.token, state: state(room) })
        }
        const found = access(input.code, input.token)
        if (!found) return send(res, 404, { error: "Room or player not found." })
        if (url.pathname === "/api/party/leave") {
          found.room.members = found.room.members.filter((item) => item !== found.member)
          if (!found.room.members.length) rooms.delete(found.room.code)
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
