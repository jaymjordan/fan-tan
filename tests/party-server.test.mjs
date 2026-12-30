import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { createPartyServer } from "../party-server.mjs"

let server
let base

before(async () => {
  server = createPartyServer()
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve))
  base = `http://127.0.0.1:${server.address().port}`
})

after(async () => { await new Promise((resolve) => server.close(resolve)) })

async function post(path, body) {
  const response = await fetch(`${base}/api/party/${path}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  })
  return { status: response.status, value: await response.json() }
}

test("two family members share stop progress without sending coordinates", async () => {
  const created = await post("create", { name: "Mina" })
  assert.equal(created.status, 201)
  assert.match(created.value.state.code, /^[A-HJ-NP-Z2-9]{8}$/)
  const host = { code: created.value.state.code, token: created.value.token }
  const joined = await post("join", { code: host.code, name: "Cousin" })
  assert.equal(joined.status, 201)
  const guest = { code: host.code, token: joined.value.token }
  assert.notEqual(host.token, guest.token)
  assert.equal((await post("visit", { ...guest, stopId: "parliament", method: "self" })).status, 409)
  const visited = await post("visit", { ...host, stopId: "gate", method: "location" })
  assert.equal(visited.status, 200)
  const state = await (await fetch(`${base}/api/party/state?code=${guest.code}&token=${guest.token}`)).json()
  assert.equal(state.members.length, 2)
  assert.deepEqual(state.members.find((item) => item.name === "Mina").visits.map((item) => item.id), ["gate"])
  assert.equal(JSON.stringify(state).includes("latitude"), false)
  assert.equal(JSON.stringify(state).includes(host.token), false)
  assert.equal((await post("visit", { ...guest, stopId: "gate", method: "self" })).status, 200)
  assert.equal((await post("visit", { ...host, stopId: "gate", method: "self" })).value.members[0].visits.length, 1)
  assert.equal((await post("visit", { ...host, stopId: "causeway", method: "self" })).status, 409)
  for (const stopId of ["fantan", "parliament", "causeway"]) {
    assert.equal((await post("visit", { ...host, stopId, method: "self" })).status, 200)
  }
  const finished = await (await fetch(`${base}/api/party/state?code=${host.code}&token=${host.token}`)).json()
  assert.deepEqual(finished.members.find((item) => item.name === "Mina").visits.map((item) => item.id), ["gate", "fantan", "parliament", "causeway"])
  assert.equal((await (await fetch(`${base}/api/party/state?code=${host.code}&token=wrong`)).status), 404)
  assert.equal((await post("leave", guest)).status, 200)
  const afterLeave = await (await fetch(`${base}/api/party/state?code=${host.code}&token=${host.token}`)).json()
  assert.equal(afterLeave.members.length, 1)
})

test("supports up to 10 players syncing live 3D poses and SSE stream", async () => {
  const created = await post("create", { name: "Player1" })
  assert.equal(created.status, 201)
  const roomCode = created.value.state.code
  const players = [{ code: roomCode, token: created.value.token }]

  for (let i = 2; i <= 10; i++) {
    const joined = await post("join", { code: roomCode, name: `Player${i}` })
    assert.equal(joined.status, 201)
    players.push({ code: roomCode, token: joined.value.token })
  }

  // 11th player is rejected when room is at 10-player cap
  const overflow = await post("join", { code: roomCode, name: "Player11" })
  assert.equal(overflow.status, 409)

  // Open SSE stream for Player 1 and update Player 2's pose
  const ac = new AbortController()
  const streamRes = await fetch(`${base}/api/party/stream?code=${roomCode}&token=${players[0].token}`, { signal: ac.signal })
  assert.equal(streamRes.status, 200)

  for (let i = 0; i < players.length; i++) {
    const res = await post("pose", {
      ...players[i],
      x: i * 2.5,
      y: 0,
      z: -10,
      yaw: 0.5,
      speed: 2.6,
      atSeat: false,
      map: "victoria",
      outfit: "wool",
      emote: i === 1 ? "wave:1" : "",
    })
    assert.equal(res.status, 200)
  }

  const posesRes = await (await fetch(`${base}/api/party/poses?code=${roomCode}&token=${players[0].token}`)).json()
  assert.equal(posesRes.members.length, 9)
  assert.equal(posesRes.members.some((m) => m.name === "Player2" && m.pose.x === 2.5 && m.pose.outfit === "wool"), true)
  assert.equal(JSON.stringify(posesRes).includes(players[1].token), false)

  const reader = streamRes.body.getReader()
  const { value } = await reader.read()
  const chunk = new TextDecoder().decode(value)
  assert.equal(chunk.includes("event: poses"), true)
  ac.abort()
})

test("syncs PvP bus race start, racer positions, and item attacks", async () => {
  const created = await post("create", { name: "Racer1" })
  const roomCode = created.value.state.code
  const p1 = { code: roomCode, token: created.value.token }
  const joined = await post("join", { code: roomCode, name: "Racer2" })
  const p2 = { code: roomCode, token: joined.value.token }

  const started = await post("race", { ...p1, action: "start" })
  assert.equal(started.status, 200)
  assert.equal(typeof started.value.startAt, "number")

  const upd = await post("race", {
    ...p2,
    dist: 412.5,
    laneX: -0.4,
    speed: 36,
    finishedSec: null,
    attack: "shell:1",
    attackLane: -0.4,
    attackDist: 426.5,
  })
  assert.equal(upd.status, 200)

  const raceRes = await (await fetch(`${base}/api/party/race?code=${roomCode}&token=${p1.token}`)).json()
  assert.equal(raceRes.racers.length, 2)
  assert.equal(raceRes.racers.some((r) => r.name === "Racer2" && r.race.dist === 412.5 && r.race.attack === "shell:1"), true)
})

test("syncs Heritage Lift 5-floor seed, survivor positions, and alive tally", async () => {
  const created = await post("create", { name: "Rider1" })
  const roomCode = created.value.state.code
  const p1 = { code: roomCode, token: created.value.token }
  const joined = await post("join", { code: roomCode, name: "Rider2" })
  const p2 = { code: roomCode, token: joined.value.token }

  const started = await post("lift", { ...p1, action: "start" })
  assert.equal(started.status, 200)
  assert.equal(Array.isArray(started.value.floors), true)
  assert.equal(started.value.floors.length, 5)

  const upd = await post("lift", { ...p2, x: 0.35, y: 0.42, alive: true, floor: 2, score: 450 })
  assert.equal(upd.status, 200)

  const liftRes = await (await fetch(`${base}/api/party/lift?code=${roomCode}&token=${p1.token}`)).json()
  assert.equal(liftRes.floors.length, 5)
  assert.equal(liftRes.players.length, 2)
  assert.equal(liftRes.players.some((p) => p.name === "Rider2" && p.lift.floor === 2 && p.lift.score === 450), true)
})

test("syncs Butter Stacker 60-second stack-off heights and collapse state", async () => {
  const created = await post("create", { name: "Chef1" })
  const roomCode = created.value.state.code
  const p1 = { code: roomCode, token: created.value.token }
  const joined = await post("join", { code: roomCode, name: "Chef2" })
  const p2 = { code: roomCode, token: joined.value.token }

  const started = await post("butter", { ...p1, action: "start" })
  assert.equal(started.status, 200)
  assert.equal(typeof started.value.endAt, "number")

  const upd = await post("butter", { ...p2, heightM: 3.4, pieces: 11, collapsed: false })
  assert.equal(upd.status, 200)

  const butterRes = await (await fetch(`${base}/api/party/butter?code=${roomCode}&token=${p1.token}`)).json()
  assert.equal(butterRes.players.length, 2)
  assert.equal(butterRes.players.some((p) => p.name === "Chef2" && p.butter.heightM === 3.4 && p.butter.pieces === 11), true)
})

test("syncs You Don't Know Victoria trivia seed, lies, screw token, and scores", async () => {
  const created = await post("create", { name: "Host1" })
  const roomCode = created.value.state.code
  const p1 = { code: roomCode, token: created.value.token }
  const joined = await post("join", { code: roomCode, name: "Guest2" })
  const p2 = { code: roomCode, token: joined.value.token }

  const started = await post("trivia", { ...p1, action: "start" })
  assert.equal(started.status, 200)
  assert.equal(typeof started.value.seed, "number")

  assert.equal((await post("trivia", { ...p2, action: "lie", text: "A pickled herring" })).status, 200)
  assert.equal((await post("trivia", { ...p1, action: "score", score: 1450, round: 4, title: "Certified Local" })).status, 200)

  const trRes = await (await fetch(`${base}/api/party/trivia?code=${roomCode}&token=${p1.token}`)).json()
  assert.equal(trRes.lies.some((l) => l.name === "Guest2" && l.text === "A pickled herring"), true)
  assert.equal(trRes.players.some((p) => p.name === "Host1" && p.trivia.score === 1450), true)
})

test("syncs Fan Tan Mystery secret roles, live positions, dropped lantern, and reveal", async () => {
  const created = await post("create", { name: "Sleuth1" })
  const roomCode = created.value.state.code
  const p1 = { code: roomCode, token: created.value.token }
  const joined = await post("join", { code: roomCode, name: "Suspect2" })
  const p2 = { code: roomCode, token: joined.value.token }

  const started = await post("mystery", { ...p1, action: "start" })
  assert.equal(started.status, 200)
  assert.equal(typeof started.value.seed, "number")

  assert.equal((await post("mystery", { ...p1, x: 140, y: 220, alive: true, armed: false, coins: 4 })).status, 200)
  assert.equal((await post("mystery", { ...p2, x: 310, y: 180, alive: true, armed: true, coins: 1 })).status, 200)

  const mid1 = await (await fetch(`${base}/api/party/mystery?code=${roomCode}&token=${p1.token}`)).json()
  const mid2 = await (await fetch(`${base}/api/party/mystery?code=${roomCode}&token=${p2.token}`)).json()
  assert.equal(mid1.selfRole !== mid2.selfRole, true)
  assert.deepEqual(mid1.roles, {})
  const otherSeenByP1 = mid1.players.find((p) => p.id === mid2.selfId)
  assert.equal(otherSeenByP1?.mystery.role, undefined)

  assert.equal((await post("mystery", { ...p1, action: "drop_lantern", x: 250, y: 190 })).status, 200)
  assert.equal((await post("mystery", { ...p2, action: "finish", winner: "culprit", winReason: "Outlasted the alley" })).status, 200)

  const endRes = await (await fetch(`${base}/api/party/mystery?code=${roomCode}&token=${p1.token}`)).json()
  assert.equal(endRes.winner, "culprit")
  assert.equal(Object.keys(endRes.roles).length, 2)
})

test("runs MV Salish Crossing solo practice without a second device", async () => {
  const created = await post("ferry", { action: "solo", name: "Solo Mate" })
  assert.equal(created.status, 201)
  assert.match(created.value.code, /^[A-HJ-NP-Z]{4}$/)
  assert.equal(created.value.state.phase, "playing")
  assert.equal(created.value.state.mode, "solo")
  assert.equal(created.value.state.players.length, 10)
  assert.equal(created.value.state.players.filter((p) => p.human).length, 1)
  assert.equal(created.value.state.orders.length > 0, true)
  const host = { code: created.value.code, token: created.value.token }
  const live = await (await fetch(`${base}/api/party/ferry?code=${host.code}&token=${host.token}`)).json()
  assert.equal(live.legName.includes("Victoria"), true)
  assert.equal(JSON.stringify(live).includes(host.token), false)
})

test("syncs a 2-player MV Salish Crossing crew on one bridge", async () => {
  const created = await post("ferry", { action: "create", name: "First Mate" })
  assert.equal(created.status, 201)
  const host = { code: created.value.code, token: created.value.token }
  const joined = await post("ferry", { action: "join", code: host.code, name: "Deckhand" })
  assert.equal(joined.status, 201)
  const guest = { code: host.code, token: joined.value.token }
  const started = await post("ferry", { ...host, action: "start" })
  assert.equal(started.status, 200)
  assert.equal(started.value.state.mode, "crew")
  assert.equal(started.value.state.players.filter((p) => p.human).length, 2)
  assert.equal(started.value.state.orders.length > 0, true)
  const order = started.value.state.orders[0]
  assert.equal(Boolean(order.ownerId), true)
  assert.equal(order.ownerId === order.playerId, false)
  assert.match(order.label, new RegExp(order.controlName.toUpperCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))
  if (order.target !== "Ready") assert.equal(order.label.includes(order.target.toUpperCase()), true)
  const actor = started.value.state.players.find((p) => p.id === (order.ownerId || order.playerId))
  const token = actor?.id === created.value.selfId ? host.token : guest.token
  const miss = await post("ferry", { code: host.code, token, action: "input", controlId: order.controlId, value: order.target === "Ready" ? "Nope" : "Nope" })
  assert.equal(miss.status, 200)
  if (order.target !== "Ready") assert.equal(miss.value.result, "miss")
  const hit = await post("ferry", { code: host.code, token, action: "input", controlId: order.controlId, value: order.target })
  assert.equal(hit.status, 200)
  assert.equal(hit.value.state.ordersNailed >= 1, true)

  const ac = new AbortController()
  const streamRes = await fetch(`${base}/api/party/ferry/stream?code=${host.code}&token=${host.token}`, { signal: ac.signal })
  assert.equal(streamRes.status, 200)
  const reader = streamRes.body.getReader()
  const { value } = await reader.read()
  const chunk = new TextDecoder().decode(value)
  assert.equal(chunk.includes("event: ferry"), true)
  ac.abort()
})

test("resets a finished Salish Crossing room to lobby so Sail Again is not circular", async () => {
  const created = await post("ferry", { action: "create", name: "First Mate" })
  assert.equal(created.status, 201)
  const host = { code: created.value.code, token: created.value.token }
  const joined = await post("ferry", { action: "join", code: host.code, name: "Deckhand" })
  assert.equal(joined.status, 201)
  const guest = { code: host.code, token: joined.value.token }
  const hostId = created.value.selfId
  const guestId = joined.value.selfId

  const started = await post("ferry", { ...host, action: "start" })
  assert.equal(started.status, 200)
  assert.equal(started.value.state.phase, "playing")
  assert.equal((await post("ferry", { ...host, action: "again" })).status, 409)

  const finished = await post("ferry", { ...host, action: "force-finish" })
  assert.equal(finished.status, 200)
  assert.equal(finished.value.state.phase, "debrief")

  const ac = new AbortController()
  const stream = await openSseReader(`${base}/api/party/ferry/stream?code=${host.code}&token=${guest.token}`, ac.signal)
  await stream.waitFor((event) => event.event === "ferry" && event.data.phase === "debrief")

  const reset = await post("ferry", { ...host, action: "again" })
  assert.equal(reset.status, 200)
  assert.equal(reset.value.state.phase, "lobby")
  assert.equal(reset.value.state.code, host.code)
  assert.equal(reset.value.state.score, 0)
  assert.equal(reset.value.state.orders.length, 0)
  assert.deepEqual(reset.value.state.players.map((player) => player.id).sort(), [hostId, guestId].sort())
  assert.equal(reset.value.state.players.every((player) => player.human && player.score === 0), true)

  const lobbyEvent = await stream.waitFor((event) => event.event === "ferry" && event.data.phase === "lobby")
  assert.equal(lobbyEvent.data.players.length, 2)
  const guestLive = await (await fetch(`${base}/api/party/ferry?code=${guest.code}&token=${guest.token}`)).json()
  assert.equal(guestLive.phase, "lobby")
  assert.equal(guestLive.players.some((player) => player.id === guestId), true)

  const restarted = await post("ferry", { ...host, action: "start" })
  assert.equal(restarted.status, 200)
  assert.equal(restarted.value.state.phase, "playing")
  assert.equal(restarted.value.state.players.filter((player) => player.human).length, 2)
  assert.equal(restarted.value.state.ordersNailed, 0)
  ac.abort()
})

test("assigns 10-player Deck Departments, caps live orders, and runs All-Hands Emergencies", async () => {
  const created = await post("ferry", { action: "create", name: "Mate1" })
  const code = created.value.code
  const players = [{ code, token: created.value.token }]
  for (let i = 2; i <= 10; i++) {
    const joined = await post("ferry", { action: "join", code, name: `Mate${i}` })
    assert.equal(joined.status, 201)
    players.push({ code, token: joined.value.token })
  }
  const overflow = await post("ferry", { action: "join", code, name: "Mate11" })
  assert.equal(overflow.status, 409)

  const started = await post("ferry", { ...players[0], action: "start" })
  assert.equal(started.status, 200)
  assert.equal(started.value.state.mode, "departments")
  assert.equal(started.value.state.departments, true)
  const departments = new Set(started.value.state.players.map((p) => p.department))
  assert.equal(departments.has("bridge"), true)
  assert.equal(departments.has("engine"), true)
  assert.equal(departments.has("galley"), true)
  assert.equal(started.value.state.orders.length <= 6, true)
  assert.equal(started.value.state.players.filter((p) => p.standingBy).length, 4)
  assert.equal(started.value.state.missHullDamage, 3)
  for (const order of started.value.state.orders) {
    const owner = started.value.state.players.find((p) => p.id === (order.ownerId || order.playerId))
    assert.equal(owner.department, order.department)
    assert.equal(owner.standingBy, false)
    assert.equal(owner.panel.includes(order.controlId), true)
  }

  const emergency = await post("ferry", { ...players[0], action: "force-emergency", kind: "tray-avalanche" })
  assert.equal(emergency.status, 200)
  assert.equal(emergency.value.state.emergency.kind, "tray-avalanche")
  assert.equal(emergency.value.state.emergency.needed, 40)
  let taps = emergency.value.state.emergency.taps
  for (const player of players) {
    const tapped = await post("ferry", { ...player, action: "emergency" })
    assert.equal(tapped.status, 200)
    taps = tapped.value.state.emergency ? tapped.value.state.emergency.taps : taps + 1
  }
  assert.equal(taps >= 10, true)
})

async function openSseReader(url, signal) {
  const res = await fetch(url, { signal })
  assert.equal(res.status, 200)
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  const events = []
  async function pump() {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let idx = buffer.indexOf("\n\n")
      while (idx !== -1) {
        const block = buffer.slice(0, idx)
        buffer = buffer.slice(idx + 2)
        let eventName = "message"
        let dataLine = ""
        for (const line of block.split("\n")) {
          if (line.startsWith("event:")) eventName = line.slice(6).trim()
          else if (line.startsWith("data:")) dataLine += line.slice(5).trim()
        }
        if (dataLine) events.push({ event: eventName, data: JSON.parse(dataLine) })
        idx = buffer.indexOf("\n\n")
      }
    }
  }
  pump().catch(() => {})
  return {
    events,
    async waitFor(predicate, timeoutMs = 1500) {
      const start = Date.now()
      while (Date.now() - start < timeoutMs) {
        const hit = events.find(predicate)
        if (hit) return hit
        await new Promise((r) => setTimeout(r, 20))
      }
      throw new Error("Timed out waiting for SSE event")
    },
  }
}

test("lets a crew member who boarded before cast off sail with the room", async () => {
  const created = await post("ferry", { action: "create", name: "First Mate" })
  assert.equal(created.status, 201)
  assert.equal(created.value.state.phase, "lobby")
  const host = { code: created.value.code, token: created.value.token }
  const joined = await post("ferry", { action: "join", code: host.code, name: "Lookout" })
  assert.equal(joined.status, 201)
  assert.equal(joined.value.state.phase, "lobby")
  assert.equal(joined.value.state.players.filter((player) => player.human).length, 2)
  assert.equal(joined.value.state.vipId, joined.value.selfId)

  const blocked = await post("ferry", { code: host.code, token: "not-the-crew", action: "start" })
  assert.equal(blocked.status, 404)

  const vipStart = await post("ferry", { code: host.code, token: joined.value.token, action: "start" })
  assert.equal(vipStart.status, 200)
  assert.equal(vipStart.value.state.phase, "playing")
  assert.equal(vipStart.value.state.players.filter((player) => player.human).map((player) => player.name).sort().join(","), "First Mate,Lookout")
  assert.equal(vipStart.value.state.orders.length > 0, true)
  for (const order of vipStart.value.state.orders) {
    assert.equal(order.ownerId === order.playerId, false)
    assert.equal(order.label.length > 8, true)
  }

  const third = await post("ferry", { action: "join", code: host.code, name: "Bosun" })
  assert.equal(third.status, 201)
  assert.equal(third.value.state.phase, "playing")
  const bosun = third.value.state.players.find((player) => player.id === third.value.selfId)
  assert.equal(Boolean(bosun), true)
  assert.equal(bosun.panel.length >= 5 && bosun.panel.length <= 6, true)
  const refused = await post("ferry", { code: host.code, token: third.value.token, action: "again" })
  assert.equal(refused.status, 403)

  const resumed = await post("ferry", { action: "resume", code: host.code, token: joined.value.token })
  assert.equal(resumed.status, 200)
  assert.equal(resumed.value.selfId, joined.value.selfId)
  assert.equal(resumed.value.state.players.some((player) => player.id === joined.value.selfId), true)
  const expired = await post("ferry", { action: "resume", code: host.code, token: "expired-seat-token" })
  assert.equal(expired.status, 404)
})

test("room chat, private DMs, WebRTC signaling (32 KB body), and members events", async () => {
  const created = await post("create", { name: "Alice" })
  const roomCode = created.value.state.code
  const alice = { code: roomCode, token: created.value.token }
  const joinBob = await post("join", { code: roomCode, name: "Bob" })
  const bob = { code: roomCode, token: joinBob.value.token }
  const joinCara = await post("join", { code: roomCode, name: "Cara" })
  const cara = { code: roomCode, token: joinCara.value.token }

  const ac = new AbortController()
  const streamA = await openSseReader(`${base}/api/party/stream?code=${roomCode}&token=${alice.token}`, ac.signal)
  const streamB = await openSseReader(`${base}/api/party/stream?code=${roomCode}&token=${bob.token}`, ac.signal)
  const streamC = await openSseReader(`${base}/api/party/stream?code=${roomCode}&token=${cara.token}`, ac.signal)

  const membersA = await streamA.waitFor((e) => e.event === "members")
  assert.equal(membersA.data.members.length, 3)
  const bobId = membersA.data.members.find((m) => m.name === "Bob").id
  const caraId = membersA.data.members.find((m) => m.name === "Cara").id

  // Room chat: broadcasts to all, caps at 180 chars, rate-limits >5 per 5s
  const longText = "x".repeat(220)
  const chat1 = await post("chat", { ...alice, text: longText })
  assert.equal(chat1.status, 200)
  assert.equal(chat1.value.message.text.length, 180)
  const chatEvB = await streamB.waitFor((e) => e.event === "chat" && e.data.message?.id === chat1.value.message.id)
  assert.equal(chatEvB.data.message.fromName, "Alice")

  for (let i = 0; i < 4; i++) assert.equal((await post("chat", { ...alice, text: `msg ${i}` })).status, 200)
  assert.equal((await post("chat", { ...alice, text: "rate limited" })).status, 429)

  // Private DM: delivered only to sender & recipient, never to Cara
  const dmRes = await post("dm", { ...alice, toId: bobId, text: "Meet at Fan Tan Alley" })
  assert.equal(dmRes.status, 200)
  const dmEvA = await streamA.waitFor((e) => e.event === "dm" && e.data.message?.id === dmRes.value.message.id)
  const dmEvB = await streamB.waitFor((e) => e.event === "dm" && e.data.message?.id === dmRes.value.message.id)
  assert.equal(dmEvA.data.message.text, "Meet at Fan Tan Alley")
  assert.equal(dmEvB.data.message.text, "Meet at Fan Tan Alley")
  await new Promise((r) => setTimeout(r, 60))
  assert.equal(streamC.events.some((e) => e.event === "dm" && e.data.message?.id === dmRes.value.message.id), false)

  // WebRTC signaling: large SDP (> 2048 bytes) routed strictly to Bob; voice_state broadcast to all
  const bigSdp = "v=0\r\n" + "a=candidate:".repeat(400)
  const offerRes = await post("signal", { ...alice, toId: bobId, kind: "offer", payload: { type: "offer", sdp: bigSdp } })
  assert.equal(offerRes.status, 200)
  const offerB = await streamB.waitFor((e) => e.event === "signal" && e.data.kind === "offer")
  assert.equal(offerB.data.payload.sdp.length, bigSdp.length)
  assert.equal(streamC.events.some((e) => e.event === "signal" && e.data.kind === "offer"), false)

  const vsRes = await post("signal", { ...bob, kind: "voice_state", payload: { speaking: true, muted: false, enabled: true } })
  assert.equal(vsRes.status, 200)
  const vsC = await streamC.waitFor((e) => e.event === "signal" && e.data.kind === "voice_state" && e.data.fromId === bobId)
  assert.equal(vsC.data.speaking, true)

  // Members update on leave
  assert.equal((await post("leave", { code: roomCode, token: cara.token, id: caraId })).status, 200)
  const membersAfter = await streamA.waitFor((e) => e.event === "members" && e.data.members.length === 2)
  assert.equal(membersAfter.data.members.length, 2)

  ac.abort()
})

test("sanitizes and preserves avatar summaries on party poses", async () => {
  const created = await post("create", { name: "Jay" })
  const roomCode = created.value.state.code
  const p1 = { code: roomCode, token: created.value.token }
  const joined = await post("join", { code: roomCode, name: "Delilah" })
  const p2 = { code: roomCode, token: joined.value.token }

  const res1 = await post("pose", {
    ...p1,
    x: 1,
    y: 0,
    z: 2,
    yaw: 0,
    speed: 0,
    atSeat: false,
    map: "victoria",
    outfit: "casual",
    emote: "drink:1234567890123",
    avatar: {
      kind: "preset",
      presetId: "jay",
      baseModelId: "leo",
      scarfColour: "#2f6d5a",
    },
  })
  assert.equal(res1.status, 200)

  const res2 = await post("pose", {
    ...p2,
    x: 3,
    y: 0,
    z: 4,
    yaw: 0,
    speed: 0,
    atSeat: false,
    map: "victoria",
    outfit: "casual",
    emote: "",
    avatar: {
      kind: "invalid",
      presetId: null,
      baseModelId: "hero",
      scarfColour: "not-a-hex",
    },
  })
  assert.equal(res2.status, 200)

  const posesForP2 = await (await fetch(`${base}/api/party/poses?code=${roomCode}&token=${p2.token}`)).json()
  assert.deepEqual(posesForP2.members[0].pose.avatar, {
    kind: "preset",
    presetId: "jay",
    baseModelId: "leo",
    scarfColour: "#2f6d5a",
  })
  assert.equal(posesForP2.members[0].pose.emote, "drink:1234567890123")

  const posesForP1 = await (await fetch(`${base}/api/party/poses?code=${roomCode}&token=${p1.token}`)).json()
  assert.deepEqual(posesForP1.members[0].pose.avatar, {
    kind: "custom",
    presetId: null,
    baseModelId: "hero",
    scarfColour: null,
  })
})

test("updates member display name live via party pose and broadcasts members", async () => {
  const created = await post("create", { name: "Visitor" })
  const roomCode = created.value.state.code
  const p1 = { code: roomCode, token: created.value.token }
  const joined = await post("join", { code: roomCode, name: "Delilah" })
  const p2 = { code: roomCode, token: joined.value.token }

  const ac = new AbortController()
  const streamP2 = await openSseReader(`${base}/api/party/stream?code=${roomCode}&token=${p2.token}`, ac.signal)
  await streamP2.waitFor((e) => e.event === "members" && e.data.members.length === 2)

  const res = await post("pose", {
    ...p1,
    name: "Duane",
    x: 2,
    y: 0,
    z: 3,
    yaw: 0,
    speed: 0,
    atSeat: false,
    map: "victoria",
    outfit: "casual",
    emote: "",
    avatar: {
      kind: "preset",
      presetId: "duane",
      baseModelId: "jamal",
      scarfColour: null,
    },
  })
  assert.equal(res.status, 200)

  const updatedMembers = await streamP2.waitFor(
    (e) => e.event === "members" && e.data.members.some((m) => m.name === "Duane"),
  )
  assert.ok(updatedMembers.data.members.some((m) => m.name === "Duane"))

  const posesForP2 = await (await fetch(`${base}/api/party/poses?code=${roomCode}&token=${p2.token}`)).json()
  assert.equal(posesForP2.members[0].name, "Duane")
  assert.equal(posesForP2.members[0].pose.name, "Duane")
  assert.equal(posesForP2.members[0].pose.avatar.presetId, "duane")

  ac.abort()
})
