from __future__ import annotations

import math
import uuid
from typing import Any

from shapely.geometry import LineString, Point
from shapely.ops import polygonize
from sketchforge_schema.models import (
    Conventions,
    Dimension,
    HouseModel,
    Level,
    Meta,
    Opening,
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


def _snap_endpoints(
    segments: list[tuple[tuple[float, float], tuple[float, float]]],
    snap_tol_px: float = 12.0,
) -> list[tuple[tuple[float, float], tuple[float, float]]]:
    nodes: list[list[float]] = []

    def snap(pt: tuple[float, float]) -> tuple[float, float]:
        for nd in nodes:
            if math.hypot(pt[0] - nd[0], pt[1] - nd[1]) <= snap_tol_px:
                return (nd[0], nd[1])
        nodes.append([pt[0], pt[1]])
        return pt

    out: list[tuple[tuple[float, float], tuple[float, float]]] = []
    for p0, p1 in segments:
        s0 = snap(p0)
        s1 = snap(p1)
        if math.hypot(s1[0] - s0[0], s1[1] - s0[1]) > 5.0:
            out.append((s0, s1))
    return out


def fuse_to_draft_model(
    *,
    project_id: str,
    sketch_id: str,
    analysis_id: str,
    cv_graph: CVGraph,
    vlm_json: dict[str, Any],
    units_override: str | None = None,
) -> HouseModel:
    """S5-S8: Fuse CV geometry + VLM semantics -> topology -> dim association -> Draft HouseModel."""
    w_px = max(1, cv_graph.width_px)
    h_px = max(1, cv_graph.height_px)
    units_hint = units_override or vlm_json.get("units_hint", "ft_in")
    if units_hint not in ("ft_in", "metric"):
        units_hint = "ft_in"

    # Prefer CV walls; fall back to VLM topology walls if CV found < 3 walls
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

    snapped = _snap_endpoints([(s, e) for s, e, _ in raw_segs], snap_tol_px=max(10.0, min(w_px, h_px) * 0.02))

    # Extract room polygons via Shapely polygonize (in pixel space, y flipped to plan +y)
    lines = [LineString([(s[0], h_px - s[1]), (e[0], h_px - e[1])]) for s, e in snapped]
    polys = [p for p in polygonize(lines) if p.area > (w_px * h_px * 0.005)]

    # Parse VLM room labels and dimensions
    vlm_rooms = vlm_json.get("rooms", [])
    scale_samples: list[float] = []
    parsed_room_dims: list[tuple[int, float, float, str]] = []

    for r_idx, poly in enumerate(polys):
        minx, miny, maxx, maxy = poly.bounds
        poly_w_px = maxx - minx
        poly_h_px = maxy - miny
        for vr in vlm_rooms:
            anc = vr.get("anchor", [500, 500])
            ax = anc[0] * w_px / 1000.0
            ay = h_px - (anc[1] * h_px / 1000.0)
            if poly.contains(Point(ax, ay)):
                ws = vr.get("written_size")
                if ws:
                    pd = parse_dimension(str(ws), units_hint=units_hint)  # type: ignore[arg-type]
                    if pd and pd.kind == "pair":
                        v1, v2 = pd.values_mm
                        # Aspect ratio matching
                        if (poly_w_px >= poly_h_px) != (v1 >= v2):
                            v1, v2 = v2, v1
                        scale_samples.append(v1 / max(1.0, poly_w_px))
                        scale_samples.append(v2 / max(1.0, poly_h_px))
                        parsed_room_dims.append((r_idx, v1, v2, str(ws)))
                break

    # Draft scale (mm / px)
    if scale_samples:
        scale_samples.sort()
        scale_mm_per_px = scale_samples[len(scale_samples) // 2]
        scale_confirmed = True
    else:
        # Default fallback: building spans ~10000 mm
        span_px = max(100.0, max(w_px, h_px) * 0.8)
        scale_mm_per_px = 10000.0 / span_px
        scale_confirmed = False

    def to_mm(pt: tuple[float, float]) -> tuple[float, float]:
        return (round(pt[0] * scale_mm_per_px, 1), round((h_px - pt[1]) * scale_mm_per_px, 1))

    walls: list[Wall] = []
    for idx, (s, e) in enumerate(snapped):
        conf = raw_segs[idx][2] if idx < len(raw_segs) else 0.7
        walls.append(
            Wall(
                id=f"w_{idx + 1}",
                level="L0",
                start=to_mm(s),
                end=to_mm(e),
                thickness=230,
                kind="exterior",
                source="ai",
                confidence=round(conf, 2),
            )
        )

    rooms: list[Room] = []
    dimensions: list[Dimension] = []
    for r_idx, poly in enumerate(polys):
        coords = list(poly.exterior.coords)[:-1]
        # Ensure CCW
        if poly.exterior.is_ccw is False:
            coords.reverse()
        poly_mm = [(round(x * scale_mm_per_px, 1), round(y * scale_mm_per_px, 1)) for x, y in coords]

        matched_vr = None
        for vr in vlm_rooms:
            anc = vr.get("anchor", [500, 500])
            ax = anc[0] * w_px / 1000.0
            ay = h_px - (anc[1] * h_px / 1000.0)
            if poly.contains(Point(ax, ay)):
                matched_vr = vr
                break

        rtype = str(matched_vr.get("room_type", "unknown")).lower() if matched_vr else "unknown"
        if rtype not in _VALID_ROOM_TYPES:
            rtype = "unknown"
        rname = str(matched_vr.get("label_text") or rtype.title()) if matched_vr else f"Room {r_idx + 1}"
        rconf = float(matched_vr.get("confidence", 0.5)) if matched_vr else 0.4
        rid = f"r_{r_idx + 1}"
        rooms.append(
            Room(
                id=rid,
                level="L0",
                name=rname,
                type=rtype,  # type: ignore[arg-type]
                polygon=poly_mm,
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

    # Map VLM openings onto nearest wall
    openings: list[Opening] = []
    for o_idx, vo in enumerate(vlm_json.get("openings", [])):
        oc = vo.get("approx_center", [500, 500])
        ox, oy = to_mm((oc[0] * w_px / 1000.0, oc[1] * h_px / 1000.0))
        best_wall = None
        best_dist = float("inf")
        best_offset = 0.0
        for w in walls:
            dx = w.end[0] - w.start[0]
            dy = w.end[1] - w.start[1]
            wlen = math.hypot(dx, dy)
            if wlen < 1000:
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
            width = 900.0 if vo.get("kind", "door") == "door" else 1200.0
            if wlen > width + 120:
                offset = max(60.0, min(best_offset - width / 2.0, wlen - width - 60.0))
                kind = vo.get("kind", "door")
                if kind not in ("door", "window", "ventilator", "opening", "french_door", "sliding_door"):
                    kind = "door"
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
        meta=Meta(
            createdFrom=[sketch_id],
            analysisId=analysis_id,
            scaleConfirmed=scale_confirmed,
        ),
    )
