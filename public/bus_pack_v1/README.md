# bus_pack_v1: Chatham St bus stop and walkable double-decker

Fan Tan / Lantern Days, hero zone pack. Procedural, no external models, no logos or trademarks.

Map data © OpenStreetMap contributors (ODbL). Kerb geometry was sampled from `victoria_downtown_merged.glb`, which is built from OpenStreetMap.

## What is in the box

| File | What it is |
| --- | --- |
| `bus_pack_v1.glb` | Shelter, stop pole with flag and timetable, parked double-decker (shell and interior), three hidden walk meshes. World frame, place at (0, 0, 0), scale 1. |
| `bus_pack_v1_manifest.json` | Location, colliders (PropColliderHash format), SPOTS, ROOMS.bus, the `bus` zone, point lights, night materials, neighbours. |
| `busPackGeometry.ts` | Drop-in `src/world/busPackGeometry.ts`: `busFloorY`, `busInteriorBlocked`, `insideBusPack`, `spotLevelOk`, `setBusPackEnabled`. No three.js import. |
| `integration/busPack.ts` | Drop-in `src/world/busPack.ts` loader (modelled on `landmarksV2.ts`). |
| `integration/busPack.test.ts` | Drop-in `tests/busPack.test.ts` (5 vitest tests). |
| `integration/src_changes.diff` | Unified diff of every source change against `main` at 49d7dc78. Applied to a copy of the repo: `tsc --noEmit` clean, `vitest run` 70 of 70 pass. |
| `ANTIGRAVITY_PROMPT.md` | Step-by-step integration prompt. |
| `qa_daylight_sheet.png`, `qa_night_sheet.png` | Cycles contact sheets: hero, doorway, lower deck, upper deck. |
| `validator_bus_pack_v1.json` | Khronos glTF Validator report. |
| `verify_bus_pack_r170.mjs`, `verify_bus_pack_r170.txt` | three.js r170 headless loader and walkability check, and its output. |

## Where it is

- **Street:** Chatham St, north kerb, westbound kerb lane, between Government St and the 555 Chatham St block (OSM way w494031633).
- **Bus centre:** (-23.938, -193.263) in the game world frame (metres, +X east, -Z north, origin at the Gate). It faces west (yaw -3.0999). The front door is on the kerb (north) side and opens onto the sidewalk.
- **Kerb gap:** 0.17 to 0.31 m, following the real kerb line (z = -0.04171 x - 195.7579).
- **Shelter:** on the 8.5 m deep north sidewalk in front of Capital Square, behind the boarding area. The stop pole is just ahead of the front door, and the route board is on the shelter end.
- **From home:** leave 555 Chatham by the east alley gate (-17.63, -172.6), walk up the alley, cross Chatham behind the bus, and the shelter is about 7 m west. Straight-line gate to `chin_bus` is about 25.7 m.
- **Honest caveat:** there is no OSM `bus_stop` node on this block. The nearest mapped stops are Pandora at Government (OSM 1534836659, about 265 m) and Douglas at Herald (about 260 m). This is a story stop on real OSM kerb geometry.

The Chinatown red lamp from landmarks_v2 stands 2.1 m ahead of the pole and lights the boarding area at night. The plane tree prop is 4.4 m east of the shelter. Nothing had to be culled (`excludeInstances` is empty).

## The bus

Generic modern low-floor double-decker, about 11.5 m by 2.55 m by 4.12 m. Navy skirt, teal sweep, white body, black glazing bands. The destination board reads DOWNTOWN in amber dot matrix. The route board reads CHINATOWN, INNER HARBOUR, DOUGLAS ST, QUADRA ST, HILLSIDE AVE, SAANICH, CORDOVA BAY, without route numbers, so it never contradicts the `bus_routes` script or the existing "30 Uptown / 30 Downtown" Douglas bus.

- Front doorway 1.30 m wide by 1.98 m high, yellow-edged boarding plate sloping from the kerb up to the lower deck.
- Lower deck at y 0.10: seats with headrests, a raised driver's cab at y 0.32 behind a partition, yellow grab poles and rails, red stop buttons and a stop cord.
- Straight stair along the street side, 11 risers, from the lower deck up to the upper deck at y 2.12.
- Upper deck: seats, front panoramic window (`bus_window`) with a grab rail, poles, stop buttons and cord.
- Night: shelter and deck lights are warm; the DOWNTOWN board stays lit day and night.

## Budget

| Measure | Value | Target |
| --- | --- | --- |
| Triangles | 9,095 | about 15k to 45k (lean on purpose, see caveats) |
| Draw calls | 24 | 25 or fewer |
| GLB size | 0.80 MB | 5 MB or less |
| Textures | 5 embedded, largest 1024 px | 1024 px or less |

## Walking in the bus

Walk meshes (`bus_walk_lower`, `bus_walk_stairs`, `bus_walk_upper`) carry `userData.walkMesh = true`, `walkLevel` and `hidden`. **Do not** add them to `victoriaWorld.addWalkMesh`: `surfaceAt` casts from y = 5 straight down and would always land on the upper deck. Inside the bus footprint, `busFloorY(x, z, feetY)` is the floor, and it matches the meshes to within 2.2 mm (5,000 samples). `busInteriorBlocked(x, z, feetY, radius)` handles the shell, seats, cab, stair partition and stairwell rails, per deck.

## Validation

- Khronos glTF Validator 2.0.0-dev.3.10: 0 errors, 0 warnings, 17 infos (unused texture coordinates on untextured primitives).
- three.js r170 GLTFLoader in Node: loads, 7 nodes, 9,095 triangles, 24 draw calls.
- Walkability at radius 0.32 (hero) and 0.24 (dog), 5 cm steps, VictoriaWorld.slide rules plus the bus hook: sidewalk, `chin_bus`, plate, doorway, lower deck, stairs, upper deck, `bus_window`, upper rear, all clear. The return trips are clear too. A deck-aware flood fill reaches every spot and the room, and the walk from the home alley gate to `chin_bus` is clear.
- Repo trial: the diff applied to a copy of `main` at 49d7dc78 gives `tsc --noEmit` with no errors and `vitest run` with 70 of 70 passing (65 existing plus 5 new).

## Caveats

- Lean geometry: 9,095 triangles is under the 15k guide. Silhouette, livery, doorway and interiors read well in the QA sheets; add detail later if a close-up needs it.
- The driver NPC stands in the cab at y 0.32. There is no seated pose.
- `?bus_pack=0` skips the GLB and its colliders and turns `busFloorY` and `busInteriorBlocked` off. The five bus SPOTS and ROOMS.bus keep their new Chatham St positions, so those hooks then float on an empty kerb lane.
- Most other SPOTS and ROOMS in `city.ts` still use the older city frame. The bus ones now use the OSM world frame, like the home and landmark packs.
- This pack was checked against three.js r170 as briefed; the repo currently pins three 0.187.
