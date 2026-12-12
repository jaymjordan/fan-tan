# landmarks_v2: Chinatown hero facades and streetscape for Fan Tan

Data credit: © OpenStreetMap contributors (ODbL 1.0, https://www.openstreetmap.org/copyright). Footprints, addresses and street geometry come from OpenStreetMap. Facade designs follow the July 2025 Street View reference captures and Jay Jordan's night-walk photos and videos (used as reference only; no imagery is baked into the textures). Models and textures are procedural. There are no logos, trademarks or business names. The only text is the historic inscriptions HART'S BLOCK 1891, THE HERALD BUILDING, 1900 STORE ST. and 555.

## Files
| file | size | triangles | draw calls | textures |
|---|---|---|---|---|
| landmarks_v2.glb | 6.64 MB | 89,079 | 69 (11 nodes) | 14 embedded (brick, stone, stucco, zinc seam, Corten albedo and normal; glass atlas colour and emissive; signs colour and emissive), 0.65 MB |
| chinatown_streetscape_v2.glb | 1.63 MB | 33,038 | 8 (5 nodes) | none (vertex colour) |
| landmarks_v2_manifest.json | | | | replaced ids, cull data, bboxes, centroids, names, triangle counts, colliders, light candidates, excludeInstances |
| cullReplacedBuildings.js | | | | ES module, trims the replaced buildings out of the merged v2 map |

Frame: three.js metres, +X east, +Y up, -Z north. Origin at the Gate of Harmonious Interest (LAT0 48.4293723, LON0 -123.3673384). Load at (0,0,0), scale 1. Walls start at y = -0.2 so they meet the road (-0.15) and sidewalk (0).

## Buildings
| node | OSM id | notes |
|---|---|---|
| harts_block | w105829527 | Hart's Block 1891: ochre brick, five arches, Dragon Alley recess (2.6 m deep, gated, not walkable), parapet plaque, fairy lights |
| biggerstaff_building | w151011179 | five bays of paired windows, recessed stair entry |
| wilson_building | w151011228 | deep bracketed cornice, blank awnings |
| herald_building | w151011218 | cream stucco, rusticated pilasters, THE HERALD BUILDING transom sign |
| lim_dat_government_block | w151011184 | 1802-1826 Government: five stepped sections, arched triplets, loggias; blind arches on the alley wall |
| chatham_555_facade | w151011176 (kept) | skin 0.30 m in front of the v2 Chatham face; striped piers, gridded glass, zinc upper floors with Juliet rails; coping hides the v2 cornice |
| alley_555_mouth | none | red tubular hoops, barrel canopy, 555 plate and wet apron at the east alley mouth |
| ironworks_515_chatham | w95049956 | Corten arcade with timber deck, rafters, globes and planters; four upper floors |
| ironworks_530_herald | w151011224 | treated as Ironworks phase 5 (530 Herald) with the same Corten language |
| capital_iron_1900_store | w95049944 | heritage block at the south end (rusticated arches, terracotta half-timber upper, oriel, pediment with 1900 STORE ST.), dark corrugated wing to the north |
| capital_iron_1824_store | w95049957 | gabled brick with quoins and an arched door |

Streetscape (chinatown_streetscape_v2.glb): 26 red-pole amber globe lamps (6 replace props_v1 heritage lamps), 25 cool-white cobra heads, 14 red ribbed bins, 5 red hydrants, 27 black slat tree guards.

## Hiding the replaced v2 buildings
The v2 map merges every building into one mesh ("buildings_merged"), so the replaced ones cannot be hidden by name. cullReplacedBuildings(mapScene, manifest.cull) removes their triangles using the footprints in the manifest: roof-like faces (|ny| > 0.7) inside the footprint buffered by 0.6 m and not inside a neighbour, and wall faces whose inward probe (0.8 m) lands in the footprint or whose centre is inside the footprint shrunk by 0.05 m and not inside a neighbour. It removes 907 triangles, the same as the Python reference, and leaves no v2 triangles deeper than 0.2 m inside a replaced footprint. 555 Chatham is not culled because home_chatham_101_v3 depends on its walls.

## QA
- qa_daylight_sheet.png and qa_night_sheet.png: eight views each (Herald St row, Hart's Block, Government, 555 Chatham and alley, Ironworks arcade, 1900 Store, 1824 Store, aerial), rendered in Cycles with the culled v2 map, roofs.glb and the home_chatham_101_v3 exterior.
- verify_gltfloader_landmarks_v2.txt: three r170 GLTFLoader loads both files, triangle counts match the manifest, vertex colours, normals and UVs are present, and the JS cull removes 907 triangles from the real v2 map.
- Khronos glTF validator: 0 errors on both files (warnings are only generated tangent space and unused texcoord sets).
- No geometry from this pack enters the home_chatham_101_v3 exterior: the 555 apron ends at z = -177.27 (home floor starts at -177.25), the hoops end at z = -173.95 (home skins start at -173.72), and the 555 skin stays in front of the facade.

## Known rough spots
- 1900 Store has four ground-floor arches, matching Street View rather than three.
- 555 Chatham is four storeys (Street View), not three, and keeps the v2 height of 14 m.
- 530 Herald as Ironworks phase 5 is medium confidence (from a presale listing).
- Dragon Alley is a gated recess, not a walkable passage.
- The corrugated wing of Capital Iron dips 0.15 m into its southern neighbour's wall at the eave; it is hidden inside that wall.
- Window interiors are an atlas, so many windows glow at night; the game's night curve should dim them.
