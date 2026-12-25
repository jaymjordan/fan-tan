import * as THREE from "three"
import { loadGameGltf } from "./memory"
import { createChunkedInstancedLayer, type LampPoint, type StreetPropsController } from "./streetProps"

/**
 * Loads `roofs.glb` (static landmark & heritage roofs) and `details.glb` +
 * `details_placements.json` (chunked InstancedMesh awnings, canopies, balconies,
 * fire escapes, sconces, and rooftop HVAC/vents), hooking into the existing
 * facade window list and street-props culling/night-light controller.
 */
export async function loadBuildingDetails(opts: {
  scene: THREE.Scene
  cityGroup: THREE.Group
  windowMats: THREE.MeshStandardMaterial[]
  propsCtrl: StreetPropsController | null
  onWindowsUpdated?: () => void
  onDetailsLoaded?: (addToProps: (ctrl: StreetPropsController) => void) => void
  onRoofsLoaded?: (roofs: THREE.Object3D) => void
  excludeInstances?: Set<string> | Promise<Set<string> | null>
}): Promise<void> {
  const { scene, cityGroup, windowMats, propsCtrl, onWindowsUpdated, onDetailsLoaded, onRoofsLoaded, excludeInstances } = opts

  // 1. Load static roofs.glb (scale 1, no rotation, matrixAutoUpdate false)
  void loadGameGltf("/details/roofs.glb")
    .then((gltf) => {
      const roofs = gltf.scene
      onRoofsLoaded?.(roofs)
      roofs.matrixAutoUpdate = false
      roofs.updateMatrix()
      roofs.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = true
          obj.receiveShadow = true
          obj.matrixAutoUpdate = false
          obj.updateMatrix()
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
          for (const rawMat of mats) {
            if (!rawMat) continue
            const mat = rawMat as THREE.MeshStandardMaterial & { userData?: Record<string, unknown> }
            if (mat.userData?.nightWindows === true && !windowMats.includes(mat)) {
              mat.emissive.setRGB(1, 1, 1)
              mat.emissiveIntensity = 0.04
              windowMats.push(mat)
            }
          }
        }
      })
      cityGroup.add(roofs)
      onWindowsUpdated?.()
    })
    .catch((err) => {
      console.warn("Failed to load roofs.glb:", err)
    })

  // 2. Load chunked instanced details.glb + details_placements.json
  try {
    const extraLamps: LampPoint[] = []
    const { chunks, nightMats } = await createChunkedInstancedLayer({
      glbUrl: "/details/details.glb",
      placementsUrl: "/details/details_placements.json",
      scene,
      excludeInstances,
      onMaterial: (mat) => {
        const matName = (mat.name ?? "").toLowerCase()
        if (matName === "det_glass") {
          mat.transparent = true
          mat.depthWrite = false
          mat.needsUpdate = true
        }
      },
      onTypeInstances: (typeName, _typeSpec, activeInstances) => {
        if (typeName === "wall_sconce" || typeName === "wall_lantern_red" || typeName.startsWith("canopy_")) {
          for (const [x, y, z, yaw] of activeInstances) {
            extraLamps.push({
              x: x + Math.sin(yaw) * 0.6,
              y: y - 0.2,
              z: z + Math.cos(yaw) * 0.6,
            })
          }
        }
      },
    })

    const attach = (ctrl: StreetPropsController) => {
      ctrl.addChunks(chunks)
      ctrl.addNightMats(nightMats)
      ctrl.addLampPoints(extraLamps)
    }
    if (propsCtrl) attach(propsCtrl)
    else onDetailsLoaded?.(attach)
  } catch (err) {
    console.warn("Failed to load building details:", err)
  }
}
