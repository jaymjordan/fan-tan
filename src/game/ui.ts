import type { HuntStop, HuntVisit } from "./hunt"
import { partyProgress, type PartyState } from "./party"
import type { ControlFeel } from "./controls"
import { BIRTHDAY_CHOICES, type BirthdayChoice } from "./birthday"
import {
  LANDMARK_STAMPS,
  PASSPORT_SCARF_UNLOCKS,
  PASSPORT_STAMPS,
  PUBLIC_EMOTES,
  QUICK_JUMP_SPOTS,
  formatPassportBest,
  nextPassportUnlock,
  type GameMode,
  type PublicEmoteKind,
} from "./publicMode"
import { NPC_CAST } from "../npcs/cast"
import {
  ALL_PLAYED_KEEPSAKE_ID,
  ARCADE_GAMES,
  formatArcadeBest,
  keepsakeTitle,
} from "./arcade"

export type PassportTab = "minigames" | "places" | "rewards"

const OUTDOOR_NEIGHBOURS = NPC_CAST.filter((c) => !c.attachToBus && !c.interiorRoom)

export type DoorView = {
  day: number
  title: string
  state: "locked" | "open" | "soon" | "done" | "progress"
  today: boolean
  mark: string
}

export type QuestView = {
  name: string
  kind: string
  detail: string
  done: boolean
  objectives: { text: string; done: boolean }[]
}

export type DialogueView = {
  token: number
  speaker?: string
  text: string
  choices?: string[]
  jitter: boolean
}

export type WalkHud = { place: string; when: string; prompt: string | null }

export type View =
  | {
      screen: "title"
      hasSave: boolean
      muted: boolean
      confirmReset: boolean
      storyAllowed: boolean
      supabaseReady: boolean
      accountEmail: string | null
      accountGuest: boolean
      familyAccess: boolean
      authNote: string | null
      authBusy: boolean
    }
  | {
      screen: "calendar"
      name: string
      dog: string
      doors: DoorView[]
      banner: string | null
      note: string | null
      reveal: string | null
      muted: boolean
      continueLabel: string | null
      birthdayUnlocked: boolean
      birthdayAge: number
      birthdayDone: boolean
    }
  | { screen: "soon"; day: number; weekday: string; title: string; teaser: string }
  | { screen: "birthday"; name: string; age: number; choice: BirthdayChoice | null }
  | { screen: "hunt"; unlocked: boolean; stops: HuntStop[]; visits: HuntVisit[]; readyId: string | null; note: string | null; checking: boolean; partyCode: string | null; partyInviteCode: string | null; partyInviteUrl: string | null; partyState: PartyState | null; partyBusy: boolean; partyNote: string | null }
  | {
      screen: "summary"
      day: number
      weekday: string
      title: string
      wrap: string
      clue: { title: string; text: string } | null
      reveal?: string | null
      allowance: number
      jitteryCleared: boolean
      energy: number
      mood: number
      money: number
    }
  | {
      screen: "play"
      place: string
      when: string
      energy: number
      mood: number
      money: number
      jittery: boolean
      lead: string
      prompt: string | null
      toasts: string[]
      dialogue: DialogueView | null
      journalOpen: boolean
      journalTab: "quests" | "clues" | "notes" | "arcade"
      arcade: {
        plays: Record<string, number>
        wins: Record<string, number>
        best: Record<string, number>
        keepsakes: string[]
      }
      quests: QuestView[]
      clues: { title: string; found: string; text: string; journal: string }[]
      notes: { title: string; body: string }[]
      muted: boolean
      debug: string | null
      tokens: number
      quality: "low" | "medium" | "high"
      fur: boolean
      raining: boolean
      controlFeel: ControlFeel
      boardOpen: boolean
      board: string | null
      pauseOpen: boolean
      volume: number
      coopOpen: boolean
      coopCode: string | null
      coopCount: number
      coopPeers: string[]
      mode: GameMode
      publicOnlineCount: number
      passportOpen: boolean
      passportTab: PassportTab
      passportStamps: string[]
      passportBestScores: Record<string, number>
      emoteSitting: boolean
    }

export type Hooks = {
  begin: (name: string, dog: string) => void
  continueGame: () => void
  enterPublic: () => void
  authMagicLink: (email: string) => void
  authGuest: () => void
  authSignOut: () => void
  passport: (open: boolean) => void
  passportTab: (tab: PassportTab) => void
  quickJump: (spotId: string) => void
  jumpToCoords: (x: number, z: number, yaw: number, label: string) => void
  startFamilyRoomHere: () => void
  publicEmote: (kind: PublicEmoteKind) => void
  askReset: () => void
  cancelReset: () => void
  openDay: (day: number) => void
  resume: () => void
  backToCalendar: () => void
  backToTitle: () => void
  togglePause: () => void
  setVolume: (v: number) => void
  setWalkSpeed: (feel: ControlFeel) => void
  interact: () => void
  advance: () => void
  choose: (index: number) => void
  journal: (open: boolean) => void
  journalTab: (tab: "quests" | "clues" | "notes" | "arcade") => void
  mute: () => void
  quality: () => void
  fur: () => void
  rain: () => void
  controls: () => void
  board: (action: string, source: HTMLElement) => void
  hunt: (action: "open" | "check" | "self" | "answer", id?: string, answer?: number) => void
  party: (action: "create" | "join" | "leave" | "copy", code?: string) => void
  coop: (action: "open" | "close" | "create" | "join" | "leave" | "copy" | "wave", code?: string) => void
  character: () => void
  minigame: (kind: "bus-race" | "pinball") => void
  birthday: (choice?: BirthdayChoice) => void
}

const reduced = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches

export function mount(root: HTMLElement, hooks: Hooks): { sync: (view: View) => void; walk: (hud: WalkHud) => void; flash: () => void; hearts: () => void } {
  root.innerHTML = `
    <section class="screen title" data-screen="title"></section>
    <section class="screen calendar" data-screen="calendar"></section>
    <section class="screen hunt" data-screen="hunt"></section>
    <section class="screen birthday" data-screen="birthday"></section>
    <section class="screen sheet" data-screen="soon"></section>
    <section class="screen sheet" data-screen="summary"></section>
    <section class="screen play" data-screen="play">
      <header class="hud">
        <div class="hud-top">
          <div><p class="where"></p><p class="when"></p></div>
          <div class="hud-actions">
            <button type="button" data-act="days">Days</button>
            <button type="button" data-act="journal">Journal</button>
            <button type="button" data-act="passport" hidden>Passport</button>
            <span class="online-pill" data-online-pill hidden>1 in Victoria</span>
            <button type="button" data-act="quality" data-debug-only="1">Gfx</button>
            <button type="button" data-act="fur" data-debug-only="1" aria-label="Toggle dog fur">Fur</button>
            <button type="button" data-act="rain" data-debug-only="1" aria-label="Toggle rain">Dry</button>
            <button type="button" data-act="controls" aria-label="Walk speed">Jog</button>
            <button type="button" data-act="character" aria-label="Character selector">Character</button>
            <button type="button" data-act="coop">Co-op</button>
            <button type="button" data-act="pause" aria-label="Pause menu">Pause</button>
            <button type="button" data-act="parent" data-debug-only="1" aria-label="Parent mode">⚙</button>
            <button type="button" data-act="mute">Sound</button>
          </div>
        </div>
        <div class="meters">
          <div class="stat"><span>Energy</span><div class="bar"><i data-meter="energy"></i></div></div>
          <div class="stat mood"><span>Mood</span><div class="bar"><i data-meter="mood"></i></div></div>
          <div class="money"><span>Cash</span><b data-money></b><em data-tokens></em><em class="chip" data-jitter hidden>jittery</em></div>
        </div>
      </header>
      <p class="lead"></p>
      <div class="stage">
        <canvas tabindex="0" aria-label="Walk around Victoria"></canvas>
        <div class="prompt" hidden></div>
        <div class="emote-bar" role="toolbar" aria-label="Emotes" hidden>
          ${PUBLIC_EMOTES.map(
            (e) =>
              `<button type="button" class="emote-btn" data-emote="${e.id}" aria-label="${escapeHtml(e.label)}" title="${escapeHtml(e.label)}"><span aria-hidden="true">${e.icon}</span><span class="emote-label">${escapeHtml(e.id === "drink" ? "Drink" : e.label)}</span></button>`,
          ).join("")}
        </div>
        <div class="fx-hearts" aria-hidden="true"></div>
        <div class="toasts"></div>
        <div class="osm-credit" style="position:absolute;left:12px;bottom:8px;font:500 11px/1.2 system-ui,sans-serif;color:rgba(255,255,255,0.78);background:rgba(15,20,28,0.45);padding:2px 6px;border-radius:4px;pointer-events:none;z-index:3;">© OpenStreetMap contributors</div>
        <div class="pause-menu" hidden>
          <div class="pause-card">
            <h2>Lantern Days · Paused</h2>
            <label>Volume <input type="range" min="0" max="100" value="75" data-act="volume"></label>
            <label>Walk speed
              <div class="row">
                <button type="button" class="mini" data-speed="gentle">Walk</button>
                <button type="button" class="mini" data-speed="standard">Jog</button>
                <button type="button" class="mini" data-speed="fast">Fast</button>
              </div>
            </label>
            <div class="row">
              <button type="button" class="mini" data-act="character">Character</button>
              <button type="button" class="mini" data-act="bus-race">Bus Race</button>
              <button type="button" class="mini" data-act="pinball">516 Fisgard Pinball</button>
            </div>
            <div class="row">
              <button type="button" class="btn" data-act="resume-play">Resume</button>
              <button type="button" class="btn ghost" data-act="title">Quit</button>
            </div>
          </div>
        </div>
        <div class="pause-menu coop-menu" hidden>
          <div class="pause-card">
            <h2>Co-op Victoria (up to 10)</h2>
            <div class="coop-body"></div>
          </div>
        </div>
        <div class="pause-menu passport-menu" hidden>
          <div class="pause-card passport-card">
            <div class="passport-head">
              <div>
                <p class="eyebrow">Public Victoria</p>
                <h2>Victoria Passport</h2>
              </div>
              <button type="button" class="mini" data-act="close-passport">Close</button>
            </div>
            <div class="passport-tabs" role="tablist" aria-label="Passport sections">
              <button type="button" role="tab" data-passport-tab="minigames">Minigames</button>
              <button type="button" role="tab" data-passport-tab="places">Places &amp; People</button>
              <button type="button" role="tab" data-passport-tab="rewards">Rewards &amp; Travel</button>
            </div>
            <div class="passport-body"></div>
            <div class="passport-footer">
              <button type="button" class="btn" data-act="start-family-room">Start Family Room Here</button>
            </div>
          </div>
        </div>
        <div class="fade"></div>
        <div class="journal" hidden>
          <header>
            <div class="tabs">
              <button type="button" data-tab="quests">Quests</button>
              <button type="button" data-tab="clues">Clues</button>
              <button type="button" data-tab="notes">Notes</button>
              <button type="button" data-tab="arcade">Arcade</button>
            </div>
            <button type="button" class="mini" data-act="close-journal">Close</button>
          </header>
          <div class="body"></div>
        </div>
      </div>
      <div class="dock">
        <div class="dialogue" hidden>
          <p class="who"></p>
          <p class="line"></p>
          <div class="choices"></div>
        </div>
        <div class="controls">
          <div class="stick" id="stick" aria-label="Move">
            <div class="nub" id="nub"></div>
          </div>
          <button type="button" class="look" data-act="look">Look</button>
        </div>
        <p class="keys">WASD move · drag to look · Space looks · J journal</p>
      </div>
      <div class="board-panel" hidden></div>
      <aside class="tracker"></aside>
    </section>
  `

  if (typeof location !== "undefined" && new URLSearchParams(location.search).get("debug") === "1") {
    document.body.classList.add("debug-hud")
  }
  const q = <T extends Element>(sel: string) => root.querySelector<T>(sel)!
  root.addEventListener("input", (event) => {
    const el = event.target as HTMLInputElement | null
    if (el?.dataset.act === "volume") {
      hooks.setVolume(Math.max(0, Math.min(1, Number(el.value) / 100)))
    }
  })
  const title = q<HTMLElement>('[data-screen="title"]')
  const calendar = q<HTMLElement>('[data-screen="calendar"]')
  const hunt = q<HTMLElement>('[data-screen="hunt"]')
  const birthday = q<HTMLElement>('[data-screen="birthday"]')
  const soon = q<HTMLElement>('[data-screen="soon"]')
  const summary = q<HTMLElement>('[data-screen="summary"]')
  const play = q<HTMLElement>('[data-screen="play"]')
  const fade = q<HTMLElement>(".fade")

  let lineToken = -1
  let shown = 0
  let full = ""
  let timer = 0
  let pendingChoices: string[] | null = null

  root.addEventListener("click", (event) => {
    const target = event.target as HTMLElement
    const action = target.closest<HTMLElement>("[data-act]")?.dataset.act
    if (action === "begin") hooks.begin(q<HTMLInputElement>("#name").value, q<HTMLInputElement>("#dog").value)
    if (action === "continue") hooks.continueGame()
    if (action === "enter-public") hooks.enterPublic()
    if (action === "auth-magic") hooks.authMagicLink(q<HTMLInputElement>("#auth-email")?.value ?? "")
    if (action === "auth-guest") hooks.authGuest()
    if (action === "auth-signout") hooks.authSignOut()
    if (action === "passport") hooks.passport(true)
    if (action === "close-passport") hooks.passport(false)
    if (action === "start-family-room") {
      hooks.startFamilyRoomHere()
      return
    }
    const emoteId = target.closest<HTMLElement>("[data-emote]")?.dataset.emote
    if (emoteId === "wave" || emoteId === "cheer" || emoteId === "drink" || emoteId === "sit") {
      hooks.publicEmote(emoteId)
      return
    }
    const pTab = target.closest<HTMLElement>("[data-passport-tab]")?.dataset.passportTab
    if (pTab === "minigames" || pTab === "places" || pTab === "rewards") {
      hooks.passportTab(pTab)
      return
    }
    const jumpMiniId = target.closest<HTMLElement>("[data-jump-minigame]")?.dataset.jumpMinigame
    if (jumpMiniId) {
      const def = PASSPORT_STAMPS.find((s) => s.id === jumpMiniId)
      if (def) hooks.jumpToCoords(def.jump.x, def.jump.z, def.jump.yaw, def.title)
      return
    }
    const jumpLmId = target.closest<HTMLElement>("[data-jump-landmark]")?.dataset.jumpLandmark
    if (jumpLmId) {
      const lm = LANDMARK_STAMPS.find((l) => l.id === jumpLmId)
      if (lm) hooks.jumpToCoords(lm.x, lm.z, lm.yaw, lm.title)
      return
    }
    const jumpId = target.closest<HTMLElement>("[data-jump]")?.dataset.jump
    if (jumpId) {
      hooks.quickJump(jumpId)
      return
    }
    if (action === "reset") hooks.askReset()
    if (action === "cancel-reset") hooks.cancelReset()
    if (action === "mute") hooks.mute()
    if (action === "days" || action === "back") hooks.backToCalendar()
    if (action === "title") hooks.backToTitle()
    if (action === "pause" || action === "resume-play") hooks.togglePause()
    if (action === "bus-race" || action === "pinball") {
      hooks.minigame(action)
      return
    }
    if (action === "coop") hooks.coop("open")
    if (action === "character") hooks.character()
    const coopBtn = target.closest<HTMLElement>("[data-coop]")
    if (coopBtn?.dataset.coop) {
      hooks.coop(
        coopBtn.dataset.coop as "close" | "create" | "join" | "leave" | "copy" | "wave",
        q<HTMLInputElement>("#coop-code")?.value,
      )
      return
    }
    const speedBtn = target.closest<HTMLButtonElement>("[data-speed]")
    if (speedBtn?.dataset.speed) {
      hooks.setWalkSpeed(speedBtn.dataset.speed as ControlFeel)
      return
    }
    if (action === "resume") hooks.resume()
    if (action === "journal") hooks.journal(true)
    if (action === "close-journal") hooks.journal(false)
    if (action === "look") hooks.interact()
    if (action === "quality") hooks.quality()
    if (action === "fur") hooks.fur()
    if (action === "rain") hooks.rain()
    if (action === "controls") hooks.controls()
    if (action === "hunt") hooks.hunt("open")
    if (action === "birthday") hooks.birthday()
    if (action === "board") hooks.board("open", target)
    if (action === "parent") hooks.board("parent", target)
    const boardAct = target.closest<HTMLElement>("[data-board]")?.dataset.board
    if (boardAct) hooks.board(boardAct, target.closest<HTMLElement>("[data-board]")!)
    if (action === "advance") {
      if (shown < full.length) finishLine()
      else hooks.advance()
    }
    const day = target.closest<HTMLElement>("[data-day]")?.dataset.day
    if (day) hooks.openDay(Number(day))
    const tab = target.closest<HTMLElement>("[data-tab]")?.dataset.tab
    if (tab === "quests" || tab === "clues" || tab === "notes" || tab === "arcade") hooks.journalTab(tab)
    const choice = target.closest<HTMLElement>("[data-choice]")?.dataset.choice
    if (choice) hooks.choose(Number(choice))
    const huntButton = target.closest<HTMLElement>("[data-hunt-action]")
    if (huntButton) hooks.hunt(huntButton.dataset.huntAction as "check" | "self" | "answer", huntButton.dataset.huntId, huntButton.dataset.answer === undefined ? undefined : Number(huntButton.dataset.answer))
    const partyButton = target.closest<HTMLElement>("[data-party-action]")
    if (partyButton) hooks.party(partyButton.dataset.partyAction as "create" | "join" | "leave" | "copy", q<HTMLInputElement>("#party-code")?.value)
    const birthdayButton = target.closest<HTMLElement>("[data-birthday-choice]")
    if (birthdayButton) hooks.birthday(birthdayButton.dataset.birthdayChoice as BirthdayChoice)
  })

  function show(screen: View["screen"]): void {
    for (const el of [title, calendar, hunt, birthday, soon, summary, play]) el.classList.toggle("on", el.dataset.screen === screen)
  }

  function showChoices(): void {
    const choices = q<HTMLElement>(".choices")
    if (shown < full.length) {
      choices.innerHTML = `<button type="button" data-act="advance">…</button>`
      return
    }
    if (pendingChoices) {
      choices.innerHTML = pendingChoices
        .map((label, index) => `<button type="button" data-choice="${index}"><span class="choice-num">${index + 1}</span>${escapeHtml(label)}</button>`)
        .join("")
      return
    }
    choices.innerHTML = `<button type="button" data-act="advance">Continue</button>`
  }

  function finishLine(): void {
    shown = full.length
    q<HTMLElement>(".line").textContent = full
    window.clearInterval(timer)
    showChoices()
  }

  function typeLine(text: string, choices?: string[]): void {
    full = text
    pendingChoices = choices ?? null
    shown = reduced ? text.length : 0
    const line = q<HTMLElement>(".line")
    window.clearInterval(timer)
    const tick = () => {
      shown = Math.min(full.length, shown + 1)
      line.textContent = full.slice(0, shown)
      if (shown >= full.length) {
        window.clearInterval(timer)
        showChoices()
      }
    }
    tick()
    if (shown < full.length) {
      showChoices()
      if (!reduced) timer = window.setInterval(tick, 16)
    }
  }

  function sync(view: View): void {
    show(view.screen)
    if (view.screen === "title") syncTitle(view)
    else if (view.screen === "calendar") syncCalendar(view)
    else if (view.screen === "hunt") syncHunt(view)
    else if (view.screen === "birthday") syncBirthday(view)
    else if (view.screen === "soon") syncSoon(view)
    else if (view.screen === "summary") syncSummary(view)
    else syncPlay(view)
  }

  function syncTitle(view: Extract<View, { screen: "title" }>): void {
    const fields = view.storyAllowed && (!view.hasSave || view.confirmReset)
    const signedIn = Boolean(view.accountEmail || view.accountGuest)
    const authBlock = view.supabaseReady
      ? signedIn
        ? `<div class="public-box">
             <p class="eyebrow">Public Victoria</p>
             <p class="public-status">Signed in as <strong>${escapeHtml(view.accountEmail ?? "Victoria Guest")}</strong>${view.familyAccess ? ' <span class="chip-invite">Invited Cast</span>' : ""}</p>
             <div class="row">
               <button class="btn" data-act="enter-public" type="button">Enter Victoria</button>
               <button class="btn ghost" data-act="auth-signout" type="button">Sign out</button>
             </div>
           </div>`
        : `<div class="public-box">
             <p class="eyebrow">Public Victoria</p>
             <p class="fine" style="margin-top:0">Walk Victoria, play the harbour ferry and street minigames, and see other players around town.</p>
             <label>Sign in with email (saves your character and unlocks invited cast)
               <input id="auth-email" type="email" autocomplete="email" placeholder="you@example.com">
             </label>
             <div class="row">
               <button class="btn" data-act="auth-magic" type="button" ${view.authBusy ? "disabled" : ""}>Send sign-in link</button>
               <button class="btn ghost" data-act="auth-guest" type="button" ${view.authBusy ? "disabled" : ""}>Play as guest</button>
             </div>
             ${view.authNote ? `<p class="fine">${escapeHtml(view.authNote)}</p>` : ""}
           </div>`
      : `<div class="public-box">
           <p class="eyebrow">Public Victoria</p>
           <p class="fine" style="margin-top:0">Walk Victoria, play all seven minigames, and choose your character.</p>
           <div class="row">
             <button class="btn" data-act="enter-public" type="button">Enter Victoria</button>
           </div>
         </div>`

    const storyBlock = view.storyAllowed
      ? `<div class="story-box">
           <p class="eyebrow">Private · December Story</p>
           ${
             fields
               ? `<label>What should we call you? <input id="name" maxlength="18" autocomplete="off" placeholder="You"></label>
                  <label>And the dog? <input id="dog" maxlength="18" autocomplete="off" value="Olly"></label>`
               : ""
           }
           <div class="row">
             ${view.hasSave && !view.confirmReset ? `<button class="btn" data-act="continue" type="button">Continue December</button><button class="btn ghost" data-act="reset" type="button">Start over</button>` : ""}
             ${fields ? `<button class="btn" data-act="begin" type="button">${view.confirmReset ? "Erase and begin" : "Start December"}</button>` : ""}
             ${view.confirmReset ? `<button class="btn ghost" data-act="cancel-reset" type="button">Keep my save</button>` : ""}
           </div>
           ${view.confirmReset ? `<p class="fine">This clears the calendar, the journal, and the posters on the wall.</p>` : `<p class="fine">Twenty-four doors. One opens each December day. Catch up whenever you like.</p>`}
         </div>`
      : ""

    title.innerHTML = `
      <div class="sky">
        <div class="lanterns"><i class="lantern"></i><i class="lantern"></i><i class="lantern"></i></div>
        <div class="buildings"><span></span><span></span><span></span></div>
        ${Array.from({ length: 12 }, (_, i) => `<i class="snowflake" style="left:${(i * 8) % 100}%; animation-duration:${6 + (i % 5)}s; animation-delay:${i * 0.4}s"></i>`).join("")}
        <div class="card">
          <p class="eyebrow">Victoria · Chinatown</p>
          <h1>Lantern Days</h1>
          <p class="tag">A quiet December evening in Victoria: a bus ride up Douglas, warm food-court windows, and the rain.</p>
          ${authBlock}
          ${storyBlock}
          <button class="icon-btn" data-act="mute" type="button">${view.muted ? "Sound is off" : "Sound is on"}</button>
        </div>
      </div>`
  }

  function syncCalendar(view: Extract<View, { screen: "calendar" }>): void {
    calendar.innerHTML = `
      <div class="cal-head">
        <div>
          <p class="who">${escapeHtml(view.name)} & ${escapeHtml(view.dog)}</p>
          <h2>December</h2>
        </div>
        <button class="mini" data-act="mute" type="button">${view.muted ? "Sound off" : "Sound on"}</button>
      </div>
      ${view.banner ? `<p class="banner">${escapeHtml(view.banner)}</p>` : ""}
      ${view.note ? `<p class="note">${escapeHtml(view.note)}</p>` : ""}
      ${view.reveal ? `<div class="reveal"><strong>Dad preview — not shown in the game yet</strong><p>${escapeHtml(view.reveal)}</p></div>` : ""}
      ${view.continueLabel ? `<div class="row"><button class="btn" data-act="resume" type="button">${escapeHtml(view.continueLabel)}</button></div>` : ""}
      <div class="hunt-callout"><div><strong>Victoria Hunt</strong><p>A public-landmark route for after Christmas. Explore together at your own pace.</p></div><button class="btn" data-act="hunt" type="button">View hunt</button></div>
      <div class="birthday-callout"><div><strong>New Year's Eve · ${view.birthdayAge === 15 ? "fifteen" : view.birthdayAge}</strong><p>A birthday lantern for the night the year turns.</p></div><button class="btn" data-act="birthday" type="button" ${view.birthdayUnlocked ? "" : "disabled"}>${!view.birthdayUnlocked ? "Opens Dec 31" : view.birthdayDone ? "Read birthday note" : "Open birthday lantern"}</button></div>
      <div class="doors">
        ${view.doors
          .map(
            (door) => `<button type="button" class="door ${door.state} ${door.today ? "today" : ""}" data-day="${door.day}">
              <span class="mark">${escapeHtml(door.mark)}</span>
              <span class="num">${door.day}</span>
              <span class="name">${escapeHtml(door.title)}</span>
            </button>`,
          )
          .join("")}
      </div>`
  }

  function syncBirthday(view: Extract<View, { screen: "birthday" }>): void {
    const chosen = BIRTHDAY_CHOICES.find((choice) => choice.id === view.choice)
    birthday.innerHTML = `
      <div class="birthday-head"><p class="eyebrow">Victoria · December 31</p><button class="mini" data-act="back" type="button">Calendar</button></div>
      <div class="birthday-card"><span class="birthday-lantern" aria-hidden="true">✦</span>
        <h2>${view.age === 15 ? "Fifteen" : view.age}, ${escapeHtml(view.name)}.</h2>
        <p>Two things begin tonight: a new year and a new age. The city has room for the version of you that arrives next.</p>
        ${chosen ? `<p class="birthday-memory">${escapeHtml(chosen.journal)}</p><p class="fine">Saved in your journal.</p>` : `<p>How do you want to mark the moment?</p><div class="birthday-choices">${BIRTHDAY_CHOICES.map((choice) => `<button class="btn" type="button" data-birthday-choice="${choice.id}">${escapeHtml(choice.label)}</button>`).join("")}</div>`}
      </div>`
  }

  function syncHunt(view: Extract<View, { screen: "hunt" }>): void {
    const next = view.stops.find((stop) => !view.visits.some((visit) => visit.id === stop.id))
    const party = view.partyState
    const group = party ? partyProgress(party, view.stops.map((stop) => stop.id)) : null
    const groupSize = party?.members.length ?? 0
    hunt.innerHTML = `
      <div class="hunt-head"><div><p class="eyebrow">Victoria · beyond December</p><h2>The city keeps glowing</h2></div><button class="mini" data-act="back" type="button">Calendar</button></div>
      <p class="hunt-intro">${view.stops.length} public stops, one story to share. Visit with your group, respect the people and places around you, and play during a time that works for your family.</p>
      ${!view.unlocked ? `<p class="banner">The hunt opens after Christmas Eve. You can preview the route now.</p>` : ""}
      <p class="fine">Location is checked only when you tap Check location. The game saves the stop and check-in method, never your coordinates. If location is unavailable, use a self check-in.</p>
      <section class="party-card" aria-label="Family room"><h3>Walk together</h3>
        ${view.partyCode ? `<p>Room code <strong class="party-code">${escapeHtml(view.partyCode)}</strong></p>
          ${view.partyInviteUrl ? `<label class="party-invite-label">Invite link<input id="party-invite" value="${escapeHtml(view.partyInviteUrl)}" readonly aria-label="Invite link"></label><button class="mini" data-party-action="copy" type="button">Copy invite link</button><p class="fine">Guests open the link, enter their own name, and join. The link contains no player key.</p>` : `<button class="mini" data-party-action="copy" type="button">Copy room code</button><p class="fine">Open this game using the MacBook's LAN address to make a link another device can open.</p>`}
          <p class="fine">Each person's visited stops appear here.</p>
          ${view.partyState ? `<ul class="party-members">${view.partyState.members.map((member) => `<li><span>${escapeHtml(member.name)}</span><strong>${member.visits.length}/${view.stops.length} stops</strong></li>`).join("")}</ul>` : ""}
          ${group && groupSize > 1 ? `<div class="party-route"><strong>Together: ${group.together}/${view.stops.length} stops</strong><p>${group.finished ? "Everyone in this room finished the route. You found the city together." : `Meet next at ${escapeHtml(view.stops[group.together].name)}. The shared route advances when everyone in this room checks in.`}</p></div>` : `<p class="fine">${party ? "Invite another player to start a shared route." : "Loading room progress…"}</p>`}
          <button class="mini" data-party-action="leave" type="button">Leave room</button>` : `<p class="fine">On the same Wi-Fi, open the game from the MacBook's family room server. Create a room or enter the host's code.</p>
          <div class="party-controls"><button class="btn" data-party-action="create" type="button" ${view.partyBusy ? "disabled" : ""}>Create room</button><label>Room code<input id="party-code" maxlength="8" autocapitalize="characters" autocomplete="off" placeholder="8 characters" value="${escapeHtml(view.partyInviteCode ?? "")}"></label><button class="btn ghost" data-party-action="join" type="button" ${view.partyBusy ? "disabled" : ""}>Join room</button></div>`}
        ${view.partyNote ? `<p class="note" role="status">${escapeHtml(view.partyNote)}</p>` : ""}
      </section>
      ${view.note ? `<p class="note" role="status">${escapeHtml(view.note)}</p>` : ""}
      <div class="hunt-stops">${view.stops.map((stop, index) => {
        const visit = view.visits.find((item) => item.id === stop.id)
        const active = view.unlocked && next?.id === stop.id
        const ready = active && view.readyId === stop.id
        const mapUrl = `https://www.google.com/maps/search/?api=1&query=${stop.latitude}%2C${stop.longitude}`
        return `<article class="hunt-stop ${visit ? "visited" : ""}">
          <div class="hunt-stop-top"><span class="hunt-number">${index + 1}</span><div><h3>${escapeHtml(stop.name)}</h3><p>${escapeHtml(stop.area)}</p></div><span class="hunt-status">${visit ? "Visited" : active ? "Next" : "Later"}</span></div>
          ${group && groupSize > 1 ? `<p class="party-stop-count">Room check-ins: ${group.counts[index]}/${groupSize}</p>` : ""}
          <p>${escapeHtml(stop.prompt)}</p>
          ${visit ? `<p class="hunt-mark">Lantern mark · ${escapeHtml(stop.mark)}</p><p class="hunt-journal">${escapeHtml(stop.journal)}</p><p class="fine">Checked in ${visit.method === "location" ? "with location" : "by self check-in"}.</p>` : active ? `<div class="hunt-actions"><a class="btn" href="${mapUrl}" target="_blank" rel="noopener noreferrer">Open map</a><a class="btn ghost" href="${escapeHtml(stop.sourceUrl)}" target="_blank" rel="noopener noreferrer">About this place</a><button class="btn" data-hunt-action="check" data-hunt-id="${stop.id}" type="button" ${view.checking ? "disabled" : ""}>${view.checking ? "Checking…" : "Check location"}</button><button class="btn ghost" data-hunt-action="self" data-hunt-id="${stop.id}" type="button">I'm here · self check-in</button></div>` : ""}
          ${ready ? `<div class="hunt-question"><p>${escapeHtml(stop.question)}</p>${stop.answers.map((answer, choice) => `<button type="button" data-hunt-action="answer" data-hunt-id="${stop.id}" data-answer="${choice}">${escapeHtml(answer)}</button>`).join("")}</div>` : ""}
        </article>`
      }).join("")}</div>
      ${!next ? `<p class="hunt-finale">Your lantern marks: ${view.stops.map((stop) => escapeHtml(stop.mark)).join(" · ")}. You finished the route, with more of the city left to explore.</p>` : ""}`
  }

  function syncSoon(view: Extract<View, { screen: "soon" }>): void {
    soon.innerHTML = `
      <p class="eyebrow">${escapeHtml(view.weekday)}</p>
      <h2>December ${view.day}</h2>
      <p>${escapeHtml(view.title)}</p>
      <p>${escapeHtml(view.teaser)}</p>
      <p class="fine">This door is unlocked, but the day inside is still being wrapped. Your other days are safe.</p>
      <button class="btn" data-act="back" type="button">Back to the calendar</button>`
  }

  function formatCash(amount: number): string {
    return Number.isInteger(amount) ? `$${amount}` : `$${amount.toFixed(2)}`
  }

  function syncSummary(view: Extract<View, { screen: "summary" }>): void {
    summary.innerHTML = `
      <div class="summary-card">
        <p class="eyebrow">${escapeHtml(view.weekday)}</p>
        <h2>December ${view.day} · ${escapeHtml(view.title)}</h2>
        <p>${escapeHtml(view.wrap)}</p>
        ${view.clue ? `<div class="hand">${escapeHtml(view.clue.title)}\n\n${escapeHtml(view.clue.text)}</div>` : ""}
        ${view.reveal ? `<div class="eve-reveal"><span class="birthday-lantern" aria-hidden="true">✦</span><p class="eyebrow">A lantern kept for tonight</p><p class="eve-note">${escapeHtml(view.reveal)}</p></div>` : ""}
        ${view.jitteryCleared ? `<p>The jitters clock out around midnight.</p>` : ""}
        <p class="fine">Energy ${Math.round(view.energy)} · Mood ${Math.round(view.mood)} · ${formatCash(view.money)}${view.allowance ? ` · allowance +$${view.allowance}` : ""}</p>
        <div class="row">
          <button class="btn" data-act="back" type="button">Start next morning</button>
          <button class="btn ghost" data-act="title" type="button">Return to title</button>
          ${view.day === 24 ? `<button class="btn ghost" data-act="hunt" type="button">Open Victoria Hunt</button>` : ""}
        </div>
      </div>`
  }

  function syncPlay(view: Extract<View, { screen: "play" }>): void {
    const isPublic = view.mode === "public"
    walk({ place: view.place, when: view.debug ? `${view.when} · ${view.debug}` : view.when, prompt: view.prompt })
    q<HTMLElement>(".meters").hidden = isPublic
    q<HTMLElement>(".lead").hidden = isPublic
    q<HTMLButtonElement>('[data-act="days"]').hidden = isPublic
    q<HTMLButtonElement>('[data-act="journal"]').hidden = isPublic
    q<HTMLButtonElement>('[data-act="passport"]').hidden = !isPublic
    const emoteBar = q<HTMLElement>(".emote-bar")
    emoteBar.hidden = !isPublic || Boolean(view.dialogue) || view.pauseOpen || view.passportOpen || view.coopOpen
    for (const btn of emoteBar.querySelectorAll<HTMLButtonElement>("[data-emote]")) {
      const active = btn.dataset.emote === "sit" && view.emoteSitting
      btn.classList.toggle("active", active)
      btn.setAttribute("aria-pressed", String(active))
    }
    const onlinePill = q<HTMLElement>("[data-online-pill]")
    onlinePill.hidden = !isPublic
    if (isPublic) {
      onlinePill.textContent = `${view.publicOnlineCount} in Victoria`
    }
    q<HTMLElement>("[data-meter=energy]").style.width = `${view.energy}%`
    q<HTMLElement>("[data-meter=mood]").style.width = `${view.mood}%`
    q<HTMLElement>("[data-money]").textContent = `${formatCash(view.money)} `
    q<HTMLElement>("[data-tokens]").textContent = `${view.tokens} lanterns`
    q<HTMLElement>("[data-jitter]").hidden = !view.jittery
    const gfx = view.quality === "high" ? "High" : view.quality === "medium" ? "Med" : "Low"
    q<HTMLButtonElement>('[data-act="quality"]').textContent = gfx
    q<HTMLButtonElement>('[data-act="fur"]').textContent = view.fur ? "Fur" : "No Fur"
    q<HTMLButtonElement>('[data-act="rain"]').textContent = view.raining ? "Rain" : "Dry"
    q<HTMLButtonElement>('[data-act="controls"]').textContent = view.controlFeel === "gentle" ? "Walk" : view.controlFeel === "standard" ? "Jog" : "Fast"
    q<HTMLButtonElement>('[data-act="coop"]').textContent = view.coopCode ? `Co-op · ${view.coopCount}/10` : "Co-op"
    q<HTMLElement>(".lead").textContent = view.lead
    q<HTMLButtonElement>('[data-act="mute"]').textContent = view.muted ? "Muted" : "Sound"
    q<HTMLElement>(".toasts").innerHTML = view.toasts.map((toast) => `<div class="toast">${escapeHtml(toast)}</div>`).join("")
    const coopEl = q<HTMLElement>(".coop-menu")
    coopEl.hidden = !view.coopOpen
    if (view.coopOpen) {
      const peersText = view.coopPeers.length ? view.coopPeers.map(escapeHtml).join(", ") : "Just you so far"
      q<HTMLElement>(".coop-body").innerHTML = view.coopCode
        ? `<p>Room code: <strong>${escapeHtml(view.coopCode)}</strong> (${view.coopCount}/10 players)</p>
           <p class="fine">With you: ${peersText}</p>
           <div class="row">
             <button type="button" class="mini" data-coop="wave">Wave</button>
             <button type="button" class="mini" data-coop="copy">Copy invite</button>
           </div>
           <div class="row">
             <button type="button" class="btn ghost" data-coop="leave">Leave room</button>
             <button type="button" class="btn" data-coop="close">Close</button>
           </div>`
        : `<p>Walk around Victoria together with up to 10 friends.</p>
           <div class="row">
             <button type="button" class="btn" data-act="start-family-room">Start Family Room Here</button>
           </div>
           <label>Or join with 8-character code
             <input id="coop-code" maxlength="8" autocomplete="off" placeholder="ABCD2345" style="text-transform:uppercase">
           </label>
           <div class="row">
             <button type="button" class="mini" data-coop="join">Join room</button>
             <button type="button" class="btn ghost" data-coop="close">Close</button>
           </div>`
    }
    const pauseEl = q<HTMLElement>(".pause-menu")
    pauseEl.hidden = !view.pauseOpen
    if (view.pauseOpen) {
      const volInput = q<HTMLInputElement>('[data-act="volume"]')
      volInput.value = String(Math.round(view.volume * 100))
      for (const btn of root.querySelectorAll<HTMLButtonElement>("[data-speed]")) {
        const active = btn.dataset.speed === view.controlFeel
        btn.classList.toggle("on", active)
        btn.setAttribute("aria-pressed", String(active))
      }
    }
    const journal = q<HTMLElement>(".journal")
    journal.hidden = !view.journalOpen
    if (view.journalOpen) {
      for (const button of root.querySelectorAll<HTMLButtonElement>("[data-tab]")) {
        button.classList.toggle("on", button.dataset.tab === view.journalTab)
      }
      q<HTMLElement>(".journal .body").innerHTML = journalHtml(view)
    }
    const passportEl = q<HTMLElement>(".passport-menu")
    passportEl.hidden = !view.passportOpen
    if (view.passportOpen) {
      const stampCount = view.passportStamps.length
      const goalMax = PASSPORT_SCARF_UNLOCKS[PASSPORT_SCARF_UNLOCKS.length - 1]?.requiredStamps ?? 12
      const pct = Math.min(100, Math.round((stampCount / goalMax) * 100))
      const nextUnlock = nextPassportUnlock(stampCount)
      for (const tabBtn of passportEl.querySelectorAll<HTMLButtonElement>("[data-passport-tab]")) {
        const active = tabBtn.dataset.passportTab === view.passportTab
        tabBtn.classList.toggle("active", active)
        tabBtn.setAttribute("aria-selected", String(active))
      }
      const progressHeader = `
        <div class="passport-progress-wrap">
          <div class="passport-progress-row">
            <span><strong>${stampCount}</strong> stamps collected</span>
            <small>${nextUnlock ? `Next scarf: ${escapeHtml(nextUnlock.name)} (${nextUnlock.requiredStamps - stampCount} more)` : "All reward scarves unlocked!"}</small>
          </div>
          <div class="passport-progress"><i style="width:${pct}%"></i></div>
        </div>`

      let bodyHtml = ""
      if (view.passportTab === "minigames") {
        const miniDone = PASSPORT_STAMPS.filter((s) => view.passportStamps.includes(s.id)).length
        bodyHtml = `
          <p class="fine" style="margin-top:6px">Minigame stamps: <strong>${miniDone}/${PASSPORT_STAMPS.length}</strong></p>
          <div class="passport-grid">
            ${PASSPORT_STAMPS.map((s) => {
              const done = view.passportStamps.includes(s.id)
              const best = view.passportBestScores[s.id]
              const scoreText =
                best !== undefined ? formatPassportBest(s, best) : done ? "Stamped" : "Not stamped yet"
              return `<div class="passport-stamp${done ? " done" : ""}">
                <strong>${done ? "✦ " : ""}${escapeHtml(s.title)}</strong>
                <small>${escapeHtml(s.place)}</small>
                <span>${escapeHtml(scoreText)}</span>
                <button type="button" class="mini passport-go" data-jump-minigame="${s.id}">Go there</button>
              </div>`
            }).join("")}
          </div>`
      } else if (view.passportTab === "places") {
        const lmDone = LANDMARK_STAMPS.filter((l) => view.passportStamps.includes(l.id)).length
        const metCount = OUTDOOR_NEIGHBOURS.filter((n) => view.passportStamps.includes(`npc:${n.id}`)).length
        bodyHtml = `
          <h3 class="passport-sub">Victoria Landmarks (${lmDone}/${LANDMARK_STAMPS.length})</h3>
          <div class="passport-grid">
            ${LANDMARK_STAMPS.map((lm) => {
              const done = view.passportStamps.includes(lm.id)
              return `<div class="passport-stamp${done ? " done" : ""}">
                <strong>${done ? "✦ " : ""}${escapeHtml(lm.title)}</strong>
                <small>${escapeHtml(lm.neighbourhood)}</small>
                <span>${done ? "Visited" : "Walk nearby to stamp"}</span>
                <button type="button" class="mini passport-go" data-jump-landmark="${lm.id}">Go there</button>
              </div>`
            }).join("")}
          </div>
          <h3 class="passport-sub">Victoria Neighbours Met (${metCount}/${OUTDOOR_NEIGHBOURS.length})</h3>
          <div class="passport-npc-chips">
            ${OUTDOOR_NEIGHBOURS.map((npc) => {
              const met = view.passportStamps.includes(`npc:${npc.id}`)
              return `<span class="passport-npc-chip${met ? " met" : ""}">${met ? "✦ " : ""}${escapeHtml(npc.name)}</span>`
            }).join("")}
          </div>`
      } else {
        bodyHtml = `
          <h3 class="passport-sub">Scarf Colour Rewards</h3>
          <p class="fine" style="margin-top:4px">Earned scarves appear in the Character selector. Zero extra textures, safe on phones.</p>
          <div class="passport-grid">
            ${PASSPORT_SCARF_UNLOCKS.map((r) => {
              const unlocked = stampCount >= r.requiredStamps
              return `<div class="passport-reward-card${unlocked ? " unlocked" : ""}">
                <span class="reward-dot" style="background:${r.hex}"></span>
                <div>
                  <strong>${escapeHtml(r.name)}</strong>
                  <small>${unlocked ? "Unlocked in Character" : `${r.requiredStamps} stamps required`}</small>
                </div>
              </div>`
            }).join("")}
          </div>
          <h3 class="passport-sub">Quick Jump Around Victoria</h3>
          <div class="row" style="margin-top:8px">
            ${QUICK_JUMP_SPOTS.map((spot) => `<button type="button" class="mini" data-jump="${spot.id}">${escapeHtml(spot.label)}</button>`).join("")}
          </div>`
      }
      q<HTMLElement>(".passport-body").innerHTML = `${progressHeader}${bodyHtml}`
    }
    const tracker = q<HTMLElement>(".tracker")
    tracker.hidden = isPublic
    const main = view.quests.find((quest) => quest.kind === "main" && !quest.done) ?? view.quests.find((quest) => quest.kind === "mystery")
    tracker.innerHTML = main
      ? `<p class="kind">${main.kind === "mystery" ? "Mystery" : "Quest"}</p><h2>${escapeHtml(main.name)}</h2><ul>${main.objectives.map((item) => `<li class="${item.done ? "done" : ""}">${escapeHtml(item.text)}</li>`).join("")}</ul><p class="keys">Arrows move · Space looks · J journal</p>`
      : ""

    const panel = q<HTMLElement>(".board-panel")
    panel.hidden = !view.boardOpen
    if (view.boardOpen && view.board) panel.innerHTML = view.board
    const box = q<HTMLElement>(".dialogue")
    const controls = q<HTMLElement>(".controls")
    if (!view.dialogue) {
      box.hidden = true
      controls.hidden = false
      lineToken = -1
      return
    }
    box.hidden = false
    controls.hidden = true
    box.classList.toggle("jitter", view.dialogue.jitter && !reduced)
    q<HTMLElement>(".dialogue .who").textContent = view.dialogue.speaker ?? ""
    q<HTMLElement>(".dialogue .who").hidden = !view.dialogue.speaker
    if (view.dialogue.token !== lineToken) {
      lineToken = view.dialogue.token
      typeLine(view.dialogue.text, view.dialogue.choices)
    } else if (shown >= full.length) {
      pendingChoices = view.dialogue.choices ?? null
      showChoices()
    }
    box.onclick = (event) => {
      if ((event.target as HTMLElement).closest("button")) return
      if (view.dialogue?.choices && shown >= full.length) return
      if (shown < full.length) finishLine()
      else if (!view.dialogue?.choices) hooks.advance()
    }
  }

  function walk(hud: WalkHud): void {
    const where = q<HTMLElement>(".where")
    const when = q<HTMLElement>(".when")
    const prompt = q<HTMLElement>(".prompt")
    if (where.textContent !== hud.place) where.textContent = hud.place
    if (when.textContent !== hud.when) when.textContent = hud.when
    if (prompt.textContent !== (hud.prompt ?? "")) prompt.textContent = hud.prompt ?? ""
    prompt.hidden = !hud.prompt
  }

  return {
    sync,
    walk,
    flash() {
      fade.classList.add("on")
      window.setTimeout(() => fade.classList.remove("on"), 50)
    },
    hearts() {
      if (reduced) return
      const layer = q<HTMLElement>(".fx-hearts")
      for (let i = 0; i < 4; i++) {
        const el = document.createElement("span")
        el.className = "fx-heart"
        el.textContent = "♥"
        el.style.left = `${44 + (i - 1.5) * 6}%`
        el.style.animationDelay = `${i * 85}ms`
        layer.appendChild(el)
        window.setTimeout(() => el.remove(), 1200)
      }
    },
  }
}

function journalHtml(view: Extract<View, { screen: "play" }>): string {
  if (view.journalTab === "arcade") {
    const played = ARCADE_GAMES.filter((game) => (view.arcade.plays[game.id] ?? 0) > 0).length
    const cards = ARCADE_GAMES.map((game) => {
      const best = view.arcade.best[game.id]
      const plays = view.arcade.plays[game.id] ?? 0
      const wins = view.arcade.wins[game.id] ?? 0
      const earned = view.arcade.keepsakes.includes(game.keepsakeId)
      return `<article class="arcade-card${earned ? " earned" : ""}">
        <p class="kind">${escapeHtml(game.place)}</p>
        <h3>${escapeHtml(game.title)}</h3>
        <p>${escapeHtml(game.scoreLabel)}: <strong>${escapeHtml(formatArcadeBest(game, best))}</strong></p>
        <p class="fine">Plays ${plays} · Wins ${wins}</p>
        <p class="fine">${earned ? `Keepsake: ${escapeHtml(game.keepsakeTitle)}` : `Keepsake: ${escapeHtml(game.milestoneHint)}`}</p>
      </article>`
    }).join("")
    const keepsakeList = view.arcade.keepsakes.length
      ? view.arcade.keepsakes.map((id) => `<span class="arcade-keepsake">${escapeHtml(keepsakeTitle(id))}</span>`).join("")
      : `<p class="fine">Play a minigame to start filling this card.</p>`
    const allPlayed = view.arcade.keepsakes.includes(ALL_PLAYED_KEEPSAKE_ID)
      ? `<p class="fine">December Arcade Card earned. All seven games have been played.</p>`
      : `<p class="fine">Play all seven games to earn the December Arcade Card.</p>`
    return `<section class="quest">
      <h3>December Arcade</h3>
      <p>Street games from her Victoria evenings. Best scores, plays, and small keepsakes stay here through Day 24 and after.</p>
      <p class="fine">${played} of ${ARCADE_GAMES.length} games played</p>
      ${allPlayed}
      <div class="arcade-keepsakes">${keepsakeList}</div>
      <div class="arcade-grid">${cards}</div>
    </section>`
  }
  if (view.journalTab === "clues") {
    if (!view.clues.length) return `<p>No scraps yet. The month is just getting started.</p>`
    return view.clues
      .map(
        (clue) =>
          `<article class="clue"><strong>${escapeHtml(clue.title)}</strong><p>${escapeHtml(clue.found)}</p><p class="hand">${escapeHtml(clue.text)}</p><p>${escapeHtml(clue.journal)}</p></article>`,
      )
      .join("")
  }
  if (view.journalTab === "notes") {
    const keepsakes: Array<{ title: string; detail: string; unlocked: boolean }> = [
      { title: "Route 30 Transfer", detail: "Stamped at Douglas & Herald · $2.50", unlocked: view.quests.some((q) => q.done) || view.notes.length > 0 },
      { title: "Dragon Alley Sketch", detail: "Warm bulb under the iron gate", unlocked: view.clues.length > 0 },
      { title: "December Rain Note", detail: "Steamed glass at Uptown food court", unlocked: view.notes.length > 1 },
      { title: "Value Village Tag", detail: "Secondhand wool, $12", unlocked: view.notes.some((n) => /cardigan|wool|village/i.test(n.body + n.title)) },
    ].filter((k) => k.unlocked)
    const scrapbookHtml = keepsakes.length
      ? `<section class="quest"><h3>December Scrapbook</h3><p>${keepsakes.map((k) => `<strong>${escapeHtml(k.title)}</strong>: ${escapeHtml(k.detail)}`).join("<br>")}</p></section>`
      : ""
    if (!view.notes.length && !scrapbookHtml) return `<p>The journal is still mostly blank.</p>`
    return (
      scrapbookHtml +
      [...view.notes]
        .reverse()
        .map((note) => `<article class="quest"><h3>${escapeHtml(note.title)}</h3><p>${escapeHtml(note.body)}</p></article>`)
        .join("")
    )
  }
  if (!view.quests.length) return `<p>No quests yet. Open a door.</p><button type="button" class="btn" data-act="board">Real-world quests</button>`
  return `<button type="button" class="btn" data-act="board">Real-world quests</button>` + view.quests
    .map(
      (quest) => `<article class="quest ${quest.done ? "done" : ""}">
        <p class="kind">${escapeHtml(quest.kind)}</p>
        <h3>${escapeHtml(quest.name)}</h3>
        <p>${escapeHtml(quest.detail)}</p>
        <ul>${quest.objectives.map((item) => `<li class="${item.done ? "done" : ""}">${escapeHtml(item.text)}</li>`).join("")}</ul>
      </article>`,
    )
    .join("")
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
}
