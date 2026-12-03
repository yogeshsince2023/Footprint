from __future__ import annotations

import time
from dataclasses import dataclass, field
from typing import Literal

import numpy as np
from scipy.optimize import least_squares
from sketchforge_schema.models import Dimension, HouseModel, Meta, SolveReport


@dataclass
class WallGraph:
    nodes: list[tuple[float, float]]
    wall_to_nodes: dict[str, tuple[int, int]]
    locked_nodes: set[int]


def _node_key(pt: tuple[float, float]) -> tuple[int, int]:
    return (round(pt[0] * 2), round(pt[1] * 2))


def build_wall_graph(model: HouseModel, level_id: str) -> WallGraph:
    key_to_idx: dict[tuple[int, int], int] = {}
    nodes: list[tuple[float, float]] = []
    wall_to_nodes: dict[str, tuple[int, int]] = {}
    locked_nodes: set[int] = set()

    for w in model.walls:
        if w.level != level_id:
            continue
        ks = _node_key(w.start)
        ke = _node_key(w.end)
        if ks not in key_to_idx:
            key_to_idx[ks] = len(nodes)
            nodes.append((float(w.start[0]), float(w.start[1])))
        if ke not in key_to_idx:
            key_to_idx[ke] = len(nodes)
            nodes.append((float(w.end[0]), float(w.end[1])))
        i0, i1 = key_to_idx[ks], key_to_idx[ke]
        wall_to_nodes[w.id] = (i0, i1)
        if w.locked:
            locked_nodes.add(i0)
            locked_nodes.add(i1)

    return WallGraph(nodes=nodes, wall_to_nodes=wall_to_nodes, locked_nodes=locked_nodes)


@dataclass
class HardConstraint:
    dim: Dimension
    kind: str
    eval_mm: object  # callable(coords_2d) -> float (signed error in mm)
    weight: float = 1000.0


def _room_span_pair(
    model: HouseModel,
    graph: WallGraph,
    room_id: str,
    axis: Literal["x", "y"],
) -> tuple[list[int], list[int], float] | None:
    room = next((r for r in model.rooms if r.id == room_id), None)
    if room is None or not room.polygon:
        return None
    xs = [p[0] for p in room.polygon]
    ys = [p[1] for p in room.polygon]
    r_min = min(xs) if axis == "x" else min(ys)
    r_max = max(xs) if axis == "x" else max(ys)

    wall_map = {w.id: w for w in model.walls if w.level == room.level}
    candidates = [wall_map[wid] for wid in (room.boundaryWalls or []) if wid in wall_map]
    if not candidates:
        candidates = list(wall_map.values())

    low_nodes: list[int] = []
    high_nodes: list[int] = []
    low_t = 0.0
    high_t = 0.0

    for w in candidates:
        if w.id not in graph.wall_to_nodes:
            continue
        i0, i1 = graph.wall_to_nodes[w.id]
        p0, p1 = graph.nodes[i0], graph.nodes[i1]
        if axis == "x":
            # Vertical wall (constant x)
            if abs(p1[0] - p0[0]) > max(50.0, abs(p1[1] - p0[1]) * 0.25):
                continue
            wx = (p0[0] + p1[0]) / 2.0
            wy_min, wy_max = min(p0[1], p1[1]), max(p0[1], p1[1])
            if wy_max < min(ys) - 50 or wy_min > max(ys) + 50:
                continue
            if abs(wx - r_min) < w.thickness + 100:
                low_nodes.extend([i0, i1])
                low_t = max(low_t, w.thickness)
            elif abs(wx - r_max) < w.thickness + 100:
                high_nodes.extend([i0, i1])
                high_t = max(high_t, w.thickness)
        else:
            # Horizontal wall (constant y)
            if abs(p1[1] - p0[1]) > max(50.0, abs(p1[0] - p0[0]) * 0.25):
                continue
            wy = (p0[1] + p1[1]) / 2.0
            wx_min, wx_max = min(p0[0], p1[0]), max(p0[0], p1[0])
            if wx_max < min(xs) - 50 or wx_min > max(xs) + 50:
                continue
            if abs(wy - r_min) < w.thickness + 100:
                low_nodes.extend([i0, i1])
                low_t = max(low_t, w.thickness)
            elif abs(wy - r_max) < w.thickness + 100:
                high_nodes.extend([i0, i1])
                high_t = max(high_t, w.thickness)

    if not low_nodes or not high_nodes:
        return None
    return sorted(set(low_nodes)), sorted(set(high_nodes)), (low_t / 2.0 + high_t / 2.0)


def _build_hard_constraints(
    model: HouseModel,
    graph: WallGraph,
    level_id: str,
) -> list[HardConstraint]:
    constraints: list[HardConstraint] = []
    wall_map = {w.id: w for w in model.walls if w.level == level_id}

    for d in model.dimensions:
        if d.status == "conflict":
            continue
        if d.kind == "wall_length" and d.refs:
            wid = d.refs[0]
            if wid in graph.wall_to_nodes:
                i0, i1 = graph.wall_to_nodes[wid]
                target = d.value

                def _wall_err(pts: np.ndarray, a: int = i0, b: int = i1, val: float = target) -> float:
                    return float(np.linalg.norm(pts[b] - pts[a]) - val)

                constraints.append(HardConstraint(dim=d, kind=d.kind, eval_mm=_wall_err))

        elif d.kind in ("room_width", "room_length") and d.refs:
            rid = d.refs[0]
            axis: Literal["x", "y"] = d.axis if d.axis in ("x", "y") else ("x" if d.kind == "room_width" else "y")
            pair = _room_span_pair(model, graph, rid, axis)
            if pair is not None:
                low_ns, high_ns, wall_half_sum = pair
                target = d.value + (wall_half_sum if d.measure == "clear" else 0.0)
                coord_idx = 0 if axis == "x" else 1

                def _room_err(
                    pts: np.ndarray,
                    lo: list[int] = low_ns,
                    hi: list[int] = high_ns,
                    cidx: int = coord_idx,
                    val: float = target,
                ) -> float:
                    lo_val = float(np.mean(pts[lo, cidx]))
                    hi_val = float(np.mean(pts[hi, cidx]))
                    return (hi_val - lo_val) - val

                constraints.append(HardConstraint(dim=d, kind=d.kind, eval_mm=_room_err))

        elif d.kind == "overall":
            axis_o: Literal["x", "y"] = d.axis if d.axis in ("x", "y") else "x"
            cidx = 0 if axis_o == "x" else 1
            ext_nodes = sorted(
                {
                    idx
                    for w in wall_map.values()
                    if w.kind == "exterior" and w.id in graph.wall_to_nodes
                    for idx in graph.wall_to_nodes[w.id]
                }
            )
            if len(ext_nodes) >= 2:
                init_vals = [graph.nodes[i][cidx] for i in ext_nodes]
                min_v, max_v = min(init_vals), max(init_vals)
                lo_ns = [i for i in ext_nodes if abs(graph.nodes[i][cidx] - min_v) < 50.0]
                hi_ns = [i for i in ext_nodes if abs(graph.nodes[i][cidx] - max_v) < 50.0]
                if lo_ns and hi_ns:
                    ext_thick = max((w.thickness for w in wall_map.values() if w.kind == "exterior"), default=230.0)
                    target = d.value - (ext_thick if d.measure == "outer" else 0.0)

                    def _overall_err(
                        pts: np.ndarray,
                        lo: list[int] = lo_ns,
                        hi: list[int] = hi_ns,
                        ci: int = cidx,
                        val: float = target,
                    ) -> float:
                        return (float(np.mean(pts[hi, ci])) - float(np.mean(pts[lo, ci]))) - val

                    constraints.append(HardConstraint(dim=d, kind=d.kind, eval_mm=_overall_err))

        elif d.kind == "span" and len(d.refs) >= 2:
            # Span between two wall ids or node refs
            pass

    return constraints


def _solve_system(
    model: HouseModel,
    graph: WallGraph,
    level_id: str,
    hard_constraints: list[HardConstraint],
) -> tuple[np.ndarray, list[float]]:
    n = len(graph.nodes)
    x0 = np.array(graph.nodes, dtype=float).reshape(-1)
    q0 = np.array(graph.nodes, dtype=float)
    level_walls = [w for w in model.walls if w.level == level_id]

    # Axis alignment edges
    ortho_h: list[tuple[int, int]] = []
    ortho_v: list[tuple[int, int]] = []
    for w in level_walls:
        if w.id not in graph.wall_to_nodes:
            continue
        i0, i1 = graph.wall_to_nodes[w.id]
        dx = abs(graph.nodes[i1][0] - graph.nodes[i0][0])
        dy = abs(graph.nodes[i1][1] - graph.nodes[i0][1])
        if dy <= dx * 0.15:
            ortho_h.append((i0, i1))
        elif dx <= dy * 0.15:
            ortho_v.append((i0, i1))

    # Anchor node 0 to fix translation gauge unless locked nodes exist
    anchor_idx = next(iter(graph.locked_nodes), 0)

    def residual_fn(vec: np.ndarray) -> np.ndarray:
        pts = vec.reshape((n, 2))
        res: list[float] = []

        # Hard constraints
        for hc in hard_constraints:
            res.append(hc.weight * hc.eval_mm(pts))

        # Axis alignment
        for i0, i1 in ortho_h:
            res.append(100.0 * (pts[i1, 1] - pts[i0, 1]))
        for i0, i1 in ortho_v:
            res.append(100.0 * (pts[i1, 0] - pts[i0, 0]))

        # Locked nodes
        for idx in graph.locked_nodes:
            res.append(1e4 * (pts[idx, 0] - q0[idx, 0]))
            res.append(1e4 * (pts[idx, 1] - q0[idx, 1]))

        # Translation gauge
        res.append(1e4 * (pts[anchor_idx, 0] - q0[anchor_idx, 0]))
        res.append(1e4 * (pts[anchor_idx, 1] - q0[anchor_idx, 1]))

        # Weak prior
        for idx in range(n):
            res.append(0.5 * (pts[idx, 0] - q0[idx, 0]))
            res.append(0.5 * (pts[idx, 1] - q0[idx, 1]))

        return np.array(res, dtype=float)

    sol = least_squares(residual_fn, x0, method="trf", loss="soft_l1", f_scale=50000.0, max_nfev=300)
    solved_pts = sol.x.reshape((n, 2))
    hard_errs = [abs(float(hc.eval_mm(solved_pts))) for hc in hard_constraints]
    return solved_pts, hard_errs


@dataclass
class SolverOutput:
    model: HouseModel
    max_residual_mm: float
    conflicts: list[str] = field(default_factory=list)
    unconstrained_rooms: list[str] = field(default_factory=list)
    elapsed_ms: float = 0.0


def compute_unconstrained_rooms(model: HouseModel, level_id: str) -> list[str]:
    """Identify rooms whose width or length lies in the constraint Jacobian null space."""
    graph = build_wall_graph(model, level_id)
    n = len(graph.nodes)
    if n == 0:
        return []
    hard = _build_hard_constraints(model, graph, level_id)
    level_walls = [w for w in model.walls if w.level == level_id]

    pts = np.array(graph.nodes, dtype=float)
    eps = 1e-3

    # Numerical Jacobian of hard + ortho + gauge constraints
    def eval_constraints(p: np.ndarray) -> list[float]:
        out: list[float] = [hc.eval_mm(p) for hc in hard]
        for w in level_walls:
            if w.id not in graph.wall_to_nodes:
                continue
            i0, i1 = graph.wall_to_nodes[w.id]
            dx = abs(graph.nodes[i1][0] - graph.nodes[i0][0])
            dy = abs(graph.nodes[i1][1] - graph.nodes[i0][1])
            if dy <= dx * 0.15:
                out.append(p[i1, 1] - p[i0, 1])
            elif dx <= dy * 0.15:
                out.append(p[i1, 0] - p[i0, 0])
        out.append(p[0, 0] - pts[0, 0])
        out.append(p[0, 1] - pts[0, 1])
        return out

    base = np.array(eval_constraints(pts), dtype=float)
    if len(base) == 0:
        return [r.id for r in model.rooms if r.level == level_id]

    jac = np.zeros((len(base), 2 * n), dtype=float)
    for k in range(2 * n):
        p_pert = pts.reshape(-1).copy()
        p_pert[k] += eps
        val = np.array(eval_constraints(p_pert.reshape((n, 2))), dtype=float)
        jac[:, k] = (val - base) / eps

    # SVD null space
    _, s, vt = np.linalg.svd(jac, full_matrices=True)
    tol = 1e-5 * max(jac.shape) * (s[0] if len(s) > 0 else 1.0)
    rank = int(np.sum(s > tol))
    null_basis = vt[rank:, :]  # shape (null_dim, 2*n)

    unconstrained: list[str] = []
    for r in model.rooms:
        if r.level != level_id:
            continue
        is_free = False
        for axis in ("x", "y"):
            pair = _room_span_pair(model, graph, r.id, axis)
            if pair is None:
                is_free = True
                break
            lo_ns, hi_ns, _ = pair
            cidx = 0 if axis == "x" else 1
            grad = np.zeros(2 * n, dtype=float)
            for idx in hi_ns:
                grad[2 * idx + cidx] += 1.0 / len(hi_ns)
            for idx in lo_ns:
                grad[2 * idx + cidx] -= 1.0 / len(lo_ns)
            if null_basis.shape[0] > 0:
                proj = np.linalg.norm(null_basis @ grad)
                if proj > 1e-3:
                    is_free = True
                    break
        if is_free:
            unconstrained.append(r.id)
    return unconstrained


def solve_house_model(model: HouseModel) -> SolverOutput:
    t0 = time.perf_counter()
    hm = model.model_copy(deep=True)
    max_res = 0.0
    all_conflicts: list[str] = []
    all_unconstrained: list[str] = []

    for lvl in hm.levels:
        graph = build_wall_graph(hm, lvl.id)
        if not graph.nodes:
            continue
        hard = _build_hard_constraints(hm, graph, lvl.id)
        solved_pts, errs = _solve_system(hm, graph, lvl.id, hard)
        if errs:
            max_res = max(max_res, max(errs))

        # Conflict detection with leave-one-out suspect ranking
        suspects = [
            (i, hc, errs[i])
            for i, hc in enumerate(hard)
            if errs[i] > max(25.0, 0.01 * hc.dim.value)
        ]
        if suspects:
            best_drop = -1.0
            prime_id = suspects[0][1].dim.id
            total_err = sum(errs)
            for idx, hc, _ in suspects:
                reduced = [h for j, h in enumerate(hard) if j != idx]
                _, r_errs = _solve_system(hm, graph, lvl.id, reduced)
                drop = total_err - sum(r_errs)
                if drop > best_drop:
                    best_drop = drop
                    prime_id = hc.dim.id
            all_conflicts.append(prime_id)

        # Update wall coordinates (respecting locked walls)
        for w in hm.walls:
            if w.level != lvl.id or w.locked:
                continue
            if w.id in graph.wall_to_nodes:
                i0, i1 = graph.wall_to_nodes[w.id]
                w.start = (round(float(solved_pts[i0, 0]), 1), round(float(solved_pts[i0, 1]), 1))
                w.end = (round(float(solved_pts[i1, 0]), 1), round(float(solved_pts[i1, 1]), 1))

        # Update axis-aligned room polygons proportionally from wall graph
        wall_map = {w.id: w for w in hm.walls if w.level == lvl.id}
        for r in hm.rooms:
            if r.level != lvl.id or r.locked:
                continue
            xs = [p[0] for p in r.polygon]
            ys = [p[1] for p in r.polygon]
            if not xs or not ys:
                continue
            # Snap room bbox to surrounding solved walls if boundaryWalls are present
            if r.boundaryWalls:
                bws = [wall_map[wid] for wid in r.boundaryWalls if wid in wall_map]
                v_walls = [w for w in bws if abs(w.end[0] - w.start[0]) < 100]
                h_walls = [w for w in bws if abs(w.end[1] - w.start[1]) < 100]
                if len(v_walls) >= 2 and len(h_walls) >= 2:
                    v_sorted = sorted(v_walls, key=lambda w: (w.start[0] + w.end[0]) / 2)
                    h_sorted = sorted(h_walls, key=lambda w: (w.start[1] + w.end[1]) / 2)
                    wl, wr = v_sorted[0], v_sorted[-1]
                    wb, wt = h_sorted[0], h_sorted[-1]
                    x0 = (wl.start[0] + wl.end[0]) / 2 + wl.thickness / 2
                    x1 = (wr.start[0] + wr.end[0]) / 2 - wr.thickness / 2
                    y0 = (wb.start[1] + wb.end[1]) / 2 + wb.thickness / 2
                    y1 = (wt.start[1] + wt.end[1]) / 2 - wt.thickness / 2
                    if x1 > x0 and y1 > y0:
                        r.polygon = [
                            (round(x0, 1), round(y0, 1)),
                            (round(x1, 1), round(y0, 1)),
                            (round(x1, 1), round(y1, 1)),
                            (round(x0, 1), round(y1, 1)),
                        ]

        all_unconstrained.extend(compute_unconstrained_rooms(hm, lvl.id))

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    if hm.meta is None:
        hm.meta = Meta()
    hm.meta.solveReport = SolveReport(
        maxResidualMm=round(max_res, 2),
        conflicts=all_conflicts,
        unconstrained=all_unconstrained,
    )
    return SolverOutput(
        model=hm,
        max_residual_mm=max_res,
        conflicts=all_conflicts,
        unconstrained_rooms=all_unconstrained,
        elapsed_ms=elapsed_ms,
    )
