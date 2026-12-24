"""Normalize a character GLB/FBX for Lantern Days (Three.js + Mixamo skeleton).

Usage:
  blender --background --python scripts/normalize_character_glb.py -- \
    --input raw/jay.glb \
    --output public/characters/jay.glb \
    --height 1.78 \
    --anims raw/idle.fbx raw/walk.fbx raw/wave.fbx \
    --max-tex 2048 \
    --draco

What this script does:
  1. Imports the main character (.glb, .gltf, or .fbx) into a clean scene.
  2. Optionally imports extra Mixamo animation files (.fbx/.glb) and attaches
     their actions as named NLA strips on the primary Armature (strip name matches
     each file's stem, e.g. idle.fbx -> "idle").
  3. Uniformly scales the character to the target height in metres (1 unit = 1 m)
     and grounds the lowest mesh vertex precisely at z = 0 in Blender (which
     exports as y = 0 in glTF / Three.js).
  4. Rotates the character so its front faces -Y in Blender (+Z in Three.js) if
     --rotate-z-deg is provided (default 0).
  5. Measures the mixamorig:Hips / mixamorigHips height and stores custom
     properties `hips_height_m` and `hero_hips_height_m = 0.828` on the Armature
     so `src/npcs/retarget.ts` can share clips cleanly across heights.
  6. Caps packed texture dimensions at --max-tex (default 2048) to keep repo
     sizes and mobile GPU memory lean (phones still downscale to 1024 at runtime).
  7. Exports a single binary .glb with custom properties enabled (`export_extras`).
"""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

import bpy  # type: ignore
from mathutils import Vector  # type: ignore

HERO_HIPS_HEIGHT_M = 0.828
HIPS_BONE_CANDIDATES = ("mixamorig:Hips", "mixamorigHips", "Hips", "hips")


def parse_args() -> argparse.Namespace:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []

    parser = argparse.ArgumentParser(
        description="Normalize a character GLB/FBX for Lantern Days."
    )
    parser.add_argument("--input", required=True, help="Input .glb, .gltf, or .fbx file.")
    parser.add_argument("--output", required=True, help="Output .glb path.")
    parser.add_argument(
        "--height",
        type=float,
        required=True,
        help="Target character height in metres (e.g. 1.78).",
    )
    parser.add_argument(
        "--anims",
        nargs="*",
        default=[],
        help="Optional extra Mixamo animation .fbx/.glb files (clip name = file stem).",
    )
    parser.add_argument(
        "--rotate-z-deg",
        type=float,
        default=0.0,
        help="Optional Z rotation in degrees in Blender before grounding (e.g. 180).",
    )
    parser.add_argument(
        "--max-tex",
        type=int,
        default=2048,
        help="Maximum width/height for embedded textures (default: 2048).",
    )
    parser.add_argument(
        "--draco",
        action="store_true",
        help="Enable Draco mesh compression on export.",
    )
    return parser.parse_args(argv)


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def import_file(filepath: str) -> list[bpy.types.Object]:
    before = set(bpy.data.objects)
    ext = Path(filepath).suffix.lower()
    if ext in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=filepath)
    elif ext == ".fbx":
        bpy.ops.import_scene.fbx(filepath=filepath, automatic_bone_orientation=False)
    else:
        raise ValueError(f"Unsupported input format: {ext}")
    return [obj for obj in bpy.data.objects if obj not in before]


def find_armature(objs: list[bpy.types.Object]) -> bpy.types.Object | None:
    for obj in objs:
        if obj.type == "ARMATURE":
            return obj
    return None


def mesh_world_bounds(meshes: list[bpy.types.Object]) -> tuple[Vector, Vector]:
    bpy.context.view_layer.update()
    mins = Vector((float("inf"), float("inf"), float("inf")))
    maxs = Vector((float("-inf"), float("-inf"), float("-inf")))
    depsgraph = bpy.context.evaluated_depsgraph_get()
    for obj in meshes:
        eval_obj = obj.evaluated_get(depsgraph)
        mesh = eval_obj.to_mesh()
        try:
            mat = eval_obj.matrix_world
            for v in mesh.vertices:
                world_v = mat @ v.co
                mins.x = min(mins.x, world_v.x)
                mins.y = min(mins.y, world_v.y)
                mins.z = min(mins.z, world_v.z)
                maxs.x = max(maxs.x, world_v.x)
                maxs.y = max(maxs.y, world_v.y)
                maxs.z = max(maxs.z, world_v.z)
        finally:
            eval_obj.to_mesh_clear()
    return mins, maxs


def attach_extra_animations(
    target_armature: bpy.types.Object, anim_paths: list[str]
) -> None:
    if not target_armature.animation_data:
        target_armature.animation_data_create()

    for anim_path in anim_paths:
        clip_name = Path(anim_path).stem.lower()
        existing_actions = set(bpy.data.actions)
        imported_objs = import_file(anim_path)
        new_actions = [a for a in bpy.data.actions if a not in existing_actions]

        src_action = None
        src_arm = find_armature(imported_objs)
        if src_arm and src_arm.animation_data and src_arm.animation_data.action:
            src_action = src_arm.animation_data.action
        elif new_actions:
            src_action = new_actions[0]

        if src_action is not None:
            action = src_action.copy()
            action.name = clip_name
            action.use_fake_user = True
            track = target_armature.animation_data.nla_tracks.new()
            track.name = clip_name
            start_frame = int(round(action.frame_range[0]))
            strip = track.strips.new(clip_name, start_frame, action)
            strip.name = clip_name
            print(f"[normalize] Attached clip '{clip_name}' ({action.frame_range[0]:.1f}..{action.frame_range[1]:.1f})")
        else:
            print(f"[normalize] WARNING: No action found in {anim_path}")

        for obj in imported_objs:
            bpy.data.objects.remove(obj, do_unlink=True)
        for act in new_actions:
            if act.users == 0:
                bpy.data.actions.remove(act)


def normalize_transform(
    root_objs: list[bpy.types.Object],
    meshes: list[bpy.types.Object],
    target_height: float,
    rotate_z_deg: float,
) -> None:
    import math

    top_level = [obj for obj in root_objs if obj.parent is None]
    rig_root = bpy.data.objects.new("NormalizeRoot", None)
    bpy.context.scene.collection.objects.link(rig_root)
    for obj in top_level:
        obj.parent = rig_root

    if abs(rotate_z_deg) > 1e-4:
        rig_root.rotation_euler[2] = math.radians(rotate_z_deg)
        bpy.context.view_layer.update()

    mins, maxs = mesh_world_bounds(meshes)
    current_height = maxs.z - mins.z
    if current_height <= 1e-5:
        raise RuntimeError(f"Character height looks invalid ({current_height:.6f} m).")

    scale_factor = target_height / current_height
    rig_root.scale = (scale_factor, scale_factor, scale_factor)
    bpy.context.view_layer.update()

    mins, maxs = mesh_world_bounds(meshes)
    centre_x = (mins.x + maxs.x) * 0.5
    centre_y = (mins.y + maxs.y) * 0.5
    rig_root.location = (-centre_x, -centre_y, -mins.z)
    bpy.context.view_layer.update()

    for obj in top_level:
        world_mat = obj.matrix_world.copy()
        obj.parent = None
        obj.matrix_world = world_mat
    bpy.data.objects.remove(rig_root, do_unlink=True)
    bpy.context.view_layer.update()

    bpy.ops.object.select_all(action="DESELECT")
    for obj in top_level:
        obj.select_set(True)
    if top_level:
        bpy.context.view_layer.objects.active = top_level[0]
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def measure_hips_height(armature: bpy.types.Object | None) -> float:
    if armature is None or armature.type != "ARMATURE":
        return HERO_HIPS_HEIGHT_M
    for bone_name in HIPS_BONE_CANDIDATES:
        bone = armature.data.bones.get(bone_name)
        if bone is not None:
            world_head = armature.matrix_world @ bone.head_local
            return round(float(world_head.z), 4)
    return HERO_HIPS_HEIGHT_M


def cap_textures(max_tex: int) -> None:
    if max_tex <= 0:
        return
    for img in bpy.data.images:
        width, height = img.size[0], img.size[1]
        if width <= 0 or height <= 0:
            continue
        longest = max(width, height)
        if longest <= max_tex:
            continue
        scale = max_tex / float(longest)
        new_w = max(1, int(round(width * scale)))
        new_h = max(1, int(round(height * scale)))
        img.scale(new_w, new_h)
        try:
            img.pack()
        except RuntimeError:
            pass
        print(f"[normalize] Resized texture '{img.name}': {width}x{height} -> {new_w}x{new_h}")


def main() -> None:
    args = parse_args()
    input_path = os.path.abspath(args.input)
    output_path = os.path.abspath(args.output)
    os.makedirs(os.path.dirname(output_path), exist_ok=True)

    clear_scene()
    imported = import_file(input_path)
    meshes = [obj for obj in imported if obj.type == "MESH"]
    if not meshes:
        raise RuntimeError(f"No mesh objects found in {input_path}")

    armature = find_armature(imported)
    if armature is not None:
        armature.name = "Armature"
        if args.anims:
            attach_extra_animations(armature, [os.path.abspath(p) for p in args.anims])

    normalize_transform(imported, meshes, args.height, args.rotate_z_deg)
    cap_textures(args.max_tex)

    if armature is not None:
        hips_h = measure_hips_height(armature)
        armature["hips_height_m"] = hips_h
        armature["hero_hips_height_m"] = HERO_HIPS_HEIGHT_M
        print(f"[normalize] Set Armature custom props: hips_height_m={hips_h}, hero_hips_height_m={HERO_HIPS_HEIGHT_M}")

    mins, maxs = mesh_world_bounds(meshes)
    print(f"[normalize] Final height: {maxs.z - mins.z:.3f} m (min_z={mins.z:.4f})")

    export_kwargs = dict(
        filepath=output_path,
        export_format="GLB",
        export_yup=True,
        export_apply=False,
        export_extras=True,
        export_animations=True,
        export_nla_strips=True,
        export_skins=True,
        export_morph=True,
        export_materials="EXPORT",
    )
    if args.draco:
        export_kwargs["export_draco_mesh_compression_enable"] = True
        export_kwargs["export_draco_mesh_compression_level"] = 6

    bpy.ops.export_scene.gltf(**export_kwargs)
    print(f"[normalize] Exported {output_path}")


if __name__ == "__main__":
    main()
