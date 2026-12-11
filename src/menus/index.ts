import type { GamePluginContext } from "../game/hooks"

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), input:not([disabled]), [href], select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

function visibleFocusable(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hidden && el.offsetParent !== null,
  )
}

export function initMenusFeature(ctx: GamePluginContext): void {
  const titleEl = ctx.root.querySelector<HTMLElement>('[data-screen="title"]')
  const pauseEl = ctx.root.querySelector<HTMLElement>(".pause-menu")
  const canvas = ctx.root.querySelector<HTMLCanvasElement>("canvas")

  if (titleEl) {
    titleEl.setAttribute("aria-label", "Title screen")
  }

  if (pauseEl) {
    pauseEl.setAttribute("role", "dialog")
    pauseEl.setAttribute("aria-modal", "true")
    const heading = pauseEl.querySelector<HTMLElement>("h2")
    if (heading) {
      if (!heading.id) heading.id = "pause-menu-title"
      pauseEl.setAttribute("aria-labelledby", heading.id)
    } else {
      pauseEl.setAttribute("aria-label", "Paused")
    }
  }

  let wasPauseOpen = pauseEl ? !pauseEl.hidden : false
  let lastTitleActive = titleEl ? titleEl.classList.contains("on") : false

  const focusTitleDefault = () => {
    if (!titleEl || !titleEl.classList.contains("on")) return
    const active = document.activeElement as HTMLElement | null
    if (active && titleEl.contains(active)) return
    const nameInput = titleEl.querySelector<HTMLInputElement>("#name")
    const target =
      (nameInput && !nameInput.value ? nameInput : null) ??
      titleEl.querySelector<HTMLElement>('[data-act="continue"]') ??
      titleEl.querySelector<HTMLElement>('[data-act="begin"]') ??
      visibleFocusable(titleEl)[0]
    target?.focus({ preventScroll: true })
  }

  const syncPauseFocus = () => {
    if (!pauseEl) return
    const isOpen = !pauseEl.hidden
    if (isOpen === wasPauseOpen) return
    wasPauseOpen = isOpen
    if (isOpen) {
      const resumeBtn = pauseEl.querySelector<HTMLElement>('[data-act="resume-play"]')
      const target = resumeBtn ?? visibleFocusable(pauseEl)[0]
      target?.focus({ preventScroll: true })
    } else {
      canvas?.focus({ preventScroll: true })
    }
  }

  if (pauseEl) {
    const pauseObserver = new MutationObserver(() => {
      syncPauseFocus()
    })
    pauseObserver.observe(pauseEl, { attributes: true, attributeFilter: ["hidden"] })
  }

  if (titleEl) {
    const titleObserver = new MutationObserver(() => {
      const isTitleActive = titleEl.classList.contains("on")
      if (isTitleActive && (!lastTitleActive || !titleEl.contains(document.activeElement))) {
        queueMicrotask(focusTitleDefault)
      }
      lastTitleActive = isTitleActive
    })
    titleObserver.observe(titleEl, {
      attributes: true,
      attributeFilter: ["class"],
      childList: true,
    })
  }

  // Trap Tab navigation inside the pause dialog while it is open.
  ctx.registerKeyHook((event) => {
    if (event.type !== "keydown") return false
    if (!pauseEl || pauseEl.hidden) return false
    if (event.key !== "Tab") return false

    const items = visibleFocusable(pauseEl)
    if (items.length === 0) return false

    const first = items[0]
    const last = items[items.length - 1]
    const active = document.activeElement as HTMLElement | null

    if (event.shiftKey) {
      if (!active || active === first || !pauseEl.contains(active)) {
        event.preventDefault()
        last.focus({ preventScroll: true })
        return true
      }
    } else if (!active || active === last || !pauseEl.contains(active)) {
      event.preventDefault()
      first.focus({ preventScroll: true })
      return true
    }

    return false
  })
}
