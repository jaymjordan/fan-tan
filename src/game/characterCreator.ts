import {
  BASE_MODELS,
  COLOUR_SWATCHES,
  FAMILY_PRESETS,
  baseModelById,
  defaultCharacterSelection,
  familyPresetById,
  sanitizeCharacterName,
  selectionFromPreset,
  type CharacterSelection,
} from "../content/characters"
import { PASSPORT_SCARF_UNLOCKS } from "./publicMode"

export type CharacterCreatorOptions = {
  container: HTMLElement
  invitedAccess: boolean
  passportStampCount?: number
  initial: CharacterSelection
  onPreview: (draft: CharacterSelection) => void
  onSave: (finalSelection: CharacterSelection) => void
  onReset: () => void
  onCancel: (previous: CharacterSelection) => void
  onSpinChange: (angleRad: number) => void
}

export type CharacterCreatorHandle = {
  close(): void
  getDraft(): CharacterSelection
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
}

function cloneSelection(sel: CharacterSelection): CharacterSelection {
  return { ...sel }
}

/**
 * Mounts the Character Selector drawer inside the stage container.
 * Uses sculpted Mixamo GLB models only (no primitive attachments) and reuses the main
 * WebGL canvas via camera turntable callbacks so phones never open a second WebGL context.
 */
export function openCharacterCreator(opts: CharacterCreatorOptions): CharacterCreatorHandle {
  const original = cloneSelection(opts.initial)
  let draft = cloneSelection(opts.initial)
  let tab: "family" | "custom" =
    opts.invitedAccess && (draft.kind === "preset" || draft.baseModelId === "hero") ? "family" : "custom"
  let spinDeg = 0

  const root = document.createElement("aside")
  root.className = "char-creator"
  root.setAttribute("role", "dialog")
  root.setAttribute("aria-modal", "true")
  root.setAttribute("aria-label", "Character selector")
  opts.container.appendChild(root)

  const emitPreview = () => {
    opts.onPreview(cloneSelection(draft))
  }

  const stampCount = opts.passportStampCount ?? 0

  const renderScarfSwatches = (): string => `
    <div class="char-swatches" role="group" aria-label="Scarf colour">
      <button type="button" class="mini${draft.scarfColour === null ? " active" : ""}" data-scarf="none">None</button>
      ${COLOUR_SWATCHES.map(
        (swatch) =>
          `<button type="button" class="char-swatch${
            draft.scarfColour?.toLowerCase() === swatch.hex.toLowerCase() ? " active" : ""
          }" data-scarf="${swatch.hex}" title="${escapeHtml(swatch.name)}" aria-label="${escapeHtml(
            swatch.name,
          )}" style="background:${swatch.hex}"></button>`,
      ).join("")}
    </div>
    <div class="char-unlock-row">
      <span class="char-sub">Passport rewards (${stampCount} stamps):</span>
      <div class="char-swatches" role="group" aria-label="Passport reward scarf colours">
        ${PASSPORT_SCARF_UNLOCKS.map((reward) => {
          const unlocked = stampCount >= reward.requiredStamps
          const active = draft.scarfColour?.toLowerCase() === reward.hex.toLowerCase()
          const tip = unlocked
            ? `${reward.name} (Unlocked)`
            : `${reward.name} (Unlock at ${reward.requiredStamps} Passport stamps)`
          return `<button type="button" class="char-swatch${active ? " active" : ""}${unlocked ? "" : " locked"}" ${
            unlocked ? `data-scarf="${reward.hex}"` : "disabled"
          } title="${escapeHtml(tip)}" aria-label="${escapeHtml(tip)}" style="background:${reward.hex}">${
            unlocked ? "" : "🔒"
          }</button>`
        }).join("")}
      </div>
    </div>`

  const renderFamilyTab = (): string => {
    if (!opts.invitedAccess) {
      return `
        <div class="char-locked">
          <p class="eyebrow">Invited accounts</p>
          <h3>Family &amp; Friends Cast</h3>
          <p>The ${FAMILY_PRESETS.length} family and friends characters are reserved for invited accounts. You can still choose a Victoria character right now.</p>
          <button type="button" class="btn" data-cc-tab="custom">Choose a Character</button>
        </div>`
    }
    return `
      <p class="char-hint">Choose one of the ${FAMILY_PRESETS.length} family and friends characters. Each slot will automatically switch to its bespoke Mixamo GLB once added.</p>
      <div class="char-preset-grid">
        ${FAMILY_PRESETS.map((preset) => {
          const active = draft.kind === "preset" && draft.presetId === preset.id
          return `
            <button type="button" class="char-preset-card${active ? " active" : ""}" data-preset-id="${preset.id}">
              <span class="char-preset-badge">#${preset.slotNumber}</span>
              <strong>${escapeHtml(preset.name)}</strong>
              <small>${preset.heightM.toFixed(2)} m · ${preset.hasDedicatedGlb ? "Bespoke 3D" : "Mixamo Base"}</small>
              <span>${escapeHtml(preset.tagline)}</span>
            </button>`
        }).join("")}
      </div>
      <div class="char-section">
        <label class="char-label">Display name
          <input type="text" id="cc-name" maxlength="18" autocomplete="off" value="${escapeHtml(draft.name)}" />
        </label>
      </div>`
  }

  const renderCustomTab = (): string => {
    const activeBase = baseModelById(draft.baseModelId)
    return `
      <div class="char-section">
        <label class="char-label">Character name
          <input type="text" id="cc-name" maxlength="18" autocomplete="off" value="${escapeHtml(draft.name)}" />
        </label>
      </div>

      <div class="char-section">
        <span class="char-section-title">Character model</span>
        <div class="char-preset-grid">
          ${BASE_MODELS.map((m) => {
            const active = draft.kind === "custom" && draft.baseModelId === m.id
            return `
              <button type="button" class="char-preset-card${active ? " active" : ""}" data-base-model="${m.id}">
                <strong>${escapeHtml(m.label)}</strong>
                <small>${m.heightM.toFixed(2)} m</small>
                <span>${escapeHtml(m.blurb)}</span>
              </button>`
          }).join("")}
        </div>
        <p class="char-sub">${escapeHtml(activeBase.blurb)}</p>
      </div>

      <div class="char-section">
        <span class="char-section-title">Optional scarf</span>
        ${renderScarfSwatches()}
      </div>`
  }

  const render = () => {
    root.innerHTML = `
      <div class="char-header">
        <div>
          <p class="eyebrow">Victoria · Cast</p>
          <h2>Character</h2>
        </div>
        <div class="char-turn">
          <button type="button" class="mini" data-spin="-35" aria-label="Turn left">◀</button>
          <span>Turn</span>
          <button type="button" class="mini" data-spin="35" aria-label="Turn right">▶</button>
        </div>
      </div>
      <div class="char-tabs" role="tablist">
        <button type="button" role="tab" aria-selected="${tab === "family"}" class="${tab === "family" ? "active" : ""}" data-cc-tab="family">
          Family &amp; Friends${opts.invitedAccess ? ` (${FAMILY_PRESETS.length})` : ""}
        </button>
        <button type="button" role="tab" aria-selected="${tab === "custom"}" class="${tab === "custom" ? "active" : ""}" data-cc-tab="custom">
          Victoria Cast
        </button>
      </div>
      <div class="char-body">
        ${tab === "family" ? renderFamilyTab() : renderCustomTab()}
      </div>
      <div class="char-footer">
        <button type="button" class="mini" data-cc-act="reset" title="Restore original hero">Reset</button>
        <button type="button" class="btn ghost" data-cc-act="cancel">Cancel</button>
        <button type="button" class="btn" data-cc-act="save">Save</button>
      </div>
    `
  }

  const close = () => {
    root.remove()
  }

  root.addEventListener("input", (event) => {
    const el = event.target as HTMLInputElement | null
    if (el?.id === "cc-name") {
      draft.name = el.value.slice(0, 18)
    }
  })

  root.addEventListener("click", (event) => {
    const target = event.target as HTMLElement
    const tabBtn = target.closest<HTMLElement>("[data-cc-tab]")
    if (tabBtn?.dataset.ccTab === "family" || tabBtn?.dataset.ccTab === "custom") {
      tab = tabBtn.dataset.ccTab
      render()
      return
    }

    const spinBtn = target.closest<HTMLElement>("[data-spin]")
    if (spinBtn?.dataset.spin) {
      spinDeg = (spinDeg + Number(spinBtn.dataset.spin)) % 360
      opts.onSpinChange((spinDeg * Math.PI) / 180)
      return
    }

    const presetBtn = target.closest<HTMLElement>("[data-preset-id]")
    if (presetBtn?.dataset.presetId && opts.invitedAccess) {
      const preset = familyPresetById(presetBtn.dataset.presetId)
      if (preset) {
        draft = selectionFromPreset(preset)
        emitPreview()
        render()
      }
      return
    }

    const baseBtn = target.closest<HTMLElement>("[data-base-model]")
    if (baseBtn?.dataset.baseModel) {
      draft.kind = "custom"
      draft.presetId = null
      draft.baseModelId = baseBtn.dataset.baseModel
      emitPreview()
      render()
      return
    }

    const scarfBtn = target.closest<HTMLElement>("[data-scarf]")
    if (scarfBtn?.dataset.scarf) {
      draft.scarfColour = scarfBtn.dataset.scarf === "none" ? null : scarfBtn.dataset.scarf
      emitPreview()
      render()
      return
    }

    const actBtn = target.closest<HTMLElement>("[data-cc-act]")
    if (actBtn?.dataset.ccAct === "reset") {
      draft = defaultCharacterSelection(draft.name)
      close()
      opts.onReset()
      return
    }
    if (actBtn?.dataset.ccAct === "save") {
      draft.name = sanitizeCharacterName(draft.name)
      const finalSel = cloneSelection(draft)
      close()
      opts.onSave(finalSel)
      return
    }
    if (actBtn?.dataset.ccAct === "cancel") {
      close()
      opts.onCancel(cloneSelection(original))
    }
  })

  render()
  opts.onSpinChange(0)

  return {
    close,
    getDraft: () => cloneSelection(draft),
  }
}
