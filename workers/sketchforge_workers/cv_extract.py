from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Literal

import cv2
import numpy as np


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


def _wall_ink(binary: np.ndarray, max_dim: float) -> np.ndarray:
    """Keep only large ink networks (walls); drop text, symbols and anything touching the image border."""
    num, labels, stats, _ = cv2.connectedComponentsWithStats(binary, connectivity=8)
    h, w = binary.shape[:2]
    margin = max(2, int(0.01 * max(h, w)))
    keep = np.zeros(num, dtype=bool)
    for lbl in range(1, num):
        x, y, bw, bh, _ = stats[lbl]
        touches_border = x <= margin or y <= margin or x + bw >= w - margin or y + bh >= h - margin
        keep[lbl] = max(bw, bh) >= 0.12 * max_dim and not touches_border
    return np.where(keep[labels], 255, 0).astype(np.uint8)


def _axis_segments(
    mask: np.ndarray, horizontal: bool, grow: int
) -> list[tuple[float, float, float, float, float]]:
    """Each connected run of an axis mask -> (x1, y1, x2, y2, ink_thickness_px)."""
    num, labels, stats, _ = cv2.connectedComponentsWithStats(mask, connectivity=8)
    out: list[tuple[float, float, float, float, float]] = []
    for lbl in range(1, num):
        x, y, bw, bh, _ = stats[lbl]
        ys, xs = np.nonzero(labels[y : y + bh, x : x + bw] == lbl)
        if horizontal:
            yc = float(y + np.median(ys))
            out.append((float(x + grow), yc, float(x + bw - 1 - grow), yc, max(1.0, bh - 2.0 * grow)))
        else:
            xc = float(x + np.median(xs))
            out.append((xc, float(y + grow), xc, float(y + bh - 1 - grow), max(1.0, bw - 2.0 * grow)))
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
    max_d = max(20.0, img_diag * 0.025)  # wider gaps are corridors, not wall faces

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
    """S2: wall-ink filter -> wobble-tolerant morphology for H/V walls (+ LSD for angled) -> merge -> double-line pairing."""
    h, w = binary.shape[:2]
    max_dim = float(max(h, w))
    walls_ink = _wall_ink(binary, max_dim)

    # Thicken strokes so hand wobble stays inside one band, then keep only long straight runs.
    grow = max(2, int(round(stroke_width_px)))
    ink = cv2.dilate(walls_ink, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * grow + 1, 2 * grow + 1)))
    run = max(25, int(0.04 * max_dim))
    h_mask = cv2.morphologyEx(ink, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (run, 1)))
    v_mask = cv2.morphologyEx(ink, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (1, run)))
    axis = _axis_segments(h_mask, True, grow) + _axis_segments(v_mask, False, grow)

    # Angled walls: LSD on the ink that the H/V masks did not explain.
    residual = cv2.bitwise_and(walls_ink, cv2.bitwise_not(cv2.dilate(h_mask | v_mask, np.ones((3, 3), np.uint8))))
    angled: list[tuple[float, float, float, float]] = []
    lines, _, _, _ = cv2.createLineSegmentDetector(0).detect(residual)
    if lines is not None:
        for x1, y1, x2, y2 in lines.reshape(-1, 4).astype(float):
            ang = abs(math.degrees(math.atan2(y2 - y1, x2 - x1))) % 180.0
            if math.hypot(x2 - x1, y2 - y1) >= 2 * run and 10.0 < ang < 170.0 and abs(ang - 90.0) > 10.0:
                angled.append((x1, y1, x2, y2))

    thick_of = {}
    merged: list[tuple[float, float, float, float]] = []
    for horizontal in (True, False):
        group = [s for s in axis if (s[1] == s[3]) == horizontal]
        for m in _merge_collinear_segments([s[:4] for s in group], (stroke_width_px + grow) / 2.0):
            mx, my = (m[0] + m[2]) / 2.0, (m[1] + m[3]) / 2.0
            near = [s[4] for s in group if abs((s[1] if horizontal else s[0]) - (my if horizontal else mx)) <= grow + stroke_width_px]
            merged.append(m)
            thick_of[m] = max(near) if near else stroke_width_px
    merged += _merge_collinear_segments(angled, stroke_width_px)

    paired, line_style = _pair_double_lines(merged, stroke_width_px, math.hypot(w, h))
    # Two close strokes that the dilation fused into one band are a double-line wall too.
    final: list[tuple[tuple[float, float], tuple[float, float], float | None]] = []
    fused = 0
    for s, e, t_px in paired:
        if t_px is None:
            ink_t = thick_of.get((s[0], s[1], e[0], e[1]), stroke_width_px)
            if ink_t >= 2.5 * stroke_width_px:
                t_px, fused = ink_t, fused + 1
        final.append((s, e, t_px))
    if line_style == "single_line" and fused >= max(2, len(final) // 2):
        line_style = "double_line"

    walls = [
        CVWallCandidate(
            id=f"cv_w_{i + 1}",
            start=(round(s[0], 1), round(s[1], 1)),
            end=(round(e[0], 1), round(e[1], 1)),
            thickness_px=t_px,
            strength=min(1.0, math.hypot(e[0] - s[0], e[1] - s[1]) / max_dim * 3.0),
        )
        for i, (s, e, t_px) in enumerate(final)
    ]
    return CVGraph(walls=walls, openings=[], line_style=line_style, width_px=w, height_px=h)
