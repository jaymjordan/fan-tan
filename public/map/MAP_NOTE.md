# Downtown Victoria base map (true scale), notes for Antigravity

Map data © OpenStreetMap contributors, available under the Open Database Licence (ODbL) 1.0.
https://www.openstreetmap.org/copyright
**This credit must appear in the game** (credits screen or an always-visible corner on the map screen).
If you publish an edited copy of the map data itself (not just the rendered game), ODbL asks you to share that database under ODbL too.

Data pulled 10 Dec 2026: OSM API 0.6 for the core, Overpass for the corridor roads and bus route relations, and Nominatim for the Uptown mall centroid.

## Files
| File | What it is |
|---|---|
| `victoria_downtown.glb` | Low-poly blockout. One node per building, named by OSM name and id. Use this one when you want to find, hide or swap single buildings. |
| `victoria_downtown_merged.glb` | Same geometry, but all buildings merged into one mesh (11 meshes total). Use this for performance. |
| `map_data.json` | Streets, bus stops and routes, bus paths, landmarks, spawn points, building footprints and heights, and Fan Tan Alley. |
| `victoria_map_topdown.png` | Labelled top-down map, with axes in game metres. |
| `victoria_map_34.png`, `victoria_map_34_chinatown.png` | 3/4 renders of the whole core and of Chinatown. |
| `victoria_map_bus_douglas.png` | The existing `bus.glb` parked at the Douglas at Pandora northbound stop, as a scale check. |
| `verify_gltfloader.txt` | Output of the Node GLTFLoader check. |

## Origin, axes and units
- **Origin (0,0,0)** is the Gate of Harmonious Interest on Fisgard St (OSM node 4409072173), at **lat 48.4293723, lon -123.3673384**.
- three.js is right-handed with Y up, so **+X = east, +Y = up, -Z = north (+Z = south)**. A literal "+Z north and +X east with Y up" would be a mirrored (left-handed) world, so I followed the three.js convention. glTF uses the same convention.
- Units are **metres**, at real scale. Load the GLB at scale 1. The hero (1.6 m) and the bus (12.93 m) are already in metres.
- Projection: local transverse Mercator centred on the gate (`+proj=tmerc +lat_0=48.4293723 +lon_0=-123.3673384 +k=1 +ellps=WGS84`). Distance error against true geodesic distance is under 0.01% everywhere in the map, including out to Uptown (2.9 km).
- Converting lat/lon to game coordinates: `x = easting` and `z = -northing` from that projection. Close enough at this size: `x = (lon + 123.3673384) * 73 870` and `z = -(lat - 48.4293723) * 111 210` (about 0.1% error). Every point in `map_data.json` is already converted, so you only need this for new points.

## Heights (Y levels)
| Surface | Y |
|---|---|
| Sidewalks, plazas, building bases | **0.00**. The hero stands at y = 0 on any sidewalk. |
| Grass | 0.02 |
| Road surface | **-0.15**, which gives a 0.15 m kerb. Put the bus at y = -0.15. |
| Bridge decks | -0.15 (slab 1 m thick) |
| Water (Inner Harbour) | -0.90 |
| Bottom of the ground slab, so the harbour edge reads as a sea wall | -1.50 |

The ground is flat, so the real slopes, such as Johnson St climbing from Wharf St, are not modelled.

## Bounding boxes
- **Core blockout:** lat 48.4185 to 48.4325, lon -123.3760 to -123.3600, about **1.18 km east-west by 1.56 km north-south**. In game coordinates that is x -641 to 543 and z -348 (north edge, Discovery St) to 1209 (south edge, Belleville St and the Legislature). It is taller than 1.2 km so it reaches from Chinatown and Herald St down to the Legislature. West to east it runs from the Inner Harbour and Johnson St Bridge to just past Blanshard St.
- **Corridor:** trunk, primary, secondary and tertiary roads only, flat ribbons at y = -0.15, from Discovery St north to past Uptown (lat 48.430 to 48.458). Uptown mall is at about **x -536, z -2884**.

## GLB structure
```
victoria_downtown
  roads       road_surface (asphalt), bridge_decks (concrete, incl. Johnson Street Bridge)
  sidewalks   sidewalks_and_plazas (all paved land between roads and the water, kerb faces included)
  parks       green_space
  water       water_inner_harbour
  buildings   bldg_<Name>_<osmid> or bldg_<osmid>   (951 nodes, e.g. bldg_The_Fairmont_Empress_Hotel_r1371841)
  corridor    corridor_roads
```
- Each building has two materials, a wall shade and `roof`. GLTFLoader turns each building into a Group with two child meshes, so use `getObjectByName` for the group. Ids beginning `w` are OSM ways and `r` are relations. These ids match `buildings[].osm_id` in the JSON.
- Totals: 49.5k triangles, 3.4 MB (2.4 MB merged). Flat shading, neutral colours, no textures, no logos.
- **Performance:** the per-building file has about 1,900 meshes, which means many draw calls. Either load `victoria_downtown_merged.glb` (11 meshes), or merge on load and keep the per-building file only for picking and swapping:
```js
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
// group building child meshes by material name, bake world matrices, merge, replace
```
- Swapping in a detailed building: find `bldg_..._<osmid>`, read its footprint and height from `map_data.json`, hide the blockout node, then add your model at the footprint centre.

## Loading
```js
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
const gltf = await new GLTFLoader().loadAsync('/assets/victoria_downtown_merged.glb');
const city = gltf.scene;            // no rescale, no rotation
city.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } });
scene.add(city);
const map = await (await fetch('/assets/map_data.json')).json();
const spawn = map.spawn_points.find(s => s.id === 'hero_home_chinatown');
hero.position.set(...spawn.pos);  hero.rotation.y = spawn.yaw;   // hero faces +Z by default; yaw is precomputed for that
```
The scene is about 1.6 km across, plus 3 km of corridor. Set `camera.far` to about 3000 for the bus ride, and use fog for the edges.

## map_data.json
Every `[x,z]` pair is in three.js world X and Z. Every `pos` triple is `[x,y,z]`.
- `meta`: origin, projection, axes, Y levels, bounding boxes, attribution and what is estimated.
- `landmarks`: Gate of Harmonious Interest, Fan Tan Alley, Market Square, The Bay Centre, Victoria City Hall, Centennial Square, Fairmont Empress, BC Parliament Buildings, Johnson Street Bridge and Uptown. Each has its OSM id, position and lat/lon.
- `spawn_points`:
  - `hero_home_chinatown` (34.9, 0, -10.0): north sidewalk of Fisgard St, about 35 m east of the gate, facing it. I picked this spot. It is not a real address.
  - `bus_stop_douglas_northbound` (219.5, 0, 173.5): OSM stop "Douglas at Pandora", which OSM shows served by the 4, 30, 31, 70, 72 and 95. Board here for Uptown.
  - `fan_tan_alley_entrance_fisgard` (-44.6, 0, 10.9) and `fan_tan_alley_entrance_pandora` (-41.8, 0, 85.4): 1.5 m outside the first pair of walls at each end. Yaw faces down the alley.
  - `uptown_bus_stop_northbound` (-609.3, -0.15, -2668.1): "Douglas at Saanich", the Uptown stop, in the corridor, at road level.
- `bus_stops`: 59 stops (45 in the core and the rest along the Douglas corridor), with name, stop code and routes taken from OSM route relations (53 of the 59 have routes).
- `bus_paths`:
  - `douglas_to_uptown`: from OSM relation 30824 (95 RapidBus), cut from Douglas at Pandora to Douglas at Saanich. 2,989 m.
  - `uptown_to_downtown`: from relation 10219157, cut from Douglas at Boleskine to Douglas at Pandora (City Hall). 2,888 m.
  - Each has `points` (the road centreline) and `points_kerb_lane` (offset into the right-hand kerb lane every 5 m, **estimated**: half the road width minus 1.9 m). Drive the bus on `points_kerb_lane`.
- `streets` (2,078 ways, footways included) and `corridor_streets` (387): OSM id, name, highway type, `width_m` with `width_source`, lanes, oneway and the centreline.
- `buildings` (755 buildings and 225 building:parts): `footprint` (outer rings), `holes`, `height_m`, `min_height_m`, `height_source`, levels, address and `rendered_in_glb`. Outlines whose parts are modelled are not drawn; their parts are drawn instead.
- `fan_tan_alley`: centreline, plus widths measured between OSM footprints.
- `parks`, plus `distance_checks` comparing projected and geodesic distances.

## Colliders
- **Buildings:** for each entry in `buildings`, extrude the footprint from 0 to `height_m` as a static convex-decomposed or triangle-mesh collider. For a character, a 2D approach is cheaper. Treat the footprints as polygons on the XZ plane and push the hero's 0.3 m circle out of them. Rapier or cannon-es heightless polygons, or a simple segment-vs-circle test against footprint edges, both work. Ignore `min_height_m` > 2.5 (canopies and overhangs) for walking.
- **Kerbs:** either allow a 0.15 m step-up in the character controller, or snap the hero's Y with a downward raycast against `roads` and `sidewalks`. Raycasting works because both are real top faces with upward normals.
- **Water:** use the `water` mesh outline as a no-walk zone, or simply block wherever a downward ray hits `water` first.
- **Bounds:** keep the hero inside `meta.core_bounds_xz`.

## Dropping in the bus
```js
const pts = map.bus_paths.find(p => p.id === 'douglas_to_uptown').points_kerb_lane
                .map(([x, z]) => new THREE.Vector3(x, -0.15, z));
const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
// then use updateBus(dt, speed) from bus PLACEMENT_NOTE.md. Its curve.getPointAt / lookAt logic works unchanged.
```
- The bus origin is the front-axle line on the ground and its forward is +Z, so `bus.lookAt(ahead)` along the curve is correct. Put the bus at y = -0.15.
- Stops along the path are in `bus_stops`. For a short game ride, it's fine to speed up time between Pandora and Uptown (about 3 km).
- The map only has blockout buildings inside the core. North of Discovery St, the corridor has roads only, so add fog, low-detail filler blocks or a cutscene for the middle of the ride.

## What is real and what is estimated
**Real (OSM):**
- Street centrelines, names and types.
- Building footprint shapes.
- 157 building heights from OSM height tags.
- Coastline and water edge, park and grass outlines.
- Bus stop positions and their routes (from OSM route relations).
- Bus route geometry, landmark positions, and the origin.

**Estimated:**
- **Building heights:** 275 come from `building:levels` × 3.5 m. 548 use a default by building type (mostly 3 storeys, 10.5 m) and are hatched on the top-down map. Height and levels tags together cover 432 of 980 buildings and parts.
- **Road widths:** 1 is from an OSM width tag. 187 come from the positions of mapped sidewalk lines, assuming the mapped sidewalk line sits 1.25 m from the kerb. 88 come from lanes × 3.3 m (+2.4 m per tagged parking lane). 327 use a default by road type. The `width_source` field says which. Douglas, Government and Fisgard near Chinatown mostly use the sidewalk method.
- **Sidewalk widths:** not mapped as areas. The sidewalks are simply all paved land between the road edge and the building faces.
- **Design choices, not survey data:** kerb height 0.15 m, water level, flat terrain, the hero home spawn, and the kerb-lane bus offset.
- **Fan Tan Alley:** measured between OSM footprints, it is 1.59 m at its narrowest (1.82 m median, 2.24 m widest; GLB raycast agrees). Wikipedia gives under 0.9 m (3 ft) at the narrowest point. The OSM footprints are approximate, so the real alley is tighter than the blockout. Model the alley as a detailed asset, with the pinch at about 0.9 m.
- **Not included:** floating docks and piers (except where mapped as land), street furniture, trees, rooftop detail, underground parking ramps, and parking-lot aisles (these stay at sidewalk level).

## Checks run (see verify_gltfloader.txt)
- three.js GLTFLoader in Node loads both GLBs. All six category nodes are present. 49,553 triangles.
- A downward raycast at each core spawn hits `sidewalks` at y = 0.000 with an upward normal. The gate's road centre and the bus path start hit `roads` at -0.150, and the Inner Harbour hits `water` at -0.900.
- **Fisgard St at the gate:** the road is 12.8 m kerb to kerb and 20.5 m building face to building face, which leaves about 3.5 to 4 m of sidewalk each side. That is plausible for Chinatown.
- **Distances:**
  - Gate to Empress: 835 m.
  - Gate to City Hall: 196 m.
  - Gate to Legislature: 1,129 m.
  - Gate to Uptown: 2,933 m.
  - Projected distances match geodesic distances to under 0.01%.
- Fan Tan Alley: see above.
