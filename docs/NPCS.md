# Supporting Cast NPCs (`src/npcs/`)

All 23 rigged characters live in `src/npcs/` and load their GLB models from `public/npcs/`. Amy is the voice teacher in Dragon Alley's Voice Studio. Story NPCs (Jules, Mr. Alvarez, Ren, Sam, Rowan, Ms. Pell, the Store St. Thrift clerk, and Denise Okada in the story bus) use the same loader, with Look still going through their `SPOTS`. Delilah stands in the 101-555 Chatham living room and is drawn only while the home interior is active. Jay stands on the Fisgard sidewalk near the opening spawn and has no story role.

## Architecture

- `src/npcs/cast.ts`: Declarative `NPC_CAST` config: `id`, `name`, `role`, `model`, `heightM`, `hipsM`, `defaultClip`, `roleClip`, `yaw`, `anchor` (landmark name + offset + fallback), `patrolOffsets` (optional loop), `prop` / `propBone` / `propRestPos`, `storySpot` / `storySpots` (optional story interaction ids), `interiorRoom`, and `dialogue`.
- `src/npcs/manager.ts`: `NpcManager`:
  - Distance-based loading (loads within `65 m` of hero or camera).
  - Unloads a character after `90 m` and frees the cached GLB once no nearby NPC still needs that file.
  - Updates `AnimationMixer` within `40 m` and skips mixer updates beyond `40 m`.
  - Uses `SkeletonUtils.clone()`, starts loops at random phase offsets, and crossfades clips without calling `stop()`.
  - Turns `mixamorigHead` toward the hero within `5.5 m`.
  - Runs patrol loops for walking NPCs (`jamal_wright`, `owen_blake`).
  - Shows or hides story GLBs from day, flags, home, and the active interior room. Home-interior characters such as Delilah appear only while the player is inside 101-555 Chatham.
  - Exposes `nearestTalkable(...)` and `nextDialogue(...)` for the HUD prompt and dialogue box.
- `src/npcs/props.ts`: Placeholder 3D props (acoustic guitars, open book, dog leash, and `0.95 m` counters).
- `src/npcs/retarget.ts`: `retargetClip(clip, sourceRoot, targetRoot)` for sharing Mixamo clips across characters with different hip heights.

## Moving an NPC

Edit the matching entry in `NPC_CAST` inside `src/npcs/cast.ts`:
- Set `anchor.landmark` to a landmark name from `public/map/map_data.json` (e.g. `"Market Square"`, `"Uptown (mall)"`, `"Centennial Square"`), and adjust `anchor.offset: [dx, dy, dz]` in metres (`+X` east, `+Y` up, `-Z` north).
- Update `anchor.fallbackPos` to the absolute `[x, y, z]` coordinates used when `map_data.json` is not loaded.
- Update `yaw` (radians, `0` faces `+Z` south) and `patrolOffsets` (relative `[dx, dz]` waypoints) if the NPC walks a loop.

## Adding a New NPC

1. Export the rigged Mixamo-skeleton GLB (`1 unit = 1 m`, feet at `y = 0`, facing `+Z`, with `idle`, `walk`, and a role clip) into `public/npcs/<id>.glb`.
2. Add a new entry to `NPC_CAST` in `src/npcs/cast.ts` with `id`, `name`, `role`, `model: "/npcs/<id>.glb"`, `heightM`, `hipsM`, `defaultClip`, `roleClip`, `anchor`, and 2 to 4 `dialogue` lines.
3. If the NPC needs a held prop, set `prop`, `propBone` (e.g. `mixamorigSpine`, `mixamorigLeftHand`, `mixamorigRightHand`), and `propRestPos` matching frame 0 of their role clip.
