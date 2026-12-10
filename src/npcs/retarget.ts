import * as THREE from "three"

/** Reads `userData.hips_height_m` from a loaded character root (hero defaults to 0.828 m). */
export function hipsHeight(root: THREE.Object3D, fallback = 0.828): number {
  let height: number | null = null
  root.traverse((obj) => {
    if (obj.userData && typeof obj.userData.hips_height_m === "number") {
      height = obj.userData.hips_height_m
    }
  })
  return height ?? fallback
}

/**
 * Retargets a Mixamo animation clip from `sourceRoot` to `targetRoot` by preserving
 * bone quaternion rotations and scaling `mixamorigHips.position` by the hip-height ratio.
 */
export function retargetClip(
  clip: THREE.AnimationClip,
  sourceRoot: THREE.Object3D,
  targetRoot: THREE.Object3D,
): THREE.AnimationClip {
  const ratio = hipsHeight(targetRoot) / hipsHeight(sourceRoot)
  const cloned = clip.clone()
  cloned.tracks = cloned.tracks
    .filter((track) => track.name.endsWith(".quaternion") || track.name.endsWith("mixamorigHips.position"))
    .map((track) => {
      if (!track.name.endsWith("mixamorigHips.position")) return track
      const values = track.values.slice()
      for (let i = 0; i < values.length; i++) values[i] *= ratio
      return new THREE.VectorKeyframeTrack(track.name, track.times, values)
    })
  return cloned
}
