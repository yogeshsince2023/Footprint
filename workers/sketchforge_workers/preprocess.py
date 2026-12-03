from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import cv2
import numpy as np


@dataclass
class PreprocessResult:
    binary: np.ndarray  # uint8 0/255 (ink = 255)
    gray: np.ndarray  # uint8 0..255
    vlm_view: np.ndarray  # BGR uint8 with 20x20 grid overlay, max 1568px
    meta: dict[str, Any]


def _order_quad(pts: np.ndarray) -> np.ndarray:
    rect = np.zeros((4, 2), dtype="float32")
    s = pts.sum(axis=1)
    rect[0] = pts[np.argmin(s)]
    rect[2] = pts[np.argmax(s)]
    diff = np.diff(pts, axis=1)
    rect[1] = pts[np.argmin(diff)]
    rect[3] = pts[np.argmax(diff)]
    return rect


def _draw_vlm_grid(gray: np.ndarray) -> np.ndarray:
    h, w = gray.shape[:2]
    scale = min(1.0, 1568.0 / max(h, w))
    if scale < 1.0:
        resized = cv2.resize(gray, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
    else:
        resized = gray.copy()
    bgr = cv2.cvtColor(resized, cv2.COLOR_GRAY2BGR)
    rh, rw = bgr.shape[:2]
    cols = "ABCDEFGHIJKLMNOPQRST"
    for i in range(1, 20):
        x = int(rw * i / 20)
        y = int(rh * i / 20)
        cv2.line(bgr, (x, 0), (x, rh), (210, 225, 240), 1)
        cv2.line(bgr, (0, y), (rw, y), (210, 225, 240), 1)
    for i in range(20):
        x = int(rw * (i + 0.3) / 20)
        y = int(rh * (i + 0.6) / 20)
        cv2.putText(bgr, cols[i], (x, 16), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (100, 120, 180), 1)
        cv2.putText(bgr, str(i + 1), (4, y), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (100, 120, 180), 1)
    return bgr


def preprocess_sketch(
    image_bytes: bytes,
    user_corners: list[tuple[float, float]] | None = None,
) -> PreprocessResult:
    """S1 Preprocessing: decode, optional perspective warp, flatten lighting, binarise, deskew."""
    arr = np.frombuffer(image_bytes, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Could not decode image bytes")

    h, w = img.shape[:2]
    if max(h, w) > 3000:
        scale = 3000.0 / max(h, w)
        img = cv2.resize(img, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
        h, w = img.shape[:2]

    # Perspective warp: use user_corners if provided, else auto-detect large paper quad (F10)
    warped = False
    quad_pts: np.ndarray | None = None
    if user_corners and len(user_corners) == 4:
        quad_pts = np.array(user_corners, dtype="float32")
    else:
        g_pre = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        edged = cv2.Canny(cv2.GaussianBlur(g_pre, (5, 5), 0), 40, 120)
        contours, _ = cv2.findContours(edged, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        img_area = float(w * h)
        for cnt in sorted(contours, key=cv2.contourArea, reverse=True)[:5]:
            area = cv2.contourArea(cnt)
            if 0.40 * img_area <= area <= 0.96 * img_area:
                peri = cv2.arcLength(cnt, True)
                approx = cv2.approxPolyDP(cnt, 0.02 * peri, True)
                if len(approx) == 4:
                    mask = np.zeros(g_pre.shape, dtype=np.uint8)
                    cv2.drawContours(mask, [approx], -1, 255, -1)
                    inside_mean = float(np.mean(g_pre[mask == 255]))
                    outside_mean = float(np.mean(g_pre[mask == 0])) if np.any(mask == 0) else inside_mean
                    if inside_mean - outside_mean > 15.0:
                        quad_pts = approx.reshape(4, 2).astype("float32")
                        break

    if quad_pts is not None:
        src = _order_quad(quad_pts)
        dst = np.array([[0, 0], [w - 1, 0], [w - 1, h - 1], [0, h - 1]], dtype="float32")
        mat = cv2.getPerspectiveTransform(src, dst)
        img = cv2.warpPerspective(img, mat, (w, h))
        warped = True

    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)

    # Illumination flattening
    k = max(15, (min(h, w) // 30) | 1)
    bg = cv2.medianBlur(gray, k)
    flat = cv2.divide(gray, bg, scale=255)

    # Adaptive binarisation (ink = 255)
    win = max(25, (min(h, w) // 40) | 1)
    binary = cv2.adaptiveThreshold(
        flat, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, win, 10
    )

    # Estimate stroke width via distance transform
    dist = cv2.distanceTransform(binary, cv2.DIST_L2, 3)
    ink_vals = dist[binary > 0]
    stroke_width = float(np.median(ink_vals) * 2.0) if ink_vals.size > 0 else 2.0
    stroke_width = max(1.0, min(stroke_width, 20.0))

    # Deskew using dominant Hough line angle near 0/90
    edges = cv2.Canny(flat, 50, 150)
    lines = cv2.HoughLinesP(edges, 1, np.pi / 180, threshold=80, minLineLength=40, maxLineGap=10)
    skew_deg = 0.0
    if lines is not None and len(lines) > 0:
        angles: list[float] = []
        for ln in lines.reshape(-1, 4):
            ang = np.degrees(np.arctan2(ln[3] - ln[1], ln[2] - ln[0]))
            # Fold to [-45, 45]
            while ang > 45:
                ang -= 90
            while ang < -45:
                ang += 90
            if abs(ang) <= 10.0:
                angles.append(float(ang))
        if angles:
            skew_deg = float(np.median(angles))
            if abs(skew_deg) > 0.4:
                center = (w / 2.0, h / 2.0)
                rot_mat = cv2.getRotationMatrix2D(center, skew_deg, 1.0)
                flat = cv2.warpAffine(flat, rot_mat, (w, h), borderValue=255)
                binary = cv2.warpAffine(binary, rot_mat, (w, h), borderValue=0)

    vlm_view = _draw_vlm_grid(flat)
    meta = {
        "widthPx": w,
        "heightPx": h,
        "warped": warped,
        "skewDeg": round(skew_deg, 2),
        "strokeWidthPx": round(stroke_width, 2),
    }
    return PreprocessResult(binary=binary, gray=flat, vlm_view=vlm_view, meta=meta)
