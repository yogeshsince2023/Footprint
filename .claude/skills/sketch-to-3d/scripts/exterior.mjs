// Exterior kit planner: everything a "full house" needs that the bundled geometry core does not draw.
// Pitched roofs (gable / hip / shed), columns, porch and car-port canopies with pillars, balconies with railings,
// projections (chajja, canopy, band, fin, pergola), entry steps, a car ramp and parapet coping.
// Pure code (mm, plan x/y), unit-tested. exterior_view.js turns the result into three.js meshes in the viewer.
import { entryPoint } from "./site_plan.mjs";

const OPEN_AIR = new Set(["porch", "parking", "sitout"]);
const sum = (a) => a.reduce((s, x) => s + x, 0);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const bbox = (p) => ({ x0: Math.min(...p.map((q) => q[0])), x1: Math.max(...p.map((q) => q[0])), y0: Math.min(...p.map((q) => q[1])), y1: Math.max(...p.map((q) => q[1])) });
const area = (p) => Math.abs(sum(p.map((q, i) => q[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * q[1]))) / 2;
const segDist = (p, a, b) => { const l2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2, t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l2)) : 0; return dist(p, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); };
function inPoly([x, y], poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; }
  return c;
}
const top = (lv) => lv.elevation + lv.floorToFloor;

/** Is the plan point against a wall of this level? */
const nearWall = (model, level, p, tol = 160) => model.walls.some((w) => w.level === level && segDist(p, w.start, w.end) <= w.thickness / 2 + tol);
/** Share (0..1) of the points along a->b that sit on a wall. */
const walled = (model, level, a, b) => { let n = 0; for (let i = 0; i < 7; i++) { const t = (i + 0.5) / 7; if (nearWall(model, level, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])) n++; } return n / 7; };

export function planExterior(model) {
  const lv = new Map(model.levels.map((l) => [l.id, l]));
  const out = { roofs: [], hideParapet: [], coping: [], columns: [], canopies: [], railings: [], projections: [], steps: [], ramps: [], notes: [] };
  const all = model.walls.flatMap((w) => [w.start, w.end]);
  const centre = [sum(all.map((p) => p[0])) / all.length, sum(all.map((p) => p[1])) / all.length];
  const ent = entryPoint(model), entPt = ent ? [ent.x * 1000, -ent.z * 1000] : null;

  // ----- roofs
  for (const rf of model.roofs ?? []) {
    const l = lv.get(rf.level); if (!l) continue;
    if (rf.kind === "flat") {
      const ph = rf.parapetHeight ?? 1000;
      if (ph > 0) for (let i = 0; i < rf.polygon.length; i++) { const a = rf.polygon[i], b = rf.polygon[(i + 1) % rf.polygon.length]; if (dist(a, b) > 50) out.coping.push({ a, b, y: top(l) + ph }); }
      continue;
    }
    const b = bbox(rf.polygon);
    if (area(rf.polygon) < 0.9 * (b.x1 - b.x0) * (b.y1 - b.y0)) { out.notes.push(`Roof ${rf.id} is not rectangular, so it is drawn flat. Split it into rectangles to get a pitched roof.`); continue; }
    const kind = ["gable", "hip", "shed"].includes(rf.kind) ? rf.kind : "hip"; // mansard and kerala styles fall back to a hip roof
    const w = b.x1 - b.x0, h = b.y1 - b.y0;
    out.roofs.push({ id: rf.id, kind, ...b, baseY: top(l), pitch: rf.pitch > 4 ? rf.pitch : 25, overhang: rf.overhang > 0 ? rf.overhang : 450, ridge: rf.ridgeAxis === "x" || rf.ridgeAxis === "y" ? rf.ridgeAxis : w >= h ? "x" : "y", cover: String(rf.materials?.cover ?? "tile") });
    out.hideParapet.push(rf.id);
  }

  // ----- columns from the model
  for (const c of model.columns ?? []) { const l = lv.get(c.level); if (l && c.visible !== "hide") out.columns.push({ x: c.center[0], y: c.center[1], w: c.size[0], d: c.size[1], rot: ((c.rotation ?? 0) * Math.PI) / 180, y0: l.elevation, y1: top(l) }); }

  // ----- open-air rooms: canopy slab on pillars, entry steps (porch) or a car ramp (parking)
  for (const r of model.rooms) {
    const l = lv.get(r.level); if (!l || !r.polygon?.length) continue;
    const b = bbox(r.polygon), w = b.x1 - b.x0, h = b.y1 - b.y0;
    if (OPEN_AIR.has(r.type) && area(r.polygon) >= 0.9 * w * h) {
      const corners = [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]];
      const edges = corners.map((c, i) => ({ a: c, b: corners[(i + 1) % 4] }));
      for (const e of edges) e.free = walled(model, r.level, e.a, e.b) < 0.4;
      if (!edges.some((e) => e.free)) continue;
      const mid0 = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2], hasRoof = (model.roofs ?? []).some((rf) => rf.level === r.level && inPoly(mid0, rf.polygon)); // an existing roof already covers it
      const clear = r.ceilingHeight ?? (r.type === "parking" ? 3000 : 2800), ox = 250;
      const slab = { room: r.id, x0: b.x0 - (edges[3].free ? ox : 0), x1: b.x1 + (edges[1].free ? ox : 0), y0: b.y0 - (edges[0].free ? ox : 0), y1: b.y1 + (edges[2].free ? ox : 0), y: l.elevation + clear, t: 150 };
      if (!hasRoof) out.canopies.push(slab);
      const sz = 230, inset = 160 + sz / 2;
      const spots = [];
      corners.forEach((c, i) => { // a pillar at every corner that is not tucked against a house wall
        if (nearWall(model, r.level, c, 250)) return;
        const e1 = edges[(i + 3) % 4], e2 = edges[i];
        if (!e1.free && !e2.free) return;
        spots.push([c[0] + (c[0] === b.x0 ? inset : -inset), c[1] + (c[1] === b.y0 ? inset : -inset)]);
      });
      edges.forEach((e) => { // long free edge: add pillars so no span exceeds about 3.6 m
        const len = dist(e.a, e.b); if (!e.free || len <= 4500) return;
        const n = Math.ceil(len / 3600);
        for (let k = 1; k < n; k++) { const t = k / n, px = e.a[0] + (e.b[0] - e.a[0]) * t, py = e.a[1] + (e.b[1] - e.a[1]) * t; spots.push([px + (e.a[1] === e.b[1] ? 0 : e.a[0] === b.x0 ? inset : -inset), py + (e.a[0] === e.b[0] ? 0 : e.a[1] === b.y0 ? inset : -inset)]); }
      });
      for (const s of spots) out.columns.push({ x: s[0], y: s[1], w: sz, d: sz, rot: 0, y0: l.elevation, y1: l.elevation + clear, pillar: true });
      // steps / ramp on the free edge nearest the entrance (or the longest free edge)
      const free = edges.filter((e) => e.free), key = (e) => (entPt ? dist([(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2], entPt) : -dist(e.a, e.b));
      const front = free.sort((p, q) => key(p) - key(q))[0], len = dist(front.a, front.b);
      const ux = (front.b[0] - front.a[0]) / len, uy = (front.b[1] - front.a[1]) / len;
      const nrm = [uy, -ux], away = [(front.a[0] + front.b[0]) / 2 - centre[0], (front.a[1] + front.b[1]) / 2 - centre[1]];
      const n = nrm[0] * away[0] + nrm[1] * away[1] >= 0 ? nrm : [-nrm[0], -nrm[1]]; // outward normal
      const rise = l.elevation, fm = [(front.a[0] + front.b[0]) / 2, (front.a[1] + front.b[1]) / 2];
      if (rise > 60 && r.type === "porch") {
        const k = Math.ceil(rise / 170), riser = rise / k, wd = Math.min(len - 500, 2400), tread = 300;
        for (let i = 0; i < k; i++) out.steps.push({ cx: fm[0] + n[0] * (tread * (i + 0.5) + 20), cy: fm[1] + n[1] * (tread * (i + 0.5) + 20), w: wd, d: tread, h: riser * (k - i), ang: Math.atan2(uy, ux) });
      } else if (rise > 60 && r.type === "parking") {
        const run = Math.max(1800, rise * 5);
        out.ramps.push({ cx: fm[0] + n[0] * (run / 2 + 20), cy: fm[1] + n[1] * (run / 2 + 20), w: Math.min(len - 300, 3000), run, rise, ang: Math.atan2(uy, ux), nx: n[0], ny: n[1] });
      }
    }
  }

  // ----- balconies (model list, plus open balcony rooms) with railings on edges that have no wall
  const listed = model.balconies ?? [], mid = (poly) => { const q = bbox(poly); return [(q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2]; };
  const balconies = [...listed.map((b) => ({ ...b, slab: true })), ...model.rooms.filter((r) => r.type === "balcony" && !listed.some((b) => b.level === r.level && inPoly(mid(r.polygon), b.polygon))).map((r) => ({ id: r.id, level: r.level, polygon: r.polygon, railing: "ms", slab: false }))];
  for (const b of balconies) {
    const l = lv.get(b.level); if (!l || b.railing === "none") continue;
    if (b.slab) out.canopies.push({ room: b.id, x0: bbox(b.polygon).x0, x1: bbox(b.polygon).x1, y0: bbox(b.polygon).y0, y1: bbox(b.polygon).y1, y: l.elevation, t: 150, floor: true });
    for (let i = 0; i < b.polygon.length; i++) {
      const a = b.polygon[i], c = b.polygon[(i + 1) % b.polygon.length];
      if (dist(a, c) < 300 || walled(model, b.level, a, c) >= 0.4) continue;
      out.railings.push({ a, b: c, y: l.elevation, h: b.railingHeight ?? 1050, style: b.railing ?? "ms" });
    }
  }

  // ----- projections on host walls
  for (const p of model.projections ?? []) {
    const w = model.walls.find((x) => x.id === p.hostWall), l = lv.get(p.level); if (!w || !l) continue;
    const len = dist(w.start, w.end), ux = (w.end[0] - w.start[0]) / len, uy = (w.end[1] - w.start[1]) / len;
    const c0 = [w.start[0] + ux * (p.offset + p.width / 2), w.start[1] + uy * (p.offset + p.width / 2)];
    let n = [uy, -ux]; if (n[0] * (c0[0] - centre[0]) + n[1] * (c0[1] - centre[1]) < 0) n = [-n[0], -n[1]];
    out.projections.push({ kind: p.kind, cx: c0[0] + n[0] * (w.thickness / 2 + p.depth / 2), cy: c0[1] + n[1] * (w.thickness / 2 + p.depth / 2), w: p.width, d: p.depth, y0: l.elevation + p.elevation, t: p.thickness, ang: Math.atan2(uy, ux) });
  }
  return out;
}
