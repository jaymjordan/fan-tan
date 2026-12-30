// @ts-expect-error node:fs used in Vitest only
import fs from "node:fs"
// @ts-expect-error node:path used in Vitest only
import path from "node:path"
import { describe, expect, it } from "vitest"
import { fitCameraForHorizontalSpan } from "../src/minigames/viewport"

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
})
