/** Original triangle-wave loops and gentle Web Audio chimes. No songs you already know. */

const TUNES: Record<string, number[]> = {
  home: [262, 294, 330, 392, 330, 294, 262, 220, 196, 220, 262, 294],
  alley: [220, 262, 294, 330, 294, 262, 220, 196, 174, 196, 220, 262],
  bus: [196, 220, 247, 220, 196, 174, 196, 220],
  school: [330, 349, 392, 349, 330, 294, 330, 392],
  rehearsal: [196, 233, 196, 174, 165, 196, 220, 174],
}

let ctx: AudioContext | null = null
let timer = 0
let step = 0
let tune: keyof typeof TUNES = "home"
let muted = false

function context(): AudioContext | null {
  if (typeof window === "undefined") return null
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctx) return null
  if (!ctx) ctx = new Ctx()
  return ctx
}

function playNotes(notes: { freq: number; delay: number; dur: number; vol?: number; type?: OscillatorType }[]): void {
  if (muted) return
  const audio = context()
  if (!audio) return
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
    gain.connect(audio.destination)
    osc.start(start)
    osc.stop(end + 0.03)
  }
}

function blip(): void {
  if (muted) return
  const audio = context()
  if (!audio) return
  const osc = audio.createOscillator()
  const gain = audio.createGain()
  const filter = audio.createBiquadFilter()
  osc.type = "triangle"
  osc.frequency.value = TUNES[tune][step % TUNES[tune].length]
  filter.type = "lowpass"
  filter.frequency.value = 920
  const now = audio.currentTime
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.exponentialRampToValueAtTime(0.03, now + 0.04)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42)
  osc.connect(filter)
  filter.connect(gain)
  gain.connect(audio.destination)
  osc.start()
  osc.stop(now + 0.45)
  step += 1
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
    playNotes([{ freq: 220, delay: 0, dur: 0.12, vol: 0.03 }])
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
    // Held rest before the room answers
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

export function setMuted(next: boolean): void {
  muted = next
  try {
    localStorage.setItem("lantern-days-mute", next ? "1" : "0")
  } catch {
    /* ignore */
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
  if (!timer) timer = window.setInterval(blip, 520)
}
