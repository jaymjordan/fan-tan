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

export type JoystickAxis = "both" | "x"

export interface JoystickSample {
  x: number
  y: number
  rawX: number
  rawY: number
  px: number
  py: number
}

const JOYSTICK_TRAVEL_RADIUS = 0.42

/**
 * Normalizes a pointer offset relative to a joystick element's centre using the
 * same 0.42 travel radius and deadzone curve as the main Victoria thumbstick.
 */
export function computeJoystickVector(
  dxNorm: number,
  dyNorm: number,
  width: number,
  height: number,
  axis: JoystickAxis = "both",
  deadzone = 0.12,
): JoystickSample {
  const safeW = Math.max(1, width)
  const safeH = Math.max(1, height)
  const dz = Math.max(0, Math.min(0.6, deadzone))
  const inX = Number.isFinite(dxNorm) ? dxNorm : 0
  const inY = axis === "x" ? 0 : Number.isFinite(dyNorm) ? dyNorm : 0

  let clampedX = inX
  let clampedY = inY
  if (axis === "x") {
    clampedX = Math.max(-JOYSTICK_TRAVEL_RADIUS, Math.min(JOYSTICK_TRAVEL_RADIUS, inX))
    clampedY = 0
  } else {
    const len = Math.hypot(inX, inY)
    if (len > JOYSTICK_TRAVEL_RADIUS) {
      const s = JOYSTICK_TRAVEL_RADIUS / len
      clampedX = inX * s
      clampedY = inY * s
    }
  }

  const rawX = clampedX / JOYSTICK_TRAVEL_RADIUS
  const rawY = axis === "x" ? 0 : clampedY / JOYSTICK_TRAVEL_RADIUS
  const rawMag = axis === "x" ? Math.abs(rawX) : Math.hypot(rawX, rawY)

  let x = 0
  let y = 0
  if (rawMag > dz) {
    const scaled = Math.min(1, (rawMag - dz) / Math.max(0.01, 1 - dz))
    if (axis === "x") {
      x = Math.sign(rawX) * scaled
      y = 0
    } else {
      x = (rawX / rawMag) * scaled
      y = (rawY / rawMag) * scaled
    }
  }

  return {
    x,
    y,
    rawX,
    rawY,
    px: clampedX * safeW,
    py: clampedY * safeH,
  }
}

/**
 * Renders the shared virtual thumbstick / horizontal slider markup styled to
 * match the main Victoria game's `.stick` / `.nub` control.
 */
export function renderMinigameJoystickMarkup(
  dataAttr: string,
  opts?: { axis?: JoystickAxis; ariaLabel?: string },
): string {
  const axis = opts?.axis ?? "both"
  const label = opts?.ariaLabel ?? (axis === "x" ? "Slide left or right" : "Move")
  const cls = axis === "x" ? "mg-stick mg-stick-x" : "mg-stick"
  return `<div class="${cls}" ${dataAttr} role="slider" aria-label="${label}" aria-valuemin="-1" aria-valuemax="1" aria-valuenow="0"><div class="mg-stick-track"></div><div class="mg-stick-nub"></div></div>`
}

/**
 * Multi-touch-safe pointer-capture binding for the shared minigame joystick or slider.
 * Tracks only the pointer that began on the stick so right-thumb action buttons work simultaneously.
 */
export function bindMinigameJoystick(
  el: Element,
  onChange: (vec: { x: number; y: number }) => void,
  opts?: { axis?: JoystickAxis; deadzone?: number },
): () => void {
  const axis = opts?.axis ?? "both"
  const deadzone = opts?.deadzone ?? 0.12
  const nub = el.querySelector<HTMLElement>(".mg-stick-nub")
  let activePointerId: number | null = null

  const reset = (): void => {
    activePointerId = null
    el.classList.remove("is-active")
    el.setAttribute("aria-valuenow", "0")
    if (nub) nub.style.transform = "translate(0px, 0px)"
    onChange({ x: 0, y: 0 })
  }

  const updateFromEvent = (pe: PointerEvent): void => {
    const rect = el.getBoundingClientRect()
    const dxNorm = (pe.clientX - rect.left) / Math.max(1, rect.width) - 0.5
    const dyNorm = (pe.clientY - rect.top) / Math.max(1, rect.height) - 0.5
    const sample = computeJoystickVector(dxNorm, dyNorm, rect.width, rect.height, axis, deadzone)
    if (nub) {
      nub.style.transform = `translate(${sample.px.toFixed(1)}px, ${sample.py.toFixed(1)}px)`
    }
    el.setAttribute("aria-valuenow", sample.x.toFixed(2))
    onChange({ x: sample.x, y: sample.y })
  }

  const onDown = (ev: Event): void => {
    const pe = ev as PointerEvent
    if (activePointerId !== null) return
    pe.preventDefault()
    activePointerId = pe.pointerId
    el.classList.add("is-active")
    try {
      ;(el as HTMLElement).setPointerCapture?.(pe.pointerId)
    } catch {
      /* ignore */
    }
    updateFromEvent(pe)
  }

  const onMove = (ev: Event): void => {
    const pe = ev as PointerEvent
    if (pe.pointerId !== activePointerId) return
    pe.preventDefault()
    updateFromEvent(pe)
  }

  const onUp = (ev: Event): void => {
    const pe = ev as PointerEvent
    if (pe.pointerId !== activePointerId) return
    reset()
  }

  const onCancel = (): void => {
    if (activePointerId === null) return
    reset()
  }

  el.addEventListener("pointerdown", onDown)
  el.addEventListener("pointermove", onMove)
  el.addEventListener("pointerup", onUp)
  el.addEventListener("pointercancel", onCancel)
  el.addEventListener("lostpointercapture", onUp)
  return () => {
    el.removeEventListener("pointerdown", onDown)
    el.removeEventListener("pointermove", onMove)
    el.removeEventListener("pointerup", onUp)
    el.removeEventListener("pointercancel", onCancel)
    el.removeEventListener("lostpointercapture", onUp)
    if (activePointerId !== null) reset()
  }
}
