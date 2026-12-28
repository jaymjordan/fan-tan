import { describe, expect, it } from "vitest"
import { collectNightWindowPoints } from "../src/world/lowGlow"
import * as THREE from "three"

describe("low quality warm glow helpers", () => {
  it("collects night window mesh positions without creating extra textures", () => {
    const root = new THREE.Group()
    const mat = new THREE.MeshStandardMaterial() as THREE.MeshStandardMaterial & { userData: Record<string, unknown> }
    mat.userData = { nightWindows: true }
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat)
    mesh.position.set(4, 2, -6)
    root.add(mesh)
    const plain = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial())
    root.add(plain)
    const points = collectNightWindowPoints(root)
    expect(points.length).toBeGreaterThan(0)
    expect(points.some((point) => Math.abs(point.x - 4) < 1.2 && Math.abs(point.z + 6) < 1.2)).toBe(true)
  })
})
