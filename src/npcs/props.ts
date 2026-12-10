import * as THREE from "three"

/** Placeholder acoustic guitar sized for `mixamorigSpine` attachment (Noor & Leo). */
export function createGuitarProp(): THREE.Group {
  const group = new THREE.Group()
  const woodMat = new THREE.MeshStandardMaterial({ color: "#9c5e34", roughness: 0.55, metalness: 0.05 })
  const darkMat = new THREE.MeshStandardMaterial({ color: "#2b211b", roughness: 0.7 })

  const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.09, 16), woodMat)
  lower.rotation.x = Math.PI / 2
  lower.position.set(-0.08, 0, 0)
  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.09, 16), woodMat)
  upper.rotation.x = Math.PI / 2
  upper.position.set(0.08, 0.02, 0)
  const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.095, 12), darkMat)
  hole.rotation.x = Math.PI / 2
  hole.position.set(0.02, 0.01, 0)
  const neck = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.045, 0.03), darkMat)
  neck.position.set(0.32, 0.06, 0)
  neck.rotation.z = 0.16

  for (const m of [lower, upper, hole, neck]) {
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
