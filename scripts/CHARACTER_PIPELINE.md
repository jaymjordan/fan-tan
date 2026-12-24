# Lantern Days Character Pipeline

This guide explains how to build and normalize the 7 Family & Friends character GLBs without waiting on Grok. Every character shares the same 65-bone Mixamo skeleton and PBR look as the existing 21 Victoria NPCs in `public/npcs/LOADING_NOTE.md`.

## Target Filenames

Place finished files in `public/characters/` and flip `hasDedicatedGlb: true` for that person in `src/content/characters.ts`:

| Person | File | Target Height |
| --- | --- | --- |
| Delilah | `public/characters/delilah.glb` | 1.60 m |
| Jay | `public/characters/jay.glb` | 1.78 m |
| Scott | `public/characters/scott.glb` | 1.80 m |
| Paula | `public/characters/paula.glb` | 1.65 m |
| Duane | `public/characters/duane.glb` | 1.88 m |
| Sharon | `public/characters/sharon.glb` | 1.70 m |
| Jupiter | `public/characters/jupiter.glb` | 1.70 m |

## 4-Step Workflow

### 1. Generate a Clean A-Pose Turnaround Sheet
Create a single 16:9 side-by-side front + back orthographic A-pose sheet on a solid light-grey background (`#e5e5e5`):
- Realistic human proportions matching `public/npcs/npc_lineup_to_scale.png`.
- Arms angled roughly 25 degrees out from the torso with a clear gap between hands and thighs.
- Feet hip-width apart with no floor slab or cast shadow.
- No real modern business logos, trademarks, or text on clothing.

### 2. Convert Turnaround to a 3D `.glb` Mesh
Upload the turnaround image to **Tripo3D**, **Meshy**, **Rodin (Hyper3D)**, or **Hunyuan3D** to generate a ~30k-triangle PBR `.glb` (or `.fbx`).
- Avoid baking props, backpacks, or hats unless they are part of the permanent silhouette.

### 3. Auto-Rig and Export Clips in Mixamo
Upload the static mesh to **Mixamo**, place the chin, wrist, elbow, knee, and groin markers, and download:
- T/A-pose rigged mesh (`.fbx`, with skin)
- `idle.fbx` (Without Skin, In Place)
- `walk.fbx` (Without Skin, In Place)
- `wave.fbx` (Without Skin, In Place)

### 4. Normalize With Blender
Run `scripts/normalize_character_glb.py` headless in Blender 3.6+ or 4.x:

```bash
blender --background --python scripts/normalize_character_glb.py -- \
  --input raw/jay.fbx \
  --output public/characters/jay.glb \
  --height 1.78 \
  --anims raw/idle.fbx raw/walk.fbx raw/wave.fbx \
  --max-tex 2048 \
  --draco
```

Options:
- `--rotate-z-deg 180`: use if the imported model faces backwards in Three.js (`+Z` is forward in Three.js).
- `--max-tex 2048`: caps source textures before export.
- `--draco`: enables Draco mesh compression (typically 60 to 80% smaller `.glb` files).

The script grounds feet at `y = 0`, scales uniformly to the exact height in metres, and writes `hips_height_m` and `hero_hips_height_m = 0.828` on the `Armature` node so `src/npcs/retarget.ts` shares clips cleanly across heights.

## Phone Memory Safety
All `/characters/*.glb` URLs are matched by `isCharacterAssetUrl()` in `src/world/memory.ts`. On iPhones and small touch phones:
- Graphics stay locked on Low.
- Character textures are automatically downscaled to `1024x1024` at runtime.
- Remote players unload beyond 90 metres and unique remote character GLBs are capped at 6 at a time.

Always verify a newly added character on a real iPhone in addition to desktop and phone-sized viewport tests.
