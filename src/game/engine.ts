import * as THREE from "three"
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js"
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js"
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js"
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js"
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js"
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js"
import { CLUES, finalReveal, POSTERS } from "../content/config"
import {
  defaultCharacterSelection,
  familyPresetById,
  hasInvitedFamilyAccess,
  loadCharacterSelection,
  resolveCharacterModelUrl,
  storeCharacterSelection,
  type CharacterSelection,
} from "../content/characters"
import { dayById, DAYS } from "../content/days"
import { scriptFor } from "../content/scripts"
import type { Action, Dir, Pos, Save, Summary } from "../content/types"
import { loadDogModel, loadHeroModel, loadWorldAssets, type RiggedDog, type RiggedHero } from "../world/assets"
import { buildSkyPmrem, createRainSplashes, createWetReflectionStreaks } from "../world/atmosphere"
import { initBusFeature } from "../world/busFeature"
import { isInsideFoodCourt, nearestFoodCourtSeat, FOOD_COURT_SEATS, type FoodCourtSeat } from "../world/foodCourt"
import { NpcManager, type NpcTalkHit } from "../npcs/manager"
import { initUptownFeature } from "../uptown/index"
import { initAudioFeature } from "../audio/index"
import { initMenusFeature } from "../menus/index"
import {
  computeCameraTightness,
  computeCorridorCamLimit,
  computeFollowCameraPose,
  computeTightCameraShoulderOffset,
  findCorridorHeading,
  probeCameraDistance,
  shortestAngleDelta,
} from "./cameraFollow"
import {
  selectNearestInteractable,
  type CameraOverride,
  type GamePluginContext,
  type InteractTarget,
} from "./hooks"
import {
  applyNpcTalk,
  applyPetDog,
  BUS_FARE,
  FOOD_COST,
  getEveningStep,
  getEveningStepLabel,
  setEveningStep,
  spendCash,
  tickEveningStats,
} from "./eveningLoop"
import { createDog, createGhost, createHero, smoothMotion } from "../world/hero"
import { disposeObject3D, isPhoneDevice } from "../world/memory"
import { AdaptivePixelRatio, loadQuality, nextQuality, storeQuality, type Quality } from "../world/quality"
import { paintPoster, createScenery } from "../world/scenery"
import { createStreetLife } from "../world/streetLife"
import { outdoorStreetLifeActive } from "../world/streetPaths"
import { createStreetTraffic } from "../world/traffic"
import { makeEnvironmentTexture } from "../world/textures"
import { insideBusPack } from "../world/busPackGeometry"
import { DOUGLAS_SHOT } from "../world/douglasSidewalks"
import { CARILLON_CENTRE, CARILLON_SHOT } from "../world/carillonTower"
import { BLUE_BRIDGE_CENTRE, BLUE_BRIDGE_SHOT } from "../world/blueBridge"
import { THRIFT_STREET_SHOT } from "../world/thriftShop"
import { EMPRESS_FRONT_SHOT, EMPRESS_HARBOUR_SHOT } from "../world/empressHotel"
import {
  busFloorY,
  freeSpot,
  ROOMS,
  SPOTS,
  spotLevelOk,
  spotVisible,
  yawFromFacing,
  zoneAt,
  type Spot,
} from "../world/city"
import { getVolume, loadMute, playChime, playMotif, setMuted, setTune, setVolume, unlockAudio, updateAmbience, updateSpatialAudio } from "./audio"
import { adventYear, birthdayAge, birthdayUnlocked, calendarBanner, isDoorUnlocked, isTodayDoor, readOverride, wantsRevealPreview, weekdayFor } from "./calendar"
import { birthdayChoice, recordBirthday } from "./birthday"
import { currentDest, currentLead, displayName, enterDay, fill, isJittery, newGame, questViews } from "./logic"
import { pumpQueue } from "./runner"
import {
  approveMarks,
  buyReward,
  ensureBoard,
  equipCosmetic,
  exportSave,
  hashPin,
  importSave,
  markDone,
  openBox,
  redeemVoucher,
  rejectMarks,
  restoreWrittenLists,
  sameHash,
  writeQuest,
  writeReward,
  type Reveal,
} from "./board"
import { boardHtml, checkedPending, importText, pinFields, rowFields, withExport, type BoardTab } from "./board-ui"
import { controlFrom, isTyping, movementStrength } from "./input"
import { cameraAxes, computeHeelTarget, CONTROL_FEELS, easeVelocity, initialCameraDistance, loadControlFeel, nextControlFeel, RUN_SPEED, scaleCorridorInput, shouldFollowCamera, stepSpring2D, storeControlFeel, type ControlFeel } from "./controls"
import { HUNT_STOPS, huntUnlocked, nearStop, nextHuntStop, normalizeHunt, recordVisit, type HuntVisit } from "./hunt"
import { createParty, inviteCodeFromSearch, joinParty, leaveParty, loadParty, partyState as readPartyState, partyVisit, shareableInviteUrl, storeParty, type PartySession, type PartyState } from "./party"
import { MultiplayerManager } from "./multiplayer"
import { CommsManager } from "./comms"
import { mountCommsUi, type CommsUiHandle } from "./commsUi"

import { loadSave, writeSave } from "./save"
import { openCharacterCreator, type CharacterCreatorHandle } from "./characterCreator"
import {
  QUICK_JUMP_SPOTS,
  canAccessDecemberStory,
  checkNearbyLandmark,
  emoteDefById,
  minigamePromptForSpot,
  recordNpcMet,
  recordPassportStamp,
  totalPassportStamps,
  type GameMode,
} from "./publicMode"
import { createMinigameSigns } from "../world/minigameSigns"
import { PublicPlayersManager } from "./publicPlayers"
import { configuredStoryToken, isSupabaseConfigured } from "../supabase/client"
import {
  getCurrentAccount,
  sendMagicLink,
  signInAsGuest,
  signOutAccount,
  subscribeAccountChanges,
  type AccountProfile,
} from "../supabase/auth"
import {
  loadCloudCharacter,
  loadCloudProgress,
  loadLocalPublicProgress,
  saveCloudCharacter,
  saveCloudProgress,
  type PublicProgress,
} from "../supabase/storage"
import { mount, type PassportTab, type View, type WalkHud } from "./ui"

const RADIUS = 0.32
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
const smoothstep = (x: number, lo: number, hi: number): number => {
  const t = Math.max(0, Math.min(1, (x - lo) / (hi - lo)))
  return t * t * (3 - 2 * t)
}

const HERO_HOME_SPAWN = { x: 34.91, y: 0, z: -10.03, yaw: -1.291 }
const DOG_HOME_SPAWN = { x: 36.2, z: -9.5, yaw: -1.291 }

export function boot(root: HTMLElement): void {
  const override = readOverride(location.search)
  const revealOn = wantsRevealPreview(location.search)
  const debug = new URLSearchParams(location.search).get("debug") === "1"
  const shotParam = debug ? new URLSearchParams(location.search).get("shot") : null
  let save = loadSave()
  if (save) {
    if (!save.outfits) save.outfits = ["casual"]
    if (!save.outfits.includes("casual")) save.outfits.unshift("casual")
    if (!save.outfits.includes(save.outfit)) save.outfit = "casual"
    ensureBoard(save)
    save.hunt = normalizeHunt(save.hunt)
    if (!save.flags.world3d || !save.flags.victoriaMap) {
      save.flags.world3d = true
      save.flags.victoriaMap = true
      save.pos = { map: "chinatown", x: HERO_HOME_SPAWN.x, y: HERO_HOME_SPAWN.z, facing: "left", yaw: HERO_HOME_SPAWN.yaw }
      save.memory = {}
      save.dog = { x: DOG_HOME_SPAWN.x, y: DOG_HOME_SPAWN.z, facing: "left" }
      writeSave(save)
    }
  }
  let muted = loadMute()
  let screen: View["screen"] = "title"
  let confirmReset = false
  let note: string | null = null
  let summary: Summary | null = null
  let journalOpen = false
  let pauseOpen = false
  let coopOpen = false
  let closeMinigame: (() => void) | null = null
  let characterCreator: CharacterCreatorHandle | null = null
  let characterSpinAngle = 0
  let characterModelUrl = "/models/hero_animated.glb"
  let characterLoadSeq = 0
  let savedCharacter: CharacterSelection | null = loadCharacterSelection(save?.playerName || "Visitor")
  let gameMode: GameMode = "public"
  let accountProfile: AccountProfile | null = null
  let authNote: string | null = null
  let authBusy = false
  let passportOpen = false
  let passportTab: PassportTab = "minigames"
  let emoteSitting = false
  let publicOnlineCount = 1
  let publicProgress: PublicProgress = loadLocalPublicProgress()
  let lastPublicProgressSaveMs = 0
  const supabaseReady = isSupabaseConfigured()
  const storyToken = configuredStoryToken()
  const isStoryAllowed = () =>
    canAccessDecemberStory({
      search: location.search,
      accountStoryAccess: accountProfile?.storyAccess ?? false,
      configuredStoryToken: storyToken,
    })
  const hasFamilyInvite = () =>
    hasInvitedFamilyAccess(location.search, accountProfile?.familyAccess ?? false)
  const activePlayerName = () =>
    savedCharacter?.name || accountProfile?.displayName || save?.playerName || "Visitor"
  let journalTab: "quests" | "clues" | "notes" = "quests"
  let boardOpen = false
  let huntNote: string | null = null
  let huntReady: { id: string; method: HuntVisit["method"] } | null = null
  let huntChecking = false
  let huntRequest = 0
  let partySession: PartySession | null = loadParty()
  let partyInviteCode = inviteCodeFromSearch(location.search)
  let partyState: PartyState | null = null
  let partyBusy = false
  let partyNote: string | null = null
  let boardTab: BoardTab = "quests"
  let parentAuthed = false
  let boardNote: string | null = null
  let reveal: Reveal | null = null
  let redeemAfter: string | null = null
  let quality: Quality = loadQuality()
  let furOn = true
  const adaptivePixels = new AdaptivePixelRatio()
  let controlFeel: ControlFeel = loadControlFeel()
  let suppressLook = false
  let queue: Action[] = []
  type Bubble = { kind: "say" | "choice"; speaker?: string; text: string; token: number; choices?: { label: string; actions: Action[] }[] }
  let bubble: Bubble | null = null
  let token = 0
  let toasts: { text: string; until: number }[] = []
  let soonDay = 4
  const keys = new Set<string>()
  let joyX = 0
  let joyY = 0
  let walkX = 0
  let walkZ = 0
  let px = HERO_HOME_SPAWN.x
  let py = HERO_HOME_SPAWN.y
  let pz = HERO_HOME_SPAWN.z
  let yaw = HERO_HOME_SPAWN.yaw
  let cameraYaw = HERO_HOME_SPAWN.yaw
  const cameraLook = new THREE.Vector3()
  let dogX = DOG_HOME_SPAWN.x
  let dogY = 0
  let dogZ = DOG_HOME_SPAWN.z
  let dogVx = 0
  let dogVz = 0
  let dogYaw = DOG_HOME_SPAWN.yaw
  let shiftHeld = false
  let camExtra = 0
  let camDist = initialCameraDistance(window.innerWidth)
  let currentCamDist = camDist
  let smoothTightness = 0
  let zoomCustomized = false
  let dragging = false
  let dragPointerX = 0
  let dragUntil = 0
  const inside = new Set<string>()
  // Preview overrides for screenshots: ?clock=20.5&rain=1 (clock range 7.6..21.5)
  const previewParams = typeof location !== "undefined" ? new URLSearchParams(location.search) : null
  const clockParam = Number(previewParams?.get("clock") ?? Number.NaN)
  const defaultClock =
    shotParam === "empress_dusk" || shotParam === "empress_harbour_dusk" || shotParam === "blue_bridge_dusk" ? 19.1 : 15.4
  let clock = Number.isFinite(clockParam) && clockParam >= 7.6 && clockParam <= 21.5 ? clockParam : defaultClock
  let rainOn = previewParams?.get("rain") === "1"
  let rainBlend = rainOn ? 1 : 0
  let lastRainApplied = Number.NaN
  let nightW = 0
  let duskW = 0
  let lampBudget = 4
  let lampAssignAt = 0
  let lastClockApplied = Number.NaN
  let ghostFade = 1
  let outfitId = "casual"
  let lastZoneId = ""
  let tiredNoted = false

  const loader = document.createElement("div")
  loader.id = "loading"
  loader.innerHTML = `<p class="eyebrow">Victoria · December</p><h1>Lantern Days</h1><p>Lighting the harbour…</p>`
  document.body.appendChild(loader)

  const ui = mount(root, {
    begin: (name, dog) => {
      unlockAudio()
      gameMode = "story"
      publicPlayers.stop()
      npcsManager.setPublicMode(false)
      save = newGame(name, dog)
      save.flags.world3d = true
      confirmReset = false
      writeSave(save)
      screen = "calendar"
      sync()
    },
    continueGame: () => {
      unlockAudio()
      gameMode = "story"
      publicPlayers.stop()
      npcsManager.setPublicMode(false)
      screen = "calendar"
      sync()
    },
    enterPublic: () => {
      unlockAudio()
      enterPublicVictoria()
    },
    authMagicLink: (email) => {
      if (authBusy) return
      authBusy = true
      authNote = "Sending sign-in link…"
      sync()
      void sendMagicLink(email).then((res) => {
        authBusy = false
        authNote = res.message
        sync()
      })
    },
    authGuest: () => {
      if (authBusy) return
      authBusy = true
      authNote = "Starting guest session…"
      sync()
      void signInAsGuest().then((res) => {
        authBusy = false
        authNote = res.message
        if (res.profile) accountProfile = res.profile
        if (res.ok) enterPublicVictoria()
        else sync()
      })
    },
    authSignOut: () => {
      void signOutAccount().then(() => {
        accountProfile = null
        authNote = "Signed out."
        publicPlayers.stop()
        sync()
      })
    },
    passport: (open) => {
      if (gameMode !== "public") return
      passportOpen = open
      if (open) {
        pauseOpen = false
        coopOpen = false
        keys.clear()
      } else {
        focusGame()
      }
      sync()
    },
    passportTab: (tab) => {
      passportTab = tab
      sync()
    },
    quickJump: (spotId) => {
      const spot = QUICK_JUMP_SPOTS.find((s) => s.id === spotId)
      if (!spot) return
      passportOpen = false
      emoteSitting = false
      place({ map: spot.map, x: spot.x, y: spot.z, facing: facingFromYaw(spot.yaw), yaw: spot.yaw })
      pushToast(`Arrived at ${spot.label}`)
      focusGame()
      sync()
    },
    jumpToCoords: (x, z, targetYaw, label) => {
      passportOpen = false
      emoteSitting = false
      place({ map: "chinatown", x, y: z, facing: facingFromYaw(targetYaw), yaw: targetYaw })
      pushToast(`Arrived at ${label}`)
      focusGame()
      sync()
    },
    startFamilyRoomHere: () => {
      const activeName = savedCharacter?.name || accountProfile?.displayName || save?.playerName || "You"
      passportOpen = false
      pauseOpen = false
      void multiplayer
        .createRoom(activeName)
        .then((roomCode) => {
          coopOpen = true
          const url = shareableInviteUrl(location.href, roomCode) ?? `${location.origin}${location.pathname}?room=${roomCode}`
          void navigator.clipboard?.writeText(url).then(
            () => pushToast(`Family Room ${roomCode} ready. Invite link copied!`),
            () => pushToast(`Family Room ${roomCode} ready.`),
          )
          sync()
        })
        .catch((e) => {
          pushToast(e instanceof Error ? e.message : "Family Room server is unavailable right now.")
          sync()
        })
    },
    publicEmote: (kind) => {
      if (gameMode !== "public") return
      const def = emoteDefById(kind)
      if (kind === "sit") {
        emoteSitting = !emoteSitting
        if (emoteSitting) {
          publicPlayers.sendEmote("sit")
          if (multiplayer.isConnected()) multiplayer.sendEmote("sit")
          if (def) pushToast(`You: ${def.label}`)
        }
        sync()
        return
      }
      if (emoteSitting) emoteSitting = false
      publicPlayers.sendEmote(kind)
      if (multiplayer.isConnected()) multiplayer.sendEmote(kind)
      if (def) pushToast(def.selfToast)
      sync()
    },
    askReset: () => {
      confirmReset = true
      sync()
    },
    cancelReset: () => {
      confirmReset = false
      sync()
    },
    openDay: (day) => openDay(day),
    resume: () => {
      if (save?.activeDay) openDay(save.activeDay)
    },
    backToCalendar: () => {
      huntRequest++
      huntChecking = false
      huntReady = null
      queue = []
      bubble = null
      journalOpen = false
      boardOpen = false
      parentAuthed = false
      remember()
      writeSave(save!)
      screen = "calendar"
      sync()
    },
    backToTitle: () => {
      queue = []
      bubble = null
      journalOpen = false
      pauseOpen = false
      boardOpen = false
      remember()
      if (save) writeSave(save)
      publicPlayers.stop()
      passportOpen = false
      screen = "title"
      sync()
    },
    togglePause: () => {
      if (screen !== "play") return
      pauseOpen = !pauseOpen
      keys.clear()
      sync()
      if (!pauseOpen) focusGame()
    },
    setVolume: (v) => {
      setVolume(v)
    },
    setWalkSpeed: (feel) => {
      controlFeel = feel
      storeControlFeel(feel)
      sync()
    },
    interact: () => interact(),
    advance: () => {
      if (bubble?.kind === "say") {
        bubble = null
        pump()
      }
    },
    choose: (index) => {
      if (bubble?.kind !== "choice" || !bubble.choices) return
      const option = bubble.choices[index]
      bubble = null
      playChime("choice")
      if (option) queue.unshift(...option.actions)
      pump()
    },
    journal: (open) => {
      journalOpen = open
      keys.clear()
      sync()
      if (!open) focusGame()
    },
    journalTab: (tab) => {
      journalTab = tab
      sync()
    },
    mute: () => {
      muted = !muted
      setMuted(muted)
      if (!muted) unlockAudio()
      sync()
    },
    quality: () => {
      quality = nextQuality(quality)
      adaptivePixels.reset()
      storeQuality(quality)
      applyGraphics()
      streetTraffic.setQuality(quality)
      streetLife.setQuality(quality)
      pushToast(quality === "low" ? "Graphics: Low" : quality === "medium" ? "Graphics: Medium" : "Graphics: High")
      sync()
    },
    fur: () => {
      furOn = !furOn
      pushToast(furOn ? "Dog fur: On" : "Dog fur: Off")
      sync()
    },
    rain: () => {
      rainOn = !rainOn
      pushToast(rainOn ? "Rain rolling in" : "Skies clearing")
      sync()
    },
    controls: () => {
      controlFeel = nextControlFeel(controlFeel)
      storeControlFeel(controlFeel)
      pushToast(`Controls: ${CONTROL_FEELS[controlFeel].label}`)
      sync()
    },
    hunt: (action, id, answer) => {
      if (!save) return
      if (action === "open") {
        huntNote = null
        huntReady = null
        screen = "hunt"
        sync()
        if (partySession) void refreshParty()
        return
      }
      if (screen !== "hunt" || !huntUnlocked(save.completedDays, new Date(), override.mode === "all" || (override.mode === "day" && override.day >= 25))) return
      const stop = nextHuntStop(save.hunt)
      if (!stop || stop.id !== id) return
      if (action === "self") {
        huntRequest++
        huntChecking = false
        huntReady = { id: stop.id, method: "self" }
        huntNote = "Self check-in selected. Answer the place question to continue."
        sync()
        return
      }
      if (action === "answer") {
        if (huntReady?.id !== stop.id || answer === undefined) return
        if (answer !== stop.correct) {
          huntNote = "Take another look at the place and try again."
          sync()
          return
        }
        if (recordVisit(save.hunt, stop.id, huntReady.method, Date.now())) {
          huntNote = `${stop.name} added to your hunt journal.`
          huntReady = null
          persist()
          sync()
          const visit = save.hunt.visits.at(-1)
          if (partySession && visit) void pushPartyVisit(visit)
        }
        return
      }
      if (action !== "check" || huntChecking) return
      if (!navigator.geolocation || !window.isSecureContext) {
        huntNote = "Location needs a secure web page. You can still use a self check-in from this file."
        sync()
        return
      }
      huntChecking = true
      huntNote = "Checking your location once…"
      const request = ++huntRequest
      sync()
      navigator.geolocation.getCurrentPosition((position) => {
        if (request !== huntRequest || screen !== "hunt" || !save || nextHuntStop(save.hunt)?.id !== stop.id) return
        huntChecking = false
        const result = nearStop(stop, position.coords.latitude, position.coords.longitude, position.coords.accuracy)
        if (result.ok) {
          huntReady = { id: stop.id, method: "location" }
          huntNote = "You're close enough. Answer the place question to continue."
        } else if (position.coords.accuracy > 50) {
          huntNote = "The phone's location is too imprecise right now. Try again outside, or use a self check-in."
        } else {
          huntNote = `You're about ${Math.round(result.distance)} metres away. Visit the public stop before checking in.`
        }
        sync()
      }, () => {
        if (request !== huntRequest || screen !== "hunt") return
        huntChecking = false
        huntNote = "Location was unavailable. You can retry or use a self check-in."
        sync()
      }, { enableHighAccuracy: true, maximumAge: 30000, timeout: 12000 })
    },
    party: (action, code) => { void onParty(action, code) },
    coop: (action, code) => {
      if (action === "open") {
        coopOpen = true
        pauseOpen = false
        sync()
      } else if (action === "close") {
        coopOpen = false
        sync()
      } else if (action === "create") {
        void multiplayer
          .createRoom(activePlayerName())
          .then(() => sync())
          .catch((e) => pushToast(e instanceof Error ? e.message : "Co-op server unavailable."))
      } else if (action === "join") {
        if (!code || !code.trim()) {
          pushToast("Enter an 8-character room code.")
          return
        }
        void multiplayer
          .joinRoom(code, activePlayerName())
          .then(() => sync())
          .catch((e) => pushToast(e instanceof Error ? e.message : "Could not join room."))
      } else if (action === "leave") {
        void multiplayer.leave().then(() => sync())
      } else if (action === "copy") {
        const roomCode = multiplayer.getSession()?.code
        if (!roomCode) return
        const url = shareableInviteUrl(location.href, roomCode) ?? `${location.origin}${location.pathname}?room=${roomCode}`
        void navigator.clipboard?.writeText(url).then(
          () => pushToast("Copied invite link"),
          () => pushToast(`Room code: ${roomCode}`),
        )
      } else if (action === "wave") {
        multiplayer.sendEmote("wave")
        pushToast("You wave hello")
      }
    },
    character: () => {
      openCharacterSelector()
    },
    minigame: (kind) => {
      if (kind === "bus-race") launchBusRace()
      else launchPinball()
    },
    birthday: (choice) => {
      if (!save || !birthdayUnlocked(new Date(), override)) return
      if (!choice) {
        screen = "birthday"
        sync()
        return
      }
      if (screen !== "birthday" || !recordBirthday(save, choice, birthdayAge(new Date()))) return
      writeSave(save)
      sync()
    },
    board: (action, source) => {
      void onBoard(action, source)
    },
  })

  const canvas = root.querySelector("canvas")!
  const stageEl = root.querySelector<HTMLElement>(".stage")!
  let minigameLaunchSeq = 0
  let loadingMinigame = false
  let worldPausedForMinigame = false

  function prepMinigameLaunch(): number {
    const seq = ++minigameLaunchSeq
    loadingMinigame = true
    worldPausedForMinigame = true
    comms?.setForceRoomWide(true)
    commsUi?.setVisible(false)
    if (closeMinigame) {
      closeMinigame()
      closeMinigame = null
    }
    pauseOpen = false
    coopOpen = false
    bubble = null
    freezeInput()
    setMuted(true)
    sync()
    return seq
  }

  function resumeFromMinigame(): void {
    closeMinigame = null
    loadingMinigame = false
    worldPausedForMinigame = false
    comms?.setForceRoomWide(false)
    commsUi?.setVisible(true)
    last = performance.now()
    setMuted(muted)
    canvas.focus()
    sync()
  }

  function handleMinigameLoadError(seq: number): void {
    if (seq !== minigameLaunchSeq) return
    resumeFromMinigame()
    pushToast("Could not load minigame. Please try again.")
  }

  function awardPublicStamp(stampId: string, score?: number): void {
    if (gameMode !== "public") return
    const result = recordPassportStamp(publicProgress, stampId, score)
    void saveCloudProgress(accountProfile?.userId ?? null, publicProgress)
    if (result.addedStamp) pushToast("New Victoria Passport stamp earned!")
  }

  function currentMinigameIdentity() {
    const sel = savedCharacter ?? defaultCharacterSelection(activePlayerName())
    const preset = familyPresetById(sel.presetId)
    const id = accountProfile?.userId || undefined
    return {
      id: id ?? (() => {
        try {
          const k = "lantern-days-mg-guest-id"
          const prev = localStorage.getItem(k)
          if (prev && prev.length >= 6) return prev
          const next = `guest_${Math.random().toString(36).slice(2, 10)}`
          localStorage.setItem(k, next)
          return next
        } catch {
          return `guest_${Math.random().toString(36).slice(2, 10)}`
        }
      })(),
      name: sel.name.trim().slice(0, 18) || activePlayerName(),
      colour: sel.scarfColour || preset?.defaults.scarfColour || "#f4d06f",
    }
  }

  function launchBusRace(): void {
    const seq = prepMinigameLaunch()
    void import("../minigames/busRace")
      .then(({ openBusRaceOverlay }) => {
        if (seq !== minigameLaunchSeq) return
        loadingMinigame = false
        closeMinigame = openBusRaceOverlay(
          stageEl,
          (res) => {
            if (save && gameMode === "story") {
              save.mood = Math.min(100, save.mood + (res.won ? 8 : 4))
              if (res.won) save.money += 5
              persist()
              sync()
            }
            awardPublicStamp("bus-race", res.timeSec)
            playChime("quest")
            pushToast(res.won ? "Beat Denise up Douglas! +$5, +Mood" : `Finished Douglas Run in ${res.timeSec.toFixed(1)}s (+Mood)`)
          },
          () => {
            resumeFromMinigame()
          },
          multiplayer.getSession(),
          currentMinigameIdentity(),
        )
      })
      .catch(() => handleMinigameLoadError(seq))
  }

  function launchPinball(): void {
    const seq = prepMinigameLaunch()
    void import("../minigames/pinball")
      .then(({ openPinballArcadeOverlay }) => {
        if (seq !== minigameLaunchSeq) return
        loadingMinigame = false
        closeMinigame = openPinballArcadeOverlay(
          stageEl,
          (_tableId, score) => {
            if (save && gameMode === "story") {
              save.mood = Math.min(100, save.mood + 5)
              persist()
              sync()
            }
            awardPublicStamp("pinball", score)
            playChime("clue")
            pushToast(`Pinball score: ${score.toLocaleString()} (+Mood)`)
          },
          () => {
            resumeFromMinigame()
          },
          multiplayer.getSession(),
          currentMinigameIdentity(),
        )
      })
      .catch(() => handleMinigameLoadError(seq))
  }

  function launchHeritageLift(): void {
    const seq = prepMinigameLaunch()
    void import("../minigames/heritageLift")
      .then(({ openHeritageLiftOverlay }) => {
        if (seq !== minigameLaunchSeq) return
        loadingMinigame = false
        closeMinigame = openHeritageLiftOverlay(
          stageEl,
          (res) => {
            if (save && gameMode === "story") {
              save.mood = Math.min(100, save.mood + (res.survivedAll ? 7 : 3))
              persist()
              sync()
            }
            awardPublicStamp("heritage-lift", res.score)
            playChime(res.survivedAll ? "quest" : "clue")
            pushToast(
              res.survivedAll
                ? `Survived all 5 floors! Lift Stamp earned (${res.score} pts)`
                : `Reached floor ${res.floorsCleared + 1}/5 (${res.score} pts)`,
            )
          },
          () => {
            resumeFromMinigame()
          },
          multiplayer.getSession(),
          currentMinigameIdentity(),
        )
      })
      .catch(() => handleMinigameLoadError(seq))
  }

  function launchButterStacker(): void {
    const seq = prepMinigameLaunch()
    void import("../minigames/butterStacker")
      .then(({ openButterStackerOverlay }) => {
        if (seq !== minigameLaunchSeq) return
        loadingMinigame = false
        closeMinigame = openButterStackerOverlay(
          stageEl,
          (res) => {
            if (save && gameMode === "story") {
              save.mood = Math.min(100, save.mood + (res.pieces >= 5 ? 6 : 3))
              persist()
              sync()
            }
            awardPublicStamp("butter-stacker", res.pieces)
            playChime(res.pieces >= 8 ? "quest" : "clue")
            pushToast(`Stacked ${res.pieces} pieces (${res.heightM.toFixed(2)} m)`)
          },
          () => {
            resumeFromMinigame()
          },
          multiplayer.getSession(),
          currentMinigameIdentity(),
        )
      })
      .catch(() => handleMinigameLoadError(seq))
  }

  function launchTriviaShow(): void {
    const seq = prepMinigameLaunch()
    void import("../minigames/youDontKnowVictoria")
      .then(({ openTriviaShowOverlay }) => {
        if (seq !== minigameLaunchSeq) return
        loadingMinigame = false
        closeMinigame = openTriviaShowOverlay(
          stageEl,
          (res) => {
            if (save && gameMode === "story") {
              save.mood = Math.min(100, save.mood + (res.score >= 3000 ? 8 : 4))
              persist()
              sync()
            }
            awardPublicStamp("trivia", res.score)
            playChime(res.score >= 3000 ? "quest" : "clue")
            pushToast(`${res.title}! Score: ${res.score}`)
          },
          () => {
            resumeFromMinigame()
          },
          multiplayer.getSession(),
          currentMinigameIdentity(),
        )
      })
      .catch(() => handleMinigameLoadError(seq))
  }

  function launchSalishCrossing(): void {
    const seq = prepMinigameLaunch()
    void import("../minigames/salishCrossing")
      .then(({ openSalishCrossingOverlay }) => {
        if (seq !== minigameLaunchSeq) return
        loadingMinigame = false
        closeMinigame = openSalishCrossingOverlay(
          stageEl,
          (res) => {
            if (save && gameMode === "story") {
              save.mood = Math.min(100, save.mood + (res.anchorRating >= 4 ? 8 : 4))
              persist()
              sync()
            }
            awardPublicStamp("ferry", res.anchorRating)
            playChime(res.anchorRating >= 4 ? "quest" : "clue")
            pushToast(`Salish Crossing complete. Anchor Rating ${res.anchorRating} of 5`)
          },
          () => {
            resumeFromMinigame()
          },
          multiplayer.getSession(),
          {
            mode: previewParams?.get("mode"),
            room: previewParams?.get("room"),
            view: previewParams?.get("view"),
            preview: previewParams?.get("preview"),
            playerIdentity: currentMinigameIdentity(),
          },
        )
      })
      .catch(() => handleMinigameLoadError(seq))
  }

  function launchMystery(): void {
    const seq = prepMinigameLaunch()
    void import("../minigames/fanTanMystery")
      .then(({ launchFanTanMystery }) => {
        if (seq !== minigameLaunchSeq) return
        loadingMinigame = false
        closeMinigame = launchFanTanMystery({
          coopSession: multiplayer.getSession(),
          playerIdentity: currentMinigameIdentity(),
          onFinish: (res) => {
            if (save && gameMode === "story") {
              save.mood = Math.min(100, save.mood + (res.playerWon ? 8 : 3))
              persist()
              sync()
            }
            awardPublicStamp("mystery", res.streak)
            playChime(res.playerWon ? "quest" : "clue")
            pushToast(res.playerWon ? `Mystery solved! Streak: ${res.streak}` : "Caught in the alley! Try again.")
          },
          onClose: () => {
            resumeFromMinigame()
          },
        })
      })
      .catch(() => handleMinigameLoadError(seq))
  }

  function launchCarillonTsunami(): void {
    const seq = prepMinigameLaunch()
    void import("../minigames/carillonTsunami")
      .then(({ openCarillonTsunamiOverlay }) => {
        if (seq !== minigameLaunchSeq) return
        loadingMinigame = false
        closeMinigame = openCarillonTsunamiOverlay(
          stageEl,
          (res) => {
            if (save && gameMode === "story") {
              save.mood = Math.min(100, save.mood + (res.finished ? 8 : 4))
              persist()
              sync()
            }
            awardPublicStamp("tsunami", Math.round(res.maxHeightM * 10) / 10)
            playChime(res.finished ? "quest" : "clue")
            pushToast(
              res.finished
                ? `Reached the Carillon belfry! Place #${res.place}/${res.totalClimbers}`
                : `Climbed ${res.maxHeightM.toFixed(1)} m ahead of the wave`,
            )
          },
          () => {
            resumeFromMinigame()
          },
          multiplayer.getSession(),
          currentMinigameIdentity(),
        )
      })
      .catch(() => handleMinigameLoadError(seq))
  }

  function launchEmpressLava(): void {
    const seq = prepMinigameLaunch()
    void import("../minigames/empressLava")
      .then(({ openEmpressLavaOverlay }) => {
        if (seq !== minigameLaunchSeq) return
        loadingMinigame = false
        closeMinigame = openEmpressLavaOverlay(
          stageEl,
          (res) => {
            if (save && gameMode === "story") {
              save.mood = Math.min(100, save.mood + (res.place === 1 ? 8 : 4))
              persist()
              sync()
            }
            awardPublicStamp("lava", res.score)
            playChime(res.place === 1 ? "quest" : "clue")
            pushToast(
              res.place === 1
                ? `Last guest standing in the Empress! ${res.score} pts`
                : `Empress Floor Is Lava: ${res.score} pts (#${res.place}/${res.totalPlayers})`,
            )
          },
          () => {
            resumeFromMinigame()
          },
          multiplayer.getSession(),
          currentMinigameIdentity(),
        )
      })
      .catch(() => handleMinigameLoadError(seq))
  }

  function launchBlueBridge(): void {
    const seq = prepMinigameLaunch()
    void import("../minigames/blueBridgeRunner")
      .then(({ openBlueBridgeOverlay }) => {
        if (seq !== minigameLaunchSeq) return
        loadingMinigame = false
        closeMinigame = openBlueBridgeOverlay(
          stageEl,
          (res) => {
            if (save && gameMode === "story") {
              save.mood = Math.min(100, save.mood + (res.finished ? 8 : 4))
              persist()
              sync()
            }
            if (res.finished) {
              awardPublicStamp("blue-bridge", Math.round(res.timeSec * 10) / 10)
            }
            playChime(res.place === 1 ? "quest" : "clue")
            pushToast(
              res.finished
                ? `Crossed the Blue Bridge in ${res.timeSec.toFixed(1)}s! Place #${res.place}/${res.totalRunners}`
                : `Blue Bridge Dash: ${res.distanceM} m reached`,
            )
          },
          () => {
            resumeFromMinigame()
          },
          multiplayer.getSession(),
          currentMinigameIdentity(),
        )
      })
      .catch(() => handleMinigameLoadError(seq))
  }
  const fpsOverlay = document.createElement("div")
  fpsOverlay.hidden = true
  fpsOverlay.style.cssText =
    "position:fixed;bottom:34px;left:12px;z-index:60;padding:4px 8px;border-radius:6px;background:rgba(12,16,22,0.78);color:#e8cfa0;font:600 12px/1.3 monospace;pointer-events:none;"
  document.body.appendChild(fpsOverlay)
  const phone = isPhoneDevice()
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !phone,
    powerPreference: phone ? "default" : "high-performance",
  })
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.AgXToneMapping ?? THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.85
  renderer.shadowMap.enabled = quality !== "low"
  renderer.shadowMap.type = THREE.PCFShadowMap
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 2600)
  const hemi = new THREE.HemisphereLight("#dce8f5", "#7a7266", 1.05)
  const sun = new THREE.DirectionalLight("#fff3df", 0.92)
  sun.position.set(22, 18, 14)
  sun.castShadow = quality !== "low"
  sun.shadow.autoUpdate = quality !== "low"
  sun.shadow.needsUpdate = quality !== "low"
  sun.shadow.mapSize.set(quality === "high" ? 4096 : quality === "medium" ? 2048 : 512, quality === "high" ? 4096 : quality === "medium" ? 2048 : 512)
  sun.shadow.bias = -0.0003
  sun.shadow.normalBias = 0.025
  sun.shadow.radius = 2.2
  sun.shadow.camera.near = 2
  sun.shadow.camera.far = 76
  sun.shadow.camera.left = -26
  sun.shadow.camera.right = 26
  sun.shadow.camera.top = 26
  sun.shadow.camera.bottom = -26
  scene.add(hemi, sun, sun.target)
  scene.environment = makeEnvironmentTexture()
  scene.environmentIntensity = quality === "low" ? 0.45 : 1.2
  const scenery = createScenery()
  scene.add(scenery.group)
  // Brass doorway frame & warm lantern sign for The Heritage Lift in Market Square
  {
    const liftDoor = new THREE.Group()
    liftDoor.position.set(-111.58, 0, 129.0)
    const brassMat = new THREE.MeshStandardMaterial({ color: "#b89048", roughness: 0.35, metalness: 0.65 })
    const darkMat = new THREE.MeshStandardMaterial({ color: "#1d1612", roughness: 0.8 })
    const glowMat = new THREE.MeshBasicMaterial({ color: "#ffd584" })
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.6, 0.14), darkMat)
    back.position.set(0, 1.3, 0)
    const leftPost = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.7, 0.24), brassMat)
    leftPost.position.set(-0.9, 1.35, 0.05)
    const rightPost = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.7, 0.24), brassMat)
    rightPost.position.set(0.9, 1.35, 0.05)
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.2, 0.28), brassMat)
    lintel.position.set(0, 2.72, 0.06)
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), glowMat)
    lantern.position.set(0, 2.95, 0.18)
    liftDoor.add(back, leftPost, rightPost, lintel, lantern)
    scenery.group.add(liftDoor)

    // Diner counter & yellow awning marker for Butter Stacker on south Market Square
    const dinerStall = new THREE.Group()
    dinerStall.position.set(-112.0, 0, 155.6)
    const counterMat = new THREE.MeshStandardMaterial({ color: "#b8352a", roughness: 0.7 })
    const topMat = new THREE.MeshStandardMaterial({ color: "#f7eedb", roughness: 0.4 })
    const awningMat = new THREE.MeshStandardMaterial({ color: "#f2c144", roughness: 0.55 })
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.95, 0.75), counterMat)
    base.position.set(0, 0.475, 0)
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 0.85), topMat)
    top.position.set(0, 0.98, 0)
    const awning = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.14, 1.15), awningMat)
    awning.position.set(0, 2.35, -0.15)
    awning.rotation.x = 0.22
    dinerStall.add(base, top, awning)
    scenery.group.add(dinerStall)

    // Illuminated Market Square Courtyard Stage for You Don't Know Victoria
    const stageGroup = new THREE.Group()
    stageGroup.position.set(-130.5, 0, 142.6)
    const deckMat = new THREE.MeshStandardMaterial({ color: "#7a5230", roughness: 0.75 })
    const poleMat = new THREE.MeshStandardMaterial({ color: "#2b2b30", roughness: 0.5, metalness: 0.6 })
    const bulbMat = new THREE.MeshBasicMaterial({ color: "#ffe08a" })
    const deck = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.28, 3.8), deckMat)
    deck.position.set(0, 0.14, 0)
    const micStand = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 1.45, 8), poleMat)
    micStand.position.set(0.65, 1.0, 0)
    const micHead = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), poleMat)
    micHead.position.set(0.65, 1.74, 0)
    stageGroup.add(deck, micStand, micHead)
    for (const sz of [-1.7, 1.7]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 2.7, 8), poleMat)
      post.position.set(-1.3, 1.35, sz)
      stageGroup.add(post)
    }
    for (let i = -2; i <= 2; i++) {
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), bulbMat)
      bulb.position.set(-1.3, 2.65 - Math.abs(i) * 0.04, i * 0.75)
      stageGroup.add(bulb)
    }
    scenery.group.add(stageGroup)

    // Fan Tan Mystery noticeboard & glowing red paper lantern cluster at south Fan Tan mouth
    const mysteryBoard = new THREE.Group()
    mysteryBoard.position.set(-41.82, 0, 84.35)
    const postMat = new THREE.MeshStandardMaterial({ color: "#4e3322", roughness: 0.85 })
    const boardMat = new THREE.MeshStandardMaterial({ color: "#d8c49e", roughness: 0.9 })
    const redLanternMat = new THREE.MeshStandardMaterial({
      color: "#d93b2b",
      emissive: "#ff4824",
      emissiveIntensity: 1.4,
      roughness: 0.4,
    })
    const boardPost = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.5, 0.12), postMat)
    boardPost.position.set(0, 0.75, 0)
    const boardFace = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.72, 0.95), boardMat)
    boardFace.position.set(-0.05, 1.32, 0)
    mysteryBoard.add(boardPost, boardFace)
    for (const [lx, ly, lz] of [
      [-0.2, 2.05, -0.32],
      [-0.2, 2.22, 0],
      [-0.2, 2.02, 0.32],
    ]) {
      const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), redLanternMat)
      lantern.scale.set(1, 1.25, 1)
      lantern.position.set(lx, ly, lz)
      mysteryBoard.add(lantern)
    }
    scenery.group.add(mysteryBoard)
  }
  const minigameSigns = createMinigameSigns()
  scenery.group.add(minigameSigns.group)
  let comms: CommsManager | null = null
  let commsUi: CommsUiHandle | null = null
  const multiplayer = new MultiplayerManager(scene, pushToast, () => {
    if (screen === "play") sync()
  })
  const publicPlayers = new PublicPlayersManager(scene, pushToast, (_connected, count) => {
    publicOnlineCount = count
    if (gameMode === "public" && screen === "play") sync()
  })
  comms = new CommsManager({
    onStateChange: () => commsUi?.render(),
    onBubbleMessage: (msg) => multiplayer.showSpeechBubble(msg.fromId, msg.text),
    onToast: pushToast,
  })
  multiplayer.attachComms(comms)
  commsUi = mountCommsUi(stageEl, comms, {
    onOpenCoop: () => {
      coopOpen = true
      keys.clear()
      sync()
    },
    onBlurToGame: () => focusGame(),
  })
  const inviteRoom = typeof location !== "undefined" ? inviteCodeFromSearch(location.search) : null
  if (inviteRoom && multiplayer.getSession()?.code !== inviteRoom) {
    void multiplayer.joinRoom(inviteRoom, activePlayerName()).catch(() => {})
  } else {
    void multiplayer.restoreSavedSession()
  }
  const streetTraffic = createStreetTraffic(quality)
  const streetLife = createStreetLife(quality)
  scenery.group.add(streetTraffic.group)
  scenery.group.add(streetLife.group)
  let composerTarget: THREE.WebGLRenderTarget | null = null
  let composer: EffectComposer | null = null
  let gtaoPass: GTAOPass | null = null
  let bloom: UnrealBloomPass | null = null
  let filmicPass: ShaderPass | null = null
  const ensureComposer = (): EffectComposer => {
    if (composer) return composer
    composerTarget = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: quality === "high" ? 4 : 0 })
    composer = new EffectComposer(renderer, composerTarget)
    composer.addPass(new RenderPass(scene, camera))
    gtaoPass = new GTAOPass(scene, camera, 1, 1)
    gtaoPass.output = GTAOPass.OUTPUT.Default
    gtaoPass.blendIntensity = 0.78
    gtaoPass.updateGtaoMaterial({ radius: 0.68, distanceExponent: 1.4, thickness: 1.4, scale: 1.0, samples: 16 })
    gtaoPass.enabled = quality === "high"
    composer.addPass(gtaoPass)
    bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.22, 0.45, 0.86)
    composer.addPass(bloom)
    filmicPass = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null },
        uVignette: { value: 0.24 },
        uContrast: { value: 1.06 },
      },
      vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
      fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform float uVignette;
      uniform float uContrast;
      varying vec2 vUv;
      void main() {
        vec4 tex = texture2D(tDiffuse, vUv);
        vec3 col = (tex.rgb - 0.5) * uContrast + 0.5;
        vec2 centered = vUv - 0.5;
        float vig = 1.0 - dot(centered, centered) * uVignette;
        gl_FragColor = vec4(clamp(col * vig, 0.0, 1.0), tex.a);
      }
    `,
    })
    filmicPass.enabled = quality !== "low"
    composer.addPass(filmicPass)
    composer.addPass(new OutputPass())
    return composer
  }
  if (quality !== "low") ensureComposer()
  // Pooled shadowless PointLights (8) for night streetlamps + player rim light.
  const lampGlows = scenery.glows
  const awningGlows = scenery.glows.filter((g) => g.kind === "awning")
  const lanterns = Array.from({ length: 8 }, () => {
    const light = new THREE.PointLight("#ffa65c", 0, 15, 1.8)
    light.castShadow = false
    light.visible = false
    scene.add(light)
    return light
  })
  const wetStreaks = createWetReflectionStreaks(scene, 10)
  const rainSplashes = createRainSplashes(scene, 75)
  let skyEnvTarget: THREE.WebGLRenderTarget | null = null
  let lastEnvClock = Number.NaN
  let globalWetness = rainOn ? 1 : 0
  const awningSpots = Array.from({ length: 4 }, () => {
    const spot = new THREE.SpotLight("#ff9c48", 0, 12, Math.PI / 3.1, 0.68, 1.8)
    spot.visible = false
    scene.add(spot, spot.target)
    return spot
  })
  const rimLight = new THREE.DirectionalLight("#94baee", 0)
  scene.add(rimLight, rimLight.target)
  const blobCanvas = document.createElement("canvas")
  blobCanvas.width = 64
  blobCanvas.height = 64
  const blobCtx = blobCanvas.getContext("2d")
  if (blobCtx) {
    const g = blobCtx.createRadialGradient(32, 32, 4, 32, 32, 30)
    g.addColorStop(0, "rgba(18, 14, 10, 0.85)")
    g.addColorStop(0.55, "rgba(18, 14, 10, 0.35)")
    g.addColorStop(1, "rgba(18, 14, 10, 0)")
    blobCtx.fillStyle = g
    blobCtx.fillRect(0, 0, 64, 64)
  }
  const blobTex = new THREE.CanvasTexture(blobCanvas)
  const blobMat = new THREE.MeshBasicMaterial({
    map: blobTex,
    transparent: true,
    opacity: quality === "low" ? 0.55 : 0.32,
    depthWrite: false,
  })
  const heroBlob = new THREE.Mesh(new THREE.CircleGeometry(0.42, 18), blobMat)
  const dogBlob = new THREE.Mesh(new THREE.CircleGeometry(0.24, 14), blobMat)
  heroBlob.rotation.x = -Math.PI / 2
  dogBlob.rotation.x = -Math.PI / 2
  heroBlob.position.y = 0.056
  dogBlob.position.y = 0.056
  scene.add(heroBlob, dogBlob)
  const hero = createHero()
  const dog = createDog()
  const ghost = createGhost()
  scene.add(hero.group, dog.group, ghost)
  let riggedHero: RiggedHero | null = null
  let riggedDog: RiggedDog | null = null
  let ridingBus: "north" | "south" | null = null
  let seatedAt: FoodCourtSeat | null = null
  let watchingRain = false
  let watchRainElapsed = 0
  let holdETimer = 0
  let lowEnergyHintShown = false
  let pluginLocked = false
  let pluginSeated = false
  let pluginRainBoost = false
  let cameraOverride: CameraOverride | null = null
  const interactProviders: (() => InteractTarget | null)[] = []
  const frameHooks: ((dt: number, now: number) => void)[] = []
  const keyHooks: ((event: KeyboardEvent) => boolean)[] = []
  const busDoorVec = new THREE.Vector3()
  const npcsManager = new NpcManager(scene)
  const worldAssets = loadWorldAssets({
    renderer,
    scene,
    scenery,
    onCityLoaded: () => {
      lastClockApplied = Number.NaN
      applyClock()
      npcsManager.setSurfaceSampler((x, z) => worldAssets.victoriaWorld.surfaceAt(x, z).y)
      npcsManager.setWorldBlocked((x, z, r) => worldAssets.victoriaWorld.buildingBlocked(x, z, r))
    },
    onBusLoaded: (bus) => npcsManager.setBus(bus),
    onMapDataLoaded: (data) => {
      npcsManager.setLandmarks(data.landmarks)
      if (shotParam === "npc_talk") {
        px = 23.6
        py = 0
        pz = -10.5
        yaw = -Math.PI / 2
        cameraYaw = -Math.PI / 2
        camDist = 4.2
        dogX = 24.8
        dogZ = -10.0
        dogYaw = -Math.PI / 2
        return
      }
      if (shotParam === "busker_leo") {
        px = 119.5
        py = 0
        pz = 76.2
        yaw = -0.4 + Math.PI
        cameraYaw = yaw
        camDist = 2.6
        dogX = 118.2
        dogZ = 76.6
        dogYaw = yaw
        return
      }
      if (shotParam === "busker_noor") {
        px = -108.2
        py = 0
        pz = 150.6
        yaw = 0.6 + Math.PI
        cameraYaw = yaw
        camDist = 2.6
        dogX = -106.9
        dogZ = 150.9
        dogYaw = yaw
        return
      }
      if (shotParam === "gate") {
        px = 14
        py = 0
        pz = -2
        yaw = -Math.PI / 2
        cameraYaw = -Math.PI / 2
        dogX = 15.2
        dogZ = -1.5
        dogYaw = -Math.PI / 2
        return
      }
      if (shotParam === "alley") {
        px = -43.7
        py = 0
        pz = 3.5
        yaw = 0
        cameraYaw = 0
        camDist = 4.8
        dogX = -42.9
        dogZ = 3.3
        dogYaw = 0
        return
      }
      if (shotParam === "market") {
        px = -130
        py = 0
        pz = 145
        yaw = Math.PI / 2
        cameraYaw = Math.PI / 2
        camDist = 5.5
        dogX = -130.4
        dogZ = 145.8
        dogYaw = Math.PI / 2
        return
      }
      if (shotParam === "gov") {
        px = 38
        py = 0
        pz = 140
        yaw = Math.PI
        cameraYaw = Math.PI
        camDist = 5.5
        dogX = 39.2
        dogZ = 140.5
        dogYaw = Math.PI
        return
      }
      if (shotParam === "tower") {
        px = 195
        py = 0
        pz = 207
        yaw = 0
        cameraYaw = 0
        camDist = 7.0
        dogX = 196.2
        dogZ = 207.5
        dogYaw = 0
        return
      }
      if (shotParam === "harbour") {
        px = -260
        py = 0
        pz = 800
        yaw = 0.88
        cameraYaw = 0.88
        camDist = 6.5
        dogX = -258.8
        dogZ = 800.5
        dogYaw = 0.88
        return
      }
      if (shotParam === "street_fisgard") {
        px = 8.4
        py = 0
        pz = -8.4
        yaw = -Math.PI / 2
        cameraYaw = yaw
        camDist = 8.2
        dogX = 9.5
        dogZ = -8.1
        dogYaw = yaw
        return
      }
      if (shotParam === "street_store") {
        px = -163.6
        py = 0
        pz = -18
        yaw = Math.PI
        cameraYaw = yaw
        camDist = 8.4
        dogX = -162.5
        dogZ = -17.6
        dogYaw = yaw
        return
      }
      if (shotParam === "street_gov") {
        px = 27.8
        py = 0
        pz = 6
        yaw = Math.PI
        cameraYaw = yaw
        camDist = 8.4
        dogX = 28.9
        dogZ = 6.4
        dogYaw = yaw
        return
      }
      if (shotParam === "street_harbour") {
        px = -118.6
        py = 0
        pz = 848
        yaw = 0
        cameraYaw = yaw
        camDist = 8.6
        dogX = -117.5
        dogZ = 848.3
        dogYaw = yaw
        return
      }
      if (shotParam === "bus") {
        worldAssets.snapBusToStart()
        px = 224.2
        py = 0
        pz = 165.0
        yaw = -0.32
        cameraYaw = -0.32
        camDist = 6.0
        dogX = 225.4
        dogZ = 165.4
        dogYaw = -0.32
        return
      }
      if (shotParam === "bus_board") {
        worldAssets.snapBusToStop("north")
        px = 219.0
        py = 0
        pz = 171.5
        yaw = 0.45
        cameraYaw = 0.45
        camDist = 4.6
        dogX = 217.8
        dogZ = 171.2
        dogYaw = 0.45
        return
      }
      if (shotParam === "food_court") {
        px = -587.2
        py = 0
        pz = -2673.2
        yaw = -2.4
        cameraYaw = -2.4
        camDist = 5.2
        dogX = -588.4
        dogZ = -2672.6
        dogYaw = -2.4
        return
      }
      if (shotParam === "rain_watch") {
        const seat = FOOD_COURT_SEATS[0]
        seatedAt = seat
        px = seat.x
        py = seat.y
        pz = seat.z
        yaw = seat.yaw
        cameraYaw = seat.yaw
        dogX = seat.x - 1.1
        dogZ = seat.z - 0.6
        dogYaw = seat.yaw
        startRainWatch()
        return
      }
      if (shotParam === "dragon_alley") {
        px = -80.035
        py = 0
        pz = -88.0
        yaw = 0
        cameraYaw = 0
        camDist = 4.8
        dogX = -79.2
        dogZ = -88.2
        dogYaw = 0
        return
      }
      if (shotParam === "dragon_courtyard") {
        px = -76.0
        py = 0
        pz = -64.5
        yaw = 0
        cameraYaw = 0
        camDist = 4.8
        dogX = -75.2
        dogZ = -64.7
        dogYaw = 0
        return
      }
      if (shotParam === "studio") {
        worldAssets.getDragonAlley()?.enterStudio()
        px = -74.05
        py = 0
        pz = -58.15
        yaw = 0.87
        cameraYaw = 0.87
        camDist = 2.6
        dogX = -74.55
        dogZ = -58.45
        dogYaw = 0.87
        return
      }
      if (shotParam === "herald") {
        px = 10
        py = 0
        pz = -96
        yaw = -Math.PI / 2
        cameraYaw = -Math.PI / 2
        camDist = 5.5
        dogX = 11.2
        dogZ = -95.5
        dogYaw = -Math.PI / 2
        return
      }
      if (shotParam === "chatham_alley") {
        px = -17.7
        py = 0
        pz = -180.5
        yaw = 0
        cameraYaw = 0
        camDist = 4.8
        dogX = -16.9
        dogZ = -180.8
        dogYaw = 0
        return
      }
      if (shotParam === "ironworks") {
        px = -148
        py = 0
        pz = -172
        yaw = Math.PI / 2
        cameraYaw = Math.PI / 2
        camDist = 5.0
        dogX = -148.6
        dogZ = -171.2
        dogYaw = Math.PI / 2
        return
      }
      if (shotParam === "store_night") {
        px = -177
        py = 0
        pz = -135
        yaw = 0
        cameraYaw = 0
        camDist = 5.5
        dogX = -176.2
        dogZ = -135.4
        dogYaw = 0
        return
      }
      if (shotParam === "thrift" || shotParam === "thrift_dusk") {
        px = THRIFT_STREET_SHOT.x
        py = 0
        pz = THRIFT_STREET_SHOT.z
        yaw = THRIFT_STREET_SHOT.yaw
        cameraYaw = THRIFT_STREET_SHOT.yaw
        camDist = THRIFT_STREET_SHOT.camDist
        dogX = THRIFT_STREET_SHOT.x + 1.1
        dogZ = THRIFT_STREET_SHOT.z + 0.4
        dogYaw = THRIFT_STREET_SHOT.yaw
        return
      }
      if (shotParam === "douglas_sidewalk") {
        px = DOUGLAS_SHOT.x
        py = 0
        pz = DOUGLAS_SHOT.z
        yaw = DOUGLAS_SHOT.yaw
        cameraYaw = DOUGLAS_SHOT.yaw
        camDist = DOUGLAS_SHOT.camDist
        dogX = DOUGLAS_SHOT.x + 1.1
        dogZ = DOUGLAS_SHOT.z + 0.4
        dogYaw = DOUGLAS_SHOT.yaw
        return
      }
      if (shotParam === "carillon" || shotParam === "carillon_dusk") {
        px = CARILLON_SHOT.x
        py = 0
        pz = CARILLON_SHOT.z
        yaw = CARILLON_SHOT.yaw
        cameraYaw = CARILLON_SHOT.yaw
        camDist = CARILLON_SHOT.camDist
        dogX = CARILLON_SHOT.x + 1.1
        dogZ = CARILLON_SHOT.z + 0.4
        dogYaw = CARILLON_SHOT.yaw
        return
      }
      if (shotParam === "blue_bridge" || shotParam === "blue_bridge_dusk") {
        px = BLUE_BRIDGE_SHOT.x
        py = 0
        pz = BLUE_BRIDGE_SHOT.z
        yaw = BLUE_BRIDGE_SHOT.yaw
        cameraYaw = BLUE_BRIDGE_SHOT.yaw
        camDist = BLUE_BRIDGE_SHOT.camDist
        dogX = BLUE_BRIDGE_SHOT.x + 1.2
        dogZ = BLUE_BRIDGE_SHOT.z + 0.6
        dogYaw = BLUE_BRIDGE_SHOT.yaw
        return
      }
      if (shotParam === "empress" || shotParam === "empress_dusk") {
        px = EMPRESS_FRONT_SHOT.x
        py = 0
        pz = EMPRESS_FRONT_SHOT.z
        yaw = EMPRESS_FRONT_SHOT.yaw
        cameraYaw = EMPRESS_FRONT_SHOT.yaw
        camDist = EMPRESS_FRONT_SHOT.camDist
        dogX = EMPRESS_FRONT_SHOT.x + 0.6
        dogZ = EMPRESS_FRONT_SHOT.z + 1.2
        dogYaw = EMPRESS_FRONT_SHOT.yaw
        return
      }
      if (shotParam === "empress_harbour" || shotParam === "empress_harbour_dusk") {
        px = EMPRESS_HARBOUR_SHOT.x
        py = 0
        pz = EMPRESS_HARBOUR_SHOT.z
        yaw = EMPRESS_HARBOUR_SHOT.yaw
        cameraYaw = EMPRESS_HARBOUR_SHOT.yaw
        camDist = EMPRESS_HARBOUR_SHOT.camDist
        dogX = EMPRESS_HARBOUR_SHOT.x + 0.6
        dogZ = EMPRESS_HARBOUR_SHOT.z + 1.2
        dogYaw = EMPRESS_HARBOUR_SHOT.yaw
        return
      }
      if (shotParam === "home_east_gate") {
        px = -18.18
        py = 0
        pz = -172.58
        yaw = -Math.PI / 2
        cameraYaw = -Math.PI / 2
        camDist = 4.2
        dogX = -17.5
        dogZ = -172.0
        dogYaw = -Math.PI / 2
        return
      }
      if (shotParam === "home_west_door") {
        px = -33.63
        py = 0
        pz = -169.32
        yaw = Math.PI / 2
        cameraYaw = Math.PI / 2
        camDist = 4.2
        dogX = -34.2
        dogZ = -168.7
        dogYaw = Math.PI / 2
        return
      }
      if (shotParam === "dragon_alley") {
      px = -80.035
      py = 0
      pz = -88.0
      yaw = 0
      cameraYaw = 0
      camExtra = 0
      camDist = 4.8
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 4.8, py + 2.35, pz + Math.cos(behind) * 4.8)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.65, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "dragon_courtyard") {
      px = -76.0
      py = 0
      pz = -64.5
      yaw = 0
      cameraYaw = 0
      camExtra = 0
      camDist = 4.8
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 4.8, py + 2.35, pz + Math.cos(behind) * 4.8)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.65, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "studio") {
      worldAssets.getDragonAlley()?.enterStudio()
      px = -74.05
      py = 0
      pz = -58.15
      yaw = 0.87
      cameraYaw = 0.87
      camExtra = 0
      camDist = 2.6
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 2.6, py + 1.85, pz + Math.cos(behind) * 2.6)
      cameraLook.set(-72.583, 1.35, -56.486)
      return
    }
    if (shotParam === "herald") {
      px = 10
      py = 0
      pz = -96
      yaw = -Math.PI / 2
      cameraYaw = -Math.PI / 2
      camExtra = 0
      camDist = 5.5
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 5.5, py + 2.35, pz + Math.cos(behind) * 5.5)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.55, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "chatham_alley") {
      px = -17.7
      py = 0
      pz = -180.5
      yaw = 0
      cameraYaw = 0
      camExtra = 0
      camDist = 4.8
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 4.8, py + 2.35, pz + Math.cos(behind) * 4.8)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.65, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "ironworks") {
      px = -148
      py = 0
      pz = -172
      yaw = Math.PI / 2
      cameraYaw = Math.PI / 2
      camExtra = 0
      camDist = 5.0
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 5.0, py + 2.35, pz + Math.cos(behind) * 5.0)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.65, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "store_night") {
      px = -177
      py = 0
      pz = -135
      yaw = 0
      cameraYaw = 0
      camExtra = 0
      camDist = 5.5
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 5.5, py + 2.35, pz + Math.cos(behind) * 5.5)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.65, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "thrift" || shotParam === "thrift_dusk") {
      px = THRIFT_STREET_SHOT.x
      py = 0
      pz = THRIFT_STREET_SHOT.z
      yaw = THRIFT_STREET_SHOT.yaw
      cameraYaw = THRIFT_STREET_SHOT.yaw
      camExtra = 0
      camDist = THRIFT_STREET_SHOT.camDist
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * THRIFT_STREET_SHOT.camDist, py + 2.55, pz + Math.cos(behind) * THRIFT_STREET_SHOT.camDist)
      cameraLook.set(px + Math.sin(yaw) * 8.5, py + 2.15, pz + Math.cos(yaw) * 8.5)
      return
    }
    if (shotParam === "busker_leo") {
      px = 119.5
      py = 0
      pz = 76.8
      yaw = Math.PI - 0.4
      cameraYaw = yaw
      hero.group.position.set(px + 2.2, py, pz)
      hero.group.rotation.y = yaw
      camera.position.set(119.95, 1.24, 75.55)
      cameraLook.set(120.74, 1.06, 73.78)
      cameraOverride = (_dt, cam, look) => {
        cam.position.set(119.95, 1.24, 75.55)
        look.set(120.74, 1.06, 73.78)
      }
      return
    }
    if (shotParam === "busker_noor") {
      px = -108.0
      py = 0
      pz = 151.0
      yaw = Math.PI + 0.6
      cameraYaw = yaw
      hero.group.position.set(px + 2.2, py, pz)
      hero.group.rotation.y = yaw
      camera.position.set(-108.85, 1.18, 149.85)
      cameraLook.set(-109.93, 0.99, 148.24)
      cameraOverride = (_dt, cam, look) => {
        cam.position.set(-108.85, 1.18, 149.85)
        look.set(-109.93, 0.99, 148.24)
      }
      return
    }
    if (shotParam === "carillon" || shotParam === "carillon_dusk") {
      px = CARILLON_SHOT.x
      py = 0
      pz = CARILLON_SHOT.z
      yaw = CARILLON_SHOT.yaw
      cameraYaw = CARILLON_SHOT.yaw
      camExtra = 0
      camDist = CARILLON_SHOT.camDist
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      const camX = px + Math.sin(behind) * CARILLON_SHOT.camDist
      const camZ = pz + Math.cos(behind) * CARILLON_SHOT.camDist
      camera.position.set(camX, py + 3.2, camZ)
      cameraLook.set(CARILLON_CENTRE[0], 13.0, CARILLON_CENTRE[1])
      cameraOverride = (_dt, cam, look) => {
        cam.position.set(camX, py + 3.2, camZ)
        look.set(CARILLON_CENTRE[0], 13.0, CARILLON_CENTRE[1])
      }
      return
    }
    if (shotParam === "blue_bridge" || shotParam === "blue_bridge_dusk") {
      px = BLUE_BRIDGE_SHOT.x
      py = 0
      pz = BLUE_BRIDGE_SHOT.z
      yaw = BLUE_BRIDGE_SHOT.yaw
      cameraYaw = BLUE_BRIDGE_SHOT.yaw
      camExtra = 0
      camDist = BLUE_BRIDGE_SHOT.camDist
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const camX = -256.0
      const camY = 14.5
      const camZ = 152.0
      camera.position.set(camX, camY, camZ)
      cameraLook.set(BLUE_BRIDGE_CENTRE[0], 4.0, BLUE_BRIDGE_CENTRE[1])
      cameraOverride = (_dt, cam, look) => {
        cam.position.set(camX, camY, camZ)
        look.set(BLUE_BRIDGE_CENTRE[0], 4.0, BLUE_BRIDGE_CENTRE[1])
      }
      return
    }
    if (shotParam === "empress" || shotParam === "empress_dusk") {
      px = EMPRESS_FRONT_SHOT.x
      py = 0
      pz = EMPRESS_FRONT_SHOT.z
      yaw = EMPRESS_FRONT_SHOT.yaw
      cameraYaw = EMPRESS_FRONT_SHOT.yaw
      camExtra = 0
      camDist = EMPRESS_FRONT_SHOT.camDist
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 18.0, py + 4.8, pz + Math.cos(behind) * 18.0)
      cameraLook.set(px + Math.sin(yaw) * 44.0, 17.5, pz + Math.cos(yaw) * 44.0)
      return
    }
    if (shotParam === "empress_harbour" || shotParam === "empress_harbour_dusk") {
      px = EMPRESS_HARBOUR_SHOT.x
      py = 0
      pz = EMPRESS_HARBOUR_SHOT.z
      yaw = EMPRESS_HARBOUR_SHOT.yaw
      cameraYaw = EMPRESS_HARBOUR_SHOT.yaw
      camExtra = 0
      camDist = EMPRESS_HARBOUR_SHOT.camDist
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 14.0, py + 7.5, pz + Math.cos(behind) * 14.0)
      cameraLook.set(px + Math.sin(yaw) * 125.0, 15.0, pz + Math.cos(yaw) * 125.0)
      return
    }
    if (shotParam === "home_east_gate") {
      px = -18.18
      py = 0
      pz = -172.58
      yaw = -Math.PI / 2
      cameraYaw = -Math.PI / 2
      camExtra = 0
      camDist = 4.2
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 4.2, py + 2.35, pz + Math.cos(behind) * 4.2)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.55, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "home_west_door") {
      px = -33.63
      py = 0
      pz = -169.32
      yaw = Math.PI / 2
      cameraYaw = Math.PI / 2
      camExtra = 0
      camDist = 4.2
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 4.2, py + 2.35, pz + Math.cos(behind) * 4.2)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.55, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "bus_pack") {
      px = -29.5
      py = 0
      pz = -197.5
      yaw = 0.35
      cameraYaw = yaw
      camExtra = 0
      camDist = 4.6
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 4.6, py + 2.35, pz + Math.cos(behind) * 4.6)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.55, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "bus_cab") {
      px = -27.85
      py = 0.1
      pz = -193.42
      yaw = -1.15
      cameraYaw = yaw
      camExtra = 0
      camDist = 2.4
      hero.group.visible = false
      dog.group.visible = false
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      cameraOverride = () => {
        camera.position.set(-29.48, 1.68, -193.18)
        cameraLook.set(-28.654, 1.18, -192.346)
      }
      camera.position.set(-29.48, 1.68, -193.18)
      cameraLook.set(-28.654, 1.18, -192.346)
      return
    }
    if (shotParam === "mayfair") {
      syncActiveBatchARoom("mayfair")
      px = ROOMS.mayfair.x
      py = 0
      pz = ROOMS.mayfair.y
      yaw = yawFromFacing(ROOMS.mayfair.facing)
      cameraYaw = yaw
      camExtra = 0
      camDist = 4.2
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 4.2, py + 2.35, pz + Math.cos(behind) * 4.2)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.55, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "uptown_mall") {
      syncActiveBatchARoom("uptown")
      px = ROOMS.uptown.x
      py = 0
      pz = ROOMS.uptown.y
      yaw = yawFromFacing(ROOMS.uptown.facing)
      cameraYaw = yaw
      camExtra = 0
      camDist = 4.2
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 4.2, py + 2.35, pz + Math.cos(behind) * 4.2)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.55, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "village") {
      syncActiveBatchARoom("village")
      px = ROOMS.village.x
      py = 0
      pz = ROOMS.village.y
      yaw = yawFromFacing(ROOMS.village.facing)
      cameraYaw = yaw
      camExtra = 0
      camDist = 4.2
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 4.2, py + 2.35, pz + Math.cos(behind) * 4.2)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.55, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "pace") {
      syncActiveBatchARoom("pace")
      px = ROOMS.pace.x
      py = 0
      pz = ROOMS.pace.y
      yaw = yawFromFacing(ROOMS.pace.facing)
      cameraYaw = yaw
      camExtra = 0
      camDist = 4.2
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 4.2, py + 2.35, pz + Math.cos(behind) * 4.2)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.55, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "claremont") {
      syncActiveBatchARoom("claremont")
      px = ROOMS.school.x
      py = 0
      pz = ROOMS.school.y
      yaw = yawFromFacing(ROOMS.school.facing)
      cameraYaw = yaw
      camExtra = 0
      camDist = 4.2
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 4.2, py + 2.35, pz + Math.cos(behind) * 4.2)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.55, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "ballet") {
      syncActiveBatchARoom("ballet")
      px = ROOMS.ballet.x
      py = 0
      pz = ROOMS.ballet.y
      yaw = yawFromFacing(ROOMS.ballet.facing)
      cameraYaw = yaw
      camExtra = 0
      camDist = 4.2
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 4.2, py + 2.35, pz + Math.cos(behind) * 4.2)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.55, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "home_sleep") {
        px = HERO_HOME_SPAWN.x
        py = HERO_HOME_SPAWN.y
        pz = HERO_HOME_SPAWN.z
        yaw = HERO_HOME_SPAWN.yaw
        cameraYaw = yaw
        dogX = DOG_HOME_SPAWN.x
        dogZ = DOG_HOME_SPAWN.z
        dogYaw = yaw
        if (save) setEveningStep(save, "home_dry_sleep")
        return
      }
      const home = data.spawn_points.find((s) => s.id === "hero_home_chinatown")
      if (home && Math.hypot(px - HERO_HOME_SPAWN.x, pz - HERO_HOME_SPAWN.z) < 0.5) {
        px = home.pos[0]
        py = home.pos[1]
        pz = home.pos[2]
        yaw = home.yaw ?? HERO_HOME_SPAWN.yaw
        cameraYaw = yaw
        dogX = px + 1.3
        dogZ = pz + 0.5
        dogYaw = yaw
      }
    },
  })
  if (debug) {
    ;(window as unknown as { __VICTORIA_DEBUG?: unknown }).__VICTORIA_DEBUG = {
      setPose(x: number, y: number, z: number, nextYaw: number, nextCamYaw?: number, nextCamDist?: number) {
        walkX = 0
        walkZ = 0
        px = x
        py = y
        pz = z
        yaw = nextYaw
        cameraYaw = nextCamYaw ?? nextYaw
        camExtra = 0
        if (typeof nextCamDist === "number") camDist = nextCamDist
        dogX = x + 1.3
        dogY = y
        dogZ = z + 0.5
        dogYaw = nextYaw
        hero.group.position.set(px, py, pz)
        hero.group.rotation.y = yaw
        dog.group.position.set(dogX, dogY, dogZ)
        dog.group.rotation.y = dogYaw
      },
      snapBusToStart: () => worldAssets.snapBusToStart(),
      getBusState: () => worldAssets.getBusState(),
      getHeroPose: () => ({ x: px, y: py, z: pz, yaw }),
      getNpcStats: () => npcsManager.getStats(),
    }
  }
  worldAssets.victoriaWorld.setDynamicColliders([
    (x, z, r) => streetTraffic.blocked(x, z, r),
    (x, z, r) => streetLife.blocked(x, z, r),
    (x, z, r, y) => npcsManager.blocked(x, z, r, y),
  ])
  const pluginContext: GamePluginContext = {
    scene,
    camera,
    root,
    worldAssets,
    getSave: () => save,
    getHeroPose: () => ({ x: px, y: py, z: pz, yaw }),
    setHeroPose: (x, y, z, nextYaw) => {
      px = x
      py = y
      pz = z
      yaw = nextYaw
      cameraYaw = nextYaw
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
    },
    setDogPose: (x, y, z, nextYaw) => {
      dogX = x
      dogY = y
      dogZ = z
      dogYaw = nextYaw
      dog.group.position.set(dogX, dogY, dogZ)
      dog.group.rotation.y = dogYaw
    },
    setHeroLocked: (v) => {
      pluginLocked = v
    },
    setHeroSeated: (v) => {
      pluginSeated = v
    },
    setCameraOverride: (fn) => {
      cameraOverride = fn
    },
    setHudHidden: (hidden) => {
      root.querySelector(".screen.play")?.classList.toggle("rain-watch", hidden)
    },
    setRainBoost: (boost) => {
      pluginRainBoost = boost
    },
    registerInteractable: (provider) => {
      interactProviders.push(provider)
    },
    registerFrameHook: (fn) => {
      frameHooks.push(fn)
    },
    registerKeyHook: (fn) => {
      keyHooks.push(fn)
    },
    say: (speaker, text) => {
      run([{ type: "say", speaker, text }])
    },
    choose: (speaker, text, options) => {
      freezeInput()
      bubble = {
        kind: "choice",
        speaker,
        text,
        token: ++token,
        choices: options.map((opt) => ({
          label: opt.label,
          actions: [{ type: "toast", text: "" }],
          onPick: opt.onPick,
        })) as unknown as { label: string; actions: Action[] }[],
      }
      sync()
    },
    toast: (text) => {
      pushToast(text)
    },
    persist: () => persist(),
    sync: () => sync(),
  }
  initBusFeature(pluginContext)
  initUptownFeature(pluginContext)
  initAudioFeature(pluginContext)
  initMenusFeature(pluginContext)
  function applyCharacterAppearance(selection: CharacterSelection): void {
    const targetUrl = resolveCharacterModelUrl(selection)
    if (riggedHero && targetUrl === characterModelUrl) {
      riggedHero.applyCharacter?.(selection)
      return
    }
    const seq = ++characterLoadSeq
    void loadHeroModel(targetUrl).then((loaded) => {
      if (!loaded || seq !== characterLoadSeq) {
        if (loaded) disposeObject3D(loaded.model)
        return
      }
      if (riggedHero) {
        hero.group.remove(riggedHero.model)
        disposeObject3D(riggedHero.model)
      }
      for (const child of hero.group.children) child.visible = false
      hero.group.add(loaded.model)
      riggedHero = loaded
      characterModelUrl = targetUrl
      riggedHero.applyCharacter?.(selection)
    })
  }

  function closeCharacterSelector(restore?: CharacterSelection): void {
    if (characterCreator) {
      characterCreator.close()
      characterCreator = null
    }
    cameraOverride = null
    if (restore) {
      applyCharacterAppearance(restore)
    } else if (savedCharacter) {
      applyCharacterAppearance(savedCharacter)
    }
    focusGame()
    sync()
  }

  function openCharacterSelector(): void {
    if (screen !== "play" || worldPausedForMinigame) return
    if (characterCreator) {
      closeCharacterSelector()
      return
    }
    pauseOpen = false
    coopOpen = false
    journalOpen = false
    keys.clear()
    const initial = savedCharacter ?? defaultCharacterSelection(save?.playerName || "Visitor")
    characterSpinAngle = 0
    cameraOverride = (dt, cam, look) => {
      const angle = yaw + characterSpinAngle
      const dist = window.innerWidth <= 720 ? 2.85 : 2.60
      const sideOffset = window.innerWidth <= 720 ? 0 : 0.42
      const camX = px + Math.sin(angle) * dist + Math.cos(angle) * sideOffset
      const camZ = pz + Math.cos(angle) * dist - Math.sin(angle) * sideOffset
      const ease = 1 - Math.exp(-dt * 10)
      cam.position.lerp(new THREE.Vector3(camX, py + 1.18, camZ), ease)
      look.lerp(new THREE.Vector3(px + Math.cos(angle) * (sideOffset * 0.65), py + 0.96, pz - Math.sin(angle) * (sideOffset * 0.65)), ease)
    }
    characterCreator = openCharacterCreator({
      container: stageEl,
      invitedAccess: hasFamilyInvite(),
      passportStampCount: totalPassportStamps(publicProgress.stamps),
      initial,
      onPreview: (draft) => {
        applyCharacterAppearance(draft)
      },
      onSpinChange: (angleRad) => {
        characterSpinAngle = angleRad
      },
      onSave: (finalSelection) => {
        savedCharacter = finalSelection
        void saveCloudCharacter(accountProfile?.userId ?? null, finalSelection)
        if (save && finalSelection.name) {
          save.playerName = finalSelection.name
          if (gameMode === "story") persist()
        }
        characterCreator = null
        cameraOverride = null
        applyCharacterAppearance(finalSelection)
        publicPlayers.updateSelfCharacter(finalSelection)
        multiplayer.forceSyncNow()
        pushToast(`Character saved: ${finalSelection.name}`)
        focusGame()
        sync()
      },
      onReset: () => {
        savedCharacter = null
        storeCharacterSelection(null)
        characterCreator = null
        cameraOverride = null
        const resetSel = defaultCharacterSelection(save?.playerName || "You")
        applyCharacterAppearance(resetSel)
        publicPlayers.updateSelfCharacter(resetSel)
        multiplayer.forceSyncNow()
        if (riggedHero && save && gameMode === "story") riggedHero.setOutfit?.(save.outfit)
        pushToast("Restored original hero")
        focusGame()
        sync()
      },
      onCancel: (previous) => {
        characterCreator = null
        cameraOverride = null
        if (savedCharacter) {
          applyCharacterAppearance(savedCharacter)
        } else {
          applyCharacterAppearance(defaultCharacterSelection(save?.playerName || "You"))
          if (riggedHero && save) riggedHero.setOutfit?.(save.outfit)
        }
        void previous
        focusGame()
        sync()
      },
    })
    sync()
  }

  function enterPublicVictoria(): void {
    gameMode = "public"
    npcsManager.setPublicMode(true)
    const activeChar = savedCharacter ?? defaultCharacterSelection(accountProfile?.displayName || "Visitor")
    if (!save) {
      save = newGame(activeChar.name, "Olly")
      save.flags.world3d = true
      save.flags.victoriaMap = true
    }
    screen = "play"
    passportOpen = false
    pauseOpen = false
    place({
      map: publicProgress.lastMap || "chinatown",
      x: publicProgress.lastX,
      y: publicProgress.lastZ,
      facing: facingFromYaw(publicProgress.lastYaw),
      yaw: publicProgress.lastYaw,
    })
    applyCharacterAppearance(activeChar)
    const uid = accountProfile?.userId ?? `local-${Math.random().toString(36).slice(2, 10)}`
    publicPlayers.start(uid, publicProgress.lastMap || "chinatown", activeChar)
    sync()
    if (!savedCharacter) {
      openCharacterSelector()
    } else {
      focusGame()
    }
  }

  const syncAccountFromCloud = (profile: AccountProfile | null) => {
    accountProfile = profile
    if (profile) {
      void loadCloudCharacter(profile.userId).then((cloudChar) => {
        if (cloudChar) {
          savedCharacter = cloudChar
          if (gameMode === "public" && screen === "play") {
            applyCharacterAppearance(cloudChar)
            publicPlayers.updateSelfCharacter(cloudChar)
            multiplayer.forceSyncNow()
          }
        }
      })
      void loadCloudProgress(profile.userId).then((cloudProg) => {
        publicProgress = cloudProg
        if (gameMode === "public" && screen === "play") sync()
      })
    }
    sync()
  }
  void getCurrentAccount().then(syncAccountFromCloud)
  subscribeAccountChanges(syncAccountFromCloud)

  void loadHeroModel(savedCharacter ? resolveCharacterModelUrl(savedCharacter) : "/models/hero_animated.glb").then((loaded) => {
    if (!loaded) return
    for (const child of hero.group.children) child.visible = false
    hero.group.add(loaded.model)
    riggedHero = loaded
    characterModelUrl = savedCharacter ? resolveCharacterModelUrl(savedCharacter) : "/models/hero_animated.glb"
    if (savedCharacter) riggedHero.applyCharacter?.(savedCharacter)
    else if (save) riggedHero.setOutfit?.(save.outfit)
  })
  void loadDogModel().then((loaded) => {
    if (!loaded) return
    for (const child of dog.group.children) child.visible = false
    dog.group.add(loaded.model)
    riggedDog = loaded
  })
  hero.group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true
      obj.receiveShadow = true
    }
  })
  dog.group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true
      obj.receiveShadow = true
    }
  })
  const rainGeo = new THREE.BufferGeometry()
  const rainCount = quality === "high" ? 520 : quality === "medium" ? 360 : 200
  const rainPos = new Float32Array(rainCount * 3)
  for (let i = 0; i < rainCount; i++) {
    rainPos[i * 3] = (Math.random() - 0.5) * 28
    rainPos[i * 3 + 1] = Math.random() * 14
    rainPos[i * 3 + 2] = (Math.random() - 0.5) * 28
  }
  rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPos, 3))
  const rainMat = new THREE.PointsMaterial({ color: "#e6f0fa", size: 0.09, transparent: true, opacity: 0, depthWrite: false })
  const rain = new THREE.Points(rainGeo, rainMat)
  rain.frustumCulled = false
  rain.visible = false
  scene.add(rain)
  function layout(): void {
    const fine = matchMedia("(pointer: fine) and (min-width: 900px)").matches
    document.body.classList.toggle("desktop", fine)
    const rect = canvas.parentElement!.getBoundingClientRect()
    const w = Math.max(1, rect.width)
    const h = Math.max(1, rect.height)
    if (!zoomCustomized) camDist = Math.min(4.6, initialCameraDistance(w))
    const ratio = phone
      ? Math.min(window.devicePixelRatio || 1, 1)
      : Math.min(window.devicePixelRatio || 1, Math.min(quality === "high" ? 1.5 : 1.25, adaptivePixels.cap(quality)))
    renderer.setPixelRatio(ratio)
    renderer.setSize(w, h, false)
    if (composer && quality !== "low") {
      composer.setPixelRatio(ratio)
      composer.setSize(w, h)
    }
    camera.aspect = w / Math.max(1, h)
    camera.updateProjectionMatrix()
  }

  function applyGraphics(): void {
    renderer.shadowMap.enabled = quality !== "low"
    sun.castShadow = quality !== "low"
    sun.shadow.autoUpdate = false
    sun.shadow.needsUpdate = quality !== "low"
    blobMat.opacity = quality === "low" ? 0.55 : 0.32
    const size = quality === "high" ? 2048 : quality === "medium" ? 1024 : 512
    sun.shadow.mapSize.set(size, size)
    if (quality !== "low") {
      ensureComposer()
      if (gtaoPass) gtaoPass.enabled = quality === "high"
      if (filmicPass) filmicPass.enabled = true
      if (bloom) bloom.enabled = true
      if (composerTarget) {
        const wantSamples = quality === "high" ? 4 : 0
        const targetWithSamples = composerTarget as unknown as { samples?: number }
        if (targetWithSamples.samples !== wantSamples) {
          targetWithSamples.samples = wantSamples
          composerTarget.dispose()
        }
      }
    } else if (composer) {
      if (gtaoPass) gtaoPass.enabled = false
      if (filmicPass) filmicPass.enabled = false
      if (bloom) bloom.enabled = false
      composerTarget?.dispose()
    }
    lampBudget = quality === "low" ? 4 : 8
    lanterns.forEach((light) => {
      light.castShadow = false
    })
    lampAssignAt = 0
    lastClockApplied = Number.NaN
    applyClock()
    layout()
  }

  function remember(): void {
    if (!save?.activeDay) return
    const zone = zoneAt(px, pz)
    const pos: Pos = { map: zone.id, x: px, y: pz, facing: facingFromYaw(yaw), yaw }
    save.pos = pos
    save.memory[String(save.activeDay)] = pos
    save.dog = { x: dogX, y: dogZ, facing: "down" }
  }

  function syncActiveBatchARoom(mapName: string): void {
    const roomsA = worldAssets.getInteriorsARooms()
    const roomsB = worldAssets.getInteriorsBRooms()
    const isB = mapName === "mayfair" || mapName === "uptown" || mapName === "village"
    const isA = mapName === "pace" || mapName === "claremont" || mapName === "ballet"
    if (isA && !roomsA.length) {
      void worldAssets.whenInteriorsAReady().then((loaded) => {
        if (loaded.length && save?.pos?.map === mapName) syncActiveBatchARoom(mapName)
      })
      return
    }
    if (isB && !roomsB.length) {
      void worldAssets.whenInteriorsBReady().then((loaded) => {
        if (loaded.length && save?.pos?.map === mapName) syncActiveBatchARoom(mapName)
      })
      return
    }
    const targetA = roomsA.find((r) => r.map === mapName) ?? null
    const targetB = roomsB.find((r) => r.map === mapName) ?? null
    const targetRoom = targetA ?? targetB
    const prevRoom = worldAssets.victoriaWorld.getActiveRoom()
    for (const r of roomsA) r.group.visible = r === targetA
    for (const r of roomsB) r.group.visible = r === targetB
    if (targetRoom) {
      worldAssets.victoriaWorld.setActiveRoom(targetRoom)
      scenery.group.visible = false
      worldAssets.getStreetProps()?.setHidden(true)
      worldAssets.getStreetProps()?.setOverrideLampPoints(targetRoom.lampPoints)
      if (targetA) targetA.setActiveDay(save?.activeDay ?? null)
      if (targetB && save) {
        targetB.applyStory({ activeDay: save.activeDay ?? null, flags: save.flags, outfits: save.outfits })
      }
      const fadeEl = root.querySelector<HTMLElement>(".fade")
      if (fadeEl) fadeEl.classList.add("on")
      void targetRoom.ensureLoaded().finally(() => {
        if (fadeEl) fadeEl.classList.remove("on")
      })
    } else if (prevRoom) {
      worldAssets.victoriaWorld.setActiveRoom(null)
      if (!worldAssets.victoriaWorld.isInHomeInterior()) {
        scenery.group.visible = true
        worldAssets.getStreetProps()?.setHidden(false)
        worldAssets.getStreetProps()?.setOverrideLampPoints(null)
      }
    }
  }

  let initialShotApplied = false
  function place(pos: Pos): void {
    walkX = 0
    walkZ = 0
    if (pos.map === "studio") {
      worldAssets.getDragonAlley()?.enterStudio()
      void worldAssets.getDragonAlley()?.ensureStudioLoaded(() => {
        lastClockApplied = Number.NaN
        applyClock()
      })
    }
    const runShot = !!shotParam && !initialShotApplied
    if (shotParam) initialShotApplied = true
    if (runShot) {
    if (shotParam === "npc_talk") {
      px = 23.6
      py = 0
      pz = -10.5
      yaw = -Math.PI / 2
      cameraYaw = yaw
      camExtra = 0
      camDist = 4.2
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 4.2, py + 2.2, pz + Math.cos(behind) * 4.2)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.55, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "gate") {
      px = 14
      py = 0
      pz = -2
      yaw = -Math.PI / 2
      cameraYaw = yaw
      camExtra = 0
      camDist = 5.5
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 5.5, py + 2.35, pz + Math.cos(behind) * 5.5)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.55, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "gov") {
      px = 38
      py = 0
      pz = 140
      yaw = Math.PI
      cameraYaw = yaw
      camExtra = 0
      camDist = 5.5
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 5.5, py + 2.35, pz + Math.cos(behind) * 5.5)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.55, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "alley") {
      px = -43.7
      py = 0
      pz = 3.5
      yaw = 0
      cameraYaw = 0
      camExtra = 0
      camDist = 4.8
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 4.8, py + 2.35, pz + Math.cos(behind) * 4.8)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.65, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "market") {
      px = -130
      py = 0
      pz = 145
      yaw = Math.PI / 2
      cameraYaw = Math.PI / 2
      camExtra = 0
      camDist = 5.5
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 5.5, py + 2.35, pz + Math.cos(behind) * 5.5)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.65, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "tower") {
      px = 195
      py = 0
      pz = 207
      yaw = 0
      cameraYaw = 0
      camExtra = 0
      camDist = 7.0
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 7.0, py + 1.8, pz + Math.cos(behind) * 7.0)
      cameraLook.set(px + Math.sin(yaw) * 8.0, py + 8.5, pz + Math.cos(yaw) * 8.0)
      return
    }
    if (shotParam === "harbour") {
      px = -260
      py = 0
      pz = 800
      yaw = 0.88
      cameraYaw = 0.88
      camExtra = 0
      camDist = 6.5
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 6.5, py + 2.35, pz + Math.cos(behind) * 6.5)
      cameraLook.set(px + Math.sin(yaw) * 16.0, py + 7.5, pz + Math.cos(yaw) * 16.0)
      return
    }
    if (shotParam === "street_fisgard" || shotParam === "street_store" || shotParam === "street_gov" || shotParam === "street_harbour" || shotParam === "douglas_sidewalk") {
      if (shotParam === "douglas_sidewalk") {
        px = DOUGLAS_SHOT.x
        py = 0
        pz = DOUGLAS_SHOT.z
        yaw = DOUGLAS_SHOT.yaw
        cameraYaw = DOUGLAS_SHOT.yaw
        camDist = DOUGLAS_SHOT.camDist
        dogX = DOUGLAS_SHOT.x + 1.1
        dogZ = DOUGLAS_SHOT.z + 0.4
        dogYaw = DOUGLAS_SHOT.yaw
        hero.group.position.set(px, py, pz)
        hero.group.rotation.y = yaw
        const behind = yaw + Math.PI
        camera.position.set(px + Math.sin(behind) * camDist, py + 2.4, pz + Math.cos(behind) * camDist)
        cameraLook.set(px + Math.sin(yaw) * 10, py + 1.6, pz + Math.cos(yaw) * 10)
        return
      }
      if (shotParam === "street_fisgard") {
        px = 8.4
        pz = -8.4
        yaw = -Math.PI / 2
        camDist = 8.2
      } else if (shotParam === "street_store") {
        px = -163.6
        pz = -18
        yaw = Math.PI
        camDist = 8.4
      } else if (shotParam === "street_gov") {
        px = 27.8
        pz = 6
        yaw = Math.PI
        camDist = 8.4
      } else {
        px = -118.6
        pz = 848
        yaw = 0
        camDist = 8.6
      }
      py = 0
      cameraYaw = yaw
      camExtra = 0
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      dogX = px + 1.15
      dogZ = pz + 0.3
      dogYaw = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * camDist, py + 3.4, pz + Math.cos(behind) * camDist)
      cameraLook.set(px + Math.sin(yaw) * 10.0, py + 1.4, pz + Math.cos(yaw) * 10.0)
      return
    }
    if (shotParam === "bus") {
      worldAssets.snapBusToStart()
      px = 224.2
      py = 0
      pz = 165.0
      yaw = -0.32
      cameraYaw = yaw
      camExtra = 0
      camDist = 6.0
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 6.0, py + 2.35, pz + Math.cos(behind) * 6.0)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.55, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "bus_board") {
      worldAssets.snapBusToStop("north")
      px = 219.0
      py = 0
      pz = 171.5
      yaw = 0.45
      cameraYaw = yaw
      camExtra = 0
      camDist = 4.6
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 4.6, py + 2.2, pz + Math.cos(behind) * 4.6)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.55, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "food_court") {
      px = -587.2
      py = 0
      pz = -2673.2
      yaw = -2.4
      cameraYaw = yaw
      camExtra = 0
      camDist = 5.2
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 5.2, py + 2.35, pz + Math.cos(behind) * 5.2)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.55, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "rain_watch") {
      const seat = FOOD_COURT_SEATS[0]
      seatedAt = seat
      px = seat.x
      py = seat.y
      pz = seat.z
      yaw = seat.yaw
      cameraYaw = yaw
      camExtra = 0
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      camera.position.set(px, py + 1.55, pz - 1.0)
      cameraLook.set(seat.windowLookPos[0], seat.windowLookPos[1], seat.windowLookPos[2])
      startRainWatch()
      return
    }
    if (shotParam === "dragon_alley") {
      px = -80.035
      py = 0
      pz = -88.0
      yaw = 0
      cameraYaw = 0
      camExtra = 0
      camDist = 4.8
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 4.8, py + 2.35, pz + Math.cos(behind) * 4.8)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.65, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "dragon_courtyard") {
      px = -76.0
      py = 0
      pz = -64.5
      yaw = 0
      cameraYaw = 0
      camExtra = 0
      camDist = 4.8
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 4.8, py + 2.35, pz + Math.cos(behind) * 4.8)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.65, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "studio") {
      worldAssets.getDragonAlley()?.enterStudio()
      px = -74.05
      py = 0
      pz = -58.15
      yaw = 0.87
      cameraYaw = 0.87
      camExtra = 0
      camDist = 2.6
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 2.6, py + 1.85, pz + Math.cos(behind) * 2.6)
      cameraLook.set(-72.583, 1.35, -56.486)
      return
    }
    if (shotParam === "herald") {
      px = 10
      py = 0
      pz = -96
      yaw = -Math.PI / 2
      cameraYaw = -Math.PI / 2
      camExtra = 0
      camDist = 5.5
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 5.5, py + 2.35, pz + Math.cos(behind) * 5.5)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.55, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "chatham_alley") {
      px = -17.7
      py = 0
      pz = -180.5
      yaw = 0
      cameraYaw = 0
      camExtra = 0
      camDist = 4.8
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 4.8, py + 2.35, pz + Math.cos(behind) * 4.8)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.65, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "ironworks") {
      px = -148
      py = 0
      pz = -172
      yaw = Math.PI / 2
      cameraYaw = Math.PI / 2
      camExtra = 0
      camDist = 5.0
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 5.0, py + 2.35, pz + Math.cos(behind) * 5.0)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.65, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "store_night") {
      px = -177
      py = 0
      pz = -135
      yaw = 0
      cameraYaw = 0
      camExtra = 0
      camDist = 5.5
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 5.5, py + 2.35, pz + Math.cos(behind) * 5.5)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.65, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "thrift" || shotParam === "thrift_dusk") {
      px = THRIFT_STREET_SHOT.x
      py = 0
      pz = THRIFT_STREET_SHOT.z
      yaw = THRIFT_STREET_SHOT.yaw
      cameraYaw = THRIFT_STREET_SHOT.yaw
      camExtra = 0
      camDist = THRIFT_STREET_SHOT.camDist
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * THRIFT_STREET_SHOT.camDist, py + 2.55, pz + Math.cos(behind) * THRIFT_STREET_SHOT.camDist)
      cameraLook.set(px + Math.sin(yaw) * 8.5, py + 2.15, pz + Math.cos(yaw) * 8.5)
      return
    }
    if (shotParam === "busker_leo") {
      px = 119.5
      py = 0
      pz = 76.8
      yaw = Math.PI - 0.4
      cameraYaw = yaw
      hero.group.position.set(px + 2.2, py, pz)
      hero.group.rotation.y = yaw
      camera.position.set(119.95, 1.24, 75.55)
      cameraLook.set(120.74, 1.06, 73.78)
      cameraOverride = (_dt, cam, look) => {
        cam.position.set(119.95, 1.24, 75.55)
        look.set(120.74, 1.06, 73.78)
      }
      return
    }
    if (shotParam === "busker_noor") {
      px = -108.0
      py = 0
      pz = 151.0
      yaw = Math.PI + 0.6
      cameraYaw = yaw
      hero.group.position.set(px + 2.2, py, pz)
      hero.group.rotation.y = yaw
      camera.position.set(-108.85, 1.18, 149.85)
      cameraLook.set(-109.93, 0.99, 148.24)
      cameraOverride = (_dt, cam, look) => {
        cam.position.set(-108.85, 1.18, 149.85)
        look.set(-109.93, 0.99, 148.24)
      }
      return
    }
    if (shotParam === "carillon" || shotParam === "carillon_dusk") {
      px = CARILLON_SHOT.x
      py = 0
      pz = CARILLON_SHOT.z
      yaw = CARILLON_SHOT.yaw
      cameraYaw = CARILLON_SHOT.yaw
      camExtra = 0
      camDist = CARILLON_SHOT.camDist
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      const camX = px + Math.sin(behind) * CARILLON_SHOT.camDist
      const camZ = pz + Math.cos(behind) * CARILLON_SHOT.camDist
      camera.position.set(camX, py + 3.2, camZ)
      cameraLook.set(CARILLON_CENTRE[0], 13.0, CARILLON_CENTRE[1])
      cameraOverride = (_dt, cam, look) => {
        cam.position.set(camX, py + 3.2, camZ)
        look.set(CARILLON_CENTRE[0], 13.0, CARILLON_CENTRE[1])
      }
      return
    }
    if (shotParam === "blue_bridge" || shotParam === "blue_bridge_dusk") {
      px = BLUE_BRIDGE_SHOT.x
      py = 0
      pz = BLUE_BRIDGE_SHOT.z
      yaw = BLUE_BRIDGE_SHOT.yaw
      cameraYaw = BLUE_BRIDGE_SHOT.yaw
      camExtra = 0
      camDist = BLUE_BRIDGE_SHOT.camDist
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const camX = -256.0
      const camY = 14.5
      const camZ = 152.0
      camera.position.set(camX, camY, camZ)
      cameraLook.set(BLUE_BRIDGE_CENTRE[0], 4.0, BLUE_BRIDGE_CENTRE[1])
      cameraOverride = (_dt, cam, look) => {
        cam.position.set(camX, camY, camZ)
        look.set(BLUE_BRIDGE_CENTRE[0], 4.0, BLUE_BRIDGE_CENTRE[1])
      }
      return
    }
    if (shotParam === "empress" || shotParam === "empress_dusk") {
      px = EMPRESS_FRONT_SHOT.x
      py = 0
      pz = EMPRESS_FRONT_SHOT.z
      yaw = EMPRESS_FRONT_SHOT.yaw
      cameraYaw = EMPRESS_FRONT_SHOT.yaw
      camExtra = 0
      camDist = EMPRESS_FRONT_SHOT.camDist
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 18.0, py + 4.8, pz + Math.cos(behind) * 18.0)
      cameraLook.set(px + Math.sin(yaw) * 44.0, 17.5, pz + Math.cos(yaw) * 44.0)
      return
    }
    if (shotParam === "empress_harbour" || shotParam === "empress_harbour_dusk") {
      px = EMPRESS_HARBOUR_SHOT.x
      py = 0
      pz = EMPRESS_HARBOUR_SHOT.z
      yaw = EMPRESS_HARBOUR_SHOT.yaw
      cameraYaw = EMPRESS_HARBOUR_SHOT.yaw
      camExtra = 0
      camDist = EMPRESS_HARBOUR_SHOT.camDist
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 14.0, py + 7.5, pz + Math.cos(behind) * 14.0)
      cameraLook.set(px + Math.sin(yaw) * 125.0, 15.0, pz + Math.cos(yaw) * 125.0)
      return
    }
    if (shotParam === "home_east_gate") {
      px = -18.18
      py = 0
      pz = -172.58
      yaw = -Math.PI / 2
      cameraYaw = -Math.PI / 2
      camExtra = 0
      camDist = 4.2
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 4.2, py + 2.35, pz + Math.cos(behind) * 4.2)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.55, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "home_west_door") {
      px = -33.63
      py = 0
      pz = -169.32
      yaw = Math.PI / 2
      cameraYaw = Math.PI / 2
      camExtra = 0
      camDist = 4.2
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 4.2, py + 2.35, pz + Math.cos(behind) * 4.2)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.55, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "bus_pack") {
      px = -29.5
      py = 0
      pz = -197.5
      yaw = 0.35
      cameraYaw = yaw
      camExtra = 0
      camDist = 4.6
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 4.6, py + 2.35, pz + Math.cos(behind) * 4.6)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.55, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "bus_cab") {
      px = -27.85
      py = 0.1
      pz = -193.42
      yaw = -1.15
      cameraYaw = yaw
      camExtra = 0
      camDist = 2.4
      hero.group.visible = false
      dog.group.visible = false
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      cameraOverride = () => {
        camera.position.set(-29.48, 1.68, -193.18)
        cameraLook.set(-28.654, 1.18, -192.346)
      }
      camera.position.set(-29.48, 1.68, -193.18)
      cameraLook.set(-28.654, 1.18, -192.346)
      return
    }
    if (shotParam === "mayfair") {
      syncActiveBatchARoom("mayfair")
      px = ROOMS.mayfair.x
      py = 0
      pz = ROOMS.mayfair.y
      yaw = yawFromFacing(ROOMS.mayfair.facing)
      cameraYaw = yaw
      camExtra = 0
      camDist = 4.2
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 4.2, py + 2.35, pz + Math.cos(behind) * 4.2)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.55, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "uptown_mall") {
      syncActiveBatchARoom("uptown")
      px = ROOMS.uptown.x
      py = 0
      pz = ROOMS.uptown.y
      yaw = yawFromFacing(ROOMS.uptown.facing)
      cameraYaw = yaw
      camExtra = 0
      camDist = 4.2
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 4.2, py + 2.35, pz + Math.cos(behind) * 4.2)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.55, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "village") {
      syncActiveBatchARoom("village")
      px = ROOMS.village.x
      py = 0
      pz = ROOMS.village.y
      yaw = yawFromFacing(ROOMS.village.facing)
      cameraYaw = yaw
      camExtra = 0
      camDist = 4.2
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 4.2, py + 2.35, pz + Math.cos(behind) * 4.2)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.55, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "pace") {
      syncActiveBatchARoom("pace")
      px = ROOMS.pace.x
      py = 0
      pz = ROOMS.pace.y
      yaw = yawFromFacing(ROOMS.pace.facing)
      cameraYaw = yaw
      camExtra = 0
      camDist = 4.2
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 4.2, py + 2.35, pz + Math.cos(behind) * 4.2)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.55, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "claremont") {
      syncActiveBatchARoom("claremont")
      px = ROOMS.school.x
      py = 0
      pz = ROOMS.school.y
      yaw = yawFromFacing(ROOMS.school.facing)
      cameraYaw = yaw
      camExtra = 0
      camDist = 4.2
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 4.2, py + 2.35, pz + Math.cos(behind) * 4.2)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.55, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "ballet") {
      syncActiveBatchARoom("ballet")
      px = ROOMS.ballet.x
      py = 0
      pz = ROOMS.ballet.y
      yaw = yawFromFacing(ROOMS.ballet.facing)
      cameraYaw = yaw
      camExtra = 0
      camDist = 4.2
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 4.2, py + 2.35, pz + Math.cos(behind) * 4.2)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.55, pz + Math.cos(yaw) * 1.4)
      return
    }
    if (shotParam === "home_sleep") {
      px = HERO_HOME_SPAWN.x
      py = HERO_HOME_SPAWN.y
      pz = HERO_HOME_SPAWN.z
      yaw = HERO_HOME_SPAWN.yaw
      cameraYaw = yaw
      camExtra = 0
      if (save) setEveningStep(save, "home_dry_sleep")
      hero.group.position.set(px, py, pz)
      hero.group.rotation.y = yaw
      const behind = yaw + Math.PI
      camera.position.set(px + Math.sin(behind) * 4.2, py + 2.2, pz + Math.cos(behind) * 4.2)
      cameraLook.set(px + Math.sin(yaw) * 1.4, py + 1.55, pz + Math.cos(yaw) * 1.4)
      return
    }
    }
    const spawnPos =
      pos.map === "apartment"
        ? { map: "chinatown", x: HERO_HOME_SPAWN.x, y: HERO_HOME_SPAWN.z, facing: "left" as Dir, yaw: HERO_HOME_SPAWN.yaw }
        : pos
    syncActiveBatchARoom(spawnPos.map)
    const slid = worldAssets.victoriaWorld.slide(spawnPos.x, spawnPos.y, 0, 0, RADIUS)
    px = slid.x
    pz = slid.z
    py = slid.y
    yaw = spawnPos.yaw ?? yawFromFacing(spawnPos.facing)
    cameraYaw = yaw
    camExtra = 0
    hero.group.position.set(px, py, pz)
    hero.group.rotation.y = yaw
    const behind = yaw + Math.PI
    const cameraObstructed = (x: number, z: number, r: number, y: number) =>
      worldAssets.victoriaWorld.blocked(x, z, r, y, false)
    const streetShot = !!shotParam && shotParam.startsWith("street_")
    const initialCameraLimit = spawnPos.map === "studio" ? Math.min(camDist, 1.45) : streetShot ? camDist : Math.min(camDist, 4.2)
    const safe = probeCameraDistance(px, py, pz, behind, initialCameraLimit, cameraObstructed)
    currentCamDist = safe
    smoothTightness = computeCameraTightness(px, py, pz, yaw, safe, cameraObstructed)
    const pose = computeFollowCameraPose(py, safe, smoothTightness, shotParam === "harbour" || streetShot)
    camera.position.set(px + Math.sin(behind) * safe, pose.cameraHeight, pz + Math.cos(behind) * safe)
    cameraLook.set(
      px + Math.sin(yaw) * pose.lookDistance,
      pose.lookHeight,
      pz + Math.cos(yaw) * pose.lookDistance,
    )
    camera.lookAt(cameraLook.x, cameraLook.y, cameraLook.z)
    const occupied = new Set<string>()
    for (const spot of SPOTS) {
      if (Math.hypot(spot.x - px, spot.z - pz) < spot.radius) occupied.add(spot.id)
    }
    inside.clear()
    for (const id of occupied) inside.add(id)
    if (Math.hypot(px - dogX, pz - dogZ) > 8) {
      const nearDog = freeSpot(px - Math.sin(yaw) * 1.15, pz - Math.cos(yaw) * 1.15, 0.24)
      dogX = nearDog.x
      dogZ = nearDog.z
      dogY = busFloorY(dogX, dogZ, py)
      dogYaw = yaw
      dog.group.position.set(dogX, dogY, dogZ)
      dog.group.rotation.y = dogYaw
    }
  }

  function persist(): void {
    if (!save) return
    remember()
    if (worldAssets.victoriaWorld.isInHomeInterior()) {
      const gateExit = worldAssets.getHomeInterior()?.meta.spawnPoints.world_alley_gate
      const gx = gateExit?.pos[0] ?? -17.63
      const gz = gateExit?.pos[2] ?? -172.6
      if (save.pos) {
        save.pos.x = gx
        save.pos.y = gz
      }
      save.dog.x = gx + 0.65
      save.dog.y = gz
    }
    writeSave(save)
  }

  function openBoard(tab: BoardTab): void {
    boardOpen = true
    boardTab = tab
    journalOpen = false
    sync()
  }

  async function onBoard(action: string, source: HTMLElement): Promise<void> {
    if (!save) return
    const board = ensureBoard(save)
    const now = new Date()
    if (action === "open") {
      openBoard("quests")
      return
    }
    if (action === "parent") {
      openBoard("parent")
      return
    }
    if (action === "close") {
      boardOpen = false
      parentAuthed = false
      reveal = null
      boardNote = null
      keys.clear()
      sync()
      focusGame()
      return
    }
    if (action === "tab") {
      const tab = source.dataset.tab
      if (tab === "quests" || tab === "shop" || tab === "bag" || tab === "parent") boardTab = tab
      sync()
      return
    }
    if (action === "close-reveal") {
      reveal = null
      sync()
      return
    }
    if (action === "mark") {
      const result = markDone(board, source.dataset.id ?? "", now)
      boardNote = result.message
      persist()
      sync()
      return
    }
    if (action === "set-pin") {
      const fields = pinFields(source)
      if (!/^\d{4}$/.test(fields.pin) || fields.pin !== fields.pin2) {
        boardNote = "Use the same 4 digits twice."
        sync()
        return
      }
      board.pinHash = await hashPin(fields.pin)
      parentAuthed = true
      board.log.push({ at: now.getTime(), text: "PIN set." })
      boardNote = "PIN set. It is stored as a hash."
      persist()
      sync()
      return
    }
    if (action === "enter-pin") {
      const fields = pinFields(source)
      if (!/^\d{4}$/.test(fields.pin) || !board.pinHash || !sameHash(board.pinHash, await hashPin(fields.pin))) {
        boardNote = "That PIN doesn't match."
        sync()
        return
      }
      parentAuthed = true
      boardNote = "Parent mode is open on this phone."
      if (redeemAfter) {
        const result = redeemVoucher(board, redeemAfter, now.getTime())
        redeemAfter = null
        boardNote = result.message
        boardTab = "bag"
      }
      persist()
      sync()
      return
    }
    if (action === "forgot") {
      const fields = pinFields(source)
      if (fields.reset.toLowerCase() !== "lantern") {
        boardNote = "That isn't the reset word."
        sync()
        return
      }
      board.pinHash = null
      parentAuthed = false
      board.log.push({ at: now.getTime(), text: "PIN cleared from this device." })
      boardNote = "PIN cleared. Set a new one."
      persist()
      sync()
      return
    }
    if (!parentAuthed && (action === "approve" || action === "reject" || action === "change-pin" || action.startsWith("save-") || action.startsWith("delete-") || action.startsWith("add-") || action === "restore" || action === "import")) {
      boardTab = "parent"
      boardNote = "A parent PIN opens this."
      sync()
      return
    }
    if (action === "approve" || action === "reject") {
      const ids = checkedPending(source)
      if (!ids.length) {
        boardNote = "Check at least one chore."
        sync()
        return
      }
      if (action === "approve") {
        const paid = approveMarks(board, ids, now)
        boardNote = paid.count ? `Approved ${paid.count}. Lantern Tokens +${paid.tokens}.` : "Nothing was waiting."
        if (paid.count) pushToast(`Lantern Tokens +${paid.tokens} · XP +${paid.xp}`)
      } else {
        const count = rejectMarks(board, ids, now)
        boardNote = count ? `Sent ${count} back.` : "Nothing was waiting."
      }
      persist()
      sync()
      return
    }
    if (action === "open-box") {
      const result = openBox(save, source.dataset.id ?? "", Math.random, Date.now())
      if (!result.ok) boardNote = result.message
      else {
        reveal = result.reveal
        boardNote = null
        if (!riggedHero) hero.setOutfit(save.outfit)
      else riggedHero.setOutfit?.(save.outfit)
      }
      persist()
      sync()
      return
    }
    if (action === "buy") {
      const result = buyReward(board, source.dataset.id ?? "", Date.now())
      boardNote = result.message
      persist()
      sync()
      return
    }
    if (action === "redeem") {
      if (!parentAuthed) {
        redeemAfter = source.dataset.id ?? null
        boardTab = "parent"
        boardNote = "A parent enters the PIN, then this voucher is redeemed."
        sync()
        return
      }
      const result = redeemVoucher(board, source.dataset.id ?? "", Date.now())
      boardNote = result.message
      persist()
      sync()
      return
    }
    if (action === "equip") {
      boardNote = equipCosmetic(save, source.dataset.id ?? "")
      if (!riggedHero) hero.setOutfit(save.outfit)
      else riggedHero.setOutfit?.(save.outfit)
      persist()
      sync()
      return
    }
    if (action === "save-quest" || action === "add-quest") {
      const fields = rowFields(source)
      const id = action === "add-quest" ? `q-${Date.now()}` : fields.id
      const error = writeQuest(board, { id, name: fields.name, description: fields.description, tokens: fields.tokens, xp: fields.xp, frequency: fields.frequency })
      boardNote = error ?? "Quest saved."
      if (!error) board.log.push({ at: now.getTime(), text: "Quest list edited." })
      persist()
      sync()
      return
    }
    if (action === "delete-quest") {
      const id = rowFields(source).id
      board.quests = board.quests.filter((quest) => quest.id !== id)
      boardNote = "Quest removed."
      persist()
      sync()
      return
    }
    if (action === "save-reward" || action === "add-reward") {
      const fields = rowFields(source)
      const id = action === "add-reward" ? `r-${Date.now()}` : fields.id
      const error = writeReward(board, { id, name: fields.name, detail: fields.description, price: fields.price })
      boardNote = error ?? "Reward saved."
      persist()
      sync()
      return
    }
    if (action === "delete-reward") {
      const id = rowFields(source).id
      board.rewards = board.rewards.filter((reward) => reward.id !== id)
      boardNote = "Reward removed."
      persist()
      sync()
      return
    }
    if (action === "restore") {
      restoreWrittenLists(board, now.getTime())
      boardNote = "Restored the list from the file."
      persist()
      sync()
      return
    }
    if (action === "change-pin") {
      const fields = pinFields(source)
      if (!board.pinHash || !/^\d{4}$/.test(fields.current) || !sameHash(board.pinHash, await hashPin(fields.current)) || !/^\d{4}$/.test(fields.pin)) {
        boardNote = "Current PIN must match, and the new one is 4 digits."
        sync()
        return
      }
      board.pinHash = await hashPin(fields.pin)
      board.log.push({ at: now.getTime(), text: "PIN changed." })
      boardNote = "PIN changed."
      persist()
      sync()
      return
    }
    if (action === "import") {
      const next = importSave(importText(source))
      if (!next) {
        boardNote = "That code didn't read as a Lantern Days save."
        sync()
        return
      }
      next.board.log.push({ at: now.getTime(), text: "Save imported." })
      save = next
      writeSave(save)
      if (save.pos) place(save.pos)
      dogX = save.dog.x
      dogZ = save.dog.y
      if (!riggedHero) hero.setOutfit(save.outfit)
      else riggedHero.setOutfit?.(save.outfit)
      boardNote = "Save imported."
      parentAuthed = false
      sync()
    }
  }

  const partySynced = new Set<string>()

  function partyError(error: unknown): string {
    if (error instanceof SyntaxError || error instanceof TypeError) return "Shared rooms need the family room server. The solo hunt still works here."
    return error instanceof Error ? error.message : "The family room is unavailable."
  }

  async function pushPartyVisit(visit: HuntVisit): Promise<void> {
    const session = partySession
    if (!session || partySynced.has(visit.id)) return
    try {
      const state = await partyVisit(session, visit)
      if (partySession !== session) return
      partySynced.add(visit.id)
      partyState = state
      partyNote = null
      if (screen === "hunt") sync()
    } catch (error) {
      if (partySession !== session) return
      partyNote = partyError(error)
      if (screen === "hunt") sync()
    }
  }

  async function syncPartyVisits(): Promise<void> {
    if (!save || !partySession) return
    for (const visit of save.hunt.visits) {
      if (partySession && !partySynced.has(visit.id)) await pushPartyVisit(visit)
    }
  }

  async function refreshParty(): Promise<void> {
    const session = partySession
    if (!session || partyBusy) return
    try {
      const state = await readPartyState(session)
      if (partySession !== session) return
      const changed = JSON.stringify(state) !== JSON.stringify(partyState) || partyNote !== null
      partyState = state
      partyNote = null
      if (changed && screen === "hunt") sync()
      await syncPartyVisits()
    } catch (error) {
      if (partySession !== session) return
      const message = partyError(error)
      if (partyNote !== message) {
        partyNote = message
        if (screen === "hunt") sync()
      }
    }
  }

  async function onParty(action: "create" | "join" | "leave" | "copy", code?: string): Promise<void> {
    if (!save || screen !== "hunt") return
    if (action === "copy") {
      const invite = partySession ? shareableInviteUrl(location.href, partySession.code) : null
      const value = invite ?? partySession?.code
      try {
        if (!value) throw new Error("No room to share.")
        if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(value)
        else {
          const field = document.createElement("textarea")
          field.value = value
          field.style.position = "fixed"
          field.style.opacity = "0"
          document.body.appendChild(field)
          field.select()
          const copied = document.execCommand("copy")
          field.remove()
          if (!copied) throw new Error("Copy unavailable.")
        }
        partyNote = invite ? "Invite link copied. Guests join with their own name." : "Room code copied. Open the game using the MacBook's LAN address before sharing a link."
      } catch { partyNote = invite ? "Select the invite link to copy it." : "Select the room code to copy it." }
      sync()
      return
    }
    if (action === "leave") {
      const session = partySession
      partySession = null
      partyState = null
      partySynced.clear()
      partyNote = "You left the family room. Your own hunt progress is still saved."
      storeParty(null)
      sync()
      if (session) try { await leaveParty(session) } catch { /* room may already be gone */ }
      return
    }
    if (partyBusy || partySession) return
    if (action === "join") partyInviteCode = (code ?? "").trim().toUpperCase()
    if (action === "join" && !/^[A-HJ-NP-Z2-9]{8}$/.test(partyInviteCode ?? "")) {
      partyNote = "Enter the host's eight-character room code."
      sync()
      return
    }
    partyBusy = true
    partyNote = action === "create" ? "Creating a family room…" : "Joining the family room…"
    sync()
    try {
      const result = action === "create" ? await createParty(displayName(save)) : await joinParty(partyInviteCode ?? "", displayName(save))
      partySession = result.session
      partyState = result.state
      partySynced.clear()
      storeParty(result.session)
      partyNote = shareableInviteUrl(location.href, result.session.code)
        ? "Room connected. Share the invite link with your group."
        : "Room connected. Open the game using the MacBook's LAN address to share a link."
      await syncPartyVisits()
    } catch (error) {
      partyNote = partyError(error)
    } finally {
      partyBusy = false
      if (screen === "hunt") sync()
    }
  }

  window.setInterval(() => { if (screen === "hunt" && partySession) void refreshParty() }, 5000)

  function pushToast(text: string): void {
    toasts.push({ text, until: performance.now() + 2400 })
    if (toasts.length > 3) toasts.shift()
  }

  function freezeInput(): void {
    keys.clear()
    joyX = 0
    joyY = 0
    walkX = 0
    walkZ = 0
  }

  function run(actions: Action[]): void {
    queue.push(...actions)
    pump()
  }

  function pump(): void {
    if (!save) return
    const had13 = !!save.objectives["d13.piano"]
    const had19 = !!save.objectives["d19.piano"]
    const had22 = !!save.objectives["d22.piano"]
    const had24 = !!save.objectives["d24.song"]
    let pendingEnd: Summary | null = null
    const outcome = pumpQueue(save, queue, {
      onToast: (toast) => {
        pushToast(toast)
        if (toast.startsWith("Clue — ")) playChime("clue")
        else if (toast.startsWith("Complete: ")) playChime("quest")
      },
      onFx: (fx) => {
        if (fx === "fadeGhost") ghostFade = 0.99
        else if (fx === "hearts") {
          ui.hearts()
          playChime("hearts")
        }
      },
      onMoved: () => {
        if (!save?.pos) return
        place(save.pos)
        const nextZone = zoneAt(px, pz)
        lastZoneId = nextZone.id
        setTune(nextZone.music)
        ui.flash()
        playChime("door")
      },
      onSay: (speaker, text) => {
        freezeInput()
        bubble = { kind: "say", speaker, text, token: ++token }
      },
      onChoice: (prompt, options) => {
        freezeInput()
        bubble = { kind: "choice", text: prompt ?? "…", token: ++token, choices: options }
      },
      onEnded: (ended) => {
        pendingEnd = ended
      },
    })
    if (!had24 && save.objectives["d24.song"]) playMotif("lanternSong")
    else if (!had22 && save.objectives["d22.piano"]) playMotif("sixteenBars")
    else if ((!had13 && save.objectives["d13.piano"]) || (!had19 && save.objectives["d19.piano"])) playMotif("fourNotes")
    if (outcome === "ended" && pendingEnd) {
      queue = []
      bubble = null
      summary = pendingEnd
      screen = "summary"
      journalOpen = false
      sync()
      persist()
      return
    }
    if (outcome === "paused") {
      sync()
      persist()
      focusGame()
      return
    }
    if (save.outfit !== outfitId) {
      outfitId = save.outfit
      if (!riggedHero) hero.setOutfit(outfitId)
      else riggedHero.setOutfit?.(outfitId)
    }
    sync()
    persist()
    if (!bubble) focusGame()
  }

  function openDay(day: number): void {
    if (!save) return
    unlockAudio()
    ensureWorld()
    const now = new Date()
    const def = dayById(day)
    if (!debug && !isDoorUnlocked(day, now, override)) {
      note = `This door opens on December ${day}.`
      sync()
      return
    }
    note = null
    if (!def.playable) {
      soonDay = day
      screen = "soon"
      sync()
      return
    }
    queue = []
    bubble = null
    journalOpen = false
    ghostFade = 1
    tiredNoted = false
    const opening = enterDay(save, day)
    const pos = save.pos ?? def.start!
    place(pos)
    dogX = save.dog.x
    dogZ = save.dog.y
    outfitId = save.outfit
    if (!riggedHero) hero.setOutfit(outfitId)
      else riggedHero.setOutfit?.(outfitId)
    screen = "play"
    summary = null
    boardOpen = false
    const startZone = zoneAt(px, pz)
    lastZoneId = startZone.id
    setTune(startZone.music)
    layout()
    sync()
    focusGame()
    if (opening.length) run(opening)
    else persist()
  }

  function focusGame(): void {
    if (screen !== "play" || boardOpen || journalOpen) return
    const active = document.activeElement
    if (active instanceof HTMLElement && active !== canvas && !isTyping(active)) active.blur()
    if (isTyping(active)) return
    if (document.activeElement !== canvas) canvas.focus({ preventScroll: true })
  }

  function ensureWorld(): void {
    loader.classList.add("show")
    requestAnimationFrame(() => loader.classList.remove("show"))
  }

  let homeTransitioning = false

  async function enterHome(spawnId: "courtyard_from_gate" | "kitchen_from_west_door"): Promise<void> {
    const interior = worldAssets.getHomeInterior()
    if (!interior || homeTransitioning) return
    homeTransitioning = true
    freezeInput()
    const fadeEl = root.querySelector<HTMLElement>(".fade")
    if (fadeEl) fadeEl.classList.add("on")
    try {
      await interior.ensureLoaded(() => {
        lastClockApplied = Number.NaN
        applyClock()
      }, worldAssets.getStreetProps())
      scenery.group.visible = false
      interior.group.visible = true
      worldAssets.victoriaWorld.setInHomeInterior(true)
      worldAssets.getStreetProps()?.setHidden(true)
      worldAssets.getStreetProps()?.setOverrideLampPoints(interior.lightCandidates)
      npcsManager.syncStoryPresence(save?.activeDay ?? 0, save?.flags ?? {}, { inHome: true })
      const sp = interior.meta.spawnPoints[spawnId]
      if (sp) {
        px = sp.pos[0]
        py = sp.pos[1]
        pz = sp.pos[2]
        yaw = sp.yaw
        cameraYaw = sp.yaw
      }
      const dogSp = spawnId === "courtyard_from_gate" ? interior.meta.spawnPoints.biscuit_courtyard : null
      if (dogSp) {
        dogX = dogSp.pos[0]
        dogY = dogSp.pos[1]
        dogZ = dogSp.pos[2]
        dogYaw = dogSp.yaw
      } else {
        dogX = px + Math.cos(yaw) * 0.65
        dogY = py
        dogZ = pz - Math.sin(yaw) * 0.65
        dogYaw = yaw
      }
      dogVx = 0
      dogVz = 0
      playChime("door")
    } finally {
      window.setTimeout(() => {
        if (fadeEl) fadeEl.classList.remove("on")
        homeTransitioning = false
      }, 220)
    }
  }

  function exitHome(spawnId: "world_alley_gate" | "world_breezeway_door"): void {
    const interior = worldAssets.getHomeInterior()
    if (!interior || homeTransitioning) return
    homeTransitioning = true
    freezeInput()
    const fadeEl = root.querySelector<HTMLElement>(".fade")
    if (fadeEl) fadeEl.classList.add("on")
    window.setTimeout(() => {
      interior.group.visible = false
      scenery.group.visible = true
      worldAssets.victoriaWorld.setInHomeInterior(false)
      worldAssets.getStreetProps()?.setHidden(false)
      worldAssets.getStreetProps()?.setOverrideLampPoints(null)
      const sp = interior.meta.spawnPoints[spawnId]
      if (sp) {
        px = sp.pos[0]
        py = sp.pos[1]
        pz = sp.pos[2]
        yaw = sp.yaw
        cameraYaw = sp.yaw
      }
      dogX = px + Math.cos(yaw) * 0.65
      dogY = py
      dogZ = pz - Math.sin(yaw) * 0.65
      dogYaw = yaw
      dogVx = 0
      dogVz = 0
      playChime("door")
      if (fadeEl) fadeEl.classList.remove("on")
      homeTransitioning = false
    }, 200)
  }

  function triggerHomeSleep(toastMsg: string): void {
    if (!save) return
    freezeInput()
    rainOn = false
    ui.flash()
    pushToast(toastMsg)
    setEveningStep(save, "done")
    const day = save.activeDay ?? 7
    if (!save.completedDays.includes(day)) save.completedDays.push(day)
    save.flags[`done.${day}`] = true
    persist()
    sync()
    const fadeEl = root.querySelector<HTMLElement>(".fade")
    if (fadeEl) fadeEl.classList.add("on")
    window.setTimeout(() => {
      if (!save) return
      if (fadeEl) fadeEl.classList.remove("on")
      const def = dayById(7)
      summary = {
        day: save.activeDay ?? 7,
        title: "Uptown after dark",
        wrap: fill(def.wrap ?? "", save),
        clueIds: [],
        allowance: 0,
        jitteryCleared: false,
      }
      screen = "summary"
      sync()
      persist()
    }, 950)
  }

  type TargetHit =
    | { kind: "plugin"; item: InteractTarget; dist: number }
    | { kind: "home_enter"; spawn: "courtyard_from_gate" | "kitchen_from_west_door"; label: string; dist: number }
    | { kind: "home_exit"; spawn: "world_alley_gate" | "world_breezeway_door"; label: string; dist: number }
    | { kind: "home_french_doors"; open: boolean; dist: number }
    | { kind: "home_interact"; id: "coat_rack" | "gas_fireplace" | "victoria_bed"; label: string; dist: number }
    | { kind: "bus"; leg: "north" | "south"; dist: number }
    | { kind: "home_sleep"; dist: number }
    | { kind: "seat"; seat: FoodCourtSeat; dist: number }
    | { kind: "dog"; dist: number }
    | { kind: "npc"; npc: NpcTalkHit }
    | { kind: "spot"; spot: Spot }

  function target(): TargetHit | null {
    if (!save || ridingBus || seatedAt || homeTransitioning) return null
    const pluginHit = selectNearestInteractable(interactProviders, px, pz)
    if (pluginHit) return { kind: "plugin", item: pluginHit.target, dist: pluginHit.dist }
    let best: TargetHit | null = null
    let bestDist = Number.POSITIVE_INFINITY

    const interior = worldAssets.getHomeInterior()
    if (interior) {
      if (!worldAssets.victoriaWorld.isInHomeInterior()) {
        const gTrig = interior.meta.doors.east_alley_gate.trigger
        const gDist = Math.hypot(gTrig.centre[0] - px, gTrig.centre[2] - pz)
        if (gDist < gTrig.radius + 0.5 && gDist < bestDist) {
          best = { kind: "home_enter", spawn: "courtyard_from_gate", label: "Press E to enter 555 Chatham", dist: gDist }
          bestDist = gDist
        }
        const wTrig = interior.meta.doors.west_breezeway_door.trigger
        const wDist = Math.hypot(wTrig.centre[0] - px, wTrig.centre[2] - pz)
        if (wDist < wTrig.radius + 0.5 && wDist < bestDist) {
          best = { kind: "home_enter", spawn: "kitchen_from_west_door", label: "Press E to enter 555 Chatham", dist: wDist }
          bestDist = wDist
        }
      } else {
        if (py < 1.0) {
          const gExit = interior.meta.doors.east_alley_gate.interiorTrigger
          const gExitDist = Math.hypot(gExit.centre[0] - px, gExit.centre[2] - pz)
          if (gExitDist < gExit.radius + 0.45 && gExitDist < bestDist) {
            best = { kind: "home_exit", spawn: "world_alley_gate", label: "Press E to step out to alley", dist: gExitDist }
            bestDist = gExitDist
          }
          const wExit = interior.meta.doors.west_breezeway_door.interiorTrigger
          const wExitDist = Math.hypot(wExit.centre[0] - px, wExit.centre[2] - pz)
          if (wExitDist < wExit.radius + 0.45 && wExitDist < bestDist) {
            best = { kind: "home_exit", spawn: "world_breezeway_door", label: "Press E to step out to breezeway", dist: wExitDist }
            bestDist = wExitDist
          }
          const fdTrig = interior.meta.doors.east_glass_doors.trigger
          const fdDist = Math.hypot(fdTrig.centre[0] - px, fdTrig.centre[2] - pz)
          if (fdDist < fdTrig.radius + 0.45 && fdDist < bestDist) {
            best = { kind: "home_french_doors", open: interior.areFrenchDoorsOpen(), dist: fdDist }
            bestDist = fdDist
          }
          const coat = interior.meta.interactables.coat_rack
          if (coat) {
            const cDist = Math.hypot(coat.centre.world[0] - px, coat.centre.world[2] - pz)
            if (cDist < 1.8 && cDist < bestDist) {
              best = { kind: "home_interact", id: "coat_rack", label: "Press E to hang raincoat / dry off", dist: cDist }
              bestDist = cDist
            }
          }
          const fire = interior.meta.interactables.gas_fireplace
          if (fire) {
            const fDist = Math.hypot(fire.centre.world[0] - px, fire.centre.world[2] - pz)
            if (fDist < 2.0 && fDist < bestDist) {
              best = { kind: "home_interact", id: "gas_fireplace", label: "Press E to warm up by the fireplace", dist: fDist }
              bestDist = fDist
            }
          }
        } else if (py >= 2.2) {
          const bed = interior.meta.interactables.victoria_bed
          if (bed) {
            const bPos = bed.approach?.world ?? bed.centre.world
            const bDist = Math.hypot(bPos[0] - px, bPos[2] - pz)
            if (bDist < 2.2 && bDist < bestDist) {
              best = { kind: "home_interact", id: "victoria_bed", label: "Press E to sleep", dist: bDist }
              bestDist = bDist
            }
          }
        }
      }
    }

    const homeDist = Math.hypot(HERO_HOME_SPAWN.x - px, HERO_HOME_SPAWN.z - pz)
    if (!worldAssets.victoriaWorld.isInHomeInterior() && !interior && getEveningStep(save) === "home_dry_sleep" && homeDist < 3.4) {
      return { kind: "home_sleep", dist: homeDist }
    }

    const busState = worldAssets.getBusState()
    if (busState?.dwelling && worldAssets.getBusDoorPos(busDoorVec)) {
      const busDist = Math.hypot(busDoorVec.x - px, busDoorVec.z - pz)
      if (busDist < 4.8) {
        return { kind: "bus", leg: busState.leg, dist: busDist }
      }
    }

    const seatHit = nearestFoodCourtSeat(px, pz, 2.0)
    if (seatHit && seatHit.dist < bestDist) {
      best = { kind: "seat", seat: seatHit.seat, dist: seatHit.dist }
      bestDist = seatHit.dist
    }

    const npcHit = npcsManager.nearestTalkable(px, pz, yaw, 2.8)
    if (npcHit && npcHit.distance < bestDist) {
      best = { kind: "npc", npc: npcHit }
      bestDist = npcHit.distance
    }

    let bestSpot: Spot | null = null
    let bestScore = 99
    for (const spot of SPOTS) {
      if (!spotVisible(spot, save.activeDay ?? 0, save.flags)) continue
      if (!spotLevelOk(spot.level, py)) continue
      const dx = spot.x - px
      const dz = spot.z - pz
      const dist = Math.hypot(dx, dz)
      if (dist > spot.radius) continue
      const ahead = Math.cos(yaw) * dz + Math.sin(yaw) * dx
      const score = dist - (ahead > 0 ? 0.4 : 0)
      if (score < bestScore) {
        bestSpot = spot
        bestScore = score
      }
    }
    if (bestSpot && (!best || bestScore < bestDist)) {
      return { kind: "spot", spot: bestSpot }
    }
    if (best) return best

    const dogDist = Math.hypot(dogX - px, dogZ - pz)
    if (dogDist < 1.6) {
      const ahead = Math.cos(yaw) * (dogZ - pz) + Math.sin(yaw) * (dogX - px)
      if (ahead > 0.3) {
        return { kind: "dog", dist: dogDist }
      }
    }
    return null
  }

  function startRainWatch(): void {
    if (watchingRain || !seatedAt) return
    watchingRain = true
    watchRainElapsed = 0
    rainOn = true
    root.querySelector(".screen.play")?.classList.add("rain-watch")
  }

  function endRainWatch(): void {
    if (!watchingRain) return
    watchingRain = false
    root.querySelector(".screen.play")?.classList.remove("rain-watch")
    if (save) {
      setEveningStep(save, "catch_bus_south")
      worldAssets.snapBusToStop("south")
      pushToast("The rain eases a little. Time to catch the bus home.")
      persist()
      sync()
    }
  }

  function interact(): void {
    if (!save || screen !== "play" || worldPausedForMinigame) return
    unlockAudio()
    if (watchingRain) {
      endRainWatch()
      return
    }
    if (seatedAt) {
      startRainWatch()
      return
    }
    if (bubble?.kind === "say") {
      bubble = null
      pump()
      return
    }
    if (bubble || journalOpen || boardOpen) return
    if (suppressLook) {
      suppressLook = false
      return
    }
    const hit = target()
    if (!hit) {
      pushToast("Nothing much here.")
      sync()
      return
    }
    if (hit.kind === "plugin") {
      hit.item.onInteract()
      return
    }
    if (hit.kind === "home_enter") {
      void enterHome(hit.spawn)
      return
    }
    if (hit.kind === "home_exit") {
      exitHome(hit.spawn)
      return
    }
    if (hit.kind === "home_french_doors") {
      const interior = worldAssets.getHomeInterior()
      if (interior) {
        interior.toggleFrenchDoors()
        playChime("door")
      }
      return
    }
    if (hit.kind === "home_interact") {
      const interior = worldAssets.getHomeInterior()
      if (hit.id === "coat_rack") {
        ui.flash()
        save.mood = Math.min(100, save.mood + 6)
        save.energy = Math.min(100, save.energy + 8)
        save.flags["home.driedOff"] = true
        pushToast("You hang up your raincoat and towel off.")
        persist()
        sync()
      } else if (hit.id === "gas_fireplace") {
        save.mood = Math.min(100, save.mood + 6)
        save.energy = Math.min(100, save.energy + 10)
        pushToast("You warm your hands by the gas fireplace.")
        persist()
        sync()
      } else if (hit.id === "victoria_bed") {
        const bed = interior?.meta.interactables.victoria_bed
        const bBed = interior?.meta.interactables.biscuit_bed
        if (bed?.lieDown) {
          px = bed.lieDown.world[0]
          py = bed.lieDown.world[1]
          pz = bed.lieDown.world[2]
          yaw = bed.lieDownYaw ?? 0.0278
          hero.group.position.set(px, py - (riggedHero ? 0.34 : 0), pz)
          hero.group.rotation.y = yaw
        }
        if (bBed) {
          dogX = bBed.centre.world[0]
          dogY = bBed.centre.world[1]
          dogZ = bBed.centre.world[2]
          dog.group.position.set(dogX, dogY, dogZ)
        }
        triggerHomeSleep(`You curl up under the quilt while ${save?.dogName || "Olly"} settles beside you.`)
      }
      return
    }
    if (hit.kind === "home_sleep") {
      triggerHomeSleep("You towel off by the door and hang up your coat.")
      return
    }
    if (hit.kind === "bus") {
      if (!spendCash(save, BUS_FARE)) {
        pushToast("Need $2.50 for the bus fare.")
        sync()
        return
      }
      const day = save.activeDay ?? 0
      const inferredDest =
        [3, 6, 17, 21, 22, 23, 24].includes(day)
          ? "pace"
          : [2, 10, 15].includes(day)
            ? "school"
            : [4, 12, 13].includes(day)
              ? "ballet"
              : [5, 14].includes(day)
                ? "mayfair"
                : day === 16
                  ? "uptown"
                  : day === 9
                    ? "village"
                    : null
      const busDest = currentDest(save) ?? inferredDest
      if (busDest === "school" || busDest === "pace" || busDest === "ballet") {
        const roomMap = busDest === "school" ? "claremont" : busDest
        void worldAssets.getInteriorsARooms().find((r) => r.map === roomMap)?.ensureLoaded()
      } else if (busDest === "mayfair" || busDest === "uptown" || busDest === "village") {
        void worldAssets.getInteriorsBRooms().find((r) => r.map === busDest)?.ensureLoaded()
      }
      const started = worldAssets.boardBusRide((arrivedLeg) => {
        ridingBus = null
        if (!save) return
        if (
          arrivedLeg === "north" &&
          (busDest === "school" ||
            busDest === "pace" ||
            busDest === "ballet" ||
            busDest === "mayfair" ||
            busDest === "uptown" ||
            busDest === "village")
        ) {
          place(ROOMS[busDest])
          persist()
          sync()
          return
        }
        if (worldAssets.getBusDoorPos(busDoorVec)) {
          const exit = worldAssets.victoriaWorld.slide(busDoorVec.x, busDoorVec.z, 0, 0, RADIUS)
          px = exit.x
          py = exit.y
          pz = exit.z
          dogX = exit.x + 1.0
          dogY = exit.y
          dogZ = exit.z + 0.6
        }
        if (arrivedLeg === "north") {
          setEveningStep(save, "walk_to_food_court")
          pushToast("Uptown stop — head into the food court.")
        } else {
          setEveningStep(save, "home_dry_sleep")
          pushToast("Back downtown — walk home to Chinatown.")
        }
        persist()
        sync()
      })
      if (started) {
        ridingBus = hit.leg
        playChime("door")
        const line =
          hit.leg === "north"
            ? "Tap your $2.50 fare and grab a window seat — we'll be up Douglas shortly."
            : "Welcome back aboard — $2.50 fare, heading straight down Douglas."
        run([{ type: "say", speaker: "Denise Okada", text: line }])
        persist()
        sync()
      }
      return
    }
    if (hit.kind === "seat") {
      seatedAt = hit.seat
      walkX = 0
      walkZ = 0
      px = hit.seat.x
      py = hit.seat.y
      pz = hit.seat.z
      yaw = hit.seat.yaw
      cameraYaw = hit.seat.yaw
      if (getEveningStep(save) === "walk_to_food_court" || getEveningStep(save) === "sit_and_eat") {
        setEveningStep(save, "watch_rain")
      }
      playChime("choice")
      persist()
      sync()
      return
    }
    if (hit.kind === "npc") {
      applyNpcTalk(save)
      if (gameMode === "public" && recordNpcMet(publicProgress, hit.npc.id)) {
        playChime("clue")
        pushToast(`Met ${hit.npc.name} · Passport updated`)
        void saveCloudProgress(accountProfile?.userId ?? null, publicProgress)
      }
      if (hit.npc.id === "arjun_gill") {
        freezeInput()
        bubble = {
          kind: "choice",
          speaker: "Arjun Gill",
          text: "Warm broth and a fresh bun just came off the pass. Want something to eat?",
          token: ++token,
          choices: [
            {
              label: `Order warm meal ($${FOOD_COST})`,
              actions: save.money >= FOOD_COST
                ? [
                    { type: "stat", money: -FOOD_COST, energy: 32, mood: 12 },
                    { type: "toast", text: "Warm meal — +Energy, +Mood" },
                    { type: "say", speaker: "Arjun Gill", text: "Here you go — still steaming. Take a window seat and watch the rain." },
                  ]
                : [{ type: "say", speaker: "Arjun Gill", text: `Looks like you're a little short on cash for $${FOOD_COST}, friend — grab a seat anytime.` }],
            },
            {
              label: "Just saying hello",
              actions: [{ type: "say", speaker: "Arjun Gill", text: npcsManager.nextDialogue("arjun_gill")?.text ?? "Good to see you." }],
            },
          ],
        }
        sync()
        return
      }
      if (hit.npc.id === "denise_okada") {
        pluginContext.choose("Denise Okada", "Quiet night on Douglas. Want to run the after-hours express up to Uptown?", [
          { label: "Start Bus Race (Route 30)", onPick: () => launchBusRace() },
          {
            label: "Just say hello",
            onPick: () => {
              const line = npcsManager.nextDialogue("denise_okada")
              if (line) run([{ type: "say", speaker: line.speaker, text: line.text }])
            },
          },
        ])
        return
      }
      const line = npcsManager.nextDialogue(hit.npc.id)
      if (line) run([{ type: "say", speaker: line.speaker, text: line.text }])
      persist()
      sync()
      return
    }
    if (hit.kind === "dog") {
      applyPetDog(save)
      playChime("hearts")
      ui.hearts()
      run(scriptFor("apt_dog"))
      persist()
      sync()
      return
    }
    if (hit.spot.id === "fisgard_pinball") {
      launchPinball()
      return
    }
    if (hit.spot.id === "market_lift") {
      launchHeritageLift()
      return
    }
    if (hit.spot.id === "market_butter") {
      launchButterStacker()
      return
    }
    if (hit.spot.id === "market_trivia") {
      launchTriviaShow()
      return
    }
    if (hit.spot.id === "fantan_mystery") {
      launchMystery()
      return
    }
    if (hit.spot.id === "harbour_ferry_berth") {
      launchSalishCrossing()
      return
    }
    if (hit.spot.id === "douglas_bus_race") {
      launchBusRace()
      return
    }
    if (hit.spot.id === "carillon_tsunami") {
      launchCarillonTsunami()
      return
    }
    if (hit.spot.id === "empress_lava") {
      launchEmpressLava()
      return
    }
    if (hit.spot.id === "blue_bridge_dash") {
      launchBlueBridge()
      return
    }
    if (hit.spot.id === "bus_driver") {
      pluginContext.choose("Denise Okada", "Want to take the 30 double-decker for an after-hours run up Douglas?", [
        { label: "Start Bus Race (Route 30)", onPick: () => launchBusRace() },
        { label: "Just say hello", onPick: () => run(scriptFor(hit.spot.script ?? hit.spot.id)) },
      ])
      return
    }
    if (hit.spot.id === "apt_board") {
      openBoard("quests")
      return
    }
    if (hit.spot.decorative && hit.spot.line) {
      run([{ type: "say", text: hit.spot.line }])
      return
    }
    run(scriptFor(hit.spot.script ?? hit.spot.id))
  }

  function checkSteps(): void {
    if (!save || bubble || screen !== "play") return
    for (const spot of SPOTS) {
      if (!spot.step || !spotVisible(spot, save.activeDay ?? 0, save.flags) || !spotLevelOk(spot.level, py)) continue
      const near = Math.hypot(spot.x - px, spot.z - pz) < spot.radius
      if (near && !inside.has(spot.id)) {
        inside.add(spot.id)
        run(scriptFor(spot.script ?? spot.id))
        return
      }
      if (!near) inside.delete(spot.id)
    }
  }

  function walkHud(current: Save, year: number): WalkHud {
    if (seatedAt) {
      const hour = Math.floor(clock)
      const minute = Math.floor((clock % 1) * 60)
      return {
        place: "Uptown Food Court",
        when: `${current.activeDay ? `Dec ${current.activeDay} · ${weekdayFor(current.activeDay, year)}` : ""} · ${hour}:${minute.toString().padStart(2, "0")}${debug ? ` · ${px.toFixed(0)},${pz.toFixed(0)}` : ""}`,
        prompt: "Hold E to watch the rain · Move to stand",
      }
    }
    const hit = bubble || worldPausedForMinigame ? null : target()
    const prompt = hit
      ? hit.kind === "plugin"
        ? hit.item.label
        : hit.kind === "home_enter" || hit.kind === "home_exit" || hit.kind === "home_interact"
          ? hit.label
          : hit.kind === "home_french_doors"
            ? hit.open
              ? "Press E to close French doors"
              : "Press E to open French doors"
        : hit.kind === "home_sleep"
          ? "Press E to get dry and sleep"
        : hit.kind === "bus"
          ? `Press E to board · 30 ${hit.leg === "north" ? "Uptown" : "Downtown"} ($2.50)`
          : hit.kind === "seat"
            ? "Press E to sit"
            : hit.kind === "npc"
              ? `Press E to talk · ${hit.npc.name}`
              : hit.kind === "dog"
                ? `Press E to pet ${current.dogName}`
                : (minigamePromptForSpot(hit.spot.id) ?? `Look · ${hit.spot.label}`)
      : null
    const hour = Math.floor(clock)
    const minute = Math.floor((clock % 1) * 60)
    const timeStr = `${hour}:${minute.toString().padStart(2, "0")}`
    const dayStr =
      gameMode === "public"
        ? `Public Victoria · ${timeStr}`
        : `${current.activeDay ? `Dec ${current.activeDay} · ${weekdayFor(current.activeDay, year)}` : ""} · ${timeStr}`
    return {
      place: worldAssets.victoriaWorld.isInHomeInterior()
        ? "101-555 Chatham St · Home"
        : isInsideFoodCourt(px, pz)
          ? "Uptown Food Court"
          : zoneAt(px, pz).name,
      when: `${dayStr}${debug ? ` · ${px.toFixed(0)},${pz.toFixed(0)}` : ""}`,
      prompt,
    }
  }

  function view(): View {
    const now = new Date()
    const year = adventYear(now)
    if (!save || screen === "title") {
      return {
        screen: "title",
        hasSave: !!save,
        muted,
        confirmReset,
        storyAllowed: isStoryAllowed(),
        supabaseReady,
        accountEmail: accountProfile?.email ?? null,
        accountGuest: Boolean(accountProfile?.isAnonymous),
        familyAccess: hasFamilyInvite(),
        authNote,
        authBusy,
      }
    }
    if (screen === "calendar") {
      const active = save.activeDay
      const continueLabel =
        active && save.flags[`opened.${active}`]
          ? save.completedDays.includes(active)
            ? `Wander December ${active}`
            : `Continue December ${active}`
          : null
      return {
        screen: "calendar",
        name: displayName(save),
        dog: save.dogName,
        banner: calendarBanner(now, override),
        note,
        reveal: revealOn ? finalReveal : null,
        muted,
        continueLabel,
        birthdayUnlocked: birthdayUnlocked(now, override),
        birthdayAge: birthdayAge(now),
        birthdayDone: birthdayChoice(save, birthdayAge(now)) !== null,
        doors: DAYS.map((day) => {
          const unlocked = isDoorUnlocked(day.id, now, override)
          const done = save!.completedDays.includes(day.id)
          const progress = !!save!.flags[`opened.${day.id}`] && !done
          const state = !unlocked ? "locked" : done ? "done" : progress ? "progress" : day.playable ? "open" : "soon"
          const mark = !unlocked ? "locked" : done ? "lit" : progress ? "here" : isTodayDoor(day.id, now, override) ? "today" : day.playable ? "open" : "soon"
          return { day: day.id, title: day.title, state, today: isTodayDoor(day.id, now, override), mark }
        }),
      }
    }
    if (screen === "hunt") return {
      screen: "hunt", unlocked: huntUnlocked(save.completedDays, now, override.mode === "all" || (override.mode === "day" && override.day >= 25)), stops: HUNT_STOPS,
      visits: save.hunt.visits, readyId: huntReady?.id ?? null, note: huntNote, checking: huntChecking,
      partyCode: partySession?.code ?? null, partyInviteCode, partyInviteUrl: partySession ? shareableInviteUrl(location.href, partySession.code) : null,
      partyState, partyBusy, partyNote,
    }
    if (screen === "birthday") return { screen: "birthday", name: displayName(save), age: birthdayAge(now), choice: birthdayChoice(save, birthdayAge(now)) }
    if (screen === "soon") {
      const def = dayById(soonDay)
      return { screen: "soon", day: soonDay, weekday: weekdayFor(soonDay, year), title: def.title, teaser: def.teaser }
    }
    if (screen === "summary" && summary) {
      const clueId = summary.clueIds[0]
      const found = clueId ? CLUES[clueId] : undefined
      return {
        screen: "summary",
        day: summary.day,
        weekday: weekdayFor(summary.day, year),
        title: summary.title,
        wrap: summary.wrap,
        clue: found ? { title: found.title, text: found.text } : null,
        reveal: summary.day === 24 ? finalReveal : null,
        allowance: summary.allowance,
        jitteryCleared: summary.jitteryCleared,
        energy: save.energy,
        mood: save.mood,
        money: save.money,
      }
    }
    const hud = walkHud(save, year)
    const views = questViews(save)
    return {
      screen: "play",
      ...hud,
      energy: save.energy,
      mood: save.mood,
      money: save.money,
      jittery: isJittery(save),
      lead: ridingBus
        ? `Riding 30 ${ridingBus === "north" ? "Uptown" : "Downtown"} along Douglas`
        : save.activeDay === 1 || save.activeDay === 7
          ? getEveningStepLabel(save)
          : currentLead(save),
      toasts: toasts.map((toast) => toast.text),
      dialogue: bubble
        ? { token: bubble.token, speaker: bubble.speaker, text: bubble.text, choices: bubble.choices?.map((choice) => choice.label), jitter: isJittery(save) }
        : null,
      journalOpen,
      journalTab,
      quests: views.map((quest) => ({
        name: quest.name,
        kind: quest.kind,
        detail: quest.detail,
        done: quest.done,
        objectives: quest.objectives.map((item) => ({ text: item.text, done: item.done })),
      })),
      clues: save.clues.flatMap((id) => {
        const clue = CLUES[id]
        if (!clue) return []
        return [{ title: clue.title, found: clue.found, text: clue.text, journal: fill(clue.journal, save!) }]
      }),
      notes: save.journal.map((entry) => ({ title: entry.title, body: entry.body })),
      muted,
      debug: null,
      tokens: ensureBoard(save).tokens,
      quality,
      fur: furOn,
      raining: rainOn,
      controlFeel,
      boardOpen,
      board: boardOpen && save ? withExport(boardHtml(save, { tab: boardTab, authed: parentAuthed, note: boardNote, reveal, now: new Date() }), exportSave(save)) : null,
      pauseOpen,
      volume: getVolume(),
      coopOpen,
      coopCode: multiplayer.getSession()?.code ?? null,
      coopCount: multiplayer.getPlayerCount(),
      coopPeers: multiplayer.getPeerNames(),
      mode: gameMode,
      publicOnlineCount,
      passportOpen,
      passportTab,
      passportStamps: publicProgress.stamps,
      passportBestScores: publicProgress.bestScores,
      emoteSitting,
    }
  }

  function sync(): void {
    ui.sync(view())
    const slots = save?.posterSlots ?? ["blue", null, null]
    paintPoster(scenery.posters[0], posterColors(slots[0]))
    paintPoster(scenery.posters[1], posterColors(slots[1]))
    paintPoster(scenery.posters[2], posterColors(slots[2]))
    const board = save ? ensureBoard(save) : null
    scenery.decor.lights.visible = !!board?.equippedDecor.includes("lights")
    scenery.decor.fern.visible = !!board?.equippedDecor.includes("fern")
    scenery.decor.rug.visible = !!board?.equippedDecor.includes("rug")
    if (!riggedDog) dog.setAccessory(board?.dogAccessory ?? null)
  }

  const DAY_SKY = new THREE.Color(0xb8c7d4)
  const DUSK_SKY = new THREE.Color(0x6e7d9a)
  const NIGHT_SKY = new THREE.Color(0x111c33)
  const DAY_SUN = new THREE.Color("#f3f5f8")
  const DUSK_SUN = new THREE.Color("#ffb07a")
  const NIGHT_SUN = new THREE.Color("#6e96d8")
  const DAY_HEMI = new THREE.Color("#d2dee8")
  const DUSK_HEMI = new THREE.Color("#ffd0b0")
  const NIGHT_HEMI = new THREE.Color("#2b3f64")
  const skyColor = new THREE.Color(0xb8c7d4)
  const sceneFog = new THREE.FogExp2(0xb8c7d4, 0.0022)
  scene.background = skyColor
  scene.fog = sceneFog
  function isPlayerIndoors(x: number, z: number): boolean {
    if (worldAssets.victoriaWorld.isInHomeInterior()) return true
    if (worldAssets.victoriaWorld.getActiveRoom()) return true
    if (x > 4000 && z > 4000) return true
    if (zoneAt(x, z)?.id === "studio") return true
    if (isInsideFoodCourt(x, z)) return true
    return false
  }
  let lastIndoorsState = false
  function syncSceneFog(): void {
    const indoorsNow = isPlayerIndoors(px, pz)
    const targetFog = indoorsNow ? null : sceneFog
    if (scene.fog !== targetFog) scene.fog = targetFog
    if (indoorsNow !== lastIndoorsState) {
      lastIndoorsState = indoorsNow
      lastClockApplied = -1
    }
  }
  function applyClock(): void {
    syncSceneFog()
    if (Math.abs(clock - lastClockApplied) < 0.03 && Math.abs(rainBlend - lastRainApplied) < 0.01) return
    lastClockApplied = clock
    lastRainApplied = rainBlend
    // Smooth transitions: morning wake (7.6..8.6), afternoon->dusk (16.0..17.5), dusk->night (17.5..19.0).
    let nightWeight = 0
    let duskWeight = 0
    if (clock < 8.4) {
      nightWeight = 1 - smoothstep(clock, 7.6, 8.4)
    } else if (clock > 16.0 && clock <= 17.5) {
      duskWeight = smoothstep(clock, 16.0, 17.5)
    } else if (clock > 17.5) {
      const toNight = smoothstep(clock, 17.5, 19.0)
      duskWeight = 1 - toNight
      nightWeight = toNight
    }
    const dayWeight = Math.max(0, 1 - duskWeight - nightWeight)
    nightW = nightWeight
    duskW = duskWeight
    const wet = rainBlend
    skyColor.setRGB(
      DAY_SKY.r * dayWeight + DUSK_SKY.r * duskWeight + NIGHT_SKY.r * nightWeight,
      DAY_SKY.g * dayWeight + DUSK_SKY.g * duskWeight + NIGHT_SKY.g * nightWeight,
      DAY_SKY.b * dayWeight + DUSK_SKY.b * duskWeight + NIGHT_SKY.b * nightWeight,
    )
    skyColor.lerp(new THREE.Color(0x7d8894), wet * 0.45 * (1 - nightWeight))
    sceneFog.color.copy(skyColor)
    const nearHarbour = pz > 650 || (px < -120 && pz > 200)
    sceneFog.density = lerp(lerp(0.001, 0.0022, Math.max(duskWeight, nightWeight)), 0.0034, wet) + (nearHarbour ? 0.0007 : 0)
    const indoorsNow = isPlayerIndoors(px, pz)
    renderer.toneMappingExposure = indoorsNow
      ? 0.78
      : 0.82 * dayWeight + 0.96 * duskWeight + 1.1 * nightWeight
    sun.intensity = (1.05 * dayWeight + 0.62 * duskWeight + 0.26 * nightWeight) * (1 - 0.45 * wet)
    sun.color.setRGB(
      DAY_SUN.r * dayWeight + DUSK_SUN.r * duskWeight + NIGHT_SUN.r * nightWeight,
      DAY_SUN.g * dayWeight + DUSK_SUN.g * duskWeight + NIGHT_SUN.g * nightWeight,
      DAY_SUN.b * dayWeight + DUSK_SUN.b * duskWeight + NIGHT_SUN.b * nightWeight,
    )
    hemi.intensity = 1.05 * dayWeight + 0.72 * duskWeight + 0.58 * nightWeight
    hemi.color.setRGB(
      DAY_HEMI.r * dayWeight + DUSK_HEMI.r * duskWeight + NIGHT_HEMI.r * nightWeight,
      DAY_HEMI.g * dayWeight + DUSK_HEMI.g * duskWeight + NIGHT_HEMI.g * nightWeight,
      DAY_HEMI.b * dayWeight + DUSK_HEMI.b * duskWeight + NIGHT_HEMI.b * nightWeight,
    )
    const lampMat = scenery.lamps.material as THREE.MeshBasicMaterial
    lampMat.color.set(nightWeight > 0.35 || duskWeight > 0.35 ? "#ffb15a" : "#ffe1b0")
    const warmGlow = Math.max(nightWeight, duskWeight * 0.85)
    // Night: dim cool-blue IBL so right-hand buildings still read as dark-blue masonry, not pitch black.
    scene.environmentIntensity = indoorsNow
      ? 0.32
      : (quality === "low" ? 0.34 : 1.2 * dayWeight + 0.72 * duskWeight + 0.34 * nightWeight) * (1 - 0.2 * wet)
    const winGlow = smoothstep(nightWeight + duskWeight * 0.45, 0.12, 0.88)
    for (const win of scenery.windows) {
      win.emissiveIntensity = lerp(0.04, 1.3, winGlow)
    }
    for (const signMat of scenery.signs) {
      signMat.emissiveIntensity = lerp(0.04, 1.55, warmGlow)
    }
    if (bloom) {
      bloom.strength = indoorsNow ? 0.03 : (quality === "high" ? 0.08 : 0.05) * dayWeight + warmGlow * 0.24
      bloom.threshold = indoorsNow ? 1.05 : lerp(0.95, 0.88, warmGlow)
    }
    const haloOpacity = quality === "low" ? 0 : lerp(0.08, 0.72, warmGlow)
    for (const halo of scenery.halos) {
      halo.visible = haloOpacity > 0.02
      halo.material.opacity = haloOpacity
    }
    ;(scenery.sky.uniforms.uTop.value as THREE.Color).setRGB(
      0.52 * dayWeight + 0.36 * duskWeight + 0.05 * nightWeight,
      0.61 * dayWeight + 0.32 * duskWeight + 0.09 * nightWeight,
      0.70 * dayWeight + 0.44 * duskWeight + 0.18 * nightWeight,
    )
    ;(scenery.sky.uniforms.uHorizon.value as THREE.Color).copy(skyColor)
    ;(scenery.sky.uniforms.uSunColor.value as THREE.Color).copy(sun.color)
    if (!phone && quality !== "low" && (!Number.isFinite(lastEnvClock) || Math.abs(clock - lastEnvClock) >= 0.35)) {
      lastEnvClock = clock
      skyEnvTarget = buildSkyPmrem(renderer, scenery.sky, skyEnvTarget)
      scene.environment = skyEnvTarget.texture
    }
  }

  let last = performance.now()
  let lastWalkHud = 0
  let lastHudKey = ""
  let avgFrameMs = 16.7
  let shadowX = Number.NaN
  let shadowZ = Number.NaN
  let shadowRefreshes = 0
  let lastShadowAt = 0
  let lastAppliedWetness = -1
  function frame(now: number): void {
    if (worldPausedForMinigame) {
      requestAnimationFrame(frame)
      return
    }
    const frameSeconds = (now - last) / 1000
    const dt = Math.min(0.05, frameSeconds)
    last = now
    if (screen === "play" && save) {
      const locked = bubble !== null || journalOpen || boardOpen || pauseOpen || passportOpen || characterCreator !== null
      if (adaptivePixels.observe(frameSeconds, !locked && !document.hidden, quality)) layout()
      let fwd = 0
      let strafe = 0
      if (!locked) {
        if (keys.has("w") || keys.has("arrowup")) fwd += 1
        if (keys.has("s") || keys.has("arrowdown")) fwd -= 1
        if (keys.has("d") || keys.has("arrowright")) strafe += 1
        if (keys.has("a") || keys.has("arrowleft")) strafe -= 1
        fwd += -joyY
        strafe += joyX
      }
      const inputLength = Math.hypot(fwd, strafe)
      const feel = CONTROL_FEELS[controlFeel]
      const tired = save.energy < 20
      if (tired && !tiredNoted) {
        tiredNoted = true
        pushToast("Getting tired — tea, cocoa, or bed?")
      } else if (!tired) {
        tiredNoted = false
      }
      const speedScale = tired ? 0.86 : 1
      let targetX = 0
      let targetZ = 0
      const activeSpeed = (shiftHeld ? RUN_SPEED : feel.speed) * speedScale
      if (movementStrength(inputLength) > 0) {
        if (emoteSitting) {
          emoteSitting = false
          sync()
        }
        const strength = movementStrength(inputLength)
        fwd /= inputLength
        strafe /= inputLength
        const corridorInput = scaleCorridorInput(fwd, strafe, smoothTightness, shiftHeld)
        const { lookX, lookZ, rightX, rightZ } = cameraAxes(cameraYaw + Math.PI + camExtra)
        targetX = (lookX * corridorInput.fwd + rightX * corridorInput.strafe) * activeSpeed * corridorInput.speedScale * strength
        targetZ = (lookZ * corridorInput.fwd + rightZ * corridorInput.strafe) * activeSpeed * corridorInput.speedScale * strength
      }
      const rate = targetX || targetZ ? feel.acceleration : feel.braking
      walkX = easeVelocity(walkX, targetX, dt, rate)
      walkZ = easeVelocity(walkZ, targetZ, dt, rate)
      if (seatedAt && !watchingRain && (Math.abs(fwd) > 0.1 || Math.abs(strafe) > 0.1)) {
        seatedAt = null
        py = 0
      }
      if (locked || ridingBus || seatedAt || watchingRain || pluginLocked || !!closeMinigame || loadingMinigame) { walkX = 0; walkZ = 0 }
      worldAssets.updateBus(dt)
      const streetLifeOn = outdoorStreetLifeActive({
        inHomeInterior: worldAssets.victoriaWorld.isInHomeInterior(),
        inActiveRoom: !!worldAssets.victoriaWorld.getActiveRoom(),
        indoors: isPlayerIndoors(px, pz),
        ridingBus: !!ridingBus,
        insideBus: insideBusPack(px, pz),
      })
      streetTraffic.setHidden(!streetLifeOn)
      streetLife.setHidden(!streetLifeOn)
      if (streetLifeOn) {
        const staticBlocked = (x: number, z: number, r: number) => worldAssets.victoriaWorld.buildingBlocked(x, z, r)
        streetTraffic.update(dt, px, pz, nightW, duskW, staticBlocked)
        streetLife.update(dt, px, pz, nightW, duskW, rainBlend, {
          obstacleBlocked: staticBlocked,
          vehicleBlocked: (x, z, r) => streetTraffic.blocked(x, z, r),
        })
        if (!ridingBus && !seatedAt && !watchingRain && !pluginSeated) {
          const out = streetTraffic.pushOut(px, pz, RADIUS)
          if (out) {
            const resolved = worldAssets.victoriaWorld.slide(px, pz, out.x - px, out.z - pz, RADIUS, py)
            px = resolved.x
            pz = resolved.z
            py = resolved.y
          }
        }
      }
      worldAssets.getStreetProps()?.update(now, camera.position.x, camera.position.y, camera.position.z, px, pz, yaw, quality, nightW, duskW)
      worldAssets.getDragonAlley()?.update(now * 0.001, px, pz, nightW, save.flags, () => {
        lastClockApplied = Number.NaN
        applyClock()
      })
      const activeBatchARoom = worldAssets
        .getInteriorsARooms()
        .find((r) => r === worldAssets.victoriaWorld.getActiveRoom())
      if (activeBatchARoom) {
        activeBatchARoom.setActiveDay(save.activeDay ?? null)
        activeBatchARoom.update(now * 0.001, save.activeDay ?? null, save.flags, 1 - Math.max(nightW, duskW * 0.65))
      }
      const activeBatchBRoom = worldAssets
        .getInteriorsBRooms()
        .find((r) => r === worldAssets.victoriaWorld.getActiveRoom())
      if (activeBatchBRoom) {
        activeBatchBRoom.applyStory({ activeDay: save.activeDay ?? null, flags: save.flags, outfits: save.outfits })
        activeBatchBRoom.setDaylight(0.12 + (1.0 - 0.12) * Math.max(0, Math.min(1, 1 - Math.max(nightW, duskW * 0.72))))
      }
      const activeRoom = worldAssets.victoriaWorld.getActiveRoom() as { map?: string } | null
      npcsManager.syncStoryPresence(save.activeDay ?? 0, save.flags, {
        inHome: worldAssets.victoriaWorld.isInHomeInterior(),
        activeRoom: activeRoom?.map ?? (zoneAt(px, pz).id === "bus" ? "bus" : null),
      })
      npcsManager.update(dt, px, py, pz, camera.position.x, camera.position.z)
      for (const hook of frameHooks) hook(dt, now)
      let moved = 0
      let dogMoved = 0
      if (seatedAt) {
        px = seatedAt.x
        py = seatedAt.y
        pz = seatedAt.z
        yaw = seatedAt.yaw
        hero.group.position.set(px, py, pz)
        hero.group.rotation.y = yaw
        if (riggedHero) riggedHero.updateMotion(0, true, dt)
        // Biscuit sits/lies at her feet while she sits
        const fX = Math.sin(yaw)
        const fZ = Math.cos(yaw)
        const rX = -fZ
        const rZ = fX
        const feetX = px + rX * 0.55 + fX * 0.35
        const feetZ = pz + rZ * 0.55 + fZ * 0.35
        const sp = stepSpring2D(dogX, dogZ, dogVx, dogVz, feetX, feetZ, 8.5, dt)
        const slid = worldAssets.victoriaWorld.slide(dogX, dogZ, sp.x - dogX, sp.z - dogZ, 0.24)
        dogMoved = Math.hypot(slid.x - dogX, slid.z - dogZ)
        dogX = slid.x
        dogY = slid.y
        dogZ = slid.z
        dogVx = sp.vx
        dogVz = sp.vz
        dogYaw += Math.atan2(Math.sin(yaw - dogYaw), Math.cos(yaw - dogYaw)) * (1 - Math.exp(-dt * 8))
        dog.group.position.set(dogX, dogY, dogZ)
        dog.group.rotation.y = dogYaw
        const dogSpeedMps = dt > 0 ? dogMoved / dt : 0
        if (riggedDog) riggedDog.updateMotion(dogSpeedMps, dt, furOn && camera.position.distanceTo(dog.group.position) <= 8, true)
      } else if (ridingBus) {
        const seat = worldAssets.getBusSeatPose()
        if (seat) {
          px = seat.heroPos.x
          py = seat.heroPos.y
          pz = seat.heroPos.z
          yaw = seat.yaw
          cameraYaw = seat.yaw
          dogX = seat.dogPos.x
          dogY = seat.dogPos.y
          dogZ = seat.dogPos.z
          dogYaw = seat.yaw
          hero.group.position.set(px, py - (riggedHero ? 0.34 : 0), pz)
          hero.group.rotation.y = yaw
          dog.group.position.set(dogX, dogY, dogZ)
          dog.group.rotation.y = dogYaw
          if (riggedHero) riggedHero.updateMotion(0, true, dt)
          if (riggedDog) riggedDog.updateMotion(0, dt, furOn && camera.position.distanceTo(dog.group.position) <= 8, true)
        }
      } else {
        const next = worldAssets.victoriaWorld.slide(px, pz, walkX * dt, walkZ * dt, RADIUS, py)
        moved = Math.hypot(next.x - px, next.z - pz)
        if (moved > 0.0001) {
          yaw = Math.atan2(next.x - px, next.z - pz)
          px = next.x
          pz = next.z
        }
        py = next.y
        const moving = moved > 0.0001
        const currentZone = zoneAt(px, pz)
        if (currentZone.id !== lastZoneId) {
          lastZoneId = currentZone.id
          setTune(currentZone.music)
        }
        if (!dragging && now > dragUntil) camExtra *= Math.exp(-dt * feel.recenter)
        const yawDelta = Math.atan2(Math.sin(yaw - cameraYaw), Math.cos(yaw - cameraYaw))
        if (shouldFollowCamera(fwd, strafe, moving, dragging || now <= dragUntil, camExtra)) {
          cameraYaw += yawDelta * (1 - Math.exp(-dt * feel.follow))
        }
        hero.group.position.set(px, py - (emoteSitting && riggedHero ? 0.34 : 0), pz)
        hero.group.rotation.y = yaw
        if (shotParam === "bus_cab") {
          hero.group.visible = false
          dog.group.visible = false
        }
        if (debug) {
          canvas.dataset.pos = `${px.toFixed(2)},${pz.toFixed(2)}`
          canvas.dataset.py = py.toFixed(2)
          canvas.dataset.inHome = worldAssets.victoriaWorld.isInHomeInterior() ? "1" : "0"
          ;(window as unknown as { __held?: string }).__held = [...keys].join(",")
        }
        const heroSpeedMps = dt > 0 ? moved / dt : 0
        if (!riggedHero) hero.tick(moving, dt)
        if (riggedHero) {
          const atFoodSeat = emoteSitting || pluginSeated || (Math.hypot(px - 66, pz - 66) < 2.4 && heroSpeedMps < 0.12)
          riggedHero.updateMotion(heroSpeedMps, atFoodSeat, dt)
        }
        const heel = computeHeelTarget(px, pz, yaw, (x, z, r) => worldAssets.victoriaWorld.blocked(x, z, r, dogY))
        if (Math.hypot(heel.x - dogX, heel.z - dogZ) > 18) {
          dogX = heel.x
          dogZ = heel.z
          dogVx = 0
          dogVz = 0
        }
        const sp = stepSpring2D(dogX, dogZ, dogVx, dogVz, heel.x, heel.z, 9.5, dt)
        const slid = worldAssets.victoriaWorld.slide(dogX, dogZ, sp.x - dogX, sp.z - dogZ, 0.24, dogY)
        // Prevent overlapping the hero
        const sepX = slid.x - px
        const sepZ = slid.z - pz
        const sepDist = Math.hypot(sepX, sepZ)
        if (sepDist < 0.55 && sepDist > 0.001) {
          const push = (0.55 - sepDist) / sepDist
          const nudged = worldAssets.victoriaWorld.slide(slid.x, slid.z, sepX * push, sepZ * push, 0.24, dogY)
          slid.x = nudged.x
          slid.y = nudged.y
          slid.z = nudged.z
        }
        dogMoved = Math.hypot(slid.x - dogX, slid.z - dogZ)
        dogX = slid.x
        dogY = slid.y
        dogZ = slid.z
        dogVx = sp.vx
        dogVz = sp.vz
        const dogSpeedMps = dt > 0 ? dogMoved / dt : 0
        const desiredYaw = dogSpeedMps > 0.35 ? Math.atan2(slid.x - (dogX - (slid.x - dogX)), slid.z - (dogZ - (slid.z - dogZ))) : yaw
        const yawTarget = dogSpeedMps > 0.35 ? Math.atan2(dogVx, dogVz) : yaw
        void desiredYaw
        const yawDiff = Math.atan2(Math.sin(yawTarget - dogYaw), Math.cos(yawTarget - dogYaw))
        dogYaw += yawDiff * (1 - Math.exp(-dt * 10))
        dog.group.position.set(dogX, dogY, dogZ)
        dog.group.rotation.y = dogYaw
        if (riggedDog) {
          const showFur = furOn && camera.position.distanceTo(dog.group.position) <= 8
          riggedDog.updateMotion(dogSpeedMps, dt, showFur, !!pluginSeated)
        } else {
          dog.tick(dogMoved > 0.0005, save.mood >= 85 ? dt * 1.25 : dt)
        }
      }
      if (getEveningStep(save) === "leave_home" && Math.hypot(px - 219.51, pz - 173.5) < 22) {
        setEveningStep(save, "catch_bus_north")
      }
      if (getEveningStep(save) === "walk_to_food_court" && isInsideFoodCourt(px, pz)) {
        setEveningStep(save, "sit_and_eat")
      }
      const mpMap = worldAssets.victoriaWorld.isInHomeInterior()
        ? "home"
        : ((worldAssets.victoriaWorld.getActiveRoom() as { map?: string } | null)?.map ??
          (zoneAt(px, pz)?.id === "studio" ? "studio" : "victoria"))
      const activeSel = savedCharacter ?? defaultCharacterSelection(activePlayerName())
      multiplayer.update(
        dt,
        now,
        {
          x: px,
          y: py,
          z: pz,
          yaw,
          speed: dt > 0 ? moved / dt : 0,
          atSeat: !!seatedAt || !!ridingBus || !!pluginSeated || emoteSitting,
          map: mpMap,
          outfit: save?.outfit ?? "casual",
          name: activeSel.name,
          avatar: {
            kind: activeSel.kind,
            presetId: activeSel.presetId,
            baseModelId: activeSel.baseModelId,
            scarfColour: activeSel.scarfColour,
          },
        },
        watchingRain,
      )
      if (gameMode === "public") {
        if (!worldAssets.victoriaWorld.isInHomeInterior() && !worldAssets.victoriaWorld.getActiveRoom()) {
          const lm = checkNearbyLandmark(publicProgress, px, pz)
          if (lm) {
            playChime("quest")
            pushToast(`Landmark stamped: ${lm.title}`)
            void saveCloudProgress(accountProfile?.userId ?? null, publicProgress)
          }
        }
        publicPlayers.switchMap(mpMap, activeSel)
        publicPlayers.update(
          dt,
          now,
          {
            x: px,
            y: py,
            z: pz,
            yaw,
            vx: walkX,
            vz: walkZ,
            speed: dt > 0 ? moved / dt : 0,
            atSeat: !!seatedAt || !!ridingBus || !!pluginSeated || emoteSitting,
            map: mpMap,
          },
          watchingRain || multiplayer.isConnected(),
        )
        if (now - lastPublicProgressSaveMs >= 10000) {
          lastPublicProgressSaveMs = now
          publicProgress.lastMap = mpMap
          publicProgress.lastX = Math.round(px * 100) / 100
          publicProgress.lastY = Math.round(py * 100) / 100
          publicProgress.lastZ = Math.round(pz * 100) / 100
          publicProgress.lastYaw = Math.round(yaw * 100) / 100
          void saveCloudProgress(accountProfile?.userId ?? null, publicProgress)
        }
      }
      comms?.updateProximity({ x: px, y: py, z: pz }, multiplayer.getPeerPositions())
      commsUi?.setVisible(!worldPausedForMinigame && !watchingRain && !bubble && screen === "play")
      const inFoodCourt = isInsideFoodCourt(px, pz)
      const statTick = tickEveningStats(save, {
        dt,
        walking: moved > 0.0001,
        running: shiftHeld && moved > 0.0001,
        speedMps: dt > 0 ? moved / dt : 0,
        raining: rainOn,
        sheltered: !!ridingBus || inFoodCourt || !!worldAssets.victoriaWorld.getActiveRoom(),
        seated: !!ridingBus || !!seatedAt,
        watchingRain,
      })
      if (watchingRain) {
        watchRainElapsed += dt
        if (watchRainElapsed >= 60) endRainWatch()
      }
      if (statTick.lowEnergyHint && !lowEnergyHintShown) {
        lowEnergyHintShown = true
        pushToast("Getting tired — grab a bite or head home soon.")
      }
      const ghostSpot = SPOTS.find((spot) => spot.id === "pace_ghost")
      const ghostOn = !!ghostSpot && spotVisible(ghostSpot, save.activeDay ?? 0, save.flags)
      const ghostFading = ghostFade > 0.02 && ghostFade < 1
      ghost.visible = (ghostOn || ghostFading) && ghostFade > 0.02
      if (ghostSpot) ghost.position.set(ghostSpot.x, Math.sin(now / 650) * 0.06, ghostSpot.z)
      if (ghostFade < 1) ghostFade = Math.max(0, ghostFade - dt * 0.45)
      ghost.traverse((obj) => {
        const mesh = obj as THREE.Mesh
        if (mesh.material && "opacity" in mesh.material) mesh.material.opacity = ghostFade * 0.6
      })
      const inHome = worldAssets.victoriaWorld.isInHomeInterior()
      if (inHome) {
        worldAssets.getHomeInterior()?.updateDoors(dt, now)
      }
      if (!pauseOpen) {
        clock += dt * 0.003
        if (clock > 21.5) clock = 7.6
      }
      applyClock()
      minigameSigns.update(now, nightW)
      if (cameraOverride) {
        cameraOverride(dt, camera, cameraLook)
        camera.lookAt(cameraLook.x, cameraLook.y, cameraLook.z)
      } else if (watchingRain && seatedAt) {
        const drift = Math.min(1, watchRainElapsed / 14)
        const sway = Math.sin(watchRainElapsed * 0.16) * 0.25
        const winDest = new THREE.Vector3(
          lerp(seatedAt.x + 0.65, seatedAt.windowLookPos[0] + 0.35 + sway, drift * 0.5),
          lerp(1.72, 1.92, drift),
          lerp(seatedAt.z + 0.35, seatedAt.z + 1.55, drift),
        )
        camera.position.lerp(winDest, 1 - Math.exp(-dt * 1.4))
        cameraLook.lerp(
          new THREE.Vector3(seatedAt.windowLookPos[0] + sway * 0.6, seatedAt.windowLookPos[1], seatedAt.windowLookPos[2]),
          1 - Math.exp(-dt * 1.4),
        )
        camera.lookAt(cameraLook.x, cameraLook.y, cameraLook.z)
      } else if (ridingBus) {
        const seat = worldAssets.getBusSeatPose()
        if (seat) {
          camera.position.lerp(seat.camPos, 1 - Math.exp(-dt * 8))
          cameraLook.lerp(seat.camLook, 1 - Math.exp(-dt * 8))
          camera.lookAt(cameraLook.x, cameraLook.y, cameraLook.z)
        }
      } else {
        const cameraObstructed = (x: number, z: number, r: number, y: number) =>
          worldAssets.victoriaWorld.blocked(x, z, r, y, false)
        const baseCamDist = zoneAt(px, pz)?.id === "studio" ? Math.min(camDist, 1.45) : camDist
        const effectiveCamDist = computeCorridorCamLimit(baseCamDist, smoothTightness)
        let camA = cameraYaw + Math.PI + camExtra
        let safe = probeCameraDistance(px, py, pz, camA, effectiveCamDist, cameraObstructed)
        const rawTightness = computeCameraTightness(px, py, pz, yaw, safe, cameraObstructed)
        smoothTightness = lerp(smoothTightness, rawTightness, 1 - Math.exp(-dt * 8))
        const walkingBack = fwd < -0.25 && Math.abs(strafe) < 0.3
        if (moved > 0.001 && smoothTightness > 0.25 && !dragging && now > dragUntil && !walkingBack) {
          const inputSpeed = Math.hypot(walkX, walkZ)
          const inputYaw = inputSpeed > 0.05 ? Math.atan2(walkX, walkZ) : cameraYaw
          const refYaw = fwd > 0.2 ? inputYaw : cameraYaw
          const corridor = findCorridorHeading(px, py, pz, refYaw, cameraObstructed)
          const targetYaw = corridor ? corridor.yaw : (fwd > 0.25 ? inputYaw : cameraYaw)
          const delta = shortestAngleDelta(cameraYaw, targetYaw)
          if (Math.abs(delta) < Math.PI * 0.65) {
            const alignEase = 1 - Math.exp(-dt * 3.4 * smoothTightness)
            cameraYaw += delta * alignEase
            camExtra = lerp(camExtra, 0, alignEase)
            camA = cameraYaw + Math.PI + camExtra
            safe = probeCameraDistance(px, py, pz, camA, effectiveCamDist, cameraObstructed)
          }
        }
        const distEase = safe < currentCamDist ? 1 - Math.exp(-dt * 18) : 1 - Math.exp(-dt * 4.5)
        currentCamDist = lerp(currentCamDist, safe, distEase)
        const pose = computeFollowCameraPose(py, currentCamDist, smoothTightness, shotParam === "harbour" || (!!shotParam && shotParam.startsWith("street_")))
        const shoulder = computeTightCameraShoulderOffset(px, py, pz, camA, currentCamDist, smoothTightness, cameraObstructed)
        const dest = new THREE.Vector3(
          px + Math.sin(camA) * currentCamDist + shoulder.offsetX,
          pose.cameraHeight + shoulder.extraHeight,
          pz + Math.cos(camA) * currentCamDist + shoulder.offsetZ,
        )
        const faceX = Math.sin(cameraYaw)
        const faceZ = Math.cos(cameraYaw)
        const isEmpressFrontShot = shotParam === "empress" || shotParam === "empress_dusk"
        const isEmpressHarbourShot = shotParam === "empress_harbour" || shotParam === "empress_harbour_dusk"
        if (isEmpressFrontShot || isEmpressHarbourShot) {
          const sx = isEmpressFrontShot ? -119.0 : -184.0
          const sy = isEmpressFrontShot ? 10.5 : 14.0
          const sz = isEmpressFrontShot ? 846.0 : 816.0
          const tx = isEmpressFrontShot ? -48.0 : -36.0
          const ty = isEmpressFrontShot ? 17.5 : 15.5
          const tz = isEmpressFrontShot ? 857.5 : 838.0
          camera.position.set(sx, sy, sz)
          cameraLook.set(tx, ty, tz)
          camera.lookAt(cameraLook.x, cameraLook.y, cameraLook.z)
        } else {
          const posEase = safe < currentCamDist ? 1 - Math.exp(-dt * 18) : 1 - Math.exp(-dt * 10)
          camera.position.lerp(dest, posEase)
          const lookEase = 1 - Math.exp(-dt * 12)
          cameraLook.set(
            lerp(cameraLook.x, px + faceX * pose.lookDistance + shoulder.offsetX * 0.65, lookEase),
            lerp(cameraLook.y, pose.lookHeight + shoulder.extraHeight * 0.5, lookEase),
            lerp(cameraLook.z, pz + faceZ * pose.lookDistance + shoulder.offsetZ * 0.65, lookEase),
          )
          camera.lookAt(cameraLook.x, cameraLook.y, cameraLook.z)
        }
      }
      if (
        quality !== "low" &&
        (Math.hypot(px - shadowX, pz - shadowZ) > 1.5 || now - lastShadowAt >= 150 || !Number.isFinite(shadowX))
      ) {
        shadowX = px
        shadowZ = pz
        lastShadowAt = now
        sun.position.set(px + 22, 18, pz + 14)
        sun.target.position.set(px, 0, pz)
        sun.target.updateMatrixWorld()
        sun.shadow.needsUpdate = true
        shadowRefreshes++
      }
      heroBlob.position.set(px, py + 0.056, pz)
      dogBlob.position.set(dogX, dogY + 0.056, dogZ)
      const warmGlow = Math.max(nightW, duskW * 0.85)
      if (now >= lampAssignAt) {
        lampAssignAt = now + 250
        const nearestLamps = lampGlows
          .map((g) => ({ g, d: (g.x - px) * (g.x - px) + (g.z - pz) * (g.z - pz) }))
          .sort((a, b) => a.d - b.d)
        lanterns.forEach((light, index) => {
          const pick = nearestLamps[index]
          const on = index < lampBudget && warmGlow > 0.04 && !!pick && pick.d < 900
          if (light.visible !== on) light.visible = on
          if (pick) light.position.set(pick.g.x, pick.g.y - 0.1, pick.g.z)
        })
        const nearestAwnings = awningGlows
          .map((g) => ({ g, d: (g.x - px) * (g.x - px) + (g.z - pz) * (g.z - pz) }))
          .sort((a, b) => a.d - b.d)
        awningSpots.forEach((spot, index) => {
          const pick = nearestAwnings[index]
          const on = quality !== "low" && warmGlow > 0.04 && !!pick && pick.d < 900
          if (spot.visible !== on) spot.visible = on
          if (pick) {
            spot.position.set(pick.g.x, pick.g.y, pick.g.z)
            spot.target.position.set(pick.g.x, 0, pick.g.z + 0.45)
            spot.target.updateMatrixWorld()
          }
        })
      }
      const lanternBoost = inHome ? 2.1 : 6.5
      for (const light of lanterns) light.intensity = light.visible ? lanternBoost * warmGlow : 0
      for (const spot of awningSpots) spot.intensity = spot.visible ? 10.5 * warmGlow : 0
      if (nightW > 0.01 || duskW > 0.01) {
        rimLight.position.set(px - 2.2, 4.4, pz + 3.2)
        rimLight.target.position.set(px, 1.2, pz)
        rimLight.target.updateMatrixWorld()
        rimLight.intensity = 0.62 * nightW + 0.25 * duskW
      } else if (rimLight.intensity !== 0) {
        rimLight.intensity = 0
      }
      rainBlend = smoothMotion(rainBlend, watchingRain || pluginRainBoost ? 1 : rainOn ? 1 : 0, dt, watchingRain || pluginRainBoost ? 0.6 : 1.1)
      globalWetness = Math.max(0, Math.min(1, globalWetness + ((rainOn || watchingRain) ? 0.14 : -0.04) * dt))
      const effectiveWetness = quality === "low" ? 0 : globalWetness
      if (effectiveWetness !== lastAppliedWetness) {
        lastAppliedWetness = effectiveWetness
        for (const entry of worldAssets.wetGroundEntries) {
          entry.uniform.value = effectiveWetness
          entry.mat.envMapIntensity = lerp(0.7, 1.85, effectiveWetness)
        }
      }
      wetStreaks.update(px, pz, camera.position.x, camera.position.z, effectiveWetness, Math.max(nightW, duskW * 0.85), lampGlows, quality !== "low")
      const indoors = inHome || isInsideFoodCourt(px, pz) || !!worldAssets.victoriaWorld.getActiveRoom()
      updateAmbience({
        rainStrength: rainBlend,
        indoors,
        ridingBus: !!ridingBus,
        watchingRain,
      })
      updateSpatialAudio(px, pz, now * 0.001, indoors)
      const inCourtyardView = worldAssets.victoriaWorld.isInHomeInterior() && px > -23.8 && py < 2.2
      const drizzle = rainBlend > 0.02 && (!indoors || watchingRain) && (!worldAssets.victoriaWorld.isInHomeInterior() || inCourtyardView)
      rain.visible = drizzle
      rainMat.size = watchingRain ? 0.22 : 0.09
      rainMat.opacity = (watchingRain ? 0.92 : 0.65) * rainBlend
      const rainCenterX = worldAssets.victoriaWorld.isInHomeInterior() ? -20.0 : watchingRain && seatedAt ? seatedAt.windowLookPos[0] : px
      const rainCenterZ = worldAssets.victoriaWorld.isInHomeInterior() ? -171.1 : watchingRain && seatedAt ? seatedAt.windowLookPos[2] : pz
      const nearNightLamp =
        nightW > 0.2 &&
        lampGlows.some((g) => (g.x - rainCenterX) * (g.x - rainCenterX) + (g.z - rainCenterZ) * (g.z - rainCenterZ) < 196)
      ;(rainMat as unknown as { color: THREE.Color }).color.set(nearNightLamp ? "#ffe2b4" : "#e6f0fa")
      rainSplashes.update(dt, camera.position.x, camera.position.z, drizzle && quality !== "low" && !worldAssets.victoriaWorld.isInHomeInterior(), rainBlend)
      const wetAmt = quality === "low" ? rainBlend * 0.6 : rainBlend
      for (const mesh of scenery.wet) {
        const mat = mesh.material as THREE.MeshStandardMaterial
        if (!mesh.userData.dryColor) mesh.userData.dryColor = mat.color.clone()
        mat.color.copy(mesh.userData.dryColor as THREE.Color).multiplyScalar(1 - 0.34 * wetAmt)
        mat.roughness = lerp(0.58, 0.22, wetAmt)
        mat.metalness = lerp(0.05, 0.14, wetAmt)
        mat.envMapIntensity = lerp(1.3, 1.85, wetAmt)
        if (mat.normalMap) {
          const nScale = mesh.userData.wet === "pavement" ? lerp(0.95, 0.3, Math.max(nightW, wetAmt * 0.7)) : 0.95
          mat.normalScale.set(nScale, nScale)
        }
      }
      scenery.puddleMat.opacity = 0.82 * rainBlend
      scenery.puddleMat.visible = rainBlend > 0.01
      scenery.sky.uniforms.uTime.value = now * 0.001
      if (scenery.water.material instanceof THREE.ShaderMaterial) {
        scenery.water.material.uniforms.uTime.value = now * 0.001
        ;(scenery.water.material.uniforms.uSkyColor.value as THREE.Color).copy(skyColor)
      }
      if (drizzle) {
        if (worldAssets.victoriaWorld.isInHomeInterior()) {
          rain.scale.set(0.09, 1, 0.16)
          rain.position.set(-20.0, 0, -171.1)
        } else {
          rain.scale.set(1, 1, 1)
          rain.position.set(watchingRain && seatedAt ? seatedAt.windowLookPos[0] : px, 0, watchingRain && seatedAt ? seatedAt.windowLookPos[2] : pz)
        }
        const arr = rainGeo.attributes.position as THREE.BufferAttribute
        for (let i = 0; i < rainCount; i++) {
          let y = arr.getY(i) - dt * 11
          if (y < 0) y = 12
          arr.setY(i, y)
        }
        arr.needsUpdate = true
      }
      checkSteps()
      if (screen === "play" && save && now - lastWalkHud >= 160) {
        lastWalkHud = now
        const nextHud = walkHud(save, adventYear(new Date()))
        const hudKey = `${nextHud.place}|${nextHud.when}|${nextHud.prompt ?? ""}`
        if (hudKey !== lastHudKey) {
          lastHudKey = hudKey
          ui.walk(nextHud)
        }
      }
      const before = toasts.length
      toasts = toasts.filter((toast) => toast.until > now)
      if (toasts.length !== before) sync()
      if (quality !== "low") ensureComposer().render()
      else renderer.render(scene, camera)
      const ms = Math.max(1, frameSeconds * 1000)
      avgFrameMs = avgFrameMs * 0.9 + ms * 0.1
      if (!fpsOverlay.hidden) {
        fpsOverlay.textContent = `${Math.round(1000 / avgFrameMs)} fps · ${avgFrameMs.toFixed(1)} ms`
      }
      if (debug) {
        canvas.dataset.fps = String(Math.round(1000 / avgFrameMs))
        canvas.dataset.frameMs = avgFrameMs.toFixed(1)
        canvas.dataset.drawCalls = String(renderer.info.render.calls)
        canvas.dataset.shadowRefreshes = String(shadowRefreshes)
        canvas.dataset.cameraDistance = camDist.toFixed(1)
      }
    }
    requestAnimationFrame(frame)
  }

  const stick = root.querySelector<HTMLElement>("#stick")
  const nub = root.querySelector<HTMLElement>("#nub")
  if (stick && nub) {
    const moveStick = (event: PointerEvent) => {
      const rect = stick.getBoundingClientRect()
      const x = (event.clientX - rect.left) / rect.width - 0.5
      const y = (event.clientY - rect.top) / rect.height - 0.5
      const len = Math.hypot(x, y)
      const scale = len > 0.42 ? 0.42 / len : 1
      joyX = (x * scale) / 0.42
      joyY = (y * scale) / 0.42
      nub.style.transform = `translate(${x * scale * rect.width}px, ${y * scale * rect.height}px)`
    }
    stick.addEventListener("pointerdown", (event) => {
      event.preventDefault()
      stick.setPointerCapture(event.pointerId)
      moveStick(event)
    }, { passive: false })
    stick.addEventListener("pointermove", (event) => {
      if (!stick.hasPointerCapture(event.pointerId)) return
      event.preventDefault()
      moveStick(event)
    }, { passive: false })
    const end = () => {
      joyX = 0
      joyY = 0
      nub.style.transform = "translate(0,0)"
    }
    stick.addEventListener("pointerup", end)
    stick.addEventListener("pointercancel", end)
  }

  canvas.addEventListener("pointerdown", (event) => {
    if ((event.target as HTMLElement).closest("#stick, .look, .dialogue, .journal, .hud, .board-panel")) return
    focusGame()
    dragging = true
    dragPointerX = event.clientX
    canvas.setPointerCapture(event.pointerId)
  })
  canvas.addEventListener("pointermove", (event) => {
    if (!dragging) return
    const dx = event.clientX - dragPointerX
    dragPointerX = event.clientX
    camExtra -= dx * CONTROL_FEELS[controlFeel].look
    dragUntil = performance.now() + 3000
  })
  canvas.addEventListener("pointerup", () => {
    dragging = false
  })
  canvas.addEventListener("pointercancel", () => { dragging = false })
  canvas.addEventListener("wheel", (event) => {
    zoomCustomized = true
    camDist = Math.max(3.0, Math.min(15, camDist + Math.sign(event.deltaY) * 0.45))
  }, { passive: true })

  const look = root.querySelector<HTMLButtonElement>(".look")
  let holdTimer = 0
  look?.addEventListener("pointerdown", () => {
    holdTimer = window.setTimeout(() => {
      holdTimer = 0
      const hit = target()
      if (hit?.kind === "spot" && hit.spot.id === "apt_board") {
        suppressLook = true
        openBoard("parent")
      }
    }, 650)
  })
  const clearHold = () => window.clearTimeout(holdTimer)
  look?.addEventListener("pointerup", clearHold)
  look?.addEventListener("pointercancel", clearHold)

  const onKeyDown = (event: KeyboardEvent) => {
    if (worldPausedForMinigame) return
    if (event.key === "F3") {
      event.preventDefault()
      fpsOverlay.hidden = !fpsOverlay.hidden
      return
    }
    if (event.key === "Shift") shiftHeld = true
    const typed = isTyping(event.target)
    if (typed && controlFrom(event.code, event.key) === "escape") {
      event.preventDefault()
      if (event.target instanceof HTMLElement) event.target.blur()
      focusGame()
      return
    } else if (typed) {
      const field = event.target instanceof HTMLInputElement ? event.target : null
      if (event.key === "Enter" && field && (field.id === "name" || field.id === "dog")) {
        const name = root.querySelector<HTMLInputElement>("#name")
        const dogName = root.querySelector<HTMLInputElement>("#dog")
        save = newGame(name?.value ?? "", dogName?.value ?? "")
        save.flags.world3d = true
        writeSave(save)
        screen = "calendar"
        field.blur()
        sync()
      }
      return
    }
    const control = controlFrom(event.code, event.key)
    for (const hook of keyHooks) {
      if (hook(event)) return
    }
    if (watchingRain) {
      if (watchRainElapsed > 0.9) {
        event.preventDefault()
        endRainWatch()
      }
      return
    }
    if (seatedAt && control === "interact" && !event.repeat) {
      event.preventDefault()
      window.clearTimeout(holdETimer)
      holdETimer = window.setTimeout(() => {
        holdETimer = 0
        startRainWatch()
      }, 450)
      return
    }
    if (bubble?.kind === "choice" && /^[1-9]$/.test(event.key)) {
      const option = bubble.choices?.[Number(event.key) - 1]
      if (!option) return
      event.preventDefault()
      bubble = null
      playChime("choice")
      queue.unshift(...option.actions)
      pump()
      return
    }
    if (control === "w" || control === "a" || control === "s" || control === "d") {
      event.preventDefault()
      keys.add(control)
      return
    }
    if (
      screen === "play" &&
      !pauseOpen &&
      !coopOpen &&
      !journalOpen &&
      !boardOpen &&
      !characterCreator &&
      !bubble &&
      (event.key === "t" || event.key === "T" || event.key === "Enter")
    ) {
      event.preventDefault()
      event.stopPropagation()
      keys.clear()
      commsUi?.focusChatInput()
      return
    }
    if ((event.key === "v" || event.key === "V") && !event.repeat && comms?.getState().voiceEnabled) {
      event.preventDefault()
      comms.setPttActive(true)
      return
    }
    if (control === "interact") {
      event.preventDefault()
      if (!event.repeat) interact()
    } else if (control === "journal") {
      event.preventDefault()
      journalOpen = !journalOpen
      keys.clear()
      sync()
      if (!journalOpen) focusGame()
    } else if (control === "mute") {
      muted = !muted
      setMuted(muted)
      sync()
    } else if (control === "escape") {
      if (characterCreator) {
        closeCharacterSelector(savedCharacter ?? undefined)
      } else if (passportOpen) {
        passportOpen = false
        sync()
        focusGame()
      } else if (boardOpen) {
        boardOpen = false
        parentAuthed = false
        reveal = null
        keys.clear()
        sync()
        focusGame()
      } else if (journalOpen) {
        journalOpen = false
        keys.clear()
        sync()
        focusGame()
      } else if (bubble?.kind === "say") {
        bubble = null
        pump()
      } else if (screen === "play") {
        pauseOpen = !pauseOpen
        keys.clear()
        sync()
        if (!pauseOpen) focusGame()
      }
    }
  }
  const onKeyUp = (event: KeyboardEvent) => {
    if (worldPausedForMinigame) return
    if (event.key === "Shift") shiftHeld = false
    if (event.key === "v" || event.key === "V") comms?.setPttActive(false)
    const control = controlFrom(event.code, event.key)
    for (const hook of keyHooks) {
      if (hook(event)) return
    }
    if (control === "interact" && holdETimer) {
      window.clearTimeout(holdETimer)
      holdETimer = 0
    }
    if (control === "w" || control === "a" || control === "s" || control === "d") keys.delete(control)
  }
  document.addEventListener("keydown", onKeyDown, true)
  document.addEventListener("keyup", onKeyUp, true)
  window.addEventListener("blur", () => { keys.clear(); shiftHeld = false; comms?.setPttActive(false) })
  window.addEventListener("resize", layout)
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) persist()
  })
  new ResizeObserver(layout).observe(canvas.parentElement!)
  setMuted(muted)
  applyClock()
  applyGraphics()
  sync()
  layout()
  loader.classList.remove("show")
  const minigameParam = previewParams?.get("minigame")
  if (
    minigameParam === "lift" ||
    minigameParam === "pinball" ||
    minigameParam === "bus" ||
    minigameParam === "butter" ||
    minigameParam === "trivia" ||
    minigameParam === "mystery" ||
    minigameParam === "ferry" ||
    minigameParam === "tsunami" ||
    minigameParam === "lava" ||
    minigameParam === "bridge" ||
    minigameParam === "blue-bridge"
  ) {
    if (!save) save = newGame("You", "Olly")
    screen = "play"
    sync()
    if (minigameParam === "lift") launchHeritageLift()
    else if (minigameParam === "butter") launchButterStacker()
    else if (minigameParam === "trivia") launchTriviaShow()
    else if (minigameParam === "mystery") launchMystery()
    else if (minigameParam === "ferry") launchSalishCrossing()
    else if (minigameParam === "tsunami") launchCarillonTsunami()
    else if (minigameParam === "lava") launchEmpressLava()
    else if (minigameParam === "bridge" || minigameParam === "blue-bridge") launchBlueBridge()
    else if (minigameParam === "pinball") launchPinball()
    else launchBusRace()
  }
  requestAnimationFrame(frame)
}

function facingFromYaw(yaw: number): Dir {
  const deg = ((yaw * 180) / Math.PI + 360) % 360
  if (deg > 45 && deg < 135) return "right"
  if (deg >= 135 && deg <= 225) return "up"
  if (deg > 225 && deg < 315) return "left"
  return "down"
}

function posterColors(id: string | null): [string, string, string, string] | null {
  const poster = POSTERS.find((item) => item.id === id)
  return poster ? poster.colors : null
}
