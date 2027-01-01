// @ts-expect-error node:fs used in Vitest only
import fs from "node:fs"
// @ts-expect-error node:path used in Vitest only
import path from "node:path"
import { describe, expect, it } from "vitest"
import {
  computeJoystickVector,
  fitCameraForHorizontalSpan,
  renderMinigameJoystickMarkup,
} from "../src/minigames/viewport"

declare const process: { cwd(): string }

const MINIGAME_FILES = [
  "src/minigames/butterStacker.ts",
  "src/minigames/pinball.ts",
  "src/minigames/busRace.ts",
  "src/minigames/heritageLift.ts",
  "src/minigames/fanTanMystery.ts",
  "src/minigames/youDontKnowVictoria.ts",
]

describe("minigame viewport framing", () => {
  it("keeps desktop FOV and minimum camera distance on wide viewports", () => {
    const res = fitCameraForHorizontalSpan({
      aspect: 16 / 9,
      baseFov: 42,
      narrowFov: 52,
      minHalfWidth: 3.85,
      minDistance: 9.8,
      maxDistance: 18.5,
    })
    expect(res.fov).toBeCloseTo(42, 4)
    expect(res.distance).toBeCloseTo(9.8, 4)
  })

  it("widens FOV and pulls camera back on portrait phone screens so the full playfield width stays visible", () => {
    const aspect = 390 / 844
    const res = fitCameraForHorizontalSpan({
      aspect,
      baseFov: 42,
      narrowFov: 52,
      minHalfWidth: 3.85,
      minDistance: 9.8,
      maxDistance: 18.5,
    })
    expect(res.fov).toBeGreaterThan(50)
    const visibleHalfWidth = res.distance * Math.tan((res.fov * Math.PI) / 360) * aspect
    expect(visibleHalfWidth).toBeGreaterThanOrEqual(3.84)
    expect(res.distance).toBeLessThanOrEqual(18.5)
  })

  it("mounts every minigame full-viewport without inset aspect-ratio boxes or fixed sidebars", () => {
    for (const rel of MINIGAME_FILES) {
      const src = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8")
      const gpuSrc =
        rel === "src/minigames/pinball.ts"
          ? fs.readFileSync(path.resolve(process.cwd(), "src/minigames/pinball/scene.ts"), "utf8")
          : src
      expect(src, `${rel} should mount via mountMinigameOverlay`).toContain("mountMinigameOverlay(")
      expect(src, `${rel} should unmount via unmountMinigameOverlay`).toContain("unmountMinigameOverlay(")
      expect(gpuSrc, `${rel} should use minigamePixelRatio`).toContain("minigamePixelRatio()")
      expect(gpuSrc, `${rel} should use minigameShadowMapSize`).toContain("minigameShadowMapSize()")
      expect(src, `${rel} should not box its canvas with aspect-ratio`).not.toContain("aspect-ratio:")
      expect(src, `${rel} should not use a fixed 186px sidebar`).not.toContain("width:186px")
      expect(src, `${rel} should not use a fixed 240px sidebar`).not.toContain("grid-template-columns:240px 1fr")
    }
  })

  it("keeps MV Salish Crossing full-viewport with safe-area padding and phone memory caps", () => {
    const ferrySrc = fs.readFileSync(path.resolve(process.cwd(), "src/minigames/salishCrossing.ts"), "utf8")
    const sceneSrc = fs.readFileSync(path.resolve(process.cwd(), "src/minigames/ferry/scene.ts"), "utf8")
    expect(ferrySrc).toContain("height:100dvh")
    expect(ferrySrc).toContain("minigame-active")
    expect(ferrySrc).toContain("env(safe-area-inset-top)")
    expect(ferrySrc).toContain("env(safe-area-inset-bottom)")
    expect(sceneSrc).toContain("minigamePixelRatio()")
    expect(sceneSrc).toContain("minigameShadowMapSize()")
  })

  it("computes clamped analogue vectors and pixel offsets for 2D and horizontal joysticks", () => {
    // Inside deadzone stays strictly zero
    const dead = computeJoystickVector(0.03, -0.02, 108, 108, "both", 0.12)
    expect(dead.x).toBe(0)
    expect(dead.y).toBe(0)

    // Diagonal outside 0.42 travel radius clamps to unit circle
    const clamped2d = computeJoystickVector(0.6, 0.6, 100, 100, "both", 0.12)
    expect(Math.hypot(clamped2d.x, clamped2d.y)).toBeCloseTo(1, 4)
    expect(Math.hypot(clamped2d.px, clamped2d.py)).toBeCloseTo(42, 3)

    // Horizontal slider zeroes Y and clamps X to +/-42% width
    const slider = computeJoystickVector(-0.9, 0.4, 146, 58, "x", 0.12)
    expect(slider.x).toBeCloseTo(-1, 4)
    expect(slider.y).toBe(0)
    expect(slider.py).toBe(0)
    expect(slider.px).toBeCloseTo(-0.42 * 146, 3)

    expect(renderMinigameJoystickMarkup("data-test-stick", { axis: "x" })).toContain("mg-stick mg-stick-x")
    expect(renderMinigameJoystickMarkup("data-test-stick", { axis: "both" })).toContain("mg-stick")
  })

  it("replaces arrow buttons with the shared joystick across all 6 movement minigames", () => {
    const joystickGames = [
      "src/minigames/empressLava.ts",
      "src/minigames/carillonTsunami.ts",
      "src/minigames/blueBridgeRunner.ts",
      "src/minigames/heritageLift.ts",
      "src/minigames/busRace.ts",
      "src/minigames/fanTanMystery.ts",
    ]
    for (const rel of joystickGames) {
      const src = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8")
      expect(src, `${rel} should use bindMinigameJoystick`).toContain("bindMinigameJoystick(")
      expect(src, `${rel} should render joystick markup`).toContain("renderMinigameJoystickMarkup(")
      expect(src, `${rel} should not keep arrow buttons`).not.toContain(">◀<")
      expect(src, `${rel} should not keep arrow buttons`).not.toContain(">▶<")
      expect(src, `${rel} should not keep arrow buttons`).not.toContain(">▲<")
      expect(src, `${rel} should not keep arrow buttons`).not.toContain(">▼<")
    }
  })
})
