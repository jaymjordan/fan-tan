# Downtown Victoria map v2: facades (notes for Antigravity)

Map data © OpenStreetMap contributors, available under the Open Database Licence (ODbL) 1.0. https://www.openstreetmap.org/copyright
**This credit must still appear in the game** (credits screen or a visible corner of the map screen). No real shop names, signs or logos are used anywhere; signboards and awnings are blank colour.

## What changed
- **Same file, same layout.** `victoria_downtown_merged.glb` keeps the identical node tree (`victoria_downtown > buildings > buildings_merged`, `roads`, `sidewalks`, `parks`, `water`, `corridor`), the same names, origin (Gate of Harmonious Interest), metres, +X east, +Y up, -Z north. Roads, sidewalks, parks, water and corridor meshes are copied byte-for-byte from v1. Only the `buildings_merged` mesh is new.
- **Footprints and heights are unchanged.** Walls use the same OSM footprints and `height_m` as `map_data.json`, so colliders and spawns still match. `map_data.json` is **not changed**.
- **Real-world UVs.** Walls are mapped in metres: u runs along the footprint perimeter (snapped to whole window bays per wall so windows aren't sliced at corners), and v runs by height, snapped to whole floors. Ground floor = 3.5 m. Upper floors are fitted per building to whole floors close to 3.2 to 3.6 m, so a window never straddles a floor line. Roofs use planar UVs (10 m tile).
- **Building classes** (from OSM `building`, `building:levels`, `building:material`, `building:colour`, `roof:colour`, `roof:shape`, `historic`, `height` and location):
  | Class | Count | Look |
  |---|---|---|
  | Heritage brick | 111 | Red/brown brick, tall sash windows with arched brick heads, stone sills, storefront ground floor, cornice |
  | Heritage painted brick/stone | 209 | Cream, stone grey, buff, sage and white painted brick. Also the Legislature and churches (no storefront) |
  | Mid-century stucco | 357 | Stucco with ribbon windows, glass or commercial shopfront, or residential with no shopfront |
  | Tower concrete | 173 | Punched windows (towers and some mid-rise commercial) |
  | Tower glass | 35 | Glass curtain wall with spandrel bands |
  | Wood siding (houses) | 10 | Muted Victoria colours. 4 simple footprints get gabled or hipped roofs |
  | Plain concrete | 57 | Parking, sheds, industrial, kiosks |
  The heritage zone is Store/Wharf to Government and Broad, Herald to Fort, plus Chinatown east along Fisgard to Douglas, plus anything tagged historic, brick or stone. `facade_classes.json` lists the class for every OSM id.
- **Chinatown** (about 40 m either side of Fisgard, Store to Douglas): a separate storefront row with red pilasters, green and gold signboards, lattice transoms and red/green awnings, plus red, green or gold cornices. The gate is not part of this file and is unchanged.
- **Per-building variety:** each building gets its own tint (a vertex colour, `COLOR_0`), plus its own random window-grid and lit-window offset, so neighbouring blocks don't look copy-pasted. Tagged `building:colour` / `roof:colour` values are used when present.
- **Geometry extras:** heritage and low-rise commercial/residential buildings get a parapet band, a 0.2 m cornice lip and an inset roof (roof 0.65 m below the parapet top). Lips are skipped within 1.5 m of any spawn point or bus stop and at the map edge, so the bounding box is identical to v1.

## Materials (10 building materials + the 5 original ground materials = 15)
All standard glTF PBR, double-sided like v1, with no extensions. Each building material has: baseColour (JPEG), metallicRoughness (PNG, roughness in G), normal (JPEG, scale 0.8), and on the wall materials an emissive map (PNG) for lit windows. Vertex colours tint the base colour only, never the emissive.
| Material | Texture | Emissive |
|---|---|---|
| facade_heritage_brick | 1024², 4 bays × 4 floors | yes |
| facade_heritage_painted | 1024² | yes |
| facade_storefront_atlas | 2048², 4 rows: heritage, Chinatown, modern glass, commercial | yes (most shops lit) |
| facade_midcentury_stucco | 1024² | yes |
| facade_tower_concrete | 1024² | yes |
| facade_tower_glass | 1024², 8 × 8 panels | yes |
| facade_wood_siding | 1024² | yes |
| facade_plain_concrete | 1024² | yes (sparse) |
| facade_trim_cornice | 512² mouldings | no |
| roof | 1024² membrane, 10 m tile | no |

Draw calls: buildings went from 5 primitives to 10. Building triangles: about 92k (scene total 120k, up from 50k).

## File size
- `victoria_downtown_merged.glb`: **11.5 MB** (geometry about 7.8 MB, textures 3.7 MB). Under the 15 MB budget. Draco or meshopt compression would cut the geometry part to roughly 1 to 2 MB later if needed.

## Game-side needs
1. **Night windows.** Every window material has `material.userData.nightWindows === true` (from glTF extras). The file ships a low baseline `emissiveFactor` of 0.12, so windows read as dim warm interiors even if nothing drives them. Drive them from the day/night cycle:
   ```js
   const windowMats = [];
   city.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true;
     (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m.userData.nightWindows && !windowMats.includes(m)) { m.emissive.setRGB(1, 1, 1); windowMats.push(m); } }); } });
   // night01: 0 = full day, 1 = full night (from the existing cycle)
   function updateCityLights(night01) {
     const k = THREE.MathUtils.smoothstep(night01, 0.15, 0.85);
     for (const m of windowMats) m.emissiveIntensity = THREE.MathUtils.lerp(0.04, 1.3, k);
   }
   ```
   Suggested values: day 0.03 to 0.06, dusk about 0.5, night 1.0 to 1.5. With UnrealBloomPass, start at a bloom threshold of about 0.85 so only the lit windows glow.
2. **Vertex colours:** GLTFLoader turns on `vertexColors` automatically. If the game replaces or clones building materials, keep `vertexColors: true` and the maps, or the buildings will lose their tints and textures.
3. **Material names changed** (`wall_0..3` became `facade_*`; `roof` is kept). If any code looks up the old wall material names, update it.
4. **Downward raycasts** for kerb/Y snapping should keep targeting `roads` and `sidewalks` (as in MAP_NOTE). A ray against `buildings` within 0.2 m of a wall can hit a cornice lip at roof height.
5. **Anisotropy:** set `texture.anisotropy = renderer.capabilities.getMaxAnisotropy()` (or 8) on the building maps for crisp facades at grazing angles down long streets.

## Verification
- Node + three r170 GLTFLoader parse (`verify.mjs`, textures stubbed): same root and children, **same bounding box** (min -1712.6, -1.5, -3541.4; max 1296.6, 87.5, 1208.9), and all spawns still land on sidewalks at y = 0 with normal +Y. The gate, bus path, harbour, Fan Tan Alley widths (1.59 to 1.88 m) and Fisgard kerb-to-kerb and face-to-face widths all match v1 exactly.
- Renders (Blender Cycles, from the GLB itself, with vertex colours wired the way three.js uses them; no headless WebGL on the box):
  - `render_top.png`: top-down orthographic
  - `render_fisgard.png`: street level on Fisgard looking west toward the gate site
  - `render_government.png`: Government St in Old Town, looking north
  - `render_towers.png`: downtown towers aerial
  - `render_night_fisgard.png`, `render_night_aerial.png`: night, lit windows and shops
  - `render_chinatown34.png`, `render_oldtown34.png`: 3/4 views

## Known flaws
- Every ground floor of a shop building gets storefronts on all sides, including back lanes and walls that face a neighbour.
- The storefront atlas repeats every 4 bays (12 m), so long blocks look a little regular up close.
- Party walls between touching buildings are coplanar (same as v1). They're mostly hidden, but can flicker where heights differ.
- Domes, mansards and the Legislature's detailed roofs are still flat. Only 4 houses in the core are simple enough for pitched roofs.
- Upper-floor heights are fitted per building, so neighbouring buildings' floor lines don't always line up.
- Classification is heuristic: some modern infill inside Old Town is drawn as heritage, and a few heritage buildings outside the zone are drawn as stucco or concrete.
- Glass towers rely on base colour rather than reflections. An environment map in the game will make them read better.

## Rebuild
Scripts are in `/workspace/victoria-map/v2work/` (also copied to `/workspace/victoria-map/scripts/v2/`): `make_textures.py` → `build_geom.py` → `write_glb.py`, then `render_v2.py` (Blender 4.5) and `node/verify.mjs`. Python dependencies are in `/workspace/victoria-map/.venv`.

---

## Antigravity prompt (paste as-is)

Swap in the new textured Victoria map. Keep it to a file swap plus a small lighting hook, and don't touch map_data.json, colliders, NPCs or the bus.

1. Replace public/assets/victoria_downtown_merged.glb (or wherever the game loads it) with the new victoria_downtown_merged.glb (11.5 MB). The node names, coordinates, scale and hierarchy are identical to the old file, so no transforms change. map_data.json stays as is.
2. Keep shadows: on load, set castShadow and receiveShadow on every mesh in the city, as now. Don't replace or override the building materials. They use texture maps, normal maps and vertex colours (GLTFLoader turns vertexColors on automatically). If any code looked up the old wall_0..wall_3 material names, switch it to the facade_* names, or remove it.
3. Night windows: collect every material where material.userData.nightWindows is true, set material.emissive to white (1,1,1) once, and every frame set material.emissiveIntensity from the existing day/night cycle: about 0.04 in full day, 0.5 at dusk, 1.3 at night, using smoothstep between them. If bloom is on, raise the bloom threshold so only the windows glow.
4. Set anisotropy to 8 (or the renderer max) on the building textures so the facades stay sharp down long streets.
5. Ground snapping raycasts must only target the roads and sidewalks groups, not buildings, because the new cornices overhang the sidewalk slightly at roof height.
6. Keep the OpenStreetMap credit in the credits screen.
7. Run npm test and npm run build. Then do a browser check: no console errors, and screenshots of Fisgard by the gate in daytime, Government St, and the food-court bus ride at night with lit windows. Check frame rate on the MacBook against the old map. If it drops by more than 10%, report the worst offender. Commit and push.
