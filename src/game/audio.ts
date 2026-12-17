/** Original triangle-wave loops, Web Audio chimes, and procedural rain/bus/food-court ambience. */

const TUNES: Record<string, number[]> = {
  home: [262, 294, 330, 392, 330, 294, 262, 220, 196, 220, 262, 294],
  alley: [220, 262, 294, 330, 294, 262, 220, 196, 174, 196, 220, 262],
  bus: [196, 220, 247, 220, 196, 174, 196, 220],
  school: [330, 349, 392, 349, 330, 294, 330, 392],
  rehearsal: [196, 233, 196, 174, 165, 196, 220, 174],
}

let ctx: AudioContext | null = null
let masterGain: GainNode | null = null
let rainGain: GainNode | null = null
let rainFilter: BiquadFilterNode | null = null
let busGain: GainNode | null = null
let murmurGain: GainNode | null = null
let ambienceReady = false
let timer = 0
let step = 0
let tune: keyof typeof TUNES = "home"
let muted = false
let volume = 0.75

try {
  const rawVol = localStorage.getItem("fan-tan-volume")
  if (rawVol !== null) {
    const savedVol = Number(rawVol)
    if (Number.isFinite(savedVol) && savedVol >= 0 && savedVol <= 1) volume = savedVol
  }
} catch {
  /* ignore */
}

function context(): AudioContext | null {
  if (typeof window === "undefined") return null
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctx) return null
  if (!ctx) {
    ctx = new Ctx()
    masterGain = ctx.createGain()
    masterGain.gain.value = muted ? 0 : volume
    masterGain.connect(ctx.destination)
  }
  return ctx
}

function destination(): AudioNode | null {
  context()
  return masterGain
}

function ensureAmbience(): void {
  if (ambienceReady) return
  const audio = context()
  const dest = destination()
  if (!audio || !dest) return
  ambienceReady = true

  // 2-second pink-ish noise buffer for rain & soft food-court murmur
  const len = audio.sampleRate * 2
  const buf = audio.createBuffer(1, len, audio.sampleRate)
  const data = buf.getChannelData(0)
  let b0 = 0
  let b1 = 0
  let b2 = 0
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1
    b0 = 0.997 * b0 + white * 0.029
    b1 = 0.985 * b1 + white * 0.032
    b2 = 0.95 * b2 + white * 0.048
    data[i] = (b0 + b1 + b2 + white * 0.18) * 0.35
  }

  const rainSrc = audio.createBufferSource()
  rainSrc.buffer = buf
  rainSrc.loop = true
  rainFilter = audio.createBiquadFilter()
  rainFilter.type = "lowpass"
  rainFilter.frequency.value = 900
  rainGain = audio.createGain()
  rainGain.gain.value = 0
  rainSrc.connect(rainFilter)
  rainFilter.connect(rainGain)
  rainGain.connect(dest)
  rainSrc.start()

  const murmurSrc = audio.createBufferSource()
  murmurSrc.buffer = buf
  murmurSrc.loop = true
  const murmurFilter = audio.createBiquadFilter()
  murmurFilter.type = "bandpass"
  murmurFilter.frequency.value = 420
  murmurFilter.Q.value = 0.7
  murmurGain = audio.createGain()
  murmurGain.gain.value = 0
  murmurSrc.connect(murmurFilter)
  murmurFilter.connect(murmurGain)
  murmurGain.connect(dest)
  murmurSrc.start()

  const busOsc = audio.createOscillator()
  busOsc.type = "sawtooth"
  busOsc.frequency.value = 54
  const busFilter = audio.createBiquadFilter()
  busFilter.type = "lowpass"
  busFilter.frequency.value = 135
  busGain = audio.createGain()
  busGain.gain.value = 0
  busOsc.connect(busFilter)
  busFilter.connect(busGain)
  busGain.connect(dest)
  busOsc.start()
}

function playNotes(notes: { freq: number; delay: number; dur: number; vol?: number; type?: OscillatorType }[]): void {
  if (muted) return
  const audio = context()
  const dest = destination()
  if (!audio || !dest) return
  if (audio.state === "suspended") void audio.resume()
  const base = audio.currentTime
  for (const note of notes) {
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    const filter = audio.createBiquadFilter()
    osc.type = note.type ?? "triangle"
    osc.frequency.value = note.freq
    filter.type = "lowpass"
    filter.frequency.value = 1150
    const start = base + note.delay
    const end = start + note.dur
    const peak = note.vol ?? 0.045
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(peak, start + 0.03)
    gain.gain.exponentialRampToValueAtTime(0.0001, end)
    osc.connect(filter)
    filter.connect(gain)
    gain.connect(dest)
    osc.start(start)
    osc.stop(end + 0.03)
  }
}

function blip(): void {
  if (muted) return
  const audio = context()
  const dest = destination()
  if (!audio || !dest) return
  const osc = audio.createOscillator()
  const gain = audio.createGain()
  const filter = audio.createBiquadFilter()
  osc.type = "triangle"
  osc.frequency.value = TUNES[tune][step % TUNES[tune].length]
  filter.type = "lowpass"
  filter.frequency.value = 920
  const now = audio.currentTime
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.exponentialRampToValueAtTime(0.028, now + 0.04)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42)
  osc.connect(filter)
  filter.connect(gain)
  gain.connect(dest)
  osc.start()
  osc.stop(now + 0.45)
  step += 1
}

export function updateAmbience(opts: {
  rainStrength: number
  indoors: boolean
  ridingBus: boolean
  watchingRain: boolean
}): void {
  if (!ambienceReady || !ctx) return
  const now = ctx.currentTime
  if (masterGain) {
    const targetMaster = muted ? 0 : opts.watchingRain ? volume * 0.65 : volume
    masterGain.gain.setTargetAtTime(targetMaster, now, 0.35)
  }
  if (rainGain && rainFilter) {
    const targetRain = opts.rainStrength * (opts.indoors && !opts.watchingRain ? 0.035 : opts.watchingRain ? 0.085 : 0.075)
    const targetFreq = opts.indoors || opts.watchingRain ? 420 : 980
    rainGain.gain.setTargetAtTime(targetRain, now, 0.25)
    rainFilter.frequency.setTargetAtTime(targetFreq, now, 0.25)
  }
  if (busGain) {
    busGain.gain.setTargetAtTime(opts.ridingBus ? 0.04 : 0, now, 0.25)
  }
  if (murmurGain) {
    murmurGain.gain.setTargetAtTime(opts.indoors && !opts.watchingRain ? 0.025 : 0, now, 0.3)
  }
}

export function playChime(kind: "clue" | "quest" | "door" | "choice" | "hearts"): void {
  if (kind === "clue") {
    playNotes([
      { freq: 392, delay: 0, dur: 0.22, vol: 0.045 },
      { freq: 493.88, delay: 0.12, dur: 0.24, vol: 0.048 },
      { freq: 587.33, delay: 0.24, dur: 0.45, vol: 0.055 },
    ])
  } else if (kind === "quest") {
    playNotes([
      { freq: 330, delay: 0, dur: 0.18, vol: 0.04 },
      { freq: 523.25, delay: 0.13, dur: 0.36, vol: 0.048 },
    ])
  } else if (kind === "hearts") {
    playNotes([
      { freq: 523.25, delay: 0, dur: 0.18, vol: 0.04, type: "sine" },
      { freq: 659.25, delay: 0.1, dur: 0.28, vol: 0.045, type: "sine" },
    ])
  } else if (kind === "door") {
    playNotes([
      { freq: 220, delay: 0, dur: 0.12, vol: 0.03 },
      { freq: 293.66, delay: 0.1, dur: 0.18, vol: 0.025, type: "sine" },
    ])
  } else {
    playNotes([{ freq: 440, delay: 0, dur: 0.09, vol: 0.025 }])
  }
}

/** Original four-note motif and its completed Christmas Eve phrase. */
export function playMotif(kind: "fourNotes" | "sixteenBars" | "lanternSong"): void {
  if (kind === "fourNotes") {
    playNotes([
      { freq: 293.66, delay: 0.05, dur: 0.38, vol: 0.05 },
      { freq: 329.63, delay: 0.45, dur: 0.38, vol: 0.05 },
      { freq: 392.0, delay: 0.85, dur: 0.38, vol: 0.05 },
      { freq: 369.99, delay: 1.25, dur: 0.72, vol: 0.055 },
    ])
    return
  }
  if (kind === "sixteenBars") {
    playNotes([
      { freq: 293.66, delay: 0.05, dur: 0.32, vol: 0.048 },
      { freq: 329.63, delay: 0.38, dur: 0.32, vol: 0.048 },
      { freq: 392.0, delay: 0.72, dur: 0.36, vol: 0.052 },
      { freq: 440.0, delay: 1.12, dur: 0.42, vol: 0.052 },
      { freq: 392.0, delay: 1.62, dur: 0.65, vol: 0.05 },
    ])
    return
  }
  playNotes([
    { freq: 293.66, delay: 0.05, dur: 0.36, vol: 0.05 },
    { freq: 329.63, delay: 0.42, dur: 0.36, vol: 0.05 },
    { freq: 392.0, delay: 0.80, dur: 0.36, vol: 0.055 },
    { freq: 369.99, delay: 1.18, dur: 0.62, vol: 0.055 },
    { freq: 392.0, delay: 2.05, dur: 0.36, vol: 0.055 },
    { freq: 440.0, delay: 2.42, dur: 0.38, vol: 0.06 },
    { freq: 493.88, delay: 2.82, dur: 0.42, vol: 0.06 },
    { freq: 587.33, delay: 3.26, dur: 0.95, vol: 0.065 },
  ])
}

export function setTune(next: string): void {
  if (next in TUNES && next !== tune) {
    tune = next as keyof typeof TUNES
    step = 0
  }
}

export function isMuted(): boolean {
  return muted
}

export function getVolume(): number {
  return volume
}

export function setVolume(next: number): void {
  volume = Math.max(0, Math.min(1, next))
  try {
    localStorage.setItem("fan-tan-volume", String(volume))
  } catch {
    /* ignore */
  }
  if (masterGain && ctx) {
    masterGain.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.08)
  }
}

export function setMuted(next: boolean): void {
  muted = next
  try {
    localStorage.setItem("lantern-days-mute", next ? "1" : "0")
  } catch {
    /* ignore */
  }
  if (masterGain && ctx) {
    masterGain.gain.setTargetAtTime(next ? 0 : volume, ctx.currentTime, 0.08)
  }
  if (next && timer) {
    window.clearInterval(timer)
    timer = 0
  }
}

export function loadMute(): boolean {
  try {
    muted = localStorage.getItem("lantern-days-mute") === "1"
  } catch {
    muted = false
  }
  return muted
}

/** Call from a tap or key. Browsers stay quiet until then. */
export function unlockAudio(): void {
  if (muted) return
  const audio = context()
  if (!audio) return
  if (audio.state === "suspended") void audio.resume()
  ensureAmbience()
  if (!timer) timer = window.setInterval(blip, 520)
}

let lastStudioCue = -99
let lastMarketCue = -99
let lastHarbourCue = -99

/** Plays subtle diegetic spatial cues near Voice Studio, Market Square, and the Inner Harbour. */
export function updateSpatialAudio(px: number, pz: number, nowSec: number, indoors: boolean): void {
  if (muted || !ambienceReady || !ctx || ctx.state !== "running") return

  // Voice Studio piano scales (softly muffled outside, warmer inside)
  const studioDist = Math.hypot(px + 73.5, pz + 58.0)
  if (studioDist < 18 && nowSec - lastStudioCue > 9.5) {
    lastStudioCue = nowSec
    const atten = (1 - studioDist / 18) * (indoors ? 0.022 : 0.011)
    playNotes([
      { freq: 261.63, delay: 0.0, dur: 0.34, vol: atten, type: "sine" },
      { freq: 293.66, delay: 0.38, dur: 0.34, vol: atten, type: "sine" },
      { freq: 329.63, delay: 0.76, dur: 0.34, vol: atten, type: "sine" },
      { freq: 392.0, delay: 1.14, dur: 0.52, vol: atten * 0.9, type: "sine" },
    ])
  }

  // Market Square busking acoustic arpeggio
  const marketDist = Math.hypot(px + 42, pz - 76)
  if (!indoors && marketDist < 28 && nowSec - lastMarketCue > 11.5) {
    lastMarketCue = nowSec
    const atten = (1 - marketDist / 28) * 0.016
    playNotes([
      { freq: 196.0, delay: 0.0, dur: 0.36, vol: atten, type: "triangle" },
      { freq: 246.94, delay: 0.24, dur: 0.34, vol: atten, type: "triangle" },
      { freq: 293.66, delay: 0.48, dur: 0.34, vol: atten, type: "triangle" },
      { freq: 392.0, delay: 0.72, dur: 0.48, vol: atten * 0.85, type: "triangle" },
    ])
  }

  // Distant Inner Harbour ferry horn
  if (!indoors && pz > 300 && nowSec - lastHarbourCue > 28) {
    lastHarbourCue = nowSec
    const atten = Math.min(1, (pz - 300) / 140) * 0.014
    playNotes([
      { freq: 98.0, delay: 0.0, dur: 1.35, vol: atten, type: "sine" },
      { freq: 146.83, delay: 0.08, dur: 1.25, vol: atten * 0.65, type: "sine" },
    ])
  }
}
