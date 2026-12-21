# Dragon Alley v2 (Fan Tan / Lantern Days)

© OpenStreetMap contributors. Building footprints, the Dragon Alley footway and street geometry come from
OpenStreetMap, available under the Open Database Licence (ODbL) 1.0: https://www.openstreetmap.org/copyright
Models and textures are procedural. There are no logos, trademarks or business names. The only lettering is
historic or story text: HART'S BLOCK 1891 (Herald cornice), DRAGON ALLEY (Fisgard loggia plaque) and VOICE STUDIO
(the studio plaque). The red arrow sign in the inner court is a plain shape with no text.

## What changed from v1 (matched to Jay's walkthrough video)
v2 is a drop-in upgrade of dragon_alley_v1: same world frame, same node names and userData flags, same story hooks
(chin_dragon, chin_lamp, chin_studio, studio_*), same studio door, stutter lamp glow and pad, same walk-floor
footprint, collider carve and cull (235 triangles). studio_okada_interior_v1.glb is a byte-identical copy of v1.

1. Compression and release: narrow, weathered red / dark-brown brick corridors (white efflorescence and mortar
   variation, new da_brick_old texture) open into a brighter courtyard of smooth pastel stucco.
2. Ground: light grey / tan herringbone paving stones laid continuously through both corridors and the courtyard
   (da_paving). Metal linear drain grates at the Herald-corridor exit, the courtyard walkway mouth and the
   second-corridor entrance. At both street mouths the sidewalk threshold is exposed-aggregate concrete
   (da_aggregate) with three red-brick rectangular inlays.
3. Gates: identical open black iron gates at both street mouths, folded flat against the side walls, with a tight
   square grid and a prominent solid black circle in the upper centre.
   Herald (north): the arch is now a clean 2.40 m x 3.40 m rectangular opening with old red brick jambs and a black
   steel lintel, a grey metal corner downspout and a single potted plant just inside the gate. The street facade of
   Hart's Block keeps its alignment with victoria_downtown_merged.glb.
   Fisgard (south): the distinct rounded archway is kept, now in brick, with the same gate.
4. First corridor (Hart's Block passage): weathered brick, dark timber-joisted ceiling, three vintage-industrial
   mustard-yellow dome pendants with warm bulbs (lamp points in the manifest), and a zig-zag string of small red,
   green and yellow bulbs. At the turn (543 north face): black door with a glass pane, grey electrical meter box, a
   single red paper lantern above the door and a generic red arrow sign pointing to the courtyard.
5. Courtyard: the six alley-facing facades and the studio front are smooth modern flat stucco in dusty
   terracotta, pale yellow and light beige / grey, with simple flat windows in white or light-grey frames, subtle
   storey reveals, slim metal copings and grey wedge-shaped fabric awnings over select doors. Juliet balconies, fire
   escapes, iron arches, overhead lantern strings and benches are removed. Two tall, ornate black cast-iron
   lampposts with warm globes stand on the centre line of the walkway (in the two side-gap widenings, so the
   walkway stays passable). A few small pots sit along the building bases. chin_studio (Voice Studio door) and
   chin_lamp (the stutter lamp) are at their exact v1 coordinates.
6. Courtyard-to-second-corridor jog (south nook): a large cedar slatted screen on the west side (it sits on the old
   west fence collider) and blue / green glazed ceramic planters beside a dark purple-brown wooden door on the east.
   Second corridor (532-536 Fisgard passage): weathered brick walls, a flat smooth light plaster ceiling (replacing
   the vault), three more mustard dome pendants and warm downward wall spotlights with soft light-cone washes on the
   brick (da_wall_wash, alpha-blended decal), exiting through the rounded brick archway and the matching gate.

## Files
| File | Bytes | Triangles | Draw calls | Textures |
|---|---|---|---|---|
| dragon_alley_v2.glb | 3781792 | 50086 | 57 | 16 |
| studio_okada_interior_v1.glb (unchanged from v1) | 501892 | 4050 | 14 | 4 |

- dragon_alley_v2_manifest.json: same schema as v1 (entrances, studio door, lamp, corridor polyline and floor
  polygon, story hooks, colliders, collider carve, cull, excluded props and details, walk meshes, point lights,
  interior, materials) plus "supersedes" and "changesFromV1" (collider and lamp-point differences).
- cullDragonAlley.js: unchanged logic from v1; run after cullReplacedBuildings (expect 235).
- ANTIGRAVITY_PROMPT.md: integration steps (asset path switch, studio preload, test path).
- qa_daylight_sheet.png, qa_night_sheet.png: Cycles QA renders (map, landmarks_v2 and Chinatown streetscape loaded,
  Dragon Alley cull applied).
- validator_dragon_alley_v2.json: Khronos glTF Validator report, 0 errors, 0 warnings, 0 infos, 0 hints
  (tangents are now written for every normal-mapped primitive, and untextured primitives carry no UVs).
- verify_gltfloader_r170.txt: three r170 GLTFLoader check (triangle counts, userData, stutter lamp, 257 walk-mesh
  raycasts with 0 misses, cull 907 + 235).

## Collider and lamp-point changes
- Removed: courtyard bench, nook bench, the courtyard maple planter and the four old nook pots.
- Added: two lampposts (r 0.27), a large stone planter where the maple stood, glazed planters, small base pots,
  the Herald corridor pot and the end-wall pot. The nook west fence box is now labelled as the slatted screen.
- Tunnel walls, the closed studio door, the courtyard, nook and side-gap fences and the carve are unchanged.
- The corridor polyline steps around the two lampposts through the side-gap widenings; every polyline sample and
  every story spot is clear of the colliders at radius 0.32 (the same rule tests/world.test.ts uses).
- pointLightPositions: 22 candidates (mustard pendants, corridor bulb string, wall spots, lampposts, end-wall
  lantern, street-side bracket lamps). The v1 tunnel bulkheads and alley lantern strings are gone.

## Frame
three.js world metres, +X east, +Y up, -Z north, origin at the Gate of Harmonious Interest
(48.4293723, -123.3673384), the same frame as map_data.json and landmarks_v2. Load at the origin, scale 1.

## Regenerating
Generator: /workspace/victoria-map/dawork2/ (evolved from the v1 dawork scripts): da2_textures.py, then
da2_build.py (geometry + GLB), da_manifest.py, qa2_prep.py, render2.py (Blender 4.5 Cycles) and sheets2.py.
