import * as THREE from "three"
import {
  fetchPartyTrivia,
  openPartyStream,
  sendPartyTriviaLie,
  sendPartyTriviaScore,
  sendPartyTriviaScrew,
  startPartyTrivia,
  type PartySession,
  type TriviaPayload,
} from "../game/party"
import {
  minigamePixelRatio,
  minigameShadowMapSize,
  mountMinigameOverlay,
  unmountMinigameOverlay,
} from "./viewport"
import {
  fallbackMinigameIdentity,
  type MinigamePlayerIdentity,
} from "./netRoom"
import { mountMinigameMultiplayerUi } from "./lobbyUi"

export interface TriviaResult {
  score: number
  bestScore: number
  title: string
}

const TRIVIA_KEY = "lantern-days-ydkv-v1"

export function loadTriviaBest(): number {
  try {
    const raw = localStorage.getItem(TRIVIA_KEY)
    const val = raw ? Number(raw) : 0
    return Number.isFinite(val) && val > 0 ? val : 0
  } catch {
    return 0
  }
}

function saveTriviaBest(score: number): number {
  const best = Math.max(loadTriviaBest(), score)
  try {
    localStorage.setItem(TRIVIA_KEY, String(best))
  } catch {
    /* ignore */
  }
  return best
}

interface BuzzerQuestion {
  category: string
  prompt: string
  options: [string, string, string, string]
  correct: number
  rightQuip: string
  wrongQuip: string
}

interface DisOrDatRound {
  category: string
  leftLabel: string
  rightLabel: string
  items: Array<{ text: string; side: "L" | "R" }>
}

interface BluffQuestion {
  category: string
  prompt: string
  truth: string
  decoys: [string, string, string]
  fact: string
}

interface AttackRound {
  theme: string
  pairs: Array<{ left: string; right: string; match: boolean }>
}

export const BUZZER_QUESTIONS: BuzzerQuestion[] = [
  {
    category: "Fan Tan Panic",
    prompt: "At its narrowest pinch, how wide is Victoria's famous Fan Tan Alley?",
    options: ["0.9 metres", "1.8 metres", "2.7 metres", "3.4 metres"],
    correct: 0,
    rightQuip: "Spot on. Wide enough for one umbrella, provided nobody breathes.",
    wrongQuip: "If it were that wide, you could parallel park a double-decker in it.",
  },
  {
    category: "Ferry Tales",
    prompt: "Which strait separates Victoria from Washington's Olympic Peninsula?",
    options: ["Juan de Fuca Strait", "Haro Strait", "Johnstone Strait", "Queen Charlotte Sound"],
    correct: 0,
    rightQuip: "Correct. You have stared across that grey water before.",
    wrongQuip: "Wrong strait. Turn your compass southward before you hit a buoy.",
  },
  {
    category: "Clam Before the Storm",
    prompt: "Why does downtown Victoria stay noticeably drier than Sooke or Tofino?",
    options: ["Olympic Mountain rain shadow", "Harbour thermal vents", "The seawall windbreak", "Pure municipal stubbornness"],
    correct: 0,
    rightQuip: "Yes! The Olympic Mountains wring out the clouds first.",
    wrongQuip: "Charming guess, though the Olympic Mountains do the actual heavy lifting.",
  },
  {
    category: "Harbour or Hogwash?",
    prompt: "What 19th-century harbour landmark welcomes ships right on Fisgard Street?",
    options: ["Gate of Harmonious Interest", "Arch of Pacific Salt", "Beacon of Cedar Pines", "Lions of Wharf Street"],
    correct: 0,
    rightQuip: "Red, gold, and impossible to miss. Well done.",
    wrongQuip: "Have you walked down Fisgard Street with your eyes shut?",
  },
  {
    category: "Brick & Mortar Madness",
    prompt: "Which grand 1908 hotel overlooks Victoria's Inner Harbour causeway?",
    options: ["The Empress", "The Sovereign", "The Beacon", "The Pacific Crown"],
    correct: 0,
    rightQuip: "Correct. Covered in ivy and afternoon tea traditions.",
    wrongQuip: "No, that sounds like a luxury mattress line.",
  },
  {
    category: "Ferry Tales",
    prompt: "Which tiny harbour vessels famously perform a weekend water ballet in summer?",
    options: ["Harbour ferries", "Tugboat barges", "Cedar canoes", "Coast guard cutters"],
    correct: 0,
    rightQuip: "Tiny yellow-and-green ferries doing choreography. Peak Victoria.",
    wrongQuip: "Picture a barge doing a pirouette and rethink that answer.",
  },
  {
    category: "Clam Before the Storm",
    prompt: "In February, Victoria's annual Flower Count mostly exists to...",
    options: ["Tease snowed-in cities back east", "Guide migrating whales", "Time the cherry harvest", "Set municipal water rates"],
    correct: 0,
    rightQuip: "Passive-aggressive blossom bragging since the seventies.",
    wrongQuip: "Oh, sweet innocence. It is strictly for smug postcards.",
  },
  {
    category: "Fan Tan Panic",
    prompt: "Victoria's Chinatown is the oldest surviving Chinatown in which country?",
    options: ["Canada", "North America", "The Commonwealth", "British Columbia only"],
    correct: 0,
    rightQuip: "Correct. Dating back to the 1858 Fraser Canyon gold rush.",
    wrongQuip: "Close-ish, yet geographically overambitious.",
  },
  {
    category: "Harbour or Hogwash?",
    prompt: "What iconic animal sculpture guards the base of the Gate of Harmonious Interest?",
    options: ["Stone lions", "Bronze otters", "Jade herons", "Granite bears"],
    correct: 0,
    rightQuip: "Yes, painted stone lions watching every cyclist ignore the stop sign.",
    wrongQuip: "Bronze otters would be adorable, yet entirely fictional.",
  },
  {
    category: "Brick & Mortar Madness",
    prompt: "How many miniature incandescent bulbs light the Parliament Buildings at night?",
    options: ["Over 3,000", "Around 450", "Exactly 1898", "Twelve very bright ones"],
    correct: 0,
    rightQuip: "Over 3,300 bulbs outlining every dome and cornice.",
    wrongQuip: "That would barely light a porch, let alone a dome.",
  },
  {
    category: "Clam Before the Storm",
    prompt: "Which massive sea creature is a frequent resident of the Salish Sea?",
    options: ["Southern Resident orca", "Atlantic narwhal", "Beluga pod", "Hammerhead shark"],
    correct: 0,
    rightQuip: "Correct. J, K, and L pods are the real local celebrities.",
    wrongQuip: "Narwhals are a bit far south of their comfort zone here.",
  },
  {
    category: "Fan Tan Panic",
    prompt: "Before becoming a boutique walkway, what were Fan Tan Alley's hidden rooms used for?",
    options: ["Gambling clubs and parlours", "Bicycle repair shops", "Steamship ticket offices", "Tea-crate storage only"],
    correct: 0,
    rightQuip: "Yes, named after the game Fan-Tan itself.",
    wrongQuip: "A little too wholesome for the 1890s.",
  },
  {
    category: "Brick & Mortar Madness",
    prompt: "What bright blue bridge spans the Gorge Waterway into Vic West?",
    options: ["Johnson Street Bridge", "Cormorant Span", "Fisgard Viaduct", "Songhees Crossing"],
    correct: 0,
    rightQuip: "Correct, famously nicknamed the Blue Bridge.",
    wrongQuip: "You just invented a municipal planning proposal.",
  },
  {
    category: "Harbour or Hogwash?",
    prompt: "Where does the Galloping Goose Regional Trail take its name from?",
    options: ["A 1920s gas railcar", "A grumpy park swan", "An old harbour tug", "A gold-rush stagecoach"],
    correct: 0,
    rightQuip: "A noisy 1920s railcar that rattled up the Saanich Peninsula.",
    wrongQuip: "Surprisingly, zero actual geese were consulted.",
  },
  {
    category: "Ferry Tales",
    prompt: "In Victoria, 'The Breakwater' refers to the walkable stone pier at...",
    options: ["Ogden Point", "Clover Point", "Cattle Point", "Macauley Point"],
    correct: 0,
    rightQuip: "Correct. Watch out for sideways spray when the wind picks up.",
    wrongQuip: "Wrong Point. Enjoy the windburn anyway.",
  },
  {
    category: "Clam Before the Storm",
    prompt: "What is the official bird of the City of Victoria?",
    options: ["Great Blue Heron", "Glaucous-winged Gull", "Anna's Hummingbird", "Bald Eagle"],
    correct: 0,
    rightQuip: "The Great Blue Heron. Dignified, patient, and slightly judgemental.",
    wrongQuip: "If the gull won, it would just steal the trophy.",
  },
  {
    category: "Brick & Mortar Madness",
    prompt: "Beacon Hill Park is famous for its free-roaming...",
    options: ["Peacocks", "Wallabies", "Flamingos", "Highland cattle"],
    correct: 0,
    rightQuip: "Loud, glamorous peacocks screaming from cedar branches at dawn.",
    wrongQuip: "Imagine dodging Highland cattle on a Sunday stroll.",
  },
  {
    category: "Harbour or Hogwash?",
    prompt: "Which neighbourhood sits just west across the Johnson Street Bridge from downtown?",
    options: ["Victoria West", "Oak Bay", "Cadboro Bay", "Cordova Bay"],
    correct: 0,
    rightQuip: "Vic West, home to the Songhees walkway and harbour views.",
    wrongQuip: "That is the opposite direction. Keep pedalling.",
  },
]

export const DIS_OR_DAT_ROUNDS: DisOrDatRound[] = [
  {
    category: "DisOrDat: Street or Ship?",
    leftLabel: "Victoria Street",
    rightLabel: "1800s Ship",
    items: [
      { text: "Pandora Avenue", side: "L" },
      { text: "SS Beaver", side: "R" },
      { text: "Cormorant Street", side: "L" },
      { text: "HMS Grappler", side: "R" },
      { text: "Humboldt Street", side: "L" },
      { text: "Princess Sophia", side: "R" },
      { text: "Blanshard Street", side: "L" },
    ],
  },
  {
    category: "DisOrDat: Tidepool or Hat?",
    leftLabel: "Local Marine Life",
    rightLabel: "Victorian Hat",
    items: [
      { text: "Ochre Sea Star", side: "L" },
      { text: "Gainsborough Plume", side: "R" },
      { text: "Moon Jelly", side: "L" },
      { text: "Boater Straw", side: "R" },
      { text: "Geoduck Clam", side: "L" },
      { text: "Porkpie Felt", side: "R" },
      { text: "Giant Pacific Octopus", side: "L" },
    ],
  },
  {
    category: "DisOrDat: Real Park or Fake?",
    leftLabel: "Real Victoria Park",
    rightLabel: "Made-Up Name",
    items: [
      { text: "Beacon Hill Park", side: "L" },
      { text: "Foghorn Commons", side: "R" },
      { text: "Thunderbird Park", side: "L" },
      { text: "Turnip Quay", side: "R" },
      { text: "Centennial Square", side: "L" },
      { text: "Bastion Square", side: "L" },
      { text: "Pelican Terrace", side: "R" },
    ],
  },
  {
    category: "DisOrDat: Island or Mainland?",
    leftLabel: "Vancouver Island",
    rightLabel: "Mainland BC",
    items: [
      { text: "Tofino", side: "L" },
      { text: "Squamish", side: "R" },
      { text: "Nanaimo", side: "L" },
      { text: "Kamloops", side: "R" },
      { text: "Sidney", side: "L" },
      { text: "Kelowna", side: "R" },
      { text: "Sooke", side: "L" },
    ],
  },
]

export const BLUFF_QUESTIONS: BluffQuestion[] = [
  {
    category: "Bluff the Locals: Chinatown Lore",
    prompt: "In 1909, Victoria's Chinese Consolidated Benevolent Association built a school partly because local boards tried to enforce ______.",
    truth: "segregated classrooms",
    decoys: ["mandatory Latin", "no umbrella racks", "wooden-clog Fridays"],
    fact: "The Chinese Public School on Fisgard Street still stands as a proud heritage landmark.",
  },
  {
    category: "Bluff the Locals: Harbour Oddities",
    prompt: "Every December, Victoria's Inner Harbour hosts a lighted parade of boats alongside a floating ______.",
    truth: "tugboat choir",
    decoys: ["ice sculpture barge", "giant rubber duck", "pancake pontoon"],
    fact: "Carolling tugs and decorated hulls turn the dark harbour water into a mirror of lights.",
  },
  {
    category: "Bluff the Locals: Beacon Hill",
    prompt: "Beacon Hill Park's Mile Zero monument marks the western start of the ______.",
    truth: "Trans-Canada Highway",
    decoys: ["Pacific Telegraph", "Royal Mail Bike Lane", "Great Cedar Walk"],
    fact: "Mile Zero overlooks the Juan de Fuca Strait right at Douglas Street and Dallas Road.",
  },
  {
    category: "Bluff the Locals: Island Weather",
    prompt: "Because of its mild winter climate, Victoria is the only Canadian capital where ______ grow outdoors year-round.",
    truth: "windmill palms",
    decoys: ["mango orchards", "wild pineapples", "giant baobabs"],
    fact: "Trachycarpus fortunei palms line dozens of sunny boulevards around James Bay and Oak Bay.",
  },
  {
    category: "Bluff the Locals: Old Town",
    prompt: "Market Square's brick courtyard was originally built in the 1890s out of connected ______.",
    truth: "sailors' hotels and warehouses",
    decoys: ["railway roundhouses", "greenhouse conservatories", "candle factories"],
    fact: "Its lower courtyard once echoed with merchants, sailors, and wholesale carts.",
  },
  {
    category: "Bluff the Locals: Parliament",
    prompt: "Standing atop the central copper dome of the BC Parliament Buildings is a gilded statue of ______.",
    truth: "Captain George Vancouver",
    decoys: ["Queen Victoria", "Sir James Douglas", "a leaping salmon"],
    fact: "Gold-leafed and over three metres tall, he watches the harbour from 50 metres up.",
  },
]

export const ATTACK_ROUNDS: AttackRound[] = [
  {
    theme: "Courtyard Attack: Victoria Landmarks & Their Streets",
    pairs: [
      { left: "Gate of Harmonious Interest", right: "Fisgard Street", match: true },
      { left: "The Empress", right: "Government Street", match: true },
      { left: "Ogden Point Breakwater", right: "Fisgard Street", match: false },
      { left: "Fan Tan Alley", right: "Fisgard to Pandora", match: true },
      { left: "Market Square", right: "Johnson Street", match: true },
      { left: "Beacon Hill Park", right: "Blanshard Alley", match: false },
      { left: "Chinese Public School", right: "Fisgard Street", match: true },
      { left: "Legislative Buildings", right: "Belleville Street", match: true },
      { left: "Johnson Street Bridge", right: "Dallas Road", match: false },
      { left: "Mile Zero", right: "Douglas & Dallas", match: true },
    ],
  },
  {
    theme: "Courtyard Attack: Island Towns & Famous Features",
    pairs: [
      { left: "Victoria", right: "Inner Harbour", match: true },
      { left: "Tofino", right: "Pacific Surf", match: true },
      { left: "Nanaimo", right: "Rocky Mountain Peaks", match: false },
      { left: "Sidney", right: "Bookshops by the Sea", match: true },
      { left: "Sooke", right: "Potholes River", match: true },
      { left: "Duncan", right: "Desert Sand Dunes", match: false },
      { left: "Chemainus", right: "Outdoor Murals", match: true },
      { left: "Ucluelet", right: "Wild Pacific Trail", match: true },
    ],
  },
]

function seededRandom(seed: number): () => number {
  let s = seed >>> 0 || 1
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

export function pickShowTitle(score: number, fooledCount: number): string {
  if (fooledCount >= 2) return "Professional Bluffer"
  if (score >= 5500) return "Certified Local"
  if (score >= 3000) return "Harbour Regular"
  if (score >= 1200) return "Day-Tripper"
  return "Harbour Menace"
}

/**
 * Opens You Don't Know Victoria, a 6-round snarky trivia and bluffing game show
 * on the Market Square Courtyard Stage.
 */
export function openTriviaShowOverlay(
  _host: HTMLElement,
  onFinish: (result: TriviaResult) => void,
  onClose: () => void,
  coopSession: PartySession | null = null,
  playerIdentity?: MinigamePlayerIdentity,
): () => void {
  const selfIdentity = playerIdentity ?? fallbackMinigameIdentity("Contestant", "#f4d06f")
  const overlay = mountMinigameOverlay("trivia-overlay", "You Don't Know Victoria")
  overlay.innerHTML = `
    <div class="mg-stage" style="display:flex;flex-direction:column;">
      <canvas data-tr-bg style="position:absolute;inset:0;width:100%;height:100%;display:block;z-index:1;pointer-events:none;"></canvas>
      <div class="mg-topbar" style="z-index:4;">
        <div class="mg-topbar-row">
          <div class="mg-title-wrap">
            <div class="mg-title">You Don't Know Victoria</div>
            <div class="mg-subtitle">Market Square Courtyard Stage · 6-Round Game Show</div>
          </div>
          <div class="mg-topbar-group">
            ${coopSession ? `<button type="button" class="mg-btn accent" data-tr-party>Sync Room (${coopSession.code})</button>` : ""}
            <button type="button" class="mg-btn" data-tr-mute>Sound: On</button>
            <button type="button" class="mg-btn" data-tr-close>Leave</button>
          </div>
        </div>
        <div style="height:6px;background:rgba(42,34,56,0.9);border-radius:99px;overflow:hidden;width:100%;">
          <div data-tr-bar style="height:100%;width:100%;background:#f7d458;transition:width 80ms linear;"></div>
        </div>
      </div>
      <div class="mg-trivia-scroll">
        <div data-tr-stage style="flex:1 1 auto;display:flex;flex-direction:column;justify-content:center;gap:14px;"></div>
        <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 12px;border-radius:12px;background:rgba(16,13,24,0.82);border:1px solid rgba(212,155,59,0.28);font-size:0.84rem;" data-tr-foot></div>
      </div>
    </div>
  `
  const stageCanvas = overlay.querySelector<HTMLCanvasElement>("[data-tr-bg]")!
  const card = overlay

  const barEl = overlay.querySelector<HTMLElement>("[data-tr-bar]")!
  const stageEl = overlay.querySelector<HTMLElement>("[data-tr-stage]")!
  const footEl = overlay.querySelector<HTMLElement>("[data-tr-foot]")!
  const muteBtn = overlay.querySelector<HTMLButtonElement>("[data-tr-mute]")!
  const partyBtn = overlay.querySelector<HTMLButtonElement>("[data-tr-party]")

  let muted = false
  let audioCtx: AudioContext | null = null
  function sound(freq: number, dur = 0.14, type: OscillatorType = "sine", vol = 0.045): void {
    if (muted) return
    try {
      if (!audioCtx) audioCtx = new AudioContext()
      if (audioCtx.state === "suspended") void audioCtx.resume()
      const osc = audioCtx.createOscillator()
      const g = audioCtx.createGain()
      osc.type = type
      osc.frequency.value = freq
      g.gain.setValueAtTime(vol, audioCtx.currentTime)
      g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur)
      osc.connect(g).connect(audioCtx.destination)
      osc.start()
      osc.stop(audioCtx.currentTime + dur)
    } catch {
      /* ignore */
    }
  }
  const pendingTimeouts = new Set<number>()
  function later(fn: () => void, ms: number): void {
    const id = window.setTimeout(() => {
      pendingTimeouts.delete(id)
      if (!showEnded) fn()
    }, ms)
    pendingTimeouts.add(id)
  }
  // Three.js 3D Market Square Courtyard Stage backdrop
  const renderer = new THREE.WebGLRenderer({ canvas: stageCanvas, antialias: true, powerPreference: "high-performance" })
  renderer.setPixelRatio(minigamePixelRatio())
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap

  const scene = new THREE.Scene()
  scene.background = new THREE.Color("#0d0a14")
  scene.fog = new THREE.FogExp2("#0f0b18", 0.025)

  const camera = new THREE.PerspectiveCamera(44, 16 / 9, 0.2, 80)
  camera.position.set(0, 3.8, 12.2)
  camera.lookAt(0, 2.2, 0)

  const stageHemi = new THREE.HemisphereLight("#ffdfa8", "#1e162a", 0.55)
  scene.add(stageHemi)
  const stageWash = new THREE.PointLight("#ffd68a", 22, 26, 1.4)
  stageWash.position.set(0, 6.8, 2.8)
  stageWash.castShadow = true
  const shadowSize = minigameShadowMapSize()
  stageWash.shadow.mapSize.set(shadowSize, shadowSize)
  scene.add(stageWash)

  // Timber deck
  const deckTexCanvas = document.createElement("canvas")
  deckTexCanvas.width = 256
  deckTexCanvas.height = 256
  const dg = deckTexCanvas.getContext("2d")!
  dg.fillStyle = "#5c3b24"
  dg.fillRect(0, 0, 256, 256)
  for (let y = 0; y < 256; y += 24) {
    dg.fillStyle = y % 48 === 0 ? "rgba(255,220,170,0.06)" : "rgba(0,0,0,0.12)"
    dg.fillRect(0, y, 256, 22)
  }
  const deckTex = new THREE.CanvasTexture(deckTexCanvas)
  deckTex.colorSpace = THREE.SRGBColorSpace
  const stageDeck = new THREE.Mesh(
    new THREE.BoxGeometry(12.5, 0.5, 6.8),
    new THREE.MeshStandardMaterial({ map: deckTex, roughness: 0.72 }),
  )
  stageDeck.position.set(0, -0.25, 0)
  stageDeck.receiveShadow = true
  scene.add(stageDeck)

  // Brick heritage arches & dark velvet side curtains
  const brickMat = new THREE.MeshStandardMaterial({ color: "#5e302a", roughness: 0.85 })
  const curtainMat = new THREE.MeshStandardMaterial({ color: "#401420", roughness: 0.88 })
  for (const sx of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 7.5, 1.4), brickMat)
    pillar.position.set(sx * 5.6, 3.6, -2.5)
    const curtain = new THREE.Mesh(new THREE.BoxGeometry(1.8, 7.2, 0.45), curtainMat)
    curtain.position.set(sx * 4.4, 3.5, -1.2)
    scene.add(pillar, curtain)
  }
  const archBeam = new THREE.Mesh(new THREE.BoxGeometry(12.6, 1.1, 1.4), brickMat)
  archBeam.position.set(0, 6.8, -2.5)
  scene.add(archBeam)

  // Festival string lights
  const bulbMat = new THREE.MeshStandardMaterial({ color: "#fff0b8", emissive: "#ffd266", emissiveIntensity: 1.8 })
  for (let i = -5; i <= 5; i++) {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), bulbMat)
    bulb.position.set(i * 0.95, 5.7 - Math.abs(i) * 0.08, -1.0)
    scene.add(bulb)
  }

  // Vintage brass microphone & glowing trivia podium
  const brassMat = new THREE.MeshStandardMaterial({ color: "#d4a856", roughness: 0.25, metalness: 0.85 })
  const micStand = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 1.8, 8), brassMat)
  micStand.position.set(-1.9, 0.9, 0.6)
  const micHead = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), brassMat)
  micHead.position.set(-1.9, 1.85, 0.6)
  const podium = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 1.35, 0.8),
    new THREE.MeshStandardMaterial({ color: "#2c2240", emissive: "#4b3478", emissiveIntensity: 0.35, roughness: 0.4 }),
  )
  podium.position.set(2.1, 0.68, 0.4)
  podium.castShadow = true
  scene.add(micStand, micHead, podium)

  // Volumetric sweeping spotlight cones
  const spotCones: THREE.Mesh[] = []
  const spotConeMats: THREE.MeshBasicMaterial[] = []
  for (const sx of [-3.6, 3.6]) {
    const cMat = new THREE.MeshBasicMaterial({
      color: "#ffe4a0",
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    const cone = new THREE.Mesh(new THREE.ConeGeometry(2.6, 9.5, 20), cMat)
    cone.position.set(sx, 3.8, 0.2)
    scene.add(cone)
    spotCones.push(cone)
    spotConeMats.push(cMat)
  }

  // Celebratory golden confetti burst
  const confettiCount = 90
  const confettiPos = new Float32Array(confettiCount * 3)
  const confettiVel: Array<{ vx: number; vy: number; vz: number; life: number }> = Array.from({ length: confettiCount }, () => ({
    vx: 0,
    vy: 0,
    vz: 0,
    life: 0,
  }))
  const confettiGeo = new THREE.BufferGeometry()
  confettiGeo.setAttribute("position", new THREE.BufferAttribute(confettiPos, 3))
  const confettiPoints = new THREE.Points(
    confettiGeo,
    new THREE.PointsMaterial({ color: "#f7d458", size: 0.2, transparent: true, opacity: 0.95 }),
  )
  scene.add(confettiPoints)

  let stageFlashKind: "none" | "right" | "wrong" = "none"
  let stageFlashTimer = 0

  function triggerConfetti(): void {
    for (let i = 0; i < confettiCount; i++) {
      confettiPos[i * 3] = (Math.random() - 0.5) * 8
      confettiPos[i * 3 + 1] = 5.5 + Math.random() * 2.2
      confettiPos[i * 3 + 2] = (Math.random() - 0.5) * 3
      confettiVel[i] = {
        vx: (Math.random() - 0.5) * 2.4,
        vy: -1.5 - Math.random() * 2.5,
        vz: (Math.random() - 0.5) * 1.6,
        life: 2.2 + Math.random() * 0.8,
      }
    }
  }

  function resizeStage(): void {
    const rect = stageCanvas.getBoundingClientRect()
    const w = Math.max(1, Math.floor(rect.width))
    const h = Math.max(1, Math.floor(rect.height))
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  const resizeObs = new ResizeObserver(resizeStage)
  resizeObs.observe(stageCanvas)
  resizeStage()

  function stingRight(): void {
    stageFlashKind = "right"
    stageFlashTimer = 1.2
    triggerConfetti()
    sound(523.25, 0.12, "triangle", 0.045)
    later(() => sound(659.25, 0.14, "triangle", 0.045), 75)
    later(() => sound(783.99, 0.22, "triangle", 0.05), 150)
  }
  function stingWrong(): void {
    stageFlashKind = "wrong"
    stageFlashTimer = 1.0
    sound(220, 0.18, "sawtooth", 0.04)
    later(() => sound(164.81, 0.28, "sawtooth", 0.04), 140)
  }

  muteBtn.addEventListener("click", () => {
    muted = !muted
    muteBtn.textContent = muted ? "Sound: Off" : "Sound: On"
  })

  let seed = Math.floor(Math.random() * 100000) + 1
  let round = 1
  let score = 0
  let bestScore = loadTriviaBest()
  let screwTokens = 1
  let fooledCount = 0
  let timerMax = 12
  let timerLeft = 12
  let locked = false
  let hostQuip = "Welcome to Market Square! Keep your elbows off the podium."
  let qDeck: BuzzerQuestion[] = []
  let dodRound: DisOrDatRound = DIS_OR_DAT_ROUNDS[0]
  let dodIdx = 0
  let bluffQ: BluffQuestion = BLUFF_QUESTIONS[0]
  let bluffPhase: "lie" | "vote" | "reveal" = "vote"
  let bluffWager = 1
  let bluffOptions: Array<{ text: string; isTruth: boolean; author?: string }> = []
  let attackRound: AttackRound = ATTACK_ROUNDS[0]
  let attackIdx = 0
  let attackBuzzed = false
  let showEnded = false

  // Party sync state
  let partyMode = false
  let selfId = ""
  let remotePlayers: TriviaPayload["players"] = []
  let remoteLies: TriviaPayload["lies"] = []
  let activeScrewTarget: string | null = null

  function buildShowFromSeed(s: number): void {
    const rng = seededRandom(s)
    const pool = [...BUZZER_QUESTIONS]
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      ;[pool[i], pool[j]] = [pool[j], pool[i]]
    }
    qDeck = pool.slice(0, 3)
    dodRound = DIS_OR_DAT_ROUNDS[Math.floor(rng() * DIS_OR_DAT_ROUNDS.length)]
    bluffQ = BLUFF_QUESTIONS[Math.floor(rng() * BLUFF_QUESTIONS.length)]
    attackRound = ATTACK_ROUNDS[Math.floor(rng() * ATTACK_ROUNDS.length)]
  }

  function startShow(newSeed: number, isParty: boolean): void {
    partyMode = isParty
    seed = newSeed
    round = 1
    score = 0
    screwTokens = 1
    fooledCount = 0
    showEnded = false
    buildShowFromSeed(seed)
    enterRound(1)
  }

  function enterRound(r: number): void {
    round = r
    locked = false
    if (r === 1 || r === 2 || r === 5) {
      const q = qDeck[r === 1 ? 0 : r === 2 ? 1 : 2]
      timerMax = activeScrewTarget && activeScrewTarget === selfId ? 5 : 12
      timerLeft = timerMax
      hostQuip = r === 5 ? "Double points! Try not to embarrass your umbrella." : `Category: ${q.category}`
      renderBuzzerRound(q, r === 5 ? 2 : 1)
    } else if (r === 3) {
      dodIdx = 0
      timerMax = 3
      timerLeft = 3
      hostQuip = `${dodRound.category} - 7 rapid-fire items!`
      renderDisOrDat()
    } else if (r === 4) {
      bluffWager = 1
      if (partyMode && remotePlayers.length > 1) {
        bluffPhase = "lie"
        timerMax = 20
        timerLeft = 20
        hostQuip = "Type a convincing Victoria lie to fool your friends!"
      } else {
        bluffPhase = "vote"
        timerMax = 15
        timerLeft = 15
        hostQuip = "Spot the real local fact among my finest decoys."
        prepareBluffOptions()
      }
      renderBluffRound()
    } else if (r === 6) {
      attackIdx = 0
      attackBuzzed = false
      timerMax = 2.4
      timerLeft = 2.4
      hostQuip = "FINALE: Smash Space or BUZZ! only when the pair matches!"
      renderAttackRound()
    } else {
      finishShow()
    }
    syncPartyScore()
  }

  function syncPartyScore(): void {
    if (!partyMode) return
    const state = {
      score,
      round,
      title: pickShowTitle(score, fooledCount),
    }
    if (sbTriviaActive) {
      const own = { id: selfIdentity.id, name: selfIdentity.name, trivia: state, triviaAt: Date.now() }
      const idx = remotePlayers.findIndex((p) => p.id === selfIdentity.id)
      if (idx >= 0) remotePlayers[idx] = own
      else remotePlayers.push(own)
      sbLobby.client.send("trivia_score", { name: selfIdentity.name, ...state })
      return
    }
    if (coopSession) {
      void sendPartyTriviaScore(coopSession, state).catch(() => {})
    }
  }

  function renderBuzzerRound(q: BuzzerQuestion, mult: number): void {
    const screwBtnHtml =
      partyMode && screwTokens > 0 && remotePlayers.some((p) => p.id !== selfId)
        ? `<button type="button" class="mini" data-tr-screw style="background:#8d2f2a;">Screw a Rival (5s)</button>`
        : ""
    stageEl.innerHTML = `
      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
          <span style="color:#f0d78a;font-weight:700;font-size:0.86rem;">ROUND ${round} OF 6 · ${q.category.toUpperCase()}${mult > 1 ? " (2X)" : ""}</span>
          ${screwBtnHtml}
        </div>
        <div style="font-size:1.18rem;font-weight:600;line-height:1.35;margin-bottom:12px;">${q.prompt}</div>
        <div class="mg-trivia-options">
          ${q.options
            .map(
              (opt, idx) =>
                `<button type="button" class="mini" data-tr-opt="${idx}" style="text-align:left;padding:12px 14px;font-size:0.94rem;border:1px solid #493b63;background:rgba(38,31,54,0.92);border-radius:12px;">
                  <strong style="color:#f7d458;">${idx + 1}.</strong> ${opt}
                </button>`,
            )
            .join("")}
        </div>
      </div>
      <div style="padding:10px 12px;border-radius:10px;background:#14111c;border-left:3px solid #f7d458;font-size:0.88rem;color:#e6dcf0;" data-tr-quip>${hostQuip}</div>
    `
    for (const btn of stageEl.querySelectorAll<HTMLButtonElement>("[data-tr-opt]")) {
      btn.addEventListener("click", () => answerBuzzer(Number(btn.dataset.trOpt), q, mult))
    }
    stageEl.querySelector("[data-tr-screw]")?.addEventListener("click", () => {
      const target = remotePlayers.find((p) => p.id !== selfId)
      if (target) {
        screwTokens--
        sound(780, 0.2, "sawtooth", 0.04)
        if (sbTriviaActive) {
          sbLobby.client.send("trivia_screw", { targetId: target.id })
        } else if (coopSession) {
          void sendPartyTriviaScrew(coopSession, target.id).catch(() => {})
        }
        const quipEl = stageEl.querySelector("[data-tr-quip]")
        if (quipEl) quipEl.textContent = `You threw a Screw at ${target.name}!`
      }
    })
  }

  function answerBuzzer(idx: number, q: BuzzerQuestion, mult: number): void {
    if (locked) return
    locked = true
    const btns = stageEl.querySelectorAll<HTMLButtonElement>("[data-tr-opt]")
    const quipEl = stageEl.querySelector("[data-tr-quip]")
    if (idx === q.correct) {
      const pts = Math.round((400 + (timerLeft / timerMax) * 600) * mult)
      score += pts
      stingRight()
      if (btns[idx]) btns[idx].style.background = "#2a5c42"
      if (quipEl) quipEl.textContent = `${q.rightQuip} (+${pts})`
    } else {
      const pen = 250 * mult
      score -= pen
      stingWrong()
      if (idx >= 0 && btns[idx]) btns[idx].style.background = "#6e2a2a"
      if (btns[q.correct]) btns[q.correct].style.background = "#2a5c42"
      if (quipEl) quipEl.textContent = `${q.wrongQuip} (-${pen})`
    }
    syncPartyScore()
    later(() => {
      enterRound(round + 1)
    }, 1500)
  }

  function renderDisOrDat(): void {
    if (dodIdx >= dodRound.items.length) {
      enterRound(4)
      return
    }
    const item = dodRound.items[dodIdx]
    timerMax = 3.2
    timerLeft = 3.2
    locked = false
    stageEl.innerHTML = `
      <div>
        <div style="color:#f0d78a;font-weight:700;font-size:0.86rem;margin-bottom:8px;">ROUND 3 OF 6 · ${dodRound.category.toUpperCase()} (${dodIdx + 1}/${dodRound.items.length})</div>
        <div style="text-align:center;padding:24px 12px;border-radius:12px;background:#261f36;border:1px solid #594a78;margin-bottom:12px;">
          <div style="font-size:1.35rem;font-weight:700;color:#fff5d1;">${item.text}</div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
          <button type="button" class="mini" data-dod="L" style="padding:12px;font-size:0.95rem;background:#243547;">1. ${dodRound.leftLabel}</button>
          <button type="button" class="mini" data-dod="R" style="padding:12px;font-size:0.95rem;background:#472924;">2. ${dodRound.rightLabel}</button>
        </div>
      </div>
      <div style="padding:10px 12px;border-radius:10px;background:#14111c;border-left:3px solid #f7d458;font-size:0.88rem;" data-tr-quip>${hostQuip}</div>
    `
    for (const btn of stageEl.querySelectorAll<HTMLButtonElement>("[data-dod]")) {
      btn.addEventListener("click", () => answerDisOrDat(btn.dataset.dod as "L" | "R"))
    }
  }

  function answerDisOrDat(side: "L" | "R" | null): void {
    if (locked) return
    locked = true
    const item = dodRound.items[dodIdx]
    const quipEl = stageEl.querySelector("[data-tr-quip]")
    if (side === item.side) {
      score += 200
      sound(660, 0.09, "triangle", 0.04)
      if (quipEl) quipEl.textContent = "Quick hands! (+200)"
    } else {
      score -= 100
      sound(185, 0.12, "sawtooth", 0.03)
      if (quipEl) quipEl.textContent = side === null ? "Too slow! (-100)" : "Wrong bucket! (-100)"
    }
    syncPartyScore()
    dodIdx++
    later(() => {
      renderDisOrDat()
    }, 520)
  }

  function prepareBluffOptions(): void {
    const opts: Array<{ text: string; isTruth: boolean; author?: string }> = [
      { text: bluffQ.truth, isTruth: true },
    ]
    if (partyMode && remoteLies.length) {
      for (const l of remoteLies) {
        if (l.id !== selfId) opts.push({ text: l.text, isTruth: false, author: l.name })
      }
    }
    for (const d of bluffQ.decoys) {
      if (opts.length < 4) opts.push({ text: d, isTruth: false })
    }
    const rng = seededRandom(seed + round * 31)
    for (let i = opts.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      ;[opts[i], opts[j]] = [opts[j], opts[i]]
    }
    bluffOptions = opts
  }

  function renderBluffRound(): void {
    if (bluffPhase === "lie") {
      stageEl.innerHTML = `
        <div>
          <div style="color:#f0d78a;font-weight:700;font-size:0.86rem;margin-bottom:6px;">ROUND 4 OF 6 · ${bluffQ.category.toUpperCase()}</div>
          <div style="font-size:1.1rem;font-weight:600;line-height:1.35;margin-bottom:12px;">${bluffQ.prompt}</div>
          <div style="display:flex;gap:8px;">
            <input id="tr-lie-input" maxlength="44" placeholder="Write a convincing fake answer..." style="flex:1;padding:10px;border-radius:8px;border:1px solid #493b63;background:#14111c;color:#f7eedb;">
            <button type="button" class="btn" data-tr-submit-lie>Submit Lie</button>
          </div>
        </div>
        <div style="padding:10px 12px;border-radius:10px;background:#14111c;border-left:3px solid #f7d458;font-size:0.88rem;" data-tr-quip>${hostQuip}</div>
      `
      stageEl.querySelector("[data-tr-submit-lie]")?.addEventListener("click", () => {
        const val = stageEl.querySelector<HTMLInputElement>("#tr-lie-input")?.value.trim()
        if (val) {
          if (sbTriviaActive) sbLobby.client.send("trivia_lie", { name: selfIdentity.name, text: val })
          else if (coopSession) void sendPartyTriviaLie(coopSession, val).catch(() => {})
        }
        bluffPhase = "vote"
        timerMax = 15
        timerLeft = 15
        prepareBluffOptions()
        renderBluffRound()
      })
      return
    }

    stageEl.innerHTML = `
      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
          <span style="color:#f0d78a;font-weight:700;font-size:0.86rem;">ROUND 4 OF 6 · ${bluffQ.category.toUpperCase()}</span>
          <button type="button" class="mini" data-tr-wager>${bluffWager === 2 ? "Wager: 2X Active" : "Wager 2X"}</button>
        </div>
        <div style="font-size:1.1rem;font-weight:600;line-height:1.35;margin-bottom:12px;">${bluffQ.prompt}</div>
        <div class="mg-trivia-options">
          ${bluffOptions
            .map(
              (opt, idx) =>
                `<button type="button" class="mini" data-bluff-opt="${idx}" style="text-align:left;padding:12px 14px;font-size:0.94rem;border:1px solid #493b63;background:rgba(38,31,54,0.92);border-radius:12px;">
                  <strong style="color:#f7d458;">${idx + 1}.</strong> ${opt.text}
                </button>`,
            )
            .join("")}
        </div>
      </div>
      <div style="padding:10px 12px;border-radius:10px;background:#14111c;border-left:3px solid #f7d458;font-size:0.88rem;" data-tr-quip>${hostQuip}</div>
    `
    const wagerBtn = stageEl.querySelector<HTMLButtonElement>("[data-tr-wager]")
    wagerBtn?.addEventListener("click", () => {
      bluffWager = bluffWager === 1 ? 2 : 1
      wagerBtn.textContent = bluffWager === 2 ? "Wager: 2X Active" : "Wager 2X"
    })
    for (const btn of stageEl.querySelectorAll<HTMLButtonElement>("[data-bluff-opt]")) {
      btn.addEventListener("click", () => answerBluff(Number(btn.dataset.bluffOpt)))
    }
  }

  function answerBluff(idx: number): void {
    if (locked) return
    locked = true
    const chosen = bluffOptions[idx]
    const quipEl = stageEl.querySelector("[data-tr-quip]")
    if (chosen?.isTruth) {
      const pts = 1000 * bluffWager
      score += pts
      stingRight()
      if (quipEl) quipEl.textContent = `Truth spotted! ${bluffQ.fact} (+${pts})`
    } else {
      const pen = 300 * bluffWager
      score -= pen
      stingWrong()
      if (chosen?.author) {
        fooledCount++
        if (quipEl) quipEl.textContent = `Fooled by ${chosen.author}! The real answer was "${bluffQ.truth}". (-${pen})`
      } else if (quipEl) {
        quipEl.textContent = `Fell for my decoy! Real answer: "${bluffQ.truth}". (-${pen})`
      }
    }
    syncPartyScore()
    later(() => {
      enterRound(5)
    }, 1800)
  }

  function renderAttackRound(): void {
    if (attackIdx >= attackRound.pairs.length) {
      finishShow()
      return
    }
    const pair = attackRound.pairs[attackIdx]
    attackBuzzed = false
    timerMax = 2.4
    timerLeft = 2.4
    stageEl.innerHTML = `
      <div>
        <div style="color:#f0d78a;font-weight:700;font-size:0.86rem;margin-bottom:8px;">ROUND 6 OF 6 · ${attackRound.theme.toUpperCase()} (${attackIdx + 1}/${attackRound.pairs.length})</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:14px;">
          <div style="padding:20px 10px;text-align:center;border-radius:10px;background:#261f36;font-size:1.1rem;font-weight:700;">${pair.left}</div>
          <div style="padding:20px 10px;text-align:center;border-radius:10px;background:#261f36;font-size:1.1rem;font-weight:700;color:#f7d458;">${pair.right}</div>
        </div>
        <div style="text-align:center;">
          <button type="button" class="btn" data-tr-buzz style="width:min(320px,100%);min-height:64px;padding:14px 34px;font-size:1.25rem;font-weight:800;background:#c44536;border:2px solid #f7d458;color:#fff7e2;">BUZZ!</button>
        </div>
      </div>
      <div style="padding:10px 12px;border-radius:10px;background:#14111c;border-left:3px solid #f7d458;font-size:0.88rem;" data-tr-quip>${hostQuip}</div>
    `
    stageEl.querySelector("[data-tr-buzz]")?.addEventListener("click", buzzAttack)
  }

  function buzzAttack(): void {
    if (round !== 6 || attackBuzzed || showEnded) return
    attackBuzzed = true
    const pair = attackRound.pairs[attackIdx]
    const quipEl = stageEl.querySelector("[data-tr-quip]")
    if (pair.match) {
      score += 1000
      stingRight()
      if (quipEl) quipEl.textContent = "Direct hit! (+1000)"
    } else {
      score -= 500
      stingWrong()
      if (quipEl) quipEl.textContent = "False buzz! Those do not match. (-500)"
    }
    syncPartyScore()
    attackIdx++
    later(() => {
      renderAttackRound()
    }, 520)
  }

  function finishShow(): void {
    showEnded = true
    barEl.style.width = "0%"
    stageFlashKind = "right"
    stageFlashTimer = 3.0
    triggerConfetti()
    bestScore = saveTriviaBest(score)
    const title = pickShowTitle(score, fooledCount)
    sound(523.25, 0.2, "sine", 0.05)
    const chimeId = window.setTimeout(() => sound(783.99, 0.35, "sine", 0.05), 140)
    pendingTimeouts.add(chimeId)
    syncPartyScore()
    onFinish({ score, bestScore, title })

    const standings = partyMode && remotePlayers.length
      ? [...remotePlayers]
          .sort((a, b) => b.trivia.score - a.trivia.score)
          .map((p, i) => `<div>#${i + 1} ${p.id === selfId ? "You" : p.name}: <strong>${p.trivia.score}</strong> (${p.trivia.title})</div>`)
          .join("")
      : ""

    stageEl.innerHTML = `
      <div style="text-align:center;padding:18px;border-radius:12px;background:#261f36;border:1px solid #d49b3b;">
        <div style="color:#f0d78a;font-size:0.9rem;text-transform:uppercase;letter-spacing:0.08em;">Final Podium</div>
        <h2 style="margin:6px 0;font-family:Georgia,serif;font-size:1.7rem;color:#7dcea0;">${title}</h2>
        <div style="font-size:1.1rem;margin-bottom:8px;">Final Score: <strong style="color:#f7d458;">${score}</strong> · Best: <strong>${bestScore}</strong></div>
        ${standings ? `<div style="margin:10px auto;max-width:340px;text-align:left;font-size:0.86rem;">${standings}</div>` : ""}
        <button type="button" class="btn" data-tr-again style="margin-top:8px;">Play Again</button>
      </div>
    `
    stageEl.querySelector("[data-tr-again]")?.addEventListener("click", () => startShow(Math.floor(Math.random() * 100000) + 1, partyMode))
  }

  function applyTriviaPayload(payload: TriviaPayload): void {
    selfId = payload.selfId
    remotePlayers = payload.players
    remoteLies = payload.lies
    activeScrewTarget = payload.screwTargetId
    if (payload.seed && payload.seed !== seed && payload.startAt > 0) {
      startShow(payload.seed, true)
    }
  }

  let closeStream: (() => void) | null = null
  let pollTimer = 0
  if (coopSession) {
    closeStream = openPartyStream(
      coopSession,
      () => {},
      () => {
        if (!pollTimer) {
          pollTimer = window.setInterval(() => {
            void fetchPartyTrivia(coopSession).then(applyTriviaPayload).catch(() => {})
          }, 300)
        }
      },
      undefined,
      undefined,
      undefined,
      applyTriviaPayload,
    )
    void fetchPartyTrivia(coopSession).then(applyTriviaPayload).catch(() => {})
  }

  partyBtn?.addEventListener("click", () => {
    if (!coopSession) return
    void startPartyTrivia(coopSession).catch(() => {})
  })
  let sbTriviaActive = false
  const sbLobby = mountMinigameMultiplayerUi({
    overlay,
    stageEl: overlay.querySelector<HTMLElement>(".mg-stage")!,
    topbarGroup: overlay.querySelector<HTMLElement>(".mg-topbar-group")!,
    gameId: "trivia",
    gameTitle: "You Don't Know Victoria",
    identity: selfIdentity,
    defaultCode: coopSession?.code,
    startLabel: "Start Group Show",
    description: "Answer the same 6 Victoria trivia rounds together, write Fibs, and throw Screws at rivals.",
    onStartMatch: () => {
      const nextSeed = Math.floor(Math.random() * 100000) + 1
      sbTriviaActive = true
      selfId = selfIdentity.id
      remotePlayers = []
      remoteLies = []
      sbLobby.client.send("match_start", { seed: nextSeed })
      startShow(nextSeed, true)
    },
    onMessage: (env) => {
      const p = (env.payload ?? {}) as Record<string, unknown>
      if (env.type === "match_start") {
        const nextSeed = Number(p.seed) || 1
        sbTriviaActive = true
        selfId = selfIdentity.id
        remotePlayers = []
        remoteLies = []
        startShow(nextSeed, true)
      } else if (env.type === "trivia_score") {
        sbTriviaActive = true
        partyMode = true
        const entry = {
          id: env.from,
          name: typeof p.name === "string" ? p.name : "Contestant",
          trivia: {
            score: Number(p.score) || 0,
            round: Number(p.round) || 1,
            title: typeof p.title === "string" ? p.title : "",
          },
          triviaAt: Date.now(),
        }
        const idx = remotePlayers.findIndex((r) => r.id === env.from)
        if (idx >= 0) remotePlayers[idx] = entry
        else remotePlayers.push(entry)
      } else if (env.type === "trivia_lie") {
        remoteLies.push({
          id: env.from,
          name: typeof p.name === "string" ? p.name : "Rival",
          text: typeof p.text === "string" ? p.text : "",
        })
      } else if (env.type === "trivia_screw") {
        if (p.targetId === selfIdentity.id) activeScrewTarget = selfIdentity.id
      }
    },
  })

  const onKeyDown = (e: KeyboardEvent) => {
    const targetTag = (e.target as HTMLElement | null)?.tagName
    const typingInInput = targetTag === "INPUT" || targetTag === "TEXTAREA"
    e.stopPropagation()
    e.stopImmediatePropagation()
    if (e.code === "Escape") {
      e.preventDefault()
      cleanup()
      onClose()
      return
    }
    if (typingInInput || showEnded) return
    if (round === 1 || round === 2 || round === 5) {
      const idx = ["Digit1", "Digit2", "Digit3", "Digit4"].indexOf(e.code)
      if (idx >= 0) {
        e.preventDefault()
        const q = qDeck[round === 1 ? 0 : round === 2 ? 1 : 2]
        answerBuzzer(idx, q, round === 5 ? 2 : 1)
      }
    } else if (round === 3) {
      if (e.code === "Digit1" || e.code === "ArrowLeft") {
        e.preventDefault()
        answerDisOrDat("L")
      } else if (e.code === "Digit2" || e.code === "ArrowRight") {
        e.preventDefault()
        answerDisOrDat("R")
      }
    } else if (round === 4 && bluffPhase === "vote") {
      const idx = ["Digit1", "Digit2", "Digit3", "Digit4"].indexOf(e.code)
      if (idx >= 0 && idx < bluffOptions.length) {
        e.preventDefault()
        answerBluff(idx)
      }
    } else if (round === 6 && e.code === "Space") {
      e.preventDefault()
      buzzAttack()
    }
  }
  window.addEventListener("keydown", onKeyDown, true)
  card.querySelector("[data-tr-close]")?.addEventListener("click", () => {
    cleanup()
    onClose()
  })

  startShow(seed, !!coopSession)

  let raf = 0
  let lastT = performance.now()
  function frame(now: number): void {
    const dt = Math.min(0.05, (now - lastT) / 1000)
    lastT = now

    if (!showEnded && !locked) {
      timerLeft = Math.max(0, timerLeft - dt)
      barEl.style.width = `${Math.max(0, Math.min(100, (timerLeft / Math.max(0.1, timerMax)) * 100))}%`
      if (timerLeft <= 0) {
        if (round === 1 || round === 2 || round === 5) {
          answerBuzzer(-1, qDeck[round === 1 ? 0 : round === 2 ? 1 : 2], round === 5 ? 2 : 1)
        } else if (round === 3) {
          answerDisOrDat(null)
        } else if (round === 4) {
          if (bluffPhase === "lie") {
            bluffPhase = "vote"
            timerMax = 15
            timerLeft = 15
            prepareBluffOptions()
            renderBluffRound()
          } else {
            answerBluff(-1)
          }
        } else if (round === 6) {
          attackIdx++
          renderAttackRound()
        }
      }
    }

    const partyText =
      partyMode && remotePlayers.length
        ? ` · Room: ${remotePlayers.map((p) => `${p.id === selfId ? "You" : p.name} (${p.trivia.score})`).join(", ")}`
        : ""
    footEl.textContent = `Score: ${score} · Best: ${Math.max(bestScore, score)} · Round ${Math.min(6, round)}/6${partyText}`

    // Animate 3D courtyard stage, reactive lighting, and confetti
    const nowSec = now * 0.001
    stageFlashTimer = Math.max(0, stageFlashTimer - dt)
    if (stageFlashTimer <= 0) stageFlashKind = "none"

    const tension = (!showEnded && !locked && timerLeft <= 3.0) || activeScrewTarget === selfId
    spotCones.forEach((cone, idx) => {
      cone.rotation.z = Math.sin(nowSec * (tension ? 3.2 : 0.9) + idx * Math.PI) * 0.35
    })
    if (stageFlashKind === "wrong") {
      stageWash.color.set("#ff4838")
      stageWash.intensity = 10
      spotConeMats.forEach((m) => {
        m.color.set("#ff4838")
        m.opacity = 0.2
      })
    } else if (stageFlashKind === "right") {
      stageWash.color.set("#ffe68a")
      stageWash.intensity = 30
      spotConeMats.forEach((m) => {
        m.color.set("#ffe68a")
        m.opacity = 0.24
      })
    } else if (tension) {
      const pulse = 0.5 + 0.5 * Math.sin(nowSec * 10)
      stageWash.color.set("#ff7744")
      stageWash.intensity = 14 + pulse * 12
      spotConeMats.forEach((m) => {
        m.color.set("#ff8844")
        m.opacity = 0.14 + pulse * 0.1
      })
    } else {
      stageWash.color.set("#ffd68a")
      stageWash.intensity = 22
      spotConeMats.forEach((m) => {
        m.color.set("#ffe4a0")
        m.opacity = 0.14
      })
    }

    let anyConfetti = false
    for (let i = 0; i < confettiCount; i++) {
      const cv = confettiVel[i]
      if (cv.life > 0) {
        anyConfetti = true
        cv.life -= dt
        confettiPos[i * 3] += cv.vx * dt
        confettiPos[i * 3 + 1] += cv.vy * dt
        confettiPos[i * 3 + 2] += cv.vz * dt
      } else {
        confettiPos[i * 3 + 1] = -20
      }
    }
    confettiPoints.visible = anyConfetti
    if (anyConfetti) confettiGeo.attributes.position.needsUpdate = true

    renderer.render(scene, camera)
    raf = requestAnimationFrame(frame)
  }

  function cleanup(): void {
    showEnded = true
    cancelAnimationFrame(raf)
    resizeObs.disconnect()
    for (const id of pendingTimeouts) window.clearTimeout(id)
    pendingTimeouts.clear()
    if (closeStream) closeStream()
    if (pollTimer) window.clearInterval(pollTimer)
    sbLobby.dispose()
    window.removeEventListener("keydown", onKeyDown, true)
    if (audioCtx) void audioCtx.close().catch(() => {})
    scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
        const meshObj = obj as unknown as {
          geometry?: { dispose?: () => void }
          material?: THREE.Material | THREE.Material[]
        }
        meshObj.geometry?.dispose?.()
        const mats = Array.isArray(meshObj.material) ? meshObj.material : [meshObj.material]
        for (const m of mats) {
          if (!m) continue
          for (const val of Object.values(m)) {
            if (val && typeof val === "object" && "isTexture" in val) {
              ;(val as { dispose?: () => void }).dispose?.()
            }
          }
          ;(m as unknown as { dispose?: () => void }).dispose?.()
        }
      }
    })
    ;(renderer as unknown as { dispose?: () => void }).dispose?.()
    unmountMinigameOverlay(overlay)
  }

  raf = requestAnimationFrame(frame)
  return cleanup
}
