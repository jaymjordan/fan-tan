// @ts-expect-error node:fs used in Vitest only
import fs from "node:fs"
// @ts-expect-error node:path used in Vitest only
import path from "node:path"
import { describe, expect, it } from "vitest"
import * as THREE from "three"
import { NPC_CAST, npcStorySpotIds, resolveNpcPosition, storyNpcVisible } from "../src/npcs/cast"
import { createGuitarProp } from "../src/npcs/props"
import { NpcManager } from "../src/npcs/manager"
import { SPOTS, spotById } from "../src/world/city"

function modelPath(file: string): string {
  return path.resolve(
    // @ts-expect-error process used in Vitest only
    process.cwd(),
    "public/npcs",
    file,
  )
}

describe("supporting cast NPCs", () => {
  it("defines all 23 unique NPCs with clips and 2-4 dialogue lines", () => {
    expect(NPC_CAST).toHaveLength(23)
    const ids = new Set(NPC_CAST.map((n) => n.id))
    expect(ids.size).toBe(23)
    for (const npc of NPC_CAST) {
      expect(npc.model).toMatch(/^\/npcs\/[a-z_]+\.glb$/)
      expect(npc.roleClip.length).toBeGreaterThan(0)
      expect(npc.dialogue.length).toBeGreaterThanOrEqual(2)
      expect(npc.dialogue.length).toBeLessThanOrEqual(4)
    }
  })

  it("resolves positions from map_data landmarks and falls back cleanly", () => {
    const noor = NPC_CAST.find((n) => n.id === "noor_haddad")!
    const fromLandmark = resolveNpcPosition(noor, [{ name: "Market Square", pos: [-109.93, 148.24] }])
    expect(fromLandmark).toEqual([-109.93, 0, 148.24])

    const fallback = resolveNpcPosition(noor, null)
    expect(fallback).toEqual(noor.anchor.fallbackPos)
  })

  it("places Amy in the Voice Studio with her own idle, walk, and wave model", () => {
    const amy = NPC_CAST.find((n) => n.id === "amy")
    expect(amy).toBeTruthy()
    expect(amy!.name).toBe("Amy")
    expect(amy!.role).toBe("Voice teacher")
    expect(amy!.model).toBe("/npcs/amy.glb")
    expect(amy!.defaultClip).toBe("idle")
    expect(amy!.roleClip).toBe("wave")
    expect(amy!.storySpot).toBe("studio_okada")
    expect(amy!.heightM).toBeCloseTo(1.66, 2)
    expect(amy!.hipsM).toBeCloseTo(0.859, 3)
    expect(resolveNpcPosition(amy!, null)).toEqual([-72.583, 0, -56.486])
    expect(fs.existsSync(modelPath("amy.glb"))).toBe(true)
    expect(fs.statSync(modelPath("amy.glb")).size).toBeGreaterThan(1_000_000)
  })
})

describe("story NPC GLB wiring", () => {
  const story = [
    { id: "jules", model: "/npcs/jules.glb", clip: "wave", spot: "school_jules", room: "claremont", height: 1.62 },
    { id: "alvarez", model: "/npcs/alvarez.glb", clip: "read", spot: "school_alvarez", room: "claremont", height: 1.78 },
    { id: "ren", model: "/npcs/ren.glb", clip: "wave", spots: ["pace_ren", "pace_ren6", "pace_ren21", "pace_ren22", "pace_ren23", "pace_ren24"], room: "pace", height: 1.72 },
    { id: "sam", model: "/npcs/sam.glb", clip: "wave", spots: ["pace_sam", "pace_sam17", "pace_sam23"], room: "pace", height: 1.68 },
    { id: "rowan", model: "/npcs/rowan.glb", clip: "wave", spot: "harbour_rowan", height: 1.7 },
    { id: "pell", model: "/npcs/pell.glb", clip: "wave", spot: "ballet_pell", room: "ballet", height: 1.66 },
    { id: "clerk", model: "/npcs/clerk.glb", clip: "idle_counter", spot: "village_clerk", room: "village", height: 1.6 },
    { id: "bus_driver", model: "/npcs/denise_okada.glb", clip: "sit_drive", spot: "bus_driver", room: "bus", height: 1.65 },
  ] as const

  it("wires the seven story NPCs and the story-bus driver to GLB models", () => {
    for (const row of story) {
      const npc = NPC_CAST.find((n) => n.id === row.id)
      expect(npc, row.id).toBeTruthy()
      expect(npc!.model).toBe(row.model)
      expect(npc!.defaultClip === "idle" || npc!.defaultClip === "sit_drive").toBe(true)
      expect(npc!.roleClip).toBe(row.clip)
      expect(npc!.heightM).toBeCloseTo(row.height, 2)
      const file = row.model.replace("/npcs/", "")
      expect(fs.existsSync(modelPath(file))).toBe(true)
      expect(fs.statSync(modelPath(file)).size).toBeGreaterThan(1_000_000)
      if ("spots" in row) {
        expect(npcStorySpotIds(npc!)).toEqual([...row.spots])
        for (const id of row.spots) {
          const spot = spotById(id)!
          expect(resolveNpcPosition(npc!, null)[0]).toBeCloseTo(spot.x, 3)
          expect(resolveNpcPosition(npc!, null)[2]).toBeCloseTo(spot.z, 3)
        }
      } else {
        expect(npc!.storySpot).toBe(row.spot)
        const spot = spotById(row.spot)!
        expect(resolveNpcPosition(npc!, null)[0]).toBeCloseTo(spot.x, 3)
        expect(resolveNpcPosition(npc!, null)[2]).toBeCloseTo(spot.z, 3)
      }
      if ("room" in row) expect(npc!.interiorRoom).toBe(row.room)
    }
  })

  it("keeps Denise Okada on the Douglas bus and seats a second denise_okada.glb in the story bus", () => {
    const douglas = NPC_CAST.find((n) => n.id === "denise_okada")!
    const storyDriver = NPC_CAST.find((n) => n.id === "bus_driver")!
    expect(douglas.attachToBus).toBe(true)
    expect(douglas.storySpot).toBeUndefined()
    expect(storyDriver.attachToBus).toBeUndefined()
    expect(storyDriver.model).toBe("/npcs/denise_okada.glb")
    expect(storyDriver.seated).toBe(true)
    expect(resolveNpcPosition(storyDriver, null)).toEqual([-28.654, 0.32, -192.346])
    expect(spotById("bus_driver")?.level).toBe("lower")
  })

  it("shows one Ren and one Sam only on their day-scoped PACE spots", () => {
    const ren = NPC_CAST.find((n) => n.id === "ren")!
    const sam = NPC_CAST.find((n) => n.id === "sam")!
    const inPace = { activeRoom: "pace" }
    expect(storyNpcVisible(ren, 1, {}, inPace)).toBe(false)
    expect(storyNpcVisible(sam, 1, {}, inPace)).toBe(false)
    expect(storyNpcVisible(ren, 3, {}, inPace)).toBe(true)
    expect(storyNpcVisible(sam, 3, {}, inPace)).toBe(true)
    expect(storyNpcVisible(ren, 3, { "d3.rehearse": true }, inPace)).toBe(false)
    expect(storyNpcVisible(sam, 3, { "d3.rehearse": true }, inPace)).toBe(false)
    expect(storyNpcVisible(ren, 6, {}, inPace)).toBe(true)
    expect(storyNpcVisible(sam, 6, {}, inPace)).toBe(false)
    expect(storyNpcVisible(ren, 17, {}, inPace)).toBe(false)
    expect(storyNpcVisible(sam, 17, {}, inPace)).toBe(true)
    expect(storyNpcVisible(ren, 23, {}, inPace)).toBe(true)
    expect(storyNpcVisible(sam, 23, {}, inPace)).toBe(true)
    expect(storyNpcVisible(ren, 3, {}, { activeRoom: "claremont" })).toBe(false)
    expect(NPC_CAST.filter((n) => n.id === "ren")).toHaveLength(1)
    expect(NPC_CAST.filter((n) => n.id === "sam")).toHaveLength(1)
  })

  it("places Delilah in the home living room and Jay on Fisgard without story spots", () => {
    const delilah = NPC_CAST.find((n) => n.id === "delilah")!
    const jay = NPC_CAST.find((n) => n.id === "jay")!
    expect(delilah.name).toBe("Delilah")
    expect(delilah.role).toBe("Hero's mother")
    expect(delilah.model).toBe("/npcs/delilah.glb")
    expect(delilah.defaultClip).toBe("idle")
    expect(delilah.roleClip).toBe("wave")
    expect(delilah.heightM).toBeCloseTo(1.66, 2)
    expect(delilah.hipsM).toBeCloseTo(0.8594, 4)
    expect(delilah.interiorRoom).toBe("home")
    expect(npcStorySpotIds(delilah)).toEqual([])
    expect(resolveNpcPosition(delilah, null)).toEqual([-25.25, 0, -171.55])
    expect(fs.existsSync(modelPath("delilah.glb"))).toBe(true)
    expect(fs.statSync(modelPath("delilah.glb")).size).toBeGreaterThan(1_000_000)

    expect(jay.name).toBe("Jay")
    expect(jay.role).toBe("")
    expect(jay.model).toBe("/npcs/jay.glb")
    expect(jay.defaultClip).toBe("idle")
    expect(jay.roleClip).toBe("wave")
    expect(jay.heightM).toBeCloseTo(1.78, 2)
    expect(jay.hipsM).toBeCloseTo(0.9215, 4)
    expect(jay.interiorRoom).toBeUndefined()
    expect(jay.storySpot).toBeUndefined()
    expect(npcStorySpotIds(jay)).toEqual([])
    expect(resolveNpcPosition(jay, null)).toEqual([30.8, 0, -10.2])
    expect(fs.existsSync(modelPath("jay.glb"))).toBe(true)
    expect(fs.statSync(modelPath("jay.glb")).size).toBeGreaterThan(1_000_000)
  })

  it("shows Delilah only inside the home and hides outdoor NPCs while the home interior is active", () => {
    const delilah = NPC_CAST.find((n) => n.id === "delilah")!
    const jay = NPC_CAST.find((n) => n.id === "jay")!
    const june = NPC_CAST.find((n) => n.id === "june_lau")!
    expect(storyNpcVisible(delilah, 1, {}, { inHome: false })).toBe(false)
    expect(storyNpcVisible(delilah, 1, {}, { inHome: true })).toBe(true)
    expect(storyNpcVisible(jay, 1, {}, { inHome: false })).toBe(true)
    expect(storyNpcVisible(jay, 1, {}, { inHome: true })).toBe(false)
    expect(storyNpcVisible(june, 1, {}, { inHome: true })).toBe(false)
    expect(storyNpcVisible(june, 1, {}, { inHome: false })).toBe(true)
  })

  it("leaves zero SPOTS on procedural createNpc mannequins", () => {
    expect(SPOTS.every((spot) => !("who" in spot) || !(spot as { who?: string }).who)).toBe(true)
    const engine = fs.readFileSync(
      path.resolve(
        // @ts-expect-error process used in Vitest only
        process.cwd(),
        "src/game/engine.ts",
      ),
      "utf8",
    )
    expect(engine).not.toMatch(/createNpc\(/)
    const wired = new Set(NPC_CAST.flatMap((npc) => npcStorySpotIds(npc)))
    for (const id of [
      "studio_okada",
      "bus_driver",
      "school_jules",
      "school_alvarez",
      "pace_ren",
      "pace_ren6",
      "pace_ren21",
      "pace_ren22",
      "pace_ren23",
      "pace_ren24",
      "pace_sam",
      "pace_sam17",
      "pace_sam23",
      "harbour_rowan",
      "ballet_pell",
      "village_clerk",
    ]) {
      expect(wired.has(id), id).toBe(true)
    }
  })

  it("tilts and spaces busker guitars clear of Leo and Noor hands", () => {
    const leo = NPC_CAST.find((n) => n.id === "leo_martins")!
    const noor = NPC_CAST.find((n) => n.id === "noor_haddad")!
    expect(leo.propRestRot).toBeTruthy()
    expect(noor.propRestRot).toBeTruthy()
    expect(leo.propRestPos![2]).toBeGreaterThanOrEqual(0.2)
    expect(noor.propRestPos![2]).toBeGreaterThanOrEqual(0.18)

    const guitar = createGuitarProp()
    const box = new THREE.Box3().setFromObject(guitar)
    const size = new THREE.Vector3()
    box.getSize(size)
    // Slim acoustic depth keeps the back near the coat and front behind the strumming fingers
    expect(size.z).toBeLessThan(0.088)
    expect(size.x).toBeGreaterThan(0.8)
  })

  it("blocks movement through visible outdoor NPCs and ignores hidden ones", () => {
    const scene = new THREE.Scene()
    const rowan = NPC_CAST.find((n) => n.id === "rowan")!
    const mgr = new NpcManager(scene, [rowan])
    const [rx, ry, rz] = resolveNpcPosition(rowan, null)
    mgr.syncStoryPresence(1, {}, { inHome: false })
    expect(mgr.blocked(rx, rz, 0.3, ry)).toBe(true)
    expect(mgr.blocked(rx + 2, rz + 2, 0.3, ry)).toBe(false)
    expect(mgr.blocked(rx, rz, 0.3, ry + 5)).toBe(false)
    mgr.setPublicMode(true)
    mgr.syncStoryPresence(1, {}, { inHome: true })
    expect(mgr.blocked(rx, rz, 0.3, ry)).toBe(false)
  })
})
