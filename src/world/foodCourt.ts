import * as THREE from "three"

export type FoodCourtSeat = {
  id: string
  x: number
  y: number
  z: number
  yaw: number
  isWindowSeat: boolean
  windowLookPos: [number, number, number]
}

export const FOOD_COURT_CENTER = { x: -590, y: 0, z: -2676 }
export const FOOD_COURT_BOUNDS = {
  minX: -599,
  maxX: -581,
  minZ: -2683,
  maxZ: -2669,
}

export const FOOD_COURT_SEATS: FoodCourtSeat[] = [
  {
    id: "window_seat_1",
    x: -586.0,
    y: 0,
    z: -2671.0,
    yaw: 0,
    isWindowSeat: true,
    windowLookPos: [-586.0, 1.8, -2664.0],
  },
  {
    id: "window_seat_2",
    x: -592.0,
    y: 0,
    z: -2671.0,
    yaw: 0,
    isWindowSeat: true,
    windowLookPos: [-592.0, 1.8, -2664.0],
  },
  {
    id: "hall_seat_1",
    x: -586.0,
    y: 0,
    z: -2675.2,
    yaw: Math.PI / 2,
    isWindowSeat: false,
    windowLookPos: [-581.0, 1.8, -2675.2],
  },
  {
    id: "hall_seat_2",
    x: -592.0,
    y: 0,
    z: -2675.2,
    yaw: -Math.PI / 2,
    isWindowSeat: false,
    windowLookPos: [-581.0, 1.8, -2675.2],
  },
]

export function isInsideFoodCourt(x: number, z: number): boolean {
  return (
    x >= FOOD_COURT_BOUNDS.minX &&
    x <= FOOD_COURT_BOUNDS.maxX &&
    z >= FOOD_COURT_BOUNDS.minZ &&
    z <= FOOD_COURT_BOUNDS.maxZ
  )
}

/** Solid wall and counter colliders inside the Uptown food court hall. */
export function foodCourtBlocked(x: number, z: number, radius = 0.3): boolean {
  // Only apply inside/around the food court footprint
  if (x < -600 || x > -580 || z < -2684 || z > -2668) return false
  // North, South, East walls
  if (z < -2682.7 + radius || z > -2669.3 - radius || x > -581.3 - radius) return true
  // West wall except the wide entrance (z in [-2678.5, -2673.5])
  if (x < -598.7 + radius && (z < -2678.5 || z > -2673.5)) return true
  // Arjun's counter & neighbouring stalls along north wall
  if (z < -2679.2 + radius && x > -597.5 - radius && x < -583.5 + radius) return true
  return false
}

export function nearestFoodCourtSeat(x: number, z: number, maxDist = 2.0): { seat: FoodCourtSeat; dist: number } | null {
  let best: FoodCourtSeat | null = null
  let bestDist = maxDist
  for (const seat of FOOD_COURT_SEATS) {
    const d = Math.hypot(seat.x - x, seat.z - z)
    if (d < bestDist) {
      bestDist = d
      best = seat
    }
  }
  return best ? { seat: best, dist: bestDist } : null
}

/** Builds a cozy, warm-lit Uptown Food Court hall with big rain windows, tables, chairs, and stalls. */
export function createFoodCourt(): THREE.Group {
  const group = new THREE.Group()
  const { x: cx, z: cz } = FOOD_COURT_CENTER

  const floorMat = new THREE.MeshStandardMaterial({ color: "#6d5846", roughness: 0.72, metalness: 0.05 })
  const wallMat = new THREE.MeshStandardMaterial({ color: "#d8cfc0", roughness: 0.85 })
  const trimMat = new THREE.MeshStandardMaterial({ color: "#2d333b", roughness: 0.45, metalness: 0.35 })
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: "#c8dce8",
    roughness: 0.08,
    metalness: 0.05,
    transmission: 0.65,
    transparent: true,
    opacity: 0.36,
  })
  const woodMat = new THREE.MeshStandardMaterial({ color: "#8c623d", roughness: 0.68 })
  const chairMat = new THREE.MeshStandardMaterial({ color: "#3d4854", roughness: 0.7 })
  const stallMat = new THREE.MeshStandardMaterial({ color: "#4e3e33", roughness: 0.8 })
  const warmBulbMat = new THREE.MeshBasicMaterial({ color: "#ffe1a6" })

  // Floor & roof
  const floor = new THREE.Mesh(new THREE.BoxGeometry(18, 0.06, 14), floorMat)
  floor.position.set(cx, 0.01, cz)
  floor.receiveShadow = true
  group.add(floor)

  const roof = new THREE.Mesh(new THREE.BoxGeometry(18.6, 0.25, 14.6), wallMat)
  roof.position.set(cx, 4.6, cz)
  roof.castShadow = true
  roof.receiveShadow = true
  group.add(roof)

  // North back wall (behind vendor counters)
  const northWall = new THREE.Mesh(new THREE.BoxGeometry(18, 4.5, 0.25), wallMat)
  northWall.position.set(cx, 2.25, cz - 7)
  northWall.castShadow = true
  northWall.receiveShadow = true
  group.add(northWall)

  // West entrance wall with wide open doorway facing Uptown bus stop
  const westTop = new THREE.Mesh(new THREE.BoxGeometry(0.25, 1.4, 14), wallMat)
  westTop.position.set(cx - 9, 3.8, cz)
  const westLeft = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.1, 4.5), wallMat)
  westLeft.position.set(cx - 9, 1.55, cz - 4.75)
  const westRight = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.1, 4.5), wallMat)
  westRight.position.set(cx - 9, 1.55, cz + 4.75)
  group.add(westTop, westLeft, westRight)

  // Big South (+Z) and East (+X) window walls
  const southGlass = new THREE.Mesh(new THREE.BoxGeometry(17.6, 3.8, 0.06), glassMat)
  southGlass.position.set(cx, 2.25, cz + 7)
  const southSill = new THREE.Mesh(new THREE.BoxGeometry(18, 0.45, 0.28), trimMat)
  southSill.position.set(cx, 0.225, cz + 7)
  group.add(southGlass, southSill)

  const eastGlass = new THREE.Mesh(new THREE.BoxGeometry(0.06, 3.8, 13.6), glassMat)
  eastGlass.position.set(cx + 9, 2.25, cz)
  const eastSill = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.45, 14), trimMat)
  eastSill.position.set(cx + 9, 0.225, cz)
  group.add(eastGlass, eastSill)

  // Mullions along the big south rain window
  for (let mx = cx - 6; mx <= cx + 6; mx += 3) {
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.1, 4.4, 0.14), trimMat)
    mullion.position.set(mx, 2.2, cz + 7)
    group.add(mullion)
  }

  // Two neighbouring food stalls beside Arjun's counter
  for (const sx of [cx - 5.6, cx + 4.4]) {
    const counter = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.95, 0.7), stallMat)
    counter.position.set(sx, 0.475, cz - 4.6)
    counter.castShadow = true
    counter.receiveShadow = true
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.75, 0.25), trimMat)
    fascia.position.set(sx, 3.3, cz - 5.2)
    group.add(counter, fascia)
  }

  // Warm pendant lights & interior PointLights
  for (const lx of [cx - 4.5, cx + 1.5]) {
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.26, 12), trimMat)
    shade.position.set(lx, 3.5, cz + 1.5)
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), warmBulbMat)
    bulb.position.set(lx, 3.36, cz + 1.5)
    const light = new THREE.PointLight("#ffcf8a", 3.5, 22, 1.4)
    light.position.set(lx, 3.25, cz + 1.5)
    group.add(shade, bulb, light)
  }

  // Tables & chairs for each seat
  const addTable = (tx: number, tz: number) => {
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.05, 16), woodMat)
    top.position.set(tx, 0.74, tz)
    top.castShadow = true
    top.receiveShadow = true
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.72, 10), trimMat)
    leg.position.set(tx, 0.36, tz)
    group.add(top, leg)
  }

  addTable(-586.0, -2670.15)
  addTable(-592.0, -2670.15)
  addTable(-589.0, -2675.2)

  for (const seat of FOOD_COURT_SEATS) {
    const chair = new THREE.Group()
    const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.06, 0.44), chairMat)
    cushion.position.set(0, 0.44, 0)
    cushion.castShadow = true
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.44, 0.06), chairMat)
    back.position.set(0, 0.68, -0.2)
    back.castShadow = true
    for (const [lx, lz] of [
      [-0.18, -0.18],
      [0.18, -0.18],
      [-0.18, 0.18],
      [0.18, 0.18],
    ]) {
      const cleg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.44, 6), trimMat)
      cleg.position.set(lx, 0.22, lz)
      chair.add(cleg)
    }
    chair.add(cushion, back)
    chair.position.set(seat.x, seat.y, seat.z)
    chair.rotation.y = seat.yaw
    group.add(chair)
  }

  return group
}
