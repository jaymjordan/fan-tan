import * as THREE from "three"

/**
 * Acoustic guitar aligned cleanly along local +X (body -> neck) and facing +Z
 * with slim 0.072 m body depth so strumming and fretting hands stay outside the soundboard.
 */
export function createGuitarProp(): THREE.Group {
  const group = new THREE.Group()
  const spruceMat = new THREE.MeshStandardMaterial({ color: "#c9965b", roughness: 0.46, metalness: 0.04 })
  const sideMat = new THREE.MeshStandardMaterial({ color: "#6d3f22", roughness: 0.52, metalness: 0.05 })
  const darkMat = new THREE.MeshStandardMaterial({ color: "#2b211b", roughness: 0.68, metalness: 0.04 })
  const mapleMat = new THREE.MeshStandardMaterial({ color: "#b68854", roughness: 0.52, metalness: 0.04 })
  const creamMat = new THREE.MeshStandardMaterial({ color: "#efe4cf", roughness: 0.58 })
  const metalMat = new THREE.MeshStandardMaterial({ color: "#cfd3d6", roughness: 0.3, metalness: 0.8 })
  const brassMat = new THREE.MeshStandardMaterial({ color: "#c7a24e", roughness: 0.35, metalness: 0.78 })

  // Lower & upper bout sides (mahogany) + thin spruce front soundboard (total depth = 0.072 m)
  const lowerSide = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.07, 18), sideMat)
  lowerSide.rotation.x = Math.PI / 2
  lowerSide.position.set(-0.085, 0, 0)
  const upperSide = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.07, 18), sideMat)
  upperSide.rotation.x = Math.PI / 2
  upperSide.position.set(0.085, 0, 0)
  const waist = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.18, 0.07), sideMat)
  waist.position.set(0, 0, 0)

  const lowerTop = new THREE.Mesh(new THREE.CylinderGeometry(0.163, 0.163, 0.008, 18), spruceMat)
  lowerTop.rotation.x = Math.PI / 2
  lowerTop.position.set(-0.085, 0, 0.032)
  const upperTop = new THREE.Mesh(new THREE.CylinderGeometry(0.123, 0.123, 0.008, 18), spruceMat)
  upperTop.rotation.x = Math.PI / 2
  upperTop.position.set(0.085, 0, 0.032)

  // Soundhole, cream rosette, dark pickguard, rosewood bridge & saddle
  const rosette = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.005, 6, 18), creamMat)
  rosette.position.set(0.045, 0, 0.037)
  const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.008, 16), darkMat)
  hole.rotation.x = Math.PI / 2
  hole.position.set(0.045, 0, 0.034)
  const pickguard = new THREE.Mesh(new THREE.CircleGeometry(0.055, 14), darkMat)
  pickguard.position.set(0.01, -0.058, 0.0375)
  pickguard.scale.set(1.25, 0.72, 1)
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.115, 0.012), darkMat)
  bridge.position.set(-0.115, 0, 0.038)
  const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.088, 0.015), creamMat)
  saddle.position.set(-0.11, 0, 0.039)

  // Neck, fretboard, nut, angled headstock & tuning pegs (aligned directly with local +X)
  const neck = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.042, 0.024), mapleMat)
  neck.position.set(0.355, 0, 0.016)
  const fretboard = new THREE.Mesh(new THREE.BoxGeometry(0.41, 0.044, 0.008), darkMat)
  fretboard.position.set(0.335, 0, 0.031)
  const nut = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.046, 0.012), creamMat)
  nut.position.set(0.54, 0, 0.033)
  const headstock = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.058, 0.016), sideMat)
  headstock.position.set(0.59, 0, 0.014)
  headstock.rotation.y = 0.22

  for (const px of [0.565, 0.595, 0.625]) {
    for (const side of [-1, 1]) {
      const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.02, 6), brassMat)
      peg.position.set(px, side * 0.036, 0.014)
      group.add(peg)
    }
  }

  // Subtle strings running from bridge to nut just in front of the soundboard
  for (const sy of [-0.016, -0.005, 0.005, 0.016]) {
    const str = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.0022, 0.0022), metalMat)
    str.position.set(0.215, sy, 0.041)
    group.add(str)
  }

  for (const m of [lowerSide, upperSide, waist, lowerTop, upperTop, rosette, hole, pickguard, bridge, saddle, neck, fretboard, nut, headstock]) {
    m.castShadow = true
    group.add(m)
  }
  return group
}

/** Placeholder open paperback book sized for `mixamorigLeftHand` attachment (Ruth). */
export function createBookProp(): THREE.Group {
  const group = new THREE.Group()
  const coverMat = new THREE.MeshStandardMaterial({ color: "#4e6d5b", roughness: 0.75 })
  const pageMat = new THREE.MeshStandardMaterial({ color: "#f3ead8", roughness: 0.9 })

  const cover = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.02, 0.17), coverMat)
  const pagesLeft = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.024, 0.155), pageMat)
  pagesLeft.position.set(-0.058, 0.01, 0)
  pagesLeft.rotation.z = -0.14
  const pagesRight = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.024, 0.155), pageMat)
  pagesRight.position.set(0.058, 0.01, 0)
  pagesRight.rotation.z = 0.14

  for (const m of [cover, pagesLeft, pagesRight]) {
    m.castShadow = true
    group.add(m)
  }
  return group
}

/** Placeholder braided dog leash sized for `mixamorigRightHand` attachment (Jamal). */
export function createLeashProp(): THREE.Group {
  const group = new THREE.Group()
  const strapMat = new THREE.MeshStandardMaterial({ color: "#7a4428", roughness: 0.8 })
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.01, 8, 14), strapMat)
  const lead = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.65, 8), strapMat)
  lead.position.set(0, -0.32, 0.18)
  lead.rotation.x = 0.52
  handle.castShadow = true
  lead.castShadow = true
  group.add(handle, lead)
  return group
}

/**
 * Placeholder 0.95 m worktop counter placed in world space 0.36 m in front of
 * Arjun, June, and Hana (`idle_counter` per LOADING_NOTE.md).
 */
export function createCounterProp(): THREE.Group {
  const group = new THREE.Group()
  const baseMat = new THREE.MeshStandardMaterial({ color: "#5e4a3b", roughness: 0.85 })
  const topMat = new THREE.MeshStandardMaterial({ color: "#dfd6c7", roughness: 0.55 })

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.9, 0.56), baseMat)
  body.position.set(0, 0.45, 0)
  body.castShadow = true
  body.receiveShadow = true

  const top = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.05, 0.62), topMat)
  top.position.set(0, 0.925, 0)
  top.castShadow = true
  top.receiveShadow = true

  group.add(body, top)
  return group
}
