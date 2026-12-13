"""Optional staging objects for concept stills. Coordinates are in metres."""

import math

import bpy
from mathutils import Vector


def stage(geo, design, parts, finish, box):
    floor = geo["y"]
    room = [p for p in parts if p["room"] == geo["id"]]
    kind = design["type"]
    if not room:
        return

    def cylinder(x, y, z, r, h, color, metal=False):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=40, radius=r, depth=h, location=(x, y, z + h / 2)
        )
        obj = bpy.context.object
        obj.name = "Styling"
        bevel = obj.modifiers.new("Edge", "BEVEL")
        bevel.width = min(0.004, h * 0.15, r * 0.1)
        bevel.segments = 3
        mat = finish(color, "metal" if metal else "ceramic")
        if metal:
            mat.node_tree.nodes["Principled BSDF"].inputs[
                "Metallic"
            ].default_value = 0.72
        obj.data.materials.append(mat)
        return obj

    def block(x, y, z, w, d, h, color, style="fabric"):
        box(
            {
                "x0": x - w / 2,
                "x1": x + w / 2,
                "z0": -y - d / 2,
                "z1": -y + d / 2,
                "y0": z,
                "h": h,
            },
            color,
            style,
        )

    def center(p):
        return (p["x0"] + p["x1"]) / 2, -(p["z0"] + p["z1"]) / 2

    def greenery(x, y, z):
        cylinder(x, y, z, 0.069, 0.145, 0xC08051)
        cylinder(x, y, z + 0.143, 0.061, 0.004, 0x302419)
        for i in range(15):
            a = i * 2.4
            direction = Vector(
                (math.cos(a), math.sin(a), 0.25 + (i % 5) * 0.48)
            ).normalized()
            bpy.ops.mesh.primitive_uv_sphere_add(
                segments=16,
                ring_count=10,
                location=Vector((x, y, z + 0.15)) + direction * 0.11,
            )
            leaf = bpy.context.object
            leaf.name = "Leaf"
            leaf.scale = (0.041, 0.009, 0.132)
            leaf.rotation_euler = direction.to_track_quat("Z", "Y").to_euler()
            leaf.data.materials.append(
                finish([0x426536, 0x678340, 0x305641][i % 3], "leaf")
            )

    for p in room:
        w, d = p["x1"] - p["x0"], p["z1"] - p["z0"]
        x, y = center(p)
        top = p["y0"] + p["h"]
        if p["kind"] == "table" and max(w, d) > 0.7:
            greenery(x + w * 0.32 if w > d else x, y + d * 0.32 if w <= d else y, top)
            if kind == "dining":
                for sign in [-1, 1]:
                    a, b = x + sign * w * 0.24, y
                    cylinder(a, b, top, 0.136, 0.012, 0xEEE6CF)
                    cylinder(a, b, top + 0.012, 0.097, 0.025, 0x9DAFA1)
        if p.get("piece") == "counter" and p["color"] == 0x494844:
            for j in range(3):
                a = x + (j - 1) * 0.16 if w > d else x
                b = y + (j - 1) * 0.16 if d >= w else y
                h = 0.15 + j * 0.045
                cylinder(a, b, top, 0.064, h, 0xE7DEC7)
                cylinder(a, b, top + h, 0.067, 0.017, 0x875132)
            greenery(x + w * 0.35 if w > d else x, y + d * 0.35 if w <= d else y, top)
        if (
            p["kind"] == "sofa"
            and p.get("piece") == "sofa"
            and abs(p["h"] - 0.19) < 0.001
        ):
            dx, dy = {"N": (0, -1), "S": (0, 1), "E": (-1, 0), "W": (1, 0)}[p["side"]]
            x, y = x + dx * 0.97, y + dy * 0.97
            rw, rd = (2.14, 2.58) if dx else (2.58, 2.14)
            from interiors import inside

            if all(
                inside((x + i * rw / 2, y + j * rd / 2), geo["poly"])
                for i in (-1, 1)
                for j in (-1, 1)
            ):
                for inset, color in [
                    (0, 0xCDAD86),
                    (0.058, 0x845640),
                    (0.073, 0xE4D4B8),
                    (0.12, 0xBA966A),
                    (0.13, 0xD8C5A6),
                ]:
                    block(
                        x,
                        y,
                        floor + 0.006 + inset * 0.055,
                        rw - 2 * inset,
                        rd - 2 * inset,
                        0.009,
                        color,
                    )
        if p["kind"] == "bed":
            block(x, y, floor, w * 0.89, d * 0.89, 0.08, 0x493626, "cabinet")
    light = design["light"]
    x, y = light["x"], -light["z"]
    ceiling = floor + geo["ceil"]
    if kind in ("living", "dining") and geo["ceil"] > 2.55:
        cylinder(x, y, ceiling - 0.04, 0.11, 0.04, 0x473524, True)
        cylinder(x, y, ceiling - 0.36, 0.008, 0.34, 0x332A20)
        cylinder(x, y, ceiling - 0.44, 0.34, 0.095, 0xB98B47, True)
        glow = cylinder(x, y, ceiling - 0.46, 0.32, 0.024, 0xFFEDD4)
        shader = glow.data.materials[0].node_tree.nodes["Principled BSDF"]
        shader.inputs["Emission Color"].default_value = (1, 0.75, 0.51, 1)
        shader.inputs["Emission Strength"].default_value = 4
    accent = design["accent"]
    if accent and kind in ("bedroom", "living"):
        x, y = center(accent)
        dx, dy = {"N": (0, -1), "S": (0, 1), "E": (-1, 0), "W": (1, 0)}[accent["side"]]
        for offset in (-0.36, 0.36):
            for distance, width, height, color in [
                (0.032, 0.63, 0.79, 0x392B21),
                (0.049, 0.59, 0.75, 0xF5E8CC),
                (0.056, 0.48, 0.63, 0x9EAF9B if offset < 0 else 0xD99563),
            ]:
                block(
                    x + dx * distance + dy * offset,
                    y + dy * distance + dx * offset,
                    floor + 1.69 - height / 2,
                    0.016 if dx else width,
                    0.016 if dy else width,
                    height,
                    color,
                    "plaster",
                )
            disk = cylinder(
                x + dx * 0.068 + dy * offset,
                y + dy * 0.068 + dx * offset,
                floor + 1.75,
                0.158,
                0.006,
                0xEAC788 if offset < 0 else 0x874633,
            )
            disk.rotation_euler = Vector((dx, dy, 0)).to_track_quat("Z", "Y").to_euler()


def joinery(data, box):
    """Trim both sides of orthogonal openings, preserving the modelled clear width."""
    levels = {r["level"]: r["y"] for r in data["rooms"]}
    for wall in data.get("walls", []):
        x, y = wall["start"]
        a, b = wall["end"]
        if (x != a and y != b) or wall["level"] not in levels:
            continue
        length = math.hypot(a - x, b - y)
        if not length:
            continue
        u, v = (a - x) / length, (b - y) / length

        def part(t, s, z, width, depth, h, color, style="cabinet", x=x, y=y, u=u, v=v):
            cx = x / 1000 + u * t - v * s
            cy = y / 1000 + v * t + u * s
            w, d = (width, depth) if u else (depth, width)
            box(
                {
                    "x0": cx - w / 2,
                    "x1": cx + w / 2,
                    "z0": -cy - d / 2,
                    "z1": -cy + d / 2,
                    "y0": z,
                    "h": h,
                },
                color,
                style,
            )

        for op in data["openings"]:
            if op["wall"] != wall["id"] or op["kind"] not in ("window", "door"):
                continue
            pos = (
                op["offset"] * (length if op.get("offsetMode") == "ratio" else 1) / 1000
            )
            w, h = op["width"] / 1000, op["height"] / 1000
            base = levels[wall["level"]] + op.get("sill", 0) / 1000
            for sign in [-1, 1]:
                face = sign * (wall["thickness"] / 2000 + 0.012)
                if op["kind"] == "door":
                    for t in [pos - 0.028, pos + w + 0.028]:
                        part(t, face, base, 0.056, 0.03, h, 0x71482F)
                    part(pos + w / 2, face, base + h, w + 0.112, 0.03, 0.056, 0x71482F)
                    part(
                        pos + w - 0.09, face, base + 0.96, 0.05, 0.082, 0.135, 0x473326
                    )
                    part(
                        pos + w - 0.14,
                        face + sign * 0.046,
                        base + 1.03,
                        0.15,
                        0.026,
                        0.022,
                        0xE2BC77,
                    )
                elif w > 1.5 and op.get("sill", 0) >= 1100:
                    part(
                        pos + w / 2, face, base - 0.03, w + 0.09, 0.09, 0.032, 0xB89069
                    )
                    part(
                        pos + w / 2,
                        face + sign * 0.045,
                        base + h + 0.108,
                        w + 0.24,
                        0.03,
                        0.026,
                        0x563B27,
                    )
                    for edge in (pos, pos + w - 0.21):
                        for i in range(7):
                            part(
                                edge + i * 0.035,
                                face + sign * (0.05 + 0.024 * (i % 2)),
                                base + 0.01,
                                0.051,
                                0.048,
                                h + 0.1,
                                0xE9DDC6,
                                "fabric",
                            )
