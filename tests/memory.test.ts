import { describe, expect, it } from "vitest"
import {
  auxTextureCap,
  fittedTextureSize,
  gpuTextureBytes,
  isCharacterAssetUrl,
  isPhoneDevice,
  PHONE_CHARACTER_TEXTURE_MAX,
  PHONE_MAX_RESIDENT_NPCS,
  PHONE_NPC_LOAD_DISTANCE,
  PHONE_NPC_UNLOAD_DISTANCE,
  PHONE_WORLD_TEXTURE_MAX,
  shouldLoadNpc,
  shouldUnloadNpc,
  textureCapForUrl,
} from "../src/world/memory"
import { pickQuality } from "../src/world/quality"

const iphone: Parameters<typeof isPhoneDevice>[0] = {
  userAgent:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  coarsePointer: true,
  maxTouchPoints: 5,
  screenWidth: 390,
  screenHeight: 844,
}

describe("phone detection and texture caps", () => {
  it("treats an iPhone Safari user agent as a phone even when deviceMemory is missing", () => {
    expect(isPhoneDevice(iphone)).toBe(true)
    expect(
      isPhoneDevice({
        userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15",
        coarsePointer: false,
        maxTouchPoints: 0,
        screenWidth: 1440,
        screenHeight: 900,
      }),
    ).toBe(false)
    expect(
      isPhoneDevice({
        userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Mobile Safari/537.36",
        coarsePointer: true,
        maxTouchPoints: 5,
        screenWidth: 412,
        screenHeight: 915,
      }),
    ).toBe(true)
  })

  it("starts phones on Low graphics and keeps desktop on Medium", () => {
    expect(pickQuality({ coarse: true, cores: 6, memory: 4, phone: true })).toBe("low")
    expect(pickQuality({ coarse: false, cores: 8, memory: 8, phone: false })).toBe("medium")
  })

  it("caps phone character maps at 1024 and world maps at 512", () => {
    expect(isCharacterAssetUrl("/npcs/june_lau.glb")).toBe(true)
    expect(isCharacterAssetUrl("/npcs/delilah.glb")).toBe(true)
    expect(isCharacterAssetUrl("/npcs/jay.glb")).toBe(true)
    expect(isCharacterAssetUrl("/models/hero_animated.glb")).toBe(true)
    expect(isCharacterAssetUrl("/models/dog_animated.glb?v=2")).toBe(true)
    expect(textureCapForUrl("/npcs/june_lau.glb", true)).toBe(PHONE_CHARACTER_TEXTURE_MAX)
    expect(textureCapForUrl("/npcs/delilah.glb", true)).toBe(PHONE_CHARACTER_TEXTURE_MAX)
    expect(textureCapForUrl("/npcs/jay.glb", true)).toBe(PHONE_CHARACTER_TEXTURE_MAX)
    expect(textureCapForUrl("/map/victoria_downtown_merged.glb", true)).toBe(PHONE_WORLD_TEXTURE_MAX)
    expect(textureCapForUrl("/npcs/june_lau.glb", false)).toBeNull()
    expect(fittedTextureSize(2048, 2048, 1024)).toEqual({ width: 1024, height: 1024 })
    expect(fittedTextureSize(1024, 1024, 512)).toEqual({ width: 512, height: 512 })
    expect(gpuTextureBytes(2048, 2048)).toBe(Math.round(2048 * 2048 * 4 * (4 / 3)))
    expect(gpuTextureBytes(1024, 1024)).toBeLessThan(gpuTextureBytes(2048, 2048) / 3.9)
    expect(gpuTextureBytes(1024, 1024)).toBeGreaterThan(gpuTextureBytes(2048, 2048) / 4.1)
  })

  it("loads NPCs inside 65 m and frees them after 90 m", () => {
    expect(shouldLoadNpc(65)).toBe(true)
    expect(shouldLoadNpc(65.1)).toBe(false)
    expect(shouldUnloadNpc(90)).toBe(false)
    expect(shouldUnloadNpc(90.1)).toBe(true)
    expect(auxTextureCap(1024)).toBe(512)
    expect(auxTextureCap(512)).toBe(256)
    expect(PHONE_NPC_LOAD_DISTANCE).toBe(38)
    expect(PHONE_NPC_UNLOAD_DISTANCE).toBe(55)
    expect(PHONE_MAX_RESIDENT_NPCS).toBe(2)
  })
})
