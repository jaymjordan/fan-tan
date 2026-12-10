export type Control = "w" | "a" | "s" | "d" | "interact" | "journal" | "mute" | "escape"

/** Preserve analogue stick distance after normalizing direction. */
export function movementStrength(length: number): number {
  return Math.max(0, Math.min(1, (length - 0.12) / 0.88))
}

/** Physical WASD and arrows, plus the letter those keys produce, so Caps Lock and AZERTY both move her. */
export function controlFrom(code: string, key: string): Control | null {
  switch (code) {
    case "KeyW":
    case "ArrowUp":
      return "w"
    case "KeyA":
    case "ArrowLeft":
      return "a"
    case "KeyS":
    case "ArrowDown":
      return "s"
    case "KeyD":
    case "ArrowRight":
      return "d"
    case "Space":
    case "Enter":
    case "NumpadEnter":
    case "KeyE":
      return "interact"
    case "KeyJ":
      return "journal"
    case "KeyM":
      return "mute"
    case "Escape":
      return "escape"
    default: {
      const typed = key.toLowerCase()
      if (typed === "w" || typed === "arrowup") return "w"
      if (typed === "a" || typed === "arrowleft") return "a"
      if (typed === "s" || typed === "arrowdown") return "s"
      if (typed === "d" || typed === "arrowright") return "d"
      if (typed === " " || typed === "enter" || typed === "e") return "interact"
      if (typed === "j") return "journal"
      if (typed === "m") return "mute"
      if (typed === "escape") return "escape"
      return null
    }
  }
}

/** True only when she is actually typing in a field that is on screen. Hidden name and PIN fields do not count. */
export function isTyping(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false
  if (el.isContentEditable) return visible(el)
  const field = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement
  if (!field) return false
  return visible(el)
}

function visible(el: HTMLElement): boolean {
  if (!el.isConnected) return false
  if (el.closest("[hidden]")) return false
  const style = getComputedStyle(el)
  if (style.display === "none" || style.visibility === "hidden") return false
  let node: HTMLElement | null = el
  while (node) {
    const nodeStyle = getComputedStyle(node)
    if (nodeStyle.display === "none" || nodeStyle.visibility === "hidden") return false
    node = node.parentElement
  }
  return true
}
