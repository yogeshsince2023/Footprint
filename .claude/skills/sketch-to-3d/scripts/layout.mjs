import { commercialKind, officeProgram, seatTargets } from "./office_layout.mjs";
import { sketchFurniture } from "./sketch_furniture.mjs";

/** Fit a furniture list piece by piece. Pieces that leave the room, overlap or block a door are dropped
 *  and listed with the reason, so a hand-written plan never aborts the whole build. */
export function fitFurniture(model, items) {
  const kept = [], dropped = [];
  for (const item of items) {
    try { checkLayout(model, [...kept, item]); kept.push(item); }
    catch (e) { dropped.push({ item, reason: e.message }); }
  }
  return { kept, dropped };
}

// Millimetres, plan Y up. Use the same checks at proposal time and after browser edits.
export function checkLayout(model, layout) {
  const result = sketchFurniture(model, layout);
  const doors = model.openings.filter((o) =>
    ["door", "french_door", "sliding_door"].includes(o.kind),
  );
  for (const [index, item] of layout.entries()) {
    const {
      kind,
      room,
      rect: [a, b, c, d],
    } = item;
    const level = model.rooms.find((r) => r.id === room).level;
    if (c - a < 100 || d - b < 100) throw Error("Minimum footprint is 100 mm");
    if (item.side != null && !["N", "S", "W", "E"].includes(item.side))
      throw Error("Invalid back edge");
    if (
      kind === "table" &&
      ["living", "bedroom"].includes(model.rooms.find((r) => r.id === room).type)
    )
      result.items[index].h = 0.43;
    result.items[index].side = item.side ?? (c - a > d - b ? "N" : "W");
    if (kind === "counter" && commercialKind(model.rooms.find(r => r.id === room), model) === "reception")
      result.items[index].reception = true;
    for (const door of doors) {
      const wall = model.walls.find((w) => w.id === door.wall);
      if (!wall || wall.level !== level) continue;
      const [x, y] = wall.start,
        dx = wall.end[0] - x,
        dy = wall.end[1] - y,
        len = Math.hypot(dx, dy);
      const t =
        ((door.offsetMode === "ratio" ? door.offset * len : door.offset) + door.width / 2) / len;
      const px = x + dx * t,
        py = y + dy * t;
      if (
        Math.hypot(Math.max(a - px, 0, px - c), Math.max(b - py, 0, py - d)) <
        door.width / 2 + (kind === "chair" || kind === "beanbag" ? 150 : 450)
      )
        throw Error(kind + " blocks the doorway in " + room);
    }
  }
  return result.items;
}

const sizes = {
  bedroom: [
    ["bed", 1500, 2000],
    ["wardrobe", 1600, 550],
    ["table", 440, 400],
  ],
  living: [
    ["sofa", 2000, 870],
    ["tv", 1450, 360],
    ["table", 900, 500],
  ],
  kitchen: [
    ["counter", 2300, 610],
    ["counter", 1200, 600],
  ],
  dining: [
    ["table", 1500, 850],
    ["chair", 450, 440],
    ["chair", 450, 440],
  ],
  study: [
    ["desk", 1350, 650],
    ["chair", 460, 440],
  ],
};
export function propose(model, variant = 0, brief = {}) {
  const layout = [],
    notes = [];
  const open = model.rooms.filter(r => commercialKind(r,model) === "open");
  let remaining = seatTargets(brief).staff, roomsLeft = open.length;
  for (const room of model.rooms) {
    const xs = room.polygon.map((p) => p[0]),
      ys = room.polygon.map((p) => p[1]);
    const x = Math.min(...xs),
      y = Math.min(...ys),
      w = Math.max(...xs) - x,
      h = Math.max(...ys) - y;
    const ckind = commercialKind(room, model);
    if (ckind) {
      let placed = 0, total = 0;
      const done = new Set(), seen = new Set();
      const roomTarget = ckind === "open" ? Math.ceil(remaining / roomsLeft--) : 0;
      for (const { group, alts, rows, limit, ...piece } of officeProgram(room, ckind, { ...brief, roomTarget })) {
        if (rows) {
          let best = [];
          for (const pairs of rows) {
            const accepted = [];
            for (const pair of pairs) {
              if (accepted.length >= limit * 2) break;
              try { checkLayout(model, [...layout, ...accepted, ...pair]); }
              catch { continue; }
              accepted.push(...pair);
            }
            if (accepted.length > best.length) best = accepted;
            if (best.length >= limit * 2) break;
          }
          layout.push(...best);
          placed += best.length / 2;
          remaining = Math.max(0, remaining - best.length / 2);
          total += limit;
          continue;
        }
        if (alts) { // all-or-nothing sets: the first one that fits wins
          total++;
          const fits = (items) => { try { checkLayout(model, [...layout, ...items]); return true; } catch { return false; } };
          // best set = the one that keeps the most soft pieces (chairs), the first of equals
          const keep = (set) => { const hard = set.filter((q) => !q.soft); if (!fits(hard)) return null; const got = []; for (const { soft, ...q } of set.filter((q) => q.soft)) if (fits([...hard, ...got, q])) got.push(q); return [...hard, ...got]; };
          let best = null;
          for (const set of alts) { const r = keep(set); if (r && (!best || r.length > best.length)) best = r; }
          if (best) { layout.push(...best); placed++; }
          continue;
        }
        if (group && done.has(group)) continue;
        if (!group || !seen.has(group)) total++;
        if (group) seen.add(group);
        try { checkLayout(model, [...layout, piece]); layout.push(piece); placed++; if (group) done.add(group); } catch { /* does not fit or blocks a door */ }
      }
      if (!placed) notes.push(room.name + " · no furniture fits");
      else if (placed < total) notes.push(room.name + " · " + (total - placed) + " of " + total + " pieces skipped (overlap or door)");
      continue;
    }
    const program = sizes[room.type] ?? [];
    const orientation = Math.round((model.north?.angle ?? 0) / 90);
    const preferred =
      brief.vastu?.alignFurniture && model.north && model.north.source !== "default"
        ? { bedroom: 2, living: 3, kitchen: 1, study: 0 }[room.type]
        : undefined;
    const preference =
      brief.preferredSides?.[room.id] ??
      (preferred == null ? null : ["N", "E", "S", "W"][(preferred + orientation + 4) % 4]);
    if (preference && !["N", "E", "S", "W"].includes(preference))
      throw Error("Unknown preferred side in " + room.id);
    const order = ["N", "E", "S", "W"];
    let main;
    for (const [i, [kind, width, depth]] of program.entries()) {
      const choices = [];
      for (let j = 0; j < 4; j++) {
        const side = order[(variant + j) % 4],
          vertical = ["E", "W"].includes(side);
        const aw = vertical ? depth : width,
          ah = vertical ? width : depth;
        if (aw > w - 60 || ah > h - 60 || (vertical ? w - aw : h - ah) < (brief.clearance ?? 750))
          continue;
        for (const f of [0.5, 0.15, 0.85]) {
          let a = x + (side === "E" ? w - aw - 30 : side === "W" ? 30 : (w - aw) * f);
          let b = y + (side === "N" ? h - ah - 30 : side === "S" ? 30 : (h - ah) * f);
          if (kind === "table" && room.type === "dining") {
            a = x + (w - aw) / 2;
            b = y + (h - ah) / 2;
          }
          if (main && ((room.type === "living" && kind === "table") || kind === "chair")) {
            const [l, k, r, t] = main.rect,
              gap = kind === "chair" ? 80 : 420;
            a = vertical ? (side === "W" ? l - gap - aw : r + gap) : (r + l - aw) / 2;
            b = vertical ? (t + k - ah) / 2 : side === "S" ? k - gap - ah : t + gap;
          }
          const candidate = {
            room: room.id,
            kind,
            side,
            rect: [a, b, a + aw, b + ah].map(Math.round),
          };
          try {
            checkLayout(model, [...layout, candidate]);
          } catch {
            continue;
          }
          const target =
            i === 0
              ? preference
              : main && ["tv", "table", "chair"].includes(kind)
                ? order[(order.indexOf(main.side) + 2) % 4]
                : null;
          const score = (side === target ? 100 : 0) - j * 3 - Math.abs(f - 0.5);
          choices.push({ candidate, score });
        }
      }
      const best = choices.sort((a, b) => b.score - a.score)[0]?.candidate;
      if (best) {
        if (i === 0 && preference && best.side !== preference)
          notes.push(room.name + " · preferred side did not fit");
        layout.push(best);
        main ??= best;
      } else notes.push(room.name + " · no clear position for " + kind);
    }
  }
  return { layout, notes };
}

// Detailed components share one footprint, so edits and exported dimensions stay in sync.
export function components(items) {
  const parts = [];
  for (const [index, f] of items.entries()) {
    const wide = f.side === "N" || f.side === "S";
    const W = wide ? f.x1 - f.x0 : f.z1 - f.z0,
      D = wide ? f.z1 - f.z0 : f.x1 - f.x0;
    function add(x, z, w, d, y, h, color, role = "detail", shape = "box") {
      if (w <= 0 || d <= 0) return;
      const point = (u, v) =>
        f.side === "N"
          ? [f.x0 + u, f.z0 + v]
          : f.side === "S"
            ? [f.x1 - u, f.z1 - v]
            : f.side === "W"
              ? [f.x0 + v, f.z1 - u]
              : [f.x1 - v, f.z0 + u];
      const [a, b] = point(x, z),
        [c, e] = point(x + w, z + d);
      parts.push({
        ...f,
        index,
        kind: role,
        piece: f.kind,
        shape,
        x0: Math.min(a, c),
        x1: Math.max(a, c),
        z0: Math.min(b, e),
        z1: Math.max(b, e),
        y0: f.y0 + y,
        h,
        color,
      });
    }
    const wood = 0x8b6b4a;
    const legs = (height) => {
      for (const a of [0.06, 0.88])
        for (const b of [0.06, 0.88])
          add(W * a, D * b, W * 0.06, D * 0.06, 0, height, wood, "desk");
    };
    if (f.kind === "bed") {
      legs(0.08);
      for (let j = 0; j < 6; j++)
        add(W*(j+.02)/6,D*.06,W*.16,D*.016,.53,.46,0xbea284,"linen");
      add(0, 0, W, D, 0.08, 0.23, wood, "bed");
      add(0, 0, W, 0.06 * D, 0.31, 0.7, 0x98785d);
      add(0.02 * W, 0.06 * D, 0.96 * W, 0.93 * D, 0.31, 0.21, 0xf4ede1,"linen");
      for (const x of [0.08, 0.54]) add(x * W, 0.1 * D, 0.38 * W, 0.2 * D, 0.52, 0.135, 0xfffaf2,"linen");
      for (let j=0;j<9;j++)
        add(.015*W,(.796+j*.011)*D,.97*W,.005*D,.625,.003,0x896747,"linen");
      add(0.012 * W, 0.35 * D, 0.976 * W, 0.64 * D, 0.52, 0.07, 0x96a9a1, "sofa");
      add(0.01 * W, 0.79 * D, 0.98 * W, 0.105 * D, 0.59, 0.035, 0xe4d7be,"linen");
    } else if (f.kind === "sofa") {
      legs(0.14);
      add(0, 0, W, D, 0.14, 0.19, f.color, "sofa");
      for (const u of [0, 0.91]) add(u * W, 0, 0.09 * W, D, 0.33, 0.31, f.color, "sofa");
      for (let k = 0; k < 3; k++) {
        const u = (0.095 + k * 0.272) * W;
        add(u, 0.23 * D, 0.264 * W, 0.76 * D, 0.33, 0.15, f.color, "sofa");
        add(u, 0, 0.264 * W, 0.23 * D, 0.33, 0.53, f.color, "sofa");
      }
      for(const x of [.102,.70])
        add(x*W,.245*D,.19*W,.2*D,.48,.34,x<.5?0xe4c593:0xb76643,"linen");
    } else if (f.kind === "wardrobe" || f.kind === "counter") {
      const kitchen = f.kind === "counter",
        H = kitchen ? 0.87 : 2.1;
      add(0, 0, W, D * 0.94, 0, H, f.color, f.kind);
      for (let i = 0; i < 3; i++) {
        add(((i + 0.015) * W) / 3, D * 0.94, W * 0.32, D * 0.045, 0.06, H - 0.07, f.color, f.kind);
        add(((i + 0.83) * W) / 3, D * 0.985, W * 0.016, D * 0.015, H * 0.55, 0.17, 0x4c4034);
      }
      if (f.reception) {
        add(0, 0, W, D, H, 0.045, 0xe4d6be);
        add(.34*W, .4*D, .32*W, .08*D, H+.045, .31, 0x283039, "tv");
      } else if (kitchen) {
        add(0, 0, W, D, H, 0.045, 0x494844);
        add(0.14 * W, 0.16 * D, Math.min(0.56, 0.28 * W), 0.62 * D, H + 0.045, 0.015, 0xb8bec2, "tv"); // sink bowl
        add(0.58 * W, 0.18 * D, Math.min(0.6, 0.28 * W), 0.58 * D, H + 0.045, 0.014, 0x1e2224); // cooktop
      }
    } else if (f.kind === "plant") {
      add(0.2 * W, 0.2 * D, 0.6 * W, 0.6 * D, 0, 0.3, 0xa0603c, "desk", "cyl");
      add(0.05 * W, 0.05 * D, 0.9 * W, 0.9 * D, 0.28, (f.h - 0.3) * 0.55, f.color, "linen", "blob");
      add(0.0 * W, 0.18 * D, 0.62 * W, 0.62 * D, 0.5, (f.h - 0.3) * 0.5, 0x3f7a3a, "linen", "blob");
      add(0.32 * W, 0.12 * D, 0.62 * W, 0.62 * D, 0.62, (f.h - 0.3) * 0.5, 0x5f9a4c, "linen", "blob");
    } else if (f.kind === "fridge") {
      add(0, 0, W, D, 0, f.h, f.color, "counter");
      add(0.04 * W, 0.94 * D, 0.92 * W, 0.06 * D, 0.05, f.h - 0.1, 0xc4c8cb);
      add(0.8 * W, 0.9 * D, 0.04 * W, 0.1 * D, 0.9, 0.5, 0x4c4034);
    } else if (f.kind === "beanbag") {
      add(0.04 * W, 0.04 * D, 0.92 * W, 0.92 * D, 0, 0.36, f.color, "sofa", "blob");
      add(0.2 * W, 0.2 * D, 0.6 * W, 0.6 * D, 0.28, 0.14, f.color, "sofa", "blob");
    } else if (f.kind === "tv") {
      add(0, 0, W, D*.94, 0, 0.42, wood, "desk");
      for(let j=0;j<24;j++) add(W*j/24,D*.94,W*.033,D*.06,.045,.35,wood,"desk");
      add(0.08 * W, 0.3 * D, 0.84 * W, 0.1 * D, 0.56, 0.68, 0x22282b);
      add(0.45 * W, 0.3 * D, 0.1 * W, 0.1 * D, 0.42, 0.14, 0x313131);
    } else {
      legs(f.h - 0.06);
      add(0, 0, W, D, f.h - 0.06, 0.06, f.kind === "chair" ? f.color : wood, f.kind, f.kind === "table" && f.h < 0.6 ? "cyl" : "box");
      if(f.kind==="table" && f.h<.6){
        add(W*.3,D*.38,W*.34,D*.24,f.h,.032,0xf2e5cb);
        add(W*.32,D*.4,W*.32,D*.22,f.h+.032,.02,0x434e47);
      }
      if(f.kind==="desk"){
        add(.12 * W, .64 * D, .08, .08, f.h, .1, 0xf2f2f2, "detail", "cyl"); // mug
        add(.88 * W, .1 * D, .13, .13, f.h, .02, 0x2a2a2a, "detail", "cyl"); // lamp base
        add(.88 * W + .058, .1 * D + .058, .014, .014, f.h + .02, .34, 0x2a2a2a, "detail", "cyl"); // lamp arm
        add(.88 * W + .008, .1 * D + .008, .114, .114, f.h + .34, .07, 0xf6dd9a, "detail", "cyl"); // shade
        add(.28*W, .59*D, .40*W, .21*D, f.h, .018, 0x363d43);
        add(.74*W, .62*D, .056*W, .135*D, f.h, .025, 0x434a50);
        add(.245*W, .221*D, .51*W, .005*D, f.h+.095, .29, 0x516a79, "tv");
        add(0.24 * W, 0.16 * D, 0.52 * W, 0.06 * D, f.h + 0.08, 0.32, 0x1e2326, "tv");
        add(0.45 * W, 0.14 * D, 0.1 * W, 0.14 * D, f.h, 0.08, 0x3b3f42);
      }
      if(f.kind==="chair") add(W*.04,D*.1,W*.92,D*.86,f.h,.045,0xd7c4a8,"linen");
      if (f.kind === "chair") add(0, 0, W, D * 0.1, f.h, 0.43, f.color, "chair");
    }
  }
  return parts;
}
