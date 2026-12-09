"""Find furniture candidates in a rectified floor plan using labeled room crops.
Requires opencv-python-headless and numpy. Review candidates before use.
"""

import argparse
import json
from pathlib import Path

import cv2
import numpy as np


def detect(image, model, crops):
    result = []
    for rid, bounds in crops.items():
        room = next(r for r in model["rooms"] if r["id"] == rid)
        x, y, right, bottom = bounds
        if not (0 <= x < right <= image.shape[1] and 0 <= y < bottom <= image.shape[0]):
            raise ValueError(f"Invalid pixel crop for {rid}")
        polygon = np.asarray(room["polygon"])
        lo = polygon.min(axis=0)
        hi = polygon.max(axis=0)
        scale = (hi - lo) / [right - x, bottom - y]
        mask = cv2.threshold(
            image[y:bottom, x:right], 0, 255, cv2.THRESH_BINARY_INV | cv2.THRESH_OTSU
        )[1]
        # Bridge short pen breaks while keeping separate furniture outlines distinct.
        mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
        contours, _ = cv2.findContours(mask, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
        boxes = []
        for contour in contours:
            a, b, w, h = cv2.boundingRect(contour)
            if min(w, h) < 6 or cv2.contourArea(contour) < 0.76 * w * h:
                continue
            box = np.array([a, b, a + w, b + h])
            if not any(np.max(abs(box - old)) <= 6 for old in boxes):
                boxes.append(box)
        for a, b, c, d in boxes:
            small, large = sorted(([c - a, d - b] * scale).tolist())
            if not (500 <= small <= 2250 and 850 <= large <= 3400):
                continue
            # Require internal pillow/backrest outlines or chairs surrounding the table.
            pillows = backs = chairs = 0
            for e, f, g, h in boxes:
                short, long = sorted(([g - e, h - f] * scale).tolist())
                if a < e < g < c and b < f < h < d:
                    if 180 <= short <= 550 and 350 <= long <= 950:
                        pillows += 1
                    if 90 <= short <= 400 and long >= 0.65 * large:
                        backs += 1
                elif 250 <= short <= 620 and long <= 730:
                    gap = np.array([max(e - c, a - g, 0), max(f - d, b - h, 0)]) * scale
                    if 0 < np.linalg.norm(gap) < 350:
                        chairs += 1
            if room["type"] == "bedroom" and pillows and 1700 <= large <= 2350 and small >= 750:
                kind = "bed"
            elif room["type"] == "living" and backs and small <= 1200 and large >= 1300:
                kind = "sofa"
            elif chairs >= 2 and small >= 600:
                kind = "table"
            else:
                continue
            rect = [
                lo[0] + a * scale[0],
                hi[1] - d * scale[1],
                lo[0] + c * scale[0],
                hi[1] - b * scale[1],
            ]
            result.append({"room": rid, "kind": kind, "rect": [round(float(n)) for n in rect]})
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("image", "model", "crops", "output"):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    image = cv2.imread(str(args.image), cv2.IMREAD_GRAYSCALE)
    if image is None:
        parser.error("Image could not be read")
    candidates = detect(
        image,
        json.loads(args.model.read_text(encoding="utf8")),
        json.loads(args.crops.read_text(encoding="utf8")),
    )
    with args.output.open("x", encoding="utf8") as out:
        json.dump(candidates, out, indent=2)
    print(f"{len(candidates)} candidate(s). Verify the footprints before building.")
