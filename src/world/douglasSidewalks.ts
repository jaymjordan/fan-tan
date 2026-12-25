import * as THREE from "three"

export type MapStreetLike = {
  osm_id?: number
  name?: string | null
  highway?: string
  width_m?: number
  points?: [number, number][]
}

/** Realistic 4-lane carriageway half-width (14.8 m kerb-to-kerb). */
export const DOUGLAS_TARGET_HALF_WIDTH = 7.4
/** Only widen Douglas Street ways whose OSM width exceeded kerb-to-kerb (> 16.5 m). */
export const DOUGLAS_MIN_SOURCE_WIDTH = 16.5
/** Keep bus kerb lane 1.4 m inside the new 7.4 m kerb. */
export const DOUGLAS_BUS_KERB_OFFSET = 6.0
export const DOUGLAS_SIDEWALK_TOP_Y = 0.001
export const DOUGLAS_ROAD_Y = -0.15

/** Standing on the widened east sidewalk beside The Hudson / 1675 Douglas St looking north. */
export const DOUGLAS_SHOT = {
  x: 221.5,
  z: -28.0,
  yaw: Math.PI,
  camDist: 6.2,
}

const VEHICLE_HIGHWAYS = new Set([
  "primary",
  "secondary",
  "tertiary",
  "residential",
  "unclassified",
  "living_street",
  "service",
  "primary_link",
  "secondary_link",
])

export type SidewalkSpan = {
  osmId?: number
  side: -1 | 1
  inner: [number, number][]
  outer: [number, number][]
}

type Segment = {
  ax: number
  az: number
  bx: number
  bz: number
  halfCut: number
}

function distSqToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax
  const vz = bz - az
  const lenSq = vx * vx + vz * vz
  if (lenSq < 1e-9) return (px - ax) * (px - ax) + (pz - az) * (pz - az)
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq))
  const cx = ax + t * vx
  const cz = az + t * vz
  return (px - cx) * (px - cx) + (pz - cz) * (pz - cz)
}

function polylineLength(pts: [number, number][]): number {
  let len = 0
  for (let i = 1; i < pts.length; i++) {
    len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
  }
  return len
}

function samplePolyline(
  pts: [number, number][],
  cum: number[],
  d: number,
): { x: number; z: number; tx: number; tz: number } {
  let i = 1
  while (i < cum.length - 1 && cum[i] < d) i++
  const d0 = cum[i - 1]
  const d1 = cum[i]
  const span = Math.max(1e-6, d1 - d0)
  const t = Math.max(0, Math.min(1, (d - d0) / span))
  const a = pts[i - 1]
  const b = pts[i]
  return {
    x: a[0] + (b[0] - a[0]) * t,
    z: a[1] + (b[1] - a[1]) * t,
    tx: (b[0] - a[0]) / span,
    tz: (b[1] - a[1]) / span,
  }
}

/**
 * Computes contiguous widened sidewalk ribbon spans along both sides of over-wide
 * downtown Douglas Street ways, leaving every cross-street intersection completely open.
 */
export function computeDouglasSidewalkSpans(streets: MapStreetLike[]): SidewalkSpan[] {
  const crossSegs: Segment[] = []
  const douglasWays: MapStreetLike[] = []

  for (const s of streets) {
    const pts = s.points
    if (!pts || pts.length < 2) continue
    const hw = s.highway ?? ""
    const name = (s.name ?? "").trim().toLowerCase()
    if (name === "douglas street" && VEHICLE_HIGHWAYS.has(hw)) {
      if ((s.width_m ?? 0) > DOUGLAS_MIN_SOURCE_WIDTH) douglasWays.push(s)
      continue
    }
    if (!VEHICLE_HIGHWAYS.has(hw)) continue
    const halfCut = (s.width_m ?? 8) * 0.5 + 2.2
    for (let i = 1; i < pts.length; i++) {
      crossSegs.push({
        ax: pts[i - 1][0],
        az: pts[i - 1][1],
        bx: pts[i][0],
        bz: pts[i][1],
        halfCut,
      })
    }
  }

  const hitsCrossStreet = (x: number, z: number): boolean => {
    for (const seg of crossSegs) {
      const dSq = distSqToSegment(x, z, seg.ax, seg.az, seg.bx, seg.bz)
      if (dSq < seg.halfCut * seg.halfCut) return true
    }
    return false
  }

  const spans: SidewalkSpan[] = []
  for (const way of douglasWays) {
    const pts = way.points!
    const outerHalf = (way.width_m ?? 22) * 0.5 + 0.25
    if (outerHalf <= DOUGLAS_TARGET_HALF_WIDTH + 0.6) continue

    const cum = [0]
    for (let i = 1; i < pts.length; i++) {
      cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
    }
    const total = cum[cum.length - 1]
    if (total < 18) continue

    const startMargin = 7.5
    const endMargin = total - 7.5
    const step = 2.0

    for (const side of [-1, 1] as (-1 | 1)[]) {
      let curInner: [number, number][] = []
      let curOuter: [number, number][] = []
      const flush = () => {
        if (curInner.length >= 2 && polylineLength(curInner) >= 5.0) {
          spans.push({ osmId: way.osm_id, side, inner: curInner, outer: curOuter })
        }
        curInner = []
        curOuter = []
      }

      for (let d = startMargin; d <= endMargin; d += step) {
        const s = samplePolyline(pts, cum, d)
        // Normal pointing outward toward the sidewalk side
        const nx = -s.tz * side
        const nz = s.tx * side
        const ix = s.x + nx * DOUGLAS_TARGET_HALF_WIDTH
        const iz = s.z + nz * DOUGLAS_TARGET_HALF_WIDTH
        const mx = s.x + nx * ((DOUGLAS_TARGET_HALF_WIDTH + outerHalf) * 0.5)
        const mz = s.z + nz * ((DOUGLAS_TARGET_HALF_WIDTH + outerHalf) * 0.5)
        const ox = s.x + nx * outerHalf
        const oz = s.z + nz * outerHalf

        if (hitsCrossStreet(ix, iz) || hitsCrossStreet(mx, mz) || hitsCrossStreet(ox, oz)) {
          flush()
          continue
        }
        curInner.push([ix, iz])
        curOuter.push([ox, oz])
      }
      flush()
    }
  }

  return spans
}

function pushOrientedQuad(
  out: number[],
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  p3: [number, number, number],
  targetNx: number,
  targetNy: number,
  targetNz: number,
): void {
  const ux = p1[0] - p0[0]
  const uy = p1[1] - p0[1]
  const uz = p1[2] - p0[2]
  const vx = p2[0] - p0[0]
  const vy = p2[1] - p0[1]
  const vz = p2[2] - p0[2]
  const nx = uy * vz - uz * vy
  const ny = uz * vx - ux * vz
  const nz = ux * vy - uy * vx
  const dot = nx * targetNx + ny * targetNy + nz * targetNz
  if (dot >= 0) {
    out.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3)
  } else {
    out.push(...p0, ...p2, ...p1, ...p0, ...p3, ...p2)
  }
}

export type DouglasSidewalkLayer = {
  group: THREE.Group
  walkMeshes: THREE.Mesh[]
  spanCount: number
}

/**
 * Builds the widened Douglas Street sidewalk ribbons and 15 cm kerb faces using only
 * two shared-material meshes matching the existing `#cfc9bd` concrete (zero extra textures).
 */
export function createDouglasSidewalks(streets: MapStreetLike[]): DouglasSidewalkLayer {
  const group = new THREE.Group()
  const spans = computeDouglasSidewalkSpans(streets)
  if (!spans.length) return { group, walkMeshes: [], spanCount: 0 }

  const topPositions: number[] = []
  const kerbPositions: number[] = []

  for (const span of spans) {
    const n = span.inner.length
    for (let i = 0; i < n - 1; i++) {
      const a = span.inner[i]
      const b = span.outer[i]
      const c = span.outer[i + 1]
      const d = span.inner[i + 1]

      // Top concrete sidewalk slab (guaranteed +Y upward normal)
      pushOrientedQuad(
        topPositions,
        [a[0], DOUGLAS_SIDEWALK_TOP_Y, a[1]],
        [b[0], DOUGLAS_SIDEWALK_TOP_Y, b[1]],
        [c[0], DOUGLAS_SIDEWALK_TOP_Y, c[1]],
        [d[0], DOUGLAS_SIDEWALK_TOP_Y, d[1]],
        0,
        1,
        0,
      )

      // Vertical kerb face facing inward toward the carriageway
      const inX = a[0] - b[0]
      const inZ = a[1] - b[1]
      pushOrientedQuad(
        kerbPositions,
        [a[0], DOUGLAS_ROAD_Y, a[1]],
        [d[0], DOUGLAS_ROAD_Y, d[1]],
        [d[0], DOUGLAS_SIDEWALK_TOP_Y, d[1]],
        [a[0], DOUGLAS_SIDEWALK_TOP_Y, a[1]],
        inX,
        0,
        inZ,
      )
    }

    // End cap kerb faces at start and end of each block span
    const firstIn = span.inner[0]
    const firstOut = span.outer[0]
    const nextIn = span.inner[1]
    pushOrientedQuad(
      kerbPositions,
      [firstIn[0], DOUGLAS_ROAD_Y, firstIn[1]],
      [firstOut[0], DOUGLAS_ROAD_Y, firstOut[1]],
      [firstOut[0], DOUGLAS_SIDEWALK_TOP_Y, firstOut[1]],
      [firstIn[0], DOUGLAS_SIDEWALK_TOP_Y, firstIn[1]],
      firstIn[0] - nextIn[0],
      0,
      firstIn[1] - nextIn[1],
    )
    const lastIn = span.inner[n - 1]
    const lastOut = span.outer[n - 1]
    const prevIn = span.inner[n - 2]
    pushOrientedQuad(
      kerbPositions,
      [lastIn[0], DOUGLAS_ROAD_Y, lastIn[1]],
      [lastOut[0], DOUGLAS_ROAD_Y, lastOut[1]],
      [lastOut[0], DOUGLAS_SIDEWALK_TOP_Y, lastOut[1]],
      [lastIn[0], DOUGLAS_SIDEWALK_TOP_Y, lastIn[1]],
      lastIn[0] - prevIn[0],
      0,
      lastIn[1] - prevIn[1],
    )
  }

  const topGeo = new THREE.BufferGeometry()
  topGeo.setAttribute("position", new THREE.Float32BufferAttribute(topPositions, 3))
  topGeo.computeVertexNormals()
  const topMat = new THREE.MeshStandardMaterial({
    color: "#cfc9bd",
    roughness: 0.9,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  })
  const topMesh = new THREE.Mesh(topGeo, topMat)
  topMesh.receiveShadow = true
  topMesh.castShadow = false
  ;(topMesh as unknown as { name: string }).name = "douglas_sidewalks_top"
  group.add(topMesh)

  const kerbGeo = new THREE.BufferGeometry()
  kerbGeo.setAttribute("position", new THREE.Float32BufferAttribute(kerbPositions, 3))
  kerbGeo.computeVertexNormals()
  const kerbMat = new THREE.MeshStandardMaterial({
    color: "#b5afa3",
    roughness: 0.88,
    metalness: 0,
  })
  const kerbMesh = new THREE.Mesh(kerbGeo, kerbMat)
  kerbMesh.receiveShadow = true
  kerbMesh.castShadow = false
  ;(kerbMesh as unknown as { name: string }).name = "douglas_sidewalks_kerb"
  group.add(kerbMesh)

  return { group, walkMeshes: [topMesh], spanCount: spans.length }
}

function closestPointOnPolyline(
  px: number,
  pz: number,
  pts: [number, number][],
): { cx: number; cz: number; dist: number } {
  let bestDistSq = Infinity
  let bestX = px
  let bestZ = pz
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1]
    const [bx, bz] = pts[i]
    const vx = bx - ax
    const vz = bz - az
    const lenSq = vx * vx + vz * vz
    const t = lenSq < 1e-9 ? 0 : Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq))
    const cx = ax + t * vx
    const cz = az + t * vz
    const dSq = (px - cx) * (px - cx) + (pz - cz) * (pz - cz)
    if (dSq < bestDistSq) {
      bestDistSq = dSq
      bestX = cx
      bestZ = cz
    }
  }
  return { cx: bestX, cz: bestZ, dist: Math.sqrt(bestDistSq) }
}

/**
 * Pulls downtown Douglas Street bus kerb-lane waypoints smoothly inside 6.0 m of
 * the road centreline so the double-decker bus rides cleanly beside the widened 7.4 m kerb.
 * Handles mismatched lengths between `points` (coarse) and `points_kerb_lane` (densely sampled).
 */
export function adjustDouglasBusKerbLane(
  centrePoints: [number, number][],
  kerbPoints: [number, number][],
): [number, number][] {
  if (!kerbPoints.length) return []
  if (centrePoints.length < 2) return kerbPoints.map(([x, z]) => [x, z])
  return kerbPoints.map(([kx, kz]) => {
    const inDowntownDouglas = kz >= -380 && kz <= 800 && kx >= 85 && kx <= 240
    if (!inDowntownDouglas) return [kx, kz]
    const { cx, cz, dist } = closestPointOnPolyline(kx, kz, centrePoints)
    if (dist <= DOUGLAS_BUS_KERB_OFFSET || dist < 1e-4) return [kx, kz]
    const scale = DOUGLAS_BUS_KERB_OFFSET / dist
    return [cx + (kx - cx) * scale, cz + (kz - cz) * scale]
  })
}
