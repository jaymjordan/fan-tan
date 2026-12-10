import { describe, expect, it } from "vitest"
import * as THREE from "three"
import { createHero, createNpc, smoothMotion } from "../src/world/hero"

describe("walking animation", () => {
  it("eases into and out of a stride consistently across frame rates", () => {
    let at30 = 0
    let at60 = 0
    for (let i = 0; i < 15; i++) at30 = smoothMotion(at30, 1, 1 / 30, 7)
    for (let i = 0; i < 30; i++) at60 = smoothMotion(at60, 1, 1 / 60, 7)
    expect(at30).toBeCloseTo(at60, 8)
    expect(at30).toBeGreaterThan(0.9)
    expect(smoothMotion(at30, 0, 1 / 60, 9)).toBeLessThan(at30)
    expect(smoothMotion(0, 0, 1 / 60, 9)).toBe(0)
  })

  it("renders the wool cardigan outfit with trousers and cardigan colour", () => {
    const hero = createHero()
    hero.setOutfit("wool")
    const meshes: THREE.Mesh[] = []
    hero.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) meshes.push(obj)
    })
    const visibleColors = meshes
      .filter((mesh) => mesh.visible && mesh.material instanceof THREE.MeshStandardMaterial)
      .map((mesh) => `#${(mesh.material as THREE.MeshStandardMaterial).color.getHexString()}`)
    expect(visibleColors).toContain("#81766a")
    expect(visibleColors).toContain("#2a3854")
    expect(visibleColors).toContain("#d2c3a9")
  })

  it("gives NPCs expressive details", () => {
    const alvarez = createNpc("alvarez")
    expect(alvarez.children.length).toBeGreaterThan(12)
  })
})
