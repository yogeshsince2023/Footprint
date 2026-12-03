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
class CVGraph:
    walls: list[CVWallCandidate] = field(default_factory=list)
    line_style: Literal["single_line", "double_line", "mixed"] = "single_line"
    width_px: int = 0
    height_px: int = 0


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
                # Perpendicular distance from s2 endpoints to s1 line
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


def extract_cv_geometry(binary: np.ndarray, stroke_width_px: float = 2.0) -> CVGraph:
    """S2 Geometry extraction: LSD line segments -> merge -> orthogonal soft snap -> wall candidates."""
    h, w = binary.shape[:2]
    lsd = cv2.createLineSegmentDetector(0)
    lines, _, _, _ = lsd.detect(binary)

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

    walls = [
        CVWallCandidate(
            id=f"cv_w_{i + 1}",
            start=(round(x1, 1), round(y1, 1)),
            end=(round(x2, 1), round(y2, 1)),
            thickness_px=None,
            strength=min(1.0, math.hypot(x2 - x1, y2 - y1) / max(w, h) * 3.0),
        )
        for i, (x1, y1, x2, y2) in enumerate(snapped)
    ]

    return CVGraph(walls=walls, line_style="single_line", width_px=w, height_px=h)
