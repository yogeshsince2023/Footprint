"""Run in a dedicated bpy subprocess so an open Blender document is never modified."""

import hashlib
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector


def main():
    source, folder, lat, north, hour, day, samples, exchange = sys.argv[1:9]
    interior = sys.argv[9] if len(sys.argv) > 9 else ""
    out = Path(folder)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=source)
    scene = bpy.context.scene
    meshes = [o for o in scene.objects if o.type == "MESH"]
    corners = [o.matrix_world @ Vector(v) for o in meshes for v in o.bound_box]
    low = Vector([min(p[i] for p in corners) for i in range(3)])
    high = Vector([max(p[i] for p in corners) for i in range(3)])
    centre = (low + high) / 2
    radius = max(1, (high - low).length / 2)
    cameras = []
    if interior:
        from interiors import furnish

        cameras = furnish(interior)
        (out / "interior.sha256").write_text(
            hashlib.sha256(Path(interior).read_bytes()).hexdigest(), encoding="ascii"
        )
    if int(exchange):
        bpy.ops.export_scene.fbx(filepath=str(out / "house.fbx"), bake_anim=False)
        bpy.ops.wm.usd_export(filepath=str(out / "house.usdc"), export_animation=False)
    bpy.ops.mesh.primitive_plane_add(
        size=radius * 100, location=(centre.x, centre.y, low.z - 0.002)
    )
    ground = bpy.context.object
    mat = bpy.data.materials.new("Sandstone")
    mat.diffuse_color = (0.36, 0.34, 0.29, 1)
    ground.data.materials.append(mat)
    p, a, h = map(math.radians, (float(lat), float(north), 15 * (float(hour) - 12)))
    d = math.radians(23.44) * math.sin(2 * math.pi * (284 + int(day)) / 365)
    n = math.cos(p) * math.sin(d) - math.sin(p) * math.cos(d) * math.cos(h)
    e = -math.cos(d) * math.sin(h)
    up = math.sin(p) * math.sin(d) + math.cos(p) * math.cos(d) * math.cos(h)
    ray = Vector(
        (math.sin(a) * n + math.cos(a) * e, math.cos(a) * n - math.sin(a) * e, up)
    )
    bpy.ops.object.light_add(type="SUN")
    sun = bpy.context.object
    sun.rotation_euler = (-ray).to_track_quat("-Z", "Y").to_euler()
    sun.data.energy = 4 if up > 0 else 0
    sun.data.angle = math.radians(1)
    scene.world = bpy.data.worlds.new("Ambient sky")
    scene.world.color = (0.22, 0.27, 0.34)
    bpy.ops.object.empty_add(location=centre)
    pivot = bpy.context.object
    pivot.name = "Turntable"
    bpy.ops.object.camera_add()
    cam = bpy.context.object
    cam.parent = pivot
    cam.location = Vector((1, -1, 0.75)).normalized() * radius * 3.65
    cam.rotation_euler = (-cam.location).to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = 35
    scene.camera = cam
    scene.frame_start, scene.frame_end = 1, 240
    scene.render.fps = 24
    pivot.driver_add("rotation_euler", 2).driver.expression = "(frame-1)*2*pi/240"
    scene.frame_set(1)
    scene.render.engine = "CYCLES"
    if "--gpu" in sys.argv[10:]:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        try:
            prefs.compute_device_type = "OPTIX"
        except (ValueError, TypeError) as exc:
            raise RuntimeError(
                "OptiX unavailable. Omit --gpu to render on CPU."
            ) from exc
        prefs.refresh_devices()
        for device in prefs.devices:
            device.use = device.type == "OPTIX"
        if any(d.use for d in prefs.devices):
            scene.cycles.device = "GPU"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.cycles.samples = int(samples)
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = 1120, 700
    scene.render.resolution_percentage = 150 if "--large" in sys.argv[10:] else 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = str(out / "view.png")
    bpy.ops.render.render(write_still=True)
    import json

    (out / "views.json").write_text(
        json.dumps(
            {f"room-{i}.png": c.name for i, c in enumerate(cameras, 1)}, indent=2
        ),
        encoding="utf8",
    )
    for i, room_camera in enumerate(cameras, 1):
        scene.camera = room_camera
        scene.render.filepath = str(out / f"room-{i}.png")
        bpy.ops.render.render(write_still=True)
    scene.camera = cam
    scene.render.filepath = "//turntable/"
    bpy.ops.wm.save_as_mainfile(filepath=str(out / "house.blend"))


if __name__ == "__main__":
    main()
