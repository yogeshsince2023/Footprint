// Route planner for services: pipes and cables follow walls, use doors where they can, and share trunks.
// Grid (100 mm) over one level; Dijkstra with a turn penalty; cells already used by an earlier run of the same
// family cost a quarter, so branches join a trunk instead of each running alone from the source.
// Pure code (mm, plan x/y), unit-tested.

const CELL = 100;
const DOORS = new Set(["door", "french_door", "sliding_door"]);

function inPoly(x, y, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const segD = (px, py, a, b) => {
  const l2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2, t = l2 ? Math.max(0, Math.min(1, ((px - a[0]) * (b[0] - a[0]) + (py - a[1]) * (b[1] - a[1])) / l2)) : 0;
  return Math.hypot(px - (a[0] + t * (b[0] - a[0])), py - (a[1] + t * (b[1] - a[1])));
};

class Heap { // min-heap on [cost, id]
  constructor() { this.a = []; }
  push(c, v) { const a = this.a; a.push([c, v]); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() { const a = this.a, top = a[0], last = a.pop(); if (a.length) { a[0] = last; let i = 0; for (;;) { let l = 2 * i + 1, r = l + 1, m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } } return top; }
  get size() { return this.a.length; }
}

// per-kind cost of one cell: [inside room near a wall, inside room far from a wall, outside, through a door, through a wall]
const COST = {
  wire: [1, 2.2, 5, 2, 14],
  supply: [1, 3, 8, 8, 40],
  drain: [1, 3, 2.5, 10, 40],
  pipe: [1.5, 4, 1, 12, 20],
  duct: [1.2, 2.5, 4, 3, 18],
};

/** Router for one level of the model. */
export function makeRouter(model, levelId) {
  const walls = model.walls.filter((w) => w.level === levelId);
  const rooms = model.rooms.filter((r) => r.level === levelId && r.polygon?.length);
  const pts = walls.flatMap((w) => [w.start, w.end]);
  const x0 = Math.min(...pts.map((p) => p[0])) - 4000, y0 = Math.min(...pts.map((p) => p[1])) - 4000;
  const W = Math.ceil((Math.max(...pts.map((p) => p[0])) + 4000 - x0) / CELL), H = Math.ceil((Math.max(...pts.map((p) => p[1])) + 4000 - y0) / CELL);
  const N = W * H, wall = new Uint8Array(N), door = new Uint8Array(N), room = new Uint8Array(N);
  const cx = (i) => x0 + ((i % W) + 0.5) * CELL, cy = (i) => y0 + (Math.floor(i / W) + 0.5) * CELL;
  const gi = (x, y) => Math.min(H - 1, Math.max(0, Math.floor((y - y0) / CELL))) * W + Math.min(W - 1, Math.max(0, Math.floor((x - x0) / CELL)));

  const doorsOf = new Map();
  for (const o of model.openings) if (DOORS.has(o.type)) { const w = walls.find((q) => q.id === o.wall); if (w) (doorsOf.get(w.id) ?? doorsOf.set(w.id, []).get(w.id)).push(o); }
  for (const w of walls) {
    const len = Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]), ux = (w.end[0] - w.start[0]) / len, uy = (w.end[1] - w.start[1]) / len, half = w.thickness / 2;
    const bx0 = Math.min(w.start[0], w.end[0]) - half, bx1 = Math.max(w.start[0], w.end[0]) + half, by0 = Math.min(w.start[1], w.end[1]) - half, by1 = Math.max(w.start[1], w.end[1]) + half;
    for (let y = by0; y <= by1; y += CELL / 2) for (let x = bx0; x <= bx1; x += CELL / 2) {
      if (segD(x, y, w.start, w.end) > half) continue;
      const i = gi(x, y); wall[i] = 1;
      for (const o of doorsOf.get(w.id) ?? []) { const a = o.offsetMode === "ratio" ? o.offset * len : o.offset, t = (x - w.start[0]) * ux + (y - w.start[1]) * uy; if (t >= a && t <= a + o.width) door[i] = 1; }
    }
  }
  rooms.forEach((r, k) => { const b = r.polygon; const bx0 = Math.min(...b.map((p) => p[0])), bx1 = Math.max(...b.map((p) => p[0])), by0 = Math.min(...b.map((p) => p[1])), by1 = Math.max(...b.map((p) => p[1])); for (let y = by0; y <= by1; y += CELL) for (let x = bx0; x <= bx1; x += CELL) if (inPoly(x, y, b)) room[gi(x, y)] = k + 1; });
  // distance (in cells) to the nearest wall, by two-pass chamfer
  const dw = new Int16Array(N).fill(999);
  for (let i = 0; i < N; i++) if (wall[i]) dw[i] = 0;
  for (let i = 0; i < N; i++) { const x = i % W, y = (i / W) | 0; if (x > 0) dw[i] = Math.min(dw[i], dw[i - 1] + 1); if (y > 0) dw[i] = Math.min(dw[i], dw[i - W] + 1); }
  for (let i = N - 1; i >= 0; i--) { const x = i % W, y = (i / W) | 0; if (x < W - 1) dw[i] = Math.min(dw[i], dw[i + 1] + 1); if (y < H - 1) dw[i] = Math.min(dw[i], dw[i + W] + 1); }

  const used = {}; // family -> Uint8Array
  const cellCost = (kind, i) => { const c = COST[kind]; if (wall[i]) return door[i] ? c[3] : c[4]; if (!room[i]) return c[2]; return dw[i] <= 4 ? c[0] : c[1]; };

  /** Cheapest path a -> b as a simplified polyline [[x,y],...] in mm. family lets runs of one system share a trunk. */
  function route(kind, a, b, family = kind) {
    const use = (used[family] ??= new Uint8Array(N));
    const s = gi(a[0], a[1]), t = gi(b[0], b[1]);
    const D = new Float64Array(N * 4).fill(Infinity), prev = new Int32Array(N * 4).fill(-1), hp = new Heap();
    for (let d = 0; d < 4; d++) { D[s * 4 + d] = 0; hp.push(0, s * 4 + d); }
    const dx = [1, 0, -1, 0], dy = [0, 1, 0, -1];
    let end = -1;
    while (hp.size) {
      const [c, st] = hp.pop(); if (c > D[st]) continue;
      const i = st >> 2, d = st & 3; if (i === t) { end = st; break; }
      const x = i % W, y = (i / W) | 0;
      for (let nd = 0; nd < 4; nd++) {
        const nx = x + dx[nd], ny = y + dy[nd]; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx, step = cellCost(kind, j) * (use[j] ? 0.25 : 1) + (nd === d ? 0 : 1.5), nc = c + step, ns = j * 4 + nd;
        if (nc < D[ns]) { D[ns] = nc; prev[ns] = st; hp.push(nc, ns); }
      }
    }
    if (end < 0) { if (process.env.RT_DEBUG) console.error("unreachable", a, b, s, t, W, H); return [a, b]; }
    const cells = []; for (let st = end; st >= 0; st = prev[st]) cells.push(st >> 2);
    cells.reverse(); for (const i of cells) use[i] = 1;
    const q = cells.map((i) => [cx(i), cy(i)]);
    // join the exact end points to the grid path with right angles, never a diagonal
    const join = (e, c, n) => (!n || n[1] === c[1] ? [e[0], c[1]] : [c[0], e[1]]);
    const all = [[a[0], a[1]], join(a, q[0], q[1]), ...q, join(b, q[q.length - 1], q[q.length - 2]), [b[0], b[1]]];
    const p = all.filter((v, k) => !k || v[0] !== all[k - 1][0] || v[1] !== all[k - 1][1]);
    const out = [p[0]]; // drop points that sit on a straight line
    for (let k = 1; k < p.length - 1; k++) { const u = out[out.length - 1], v = p[k], w = p[k + 1]; if ((v[0] - u[0]) * (w[1] - v[1]) - (v[1] - u[1]) * (w[0] - v[0]) !== 0) out.push(v); }
    out.push(p[p.length - 1]);
    return out.map((q) => [Math.round(q[0]), Math.round(q[1])]);
  }
  return { route, isWall: (x, y) => !!wall[gi(x, y)] };
}

export const pathLength = (p) => p.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0);
