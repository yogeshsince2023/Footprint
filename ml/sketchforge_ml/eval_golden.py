from __future__ import annotations

import math
from dataclasses import dataclass

from shapely.geometry import Polygon
from sketchforge_schema.models import HouseModel


@dataclass
class GoldenMetrics:
    wall_f1_loose: float
    wall_f1_strict: float
    room_iou: float
    opening_f1: float
    room_label_acc: float


def _wall_match_f1(pred: HouseModel, truth: HouseModel, dist_tol_mm: float, angle_tol_deg: float) -> float:
    if not pred.walls and not truth.walls:
        return 1.0
    if not pred.walls or not truth.walls:
        return 0.0

    matched_t: set[int] = set()
    tp = 0
    for pw in pred.walls:
        pang = math.degrees(math.atan2(pw.end[1] - pw.start[1], pw.end[0] - pw.start[0])) % 180.0
        for ti, tw in enumerate(truth.walls):
            if ti in matched_t:
                continue
            tang = math.degrees(math.atan2(tw.end[1] - tw.start[1], tw.end[0] - tw.start[0])) % 180.0
            adiff = min(abs(pang - tang), 180.0 - abs(pang - tang))
            if adiff > angle_tol_deg:
                continue
            d1 = math.hypot(pw.start[0] - tw.start[0], pw.start[1] - tw.start[1]) + math.hypot(pw.end[0] - tw.end[0], pw.end[1] - tw.end[1])
            d2 = math.hypot(pw.start[0] - tw.end[0], pw.start[1] - tw.end[1]) + math.hypot(pw.end[0] - tw.start[0], pw.end[1] - tw.start[1])
            if min(d1, d2) / 2.0 <= dist_tol_mm:
                matched_t.add(ti)
                tp += 1
                break

    prec = tp / len(pred.walls)
    rec = tp / len(truth.walls)
    return (2 * prec * rec / (prec + rec)) if (prec + rec) > 0 else 0.0


def evaluate_model_pair(pred: HouseModel, truth: HouseModel) -> GoldenMetrics:
    xs = [p[0] for w in truth.walls for p in (w.start, w.end)] or [0.0, 10000.0]
    ys = [p[1] for w in truth.walls for p in (w.start, w.end)] or [0.0, 10000.0]
    diag = math.hypot(max(xs) - min(xs), max(ys) - min(ys)) or 10000.0

    f1_loose = _wall_match_f1(pred, truth, 0.05 * diag, 10.0)
    f1_strict = _wall_match_f1(pred, truth, 0.01 * diag, 3.0)

    # Room IoU & label accuracy
    ious: list[float] = []
    label_hits = 0
    for tr in truth.rooms:
        tp = Polygon(tr.polygon)
        best_iou = 0.0
        best_type = None
        for pr in pred.rooms:
            pp = Polygon(pr.polygon)
            if not tp.is_valid or not pp.is_valid:
                continue
            inter = tp.intersection(pp).area
            union = tp.union(pp).area
            iou = inter / union if union > 0 else 0.0
            if iou > best_iou:
                best_iou = iou
                best_type = pr.type
        ious.append(best_iou)
        if best_type == tr.type and best_iou > 0.3:
            label_hits += 1

    mean_iou = sum(ious) / len(ious) if ious else 1.0
    label_acc = label_hits / len(truth.rooms) if truth.rooms else 1.0

    # Opening F1 (type match)
    if not pred.openings and not truth.openings:
        op_f1 = 1.0
    elif not pred.openings or not truth.openings:
        op_f1 = 0.0
    else:
        matched_o = 0
        used_t: set[int] = set()
        for po in pred.openings:
            for ti, to in enumerate(truth.openings):
                if ti not in used_t and po.kind == to.kind:
                    used_t.add(ti)
                    matched_o += 1
                    break
        p = matched_o / len(pred.openings)
        r = matched_o / len(truth.openings)
        op_f1 = (2 * p * r / (p + r)) if (p + r) > 0 else 0.0

    return GoldenMetrics(
        wall_f1_loose=round(f1_loose, 3),
        wall_f1_strict=round(f1_strict, 3),
        room_iou=round(mean_iou, 3),
        opening_f1=round(op_f1, 3),
        room_label_acc=round(label_acc, 3),
    )
