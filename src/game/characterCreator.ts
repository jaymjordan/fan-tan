import {
  BAG_OPTIONS,
  BODY_OPTIONS,
  COLOUR_SWATCHES,
  FAMILY_PRESETS,
  HAT_OPTIONS,
  OUTFIT_OPTIONS,
  familyPresetById,
  outfitOptionById,
  sanitizeCharacterName,
  selectionFromPreset,
  type CharacterBagId,
  type CharacterBodyId,
  type CharacterHatId,
  type CharacterOutfitId,
  type CharacterSelection,
} from "../content/characters"

export type CharacterCreatorOptions = {
  container: HTMLElement
  invitedAccess: boolean
  initial: CharacterSelection
  onPreview: (draft: CharacterSelection) => void
  onSave: (finalSelection: CharacterSelection) => void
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
  return {
    ...sel,
    colours: { ...sel.colours },
  }
}

/**
 * Mounts the Character Selector and Creator drawer inside the stage container.
 * Reuses the main WebGL canvas via camera turntable callbacks so phones never open
 * a second WebGL context.
 */
export function openCharacterCreator(opts: CharacterCreatorOptions): CharacterCreatorHandle {
  const original = cloneSelection(opts.initial)
  let draft = cloneSelection(opts.initial)
  let tab: "family" | "custom" =
    opts.invitedAccess && draft.kind === "preset" ? "family" : "custom"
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

  const renderSwatches = (slot: "scarf" | "hat" | "bag", activeHex: string): string =>
    `<div class="char-swatches" role="group" aria-label="${slot} colour">
      ${COLOUR_SWATCHES.map(
        (swatch) =>
          `<button type="button" class="char-swatch${
            activeHex.toLowerCase() === swatch.hex.toLowerCase() ? " active" : ""
          }" data-swatch-slot="${slot}" data-swatch-hex="${swatch.hex}" title="${escapeHtml(
            swatch.name,
          )}" aria-label="${escapeHtml(swatch.name)}" style="background:${swatch.hex}"></button>`,
      ).join("")}
    </div>`

  const renderFamilyTab = (): string => {
    if (!opts.invitedAccess) {
      return `
        <div class="char-locked">
          <p class="eyebrow">Invited accounts</p>
          <h3>Family &amp; Friends Cast</h3>
          <p>The ${FAMILY_PRESETS.length} custom family and friends characters are reserved for invited accounts. You can still build and save your own Victoria character right now.</p>
          <button type="button" class="btn" data-cc-tab="custom">Open Character Creator</button>
        </div>`
    }
    return `
      <p class="char-hint">Choose one of the ${FAMILY_PRESETS.length} invited family and friends characters, then fine-tune their accessories or name.</p>
      <div class="char-preset-grid">
        ${FAMILY_PRESETS.map((preset) => {
          const active = draft.kind === "preset" && draft.presetId === preset.id
          return `
            <button type="button" class="char-preset-card${active ? " active" : ""}" data-preset-id="${preset.id}">
              <span class="char-preset-badge" style="background:${preset.defaults.colours.accent}">#${preset.slotNumber}</span>
              <strong>${escapeHtml(preset.name)}</strong>
              <small>${preset.heightM.toFixed(2)} m · ${preset.hasDedicatedGlb ? "Custom 3D" : "Ready for GLB"}</small>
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
    const activeOutfit = outfitOptionById(draft.outfitId)
    return `
      <div class="char-section">
        <label class="char-label">Character name
          <input type="text" id="cc-name" maxlength="18" autocomplete="off" value="${escapeHtml(draft.name)}" />
        </label>
      </div>

      <div class="char-section">
        <span class="char-section-title">Build</span>
        <div class="char-pills">
          ${BODY_OPTIONS.map(
            (b) =>
              `<button type="button" class="mini${draft.bodyId === b.id ? " active" : ""}" data-body="${b.id}">${escapeHtml(b.label)}</button>`,
          ).join("")}
        </div>
      </div>

      <div class="char-section">
        <span class="char-section-title">Style</span>
        <div class="char-pills">
          ${OUTFIT_OPTIONS.map(
            (o) =>
              `<button type="button" class="mini${draft.outfitId === o.id ? " active" : ""}" data-outfit="${o.id}">${escapeHtml(o.label)}</button>`,
          ).join("")}
        </div>
        <p class="char-sub">${escapeHtml(activeOutfit.blurb)}</p>
      </div>

      <div class="char-section">
        <span class="char-section-title">Scarf colour</span>
        ${renderSwatches("scarf", draft.colours.scarf)}
      </div>

      <div class="char-section">
        <span class="char-section-title">Hat</span>
        <div class="char-pills">
          ${HAT_OPTIONS.map(
            (h) =>
              `<button type="button" class="mini${draft.hat === h.id ? " active" : ""}" data-hat="${h.id}">${escapeHtml(h.label)}</button>`,
          ).join("")}
        </div>
        ${draft.hat !== "none" ? renderSwatches("hat", draft.colours.hat) : ""}
      </div>

      <div class="char-section">
        <span class="char-section-title">Glasses</span>
        <div class="char-pills">
          <button type="button" class="mini${!draft.glasses ? " active" : ""}" data-glasses="0">Off</button>
          <button type="button" class="mini${draft.glasses ? " active" : ""}" data-glasses="1">On</button>
        </div>
      </div>

      <div class="char-section">
        <span class="char-section-title">Bag</span>
        <div class="char-pills">
          ${BAG_OPTIONS.map(
            (b) =>
              `<button type="button" class="mini${draft.bag === b.id ? " active" : ""}" data-bag="${b.id}">${escapeHtml(b.label)}</button>`,
          ).join("")}
        </div>
        ${draft.bag !== "none" ? renderSwatches("bag", draft.colours.bag) : ""}
      </div>`
  }

  const render = () => {
    root.innerHTML = `
      <div class="char-header">
        <div>
          <p class="eyebrow">Victoria · Wardrobe</p>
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
          Create Your Own
        </button>
      </div>
      <div class="char-body">
        ${tab === "family" ? renderFamilyTab() : renderCustomTab()}
      </div>
      <div class="char-footer">
        <button type="button" class="btn ghost" data-cc-act="cancel">Cancel</button>
        <button type="button" class="btn" data-cc-act="save">Save character</button>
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

    const bodyBtn = target.closest<HTMLElement>("[data-body]")
    if (bodyBtn?.dataset.body) {
      draft.kind = "custom"
      draft.presetId = null
      draft.bodyId = bodyBtn.dataset.body as CharacterBodyId
      emitPreview()
      render()
      return
    }

    const outfitBtn = target.closest<HTMLElement>("[data-outfit]")
    if (outfitBtn?.dataset.outfit) {
      const nextOutfit = outfitOptionById(outfitBtn.dataset.outfit as CharacterOutfitId)
      draft.kind = "custom"
      draft.presetId = null
      draft.outfitId = nextOutfit.id
      draft.colours.scarf = nextOutfit.scarfColour
      draft.colours.accent = nextOutfit.scarfColour
      emitPreview()
      render()
      return
    }

    const swatchBtn = target.closest<HTMLElement>("[data-swatch-slot]")
    if (swatchBtn?.dataset.swatchSlot && swatchBtn.dataset.swatchHex) {
      const slot = swatchBtn.dataset.swatchSlot as "scarf" | "hat" | "bag"
      draft.colours[slot] = swatchBtn.dataset.swatchHex
      if (slot === "scarf") draft.colours.accent = swatchBtn.dataset.swatchHex
      emitPreview()
      render()
      return
    }

    const hatBtn = target.closest<HTMLElement>("[data-hat]")
    if (hatBtn?.dataset.hat) {
      draft.hat = hatBtn.dataset.hat as CharacterHatId
      emitPreview()
      render()
      return
    }

    const glassesBtn = target.closest<HTMLElement>("[data-glasses]")
    if (glassesBtn?.dataset.glasses !== undefined) {
      draft.glasses = glassesBtn.dataset.glasses === "1"
      emitPreview()
      render()
      return
    }

    const bagBtn = target.closest<HTMLElement>("[data-bag]")
    if (bagBtn?.dataset.bag) {
      draft.bag = bagBtn.dataset.bag as CharacterBagId
      emitPreview()
      render()
      return
    }

    const actBtn = target.closest<HTMLElement>("[data-cc-act]")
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
  emitPreview()
  opts.onSpinChange(0)

  return {
    close,
    getDraft: () => cloneSelection(draft),
  }
}
