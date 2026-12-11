# Fan Tan street props layer (v1): notes for Antigravity

Map data © OpenStreetMap contributors, available under the Open Database Licence (ODbL) 1.0. https://www.openstreetmap.org/copyright
**This credit must still appear in the game.** The props use no real logos, brands or text.

## What this is
A separate props layer for the true-scale downtown Victoria map. It does not change `victoria_downtown_merged.glb` or `map_data.json`.

| File | What it is |
|---|---|
| `props.glb` | 26 prototype nodes, one per prop type, 765 KB. Each node's base sits at the origin (y = 0) and faces +Z. Vertex-coloured, standard glTF PBR, 4 shared materials. |
| `props_placements.json` | 3,874 instances grouped by type, plus colliders. 221 KB. |
| `render_*.png` | Blender renders of the map plus props (day, dusk, prototypes, top-down placement map). |
| `verify_props.txt` | Output of the Node GLTFLoader check and the ground check. |

Same frame as the map: metres, origin at the Gate of Harmonious Interest, +X east, +Y up, -Z north. Load at scale 1, no rotation.

## Instance format
`[x, y, z, yawRadians, scale]`. The matrix is T(x,y,z) · RotY(yaw) · Scale(scale), uniform scale. This is three.js `rotation.y`.
- `y` is the ground height: 0 on sidewalks, 0.02 on grass, -0.15 for parked cars (on the road).
- Lamps, benches and shelters are yawed so their +Z (the front, or the arm and open side) points at the road. Bus-stop signs face oncoming buses.
- `lantern_string`: `y` is the anchor height on the facades (5.6 m). The prototype hangs down from y = 0 and spans 20 m along local X. `scale = span / 20` so the wire ends meet the walls. Its lowest point is about 1.7 m × scale below the anchor.

## Counts per type
| Type | Count | Tris each | Shadow | Draw distance (m) |
|---|---|---|---|---|
| lamp_heritage | 513 | 784 | yes | 250 |
| lamp_heritage_twin | 41 | 772 | yes | 250 |
| lamp_cobra | 482 | 112 | yes | 250 |
| tree_maple | 489 | 828 | yes | 250 |
| tree_plane | 491 | 608 | yes | 250 |
| tree_garry_oak | 199 | 798 | yes | 250 |
| tree_cherry | 198 | 732 | yes | 220 |
| tree_conifer | 7 | 96 | yes | 250 |
| bench | 422 | 192 | no | 80 |
| bus_shelter | 15 | 192 | no | 150 |
| bus_stop_pole | 43 | 164 | no | 120 |
| waste_bin | 117 | 182 | no | 80 |
| bike_rack | 116 | 234 | no | 80 |
| hydrant | 62 | 270 | no | 80 |
| newspaper_box | 26 | 60 | no | 70 |
| planter_box | 34 | 396 | no | 90 |
| planter_pot | 44 | 290 | no | 90 |
| sandwich_board | 46 | 60 | no | 60 |
| cafe_set | 38 | 240 | no | 80 |
| lantern_string | 9 | 978 | no | 200 |
| car_sedan_slate / sedan_wine / hatch_sand / hatch_teal / suv_charcoal / van_white | 84 / 72 / 80 / 78 / 95 / 73 (482) | 480 each | yes | 150 |

Totals: 3,874 instances; 1,384 trees, 1,036 lamps, 482 cars. If every instance were drawn at once that is about 1.9 M triangles, so use the draw distances. Prototype limits are met: trees ≤ 828 tris (limit 1.5k), cars 480 (limit 2k), lamps ≤ 784 (limit 800).

Materials (all in `props.glb`):
- `paint`: opaque, tinted by vertex colour (COLOR_0). Used by everything, so most types are one draw call.
- `glass`: bus shelter panels only. Alpha blend, so set depthWrite false.
- `lamp_glow`: lamp globes and cobra-head lenses. `userData.nightLights = true`, warm emissive.
- `lantern_glow`: the red lanterns. `userData.nightLights = true`, red emissive.

Each node also carries `userData.castShadow` and `userData.drawDistance`.

## Sources
- **Real OSM features** (nodes in the core): `natural=tree` (1,007 placed of 1,090), `amenity=bench` (375 of 403), `amenity=waste_basket` (84), `amenity=bicycle_parking` (116 of 160), `emergency=fire_hydrant` (62 of 68), `highway=street_lamp` (10 of 14). Bus stops use the OSM `shelter`, `bench` tags. Café tables and sandwich boards are placed from café, restaurant and shop nodes.
- **Procedural**: 1,009 street lamps and 17 harbour-shore lamps, 378 street trees, cars, newspaper boxes, planters, lantern strings, park benches and bins, plus the bus-stop sets.
- Tree species: OSM `genus`/`leaf_type` where tagged (almost nothing is), otherwise a stable hash of the OSM id.
- Heritage lamps: Chinatown, Old Town, the Government/Wharf/Douglas core and the harbour causeway (the box x -470 to 300, z -90 to 1209). Cobra-head lights everywhere else. Twin-globe heritage lamps on streets 15 m wide or more.
- Cars: both-side kerb parking on streets 11.5 m wide or more (8 m for one-way), right side only on 8.8 m or more. They sit mid-block, at least 8 m from intersections, 16 m from bus stops, 5.5 m from crossings and 7 m from the Douglas bus kerb-lane path (the nearest is 7.4 m). None on Douglas or Blanshard.
- Lantern strings: 9 across Fisgard, between Store St and Douglas, skipping the gate and the Government St junction.

## Placement rules, as checked
- Props sit on sidewalks or grass at the map's own ground height, 0.6 m or more from the modelled kerb (closest footprint to the kerb is 0.15 m, one tree on a curved kerb).
- None inside building footprints or water (0 of 3,874). Closest to a wall is 0.12 m.
- A 1.8 m clear walking strip is kept: the prop's far edge must be at least 1.8 m from the nearest wall, kerb or shore on the other side. 0 violations.
- Nothing within 2 m of any spawn point (nearest is 2.25 m), 2 m of a bus stop's boarding point (the pole, shelter, bench and bin sit 2.2 m or more away), or 1.8 m of an OSM entrance node. 3 m around parking entrances, Fan Tan Alley mouths, and 9 m around the gate.
- No prop footprints overlap each other, and no cars overlap.
- Ground check in Node against the map GLB (roads, sidewalks, parks): floating 0, sinking 0, non-car props on a road surface 0, cars not on a road 0.

## Colliders
`colliders.circles`: `[x, z, radius]` in metres. `colliders.boxes`: `[x, z, halfWidthLocalX, halfDepthLocalZ, yawRadians]`, an oriented rectangle. The local X axis in world XZ is `(cos yaw, -sin yaw)`, local Z is `(sin yaw, cos yaw)`. Scale is already applied.
- Circles (2,724 incl. lamps 0.2 m, trees 0.35 m trunk, bins, hydrants, poles, pots, café sets), boxes (1,141: benches, shelters, racks, planters, newspaper boxes, sandwich boards, cars).
- Overhead canopies, lantern strings and lamp baskets have no collider.
- 3,865 colliders in total. Put them in a spatial hash.
- Per-type defaults are also in `types[t].collider`.

## Known flaws
- Door positions are not in the data. Sandwich boards, planters and café tables are kept 1 m off the walls and away from OSM POIs and entrances, but one can still sit in front of a textured shopfront door.
- No props along the Douglas corridor to Uptown (it has no sidewalks, only roads), and none at the 14 bus stops outside the core.
- OSM trees on sidewalks that the estimated road polygon overlaps were nudged onto the sidewalk (up to 3 m). About 80 trees were dropped for crowding or because they could not be settled. Canopies can still brush facades.
- Only 10 OSM street lamps exist. The rest are procedural and ignore real lamp positions. The heritage/cobra boundary is a simple box.
- 6 bus stops that are marked shelter=yes got no shelter because the sidewalk was too narrow.
- The Chinatown gate is not in the map, so lantern strings avoid its position but do not meet it. Wire ends are anchored at 5.6 m on whatever facade is there and may cut through awnings or cornices. Only 9 strings fit without hitting lamps or trees.
- The look is flat-shaded vertex colour, not textured like the facades. Trees are lumpy blobs. Cars have no wheel arches and no interiors.
- Lamp arms run along the street, so baskets are edge-on when you look straight down the street.
- Road widths come from the map's estimates, so the kerb is only as accurate as those.
- Cars are static. They are at least 7 m from the bus path, but if the bus is moved they may be in its way.
- A render at dusk uses extra point lights in Blender. The game should use its own few lights (below).

## Ready-to-paste Antigravity prompt
```
Add the street-props layer to Fan Tan. Files: props/props.glb and props/props_placements.json (copy both to public/props/, notes in props/PROPS_NOTE.md). Do not touch map_data.json, the map GLB, the NPCs or the bus.

1. Load props.glb with GLTFLoader at scale 1. Each prototype is a top-level node named like the keys in props_placements.json "types" (lamp_heritage, tree_maple, bench, car_sedan_slate...). Each node has one or two Mesh children (one per material). Keep the loaded materials, do not replace them. They use vertex colours and standard PBR.
2. For each type in props_placements.json, build one InstancedMesh per Mesh child of its node, sharing that child's geometry and material. Each instance is [x, y, z, yawRadians, scale]: matrix = translate(x,y,z) * rotateY(yaw) * uniformScale(scale). Set matrixAutoUpdate false and update the instance matrix once. Split each type's instances into spatial chunks of about 128 m so each chunk has its own bounding sphere. Keep frustumCulled true.
3. Shadows: castShadow = types[t].castShadow (true for lamps, trees and cars, false for clutter), receiveShadow true for all. Don't add the props to the ground-snapping raycast target list.
4. Distance culling: types[t].drawDistance (metres, from the camera). Every 10 frames, or every 0.25 s, set chunk.visible = distance(camera, chunk centre) < drawDistance + chunk radius. Lantern strings cull at 200 m, small clutter at 60 to 80 m, trees and lamps at 220 to 250 m. Use a 0.7x multiplier on the quality "low" setting.
5. Colliders: add colliders.circles ([x, z, r]) and colliders.boxes ([x, z, halfX, halfZ, yaw]) to the existing 2D collision. Boxes are oriented rectangles: local X in world is (cos yaw, -sin yaw), local Z is (sin yaw, cos yaw). Use a spatial hash and test only the colliders near the hero, Biscuit and the NPCs. Biscuit's heel logic should treat them as blocked.
6. Night lights: collect every material from props.glb where material.userData.nightLights === true (lamp_glow, lantern_glow). Their emissive colour is already set. Drive emissiveIntensity from the existing day/night cycle exactly like the facade nightWindows: about 0 in full day, 0.6 at dusk, 1.6 at night (lantern_glow about 1.0), smoothstepped. Keep the bloom threshold high enough that only the lamps and windows glow.
7. Lights: do NOT make a light per lamp. Keep a pool of 4 to 6 warm PointLights (colour 0xffb870, distance about 18 m, decay 2, castShadow false). Every 0.5 s, move them to the nearest lamps (heritage globe at y = 4.5, cobra head at y = 8.2) in front of the hero and scale their intensity by the same night factor. Zero them in daytime.
8. Glass (the bus shelter material "glass") must have transparent true and depthWrite false. Everything else is opaque.
9. Keep the OpenStreetMap credit. Add a note that the props are generated and carry no logos.
10. Run tests and the build. Do a browser check with screenshots of Fisgard by the gate (lantern strings), Government St, Douglas at the northbound stop (shelter and pole), the Inner Harbour causeway, and one dusk view with lamps glowing. Compare frame rate with and without props and report any drop above 10%. If it drops, halve the tree and lamp drawDistance first. Commit and push.
```
