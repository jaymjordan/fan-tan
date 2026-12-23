import * as THREE from "three"
import type { CharacterSelection } from "../content/characters"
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
 * Keeps sculpted Mixamo PBR models untouched (no primitive hats/boxes) and only
 * manages the subtle optional neck scarf already used by the original hero outfits.
 */
export function attachAvatarAccessories(model: THREE.Object3D): AvatarAccessoryRig {
  let scarfGroup: THREE.Group | null = null
  let scarfMat: THREE.MeshStandardMaterial | null = null

  const neckBone = findMixamoBone(model, "Neck")
  if (neckBone) {
    scarfMat = new THREE.MeshStandardMaterial({ color: "#81766a", roughness: 0.85, metalness: 0.02 })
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
  }

  return {
    apply(selection: CharacterSelection) {
      if (!scarfGroup || !scarfMat) return
      scarfGroup.visible = !!selection.scarfColour
      if (selection.scarfColour) scarfMat.color.set(selection.scarfColour)
    },
    setScarfTint(hex: string | null) {
      if (!scarfGroup || !scarfMat) return
      scarfGroup.visible = !!hex
      if (hex) scarfMat.color.set(hex)
    },
    dispose() {
      if (scarfGroup) {
        scarfGroup.parent?.remove(scarfGroup)
        disposeObject3D(scarfGroup)
        scarfGroup = null
      }
    },
  }
}
