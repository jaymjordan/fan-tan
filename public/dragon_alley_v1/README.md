# Dragon Alley v1 (Fan Tan / Lantern Days)

© OpenStreetMap contributors. Building footprints, the Dragon Alley footway and street geometry come from
OpenStreetMap, available under the Open Database Licence (ODbL) 1.0: https://www.openstreetmap.org/copyright
Models and textures are procedural. There are no logos, trademarks or business names; the only lettering is
historic or story text: HART'S BLOCK 1891, DRAGON ALLEY (on both arches) and VOICE STUDIO (the studio plaque).

## What it is
A walkable Dragon Alley in Victoria's Chinatown, from the Hart's Block arch on Herald St (529-539 Herald,
OSM w105829527) to the passage under 532-536 Fisgard St (OSM w105829525), for Day 1 "The First Lamp" and
Day 8 "Scales in the alley".

- harts_block_da: Hart's Block rebuilt with an open arch, 2.40 m clear width, 3.5 m vault crown, plus a vaulted
  passage with folded-back gates and bulkhead lamps. Replaces landmarks_v2 node "harts_block".
- fisgard_532_536: 532-536 Fisgard rebuilt with a 2.40 m arch, a lantern loggia above it, storefront bays with
  blank awnings, fire escape and Juliet balcony at the back. Replaces that building in the merged map.
- dragon_alley_walls: new alley-facing walls for the six small buildings in the middle of the block (brick,
  stucco, pilasters, multi-pane windows, Juliet balconies, fire escapes, downpipes, conduit), including the
  studio facade on 537: dark wood and glass door, glowing transom, brass VOICE STUDIO plaque, green awning.
- chin_lamp_stutter: the stuttering lamp. Its globe uses material da_stutter_lamp_glow
  (userData.stutterLamp = true). Glow centre [-77.366,3.05,-61.584], pad [-77.39,-62.514].
- dragon_alley_dressing: iron arches, zigzag lantern strings, red lanterns under both arches, planters, a
  maple, troughs, benches, fences, drainage grates.
- dragon_alley_corridor_floor: wet herringbone paving and walk mesh at y = 0.03 (about 305 m2).
- studio_okada_interior_v1.glb (lazy): Ms. Okada's studio inside 537, with an upright piano and pencil, mirror,
  music stand, water table, window seat, rug, armchair, lamps, bookshelf and fig.

## Files
| File | Bytes | Triangles | Draw calls | Textures |
|---|---|---|---|---|
| dragon_alley_v1.glb | 4787532 | 70469 | 45 | 13 |
| studio_okada_interior_v1.glb | 501892 | 4050 | 14 | 4 |

- dragon_alley_v1_manifest.json: entrances, studio door, lamp, corridor polyline and floor polygon, story hook
  coordinates for src/world/city.ts, colliders, collider carve, cull, excluded props and details, walk meshes,
  point lights, interior and materials.
- cullDragonAlley.js: removes the replaced merged-map triangles; run after cullReplacedBuildings (expect 235).
- ANTIGRAVITY_PROMPT.md: integration steps for the repo.
- qa_daylight_sheet.png, qa_night_sheet.png: QA renders.
- verify_gltfloader_r170.txt, validator_*.json: three r170 GLTFLoader and Khronos glTF validator reports
  (0 errors; the only warnings are generated tangent space for normal-mapped paving).

## Frame
three.js world metres, +X east, +Y up, -Z north, origin at the Gate of Harmonious Interest
(48.4293723, -123.3673384), the same frame as map_data.json and landmarks_v2. Load at the origin, scale 1.
