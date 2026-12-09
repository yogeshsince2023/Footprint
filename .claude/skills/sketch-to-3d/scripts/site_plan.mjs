// Pure planning code for the viewer: walk entry, lot extras (driveway, patio, pool, fence, trees),
// auto-furniture and the guided-tour path. Input is a HouseModel (mm, plan x/y); output is in metres
// in three.js coordinates (x = plan x, z = -plan y, y up). No three.js needed, so it is unit-tested with node --test.
const DOOR_KINDS = ["door", "french_door", "sliding_door"];
const min = (a) => Math.min(...a), max = (a) => Math.max(...a);
const bboxOf = (pts) => ({ x0: min(pts.map((p) => p[0])), x1: max(pts.map((p) => p[0])), y0: min(pts.map((p) => p[1])), y1: max(pts.map((p) => p[1])) });
const rng = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

function inPoly([x, y], poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const polyArea = (p) => Math.abs(p.reduce((s, q, i) => s + q[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * q[1], 0)) / 2;

function openingCentre(model, o) {
  const w = model.walls.find((x) => x.id === o.wall);
  if (!w) return null;
  const len = Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]);
  const t = ((o.offsetMode === "ratio" ? o.offset * len : o.offset) + o.width / 2) / len;
  return { x: w.start[0] + (w.end[0] - w.start[0]) * t, y: w.start[1] + (w.end[1] - w.start[1]) * t, nx: -(w.end[1] - w.start[1]) / len, ny: (w.end[0] - w.start[0]) / len, wall: w, width: o.width };
}

const groundLevel = (model) => model.levels.find((l) => l.index === 0) ?? model.levels[0];

/** First ground-floor door on an exterior wall: a point 1.4 m outside it and the direction into the door (three coords). */
export function entryPoint(model) {
  const g = groundLevel(model).id;
  const cs = model.walls.flatMap((w) => [w.start, w.end]);
  const cx = cs.reduce((a, p) => a + p[0], 0) / cs.length, cy = cs.reduce((a, p) => a + p[1], 0) / cs.length;
  const doors = model.openings.filter((o) => DOOR_KINDS.includes(o.kind) && model.walls.find((w) => w.id === o.wall)?.level === g);
  const d = doors.find((o) => model.walls.find((w) => w.id === o.wall).kind === "exterior") ?? doors[0];
  if (!d) return null;
  const c = openingCentre(model, d);
  let { nx, ny } = c;
  if (nx * (cx - c.x) + ny * (cy - c.y) > 0) { nx = -nx; ny = -ny; } // point away from the building centre
  const m = 1400;
  return { x: (c.x + nx * m) / 1000, z: -(c.y + ny * m) / 1000, fx: -nx, fz: ny, doorId: d.id, px: c.x, py: c.y };
}

/** Lot extras around the ground-floor footprint. Front = the side of the entry door. */
export function planSite(model, entry, opts = {}) {
  const o = { drive: true, patio: true, fence: true, pool: false, trees: 6, ...opts };
  const g = groundLevel(model);
  const gw = model.walls.filter((w) => w.level === g.id);
  const th = max(gw.map((w) => w.thickness)) / 2;
  const f = bboxOf(gw.flatMap((w) => [w.start, w.end]));
  const fp = { x0: f.x0 - th, x1: f.x1 + th, y0: f.y0 - th, y1: f.y1 + th };
  let out = entry ? [-entry.fx, entry.fz] : [0, -1]; // outward (towards the road) in plan
  out = Math.abs(out[0]) >= Math.abs(out[1]) ? [Math.sign(out[0]), 0] : [0, Math.sign(out[1])];
  const pv = [-out[1], out[0]];
  const corners = [[fp.x0, fp.y0], [fp.x1, fp.y0], [fp.x0, fp.y1], [fp.x1, fp.y1]];
  const A = corners.map((c) => c[0] * out[0] + c[1] * out[1]), B = corners.map((c) => c[0] * pv[0] + c[1] * pv[1]);
  const a0 = min(A), a1 = max(A), b0 = min(B), b1 = max(B), bc = (b0 + b1) / 2;
  const bd = entry ? entry.px * pv[0] + entry.py * pv[1] : bc;
  const front = 6000, side = 3500, back = o.pool ? 9500 : 5000;
  const plot = { a0: a0 - back, a1: a1 + front, b0: b0 - side, b1: b1 + side };
  const P = (a, b) => [a * out[0] + b * pv[0], a * out[1] + b * pv[1]];
  const R = (r) => { const c = [P(r.a0, r.b0), P(r.a1, r.b1)], xs = c.map((q) => q[0] / 1000), zs = c.map((q) => -q[1] / 1000); return { x0: min(xs), x1: max(xs), z0: min(zs), z1: max(zs) }; };
  const house = { a0, a1, b0, b1 };
  const patioW = Math.min(6000, b1 - b0);
  const rects = {
    drive: o.drive ? { a0: a1, a1: plot.a1, b0: bd - 1500, b1: bd + 1500 } : null,
    patio: o.patio ? { a0: a0 - 3500, a1: a0, b0: bc - patioW / 2, b1: bc + patioW / 2 } : null,
    pool: o.pool ? { a0: a0 - 7500, a1: a0 - 4500, b0: bc - 3000, b1: bc + 3000 } : null,
  };
  // Fence 300 mm inside the plot edge; the front edge has a 3.6 m gate gap at the driveway.
  const i = 300, fa0 = plot.a0 + i, fa1 = plot.a1 - i, fb0 = plot.b0 + i, fb1 = plot.b1 - i;
  const seg = (aa, ab, ba, bb) => { const [x0, y0] = P(aa, ab), [x1, y1] = P(ba, bb); return { x0: x0 / 1000, z0: -y0 / 1000, x1: x1 / 1000, z1: -y1 / 1000 }; };
  const fence = !o.fence ? [] : [
    seg(fa0, fb0, fa0, fb1), seg(fa0, fb0, fa1, fb0), seg(fa0, fb1, fa1, fb1),
    seg(fa1, fb0, fa1, bd - 1800), seg(fa1, bd + 1800, fa1, fb1),
  ];
  // Trees: deterministic spots near the fence, away from the house, driveway, patio and pool.
  const avoid = [house, rects.drive, rects.patio, rects.pool].filter(Boolean).map((r) => ({ a0: r.a0 - 1800, a1: r.a1 + 1800, b0: r.b0 - 1800, b1: r.b1 + 1800 }));
  const cand = [];
  for (let k = 0; k < 5; k++) cand.push([plot.a0 + 1500, plot.b0 + 1500 + (k * (plot.b1 - plot.b0 - 3000)) / 4]);
  for (const fr of [0.3, 0.5, 0.7, 0.9]) for (const bb of [plot.b0 + 1500, plot.b1 - 1500]) cand.push([plot.a0 + fr * (plot.a1 - plot.a0), bb]);
  const rand = rng(7);
  const order = cand.map((c) => [rand(), c]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
  const trees = [];
  for (const [a, b] of order) {
    if (trees.length >= o.trees) break;
    if (avoid.some((r) => a > r.a0 && a < r.a1 && b > r.b0 && b < r.b1)) continue;
    const [x, y] = P(a, b);
    trees.push({ x: x / 1000, z: -y / 1000, h: 3.5 + rand() * 2, r: 1.3 + rand() * 0.8 });
  }
  return {
    plot: R(plot), drive: rects.drive && R(rects.drive), patio: rects.patio && R(rects.patio), pool: rects.pool && R(rects.pool),
    fence, trees, front: out,
  };
}

// ---- furniture -------------------------------------------------------------------------------
const hitsZone = (r, zs) => zs.some((z) => { const dx = Math.max(r.x0 - z.x, 0, z.x - r.x1), dy = Math.max(r.y0 - z.y, 0, z.y - r.y1); return Math.hypot(dx, dy) < z.r; });
const overlaps = (r, placed) => placed.some((p) => r.x0 < p.x1 && r.x1 > p.x0 && r.y0 < p.y1 && r.y1 > p.y0);
function rectFor(b, side, along, w, d) {
  if (side === "S") return { x0: along - w / 2, x1: along + w / 2, y0: b.y0, y1: b.y0 + d };
  if (side === "N") return { x0: along - w / 2, x1: along + w / 2, y0: b.y1 - d, y1: b.y1 };
  if (side === "W") return { x0: b.x0, x1: b.x0 + d, y0: along - w / 2, y1: along + w / 2 };
  return { x0: b.x1 - d, x1: b.x1, y0: along - w / 2, y1: along + w / 2 };
}
const sideLen = (b, s) => (s === "S" || s === "N" ? b.x1 - b.x0 : b.y1 - b.y0);
const otherLen = (b, s) => (s === "S" || s === "N" ? b.y1 - b.y0 : b.x1 - b.x0);
const inward = { S: [0, 1], N: [0, -1], W: [1, 0], E: [-1, 0] };
const clearOf = (r, zs) => min([1e9, ...zs.map((z) => Math.hypot((r.x0 + r.x1) / 2 - z.x, (r.y0 + r.y1) / 2 - z.y))]);

/** Put a w x d piece against a wall, away from doors and other pieces; null if nothing fits. */
function placeAgainst(b, w, d, placed, zs, { sides = ["S", "N", "W", "E"], walk = 900 } = {}) {
  let best = null;
  for (const s of sides) {
    if (w > sideLen(b, s) - 200 || d + walk > otherLen(b, s)) continue;
    const lo = s === "S" || s === "N" ? b.x0 : b.y0;
    for (const fr of [0.5, 0.25, 0.75, 0.1, 0.9]) {
      const along = lo + w / 2 + fr * (sideLen(b, s) - w), r = rectFor(b, s, along, w, d);
      if (hitsZone(r, zs) || overlaps(r, placed)) continue;
      const score = clearOf(r, zs) + (fr === 0.5 ? 1 : 0);
      if (!best || score > best.score) best = { r, side: s, score, along };
    }
  }
  return best;
}
const ahead = (hit, gap, d2, w2) => { // a w2 x d2 piece in front of a placed piece
  const [ix, iy] = inward[hit.side], c = hit.r, cx = (c.x0 + c.x1) / 2, cy = (c.y0 + c.y1) / 2;
  const dd = (c.x1 - c.x0 > c.y1 - c.y0 ? c.y1 - c.y0 : c.x1 - c.x0), off = dd / 2 + gap + d2 / 2;
  const px = cx + ix * off, py = cy + iy * off, horiz = hit.side === "S" || hit.side === "N";
  return horiz ? { x0: px - w2 / 2, x1: px + w2 / 2, y0: py - d2 / 2, y1: py + d2 / 2 } : { x0: px - d2 / 2, x1: px + d2 / 2, y0: py - w2 / 2, y1: py + w2 / 2 };
};

export function planFurniture(model) {
  const items = [], notes = [];
  const lvl = new Map(model.levels.map((l) => [l.id, l.elevation / 1000]));
  const doors = model.openings.filter((o) => DOOR_KINDS.includes(o.kind)).map((o) => openingCentre(model, o)).filter(Boolean);
  for (const room of model.rooms) {
    const b = bboxOf(room.polygon), w = b.x1 - b.x0, h = b.y1 - b.y0, area = w * h, m = Math.min(w, h);
    if (!["bedroom", "living", "dining", "kitchen", "study"].includes(room.type)) continue;
    if (polyArea(room.polygon) / area < 0.85) { notes.push(`${room.name}: not a simple rectangle, no furniture placed`); continue; }
    const zs = doors.filter((d) => d.wall.level === room.level && Math.hypot(Math.max(b.x0 - d.x, 0, d.x - b.x1), Math.max(b.y0 - d.y, 0, d.y - b.y1)) < 450).map((d) => ({ x: d.x, y: d.y, r: d.width / 2 + 700 }));
    const y0 = lvl.get(room.level) ?? 0, placed = [];
    const box = (r, dy, hh, color, kind) => items.push({ kind, room: room.id, x0: r.x0 / 1000, x1: r.x1 / 1000, z0: -r.y1 / 1000, z1: -r.y0 / 1000, y0: y0 + dy, h: hh, color });
    const add = (hit) => { placed.push(hit.r); return hit; };
    const sofaLike = (hit, color, seatH, backH) => {
      const r = hit.r, t = 220;
      box(r, 0, seatH, color, "sofa");
      const bk = hit.side === "S" ? { ...r, y1: r.y0 + t } : hit.side === "N" ? { ...r, y0: r.y1 - t } : hit.side === "W" ? { ...r, x1: r.x0 + t } : { ...r, x0: r.x1 - t };
      box(bk, seatH, backH - seatH, color, "sofa");
    };
    if (room.type === "bedroom") {
      const bw = area >= 12e6 && m >= 3300 ? 1800 : area >= 9e6 && m >= 2800 ? 1500 : m >= 2400 ? 1000 : 0;
      const hit = bw && placeAgainst(b, bw, 2000, placed, zs);
      if (!hit) { notes.push(`${room.name}: too small for a bed with a clear walkway`); continue; }
      add(hit);
      const r = hit.r;
      box(r, 0, 0.3, 0x8b6b4a, "bed"); box(shrink(r, 40), 0.3, 0.22, 0xf3efe6, "bed");
      const pw = (bw - 300) / 2, horiz = hit.side === "S" || hit.side === "N";
      for (const k of [0, 1]) {
        const cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2, off = (k ? 1 : -1) * (pw / 2 + 60);
        const pr = horiz ? { x0: cx + off - pw / 2, x1: cx + off + pw / 2, y0: hit.side === "S" ? r.y0 + 100 : r.y1 - 500, y1: hit.side === "S" ? r.y0 + 500 : r.y1 - 100 }
          : { y0: cy + off - pw / 2, y1: cy + off + pw / 2, x0: hit.side === "W" ? r.x0 + 100 : r.x1 - 500, x1: hit.side === "W" ? r.x0 + 500 : r.x1 - 100 };
        box(pr, 0.52, 0.12, 0xffffff, "pillow");
      }
      for (const k of [-1, 1]) { // bedside tables
        const along = hit.along + k * (bw / 2 + 250), r2 = rectFor(b, hit.side, along, 450, 400);
        if (!hitsZone(r2, zs) && !overlaps(r2, placed) && along - 225 > (horiz ? b.x0 : b.y0) && along + 225 < (horiz ? b.x1 : b.y1)) { placed.push(r2); box(r2, 0, 0.45, 0x8b6b4a, "table"); }
      }
      if (area >= 9e6) { const wd = placeAgainst(b, 1800, 600, placed, zs, { walk: 800 }); if (wd) { add(wd); box(wd.r, 0, 2.1, 0xb9a688, "wardrobe"); } }
    } else if (room.type === "living") {
      const sofa = m >= 2600 && placeAgainst(b, 2100, 900, placed, zs, { walk: 1200 });
      if (!sofa) { notes.push(`${room.name}: too small for a 3-seat sofa with a walkway`); continue; }
      add(sofa); sofaLike(sofa, 0x6d7a8c, 0.42, 0.85);
      const ct = ahead(sofa, 500, 500, 1000);
      if (!hitsZone(ct, zs) && !overlaps(ct, placed)) { placed.push(ct); box(ct, 0, 0.4, 0xa77b50, "table"); }
      const opp = { S: "N", N: "S", W: "E", E: "W" }[sofa.side];
      const tv = placeAgainst(b, 1600, 400, placed, zs, { sides: [opp], walk: 1500 });
      if (tv) { add(tv); box(tv.r, 0, 0.5, 0x3a3631, "tv"); box(shrinkAlong(tv.r, tv.side, 1100, 40), 0.6, 0.65, 0x111111, "tv"); }
    } else if (room.type === "dining") {
      const tw = area >= 12e6 ? 1800 : 1500, cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
      const horiz = w >= h, t = horiz ? { x0: cx - tw / 2, x1: cx + tw / 2, y0: cy - 450, y1: cy + 450 } : { x0: cx - 450, x1: cx + 450, y0: cy - tw / 2, y1: cy + tw / 2 };
      if (m < 2400 || hitsZone(grow(t, 600), zs)) { notes.push(`${room.name}: no clear space for a dining table`); continue; }
      placed.push(t); box(t, 0.72, 0.04, 0xa77b50, "table"); box(shrink(t, 380), 0, 0.72, 0x8b6b4a, "table");
      for (const s of [-1, 1]) for (const k of [-1, 1]) {
        const c = horiz ? { x0: cx + k * tw / 4 - 225, x1: cx + k * tw / 4 + 225, y0: cy + s * 650 - 225, y1: cy + s * 650 + 225 } : { y0: cy + k * tw / 4 - 225, y1: cy + k * tw / 4 + 225, x0: cx + s * 650 - 225, x1: cx + s * 650 + 225 };
        box(c, 0, 0.45, 0x6b5a45, "chair");
      }
    } else if (room.type === "kitchen") {
      const longest = Math.max(w, h);
      const hit = m >= 1800 && placeAgainst(b, Math.min(3200, longest - 800), 600, placed, zs, { walk: 1000 });
      if (!hit) { notes.push(`${room.name}: too narrow for a kitchen counter`); continue; }
      add(hit); box(hit.r, 0, 0.88, 0xe8e4da, "counter"); box(hit.r, 0.88, 0.04, 0x555555, "counter");
    } else if (room.type === "study") {
      const hit = m >= 2000 && placeAgainst(b, 1400, 650, placed, zs, { walk: 900 });
      if (!hit) { notes.push(`${room.name}: too small for a desk`); continue; }
      add(hit); box(hit.r, 0.72, 0.04, 0xa77b50, "desk"); box(hit.r, 0, 0.72, 0x8b6b4a, "desk");
      const ch = ahead(hit, 100, 450, 450); if (!hitsZone(ch, zs)) box(ch, 0, 0.45, 0x333333, "chair");
    }
  }
  return { items, notes };
}
const shrink = (r, e) => ({ x0: r.x0 + e, x1: r.x1 - e, y0: r.y0 + e, y1: r.y1 - e });
const grow = (r, e) => shrink(r, -e);
const shrinkAlong = (r, side, w, t) => { // thin w-wide slab centred on r, t thick, against the wall side
  const cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
  return side === "S" || side === "N" ? { x0: cx - w / 2, x1: cx + w / 2, y0: cy - t / 2, y1: cy + t / 2 } : { x0: cx - t / 2, x1: cx + t / 2, y0: cy - w / 2, y1: cy + w / 2 };
};

// ---- guided tour -----------------------------------------------------------------------------
/** Path (three coords, eye height) from outside the entry door through connected ground-floor rooms, <= budget metres. */
export function planTour(model, entry, budgetM = 30) {
  if (!entry) return { pts: [], rooms: [], length: 0 };
  const g = groundLevel(model), eye = g.elevation / 1000 + 1.6;
  const rooms = model.rooms.filter((r) => r.level === g.id).map((r) => ({ id: r.id, b: bboxOf(r.polygon), poly: r.polygon, area: polyArea(r.polygon) }));
  const edges = [];
  for (const op of model.openings) {
    if (!DOOR_KINDS.includes(op.kind)) continue;
    const c = openingCentre(model, op);
    if (!c || c.wall.level !== g.id) continue;
    const pos = rooms.find((r) => inPoly([c.x + c.nx * 700, c.y + c.ny * 700], r.poly)), neg = rooms.find((r) => inPoly([c.x - c.nx * 700, c.y - c.ny * 700], r.poly));
    if (pos || neg) edges.push({ id: op.id, c, pos: pos?.id ?? null, neg: neg?.id ?? null });
  }
  const centre = (r) => [(r.b.x0 + r.b.x1) / 2, (r.b.y0 + r.b.y1) / 2];
  const byId = new Map(rooms.map((r) => [r.id, r]));
  const start = edges.find((e) => e.id === entry.doorId);
  if (!start) return { pts: [], rooms: [], length: 0 };
  const pts = [[entry.x * 1000, -entry.z * 1000]], visited = new Set(), seen = [];
  const through = (e, fromSide) => { // points to walk through door e, starting on side "pos" or "neg" of the wall normal
    const dir = fromSide === "pos" ? [-e.c.nx, -e.c.ny] : [e.c.nx, e.c.ny];
    return [[e.c.x - dir[0] * 600, e.c.y - dir[1] * 600], [e.c.x, e.c.y], [e.c.x + dir[0] * 600, e.c.y + dir[1] * 600]];
  };
  const visit = (id, via) => {
    visited.add(id); seen.push(id);
    pts.push(centre(byId.get(id)));
    const next = edges.filter((e) => e !== via && (e.pos === id || e.neg === id)).map((e) => ({ e, to: e.pos === id ? e.neg : e.pos }))
      .filter((n) => n.to && !visited.has(n.to)).sort((p, q) => byId.get(q.to).area - byId.get(p.to).area);
    for (const { e, to } of next) {
      if (visited.has(to)) continue;
      pts.push(...through(e, e.pos === id ? "pos" : "neg")); visit(to, e); pts.push(...through(e, e.pos === to ? "pos" : "neg")); pts.push(centre(byId.get(id)));
    }
  };
  const inside = start.pos ?? start.neg;
  pts.push(...through(start, inside === start.pos ? "neg" : "pos")); // from outside, through the entry door
  visit(inside, start);
  // trim to the budget, drop near-duplicates
  const clean = [], cut = budgetM * 1000;
  let len = 0;
  for (const p of pts) {
    const last = clean[clean.length - 1];
    if (last) { const d = Math.hypot(p[0] - last[0], p[1] - last[1]); if (d < 50) continue; if (len + d > cut) break; len += d; }
    clean.push(p);
  }
  return { pts: clean.map(([x, y]) => [x / 1000, eye, -y / 1000]), rooms: seen, length: len / 1000 };
}
