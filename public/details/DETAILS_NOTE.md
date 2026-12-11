# Fan Tan building details v1: notes for Antigravity

Map data © OpenStreetMap contributors, available under the Open Database Licence (ODbL) 1.0. https://www.openstreetmap.org/copyright
**This credit must still appear in the game.** No real logos, brands, shop names or text are used: signboards and awnings are blank colour.

## What this is
An additive building-detail layer that sits on top of `victoria_downtown_merged.glb` (v2). It does not change the map GLB, `map_data.json`, the NPCs or `props_v1`. Same frame as the map: metres, origin at the Gate of Harmonious Interest, +X east, +Y up, -Z north. Load at scale 1, no rotation.

| File | What it is | Size |
|---|---|---|
| `details.glb` | 41 prototype nodes, one per detail type, vertex-coloured standard glTF PBR, 5 shared materials | 539 KB |
| `details_placements.json` | 9,528 instances grouped by type, same schema as `props_placements.json` | 329 KB |
| `roofs.glb` | One static merged mesh (`roofs`), 6 materials = 6 draw calls, 22,326 triangles, one embedded 512 px slate JPEG | 1.35 MB |
| `render_*.png` | Blender renders composited on the v2 map plus props_v1 | |
| `verify_gltfloader_details.txt` | Node three.js r170 GLTFLoader check | |

## details.glb and details_placements.json
Instance format is the same as props: `[x, y, z, yawRadians, scale]`, matrix = T(x,y,z) · RotY(yaw) · Scale(scale), uniform scale. Each type entry has `node`, `count`, `castShadow`, `drawDistance`, `category`, `materials`, `nightLights`, `tris`, `instances`. There are no colliders: every wall detail is at 2.8 m or higher (lowest point checked: 2.85 m) and the rest are on roofs.

- **Wall details:** the prototype's wall plane is local z = 0 and it projects along +Z, so yaw points out of the wall. `y` is the mount height (awning top, balcony floor, fire-escape landing, sign bracket).
- **Rooftop details:** `y` is the roof surface. The prototype base is at y = 0.

| Category | Types | Instances | Tris each | Draw distance (m) | Shadow |
|---|---|---|---|---|---|
| Awnings | 18 (9 colourways × small 2.8 m / large 5.6 m) | 1,249 | 72 to 120 | 200 | yes |
| Canopies | `canopy_iron_glass` (heritage iron and glass, with 2 pendant lamps), `canopy_modern` (steel and glass with an LED strip) | 39 + 99 | 462 / 58 | 220 | yes |
| Balconies | `balcony_chinatown_red`, `balcony_chinatown_green` (timber deck with lattice rail), `balcony_glass` | 14 + 23 + 3,746 | 492 / 78 | 250 | yes |
| Fire escapes | `fire_escape_base` (with drop ladder), `_flight_l`, `_flight_r`, `_top` (with ladder) | 140 stacks, 306 modules | 452 to 620 | 220 | yes |
| Blade signs | crimson, jade, burgundy, forest, navy (blank boards on iron brackets) | 273 | 196 | 130 | no |
| Sconces | `wall_sconce` (gooseneck), `wall_lantern_red` (Chinatown) | 542 + 29 | 124 / 108 | 140 | no |
| Rooftop | HVAC large/small, penthouse, skylight, brick chimney, timber water tank, vent cluster | 3,208 | 80 to 312 | 160 to 450 | most |

Awning palettes: Chinatown = crimson, jade, crimson/gold stripe. Old Town and Government St = burgundy, forest, navy, cream stripes. Modern retail = charcoal fabric or the steel canopy.

Triangles if every instance were drawn: about 1.26 M. With the 128 m chunking and draw distances, a typical street view draws a small fraction of that.

### Placement rules (so you know what to expect)
- **Awnings, canopies, signs, sconces:** only on ground-floor storefront walls of buildings that v2 gives a storefront, and only where a ray out from the wall reaches a named street (not a service lane) within 16 m. Party walls (another building within 0.5 m) and back lanes are skipped. Awnings follow v2's 3 m storefront bays, grouped into 1 or 2 bay shops. Blade signs are on Government, Fisgard and Johnson plus all of Chinatown. Sconces are at 4.0 m and Chinatown lanterns at 4.2 m, so they clear awnings.
- **Chinatown balconies:** on street faces of Chinatown heritage buildings with 3+ storeys, at the third-storey floor line (above the 5.6 m lantern-string anchors).
- **Glass balconies:** on residential, hotel and some tower walls that aren't party walls, at v2's floor lines, in alternating bay columns.
- **Fire escapes:** on heritage brick buildings of 3 to 6 storeys, on lane, courtyard or open-lot walls only. The first landing is at 3.5 m with the drop ladder ending above 2.85 m. Scale = storey height / 3.5, so flights meet the next landing. Legislature parts are excluded.
- **Rooftop:** only on flat roofs that `roofs.glb` does not cover, set on v2's real roof height (the inset roof 0.65 m below the parapet where v2 has a cornice), at least 0.5 m inside the parapet.
- **Clipping checks (run on the final files):** 6,320 wall details checked against every other building volume that overlaps their height (0 hits). None face into their own building, none sit below 2.8 m, and all 3,208 rooftop items sit inside their roof at the right height. Awnings and signs were also checked against props_v1 trees, lamps, cobra-head arms, bus shelters and lantern-string anchors; 222 awnings were dropped under big tree canopies.

## roofs.glb
One static mesh. Each roof sits 0.03 m above its building's v2 top (parapet top on cornice buildings) and stays inside the OSM footprint, so nothing overhangs a neighbour.
- **BC Legislature (built from the OSM building parts and their roof tags):** central copper dome on a stone drum with a columned lantern, cap and gold finial. Corner pavilion domes and 26 smaller turret domes and finials. Slate hipped roofs on the wings and a mansard on the tagged part. 37 domes in total, including one on a tagged building east of downtown.
- **Fairmont Empress:** steep chateau roof (lower slope about 67°, then hipped) over the whole footprint, with copper-capped dormers and ridge trim.
- **Other roofs:** 48 mansards with dormers (Old Town heritage blocks, plus civic buildings such as City Hall), 25 low hips, 4 house hips, 8 steep church roofs (gable ends where the plan is simple), 16 OSM-tagged hipped and 4 gabled, and 2 tagged mansards. **145 roofs, 538 dormers.**
- **Materials:** `roof_slate` (embedded slate JPEG, UVs in metres, 2 m tile, tinted by vertex colour), `roof_copper`, `roof_trim`, `roof_wall`, `roof_gold`, `roof_dormer_window`. The dormer window material has `userData.nightWindows = true` and a warm emissive, so drive it with the facade windows.

## Night lights
- `det_glow` (sconce bulbs, wall lanterns, canopy pendants, LED strips) has `userData.nightLights = true` and a warm emissive. Drive it like `lamp_glow`.
- `roof_dormer_window` has `userData.nightWindows = true`. Drive it like the facade windows.
- Do not add lights per sconce. The existing PointLight pool can take sconce and canopy positions as extra candidates.

## Known rough spots
- **Landmark roofs are additive.** The v2 Legislature and Empress parts are still flat-topped prisms at OSM height, so the new domes and roofs sit on top and add 2 to 8 m. The central dome is stylised, not surveyed.
- **The Empress walls are glass in v2.** v2 classed the Empress as a glass tower (it's over 25 m), so the chateau roof sits on glass walls. Fixing that needs a v2 facade change, not this layer.
- **Complex footprints are approximate.** Roofs on complex footprints are built from up to 14 overlapping hipped rectangles. Odd slivers (5% of area or less) stay flat, and 10 selected buildings were skipped because their plan didn't fit.
- **Dome overhang.** Dome bases use the footprint's outer radius plus 6 cm, so a few small domes overhang their prism by a few centimetres.
- **Glass balconies are the biggest count** (3,746). If FPS drops, cut their drawDistance first.
- **Vent clusters are heavy.** `roof_vents` is 1,268 × 204 tris. Its drawDistance is already short (160 m), but halve it on "low" quality.
- **Some fire escapes are visible from streets.** A few face open lots or plazas that you can see from a street. That is plausible, but they aren't all hidden in lanes.
- **Shop runs are synthetic.** Awnings follow storefront bays, not real shop boundaries, and colours are picked at random within each district palette. There are gaps where street trees overhang.
- **No colliders.** Details and roofs aren't walkable. Keep them out of ground raycasts.
- **The roof texture fails in Node only.** Node's GLTFLoader can't decode the embedded slate JPEG (no DOM image decoder). It loads normally in the browser. All geometry, materials and userData parse.

## Paste-ready Antigravity prompt
```
Add the building-details layer to Fan Tan. Do this after the rendering pass and props_v1 are in. Files: details/details.glb, details/details_placements.json and details/roofs.glb (copy all three to public/details/; notes in details/DETAILS_NOTE.md). Do not touch map_data.json, the map GLB, the NPCs, the bus or props.

1. roofs.glb: load with GLTFLoader at scale 1, no rotation, and add it as a static child of the city. It has one node "roofs" with 6 materials. Set castShadow and receiveShadow true, matrixAutoUpdate false. Keep its materials and vertex colours. Do not add it to the ground-snapping raycast list or to any collider.
2. details.glb + details_placements.json: reuse the props instancing code. For each type in "types", build one InstancedMesh per Mesh child of the node with the same name, with matrix = translate(x,y,z) * rotateY(yaw) * uniformScale(scale). Chunk each type into about 128 m spatial chunks with their own bounding spheres, keep frustumCulled true, set castShadow from types[t].castShadow and receiveShadow true, and cull chunks by types[t].drawDistance with the same 0.7x multiplier on "low" quality. No colliders: every detail is above 2.8 m or on a roof. Keep details out of the ground raycast list.
3. Materials: keep the loaded materials. det_glass is transparent and double-sided; set depthWrite false on it. det_fabric is double-sided on purpose.
4. Night lights: add every material with userData.nightLights (det_glow) to the props night-light list so it uses the same smoothstepped curve as lamp_glow (about 0 in day, 0.6 at dusk, 1.4 at night). Add roof_dormer_window (userData.nightWindows) to the facade windowMats list so it follows updateCityLights. Keep the bloom threshold where only lamps and windows glow.
5. Lights: do not add new lights. Let the existing PointLight pool also consider wall_sconce, wall_lantern_red and canopy instances as candidate positions (light at the instance position pushed 0.6 m out along its yaw, about 0.2 m below y), with the same intensity rules.
6. Run the tests and the build. With the F3 overlay, compare FPS with details off and on at Fisgard by the gate, Government St, the Inner Harbour looking at the Legislature and the Empress, and one dusk view. If the drop is over 10%, halve the drawDistance of balcony_glass and roof_vents first, then the awnings. Take screenshots of those views, then commit and push.
```
