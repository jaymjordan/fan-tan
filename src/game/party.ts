import type { HuntVisit } from "./hunt"

export type PartySession = { code: string; token: string }
export type PartyState = { code: string; members: { id: string; name: string; visits: HuntVisit[] }[] }

export type PartyAvatarSummary = {
  kind: "preset" | "custom"
  presetId: string | null
  baseModelId: string
  scarfColour: string | null
}

export type RemotePose = {
  x: number
  y: number
  z: number
  yaw: number
  speed: number
  atSeat: boolean
  map: string
  outfit: string
  emote: string
  name?: string
  avatar?: PartyAvatarSummary | null
}

export type RemoteMember = {
  id: string
  name: string
  pose: RemotePose
  poseAt: number
}

export type PartyPosesPayload = {
  code: string
  selfId: string
  members: RemoteMember[]
}

const ROOM_CODE = /^[A-HJ-NP-Z2-9]{8}$/

export function inviteCodeFromSearch(search: string): string | null {
  const code = new URLSearchParams(search).get("room")?.trim().toUpperCase() ?? ""
  return ROOM_CODE.test(code) ? code : null
}

export function shareableInviteUrl(pageUrl: string, code: string): string | null {
  if (!ROOM_CODE.test(code)) return null
  try {
    const page = new URL(pageUrl)
    const host = page.hostname.replace(/^\[|\]$/g, "")
    if (!/^https?:$/.test(page.protocol) || host === "localhost" || host === "127.0.0.1" || host === "::1") return null
    const invite = new URL(page.pathname, page.origin)
    invite.searchParams.set("room", code)
    return invite.href
  } catch {
    return null
  }
}

export function partyProgress(state: PartyState, stopIds: readonly string[]): { counts: number[]; together: number; finished: boolean } {
  const counts = stopIds.map((id) => state.members.filter((member) => member.visits.some((visit) => visit.id === id)).length)
  let together = 0
  while (together < stopIds.length && state.members.length > 0 && counts[together] === state.members.length) together++
  return { counts, together, finished: stopIds.length > 0 && together === stopIds.length }
}

const KEY = "lantern-days-party-v1"

export function loadParty(): PartySession | null {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? "null") as PartySession | null
    if (value && ROOM_CODE.test(value.code) && typeof value.token === "string" && value.token.length >= 24) return value
  } catch { /* separate devices keep separate rooms */ }
  return null
}

export function storeParty(session: PartySession | null): void {
  try {
    if (session) localStorage.setItem(KEY, JSON.stringify(session))
    else localStorage.removeItem(KEY)
  } catch { /* private browsing */ }
}

const PARTY_ORIGIN = ((import.meta as { env?: { VITE_PARTY_ORIGIN?: string } }).env?.VITE_PARTY_ORIGIN ?? "").replace(/\/$/, "")

export function partyApiUrl(path: string): string {
  return `${PARTY_ORIGIN}/api/party/${path}`
}

async function request(path: string, body?: object): Promise<unknown> {
  const response = await fetch(partyApiUrl(path), body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined)
  const text = await response.text()
  let data: { error?: string } | null = null
  try {
    data = text ? (JSON.parse(text) as { error?: string }) : null
  } catch {
    data = null
  }
  if (!response.ok) {
    if (data && typeof data.error === "string" && data.error) throw new Error(data.error)
    if (response.status === 404 && !PARTY_ORIGIN) {
      throw new Error("Family Room server is not connected on this site yet. Set VITE_PARTY_ORIGIN in Vercel to your Render party-server URL and redeploy.")
    }
    throw new Error("The family room is unavailable.")
  }
  if (data === null) throw new Error("The family room sent an invalid update.")
  return data
}

function stateOf(raw: unknown): PartyState {
  const data = raw as PartyState
  if (!data || !ROOM_CODE.test(data.code) || !Array.isArray(data.members)) throw new Error("The family room sent an invalid update.")
  return {
    code: data.code,
    members: data.members.filter((member) => member && typeof member.id === "string" && typeof member.name === "string" && Array.isArray(member.visits))
      .map((member) => ({ id: member.id, name: member.name.slice(0, 18), visits: member.visits.filter((visit) => visit && typeof visit.id === "string") })),
  }
}

export async function createParty(name: string): Promise<{ session: PartySession; state: PartyState }> {
  const result = await request("create", { name }) as { token: string; state: PartyState }
  if (typeof result.token !== "string") throw new Error("The family room did not return a player key.")
  const state = stateOf(result.state)
  return { session: { code: state.code, token: result.token }, state }
}

export async function joinParty(code: string, name: string): Promise<{ session: PartySession; state: PartyState }> {
  const result = await request("join", { code, name }) as { token: string; state: PartyState }
  if (typeof result.token !== "string") throw new Error("The family room did not return a player key.")
  const state = stateOf(result.state)
  return { session: { code: state.code, token: result.token }, state }
}

export async function partyState(session: PartySession): Promise<PartyState> {
  const raw = await request(`state?code=${encodeURIComponent(session.code)}&token=${encodeURIComponent(session.token)}`)
  return stateOf(raw)
}

export async function partyVisit(session: PartySession, visit: HuntVisit): Promise<PartyState> {
  return stateOf(await request("visit", { ...session, stopId: visit.id, method: visit.method }))
}

export async function leaveParty(session: PartySession): Promise<void> {
  await request("leave", session)
}

export async function sendPartyPose(session: PartySession, pose: RemotePose): Promise<void> {
  await request("pose", { ...session, ...pose })
}

export async function fetchPartyPoses(session: PartySession): Promise<PartyPosesPayload> {
  return (await request(
    `poses?code=${encodeURIComponent(session.code)}&token=${encodeURIComponent(session.token)}`,
  )) as PartyPosesPayload
}

export type RaceState = {
  dist: number
  laneX: number
  speed: number
  finishedSec: number | null
  attack: string
  attackLane: number
  attackDist: number
}

export type RacePayload = {
  code: string
  selfId: string
  startAt: number
  racers: Array<{ id: string; name: string; race: RaceState; raceAt: number }>
}

export async function startPartyRace(session: PartySession): Promise<number> {
  const res = (await request("race", { ...session, action: "start" })) as { startAt: number }
  return res.startAt
}

export async function sendPartyRace(session: PartySession, race: RaceState): Promise<void> {
  await request("race", { ...session, ...race })
}

export async function fetchPartyRace(session: PartySession): Promise<RacePayload> {
  return (await request(
    `race?code=${encodeURIComponent(session.code)}&token=${encodeURIComponent(session.token)}`,
  )) as RacePayload
}

export type LiftPlayerState = {
  x: number
  y: number
  alive: boolean
  floor: number
  score: number
}

export type LiftPayload = {
  code: string
  selfId: string
  startAt: number
  floors: number[]
  players: Array<{ id: string; name: string; lift: LiftPlayerState; liftAt: number }>
}

export async function startPartyLift(session: PartySession): Promise<{ startAt: number; floors: number[] }> {
  return (await request("lift", { ...session, action: "start" })) as { startAt: number; floors: number[] }
}

export async function sendPartyLift(session: PartySession, lift: LiftPlayerState): Promise<void> {
  await request("lift", { ...session, ...lift })
}

export async function fetchPartyLift(session: PartySession): Promise<LiftPayload> {
  return (await request(
    `lift?code=${encodeURIComponent(session.code)}&token=${encodeURIComponent(session.token)}`,
  )) as LiftPayload
}

export type ButterPlayerState = {
  heightM: number
  pieces: number
  collapsed: boolean
}

export type ButterPayload = {
  code: string
  selfId: string
  startAt: number
  endAt: number
  players: Array<{ id: string; name: string; butter: ButterPlayerState; butterAt: number }>
}

export async function startPartyButter(session: PartySession): Promise<{ startAt: number; endAt: number }> {
  return (await request("butter", { ...session, action: "start" })) as { startAt: number; endAt: number }
}

export async function sendPartyButter(session: PartySession, butter: ButterPlayerState): Promise<void> {
  await request("butter", { ...session, ...butter })
}

export async function fetchPartyButter(session: PartySession): Promise<ButterPayload> {
  return (await request(
    `butter?code=${encodeURIComponent(session.code)}&token=${encodeURIComponent(session.token)}`,
  )) as ButterPayload
}

export type TriviaPlayerState = {
  score: number
  round: number
  title: string
}

export type TriviaPayload = {
  code: string
  selfId: string
  seed: number
  startAt: number
  lies: Array<{ id: string; name: string; text: string }>
  screwTargetId: string | null
  screwerId: string | null
  screwAt: number
  players: Array<{ id: string; name: string; trivia: TriviaPlayerState; triviaAt: number }>
}

export async function startPartyTrivia(session: PartySession): Promise<{ seed: number; startAt: number }> {
  return (await request("trivia", { ...session, action: "start" })) as { seed: number; startAt: number }
}

export async function sendPartyTriviaScore(session: PartySession, state: TriviaPlayerState): Promise<void> {
  await request("trivia", { ...session, ...state })
}

export async function sendPartyTriviaLie(session: PartySession, text: string): Promise<void> {
  await request("trivia", { ...session, action: "lie", text })
}

export async function sendPartyTriviaScrew(session: PartySession, targetId: string): Promise<void> {
  await request("trivia", { ...session, action: "screw", targetId })
}

export async function fetchPartyTrivia(session: PartySession): Promise<TriviaPayload> {
  return (await request(
    `trivia?code=${encodeURIComponent(session.code)}&token=${encodeURIComponent(session.token)}`,
  )) as TriviaPayload
}

export type MysteryRole = "innocent" | "detective" | "culprit"

export type MysteryPlayerState = {
  x: number
  y: number
  alive: boolean
  armed: boolean
  coins: number
  hero?: boolean
  role?: MysteryRole
}

export type MysteryPayload = {
  code: string
  selfId: string
  selfRole: MysteryRole
  seed: number
  startAt: number
  droppedLantern: { x: number; y: number; pickedBy: string | null } | null
  winner: "innocents" | "hero" | "culprit" | null
  winReason: string
  roles: Record<string, MysteryRole>
  players: Array<{ id: string; name: string; mystery: MysteryPlayerState; mysteryAt: number }>
}

export async function startPartyMystery(
  session: PartySession,
): Promise<{ seed: number; startAt: number; selfRole: MysteryRole }> {
  return (await request("mystery", { ...session, action: "start" })) as {
    seed: number
    startAt: number
    selfRole: MysteryRole
  }
}

export async function sendPartyMysteryState(session: PartySession, state: MysteryPlayerState): Promise<void> {
  await request("mystery", { ...session, ...state })
}

export async function sendPartyMysteryDropLantern(session: PartySession, x: number, y: number): Promise<void> {
  await request("mystery", { ...session, action: "drop_lantern", x, y })
}

export async function sendPartyMysteryPickupLantern(session: PartySession): Promise<void> {
  await request("mystery", { ...session, action: "pickup_lantern" })
}

export async function sendPartyMysteryFinish(
  session: PartySession,
  winner: "innocents" | "hero" | "culprit",
  winReason: string,
): Promise<void> {
  await request("mystery", { ...session, action: "finish", winner, winReason })
}

export async function fetchPartyMystery(session: PartySession): Promise<MysteryPayload> {
  return (await request(
    `mystery?code=${encodeURIComponent(session.code)}&token=${encodeURIComponent(session.token)}`,
  )) as MysteryPayload
}

export type PartyChatMessage = {
  id: string
  fromId: string
  fromName: string
  text: string
  at: number
}

export type PartyChatPayload = {
  code: string
  message?: PartyChatMessage
  history?: PartyChatMessage[]
}

export type PartyDmMessage = {
  id: string
  fromId: string
  fromName: string
  toId: string
  toName: string
  text: string
  at: number
}

export type PartyDmPayload = {
  code: string
  message?: PartyDmMessage
  history?: PartyDmMessage[]
}

export type PartyVoiceState = {
  speaking: boolean
  muted: boolean
  enabled: boolean
}

export type PartyMemberSummary = {
  id: string
  name: string
  voice: PartyVoiceState
}

export type PartyMembersPayload = {
  code: string
  selfId: string
  members: PartyMemberSummary[]
}

export type PartySignalKind = "offer" | "answer" | "ice" | "voice_state"

export type PartySignalPayload = {
  code: string
  kind: PartySignalKind
  fromId: string
  toId?: string
  payload?: unknown
  speaking?: boolean
  muted?: boolean
  enabled?: boolean
}

export type PartyStreamExtras = {
  onChat?: (payload: PartyChatPayload) => void
  onDm?: (payload: PartyDmPayload) => void
  onSignal?: (payload: PartySignalPayload) => void
  onMembers?: (payload: PartyMembersPayload) => void
}

export async function sendPartyChat(session: PartySession, text: string): Promise<PartyChatMessage> {
  const res = (await request("chat", { ...session, text })) as { message: PartyChatMessage }
  return res.message
}

export async function sendPartyDm(session: PartySession, toId: string, text: string): Promise<PartyDmMessage> {
  const res = (await request("dm", { ...session, toId, text })) as { message: PartyDmMessage }
  return res.message
}

export async function sendPartySignal(
  session: PartySession,
  kind: PartySignalKind,
  options: { toId?: string; payload?: unknown } = {},
): Promise<void> {
  await request("signal", { ...session, kind, ...options })
}

export function openPartyStream(
  session: PartySession,
  onPoses: (payload: PartyPosesPayload) => void,
  onError?: () => void,
  onRace?: (payload: RacePayload) => void,
  onLift?: (payload: LiftPayload) => void,
  onButter?: (payload: ButterPayload) => void,
  onTrivia?: (payload: TriviaPayload) => void,
  onMystery?: (payload: MysteryPayload) => void,
  extras?: PartyStreamExtras,
): () => void {
  if (typeof EventSource === "undefined") return () => {}
  const url = partyApiUrl(`stream?code=${encodeURIComponent(session.code)}&token=${encodeURIComponent(session.token)}`)
  let closed = false
  let es: EventSource | null = null
  let retryTimer: ReturnType<typeof setTimeout> | null = null
  let backoffMs = 1000

  const connect = () => {
    if (closed) return
    es = new EventSource(url)
    es.onopen = () => {
      backoffMs = 1000
    }
    es.addEventListener("poses", (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent<string>).data) as PartyPosesPayload
        if (data && Array.isArray(data.members)) onPoses(data)
      } catch {
        /* ignore malformed frame */
      }
    })
    es.addEventListener("members", (ev) => {
      if (!extras?.onMembers) return
      try {
        const data = JSON.parse((ev as MessageEvent<string>).data) as PartyMembersPayload
        if (data && Array.isArray(data.members)) extras.onMembers(data)
      } catch {
        /* ignore malformed frame */
      }
    })
    es.addEventListener("chat", (ev) => {
      if (!extras?.onChat) return
      try {
        const data = JSON.parse((ev as MessageEvent<string>).data) as PartyChatPayload
        if (data && (data.message || Array.isArray(data.history))) extras.onChat(data)
      } catch {
        /* ignore malformed frame */
      }
    })
    es.addEventListener("dm", (ev) => {
      if (!extras?.onDm) return
      try {
        const data = JSON.parse((ev as MessageEvent<string>).data) as PartyDmPayload
        if (data && (data.message || Array.isArray(data.history))) extras.onDm(data)
      } catch {
        /* ignore malformed frame */
      }
    })
    es.addEventListener("signal", (ev) => {
      if (!extras?.onSignal) return
      try {
        const data = JSON.parse((ev as MessageEvent<string>).data) as PartySignalPayload
        if (data && data.kind) extras.onSignal(data)
      } catch {
        /* ignore malformed frame */
      }
    })
    es.addEventListener("race", (ev) => {
      if (!onRace) return
      try {
        const data = JSON.parse((ev as MessageEvent<string>).data) as RacePayload
        if (data && Array.isArray(data.racers)) onRace(data)
      } catch {
        /* ignore malformed frame */
      }
    })
    es.addEventListener("lift", (ev) => {
      if (!onLift) return
      try {
        const data = JSON.parse((ev as MessageEvent<string>).data) as LiftPayload
        if (data && Array.isArray(data.players)) onLift(data)
      } catch {
        /* ignore malformed frame */
      }
    })
    es.addEventListener("butter", (ev) => {
      if (!onButter) return
      try {
        const data = JSON.parse((ev as MessageEvent<string>).data) as ButterPayload
        if (data && Array.isArray(data.players)) onButter(data)
      } catch {
        /* ignore malformed frame */
      }
    })
    es.addEventListener("trivia", (ev) => {
      if (!onTrivia) return
      try {
        const data = JSON.parse((ev as MessageEvent<string>).data) as TriviaPayload
        if (data && Array.isArray(data.players)) onTrivia(data)
      } catch {
        /* ignore malformed frame */
      }
    })
    es.addEventListener("mystery", (ev) => {
      if (!onMystery) return
      try {
        const data = JSON.parse((ev as MessageEvent<string>).data) as MysteryPayload
        if (data && Array.isArray(data.players)) onMystery(data)
      } catch {
        /* ignore malformed frame */
      }
    })
    es.onerror = () => {
      onError?.()
      if (closed) return
      es?.close()
      es = null
      if (retryTimer) clearTimeout(retryTimer)
      const wait = backoffMs
      backoffMs = Math.min(15000, backoffMs * 2)
      retryTimer = setTimeout(connect, wait)
    }
  }

  connect()
  return () => {
    closed = true
    if (retryTimer) {
      clearTimeout(retryTimer)
      retryTimer = null
    }
    es?.close()
    es = null
  }
}
