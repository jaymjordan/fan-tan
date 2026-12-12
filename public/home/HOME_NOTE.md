# Fan Tan home_chatham_101_v3: Victoria's home, 101-555 Chatham Street

v3 applies Jay's architectural corrections to v2: (1) the east bedroom cantilevers over the courtyard, (2) the townhouses alternate (reversed plans), and (3) the courtyard is a three-sided light well. **Node names, hinge names, walk meshes, spawn names, stair geometry, coordinates, world alignment and the home_meta.json schema are unchanged from v1/v2**, so v3 is a drop-in replacement. v1 and v2 outputs are untouched. No logos, brands or readable text.

Load both GLBs at (0,0,0), scale 1, no rotation (three.js metres, +X east, +Y up, -Z north). Unit-local frame as before (x=0 is the building east/alley line, z=0 the north party wall inner face, +Z south).

## Files
| File | Triangles | Draw calls | Materials | Size |
|---|---|---|---|---|
| chatham_101_exterior.glb | 15,089 (v2 14,221) | 24 | 9 | 1.02 MB |
| chatham_101_interior.glb | 43,118 (v2 40,006) | 62 | 14 | 2.79 MB |

## 1. East bedroom overhang (1.07 m = 3.5 ft)
- Victoria's bedroom now runs east to local x = -2.59 (outer face; inner face -2.74), was -3.66 / -3.81. The ground-floor east wall, French doors, hinges and valance are unchanged and sit under the overhang.
- Extended: upper floor planks (home_floor_upper walk mesh, now to x=-2.74), ceiling (home_ceiling_upper), north and south side walls (new colliders north_party_wall_overhang / south_party_wall_overhang; the south one lives in home_cut_south), east wall with the same window (WIN_E) and frame/glass/sills/curtains, dark-siding cladding on the cantilevered east face.
- Soffit: light underside at y=2.65 (the ground ceiling height) spanning x -3.66..-2.59 and the full courtyard width, with a raised trim ring, a dark fascia flashing on the east edge and three recessed warm downlights at local x=-3.05 (z 1.15 / 2.30 / 3.45). The soffit is part of home_shell.
- Clearances under it: French-door frame top 2.3, valance 2.6, bulkhead lights centred at y=2.05, red-maple top 2.2, schefflera and all furniture below 2.0, lattice screen posts 2.5. Soffit underside is 2.65. A three-quarter under-overhang render (render_courtyard_under_overhang.png) confirms there is no clipping.
- New bedroom bay: window bench under the east window (collider window_bench), tall planter (overhang_planter), extra rug, a second flush ceiling light. Bed, desk, spawn morning_wake and the interactables are unchanged.
- The exterior GLB gets no visible overhang: the courtyard lives inside the v2 building box in the world, so the cantilever only exists in the interior scene. The exterior's east upper window skin is unchanged.

## 2. Alternating reversed-plan neighbours
- **Interior GLB (light well):** the north and south neighbours come flush to the alley. Ground storey: light grey concrete block with charcoal accent blocks directly behind the cedar lattice. Above: dark vertical siding with a floor-line band, windows, and a cornice, rising to 14 m. The lattice screens moved 0.13 m inward (centres z -0.08 and 4.68) so the neighbour walls sit right behind them; plant shelf, vines, baskets, wall pots, fairy lights and fern/heuchera pots shifted with them.
- **Unit 102 (reversed plan):** in both GLBs its east face is flush to the alley with its door, canopy, bulkhead light, lit kitchen/bedroom windows and dark upper siding (no east fence). Its fenced courtyard (cedar boards, lattice top third, header beam, closed gate with strap hinges) is on the west breezeway. Unit 101 keeps its east courtyard fence and gate and west door; unit 103 returns to an east courtyard fence with a closed gate and a west door.
- Exterior colliders: facade_102 (east), fence_102_west (two boxes), plus the existing fence_101 / fence_103 boxes.

## 3. Light well
West: Unit 101's own wall with the cantilevered bedroom and the upper storeys above (home_building_above, dark siding, cornice). North: neighbour wall in home_shell (always visible). South: neighbour wall in home_cut_south, so it is hidden in cutaway shots like v1/v2 (the cutaway camera hides it, home_building_above and home_backdrop). Open to the east cedar fence/alley and the sky.

## Changed values in home_meta.json
- version home_chatham_101_v3, new v3Changes text.
- rooms.victoria_bedroom: x extent now local -2.74..-7.11 (was -3.81..-7.11); dims.victoriaBedroom_m = [4.37, 4.6]. courtyard room unchanged.
- lightCandidates: added "courtyard soffit downlights" (local -3.05, 2.55, 2.3); the interior list is otherwise as v2.
- colliders: boxes3d 71 -> 74 plus shifted courtyard-screen / shelf / pot boxes; east_wall now spans y 0..2.9 only, with new east_wall_upper at y 2.67..5.8; exterior boxes list includes facade_102 and fence_102_west. Interactables, spawns, doors, stairs, walk meshes, excludeInstances: unchanged.

## Verification
- three r170 GLTFLoader (verify_gltfloader_home.txt): 0 load errors or check failures; triangle counts match home_meta.json (exterior 15,089, interior 43,118); all six walk meshes present; new ray-down probes on the overhang floor (x=-3.2 and -2.9) hit home_floor_upper at y=2.900; the courtyard probe under the overhang hits home_courtyard_floor; upward rays hit the soffit at y 2.64-2.65; flight 1 climbs 0 -> 1.45, flight 2 1.45 -> 2.81, minimum stair headroom 2.78 m; door and gate hinge offsets <= 0.0005 m.
- Exterior footprint audit (exterior_audit.txt): "AUDIT vertices 29773 inside buildings deeper than 3 cm: 0" (includes w151011176). New facade and fence geometry stays at or beyond 3.5 cm outside the v2 walls and no two coplanar same-direction surfaces were introduced.

## Renders (Blender Cycles, dusk, 1600x900)
- render_exterior_courtyard.png: high alley view into the light well (bedroom overhang with its window above the French doors, grey block and dark siding neighbours on both sides, red chairs, lattice).
- render_cutaway_overview.png: cutaway with the cantilevered bedroom over the courtyard.
- render_world_alley_exterior.png: alley bays alternate: 103 fence and gate in front, 102 flush facade with door and canopy, 101 fence beyond.
- render_interior_living_doors.png: the view out the French doors.
- render_interior_living_stairs.png: living room (as v2) and render_courtyard_under_overhang.png: soffit, bulkheads, maple and lattice.

## Performance note
About 58k triangles total (v2 54k); the added cost is the three tall light-well walls and the extra fences/facades. If it needs trimming, the dark siding strips on the home_building_above / backdrop nodes are the cheapest to simplify.
