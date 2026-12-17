// Home services planner: electrical points and circuits, fans / AC / cooler, water tank, taps and drains.
// Pure code (mm, plan x/y, same frame as HouseModel), unit-tested. A CONCEPT layout for discussion with a licensed
// electrician and plumber, never a construction drawing. Rules are typical Indian residential practice (NBC, IS 732).
import { entryPoint } from "./site_plan.mjs";
import { makeRouter, pathLength } from "./routing.mjs";
import { commercialKind } from "./office_layout.mjs";

const DOORS = ["door", "french_door", "sliding_door"], WINDOWS = ["window", "ventilator"];
const WET = new Set(["bath", "toilet", "wc"]);
const SKIP = new Set(["passage", "lobby", "staircase", "duct", "balcony", "sitout", "porch", "parking"]);
const r1 = (n) => Math.round(n * 10) / 10;
const sum = (a) => a.reduce((s, x) => s + x, 0);
const DIRS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

function inPoly([x, y], poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const area = (p) => Math.abs(sum(p.map((q, i) => q[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * q[1]))) / 2 / 1e6;
const bbox = (p) => ({ x0: Math.min(...p.map((q) => q[0])), x1: Math.max(...p.map((q) => q[0])), y0: Math.min(...p.map((q) => q[1])), y1: Math.max(...p.map((q) => q[1])) });
const centre = (p) => { const b = bbox(p), c = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]; return inPoly(c, p) ? c : p[0]; };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Compass sector of a point seen from the building centre. North = model.north.angle degrees clockwise from plan +y. */
export function zoneOf(model, from, to) {
  const b = (Math.atan2(to[0] - from[0], to[1] - from[1]) * 180) / Math.PI - (model.north?.angle ?? 0);
  return DIRS[Math.round((((b % 360) + 360) % 360) / 45) % 8];
}

/** Wall edges of a room with inward normal, the wall behind each edge, its openings and the free stretches. */
function edgesOf(model, room, levelRooms) {
  const walls = model.walls.filter((w) => w.level === room.level);
  const p = room.polygon, out = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], len = dist(a, b);
    if (len < 600) continue;
    const u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], n = [-u[1], u[0]], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const wall = walls.find((w) => {
      const wl = dist(w.start, w.end), wu = [(w.end[0] - w.start[0]) / wl, (w.end[1] - w.start[1]) / wl];
      if (Math.abs(wu[0] * u[1] - wu[1] * u[0]) > 0.02) return false;
      const d = Math.abs((m[0] - w.start[0]) * wu[1] - (m[1] - w.start[1]) * wu[0]), t = (m[0] - w.start[0]) * wu[0] + (m[1] - w.start[1]) * wu[1];
      return d <= w.thickness / 2 + 80 && t > 0 && t < wl;
    });
    const ops = !wall ? [] : model.openings.filter((o) => o.wall === wall.id).map((o) => {
      const wl = dist(wall.start, wall.end), off = o.offsetMode === "ratio" ? o.offset * wl : o.offset;
      const wu = [(wall.end[0] - wall.start[0]) / wl, (wall.end[1] - wall.start[1]) / wl];
      const t0 = (wall.start[0] + wu[0] * off - a[0]) * u[0] + (wall.start[1] + wu[1] * off - a[1]) * u[1];
      const t1 = t0 + (wu[0] * u[0] + wu[1] * u[1] >= 0 ? o.width : -o.width);
      return { id: o.id, kind: o.kind, lo: Math.min(t0, t1), hi: Math.max(t0, t1), sill: o.sill, height: o.height };
    });
    const th = wall?.thickness ?? 115, off = th / 2 + 150;
    const outside = !levelRooms.some((r) => inPoly([m[0] - n[0] * off, m[1] - n[1] * off], r.polygon));
    const blocked = ops.map((o) => [o.lo - 250, o.hi + 250]).sort((x, y) => x[0] - y[0]);
    const free = []; let at = 350;
    for (const [lo, hi] of blocked) { if (lo - at > 400) free.push([at, lo]); at = Math.max(at, hi); }
    if (len - 350 - at > 400) free.push([at, len - 350]);
    out.push({ a, b, len, u, n, wall, ops, external: !!wall && outside, free, at: (t, inset = 150) => [a[0] + u[0] * t + n[0] * inset, a[1] + u[1] * t + n[1] * inset] });
  }
  return out;
}

/** Spread n points over a polygon on a grid of cells (centres), keeping those inside. */
function spread(poly, n) {
  const b = bbox(poly), w = b.x1 - b.x0, h = b.y1 - b.y0;
  const cols = Math.max(1, Math.round(Math.sqrt((n * w) / h))), rows = Math.ceil(n / cols), pts = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const p = [b.x0 + ((c + 0.5) / cols) * w, b.y0 + ((r + 0.5) / rows) * h]; if (inPoly(p, poly)) pts.push(p); }
  return pts.length ? pts.slice(0, n) : [centre(poly)];
}

/** Put k points on the longest free wall stretches, spaced evenly inside each. */
function onWalls(edges, k, inset) {
  const slots = edges.flatMap((e) => e.free.map(([lo, hi]) => ({ e, lo, hi, n: 0 }))).sort((x, y) => y.hi - y.lo - (x.hi - x.lo));
  if (!slots.length) return [];
  for (let i = 0; i < k; i++) slots.reduce((best, s) => ((s.hi - s.lo) / (s.n + 1) > (best.hi - best.lo) / (best.n + 1) ? s : best)).n++;
  return slots.flatMap((s) => Array.from({ length: s.n }, (_, j) => ({ p: s.e.at(s.lo + ((j + 1) / (s.n + 1)) * (s.hi - s.lo), inset), e: s.e })));
}

const TR = (sqm, f) => { const raw = (sqm * 10.76) / 110 * f; return [1, 1.5, 2, 2.5].find((t) => raw <= t + 0.05) ?? 3; }; // ~1 TR per 110 sq ft

/**
 * @param model HouseModel
 * @param opts  { vastu, services } services = brief.services: { occupants, climate: "hot-dry"|"humid"|"composite",
 *              cooling: "ac"|"cooler"|"fan", ac: [roomIds], geyser: "electric"|"solar"|"none", phase: 1|3, evCharger: bool }
 */
export function planServices(model, opts = {}) {
  const brief = opts.services ?? {}, notes = [], items = [], runs = [];
  const climate = brief.climate ?? "composite", cooling = brief.cooling ?? (climate === "hot-dry" ? "cooler" : "ac");
  const topIndex = Math.max(...model.levels.map((l) => l.index));
  const allPts = model.walls.flatMap((w) => [w.start, w.end]);
  const bld = [sum(allPts.map((p) => p[0])) / allPts.length, sum(allPts.map((p) => p[1])) / allPts.length];
  const routers = {}, R = (lv) => (routers[lv] ??= makeRouter(model, lv)), rm = (a) => Math.round(pathLength(a) / 100) / 10;
  const perRoom = [], addI = (it) => { items.push(it); return it; };

  for (const room of model.rooms) {
    if (!room.polygon?.length) continue;
    const lv = model.levels.find((l) => l.id === room.level), lvRooms = model.rooms.filter((r) => r.level === room.level);
    const edges = edgesOf(model, room, lvRooms), sqm = area(room.polygon), t = room.type, wet = WET.has(t);
    const at = (kind, p, extra = {}) => addI({ room: room.id, level: room.level, kind, x: Math.round(p[0]), y: Math.round(p[1]), ...extra });
    const row = { room: room.id, name: room.name, type: t, area: r1(sqm), lights: 0, fans: 0, sockets6: 0, sockets16: 0, ac: null, cooler: false, exhaust: false, geyser: false, fixtures: [] };

    // switchboard beside the first door, inside the room
    const door = edges.flatMap((e) => e.ops.filter((o) => DOORS.includes(o.kind)).map((o) => ({ e, o }))).sort((x, y) => (y.e.external ? 1 : 0) - (x.e.external ? 1 : 0))[0];
    if (door) { const tt = door.o.hi + 250 < door.e.len - 150 ? door.o.hi + 250 : door.o.lo - 250; at("switchboard", door.e.at(tt, 170), { label: "SB" }); }
    else if (edges[0]) at("switchboard", edges[0].at(edges[0].len / 2, 170), { label: "SB" });

    if (t === "passage" || t === "lobby" || t === "staircase") { spread(room.polygon, Math.max(1, Math.round(sqm / 8))).forEach((p) => { at("light", p); row.lights++; }); perRoom.push(row); continue; }
    if (SKIP.has(t)) {
      at("light", centre(room.polygon)); row.lights = 1;
      if (t === "parking") { onWalls(edges, 1, 170).forEach((s) => { at("socket16", s.p); row.sockets16++; if (brief.evCharger) at("ev", s.p, { label: "EV" }); }); const e = edges.find((x) => x.external && x.free.length); if (e) { at("tap", e.at(e.free[0][0] + 200, 150), { label: "wash tap" }); row.fixtures.push("wash tap"); } }
      if (t === "porch") at("bell", centre(room.polygon), { label: "bell+lamp" });
      perRoom.push(row); continue;
    }

    // lights and fans
    const habit = ["bedroom", "living", "dining", "study"].includes(t);
    const commercial = !!commercialKind(room, model); // offices: false ceiling, so cassette AC and no ceiling fans
    const nFan = commercial ? 0 : habit ? Math.max(1, Math.round(sqm / 14)) : t === "utility" && sqm > 5 ? 1 : 0;
    const nLight = wet ? 1 : Math.max(habit ? 2 : 1, Math.round(sqm / (habit ? 6 : 8)));
    spread(room.polygon, nFan || 1).slice(0, nFan).forEach((p) => { at("fan", p); row.fans++; });
    spread(room.polygon, nLight + (nFan ? 1 : 0)).filter((p) => !nFan || !items.some((i) => i.room === room.id && i.kind === "fan" && dist([i.x, i.y], p) < 700)).slice(0, nLight).forEach((p) => { at("light", p); row.lights++; });
    if (nFan && row.lights < nLight) { const p = spread(room.polygon, nLight)[0]; at("light", [p[0] + 900, p[1]]); row.lights++; }

    // sockets: 6 A general, 16 A heavy
    const n6 = { bedroom: 4, living: 5, dining: 2, study: 4, kitchen: 3, utility: 2, store: 1, puja: 1, bath: 0, toilet: 0, wc: 0 }[t] ?? 2;
    const nDesk = commercial ? Math.max(4, Math.ceil(sqm / 2.5)) : 0;
    const n16 = t === "kitchen" ? 3 : /wash|laundry/i.test(room.name) ? 1 : t === "living" ? 1 : 0; // kitchen: fridge, microwave/mixer, chimney; utility: washing machine
    onWalls(edges, (commercial ? nDesk : n6) + n16, 170).forEach((s, i) => { const big = i >= (commercial ? nDesk : n6); at(big ? "socket16" : "socket6", s.p); row[big ? "sockets16" : "sockets6"]++; });
    if (wet) { const e = edges.find((x) => x.free.length) ?? edges[0]; if (e) { at("socket6", e.at((e.free[0]?.[0] ?? 500) + 100, 170), { label: "shaver" }); row.sockets6++; } }

    // exhaust fan: kitchen and wet rooms, on an external wall when there is one; internal walls get a ceiling duct to exterior
    if (wet || t === "kitchen") {
      const extE = edges.find((x) => x.external && x.free.length);
      const e = extE ?? edges.find((x) => x.free.length);
      if (e) {
        const ex = at("exhaust", e.at((e.free[0][0] + e.free[0][1]) / 2, 120));
        row.exhaust = true;
        if (!extE) {
          const allExt = levelRooms.flatMap((lr) => edgesOf(model, lr, levelRooms).filter((x) => x.external && x.free.length));
          const target = allExt.sort((a, b) => dist(a.at(a.len / 2, 0), [ex.x, ex.y]) - dist(b.at(b.len / 2, 0), [ex.x, ex.y]))[0];
          if (target) {
            const pEnd = target.at((target.free[0][0] + target.free[0][1]) / 2, -120);
            const path = R(room.level).route("duct", [ex.x, ex.y], pEnd, "vent-" + room.level);
            runs.push({ kind: "duct", path, label: `Exhaust duct, ${rm(path)} m`, level: room.level, m: rm(path) });
          }
        }
      }
    }

    // offices: ceiling cassette units (about 1 TR per 100 sq ft, 2 TR each), marker only; no outdoor unit or pipe is routed
    if (commercial && cooling !== "fan") {
      const units = Math.max(1, Math.ceil((sqm * 10.76) / 100 / 2)), tr = units > 1 ? 2 : TR(sqm, 1.1);
      spread(room.polygon, units).slice(0, units).forEach((p) => at("ac", p, { label: `AC cassette ${tr} TR`, cassette: true, tr }));
      row.ac = { tr, units, cassette: true, exposure: 1, wall: "", zone: "", pipeM: 0 };
      notes.push(`${room.name}: ${units} ceiling cassette AC marker${units > 1 ? "s" : ""} (${tr} TR each). Marker only: size the load, outdoor units and refrigerant pipes with an HVAC engineer.`);
    }
    // AC: bedrooms by default (cooling "ac"), or the rooms the brief lists; needs an external wall for the outdoor unit
    const wantAc = !commercial && cooling === "ac" && (brief.ac ? brief.ac.includes(room.id) : t === "bedroom") || (brief.ac?.includes(room.id) ?? false);
    const west = (e) => e.ops.filter((o) => WINDOWS.includes(o.kind)).length && ["W", "SW", "NW"].includes(zoneOf(model, [0, 0], [-e.n[0], -e.n[1]]));
    const exposure = (lv?.index === topIndex && (model.roofs ?? []).some((r) => r.level === room.level && r.kind === "flat") ? 1.2 : 1) * (edges.some(west) ? 1.1 : 1);
    if (wantAc) {
      const room1 = (e) => e.free.filter(([lo, hi]) => hi - lo > 1100).sort((x, y) => y[1] - y[0] - (x[1] - x[0]))[0];
      const ext = edges.filter((e) => e.external && room1(e)).sort((x, y) => (west(x) ? 1 : 0) - (west(y) ? 1 : 0) || y.len - x.len)[0];
      // no outside wall with room: indoor unit on any free wall, outdoor unit on the nearest outside wall (longer pipe)
      const host = ext ?? edges.filter((e) => room1(e)).sort((x, y) => y.len - x.len)[0];
      const near = (e) => (host ? dist(e.at(e.len / 2, 0), host.at(host.len / 2, 0)) : 0);
      const outside = ext ?? edges.filter((e) => e.external && e.free.length).sort((x, y) => near(x) - near(y))[0];
      if (!host || !outside) notes.push(`${room.name}: no wall with 1.1 m free and no outside wall, so no AC position. Use a window AC or a ducted unit.`);
      else {
        const [lo, hi] = room1(host), tt = (lo + hi) / 2, tr = TR(sqm, exposure);
        const ind = at("ac", host.at(tt, 200), { label: `AC ${tr} TR`, tr, n: host.n });
        const [flo, fhi] = ext ? [lo, hi] : outside.free.sort((x, y) => y[1] - y[0] - (x[1] - x[0]))[0], ot = (flo + fhi) / 2;
        const out = at("ac_out", outside.at(ot, -650), { label: "ODU", n: outside.n });
        const path = R(room.level).route("pipe", [ind.x, ind.y], [out.x, out.y]), pipe = rm(path);
        runs.push({ kind: "pipe", path, label: `Cu pipe + drain, ${pipe} m`, level: room.level, m: pipe });
        const midRm = centre(room.polygon);
        runs.push({ kind: "duct", path: R(room.level).route("duct", [ind.x, ind.y], midRm, "ac-" + room.id), label: "Cool air throw", level: room.level, m: r1(dist([ind.x, ind.y], midRm) / 1000) });
        if (pipe > 6) notes.push(`${room.name}: AC pipe run is ${pipe} m (limit about 6 m for a standard split). Move the unit nearer an outside wall.`);
        at("socket16", host.at(tt + 750 < hi ? tt + 750 : tt - 750, 170), { label: "AC 16A" });
        row.ac = { tr, exposure: r1(exposure), wall: outside.wall.id, zone: zoneOf(model, [0, 0], [-outside.n[0], -outside.n[1]]), pipeM: pipe };
      }
    }
    // air cooler: hot-dry climate, living spaces without an AC; sits near a window or an outside door, needs water and a socket
    if (!row.ac && cooling === "cooler" && ["living", "dining", "bedroom", "study"].includes(t)) {
      const e = edges.find((x) => x.ops.some((o) => WINDOWS.includes(o.kind)) && x.free.length) ?? edges.find((x) => x.free.length);
      if (e) { at("cooler", e.at((e.free[0][0] + e.free[0][1]) / 2, 350), { label: "cooler", n: e.n }); at("socket6", e.at(e.free[0][0] + 150, 170), { label: "cooler 6A" }); row.cooler = true; row.sockets6++; }
      if (edges.filter((x) => x.ops.some((o) => WINDOWS.includes(o.kind))).length < 2) notes.push(`${room.name}: an air cooler needs a second opening on the far side so stale air can leave.`);
    }
    perRoom.push(row);
  }

  // ---------- water and drainage ----------
  const wetRooms = model.rooms.filter((r) => WET.has(r.type) || r.type === "kitchen" || (r.type === "utility" && /wash|laundry/i.test(r.name)));
  const geyserMode = brief.geyser ?? "electric";
  if (!model.rooms.some((r) => WET.has(r.type))) notes.push("No toilet or bathroom in the model, so no stack, geyser or drain plan was made. Add the bathrooms and rebuild.");
  const stackSites = [];
  for (const room of wetRooms) {
    const row = perRoom.find((x) => x.room === room.id); if (!row) continue;
    const lvRooms = model.rooms.filter((r) => r.level === room.level), edges = edgesOf(model, room, lvRooms);
    const at = (kind, p, extra = {}) => addI({ room: room.id, level: room.level, kind, x: Math.round(p[0]), y: Math.round(p[1]), ...extra });
    // wet wall = longest wall without a door or window, preferring one shared with another wet room (back-to-back pipes)
    const shared = (e) => wetRooms.some((o) => o.id !== room.id && o.level === room.level && o.polygon.some((q) => Math.abs((q[0] - e.a[0]) * e.u[1] - (q[1] - e.a[1]) * e.u[0]) < 200 && (q[0] - e.a[0]) * e.u[0] + (q[1] - e.a[1]) * e.u[1] > 0 && (q[0] - e.a[0]) * e.u[0] + (q[1] - e.a[1]) * e.u[1] < e.len));
    const dry = edges.filter((e) => e.wall && !e.ops.length).sort((x, y) => (shared(y) ? 1 : 0) - (shared(x) ? 1 : 0) || y.len - x.len);
    const wall = dry[0] ?? edges.filter((e) => e.wall).sort((x, y) => y.len - x.len)[0];
    if (!wall) continue;
    row.wetWall = wall.wall.id;
    const bath = WET.has(room.type);
    const names = room.type === "kitchen" ? ["sink", "RO"] : bath ? (room.type === "wc" ? ["WC", "basin"] : ["WC", "basin", "shower"]) : ["tap"];
    names.forEach((nm, i) => {
      const p = wall.at(wall.len * ((i + 1) / (names.length + 1)), 260);
      at(nm === "WC" ? "wc" : nm === "shower" ? "shower" : nm === "RO" ? "ro" : "tap", p, { label: nm }); row.fixtures.push(nm);
      if (nm === "WC" && !stackSites.some((s) => s.room === room.id)) stackSites.push({ room: room.id, level: room.level, p: wall.at(wall.len * ((i + 1) / (names.length + 1)) - 450, 140), wall });
    });
    if (room.type === "kitchen") { const p = wall.at(wall.len * 0.5, 260); stackSites.push({ room: room.id, level: room.level, p, wall, kitchen: true }); }
    if (bath && geyserMode === "electric" && room.type !== "wc") {
      const sh = items.find((i) => i.room === room.id && i.kind === "shower");
      if (sh) { at("geyser", [sh.x + wall.u[0] * 550 + wall.n[0] * 0, sh.y + wall.u[1] * 550], { label: "geyser 15A" }); row.geyser = true; }
    }
  }

  // stacks: merge wet rooms within 3 m (same level) into one soil stack; kitchen drains separately into its own gully
  const stacks = [];
  for (const s of stackSites.filter((x) => !x.kitchen)) {
    // same floor: baths within 3 m share a stack. Other floor: a bath right above joins the same vertical stack.
    const hit = stacks.find((k) => k.levels.includes(s.level) && dist(k.p, s.p) < 3000) ?? stacks.find((k) => !k.levels.includes(s.level) && dist(k.p, s.p) < 900);
    if (hit) { hit.rooms.push(s.room); if (!hit.levels.includes(s.level)) hit.levels.push(s.level); } else stacks.push({ id: "S" + (stacks.length + 1), level: s.level, levels: [s.level], p: s.p, rooms: [s.room] });
  }
  const topExternal = [];
  const g0 = model.levels.find((l) => l.index === 0) ?? model.levels[0];
  const gRooms = model.rooms.filter((r) => r.level === g0.id);
  for (const r of gRooms) for (const e of edgesOf(model, r, gRooms)) if (e.external) topExternal.push({ e, mid: e.at(e.len / 2, 0) });

  const outfalls = [];
  for (const s of stacks) {
    for (const lv of s.levels) addI({ room: s.rooms[0], level: lv, kind: "stack", x: Math.round(s.p[0]), y: Math.round(s.p[1]), label: `${s.id} stack` });
    const near = topExternal.slice().sort((x, y) => dist(x.mid, s.p) - dist(y.mid, s.p))[0];
    if (near) {
      const chamber = near.e.at(near.e.len / 2, -1200); outfalls.push({ stack: s.id, p: chamber, from: s.p });
      addI({ room: s.rooms[0], level: g0.id, kind: "chamber", x: Math.round(chamber[0]), y: Math.round(chamber[1]), label: "IC" });
      const path = R(g0.id).route("drain", [Math.round(s.p[0]), Math.round(s.p[1])], [Math.round(chamber[0]), Math.round(chamber[1])], "drain-main");
      s.toChamberM = rm(path); runs.push({ kind: "drain", path, label: `${s.id} to chamber`, level: g0.id, m: s.toChamberM });
    }
  }
  const stackFor = (f) => stacks.find((k) => k.levels.includes(f.level) && k.rooms.includes(f.room)) ?? stacks.filter((k) => k.levels.includes(f.level)).sort((a, b2) => dist(a.p, [f.x, f.y]) - dist(b2.p, [f.x, f.y]))[0];
  // fixture branches to their stack
  for (const f of items.filter((i) => ["wc", "shower", "tap", "sink"].includes(i.kind) && WET.has(model.rooms.find((r) => r.id === i.room)?.type) || (["sink", "tap"].includes(i.kind) && model.rooms.find((r) => r.id === i.room)?.type === "kitchen"))) {
    const s = stackFor(f); if (!s) continue;
    const path = R(f.level).route("drain", [f.x, f.y], [Math.round(s.p[0]), Math.round(s.p[1])], "drain-" + s.id);
    s.branchM = (s.branchM ?? 0) + rm(path); runs.push({ kind: "drain", path, level: f.level, label: "", m: rm(path) });
  }

  // occupants, demand, tank, sump
  const beds = model.rooms.filter((r) => r.type === "bedroom").length;
  const occupants = brief.occupants ?? Math.max(2, beds * 2 - (beds > 2 ? 1 : 0));
  const daily = Math.round(occupants * 135); // 135 litres per head per day (NBC 2016, residences)
  const standard = [500, 750, 1000, 1500, 2000, 3000, 5000];
  const oht = standard.find((s) => s >= daily * 0.5) ?? 5000, sump = standard.find((s) => s >= daily) ?? 5000;
  const wetPts = items.filter((i) => ["wc", "shower", "sink", "tap"].includes(i.kind) && i.level === g0.id).map((i) => [i.x, i.y]);
  const topLv = model.levels.find((l) => l.index === topIndex);
  const topWet = items.filter((i) => ["wc", "shower", "sink"].includes(i.kind) && i.level === topLv.id).map((i) => [i.x, i.y]);
  const wetC = (topWet.length ? topWet : wetPts).length ? (topWet.length ? topWet : wetPts) : [bld];
  const tankSite = [sum(wetC.map((p) => p[0])) / wetC.length, sum(wetC.map((p) => p[1])) / wetC.length];
  const topRoof = (model.roofs ?? []).find((r) => r.level === topLv.id) ?? model.roofs?.[0];
  const tankOk = topRoof?.polygon ? inPoly(tankSite, topRoof.polygon) : true;
  const tank = addI({ room: null, level: topLv.id, kind: "tank", x: Math.round(tankSite[0]), y: Math.round(tankSite[1]), label: `Overhead tank ${oht} L`, litres: oht, roof: true });
  const tankZone = zoneOf(model, bld, tankSite);
  // Cold water: tank -> one pipe along the roof to each riser (at the stack shaft) -> down the shaft -> along the wall to every fixture.
  const wetIds = new Set([...wetRooms.map((r) => r.id), ...model.rooms.filter((r) => ["kitchen", "utility"].includes(r.type)).map((r) => r.id)]);
  const fixtures = items.filter((i) => ["wc", "shower", "tap", "sink", "ro"].includes(i.kind) && wetIds.has(i.room));
  const risers = new Map();
  for (const f of fixtures) {
    const st = stackFor(f), at = st ? [Math.round(st.p[0]), Math.round(st.p[1])] : [tank.x, tank.y], key = st ? st.id : "T";
    if (!risers.has(key)) { risers.set(key, { at, level: f.level, stack: st?.id ?? null, fixtures: 0, m: 0 }); if (st) runs.push({ kind: "riser", path: [[tank.x, tank.y], [at[0], tank.y], at], level: topLv.id, roof: true, label: `${st.id} riser`, m: rm([[tank.x, tank.y], [at[0], tank.y], at]) }); }
    const rs = risers.get(key), path = R(f.level).route("supply", rs.at, [f.x, f.y], "supply-" + key);
    rs.fixtures++; rs.m += rm(path); runs.push({ kind: "supply", path, level: f.level, label: "", m: rm(path) });
  }
  const sumpAt = topExternal.length ? (() => { const taken = outfalls.map((o) => o.p), c = topExternal.map((x) => ({ x, p: x.e.at(x.e.len / 2, -1500) })).sort((a, b) => Math.min(...taken.map((t) => dist(t, b.p)), 1e9) - Math.min(...taken.map((t) => dist(t, a.p)), 1e9))[0]; return c.p; })() : null;
  if (sumpAt) addI({ room: null, level: g0.id, kind: "sump", x: Math.round(sumpAt[0]), y: Math.round(sumpAt[1]), label: `Sump ${sump} L`, litres: sump });
  if (topIndex === 0) notes.push("Single storey: a tank on the slab gives only about 2 m of head. Raise it on a 1.2 m stand, or fit a 0.5 hp booster for the showers, or the water will trickle.");
  if (opts.vastu) { const want = ["SW", "W", "S"]; notes.push(`Vastu: overhead tank is best in SW or W of the plot; here it falls in ${tankZone}${want.includes(tankZone) ? ", which suits." : ". Move it toward SW if you can."}`); }
  if (!tankOk) notes.push("The tank point is outside the roof outline: shift it onto the slab above the wet rooms.");

  // ---------- electrical ----------
  const db = (() => {
    const ent = entryPoint(model);
    const target = ent ? [ent.px, ent.py] : bld;
    const cand = items.filter((i) => i.kind === "switchboard" && i.level === g0.id && !["bath", "toilet", "wc", "kitchen", "puja", "bedroom"].includes(model.rooms.find((r) => r.id === i.room)?.type));
    const pick = (cand.length ? cand : items.filter((i) => i.kind === "switchboard" && i.level === g0.id)).sort((a, b) => dist([a.x, a.y], target) - dist([b.x, b.y], target))[0];
    return pick ? addI({ room: pick.room, level: pick.level, kind: "db", x: pick.x + 220, y: pick.y, label: "DB" }) : null;
  })();
  const circuits = [];
  const levelsOf = (lvId) => perRoom.filter((r) => model.rooms.find((x) => x.id === r.room)?.level === lvId);
  for (const lv of model.levels) {
    const rs = levelsOf(lv.id), nLF = sum(rs.map((r) => r.lights + r.fans + (r.exhaust ? 1 : 0))), watts = sum(rs.map((r) => r.lights * 12 + r.fans * 75 + (r.exhaust ? 40 : 0)));
    const k = Math.max(1, Math.ceil(nLF / 10)); // up to 10 points per lighting circuit
    for (let i = 0; i < k; i++) circuits.push({ name: `Lights + fans ${lv.name}${k > 1 ? " " + (i + 1) : ""}`, mcb: 10, wire: "1.5 mm²", load: Math.round(watts / k) });
    const n6 = sum(rs.map((r) => r.sockets6)), k6 = Math.max(1, Math.ceil(n6 / 8));
    for (let i = 0; i < k6; i++) circuits.push({ name: `6 A sockets ${lv.name}${k6 > 1 ? " " + (i + 1) : ""}`, mcb: 16, wire: "2.5 mm²", load: Math.round((n6 * 100) / k6) });
  }
  for (const r of perRoom) {
    if (r.sockets16) { const heavy = r.type === "kitchen" || r.type === "utility"; circuits.push({ name: `${r.name} ${heavy ? "power (16 A)" : "16 A point"}`, mcb: heavy ? 20 : 16, wire: heavy ? "4 mm²" : "2.5 mm²", load: r.sockets16 * (heavy ? 600 : 500) }); }
    if (r.ac) circuits.push({ name: `${r.name} AC ${r.ac.tr} TR`, mcb: r.ac.tr >= 2 ? 20 : 16, wire: r.ac.tr >= 2 ? "4 mm²" : "2.5 mm²", load: Math.round(r.ac.tr * 1300) });
    if (r.geyser) circuits.push({ name: `${r.name} geyser`, mcb: 16, wire: "2.5 mm²", load: 2000 });
    if (r.cooler) circuits.push({ name: `${r.name} cooler`, mcb: 6, wire: "1.5 mm²", load: 250 });
  }
  const connected = sum(circuits.map((c) => c.load));
  const maxDemand = Math.round(connected * 0.6); // diversity 0.6 for a house
  const kw = Math.max(3, Math.ceil(maxDemand / 1000));
  const phase = brief.phase ?? (kw > 5 ? 3 : 1);
  // Cables. Trunk: DB -> each room's switchboard through doors and corridors. Lights and fans: ceiling loop-in from the switchboard.
  // Sockets: low along the walls. Lengths come from the drawn routes (+15 % for drops and bends, +3.5 m between floors).
  let cable = 0;
  const lfOrder = (start, pts) => { const left = pts.slice(), out = []; let cur = start; while (left.length) { left.sort((a, b2) => dist(cur, [a.x, a.y]) - dist(cur, [b2.x, b2.y])); cur = [left[0].x, left[0].y]; out.push(left.shift()); } return out; };
  const ortho = (a, b2) => (a[0] === b2[0] || a[1] === b2[1] ? [a, b2] : [a, [b2[0], a[1]], b2]);
  // Upper floors are fed by a rising main next to the stair (or at the DB when there is no stair): DB -> rising main on the ground floor, then up.
  const stair = (model.stairs ?? [])[0], rise = (() => {
    if (!db || !stair) return db ? [db.x, db.y] : null;
    const b = bbox(stair.box), c = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2], side = [[b.x0 - 300, c[1]], [b.x1 + 300, c[1]]].sort((p, q) => dist(p, [db.x, db.y]) - dist(q, [db.x, db.y]))[0];
    return side;
  })();
  const upper = [...new Set(items.filter((i) => i.kind === "switchboard" && i.level !== db?.level).map((i) => i.level))];
  if (db && rise && upper.length) {
    const rp = R(db.level).route("wire", [db.x, db.y], rise, "trunk-" + db.level);
    cable += pathLength(rp) / 1000 * 1.15; runs.push({ kind: "wire", sub: "trunk", path: rp, level: db.level, label: "rising main", m: rm(rp) });
    for (const lv of upper) runs.push({ kind: "wire", sub: "rise", path: [rise, rise], level: db.level, toLevel: lv, label: "rising main", m: 0 });
  }
  if (db) for (const sb of items.filter((i) => i.kind === "switchboard")) {
    const from = sb.level === db.level ? [db.x, db.y] : rise;
    const trunk = sb.x === from[0] && sb.y === from[1] ? [from, [sb.x, sb.y]] : R(sb.level).route("wire", from, [sb.x, sb.y], "trunk-" + sb.level);
    cable += pathLength(trunk) / 1000 * 1.15 + (sb.level === db.level ? 0 : 0.2); runs.push({ kind: "wire", sub: "trunk", path: trunk, level: sb.level, label: "", m: rm(trunk) });
    const own = (kinds) => items.filter((i) => i.room === sb.room && i.level === sb.level && kinds.includes(i.kind));
    let cur = [sb.x, sb.y], path = [cur];
    for (const p of lfOrder(cur, own(["light", "fan", "exhaust"]))) { const seg = ortho(cur, [p.x, p.y]); path.push(...seg.slice(1)); cur = [p.x, p.y]; }
    if (path.length > 1) { cable += pathLength(path) / 1000 * 1.15; runs.push({ kind: "wire", sub: "lf", path, level: sb.level, label: "", m: rm(path) }); }
    cur = [sb.x, sb.y]; let k = 0;
    for (const p of lfOrder(cur, own(["socket6", "socket16"]))) { const path2 = R(sb.level).route("wire", cur, [p.x, p.y], "sock-" + sb.room); cable += pathLength(path2) / 1000 * 1.15; runs.push({ kind: "wire", sub: "sock", path: path2, level: sb.level, label: "", m: rm(path2) }); cur = [p.x, p.y]; k++; }
  }

  // efficiency findings
  const tips = [];
  if (db) tips.push(`Distribution board in ${model.rooms.find((r) => r.id === db.room)?.name}, nearest the entrance and meter, so the incoming cable stays short.`);
  tips.push(`${circuits.length} circuits on an RCCB (30 mA) + MCBs: lights/fans, sockets, each AC and the geyser separate, so one fault never blacks out the house.`);
  const acRows = perRoom.filter((r) => r.ac);
  if (acRows.length > 1) { const zs = [...new Set(acRows.map((r) => r.ac.zone))]; tips.push(zs.length === 1 ? `All AC outdoor units face ${zs[0]}: one shared service ledge, shortest pipes.` : `AC outdoor units face ${zs.join(", ")}. Group them on one wall if you can: one ledge, shorter pipes.`); }
  if (stacks.length) tips.push(`${stacks.length} soil stack${stacks.length > 1 ? "s" : ""} serve ${stacks.reduce((n, s) => n + s.rooms.length, 0)} wet room${stacks.reduce((n, s) => n + s.rooms.length, 0) > 1 ? "s" : ""}; nearby baths share a stack to save pipe.`);
  if (acRows.some((r) => r.ac.exposure > 1.1)) tips.push("Rooms under the roof slab or with west windows are sized up 10-20 %. Insulate the roof (china mosaic, XPS or a cool coat) to drop a size.");
  if (brief.climate === "hot-dry" && cooling === "cooler") tips.push("Hot-dry climate: air coolers use about 20 % of an AC's power; they work well only when humidity is below ~50 %.");
  if (kw > 5 && phase === 1) notes.push("Load is above 5 kW: ask the utility for a three-phase connection.");
  notes.push("Concept layout. A licensed electrician and plumber must size cables, pipes and protection and follow local code before any work starts.");

  const sumM = (f) => Math.round(sum(runs.filter(f).map((r) => r.m ?? 0)));
  const design = [];
  if (db) design.push({ k: "elec", title: "Where the board goes", text: `The distribution board (DB) is in ${model.rooms.find((r) => r.id === db.room)?.name}, the dry room nearest the entrance, so the incoming cable is short and the board is easy to reach.` });
  if (runs.some((r) => r.sub === "trunk")) design.push({ k: "elec", title: "How cables run", text: `One trunk per room leaves the DB and goes through doors and corridors (each door is a free crossing, a wall is not). Lights and fans in a room are joined in a loop from its switchboard (ceiling). Sockets are fed low along the walls. About ${Math.round(cable)} m of cable in total.` });
  for (const s of stacks) design.push({ k: "water", title: `${s.id}: ${s.levels.length > 1 ? "one shaft through " + s.levels.length + " floors" : "shaft for " + (s.rooms.length > 1 ? "shared " : "") + "wet room" + (s.rooms.length > 1 ? "s" : "")}`, text: `${s.rooms.map((id) => model.rooms.find((r) => r.id === id)?.name).join(" and ")} ${s.rooms.length > 1 ? (s.levels.length > 1 ? "sit one above the other, so they share" : "sit close together, so they share") : "gets"} one vertical shaft: the cold-water riser comes down from the tank and the soil stack goes down to the drain. Fixtures are fed along the wall at about 0.3 m, so pipes stay out of the floor space.` });
  if (upper.length) design.push({ k: "elec", title: "Feeding the upper floor", text: `A rising main goes from the DB to a point beside the stair and up to the ${upper.length > 1 ? "upper floors" : "first floor"}, so no cable crosses a room. Each upper room then gets its own trunk from the top of the rising main. Water goes up the same way: the tank on the top roof feeds every floor by gravity, so no extra pump is needed upstairs.` });
  design.push({ k: "water", title: "Water path", text: `Pump from the ${sump} L sump to the ${oht} L overhead tank on the ${tankZone} side of the roof. From the tank one pipe runs along the roof to each riser, drops down the shaft, then branches to each tap, shower and toilet. About ${sumM((r) => r.kind === "supply" || r.kind === "riser")} m of supply pipe.` });
  const longest = Math.max(0, ...stacks.map((s) => s.toChamberM ?? 0));
  design.push({ k: "water", title: "Drains fall by gravity", text: `Every drain slopes at least 1 in 40 (25 mm per metre) to its stack, then to an inspection chamber outside. Longest stack to chamber run is ${longest} m${longest > 12 ? ", longer than the 12 m a chamber should be from the stack: add an intermediate chamber" : ""}. About ${sumM((r) => r.kind === "drain")} m of drain pipe.` });
  const count = (k) => items.filter((i) => i.kind === k).length;
  // Service coordination clash checks (conceptual warnings for architect/MEP review)
  const clashes = [];
  const elecItems = items.filter((i) => ["switchboard", "socket6", "db"].includes(i.kind) && !/shaver|RO/i.test(i.label || ""));
  const wetItems = items.filter((i) => ["shower", "wc", "tap"].includes(i.kind));
  for (const e of elecItems) {
    for (const w of wetItems) {
      if (e.level !== w.level) continue;
      const d = dist([e.x, e.y], [w.x, w.y]);
      if (d < 300) {
        clashes.push({ kind: "elec_wet_proximity", level: e.level, room: e.room || "", distanceMm: Math.round(d), message: `${e.label || e.kind} is ${Math.round(d)} mm from ${w.label || w.kind} (< 300 mm splash-zone clearance).` });
      }
    }
  }
  const acOut = items.filter((i) => i.kind === "ac_out");
  const doorPts = model.openings.filter((o) => DOORS.includes(o.kind)).map((o) => {
    const w = model.walls.find((x) => x.id === o.wall);
    if (!w) return null;
    const wl = dist(w.start, w.end), off = o.offsetMode === "ratio" ? o.offset * wl : o.offset;
    const t = (off + o.width / 2) / wl;
    return { level: w.level, x: w.start[0] + (w.end[0] - w.start[0]) * t, y: w.start[1] + (w.end[1] - w.start[1]) * t, id: o.id };
  }).filter(Boolean);
  for (const u of acOut) {
    for (const dp of doorPts) {
      if (u.level === dp.level && dist([u.x, u.y], [dp.x, dp.y]) < 600) {
        clashes.push({ kind: "ac_door_clearance", level: u.level, room: u.room || "", message: `Outdoor AC unit (${u.label || u.kind}) is within 600 mm of doorway ${dp.id}.` });
      }
    }
  }
  for (const r of perRoom) {
    if ((WET.has(r.type) || r.type === "kitchen") && !r.exhaust) {
      const rm = model.rooms.find((x) => x.id === r.room);
      const hasVent = rm && model.walls.some((w) => w.level === rm.level && model.openings.some((o) => o.wall === w.id && WINDOWS.includes(o.kind)));
      if (!hasVent) clashes.push({ kind: "missing_ventilation", level: rm?.level || "", room: r.room, message: `${r.name} has no window/ventilator or exhaust fan.` });
    }
  }
  for (const cl of clashes) notes.push("Clash check: " + cl.message);

  return {
    items, runs, design, rooms: perRoom, stacks: stacks.map((s) => ({ id: s.id, level: s.level, levels: s.levels, rooms: s.rooms })), circuits, clashes, notes, tips,
    water: { occupants, litresPerDay: daily, overheadTank: oht, sump, tankZone, tankAt: [tank.x, tank.y] },
    electrical: { connectedW: connected, maxDemandKw: r1(maxDemand / 1000), sanctionKw: kw, phase, cableM: Math.round(cable), db: db ? [db.x, db.y] : null },
    totals: { supplyM: sumM((r) => r.kind === "supply" || r.kind === "riser"), drainM: sumM((r) => r.kind === "drain"), acPipeM: sumM((r) => r.kind === "pipe"), lights: count("light"), fans: count("fan"), ac: count("ac"), coolers: count("cooler"), sockets6: count("socket6"), sockets16: count("socket16"), geysers: count("geyser"), exhausts: count("exhaust"), taps: count("tap") + count("sink") + count("shower") + count("ro"), wcs: count("wc") },
    assumptions: ["1 TR per ~110 sq ft, +20 % under a roof slab, +10 % with a west window", "135 litres per person per day; tank = half a day, sump = one day", "Diversity 0.6 on connected load"],
  };
}
