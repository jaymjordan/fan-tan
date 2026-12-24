# Rigged NPCs: loading note for the coding agent

There are 22 rigged GLBs on the hero's skeleton: 65 Mixamo bones with the same names and order as `hero_animated.glb`. Each file has one SkinnedMesh named after the character (about 30,000 triangles), and the root node is `Armature`. The story bus driver reuses `denise_okada.glb`.

| NPC | File | Size | Height | Hips | Clips |
|---|---|---|---|---|---|
| Amy, voice teacher | `amy.glb` | 4.85 MB | 1.66 m | 0.859 m | `idle`, `walk`, `wave` |
| Jules, Claremont | `jules.glb` | 6.04 MB | 1.62 m | 0.839 m | `idle`, `walk`, `wave` |
| Mr. Alvarez, Claremont | `alvarez.glb` | 4.71 MB | 1.78 m | 0.922 m | `idle`, `walk`, `read` |
| Ren, PACE | `ren.glb` | 4.07 MB | 1.72 m | 0.890 m | `idle`, `walk`, `wave` |
| Sam, PACE | `sam.glb` | 5.73 MB | 1.68 m | 0.870 m | `idle`, `walk`, `wave` |
| Rowan, Inner Harbour | `rowan.glb` | 5.11 MB | 1.70 m | 0.880 m | `idle`, `walk`, `wave` |
| Ms. Pell, ballet | `pell.glb` | 4.77 MB | 1.66 m | 0.859 m | `idle`, `walk`, `wave` |
| Clerk, Store St. Thrift | `clerk.glb` | 5.63 MB | 1.60 m | 0.828 m | `idle`, `walk`, `idle_counter` |
| Denise Okada, bus driver | `denise_okada.glb` | 8.0 MB | 1.65 m | 0.854 m | `idle` 2 s, `walk` 1.03 s, `sit_drive` 2 s |
| Arjun Gill, food court | `arjun_gill.glb` | 8.1 MB | 1.75 m | 0.906 m | `idle`, `walk`, `idle_counter` 3 s |
| Owen Blake, security | `owen_blake.glb` | 7.6 MB | 1.80 m | 0.932 m | `idle`, `walk`, `idle_patrol` 4 s |
| June Lau, bakery | `june_lau.glb` | 9.2 MB | 1.55 m | 0.802 m | `idle`, `walk`, `idle_counter` 3 s |
| Walter Leung, tai chi | `walter_leung.glb` | 8.7 MB | 1.80 m | 0.932 m | `idle`, `walk`, `tai_chi` 6 s |
| Noor Haddad, busker | `noor_haddad.glb` | 10.1 MB | 1.66 m | 0.859 m | `idle`, `walk`, `busk_play` 4 s |
| Hana Kim, barista | `hana_kim.glb` | 8.1 MB | 1.57 m | 0.813 m | `idle`, `walk`, `idle_counter` 3 s |
| Leo Martins, musician | `leo_martins.glb` | 9.0 MB | 1.80 m | 0.932 m | `idle`, `walk`, `play_guitar` 4 s |
| Ruth Calder, bookshop | `ruth_calder.glb` | 9.3 MB | 1.65 m | 0.854 m | `idle`, `walk`, `read` 4 s |
| Sofia Reyes, classmate | `sofia_reyes.glb` | 9.8 MB | 1.63 m | 0.844 m | `idle`, `walk`, `wave` 2 s |
| Jamal Wright, dog walker | `jamal_wright.glb` | 8.4 MB | 1.88 m | 0.973 m | `idle`, `walk`, `idle_leash` 3 s |
| Keira Joseph, ferry skipper | `keira_joseph.glb` | 8.6 MB | 1.70 m | 0.880 m | `idle`, `walk`, `wave` 2 s |
| Delilah, hero's mother | `delilah.glb` | 3.8 MB | 1.66 m | 0.859 m | `idle` 2 s, `walk` 1.03 s, `wave` 2 s |
| Jay | `jay.glb` | 3.5 MB | 1.78 m | 0.922 m | `idle` 2 s, `walk` 1.03 s, `wave` 2 s |

`idle` is 2 s and `walk` is 1.03 s on every NPC. Every clip loops: it starts at t = 0 and ends on its first pose.

## Facts (verified with three.js GLTFLoader in Node; see `verify_all.txt`)
- Units are metres, feet at y = 0, faces +Z. Same conventions as the hero.
- At most 4 weights per vertex, all summing to 1.
- Material: `MeshStandardMaterial` with embedded `map` (sRGB), `normalMap`, and metal/roughness (G = roughness, B = metal). `flipY` is already false. Delilah and Jay ship with 1024 maps.
- Bone names: three.js strips the colon, so `mixamorig:Hips` becomes `mixamorigHips`.
- The `Armature` node carries `userData.hips_height_m` (this NPC's hip height) and `userData.hero_hips_height_m` (0.828). The hero file has no tag, so use 0.828 for her.

## Load and play
```js
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

const gltf = await new GLTFLoader().loadAsync('/models/npc/owen_blake.glb');
const npc = SkeletonUtils.clone(gltf.scene);
npc.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; } });
scene.add(npc);
const mixer = new THREE.AnimationMixer(npc);
const clips = Object.fromEntries(gltf.animations.map((c) => [c.name, c]));
let current = mixer.clipAction(clips.idle); current.play();
function play(name, fade = 0.3) {
  const next = mixer.clipAction(clips[name]); if (next === current) return;
  next.reset().fadeIn(fade).play(); current.fadeOut(fade); current = next;
}
// every frame: mixer.update(delta)
```

## Sharing clips between characters (the hips fix)
Each file's own clips are correct for that character, so play them as they are. To play a clip from a **different** file (the hero's walk on Owen, Owen's `idle_patrol` on Leo, a new Mixamo clip), run it through `retargetClip` first. Exported clips hold a position and a scale track for every bone. Those carry the source character's bone lengths and hip height, so played raw they stretch the limbs and sink or lift the character. The helper keeps the rotations, keeps the hips position scaled by the ratio of hip heights, and drops the other position and scale tracks:
```js
function hipsHeight(root, fallback = 0.828) {          // 0.828 = hero, which has no userData tag
  let h = null; root.traverse((o) => { if (o.userData && o.userData.hips_height_m) h = o.userData.hips_height_m; });
  return h ?? fallback;
}
function retargetClip(clip, sourceRoot, targetRoot) {
  const k = hipsHeight(targetRoot) / hipsHeight(sourceRoot);
  const c = clip.clone();
  c.tracks = c.tracks
    .filter((t) => t.name.endsWith('.quaternion') || t.name.endsWith('mixamorigHips.position'))
    .map((t) => {
      if (!t.name.endsWith('mixamorigHips.position')) return t;
      const v = t.values.slice(); for (let i = 0; i < v.length; i++) v[i] *= k;
      return new THREE.VectorKeyframeTrack(t.name, t.times, v);
    });
  return c;
}
// e.g. mixer.clipAction(retargetClip(heroGltf.animations.find(a => a.name === 'walk'), heroGltf.scene, owenGltf.scene)).play();
```
Checked in Node across the hero walk on all 12 NPCs, plus Denise's idle on the other 11. Played raw, the hero's walk sinks the taller NPCs by up to 4.2 cm (Jamal). With `retargetClip`, the lowest point stays within 0.6 cm of the floor for 10 of the 12. Hana and Sofia sit 1.4 to 2.6 cm low, but they also sit 1.8 to 1.9 cm low in their own walk, because their shoe soles reach slightly below the ankle line. If that shows, raise those two by 2 cm.

## Placing the role poses (positions in model space: x, y up, z forward, from the character's root)
- **Denise `sit_drive`:** hip joints 0.50 m above the floor, seat surface about 0.44 m. Hands on the wheel at 0.77 m high, 0.37 m forward, ±0.21 m. Feet about 0.37 m forward.
- **Arjun, June and Hana `idle_counter`:** worktop 0.95 m high, near edge 0.36 m in front of the root, hands ±0.25 m. On short June (1.55 m) and Hana (1.57 m) it reads as a forward reach more than a lean.
- **Owen `idle_patrol`:** hands clasped behind his back, with a slow head scan of ±25 degrees.
- **Walter `tai_chi`:** a 6 s loop of the opening form. The hands rise to shoulder height and sink while the stance lowers, and the feet stay planted.
- **Noor `busk_play` and Leo `play_guitar`:** strumming hand over the sound hole, fretting hand out to the character's left. Noor's is bouncy with a head bob; Leo's is slow, head down.
- **Ruth `read`:** a book held in both hands at chest height, head down. The right hand turns a page at about 55 to 80% of the loop.
- **Amy, Jules, Ren, Sam, Rowan, Ms. Pell, Sofia and Keira `wave`:** right hand raised above the head, three waves in 2 s, left arm relaxed.
- **Mr. Alvarez `read`:** book held at chest height, same family of pose as Ruth.
- **Clerk `idle_counter`:** worktop reach, same family of pose as Arjun, June and Hana.
- **Jamal `idle_leash`:** right hand low and forward holding leashes, two small tugs per loop, head turned down toward the dogs.

## Props to add as separate objects
No reference image held a prop, so every body mesh is clean and nothing was cut out.

| Prop | Character | Parent bone | Rest position (x, y, z) |
|---|---|---|---|
| Acoustic guitar | Noor | `mixamorigSpine` | body centre about (-0.04, 1.01, 0.11), neck toward (0.40, 1.07, 0.22) |
| Acoustic guitar | Leo | `mixamorigSpine` | body centre about (-0.04, 1.08, 0.14), neck toward (0.40, 1.18, 0.25) |
| Book | Ruth | `mixamorigLeftHand` | centre about (0.00, 1.03, 0.34) |
| Leashes (and the dogs) | Jamal | `mixamorigRightHand` | hand at about (-0.20, 0.99, 0.31) |
| Bus seat and wheel | Denise | world | see `sit_drive` above |
| Counter | Arjun, June, Hana | world | see `idle_counter` above |

The guitar positions are taken from the hand targets, so nudge each guitar until it rests against the belly. To attach a prop, add it with `bone.attach(prop)` while the clip is on its first frame.

## Do not
- Do not reassign the materials, set `flipY = true`, or rescale the models (they are at real height).
- Do not call `action.stop()` to switch clips, because it snaps the mesh to the A-pose. Crossfade instead.
- Do not play another file's clip raw. Use `retargetClip`.

## Known flaws
- The texture is projected from the front reference and an AI-generated back view. The sides of the head and the inner arms and legs are smeared, and back details are guessed (Sofia's ponytail is missing at the back, and Denise's hair is darker behind). Fine at gameplay distance, weak in close-ups.
- Hands are rough blobs from Hunyuan3D, so don't rely on finger poses.
- The aprons (Arjun, June, Hana) are part of the body mesh, weighted to the pelvis: 100% at the waist, easing to 55% at the hem. The fronts of the thighs stretch a little at full stride.
- Sofia's backpack is part of her mesh and follows her spine.
- Most shoes had a floor slab or web between them that was cut away, so a few have small stubs on the inner edge and open soles (only visible from below).
- The role poses are hand-keyed and simple. Hands may float or sink if a counter, wheel or prop doesn't match the numbers above.

Pipeline for rebuilding or adding NPCs: `pipeline/PIPELINE.md` and `pipeline/run_npc.sh`.
