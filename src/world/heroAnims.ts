import * as THREE from "three"

type BoneObj = THREE.Object3D & {
  name?: string
  quaternion?: { x: number; y: number; z: number; w: number }
}

type Quat = [number, number, number, number]

function eulerXYZToQuat(rx: number, ry: number, rz: number): Quat {
  const c1 = Math.cos(rx * 0.5)
  const c2 = Math.cos(ry * 0.5)
  const c3 = Math.cos(rz * 0.5)
  const s1 = Math.sin(rx * 0.5)
  const s2 = Math.sin(ry * 0.5)
  const s3 = Math.sin(rz * 0.5)
  return [
    s1 * c2 * c3 + c1 * s2 * s3,
    c1 * s2 * c3 - s1 * c2 * s3,
    c1 * c2 * s3 + s1 * s2 * c3,
    c1 * c2 * c3 - s1 * s2 * s3,
  ]
}

function mulQuat(a: Quat, b: Quat): Quat {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ]
}

function findBone(root: THREE.Object3D, suffix: string): BoneObj | null {
  let found: BoneObj | null = null
  root.traverse((obj) => {
    if (found) return
    const b = obj as BoneObj
    if (b.name === `mixamorig${suffix}` || b.name === `mixamorig:${suffix}`) {
      found = b
    }
  })
  return found
}

const ThreeAnim = THREE as unknown as {
  QuaternionKeyframeTrack: new (name: string, times: number[], values: number[]) => THREE.VectorKeyframeTrack
  AnimationClip: new (name: string, duration: number, tracks: THREE.VectorKeyframeTrack[]) => THREE.AnimationClip
}

function quatTrack(
  root: THREE.Object3D,
  suffix: string,
  times: number[],
  deltas: [number, number, number][],
): THREE.VectorKeyframeTrack | null {
  const bone = findBone(root, suffix)
  if (!bone || !bone.name || !bone.quaternion) return null
  const rest: Quat = [bone.quaternion.x, bone.quaternion.y, bone.quaternion.z, bone.quaternion.w]
  const values: number[] = []
  for (const [rx, ry, rz] of deltas) {
    const out = mulQuat(rest, eulerXYZToQuat(rx, ry, rz))
    values.push(out[0], out[1], out[2], out[3])
  }
  return new ThreeAnim.QuaternionKeyframeTrack(`${bone.name}.quaternion`, times, values)
}

export interface ProceduralHeroClips {
  idle: THREE.AnimationClip
  sit: THREE.AnimationClip
}

/**
 * Synthesizes relaxed `idle` and `sit` AnimationClips directly from the
 * loaded Mixamo skeleton's rest quaternions so the hero never snaps to an A-pose.
 */
export function buildProceduralHeroClips(model: THREE.Object3D): ProceduralHeroClips {
  const idleTimes = [0, 1.8, 3.6]
  const idleTracks = [
    quatTrack(model, "LeftArm", idleTimes, [
      [0.44, 0, 0],
      [0.46, 0, -0.015],
      [0.44, 0, 0],
    ]),
    quatTrack(model, "RightArm", idleTimes, [
      [0.44, 0, 0],
      [0.46, 0, 0.015],
      [0.44, 0, 0],
    ]),
    quatTrack(model, "LeftForeArm", idleTimes, [
      [0, 0, 0.16],
      [0, 0, 0.19],
      [0, 0, 0.16],
    ]),
    quatTrack(model, "RightForeArm", idleTimes, [
      [0, 0, -0.16],
      [0, 0, -0.19],
      [0, 0, -0.16],
    ]),
    quatTrack(model, "Spine1", idleTimes, [
      [0, 0, 0],
      [0.022, 0, 0],
      [0, 0, 0],
    ]),
    quatTrack(model, "Head", idleTimes, [
      [0.015, -0.035, 0],
      [-0.01, 0.035, 0],
      [0.015, -0.035, 0],
    ]),
  ].filter((t): t is THREE.VectorKeyframeTrack => t !== null)

  const sitTimes = [0, 1.4, 2.8]
  const sitTracks = [
    quatTrack(model, "LeftUpLeg", sitTimes, [
      [1.42, 0, 0],
      [1.42, 0, 0],
      [1.42, 0, 0],
    ]),
    quatTrack(model, "RightUpLeg", sitTimes, [
      [1.42, 0, 0],
      [1.42, 0, 0],
      [1.42, 0, 0],
    ]),
    quatTrack(model, "LeftLeg", sitTimes, [
      [-1.42, 0, 0],
      [-1.42, 0, 0],
      [-1.42, 0, 0],
    ]),
    quatTrack(model, "RightLeg", sitTimes, [
      [-1.42, 0, 0],
      [-1.42, 0, 0],
      [-1.42, 0, 0],
    ]),
    quatTrack(model, "LeftArm", sitTimes, [
      [0.34, 0, 0],
      [0.36, 0, 0],
      [0.34, 0, 0],
    ]),
    quatTrack(model, "RightArm", sitTimes, [
      [0.34, 0, 0],
      [0.36, 0, 0],
      [0.34, 0, 0],
    ]),
    quatTrack(model, "LeftForeArm", sitTimes, [
      [0.32, 0, 0.24],
      [0.34, 0, 0.24],
      [0.32, 0, 0.24],
    ]),
    quatTrack(model, "RightForeArm", sitTimes, [
      [0.32, 0, -0.24],
      [0.34, 0, -0.24],
      [0.32, 0, -0.24],
    ]),
    quatTrack(model, "Spine1", sitTimes, [
      [-0.04, 0, 0],
      [-0.02, 0, 0],
      [-0.04, 0, 0],
    ]),
  ].filter((t): t is THREE.VectorKeyframeTrack => t !== null)

  return {
    idle: new ThreeAnim.AnimationClip("idle", 3.6, idleTracks),
    sit: new ThreeAnim.AnimationClip("sit", 2.8, sitTracks),
  }
}
