from __future__ import annotations

import math
import uuid
from typing import Any

import numpy as np
from scipy.optimize import linear_sum_assignment
from shapely.geometry import LineString, Point
from shapely.ops import polygonize, unary_union
from sketchforge_schema.models import (
    Conventions,
    Dimension,
    HouseModel,
    Level,
    Meta,
    Opening,
    Roof,
    Room,
    Wall,
)

from .cv_extract import CVGraph
from .dim_parser import parse_dimension

_VALID_ROOM_TYPES = {
    "bedroom", "kitchen", "living", "dining", "toilet", "bath", "wc",
    "puja", "store", "utility", "passage", "lobby", "balcony", "sitout",
    "porch", "parking", "staircase", "duct", "study", "shop", "unknown",
}

_ROOM_DEFAULT_DOOR_WIDTH = {
    "toilet": 750.0,
    "bath": 750.0,
    "wc": 750.0,
    "kitchen": 900.0,
    "bedroom": 900.0,
    "living": 1050.0,
}


def _snap_endpoints_and_t_junctions(
    segments: list[tuple[tuple[float, float], tuple[float, float]]],
    snap_tol_px: float = 24.0,
) -> list[tuple[tuple[float, float], tuple[float, float]]]:
    """F1: Snap close corners, then extend near-touching ends 4 px past target segments so unary_union nodes exactly."""
    corner_tol = min(8.0, snap_tol_px * 0.35)
    nodes: list[list[float]] = []

    def snap_pt(pt: tuple[float, float]) -> tuple[float, float]:
        for nd in nodes:
            if math.hypot(pt[0] - nd[0], pt[1] - nd[1]) <= corner_tol:
                return (nd[0], nd[1])
        nodes.append([pt[0], pt[1]])
        return pt

    pts_snapped = [(snap_pt(s), snap_pt(e)) for s, e in segments]

    out: list[tuple[tuple[float, float], tuple[float, float]]] = []
    for i, (s, e) in enumerate(pts_snapped):
        dx = e[0] - s[0]
        dy = e[1] - s[1]
        ln = math.hypot(dx, dy)
        if ln < 5.0:
            continue
        ux, uy = dx / ln, dy / ln
        ns, ne = s, e

        best_s_d = snap_tol_px
        best_e_d = snap_tol_px
        for j, (os, oe) in enumerate(pts_snapped):
            if i == j:
                continue
            odx, ody = oe[0] - os[0], oe[1] - os[1]
            ol2 = odx * odx + ody * ody
            if ol2 < 1e-3:
                continue
            ts = ((s[0] - os[0]) * odx + (s[1] - os[1]) * ody) / ol2
            if -0.08 <= ts <= 1.08:
                proj = (os[0] + ts * odx, os[1] + ts * ody)
                d = math.hypot(s[0] - proj[0], s[1] - proj[1])
                if d <= best_s_d:
                    best_s_d = d
                    ns = (proj[0] - ux * 4.0, proj[1] - uy * 4.0)
            te = ((e[0] - os[0]) * odx + (e[1] - os[1]) * ody) / ol2
            if -0.08 <= te <= 1.08:
                proj = (os[0] + te * odx, os[1] + te * ody)
                d = math.hypot(e[0] - proj[0], e[1] - proj[1])
                if d <= best_e_d:
                    best_e_d = d
                    ne = (proj[0] + ux * 4.0, proj[1] + uy * 4.0)

        out.append((ns, ne))
    return out


def _extract_noded_edges(
    segments: list[tuple[tuple[float, float], tuple[float, float]]],
    h_px: int,
    min_edge_px: float = 12.0,
    stub_px: float = 0.0,
) -> list[LineString]:
    """Node all intersections, drop short dangling stubs (corner overshoots), merge collinear pieces."""
    lines = [LineString([(s[0], h_px - s[1]), (e[0], h_px - e[1])]) for s, e in segments]
    if not lines:
        return []
    noded = unary_union(lines)
    geoms = [noded] if isinstance(noded, LineString) else [g for g in getattr(noded, "geoms", []) if isinstance(g, LineString)]
    edges = [
        (c[k], c[k + 1])
        for g in geoms
        for c in [list(g.coords)]
        for k in range(len(c) - 1)
        if math.dist(c[k], c[k + 1]) > 1e-6
    ]

    def key(p: tuple[float, ...]) -> tuple[int, int]:
        return (round(p[0] * 2), round(p[1] * 2))

    # Iteratively remove short edges hanging off the network by one free end.
    changed = True
    while changed:
        changed = False
        deg: dict[tuple[int, int], int] = {}
        for a, b in edges:
            deg[key(a)] = deg.get(key(a), 0) + 1
            deg[key(b)] = deg.get(key(b), 0) + 1
        kept = [
            (a, b)
            for a, b in edges
            if not ((deg[key(a)] == 1 or deg[key(b)] == 1) and math.dist(a, b) <= stub_px)
        ]
        changed = len(kept) != len(edges)
        edges = kept

    # Merge straight chains through degree-2 nodes so one drawn wall stays one wall.
    deg = {}
    for a, b in edges:
        deg[key(a)] = deg.get(key(a), 0) + 1
        deg[key(b)] = deg.get(key(b), 0) + 1
    merged = True
    while merged:
        merged = False
        for i, (a, b) in enumerate(edges):
            for j in range(i + 1, len(edges)):
                c, d = edges[j]
                shared = next((p for p in (a, b) if deg[key(p)] == 2 and key(p) in (key(c), key(d))), None)
                if shared is None:
                    continue
                p0 = a if key(b) == key(shared) else b
                p1 = d if key(c) == key(shared) else c
                v0 = (shared[0] - p0[0], shared[1] - p0[1])
                v1 = (p1[0] - shared[0], p1[1] - shared[1])
                cross = abs(v0[0] * v1[1] - v0[1] * v1[0]) / max(1e-9, math.hypot(*v0) * math.hypot(*v1))
                if cross < 0.05:
                    edges[i] = (p0, p1)
                    del edges[j]
                    merged = True
                    break
            if merged:
                break

    return [LineString([a, b]) for a, b in edges if math.dist(a, b) >= min_edge_px]


def _match_rooms_hungarian(polys: list[Any], vlm_rooms: list[dict[str, Any]], w_px: int, h_px: int) -> dict[int, dict[str, Any]]:
    """F11: Optimal 1-to-1 room-to-label matching via Hungarian algorithm."""
    if not polys or not vlm_rooms:
        return {}
    diag = math.hypot(w_px, h_px)
    cost = np.full((len(polys), len(vlm_rooms)), 1e6, dtype=float)
    for pi, poly in enumerate(polys):
        for vi, vr in enumerate(vlm_rooms):
            anc = vr.get("anchor", [500, 500])
            pt = Point(anc[0] * w_px / 1000.0, h_px - (anc[1] * h_px / 1000.0))
            if poly.contains(pt):
                cost[pi, vi] = 0.0
            else:
                d = poly.distance(pt)
                if d <= 0.15 * diag:
                    cost[pi, vi] = d

    row_ind, col_ind = linear_sum_assignment(cost)
    matched: dict[int, dict[str, Any]] = {}
    for r_i, c_i in zip(row_ind, col_ind, strict=True):
        if cost[r_i, c_i] < 1e5:
            matched[int(r_i)] = vlm_rooms[int(c_i)]
    return matched


def fuse_to_draft_model(
    *,
    project_id: str,
    sketch_id: str,
    analysis_id: str,
    cv_graph: CVGraph,
    vlm_json: dict[str, Any],
    units_override: str | None = None,
) -> HouseModel:
    """S5-S8: Fuse CV + VLM -> noded topology -> room polygons -> dim association -> Draft HouseModel."""
    w_px = max(1, cv_graph.width_px)
    h_px = max(1, cv_graph.height_px)
    units_hint = units_override or vlm_json.get("units_hint", "ft_in")
    if units_hint not in ("ft_in", "metric"):
        units_hint = "ft_in"

    raw_segs: list[tuple[tuple[float, float], tuple[float, float], float]] = []
    if len(cv_graph.walls) >= 3:
        for cw in cv_graph.walls:
            raw_segs.append((cw.start, cw.end, min(1.0, 0.5 + 0.5 * cw.strength)))
    else:
        for vw in vlm_json.get("walls_topology", []):
            s = vw.get("approx_start", [0, 0])
            e = vw.get("approx_end", [0, 0])
            raw_segs.append(
                ((s[0] * w_px / 1000.0, s[1] * h_px / 1000.0), (e[0] * w_px / 1000.0, e[1] * h_px / 1000.0), 0.65)
            )

    snapped = _snap_endpoints_and_t_junctions(
        [(s, e) for s, e, _ in raw_segs],
        snap_tol_px=max(24.0, min(w_px, h_px) * 0.04),
    )
    noded_edges = _extract_noded_edges(
        snapped, h_px=h_px, stub_px=max(30.0, min(w_px, h_px) * 0.04) + 6.0
    )

    polys = [p for p in polygonize(noded_edges) if p.area > (w_px * h_px * 0.005)]

    # F3: Classify exterior vs interior edges using union outer boundary
    outer_union = unary_union(polys) if polys else None
    outer_boundary = outer_union.exterior if outer_union is not None and hasattr(outer_union, "exterior") else None

    vlm_rooms = vlm_json.get("rooms", [])
    matched_labels = _match_rooms_hungarian(polys, vlm_rooms, w_px, h_px)

    # F5: Clear -> centre-line scale conversion
    scale_samples: list[float] = []
    parsed_room_dims: list[tuple[int, float, float, str]] = []
    for r_idx, poly in enumerate(polys):
        vr = matched_labels.get(r_idx)
        if not vr:
            continue
        ws = vr.get("written_size")
        if not ws:
            continue
        pd = parse_dimension(str(ws), units_hint=units_hint)  # type: ignore[arg-type]
        if pd and pd.kind == "pair":
            minx, miny, maxx, maxy = poly.bounds
            poly_w_px = max(1.0, maxx - minx)
            poly_h_px = max(1.0, maxy - miny)
            v1, v2 = pd.values_mm
            if (poly_w_px >= poly_h_px) != (v1 >= v2):
                v1, v2 = v2, v1
            # Convert clear -> approximate centre-line (avg 172.5 mm wall thickness contribution)
            scale_samples.append((v1 + 172.5) / poly_w_px)
            scale_samples.append((v2 + 172.5) / poly_h_px)
            parsed_room_dims.append((r_idx, v1, v2, str(ws)))

    if scale_samples:
        sorted_s = sorted(scale_samples)
        median_scale = sorted_s[len(sorted_s) // 2]
        inliers = [s for s in sorted_s if abs(s - median_scale) / median_scale <= 0.15]
        scale_mm_per_px = sum(inliers) / len(inliers) if inliers else median_scale
        scale_confirmed = True
    else:
        span_px = max(100.0, max(w_px, h_px) * 0.8)
        scale_mm_per_px = 10000.0 / span_px
        scale_confirmed = False

    walls: list[Wall] = []
    for idx, edge in enumerate(noded_edges):
        c0, c1 = edge.coords[0], edge.coords[-1]
        mid = Point((c0[0] + c1[0]) / 2.0, (c0[1] + c1[1]) / 2.0)
        is_ext = outer_boundary is None or outer_boundary.distance(mid) <= 8.0
        kind = "exterior" if is_ext else "interior"
        thickness = 230.0 if is_ext else 115.0
        walls.append(
            Wall(
                id=f"w_{idx + 1}",
                level="L0",
                start=(round(c0[0] * scale_mm_per_px, 1), round(c0[1] * scale_mm_per_px, 1)),
                end=(round(c1[0] * scale_mm_per_px, 1), round(c1[1] * scale_mm_per_px, 1)),
                thickness=thickness,
                kind=kind,
                source="ai",
                confidence=0.85 if polys else 0.6,
            )
        )

    rooms: list[Room] = []
    dimensions: list[Dimension] = []
    for r_idx, poly in enumerate(polys):
        coords = list(poly.exterior.coords)[:-1]
        if poly.exterior.is_ccw is False:
            coords.reverse()
        poly_mm = [(round(x * scale_mm_per_px, 1), round(y * scale_mm_per_px, 1)) for x, y in coords]

        # Populate boundaryWalls (F3/F4)
        b_walls: list[str] = []
        for w_idx, edge in enumerate(noded_edges):
            mid = Point((edge.coords[0][0] + edge.coords[-1][0]) / 2.0, (edge.coords[0][1] + edge.coords[-1][1]) / 2.0)
            if poly.exterior.distance(mid) <= 8.0:
                b_walls.append(f"w_{w_idx + 1}")

        vr = matched_labels.get(r_idx)
        rtype = str(vr.get("room_type", "unknown")).lower() if vr else "unknown"
        if rtype not in _VALID_ROOM_TYPES:
            rtype = "unknown"
        rname = str(vr.get("label_text") or rtype.title()) if vr else f"Room {r_idx + 1}"
        rconf = float(vr.get("confidence", 0.5)) if vr else 0.4
        rooms.append(
            Room(
                id=f"r_{r_idx + 1}",
                level="L0",
                name=rname,
                type=rtype,  # type: ignore[arg-type]
                polygon=poly_mm,
                boundaryWalls=b_walls,
                labelText=rname,
                source="ai",
                confidence=round(rconf, 2),
            )
        )

    for idx, (r_idx, v1, v2, raw_txt) in enumerate(parsed_room_dims):
        rid = f"r_{r_idx + 1}"
        dimensions.append(
            Dimension(
                id=f"d_{idx * 2 + 1}",
                kind="room_width",
                refs=[rid],
                axis="x",
                value=v1,
                text=raw_txt,
                measure="clear",
                source="ocr",
                confidence=0.85,
                status="unconfirmed",
            )
        )
        dimensions.append(
            Dimension(
                id=f"d_{idx * 2 + 2}",
                kind="room_length",
                refs=[rid],
                axis="y",
                value=v2,
                text=raw_txt,
                measure="clear",
                source="ocr",
                confidence=0.85,
                status="unconfirmed",
            )
        )

    # F6: Associate VLM dimension_texts with nearest parallel wall
    for d_idx, dt in enumerate(vlm_json.get("dimension_texts", [])):
        txt = str(dt.get("text", ""))
        pd = parse_dimension(txt, units_hint=units_hint)  # type: ignore[arg-type]
        if not pd or pd.kind != "single":
            continue
        anc = dt.get("anchor", [500, 500])
        ax = anc[0] * w_px / 1000.0 * scale_mm_per_px
        ay = (h_px - anc[1] * h_px / 1000.0) * scale_mm_per_px
        orient = dt.get("orientation", "horizontal")
        best_w: Wall | None = None
        best_d = float("inf")
        for w in walls:
            is_h = abs(w.end[1] - w.start[1]) < abs(w.end[0] - w.start[0])
            if (orient == "horizontal" and not is_h) or (orient == "vertical" and is_h):
                continue
            mx = (w.start[0] + w.end[0]) / 2.0
            my = (w.start[1] + w.end[1]) / 2.0
            dist = math.hypot(ax - mx, ay - my)
            if dist < best_d:
                best_d = dist
                best_w = w
        if best_w is not None:
            dimensions.append(
                Dimension(
                    id=f"d_txt_{d_idx + 1}",
                    kind="wall_length",
                    refs=[best_w.id],
                    value=pd.values_mm[0],
                    text=txt,
                    measure="centre",
                    source="ocr",
                    confidence=float(dt.get("confidence", 0.75)),
                    status="unconfirmed",
                )
            )

    # F7: Map VLM openings with room-type defaults and written size parsing
    openings: list[Opening] = []
    for o_idx, vo in enumerate(vlm_json.get("openings", [])):
        oc = vo.get("approx_center", [500, 500])
        ox = oc[0] * w_px / 1000.0 * scale_mm_per_px
        oy = (h_px - oc[1] * h_px / 1000.0) * scale_mm_per_px
        best_wall = None
        best_dist = float("inf")
        best_offset = 0.0
        for w in walls:
            dx = w.end[0] - w.start[0]
            dy = w.end[1] - w.start[1]
            wlen = math.hypot(dx, dy)
            if wlen < 900:
                continue
            t = max(0.0, min(1.0, ((ox - w.start[0]) * dx + (oy - w.start[1]) * dy) / (wlen * wlen)))
            px, py = w.start[0] + t * dx, w.start[1] + t * dy
            d = math.hypot(ox - px, oy - py)
            if d < best_dist:
                best_dist = d
                best_wall = w
                best_offset = t * wlen
        if best_wall is not None:
            wlen = math.hypot(best_wall.end[0] - best_wall.start[0], best_wall.end[1] - best_wall.start[1])
            kind = str(vo.get("kind", "door"))
            if kind not in ("door", "window", "ventilator", "opening", "french_door", "sliding_door"):
                kind = "door"
            width = 900.0 if kind == "door" else 1200.0
            if vo.get("written_size"):
                pd_op = parse_dimension(str(vo["written_size"]), units_hint=units_hint)  # type: ignore[arg-type]
                if pd_op:
                    width = pd_op.values_mm[0]
            elif kind == "door":
                # Check adjacent room type for default width (e.g. toilet 750 mm)
                for r in rooms:
                    if best_wall.id in (r.boundaryWalls or []) and r.type in _ROOM_DEFAULT_DOOR_WIDTH:
                        width = _ROOM_DEFAULT_DOOR_WIDTH[r.type]
                        break
            if wlen > width + 120:
                offset = max(60.0, min(best_offset - width / 2.0, wlen - width - 60.0))
                openings.append(
                    Opening(
                        id=f"o_{o_idx + 1}",
                        wall=best_wall.id,
                        kind=kind,  # type: ignore[arg-type]
                        subtype="single" if kind == "door" else "casement",
                        offset=round(offset, 1),
                        offsetMode="absolute",
                        width=width,
                        height=2100.0 if kind == "door" else 1200.0,
                        sill=0.0 if kind == "door" else 900.0,
                        swing="left_in" if kind == "door" else "none",
                        source="ai",
                        confidence=float(vo.get("confidence", 0.7)),
                    )
                )

    # Flat roof + parapet over the outer outline (only roof type the 3D engine builds today).
    roofs: list[Roof] = []
    if outer_union is not None and hasattr(outer_union, "exterior"):
        half_t_px = 115.0 / scale_mm_per_px
        outline = outer_union.buffer(half_t_px, join_style=2).exterior.coords[:-1]
        roofs.append(
            Roof(
                id="rf_1",
                level="L0",
                kind="flat",
                polygon=[(round(x * scale_mm_per_px, 1), round(y * scale_mm_per_px, 1)) for x, y in outline],
                parapetHeight=1000,
                source="default",
            )
        )

    return HouseModel(
        schemaVersion="1.0",
        id=f"hm_{uuid.uuid4().hex[:8]}",
        projectId=project_id,
        region="IN",
        displayUnits=units_hint,  # type: ignore[arg-type]
        conventions=Conventions(roomSizes="clear"),
        levels=[
            Level(
                id="L0",
                name="Ground Floor",
                index=0,
                elevation=450,
                floorToFloor=3050,
                slabThickness=150,
                isRoof=False,
            )
        ],
        walls=walls,
        openings=openings,
        rooms=rooms,
        dimensions=dimensions,
        roofs=roofs,
        meta=Meta(
            createdFrom=[sketch_id],
            analysisId=analysis_id,
            scaleConfirmed=scale_confirmed,
        ),
    )
