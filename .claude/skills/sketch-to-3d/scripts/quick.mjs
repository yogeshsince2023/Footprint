// Compact plan spec -> full HouseModel, so the agent writes ~20 lines instead of hundreds.
//   { "name":"Office", "unit":"ft", "rooms":[ {"name":"Boss Cabin","type":"office","x":0,"y":0,"w":7,"d":9,
//       "doors":["E"], "windows":["N"], "glass":["S"]} ] }          (floors:[[rooms],[rooms]] for several storeys)
// x,y = south-west corner of the room, w,d = size, all wall centre-line to centre-line, plan y up.
// A side is "N" "S" "E" "W", or {"side":"S","at":3} (distance in unit along the side from its west/south end).
const U = { ft: 304.8, m: 1000, mm: 1 };
const SIDES = { S: [0, 0, 1, 0], N: [0, 1, 1, 1], W: [0, 0, 0, 1], E: [1, 0, 1, 1] };
const r1 = (n) => Math.round(n * 10) / 10;

export const isQuick = (m) => !!m && !m.schemaVersion && ((Array.isArray(m.rooms) && m.rooms.some((r) => "w" in r)) || Array.isArray(m.floors));

export function expandQuick(spec, base) {
  const u = U[spec.unit ?? "ft"]; if (!u) throw Error("unit must be ft, m or mm");
  const floors = spec.floors ?? [spec.rooms], ext = spec.exteriorWall ?? 230, inn = spec.wall ?? 150;
  const model = JSON.parse(JSON.stringify(base));
  Object.assign(model, { id: "hm_quick", levels: [], walls: [], openings: [], rooms: [], roofs: [], conventions: { roomSizes: "centre" } });
  let wn = 0, on = 0, rn = 0, roof;
  floors.forEach((rooms, li) => {
    const L = `L${li}`;
    const rects = rooms.map((r) => {
      for (const k of ["x", "y", "w", "d"]) if (!Number.isFinite(r[k])) throw Error(`room "${r.name}": ${k} must be a number`);
      return { ...r, x0: r1(r.x * u), y0: r1(r.y * u), x1: r1((r.x + r.w) * u), y1: r1((r.y + r.d) * u) };
    });
    model.levels.push({ id: L, name: li ? `Floor ${li}` : "Ground Floor", index: li, elevation: 450 + li * 3050, floorToFloor: 3050, slabThickness: 150, isRoof: false });
    // every rectangle edge, split wherever another room's corner lies on it; an edge used by one room is exterior
    const cuts = { h: new Map(), v: new Map() }, add = (m, k, v) => (m.get(k) ?? m.set(k, new Set()).get(k)).add(v);
    for (const r of rects) for (const x of [r.x0, r.x1]) for (const y of [r.y0, r.y1]) { add(cuts.h, y, x); add(cuts.v, x, y); }
    const key = (g) => `${g.h}|${g.c}|${g.a}|${g.b}`, segs = new Map();
    const sideSegs = (r, s) => {
      const h = SIDES[s][1] === SIDES[s][3], c = h ? (SIDES[s][1] ? r.y1 : r.y0) : (SIDES[s][0] ? r.x1 : r.x0), lo = h ? r.x0 : r.y0, hi = h ? r.x1 : r.y1;
      const pts = [...cuts[h ? "h" : "v"].get(c)].filter((p) => p >= lo && p <= hi).sort((p, q) => p - q);
      return pts.slice(1).map((p, i) => ({ h, c, a: pts[i], b: p }));
    };
    for (const r of rects) for (const s in SIDES) for (const g of sideSegs(r, s)) (segs.get(key(g)) ?? segs.set(key(g), { ...g, n: 0 }).get(key(g))).n++;
    const wallOf = new Map();
    for (const [k, g] of segs) {
      const id = `w_${++wn}`, exterior = g.n === 1;
      wallOf.set(k, { id, ...g, exterior, used: [] });
      model.walls.push({ id, level: L, start: g.h ? [g.a, g.c] : [g.c, g.a], end: g.h ? [g.b, g.c] : [g.c, g.b], thickness: exterior ? ext : inn, kind: exterior ? "exterior" : "interior" });
    }
    for (const r of rects) {
      const wallsOn = (s) => sideSegs(r, s).map((g) => wallOf.get(key(g)));
      model.rooms.push({
        id: `r_${++rn}`, level: L, name: r.name, type: r.type ?? "other",
        polygon: [[r.x0 + inn / 2, r.y0 + inn / 2], [r.x1 - inn / 2, r.y0 + inn / 2], [r.x1 - inn / 2, r.y1 - inn / 2], [r.x0 + inn / 2, r.y1 - inn / 2]],
        boundaryWalls: Object.keys(SIDES).flatMap((s) => wallsOn(s).map((w) => w.id)), labelText: r.name.replace(/[^A-Za-z0-9]/g, "").slice(0, 4).toUpperCase(),
      });
      const place = (list, kind) => (list ?? []).forEach((sp) => {
        const side = typeof sp === "string" ? sp : sp.side, at = typeof sp === "string" ? null : sp.at;
        if (!SIDES[side]) throw Error(`room "${r.name}": side must be N, S, E or W`);
        let cand = wallsOn(side); if (kind !== "door") cand = cand.filter((w) => w.exterior);
        if (!cand.length) return; // windows and glass only go on outside walls
        const horiz = SIDES[side][1] === SIDES[side][3], pt = at != null ? (horiz ? r.x0 : r.y0) + at * u : null;
        const w = (pt != null && cand.find((c) => pt >= c.a && pt <= c.b)) || [...cand].sort((p, q) => q.b - q.a - (p.b - p.a))[0];
        if (kind === "glass") { model.walls.find((x) => x.id === w.id).tags = ["glass"]; return; }
        const width = kind === "door" ? 1050 : 1500, len = w.b - w.a;
        const free = (m) => m - width / 2 >= w.a + 100 && m + width / 2 <= w.b - 100 && w.used.every((o) => Math.abs(o.m - m) >= (o.width + width) / 2 + 100);
        const mid = (pt != null ? [Math.max(w.a + 100 + width / 2, Math.min(w.b - 100 - width / 2, pt))] : [(w.a + w.b) / 2, w.a + len * 0.25, w.a + len * 0.75, w.a + len * 0.15, w.a + len * 0.85]).find(free);
        if (mid == null) return; // wall is full, or the neighbouring room already put one here
        w.used.push({ m: mid, width });
        const offset = Math.round(Math.max(100, Math.min(w.b - w.a - width - 100, mid - w.a - width / 2)));
        model.openings.push(kind === "door"
          ? { id: `o_${++on}`, wall: w.id, kind: "door", subtype: "single", offset, offsetMode: "absolute", width, height: 2100, sill: 0, swing: "left_in" }
          : { id: `o_${++on}`, wall: w.id, kind: "window", subtype: "casement", offset, offsetMode: "absolute", width, height: 1200, sill: 900 });
      });
      place(r.doors, "door"); place(r.windows, "window"); place(r.glass, "glass");
    }
    const xs = rects.flatMap((r) => [r.x0, r.x1]), ys = rects.flatMap((r) => [r.y0, r.y1]);
    roof = { level: L, b: [Math.min(...xs) - 115, Math.min(...ys) - 115, Math.max(...xs) + 115, Math.max(...ys) + 115] };
  });
  const [x0, y0, x1, y1] = roof.b;
  model.roofs.push({ id: "rf_1", level: roof.level, kind: "flat", polygon: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], parapetHeight: 1000 });
  return model;
}
