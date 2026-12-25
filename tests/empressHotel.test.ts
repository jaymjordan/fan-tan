import { describe, expect, it } from "vitest"
import * as THREE from "three"
// @ts-expect-error node:fs used in Vitest only
import { readFileSync } from "node:fs"
// @ts-expect-error node:path used in Vitest only
import { resolve } from "node:path"
import {
  EMPRESS_FOOTPRINT,
  EMPRESS_FRONT_CENTRE,
  EMPRESS_FRONT_SHOT,
  EMPRESS_HARBOUR_SHOT,
  EMPRESS_PAVILION_FOOTPRINT,
  EMPRESS_YAW,
  createEmpressHotel,
  cullEmpressBuilding,
  cullEmpressRoofs,
  nearEmpressFootprint,
  pointInConferenceCentre,
  pointInEmpressFootprint,
} from "../src/world/empressHotel"

function makeTriMesh(name: string, triangles: [number, number, number][][]): THREE.Group {
  const root = new THREE.Group()
  const holder = new THREE.Group()
  ;(holder as unknown as { name: string }).name = name
  const positions: number[] = []
  const indices: number[] = []
  for (let i = 0; i < triangles.length; i++) {
    for (const [x, y, z] of triangles[i]) {
      positions.push(x, y, z)
    }
    indices.push(i * 3, i * 3 + 1, i * 3 + 2)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3))
  geo.setIndex(new THREE.BufferAttribute(new Uint16Array(indices), 1))
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial())
  holder.add(mesh)
  root.add(holder)
  return root
}

describe("Empress Hotel landmark", () => {
  it("aligns local facade endpoints onto the exact OSM west edge", () => {
    const cosY = Math.cos(EMPRESS_YAW)
    const sinY = Math.sin(EMPRESS_YAW)
    const toWorld = (lx: number, lz: number): [number, number] => [
      EMPRESS_FRONT_CENTRE[0] + lx * cosY + lz * sinY,
      EMPRESS_FRONT_CENTRE[1] - lx * sinY + lz * cosY,
    ]
    const southCorner = toWorld(0, 26.89)
    const northCorner = toWorld(0, -26.89)
    expect(Math.hypot(southCorner[0] - -54.72, southCorner[1] - 884.06)).toBeLessThan(0.05)
    expect(Math.hypot(northCorner[0] - -46.65, northCorner[1] - 830.89)).toBeLessThan(0.05)
    // Positive local X points east into the hotel
    const eastInside = toWorld(10, 0)
    expect(eastInside[0]).toBeGreaterThan(EMPRESS_FRONT_CENTRE[0])
  })

  it("recognizes Empress and courtyard pavilion footprints without touching Conference Centre", () => {
    expect(pointInEmpressFootprint(-30, 855)).toBe(true)
    expect(pointInEmpressFootprint(-50, 806)).toBe(true)
    expect(pointInConferenceCentre(45, 855)).toBe(true)
    expect(nearEmpressFootprint(45, 855, 1.5)).toBe(false)
    expect(nearEmpressFootprint(0, 0, 1.5)).toBe(false)
    expect(EMPRESS_FOOTPRINT.length).toBe(48)
    expect(EMPRESS_PAVILION_FOOTPRINT.length).toBe(8)
  })

  it("culls Empress triangles while preserving Victoria Conference Centre and distant buildings", () => {
    const root = makeTriMesh("buildings_merged", [
      // Inside Empress main block
      [[-32, 10, 854], [-28, 10, 854], [-30, 18, 856]],
      // Inside Empress west courtyard pavilion
      [[-52, 3, 804], [-48, 3, 804], [-50, 3.5, 807]],
      // Inside adjacent Victoria Conference Centre (MUST KEEP)
      [[42, 5, 850], [48, 5, 850], [45, 10, 855]],
      // Distant downtown building (MUST KEEP)
      [[0, 5, 0], [4, 5, 0], [2, 12, 2]],
    ])
    const removed = cullEmpressBuilding(root)
    expect(removed).toBe(2)
    const mesh = (root.children[0].children[0] as THREE.Mesh & { geometry: THREE.BufferGeometry & { index: { count: number } } })
    expect(mesh.geometry.index.count).toBe(6)
  })

  it("culls overlapping generic roofs above Empress Hotel without removing unrelated roofs", () => {
    const roofs = makeTriMesh("roofs_merged", [
      // Overlapping roof over Empress
      [[-35, 36, 855], [-25, 36, 855], [-30, 44, 860]],
      // Conference Centre roof (MUST KEEP)
      [[42, 32, 852], [48, 32, 852], [45, 34, 856]],
      // Distant heritage roof (MUST KEEP)
      [[-10, 20, -40], [-4, 20, -40], [-7, 25, -44]],
    ])
    const removed = cullEmpressRoofs(roofs)
    expect(removed).toBe(1)
  })

  it("builds a full Chateausque landmark with night mats, lamp pool points, and zero dedicated PointLights", () => {
    const layer = createEmpressHotel()
    expect(layer.windowMats.length).toBeGreaterThanOrEqual(1)
    const wm = layer.windowMats[0] as THREE.MeshStandardMaterial & { userData?: Record<string, unknown> }
    expect(wm.userData?.nightWindows).toBe(true)
    expect(layer.nightMats.length).toBeGreaterThanOrEqual(3)
    expect(layer.lampPoints.length).toBe(8)
    expect(layer.flagMesh).not.toBeNull()

    let pointLights = 0
    layer.group.traverse((obj) => {
      if (obj instanceof THREE.PointLight) pointLights++
    })
    expect(pointLights).toBe(0)

    const box = new THREE.Box3().setFromObject(layer.group)
    expect(box.max.y).toBeGreaterThan(35.0)
    expect(box.max.y).toBeLessThan(46.0)
    expect(EMPRESS_FRONT_SHOT.x).toBeLessThan(-80)
    expect(EMPRESS_HARBOUR_SHOT.x).toBeLessThan(-140)
  })

  it("omits modern corporate branding and em dashes", () => {
    // @ts-expect-error process used in Vitest only
    const src = readFileSync(resolve(process.cwd(), "src/world/empressHotel.ts"), "utf8")
    expect(src.toLowerCase()).not.toContain("fairmont")
    expect(src).not.toContain("\u2014")
  })
})
