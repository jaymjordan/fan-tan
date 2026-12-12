# Interiors Batch B v1: Mayfair Mall, Uptown Mall, thrift shop

Three lazy-loaded interior rooms for Fan Tan / Lantern Days (jaymjordan/fan-tan), continuing the off-map interiors
lot started by interiors_batch_a_v1:
- Mayfair Mall concourse with its covered, rain-glazed entrance porch: Days 5 and 14 (spots mayfair_*).
- Uptown Mall plaza food court, rainy north window and storefront terrace: Days 7 and 16 (spots uptown_*).
- The thrift shop (room id "village", HUD zone name "Value Village" unchanged): Day 9 (spots village_*).

Map data © OpenStreetMap contributors, available under the Open Database Licence (ODbL) 1.0
(https://www.openstreetmap.org/copyright). The rooms share the map_data.json world frame; keep this credit with the
game's other map credits.

## Files
| File | Bytes | Triangles | Draw calls | Notes |
|---|---|---|---|---|
| mayfair_interior_v1.glb | 1,358,156 | 11,587 | 16 | concourse, eight shopfronts, pretzel kiosk, covered porch |
| uptown_interior_v1.glb | 1,133,396 | 11,936 | 17 | food court, rain window with bus shelter, jacket window node |
| village_interior_v1.glb | 1,135,060 | 7,872 | 18 | racks and aisles, checkout, books and records, cardigan node |
| interiors_batch_b_v1_manifest.json | | | | all three rooms: spawns, spots, colliders, lights, story nodes, city.ts lines |
| mayfair_/uptown_/village_interior_v1_manifest.json | | | | the same data, one room per file |
| ANTIGRAVITY_PROMPT.md | | | | integration instructions (self-contained) |
| repo_changes.patch | | | | exact diff for src/world/city.ts and tests/world.test.ts, Batch B only |
| repo_changes_with_batch_a.patch | | | | the same diff with the Batch A city.ts and world.test.ts changes folded in |
| src/world/interiorRooms.ts | | | | drop-in room controller module shared by packs a and b |
| tests/interiorsBatchB.test.ts | | | | drop-in Vitest file |
| qa_mayfair_sheet.png, qa_uptown_sheet.png, qa_village_sheet.png | | | | 4-panel Cycles QA sheets |
| validator_*.json, verify_gltfloader_r170.txt, walk_check.txt, test_results.txt | | | | QA reports |

Every GLB embeds its textures at 1024 px or less (terrazzo, pavers, vinyl, a garment atlas, a rainy-street window
picture, a sign atlas and the shared plaster, oak and book-spine maps). Materials with normal maps ship TANGENT
attributes, so the Khronos validator reports 0 errors and 0 warnings.

## Placement
Load each GLB at (0,0,0), scale 1, no rotation. Metres, +X east, +Y up, -Z north, floors at y = 0.
The legacy city.ts coordinates (Mayfair -64, 74; Uptown 64, 74; Value Village -66, 44) sit inside the real
downtown OSM map, where VictoriaWorld.buildingBlocked() and surfaceAt() would trap or drop the player, so the rooms
live on the interiors lot instead:

| Room | Centre (x, z) | Size (W x D x H) | Spawn (ROOMS) | Exit spot |
|---|---|---|---|---|
| Mayfair | 4500, 4680 | 30 x 16 x 5.0 m (clerestory 6.6) | mayfair (4512.6, 4682.6) facing left | mayfair_exit (4510.35, 4680.0) |
| Uptown | 4500, 4740 | 26 x 18 x 5.6 m | uptown (4510.0, 4741.8) facing left | uptown_exit (4511.9, 4740.0) |
| Thrift shop | 4500, 4800 | 22 x 16 x 4.2 m | village (4508.4, 4801.8) facing left | village_exit (4510.1, 4800.0) |

Batch A uses z 4500 / 4560 / 4620 on the same strip. The smallest gap between any two rooms on the lot is 42.4 m
(45.9 m from Ballet to Mayfair). The nearest Batch B room is about 5 km from every vertex in map_data.json and
about 4.7 km past the corner of the downtown GLB bounds, beyond the 3000 m camera far plane.

## What is in each room
Mayfair: a terrazzo concourse under a clerestory, glazed shopfronts down both sides (BOOKSHOP, COATS & KNITS with
the coat window, GIFTS & CARDS, TOYS; SHOES, COFFEE, FLOWERS, MARKET), planters and benches down the middle, globe
pendants, and the pretzel kiosk with a node of little metal shutters (mayfair_pretzel_shutter). The east 5.5 m is
the covered entrance porch: canopy soffit at 3.4 m, stone pavers, rain on the glass on three sides and a bench for
the Day 14 "Rain shelter" spot.

Uptown: a timber-slat ceiling with string lights, a FOOD COURT row of four stalls (NOODLES, DUMPLINGS, CURRY & CHAI,
BAKERY), tables and chairs, a long north window ledge with stools over a rainy street at dusk. The window picture
repeats every 6.9 m, so the small lit bus shelter sits behind both the "Rainy window" and the Day 16 "Mall bench"
spots. South side: MARKET, FLOWERS, glazed OUTDOOR COURTYARD doors, the OUTERWEAR window with the brown jacket
(node uptown_jacket_window) and COFFEE. The east doors sit under an UPTOWN PLAZA fascia.

Thrift shop: vinyl floor, fluorescent tubes, fogged front windows, four long garment racks under AISLE 1 to AISLE 5
blades (the long rack of greys is aisle three), housewares shelves on the north wall, a VINTAGE rail, a BOOKS &
RECORDS corner with record bins, an armchair and a floor lamp, fitting rooms, a THRIFT SHOP sign over the checkout,
and the soft grey wool cardigan with the mended cuff and $12 tag at the end of the long rack (node
village_cardigan).

## Material hooks and story nodes (material.userData and node userData)
- alwaysOn: ib_sign, ia_glow_warm, ia_glow_strip. Steady emissive, about 1.4. Keep them out of nightMats.
- daylightWindow: ib_window_rain. Drive emissiveIntensity from the clock (about 1.0 day, 0.35 dusk, 0.12 night).
- mayfair_pretzel_shutter: userData.showWhenFlag "d5.pretzel" (shutters come down once the pretzel beat is done).
- uptown_jacket_window: userData.storyHook "uptown_jacket16"; always visible.
- village_cardigan: userData.hideWhenOutfit "wool" (hide once save.outfits includes "wool").
- Floors carry userData.walkMesh = true; room shells carry castShadow = true.

## Signage
No real brand names or logos. The only lettering is generic venue and story text: MAYFAIR, UPTOWN PLAZA, FOOD
COURT, THRIFT SHOP, the generic shop fascias listed above, AISLE blades, DIRECTORY, FITTING ROOMS, CHECKOUT, EXIT,
a $12 tag, a hand-lettered HALF OFF TAGS card, and wordless display posters.

## QA
- Khronos glTF validator: 0 errors, 0 warnings on all three GLBs (only UNUSED_OBJECT infos and one NPOT image info).
- three r170 GLTFLoader check (verify_gltfloader_r170.txt): 0 errors; triangle counts match the manifest; scene
  bounds inside the room bounds; every walk raycast hits the floor at y = 0; every spot and spawn clear at radius
  0.32 and 0.24; perimeter walls closed; no overlap with the Batch A rooms or each other.
- walk_check.txt: every story spot reachable from the spawn at radius 0.32 and 0.24 (0.1 m grid), spawns outside the
  exit spot radii.
- Repo check (test_results.txt) on a copy of master 4c575796: with repo_changes.patch, interiorRooms.ts, the
  manifest in public/interiors_batch_b_v1/ and tests/interiorsBatchB.test.ts, tsc --noEmit passes and Vitest passes
  14 files, 70 tests. With repo_changes_with_batch_a.patch plus both packs and both test files: 15 files, 73 tests.
