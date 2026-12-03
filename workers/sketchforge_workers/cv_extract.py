from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Literal

import cv2
import numpy as np
from skimage.morphology import skeletonize


@dataclass
class CVWallCandidate:
    id: str
    start: tuple[float, float]
    end: tuple[float, float]
    thickness_px: float | None
    strength: float


@dataclass
class CVOpeningCandidate:
    kind: Literal["door", "window"]
    center: tuple[float, float]
    width_px: float
    confidence: float


@dataclass
class CVGraph:
    walls: list[CVWallCandidate] = field(default_factory=list)
    openings: list[CVOpeningCandidate] = field(default_factory=list)
    line_style: Literal["single_line", "double_line", "mixed"] = "single_line"
    width_px: int = 0
    height_px: int = 0


def _filter_text_components(binary: np.ndarray, stroke_w: float) -> np.ndarray:
    """F9: Suppress small isolated text/symbol components before line detection."""
    num_labels, labels, stats, _ = cv2.connectedComponentsWithStats(binary, connectivity=8)
    out = binary.copy()
    max_text_dim = max(24.0, stroke_w * 9.0)
    for lbl in range(1, num_labels):
        w = int(stats[lbl, cv2.CC_STAT_WIDTH])
        h = int(stats[lbl, cv2.CC_STAT_HEIGHT])
        area = int(stats[lbl, cv2.CC_STAT_AREA])
        # Small compact blobs (letters, digits) that are not long wall strokes
        if max(w, h) <= max_text_dim and area < max_text_dim * max_text_dim * 0.5:
            out[labels == lbl] = 0
    return out


def _merge_collinear_segments(
    segs: list[tuple[float, float, float, float]],
    stroke_w: float,
) -> list[tuple[float, float, float, float]]:
    if not segs:
        return []
    merged: list[tuple[float, float, float, float]] = []
    used = [False] * len(segs)
    angle_tol = math.radians(4.0)
    perp_tol = max(4.0, 2.0 * stroke_w)
    gap_tol = max(8.0, 4.0 * stroke_w)

    for i, s1 in enumerate(segs):
        if used[i]:
            continue
        used[i] = True
        x1, y1, x2, y2 = s1
        dx, dy = x2 - x1, y2 - y1
        ln = math.hypot(dx, dy)
        if ln < 1e-3:
            continue
        ux, uy = dx / ln, dy / ln
        ang1 = math.atan2(uy, ux)
        proj_min, proj_max = 0.0, ln

        changed = True
        while changed:
            changed = False
            for j, s2 in enumerate(segs):
                if used[j]:
                    continue
                ax, ay, bx, by = s2
                adx, ady = bx - ax, by - ay
                aln = math.hypot(adx, ady)
                if aln < 1e-3:
                    used[j] = True
                    continue
                ang2 = math.atan2(ady / aln, adx / aln)
                diff = abs((ang1 - ang2 + math.pi / 2) % math.pi - math.pi / 2)
                if diff > angle_tol:
                    continue
                p_dist1 = abs((ax - x1) * (-uy) + (ay - y1) * ux)
                p_dist2 = abs((bx - x1) * (-uy) + (by - y1) * ux)
                if max(p_dist1, p_dist2) > perp_tol:
                    continue
                t1 = (ax - x1) * ux + (ay - y1) * uy
                t2 = (bx - x1) * ux + (by - y1) * uy
                lo, hi = min(t1, t2), max(t1, t2)
                if hi < proj_min - gap_tol or lo > proj_max + gap_tol:
                    continue
                proj_min = min(proj_min, lo)
                proj_max = max(proj_max, hi)
                used[j] = True
                changed = True

        merged.append((
            x1 + ux * proj_min,
            y1 + uy * proj_min,
            x1 + ux * proj_max,
            y1 + uy * proj_max,
        ))
    return merged


def _pair_double_lines(
    segs: list[tuple[float, float, float, float]],
    stroke_w: float,
    img_diag: float,
) -> tuple[list[tuple[tuple[float, float], tuple[float, float], float | None]], Literal["single_line", "double_line"]]:
    """F2: Detect parallel wall pairs with > 60% overlap and collapse to centre-line + thickness."""
    min_d = max(4.0, stroke_w * 1.1)
    max_d = max(28.0, img_diag * 0.04)

    candidates: list[tuple[int, int, float, tuple[float, float], tuple[float, float]]] = []
    for i in range(len(segs)):
        x1, y1, x2, y2 = segs[i]
        dx1, dy1 = x2 - x1, y2 - y1
        l1 = math.hypot(dx1, dy1)
        if l1 < 1e-3:
            continue
        ux, uy = dx1 / l1, dy1 / l1
        ang1 = math.atan2(uy, ux) % math.pi

        for j in range(i + 1, len(segs)):
            ax, ay, bx, by = segs[j]
            dx2, dy2 = bx - ax, by - ay
            l2 = math.hypot(dx2, dy2)
            if l2 < 1e-3:
                continue
            ang2 = math.atan2(dy2 / l2, dx2 / l2) % math.pi
            adiff = min(abs(ang1 - ang2), math.pi - abs(ang1 - ang2))
            if adiff > math.radians(4.0):
                continue

            # Perpendicular distance
            nx, ny = -uy, ux
            d_perp = abs(((ax + bx) / 2.0 - x1) * nx + ((ay + by) / 2.0 - y1) * ny)
            if not (min_d <= d_perp <= max_d):
                continue

            # Longitudinal overlap
            t1 = (ax - x1) * ux + (ay - y1) * uy
            t2 = (bx - x1) * ux + (by - y1) * uy
            lo, hi = max(0.0, min(t1, t2)), min(l1, max(t1, t2))
            overlap = max(0.0, hi - lo)
            if overlap < 0.6 * min(l1, l2):
                continue

            # Centre-line between the two lines over the union span
            span_lo = min(0.0, min(t1, t2))
            span_hi = max(l1, max(t1, t2))
            # Signed offset to mid-line
            signed_d = (((ax + bx) / 2.0 - x1) * nx + ((ay + by) / 2.0 - y1) * ny) / 2.0
            c_start = (x1 + ux * span_lo + nx * signed_d, y1 + uy * span_lo + ny * signed_d)
            c_end = (x1 + ux * span_hi + nx * signed_d, y1 + uy * span_hi + ny * signed_d)
            candidates.append((i, j, d_perp, c_start, c_end))

    if len(candidates) < 2:
        return [((s[0], s[1]), (s[2], s[3]), None) for s in segs], "single_line"

    # Greedy pairing by shortest perpendicular distance
    candidates.sort(key=lambda c: c[2])
    used: set[int] = set()
    paired_out: list[tuple[tuple[float, float], tuple[float, float], float | None]] = []
    for i, j, d_perp, cs, ce in candidates:
        if i in used or j in used:
            continue
        used.add(i)
        used.add(j)
        paired_out.append((cs, ce, round(d_perp, 2)))

    if len(paired_out) < 2:
        return [((s[0], s[1]), (s[2], s[3]), None) for s in segs], "single_line"

    for idx, s in enumerate(segs):
        if idx not in used:
            paired_out.append(((s[0], s[1]), (s[2], s[3]), None))

    return paired_out, "double_line"


def extract_cv_geometry(binary: np.ndarray, stroke_width_px: float = 2.0) -> CVGraph:
    """S2 Geometry extraction: text filter -> skeletonize -> LSD -> merge -> double-line pair -> ortho snap."""
    h, w = binary.shape[:2]
    filtered = _filter_text_components(binary, stroke_width_px)
    skel = (skeletonize(filtered > 0).astype(np.uint8)) * 255

    lsd = cv2.createLineSegmentDetector(0)
    lines, _, _, _ = lsd.detect(skel)

    raw_segs: list[tuple[float, float, float, float]] = []
    min_len = max(16.0, min(h, w) * 0.03)
    if lines is not None:
        for ln in lines.reshape(-1, 4):
            x1, y1, x2, y2 = float(ln[0]), float(ln[1]), float(ln[2]), float(ln[3])
            if math.hypot(x2 - x1, y2 - y1) >= min_len:
                raw_segs.append((x1, y1, x2, y2))

    merged = _merge_collinear_segments(raw_segs, stroke_width_px)

    # Soft orthogonal snapping within +-5 deg
    snapped: list[tuple[float, float, float, float]] = []
    for x1, y1, x2, y2 in merged:
        dx, dy = x2 - x1, y2 - y1
        ang = abs(math.degrees(math.atan2(dy, dx)))
        if ang < 5.0 or abs(ang - 180.0) < 5.0:
            ym = (y1 + y2) / 2.0
            snapped.append((x1, ym, x2, ym))
        elif abs(ang - 90.0) < 5.0:
            xm = (x1 + x2) / 2.0
            snapped.append((xm, y1, xm, y2))
        else:
            snapped.append((x1, y1, x2, y2))

    paired, line_style = _pair_double_lines(snapped, stroke_width_px, math.hypot(w, h))

    # Merge collinear paired centre-lines across small T-junction gaps
    if line_style == "double_line":
        raw_p = [(s[0], s[1], e[0], e[1]) for s, e, _ in paired]
        merged_p = _merge_collinear_segments(raw_p, max(6.0, stroke_width_px * 1.5))
        avg_t = [t for _, _, t in paired if t is not None]
        med_t = sorted(avg_t)[len(avg_t) // 2] if avg_t else None
        paired = [((x1, y1), (x2, y2), med_t) for x1, y1, x2, y2 in merged_p]

    walls = [
        CVWallCandidate(
            id=f"cv_w_{i + 1}",
            start=(round(s[0], 1), round(s[1], 1)),
            end=(round(e[0], 1), round(e[1], 1)),
            thickness_px=t_px,
            strength=min(1.0, math.hypot(e[0] - s[0], e[1] - s[1]) / max(w, h) * 3.0),
        )
        for i, (s, e, t_px) in enumerate(paired)
    ]

    return CVGraph(walls=walls, openings=[], line_style=line_style, width_px=w, height_px=h)
