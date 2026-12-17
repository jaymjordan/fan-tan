import * as THREE from "three"

interface TrafficCar {
  group: THREE.Group
  laneX: number
  dirZ: 1 | -1
  z: number
  speed: number
  headMat: THREE.MeshBasicMaterial
  tailMat: THREE.MeshBasicMaterial
}

export interface StreetTrafficController {
  group: THREE.Group
  update(dt: number, px: number, pz: number, nightWeight: number, duskWeight: number): void
}

const CAR_COLOURS = ["#324152", "#6e3535", "#3a4c3e", "#5b554e"]
const MIN_Z = -280
const MAX_Z = 160

function buildCarMesh(colour: string): {
  group: THREE.Group
  headMat: THREE.MeshBasicMaterial
  tailMat: THREE.MeshBasicMaterial
} {
  const group = new THREE.Group()
  const bodyMat = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.42, metalness: 0.35 })
  const cabinMat = new THREE.MeshStandardMaterial({ color: "#1c2430", roughness: 0.2, metalness: 0.5 })
  const wheelMat = new THREE.MeshStandardMaterial({ color: "#181a1e", roughness: 0.85 })
  const headMat = new THREE.MeshBasicMaterial({ color: "#fff4d8" })
  const tailMat = new THREE.MeshBasicMaterial({ color: "#ff3b30" })

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.58, 4.1), bodyMat)
  body.position.y = 0.52
  body.castShadow = true
  body.receiveShadow = true
  group.add(body)

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.52, 2.05), cabinMat)
  cabin.position.set(0, 1.05, -0.15)
  cabin.castShadow = true
  group.add(cabin)

  const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 12)
  wheelGeo.rotateZ(Math.PI / 2)
  for (const wx of [-0.84, 0.84]) {
    for (const wz of [-1.25, 1.25]) {
      const wheel = new THREE.Mesh(wheelGeo, wheelMat)
      wheel.position.set(wx, 0.32, wz)
      group.add(wheel)
    }
  }

  const lightGeo = new THREE.PlaneGeometry(0.28, 0.14)
  for (const lx of [-0.62, 0.62]) {
    const head = new THREE.Mesh(lightGeo, headMat)
    head.position.set(lx, 0.56, 2.06)
    group.add(head)
    const tail = new THREE.Mesh(lightGeo, tailMat)
    tail.position.set(lx, 0.58, -2.06)
    tail.rotation.y = Math.PI
    group.add(tail)
  }

  return { group, headMat, tailMat }
}

/**
 * Creates a lightweight pool of ambient cars along Douglas St.
 * Road surface is at y = -0.15 in Victoria's OSM world frame.
 */
export function createStreetTraffic(): StreetTrafficController {
  const group = new THREE.Group()
  const specs: Array<{ laneX: number; dirZ: 1 | -1; z: number; speed: number; colour: string }> = [
    { laneX: 216.8, dirZ: -1, z: 95, speed: 8.2, colour: CAR_COLOURS[0] },
    { laneX: 216.8, dirZ: -1, z: -135, speed: 7.6, colour: CAR_COLOURS[1] },
    { laneX: 201.5, dirZ: 1, z: -210, speed: 8.5, colour: CAR_COLOURS[2] },
    { laneX: 201.5, dirZ: 1, z: 10, speed: 7.9, colour: CAR_COLOURS[3] },
  ]

  const cars: TrafficCar[] = specs.map((spec) => {
    const built = buildCarMesh(spec.colour)
    built.group.position.set(spec.laneX, -0.15, spec.z)
    built.group.rotation.y = spec.dirZ === 1 ? 0 : Math.PI
    group.add(built.group)
    return {
      group: built.group,
      laneX: spec.laneX,
      dirZ: spec.dirZ,
      z: spec.z,
      speed: spec.speed,
      headMat: built.headMat,
      tailMat: built.tailMat,
    }
  })

  return {
    group,
    update(dt, px, pz, nightWeight, duskWeight) {
      const lightGlow = Math.max(0.25, Math.min(1, nightWeight + duskWeight * 0.75))
      for (const car of cars) {
        const dzToHero = (pz - car.z) * car.dirZ
        const heroBlocking = Math.abs(px - car.laneX) < 2.6 && dzToHero > 0 && dzToHero < 11
        if (!heroBlocking) {
          car.z += car.dirZ * car.speed * dt
          if (car.dirZ === -1 && car.z < MIN_Z) car.z = MAX_Z
          else if (car.dirZ === 1 && car.z > MAX_Z) car.z = MIN_Z
          car.group.position.z = car.z
        }
        car.headMat.color.setRGB(lightGlow, lightGlow * 0.96, lightGlow * 0.85)
        car.tailMat.color.setRGB(lightGlow, 0.12 * lightGlow, 0.1 * lightGlow)
      }
    },
  }
}
