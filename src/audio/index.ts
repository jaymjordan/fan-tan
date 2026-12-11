import {
  getVolume,
  isMuted,
  playChime,
  setMuted,
  setTune,
  setVolume,
  unlockAudio,
  updateAmbience,
} from "../game/audio"
import type { AmbienceState, GamePluginContext } from "../game/hooks"

export type AudioChimeKind = "clue" | "quest" | "door" | "choice" | "hearts"

export type AudioBridge = {
  updateAmbience: (state: AmbienceState) => void
  setVolume: (next: number) => void
  getVolume: () => number
  playChime: (kind: AudioChimeKind) => void
  setTune: (next: string) => void
  isMuted: () => boolean
  setMuted: (next: boolean) => void
  unlockAudio: () => void
}

export { getVolume, playChime, setVolume, updateAmbience }

export function initAudioFeature(ctx: GamePluginContext): AudioBridge {
  // Re-apply persisted volume so gain state matches storage on boot.
  setVolume(getVolume())

  const unlockOnce = () => {
    unlockAudio()
  }
  ctx.root.addEventListener("pointerdown", unlockOnce, { once: true, passive: true })
  ctx.root.addEventListener("keydown", unlockOnce, { once: true })

  // Keep the pause-menu volume slider's accessible label in sync with the current level.
  const syncVolumeLabel = () => {
    const slider = ctx.root.querySelector<HTMLInputElement>('[data-act="volume"]')
    if (!slider) return
    const pct = Math.round(getVolume() * 100)
    slider.setAttribute("aria-label", "Master volume")
    slider.setAttribute("aria-valuetext", isMuted() ? "Muted" : `${pct}%`)
  }
  syncVolumeLabel()

  ctx.root.addEventListener("input", (event) => {
    const el = event.target as HTMLInputElement | null
    if (el?.dataset.act !== "volume") return
    const next = Math.max(0, Math.min(1, Number(el.value) / 100))
    setVolume(next)
    syncVolumeLabel()
  })

  return {
    updateAmbience: (state) => updateAmbience(state),
    setVolume: (next) => {
      setVolume(next)
      syncVolumeLabel()
    },
    getVolume: () => getVolume(),
    playChime: (kind) => playChime(kind),
    setTune: (next) => setTune(next),
    isMuted: () => isMuted(),
    setMuted: (next) => {
      setMuted(next)
      syncVolumeLabel()
    },
    unlockAudio: () => unlockAudio(),
  }
}
