import { isPhoneDevice } from "../world/memory"

export interface HorizontalFramingOptions {
  aspect: number
  baseFov: number
  narrowFov: number
  narrowAspect?: number
  minHalfWidth: number
  minDistance: number
  maxDistance: number
}

export interface HorizontalFramingResult {
  fov: number
  distance: number
}

/**
 * Mounts a standalone full-viewport (`100vw x 100dvh`) minigame shell directly on `document.body`
 * so the minigame escapes `#app` padding, main-game HUD chrome, and inset cards.
 */
export function mountMinigameOverlay(extraClass = "", ariaLabel?: string): HTMLDivElement {
  const overlay = document.createElement("div")
  overlay.className = extraClass ? `minigame-overlay mg-shell ${extraClass}` : "minigame-overlay mg-shell"
  overlay.setAttribute("role", "dialog")
  if (ariaLabel) overlay.setAttribute("aria-label", ariaLabel)
  document.body.classList.add("minigame-active")
  document.body.appendChild(overlay)
  return overlay
}

/**
 * Removes a minigame overlay and clears `minigame-active` once no overlays remain.
 */
export function unmountMinigameOverlay(overlay: HTMLElement): void {
  overlay.remove()
  if (typeof document !== "undefined" && !document.querySelector(".minigame-overlay")) {
    document.body.classList.remove("minigame-active")
  }
}

/**
 * Caps minigame pixel ratio to 1.0 on phones to stay inside iPhone Safari GPU memory budgets.
 */
export function minigamePixelRatio(): number {
  if (isPhoneDevice()) return 1
  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1
  return Math.min(dpr, 1.5)
}

/**
 * Caps minigame shadow map resolution to 512 on phones and 1024 on desktop.
 */
export function minigameShadowMapSize(): number {
  return isPhoneDevice() ? 512 : 1024
}

/**
 * Computes a responsive vertical FOV and camera distance so a playfield of half-width
 * `minHalfWidth` stays cleanly visible on narrow portrait phone screens without shrinking the canvas.
 */
export function fitCameraForHorizontalSpan(opts: HorizontalFramingOptions): HorizontalFramingResult {
  const aspect = Math.max(0.32, Number.isFinite(opts.aspect) ? opts.aspect : 1)
  const narrowAspect = opts.narrowAspect ?? 0.95
  const t = Math.max(0, Math.min(1, (narrowAspect - aspect) / Math.max(0.01, narrowAspect - 0.45)))
  const fov = opts.baseFov + (opts.narrowFov - opts.baseFov) * t
  const halfFovRad = (fov * Math.PI) / 360
  const needed = opts.minHalfWidth / Math.max(0.001, Math.tan(halfFovRad) * aspect)
  const distance = Math.max(opts.minDistance, Math.min(opts.maxDistance, needed))
  return { fov, distance }
}

/**
 * Multi-touch-safe pointer hold binding for mobile arcade buttons.
 * Tracks active pointer IDs so dragging a second thumb onto another pad never cancels the first.
 */
export function bindHoldButton(el: Element, onChange: (held: boolean) => void): () => void {
  const active = new Set<number>()
  const setActive = (held: boolean): void => {
    el.classList.toggle("is-active", held)
    onChange(held)
  }
  const onDown = (ev: Event): void => {
    const pe = ev as PointerEvent
    pe.preventDefault()
    active.add(pe.pointerId)
    try {
      ;(el as HTMLElement).setPointerCapture?.(pe.pointerId)
    } catch {
      /* ignore */
    }
    if (active.size === 1) setActive(true)
  }
  const onUp = (ev: Event): void => {
    const pe = ev as PointerEvent
    if (!active.delete(pe.pointerId)) return
    if (active.size === 0) setActive(false)
  }
  const onCancel = (): void => {
    if (active.size === 0) return
    active.clear()
    setActive(false)
  }
  el.addEventListener("pointerdown", onDown)
  el.addEventListener("pointerup", onUp)
  el.addEventListener("pointercancel", onCancel)
  el.addEventListener("lostpointercapture", onUp)
  return () => {
    el.removeEventListener("pointerdown", onDown)
    el.removeEventListener("pointerup", onUp)
    el.removeEventListener("pointercancel", onCancel)
    el.removeEventListener("lostpointercapture", onUp)
    if (active.size > 0) {
      active.clear()
      setActive(false)
    }
  }
}
