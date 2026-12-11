# Fan Tan landmarks_v1: hand-built landmarks

Three world-space GLBs for the Gate of Harmonious Interest, Fan Tan Alley and Market Square. Each one loads at (0,0,0), scale 1, no rotation, and fits the v2 map, props_v1 and building_details_v1. Placement comes from map data © OpenStreetMap contributors (ODbL). The geometry is procedural and hand-placed, with no logos, brands or text (every signboard is blank).

Coordinates are three.js metres: +X east, +Y up, -Z north. The origin is the Gate of Harmonious Interest (48.4293723, -123.3673384). The sidewalk is at y = 0, the road at -0.15.

## Files
| File | Triangles | Size | Draw calls |
|---|---|---|---|
| gate_harmonious_interest.glb | 27,080 | 1.35 MB | 6 |
| fan_tan_alley.glb | 22,499 (floor 5.9k + dressing 16.6k) | 1.49 MB | 9 |
| market_square.glb | 44,273 (paving 11.6k + dressing 32.7k) | 2.91 MB | 11 |
| landmarks_meta.json | bounding boxes, triangle counts, materials and night tags, colliders, PointLight candidates, exclusion list | 19 KB | |

The GLBs are uncompressed (float positions and normals, 16-bit vertex colours). They compress to about 1.4 MB in the zip. Materials are shared across all three files: lm_paint, lm_lacquer, lm_tile, lm_stone, lm_metal, lm_brick, lm_fabric (double-sided), lm_foliage, lm_water (transparent), lm_glow_warm and lm_glow_red (userData.nightLights), and lm_window (userData.nightWindows). Every mesh has vertex colours and no texture files.

## What is in each one
**Gate of Harmonious Interest.** It spans Fisgard St square to the road (bearing measured from the curbs, about 1.7°).
- Four crimson lacquered pillars on carved grey-stone plinths. The inner pair stand on the curb edge and the outer pair against the building lines.
- A main span with clearance of 5.67 m to the lowest lantern tassel and 6.45 m to the lintel. The side arches clear 4.04 m to the lantern tassel and 4.6 m to the lintel.
- Curved hip roofs in glazed gold tiles with teal undersides, tile ribs, upturned corners and an upper tier. Ridge dragons, a pearl finial, 26 + 8 dougong bracket clusters, and jade, cobalt, crimson and gold geometric frieze panels.
- Blank gold-on-crimson couplet boards on the inner pillars.
- Two stone guardian lions on carved pedestals beside the outer pillars, facing east toward Government St. One has a ball, the other a cub.
- Five palace lanterns: three under the main span and one under each side arch.
- The road and both side walkways stay open. The north side walkway is 1.44 m between plinths, because the real north sidewalk is only 2.9 m.

**Fan Tan Alley.** Fitted to the measured wall gap from s = 11 m to 83 m along the OSM centreline. The gap is 1.59 to 2.24 m (median 1.82 m), with one 4.4 m notch at s ≈ 46.
- Herringbone brick floor (2,867 bricks) at y = 0.015, with raised stone curb borders along the walls. Where the floor crosses the sidewalk and meets the street it has a skirt down to the road.
- Iron-and-timber entrance arches at the Fisgard and Pandora mouths, with blank signboards and two red lanterns each.
- 9 zig-zag lantern strings (27 lanterns), wires at y 3.9 to 4.55 m.
- Shallow timber shopfronts (11.5 cm deep) on both walls, with glowing display windows and transoms (lm_window), panelled doors, blank hanging blade signs and 6 wall-hugging planters.
- A timber cross-beam with iron knees at y 5 m, a railed footbridge at y 6 m (with one more lantern) and twin iron tie rods at y 5.3 m.
- Checked clearance: the narrowest clear walkway below 2.6 m is 1.26 m, and no geometry sits in that corridor below 2.6 m.

**Market Square.** Fitted to the real 1,715 m² courtyard polygon.
- Herringbone brick paving with stone-flag strips under the galleries, and a stone ring and cross bands.
- A stepped stone plaza with a three-tier fountain: water sheets, a warm underwater glow ring and 8 rim uplights.
- Two-storey green-and-cream timber galleries along six wall runs, with iron balusters, knee braces, lean-to roofs and 48 wall and post sconces.
- 8 crisscrossed festoon strings (402 bulbs). Anchors are at 5.95 m and the lowest bulb is at 5.04 m.
- Wrought-iron arches with lamp globes and blank nameplates at the courtyard mouth and at the Johnson St end of the passage. A closed decorative iron gate sits in the Pandora passage recess (the v2 building blocks that passage).
- 6 benches, 4 brick planters with trees, and 8 cafe tables with striped umbrellas.

## Colliders, lights and checks
- **Colliders:** gate 6 boxes (plinths and lion pedestals). Alley 6 boxes (the wall-hugging planters only). Market Square 54 circles (gallery posts, cafe sets, fountain) and 16 boxes (benches, planters, arch posts).
- **PointLight candidates:** gate 6, alley 8, Market Square 21. These are positions only. Do not create a light for each one.
- **Geometry audit:** every vertex was tested against the v2 building footprints and heights. None of the three landmarks has a vertex more than 3 cm inside a building.
- **Three.js check:** all three GLBs load in Three.js r170 GLTFLoader (verify_gltfloader_landmarks.txt).

## Prop and detail exclusions (landmarks_meta.json "excludeInstances")
- **props_v1 in the Market Square courtyard:**
  - tree_maple (-126.19, 144.38)
  - tree_plane (-124.71, 132.27)
  - bench (-112.17, 134.33)
  - planter_box (-91.80, 133.74)
  - cafe_set (-93.92, 157.36)
  - cafe_set (-92.66, 137.20)
- **building_details_v1:**
  - balcony_chinatown_red (-1.49, -9.50), behind the gate's north side roof.
  - Fan Tan Alley: fire escapes (base, flights and tops) at (-44.44, 55.13), (-44.34, 64.24), (-44.44, 38.91), (-43.56, 76.50), (-44.61, 21.90) and (-41.99, 72.67).
  - Market Square: fire escapes at (-112.41, 162.73), (-141.38, 149.08), (-128.04, 159.70) and (-128.28, 126.29).
- **How matching works:** match on the type plus x and z to 2 decimals. The meta file also gives one exclusion-zone polygon per landmark, for any future props.

## Known rough spots
- The gate sits in a tight spot. The north side arch is only 1.44 m clear, and the north side roof and lion pedestal come within about 10 cm of the north building face.
- The gate is stylised, not a measured copy of the real gate.
- The alley shop windows share one emissive colour (no per-window variety).
- The Fan Tan Alley render was made just before the window glow was retuned to a deeper amber, so in the game the windows look warmer than in render_fantan_alley.png.
- The rest of the v2 alley walls are still plain facades above the shopfronts.
- The Market Square galleries are decorative: there are no stairs, and the upper deck is not walkable.
- The north passages to Pandora are solid v2 buildings, so the iron gate there is drawn closed.
- The plaza steps rise 0.135 m but are not in the raycast list, so feet clip slightly on the fountain steps.
- Bricks are 0.74 × 0.37 m in the square and 0.32 × 0.16 m in the alley to keep triangle counts down, so up close they read as pavers.
- Market Square is just over the 45k triangle target (44.3k).
- Renders are Blender Cycles composites (v2 + roofs + props + details with exclusions). Lantern colour reads paler there than it will with the game's emissive curve.

## Paste-ready Antigravity prompt
```
Add the hand-built landmarks layer (landmarks_v1) to Fan Tan. Do this after the rendering pass, props_v1 and building_details_v1 are in. Files: landmarks/gate_harmonious_interest.glb, landmarks/fan_tan_alley.glb, landmarks/market_square.glb and landmarks/landmarks_meta.json (copy all four to public/landmarks/; notes in landmarks/LANDMARKS_NOTE.md). Do not touch map_data.json, the map GLB, roofs.glb, the NPCs, the bus or the props/details GLBs.

1. Load each GLB with GLTFLoader at position (0,0,0), scale 1, no rotation, as static children of the city. Set matrixAutoUpdate false. Set castShadow from each node's userData.castShadow (the floor nodes are false) and receiveShadow true. Keep the loaded materials and vertex colours. They are plain glTF PBR with no textures.
2. Ground: add only the node "fan_tan_floor" (in fan_tan_alley.glb) to the ground-snapping raycast list. The v2 map has the alley at road level (y = -0.15) and this brick strip sits at y = 0.015, so without it feet sink into the floor. Keep every other landmark mesh out of the raycast list.
3. Hide overlapping instances: landmarks_meta.json "excludeInstances" lists 6 props_v1 instances and 25 building_details_v1 instances as [type, x, z, y, landmark]. When building the props and details InstancedMeshes, skip any instance whose type matches and whose x and z match to 2 decimals. These are the Market Square trees, bench, planter and cafe sets, the fire escapes inside Fan Tan Alley and the Market Square courtyard, and one Chinatown balcony behind the gate's north side roof. Drop their colliders too.
4. Colliders: add landmarks_meta.json landmarks[*].colliders.circles ([x, z, r]) and .boxes ([x, z, halfX, halfZ, yaw], same convention as props) to the existing spatial hash. Hero, Biscuit and the NPCs should all respect them. None of them block the gate's road or side arches or the Fan Tan Alley walkway.
5. Night lights: add every landmark material with userData.nightLights (lm_glow_red for the lanterns, lm_glow_warm for the Market Square festoons, sconces, arch globes and fountain glow) to the props night-light list so they follow the same smoothstepped curve as lantern_glow (red) and lamp_glow (warm). Add lm_window (userData.nightWindows, the Fan Tan Alley shop windows) to the facade windowMats list so it follows updateCityLights. Keep the bloom threshold where only lamps, lanterns and windows glow.
6. Materials: lm_water is transparent and double-sided; set depthWrite false on it. lm_fabric (umbrellas) is double-sided on purpose.
7. Lights: do not add new lights. Add landmarks[*].pointLightPositions ([x, y, z, colourHex]) as extra candidate positions for the existing PointLight pool, with the same snapping and intensity rules.
8. Run the tests and the build. With the F3 overlay, compare FPS with landmarks off and on at the gate looking west down Fisgard, at the Fisgard mouth of Fan Tan Alley, inside Market Square, and one dusk view. If the drop is over 10%, cull market_square by distance first (userData.drawDistance), then fan_tan_alley. Take screenshots of those views, then commit and push.
```
