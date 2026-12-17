// Interior details the base scene builder does not draw: false ceiling with LED cove and panel
// lights, glass partitions with aluminium frames and glass doors, and "this office is on floor N".
// Units match buildScene: millimetres, Y up, scene z = -plan y.

import { commercialKind } from "./office_layout.mjs";

const isRect = (poly) => {
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
  const a = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
  let s = 0;
  for (let i = 0; i < poly.length; i++) { const [x, y] = poly[i], [u, v] = poly[(i + 1) % poly.length]; s += x * v - u * y; }
  return Math.abs(s / 2) / a > 0.98;
};
const bb = (poly) => { const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; };

export function wantsDetails(brief) {
  return Boolean(brief.falseCeiling || brief.led || brief.floor != null);
}

/** Apply `brief.floor` (storeys above ground, 0 = ground) to the model, then take glass partitions
 *  out of it so the scene builder does not draw them as solid walls. Returns a new model. */
export function prepareModel(model, brief) {
  const m = structuredClone(model), notes = [];
  if (brief.floor != null) {
    const n = Number(brief.floor);
    if (!Number.isInteger(n) || n < 0 || n > 200) throw Error("brief.floor must be a whole number from 0 (ground) up");
    for (const lv of m.levels) { lv.elevation += n * lv.floorToFloor; lv.name = n ? `${lv.name} (floor ${n})` : lv.name; }
    notes.push(n ? `Office placed on floor ${n}: level elevation raised by ${n} x floor-to-floor. Nothing is drawn below it.` : "Office on the ground floor.");
  }
  // offices read as offices: light vitrified tile unless the drawing names a finish
  for (const r of m.rooms) if (!r.floorMaterial && commercialKind(r, m)) r.floorMaterial = "vitrified_beige";
  const glass = m.walls.filter((w) => (w.tags ?? []).includes("glass"));
  const glassOpenings = m.openings.filter((o) => glass.some((w) => w.id === o.wall));
  const forScene = { ...m, walls: m.walls.filter((w) => !glass.includes(w)), openings: m.openings.filter((o) => !glassOpenings.includes(o)) };
  return { model: m, forScene, glass, glassOpenings, notes };
}

export function addOfficeDetails(building, prep, brief) {
  const { model, glass, glassOpenings } = prep, notes = [];
  let box;
  building.traverse((o) => { if (!box && o.isMesh && o.geometry.type === "BoxGeometry") box = o; });
  if (!box) return ["No box mesh found to clone, details skipped."];
  const Mesh = box.constructor, Box = box.geometry.constructor, Std = box.material.constructor, Group = building.constructor;
  const mat = (hex, extra = {}) => { const m = new Std(); m.color.set(hex); m.roughness = 0.6; m.metalness = 0; Object.assign(m, extra); return m; };
  const cache = new Map();
  const M = {
    ceiling: () => mat(0xf4f1ea, { roughness: 0.9 }),
    led: () => { const m = mat(0xffffff); m.emissive.set(brief.ledColor ?? 0xffe2b0); m.emissiveIntensity = 2.2; return m; },
    panel: () => { const m = mat(0xffffff); m.emissive.set(0xfff4e0); m.emissiveIntensity = 1.6; return m; },
    frame: () => mat(0x3a3f45, { metalness: 0.6, roughness: 0.4 }),
    glass: () => { const m = mat(0xbfe3f0, { roughness: 0.05, transparent: true, opacity: 0.25 }); return m; },
  };
  const get = (k) => cache.get(k) ?? (cache.set(k, M[k]()), cache.get(k));
  const root = new Group(); root.name = "office_details"; building.add(root);
  const put = (group, kind, w, h, d, x, y, z, ry = 0) => {
    const me = new Mesh(new Box(Math.max(w, 1), Math.max(h, 1), Math.max(d, 1)), get(kind));
    me.position.set(x, y, z); me.rotation.y = ry; me.userData.detail = true; group.add(me); return me;
  };
  const level = (id) => model.levels.find((l) => l.id === id);
  const drop = brief.falseCeiling ? (typeof brief.falseCeiling === "number" ? brief.falseCeiling : brief.falseCeiling.drop ?? 300) : 0;
  const ceilH = (room) => room.ceilingHeight ?? level(room.level).floorToFloor - level(room.level).slabThickness;

  // An L-shaped room gets one ceiling per rectangle it can be cut into (shortcut: right-angle corners only, other shapes are skipped).
  const pieces = (room) => {
    if (isRect(room.polygon)) return [room];
    const P = room.polygon, ys = [...new Set(P.map((p) => p[1]))].sort((a, c) => a - c), rects = [];
    if (!P.every((p, i) => p[0] === P[(i + 1) % P.length][0] || p[1] === P[(i + 1) % P.length][1])) return [];
    for (let i = 0; i < ys.length - 1; i++) {
      const mid = (ys[i] + ys[i + 1]) / 2, xs = [];
      P.forEach((p, k) => { const q = P[(k + 1) % P.length]; if (p[0] === q[0] && Math.min(p[1], q[1]) < mid && mid < Math.max(p[1], q[1])) xs.push(p[0]); });
      xs.sort((a, c) => a - c);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const prev = rects.find((r) => r.x0 === xs[k] && r.x1 === xs[k + 1] && r.y1 === ys[i]);
        if (prev) prev.y1 = ys[i + 1]; else rects.push({ x0: xs[k], x1: xs[k + 1], y0: ys[i], y1: ys[i + 1] });
      }
    }
    return rects.map((r, k) => ({ ...room, id: `${room.id}_${k + 1}`, polygon: [[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]] }));
  };
  for (const room of model.rooms.flatMap(pieces)) {
    if (!(drop || brief.led) || ["staircase", "duct", "balcony", "porch", "parking", "sitout"].includes(room.type)) continue;
    if (!isRect(room.polygon)) { notes.push(`${room.name}: not a rectangle, false ceiling skipped`); continue; }
    const lv = level(room.level), b = bb(room.polygon), w = b.x1 - b.x0, d = b.y1 - b.y0, cx = (b.x0 + b.x1) / 2, cz = -(b.y0 + b.y1) / 2;
    const top = lv.elevation + ceilH(room), g = new Group(); g.name = `ceiling_${room.id}`; root.add(g);
    if (drop) {
      const border = Math.min(350, w / 4, d / 4), under = top - drop, raise = Math.min(120, drop / 2);
      // Four border strips at the low level, one raised centre panel, an LED cove in the step between.
      put(g, "ceiling", w, 40, border, cx, under + 20, cz - d / 2 + border / 2);
      put(g, "ceiling", w, 40, border, cx, under + 20, cz + d / 2 - border / 2);
      put(g, "ceiling", border, 40, d - 2 * border, cx - w / 2 + border / 2, under + 20, cz);
      put(g, "ceiling", border, 40, d - 2 * border, cx + w / 2 - border / 2, under + 20, cz);
      put(g, "ceiling", w - 2 * border, 40, d - 2 * border, cx, under + raise + 20, cz);
      if (brief.led) {
        const iw = w - 2 * border, id = d - 2 * border, y = under + raise / 2;
        put(g, "led", iw, 18, 30, cx, y, cz - id / 2 - 15); put(g, "led", iw, 18, 30, cx, y, cz + id / 2 + 15);
        put(g, "led", 30, 18, id, cx - iw / 2 - 15, y, cz); put(g, "led", 30, 18, id, cx + iw / 2 + 15, y, cz);
      }
    }
    if (brief.led) {
      const s = brief.ledSpacing ?? 1800, nx = Math.max(1, Math.floor(w / s)), nz = Math.max(1, Math.floor(d / s));
      const y = drop ? top - drop + Math.min(120, drop / 2) - 2 : top - 20;
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++)
        put(g, "panel", 600, 14, 600, b.x0 + (w / nx) * (i + 0.5), y, -(b.y0 + (d / nz) * (j + 0.5)));
    }
  }
  if (drop || brief.led) notes.push(`${drop ? `False ceiling ${drop} mm below the slab with a 350 mm border` : "No false ceiling"}${brief.led ? ", LED cove strip and 600 mm panel lights" : ""}.`);

  // Glass partitions: full-height panes between openings, aluminium rails, mullions and door frames.
  for (const wall of glass) {
    const lv = level(wall.level), [x0, y0] = wall.start, [x1, y1] = wall.end, len = Math.hypot(x1 - x0, y1 - y0);
    const ang = Math.atan2(y1 - y0, x1 - x0), ux = (x1 - x0) / len, uy = (y1 - y0) / len;
    const H = (wall.height ?? level(wall.level).floorToFloor - level(wall.level).slabThickness) - drop, base = lv.elevation + (wall.baseOffset ?? 0);
    const g = new Group(); g.name = `glass_${wall.id}`; root.add(g);
    const at = (s) => [x0 + ux * s, -(y0 + uy * s)];
    const seg = (a, c, kind, h, y, depth) => { const [px, pz] = at((a + c) / 2); put(g, kind, c - a, h, depth, px, y, pz, ang); };
    const gaps = glassOpenings.filter((o) => o.wall === wall.id).map((o) => { const s = o.offsetMode === "ratio" ? o.offset * len : o.offset; return { a: s, c: s + o.width, h: o.height }; }).sort((p, q) => p.a - q.a);
    seg(0, len, "frame", 50, base + 25, 50); seg(0, len, "frame", 50, base + H - 25, 50);
    let cur = 0;
    const pane = (a, c) => {
      const n = Math.max(1, Math.round((c - a) / 1200)), step = (c - a) / n;
      for (let i = 0; i < n; i++) {
        seg(a + step * i + 12, a + step * (i + 1) - 12, "glass", H - 100, base + H / 2, 12);
        seg(a + step * i - 20, a + step * i + 20, "frame", H, base + H / 2, 50);
      }
    };
    for (const gp of gaps) {
      if (gp.a > cur) pane(cur, gp.a);
      seg(gp.a - 25, gp.a + 25, "frame", gp.h, base + gp.h / 2, 60); seg(gp.c - 25, gp.c + 25, "frame", gp.h, base + gp.h / 2, 60); // jambs
      seg(gp.a, gp.c, "frame", 50, base + gp.h + 25, 60); // head
      if (gp.h + 50 < H) seg(gp.a, gp.c, "glass", H - gp.h - 75, base + gp.h + 50 + (H - gp.h - 75) / 2, 12); // glass above the door
      seg(gp.a + 25, gp.c - 25, "glass", gp.h - 50, base + (gp.h - 50) / 2, 12); // glass door leaf
      seg(gp.c - 130, gp.c - 90, "frame", 900, base + 1000, 40); // pull handle
      cur = gp.c;
    }
    if (cur < len) pane(cur, len); seg(0, 40, "frame", H, base + H / 2, 50); seg(len - 40, len, "frame", H, base + H / 2, 50);
  }
  if (glass.length) notes.push(`${glass.length} glass partition(s): 12 mm glass in aluminium frames, glass doors where the wall has openings.`);
  return notes;
}
