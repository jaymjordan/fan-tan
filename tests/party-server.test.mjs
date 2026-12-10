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
