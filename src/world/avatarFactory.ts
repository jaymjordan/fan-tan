import * as THREE from "three"
import {
  bodyOptionById,
  type CharacterSelection,
} from "../content/characters"
import { disposeObject3D } from "./memory"

function findMixamoBone(root: THREE.Object3D, suffix: string): THREE.Object3D | null {
  let found: THREE.Object3D | null = null
  root.traverse((obj) => {
    if (found) return
    const named = obj as THREE.Object3D & { name?: string }
    if (named.name === `mixamorig${suffix}` || named.name === `mixamorig:${suffix}`) {
      found = obj
    }
  })
  return found
}

export type AvatarAccessoryRig = {
  apply(selection: CharacterSelection): void
  setScarfTint(hex: string | null): void
  dispose(): void
}

/**
 * Attaches lightweight, zero-texture procedural accessories directly to Mixamo bones
 * so both Family & Friends presets and custom characters share one consistent 3D look
 * without adding GPU texture memory on phones.
 */
export function attachAvatarAccessories(model: THREE.Object3D): AvatarAccessoryRig {
  const createdRoots: THREE.Object3D[] = []

  const scarfMat = new THREE.MeshStandardMaterial({ color: "#c44536", roughness: 0.85, metalness: 0.02 })
  const hatMat = new THREE.MeshStandardMaterial({ color: "#2d4c6e", roughness: 0.82, metalness: 0.02 })
  const brimMat = new THREE.MeshStandardMaterial({ color: "#1d2a3a", roughness: 0.78, metalness: 0.04 })
  const frameMat = new THREE.MeshStandardMaterial({ color: "#222428", roughness: 0.35, metalness: 0.55 })
  const lensMat = new THREE.MeshStandardMaterial({
    color: "#c8e0f4",
    roughness: 0.15,
    metalness: 0.1,
    transparent: true,
    opacity: 0.35,
  })
  const bagMat = new THREE.MeshStandardMaterial({ color: "#8c7a66", roughness: 0.84, metalness: 0.03 })
  const strapMat = new THREE.MeshStandardMaterial({ color: "#2a2420", roughness: 0.85, metalness: 0.04 })

  // 1. Scarf on mixamorigNeck
  let scarfGroup: THREE.Group | null = null
  const neckBone = findMixamoBone(model, "Neck")
  if (neckBone) {
    scarfGroup = new THREE.Group()
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.026, 8, 20), scarfMat)
    collar.rotation.x = Math.PI / 2 - 0.12
    collar.position.set(0, 0.02, 0.01)
    collar.castShadow = true
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.22, 0.022), scarfMat)
    tail.position.set(0.045, -0.09, 0.095)
    tail.rotation.set(-0.18, 0, -0.1)
    tail.castShadow = true
    scarfGroup.add(collar, tail)
    scarfGroup.visible = false
    neckBone.add(scarfGroup)
    createdRoots.push(scarfGroup)
  }

  // 2. Hats and glasses on mixamorigHead
  let beanieGroup: THREE.Group | null = null
  let capGroup: THREE.Group | null = null
  let glassesGroup: THREE.Group | null = null
  const headBone = findMixamoBone(model, "Head")
  if (headBone) {
    beanieGroup = new THREE.Group()
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.118, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
      hatMat,
    )
    dome.position.set(0, 0.105, -0.006)
    dome.scale.set(1.02, 0.96, 1.06)
    dome.castShadow = true
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.114, 0.022, 8, 20), hatMat)
    cuff.rotation.x = Math.PI / 2 + 0.08
    cuff.position.set(0, 0.112, -0.004)
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8), hatMat)
    pom.position.set(0, 0.225, -0.015)
    beanieGroup.add(dome, cuff, pom)
    beanieGroup.visible = false
    headBone.add(beanieGroup)
    createdRoots.push(beanieGroup)

    capGroup = new THREE.Group()
    const capCrown = new THREE.Mesh(
      new THREE.SphereGeometry(0.116, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
      hatMat,
    )
    capCrown.position.set(0, 0.112, -0.004)
    capCrown.scale.set(1.01, 0.84, 1.05)
    capCrown.castShadow = true
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.012, 0.11), brimMat)
    brim.position.set(0, 0.122, 0.105)
    brim.rotation.x = 0.08
    brim.castShadow = true
    capGroup.add(capCrown, brim)
    capGroup.visible = false
    headBone.add(capGroup)
    createdRoots.push(capGroup)

    glassesGroup = new THREE.Group()
    for (const sx of [-0.036, 0.036]) {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0038, 6, 16), frameMat)
      rim.position.set(sx, 0.068, 0.108)
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.02, 12), lensMat)
      lens.position.set(sx, 0.068, 0.107)
      glassesGroup.add(rim, lens)
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.004, 0.005), frameMat)
    bridge.position.set(0, 0.071, 0.109)
    glassesGroup.add(bridge)
    glassesGroup.visible = false
    headBone.add(glassesGroup)
    createdRoots.push(glassesGroup)
  }

  // 3. Daypack and canvas tote on mixamorigSpine2 (or Spine1 fallback)
  let backpackGroup: THREE.Group | null = null
  let toteGroup: THREE.Group | null = null
  const spineBone = findMixamoBone(model, "Spine2") ?? findMixamoBone(model, "Spine1")
  if (spineBone) {
    backpackGroup = new THREE.Group()
    const packBody = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, 0.12), bagMat)
    packBody.position.set(0, 0.02, -0.15)
    packBody.castShadow = true
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.045), strapMat)
    pocket.position.set(0, -0.05, -0.215)
    backpackGroup.add(packBody, pocket)
    backpackGroup.visible = false
    spineBone.add(backpackGroup)
    createdRoots.push(backpackGroup)

    toteGroup = new THREE.Group()
    const toteBody = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.28, 0.24), bagMat)
    toteBody.position.set(0.19, -0.16, 0.02)
    toteBody.rotation.z = 0.08
    toteBody.castShadow = true
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.01, 6, 16, Math.PI), strapMat)
    strap.position.set(0.175, -0.01, 0.02)
    strap.rotation.y = Math.PI / 2
    toteGroup.add(toteBody, strap)
    toteGroup.visible = false
    spineBone.add(toteGroup)
    createdRoots.push(toteGroup)
  }

  return {
    apply(selection: CharacterSelection) {
      const body = bodyOptionById(selection.bodyId)
      model.scale.set(body.scaleXZ, body.scaleY, body.scaleXZ)

      if (scarfGroup) {
        scarfGroup.visible = true
        scarfMat.color.set(selection.colours.scarf)
      }
      if (beanieGroup) {
        beanieGroup.visible = selection.hat === "beanie"
        hatMat.color.set(selection.colours.hat)
      }
      if (capGroup) {
        capGroup.visible = selection.hat === "cap"
        hatMat.color.set(selection.colours.hat)
      }
      if (glassesGroup) {
        glassesGroup.visible = selection.glasses
      }
      if (backpackGroup) {
        backpackGroup.visible = selection.bag === "backpack"
        bagMat.color.set(selection.colours.bag)
      }
      if (toteGroup) {
        toteGroup.visible = selection.bag === "tote"
        bagMat.color.set(selection.colours.bag)
      }
    },
    setScarfTint(hex: string | null) {
      if (!scarfGroup) return
      scarfGroup.visible = !!hex
      if (hex) scarfMat.color.set(hex)
    },
    dispose() {
      for (const root of createdRoots) {
        root.parent?.remove(root)
        disposeObject3D(root)
      }
    },
  }
}
