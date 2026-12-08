"""Render a SketchForge GLB to a photoreal still with Blender Cycles, headless.

    blender -b -P .claude/skills/blender-render/scripts/render_glb.py -- house.glb out.png [--samples 128] [--size 1600x1000] [--view three_quarter|top|front]

Or without a Blender install, using the `bpy` wheel from PyPI (needs the Python version that wheel targets):
    uv run --no-project --python 3.11 --with bpy python .claude/skills/blender-render/scripts/render_glb.py house.glb out.png

The GLB comes from the studio (Style & export → 3D model · GLB) or from `buildScene` + GLTFExporter. It is in metres,
Y-up; the glTF importer converts to Blender's Z-up.
"""

from __future__ import annotations

import argparse
import math
import sys

import bpy
from mathutils import Vector


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    ap.add_argument("glb")
    ap.add_argument("out")
    ap.add_argument("--samples", type=int, default=128)
    ap.add_argument("--size", default="1600x1000")
    ap.add_argument("--view", choices=["three_quarter", "top", "front"], default="three_quarter")
    return ap.parse_args(argv)


def scene_bounds(objs) -> tuple[Vector, Vector]:
    lo = Vector((math.inf,) * 3)
    hi = Vector((-math.inf,) * 3)
    for o in objs:
        for corner in o.bound_box:
            p = o.matrix_world @ Vector(corner)
            lo = Vector(map(min, lo, p))
            hi = Vector(map(max, hi, p))
    return lo, hi


def main() -> None:
    args = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=args.glb)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not meshes:
        sys.exit("no meshes in the GLB")
    lo, hi = scene_bounds(meshes)
    centre = (lo + hi) / 2
    radius = max((hi - lo).length / 2, 1.0)

    # Ground plane a hair below the plinth so contact shadows read.
    bpy.ops.mesh.primitive_plane_add(size=radius * 12, location=(centre.x, centre.y, lo.z - 0.002))
    ground = bpy.context.object
    mat = bpy.data.materials.new("ground")
    mat.use_nodes = True
    mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.32, 0.31, 0.28, 1)
    mat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.95
    ground.data.materials.append(mat)

    # Sun + sky: physically based daylight, no HDRI download needed.
    bpy.ops.object.light_add(type="SUN", rotation=(math.radians(50), 0, math.radians(35)))
    sun = bpy.context.object
    sun.data.energy = 3.0
    sun.data.angle = math.radians(1.5)
    world = bpy.data.worlds.new("sky")
    bpy.context.scene.world = world
    world.use_nodes = True
    sky = world.node_tree.nodes.new("ShaderNodeTexSky")
    world.node_tree.links.new(sky.outputs["Color"], world.node_tree.nodes["Background"].inputs["Color"])
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.35

    # Camera framed on the building.
    direction = {
        "three_quarter": Vector((1.0, -1.0, 0.75)),
        "front": Vector((0.0, -1.0, 0.25)),
        "top": Vector((0.0, -0.001, 1.0)),
    }[args.view].normalized()
    bpy.ops.object.camera_add(location=centre + direction * radius * 3.2)
    cam = bpy.context.object
    cam.data.lens = 35
    cam.rotation_euler = (centre - cam.location).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cam

    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = args.samples
    scene.cycles.use_denoising = True
    w, h = (int(v) for v in args.size.lower().split("x"))
    scene.render.resolution_x, scene.render.resolution_y = w, h
    scene.view_settings.view_transform = "AgX" if "AgX" in [i.identifier for i in scene.view_settings.bl_rna.properties["view_transform"].enum_items] else "Filmic"
    scene.view_settings.exposure = -0.8  # white plaster under a sun + sky clips without this
    scene.render.filepath = args.out
    bpy.ops.render.render(write_still=True)
    print(f"rendered {args.out} ({w}x{h}, {args.samples} samples, view={args.view})")


if __name__ == "__main__":
    main()
