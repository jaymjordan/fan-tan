# Interiors Batch A v1: PACE rehearsal room, Claremont Secondary, Victoria Academy of Ballet

Three lazy-loaded interior rooms for Fan Tan / Lantern Days (jaymjordan/fan-tan), the bus destinations used on
13 of the 24 days: PACE (Days 3, 6, 17, 21, 22, 23, 24), Claremont Secondary (Days 2, 10, 15) and the Victoria
Academy of Ballet (Days 4, 12, 13).

Map data © OpenStreetMap contributors, available under the Open Database Licence (ODbL) 1.0
(https://www.openstreetmap.org/copyright). The rooms share the map_data.json world frame; keep this credit with the
game's other map credits.

## Files
| File | Bytes | Triangles | Draw calls | Notes |
|---|---|---|---|---|
| pace_interior_v1.glb | 709,072 | 7,756 | 13 | black-box rehearsal room, ghost light node |
| claremont_interior_v1.glb | 1,052,308 | 6,922 | 16 | library stacks + commons, Day 10 program node |
| ballet_interior_v1.glb | 715,236 | 5,428 | 13 | studio, mirror node, Day 13 mirror-notes node |
| interiors_batch_a_v1_manifest.json | | | | rooms, spawns, spots, colliders, lights, city.ts lines |
| ANTIGRAVITY_PROMPT.md | | | | integration instructions |
| repo_changes.patch | | | | exact diff for src/world/city.ts and tests/world.test.ts |
| tests/interiorsBatchA.test.ts | | | | drop-in Vitest file |
| qa_batch_a_overview.png, qa_batch_a_lighting.png | | | | Cycles QA sheets |
| validator_*.json, verify_gltfloader_r170.txt, walk_check.txt | | | | QA reports |

Textures are embedded and packed at 1024 px or less (procedural maple, marley, terrazzo, book-spine and sign
atlases, plus the shared stucco and oak maps).

## Placement
Load each GLB at (0,0,0), scale 1, no rotation. Metres, +X east, +Y up, -Z north, floors at y = 0.
The legacy room coordinates in city.ts sit inside real OSM buildings in the merged downtown map, so the rooms
live on an off-map interiors lot instead:

| Room | Centre (x, z) | Size (W x D x H) | Spawn (ROOMS) | Exit spot |
|---|---|---|---|---|
| PACE | 4500, 4500 | 16 x 12 x 5.4 m | pace (4494.8, 4501.0) facing right | pace_exit (4492.8, 4501.0) |
| Claremont | 4500, 4560 | 22 x 16 x 3.8 m | school (4508.2, 4560.8) facing left | school_exit (4510.1, 4560.0) |
| Ballet | 4500, 4620 | 16 x 11 x 5.0 m | ballet (4494.8, 4621.5) facing right | ballet_exit (4492.8, 4621.5) |

The nearest room is about 4.6 km from the downtown GLB bounds, past the 3000 m camera far plane.

## What is in each room
PACE: charcoal and plum walls with acoustic panels, plum velour stage curtains on the east wall with a wing leg that
makes the upstage alcove (pace_ghost), worn charcoal marley with yellow spike tape, two black truss runs with par
cans, an upright rehearsal piano with bench, sheet music and the schedule taped to the lid (pace_piano), the ghost
light on a tripod with its own bulb material pace_work_light_glow and a cable to the wall outlet (pace_light), a
pinboard of colour tests above a prop table (pace_poster), a rolling costume rail whose paper-coloured coat carries a
small H tag in the hem (pace_costume21), folding chairs, a music stand for Ren, and double doors under an EXIT sign.

Claremont: cream plaster with forest-green trim, dado and skirting (#1f4d40), warm terrazzo, tall north windows
with part-lowered blinds, warm-white linear pendants, wall shelving and two free-standing double-sided library
stacks with a LIBRARY sign, the local-history cart with archival books and one page sticking up (school_cart),
study tables, a circulation desk and reading nook, the assembly stage with lectern and green curtain backdrop and two
rows of gym chairs (school_assembly), the folded program on the stage corner in its own node (school_program10),
the lunch counter with tray rail, sneeze guard and LUNCH board (school_lunch), a glass-front cooler of plain
highlighter-coloured cans (school_energy), the CLAREMONT welcome board (school_board), an archive display case and
green-framed double glass doors (school_exit).

Ballet: pale sprung maple, blush plaster with cream panelled wainscot and cornice, five tall arched mullioned
windows, opal globe pendants, a full mirror wall with oak trim and double-height barres (ballet_mirror), wall barres
under the north windows (ballet_barre12), a portable barre, an upright piano with pencilled sheet music
(ballet_piano13), cubbies with a bench along the entry wall, coat hooks, a rosin box, a speaker, a fig, and white
panelled double doors under the academy plaque (ballet_exit). The four pencilled notes, rest and initial H from Day 13
are a separate decal node on the mirror (ballet_mirror_notes).

## Hooks (material and node userData)
- workLight: material pace_work_light_glow, node pace_work_light. Glow centre (4503.4, 1.97, 4504.2).
- alwaysOn: ia_glow_warm, ia_glow_strip, ia_sign (pendants, par lenses, strips, EXIT signs, cooler).
- daylightWindow: ia_window (drive emissive from the clock).
- mirror: ia_mirror on node ballet_mirror_glass (optionally swap for Reflector).
- walkMesh: pace_floor, claremont_floor, ballet_floor.
- showOnDays [10]: school_program10_prop. showFromDay 13: ballet_mirror_notes.
- castShadow: the room shells, props and work light cast shadows (so the player-following sun cannot light the floor through the ceiling); floors, mirror and decals only receive.

## QA
- Khronos glTF Validator: 0 errors on all three GLBs (one warning each: tangents are generated for the plaster normal
  map, the same as the earlier packs; infos are unused texture-coordinate accessors).
- three r170 GLTFLoader: 0 errors; triangle and draw-call counts match the manifest; every spot, spawn and a 0.5 m
  grid hits the walk floor at y = 0.
- Walk check: every spot and spawn is clear of every collider at radius 0.32 and reachable from the spawn (see
  walk_check.txt). Vitest on a copy of master with the city.ts and test changes: 14 files, 68 tests pass.

No logos, trademarks or brand text anywhere. Lettering is limited to story and venue text: PACE REHEARSAL ROOM,
CLAREMONT SECONDARY, LIBRARY, LUNCH, VICTORIA ACADEMY OF BALLET and EXIT.
