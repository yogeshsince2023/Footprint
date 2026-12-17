// Commercial furniture programs (mm, plan Y up). Each function returns candidate pieces in priority
// order; propose() keeps the ones that fit (no overlap, door clear) and reports the rest.
const NAME = [
  [/conference|meeting|board ?room/i, "conference"],
  [/reception|lobby|waiting/i, "reception"],
  [/cabin|director|boss|manager|\bmd\b|\bceo\b|principal|owner/i, "cabin"],
  [/office|workspace|work area|developer|iot|team|telecall|call cent|studio|cubicle|bullpen|desk|\bc\d+\b/i, "open"],
];

/** "open" | "cabin" | "conference" | "reception" | null for a room: its type first, then its name,
 *  but names are only read in a model with no bedrooms, so a home "Guest Room" stays a bedroom. */
export function commercialKind(room, model) {
  const byType = { office: "open", cabin: "cabin", conference: "conference", reception: "reception" }[room.type];
  if (byType) return byType;
  if (!model || model.rooms.some((r) => r.type === "bedroom")) return null;
  if (!["study", "dining", "living", "shop", "lobby", "unknown", "store"].includes(room.type)) return null;
  for (const [re, kind] of NAME) if (re.test(room.name)) return kind;
  return null;
}

const bbox = (room) => {
  const xs = room.polygon.map((p) => p[0]), ys = room.polygon.map((p) => p[1]);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
};
const rect = (x, y, w, h) => [x, y, x + w, y + h].map(Math.round);
const C = 450; // chair

function conference(room, b) {
  const horiz = b.w >= b.h, long = horiz ? b.w : b.h, short = horiz ? b.h : b.w, cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  const set = (L, Wd, ox, oy, chairs) => {
    const out = [{ kind: "table", side: horiz ? "N" : "W", rect: horiz ? rect(cx + ox - L / 2, cy + oy - Wd / 2, L, Wd) : rect(cx + oy - Wd / 2, cy + ox - L / 2, Wd, L) }];
    if (!chairs) return out;
    const n = Math.max(2, Math.floor((L - 200) / 720)), pitch = (L - 200) / n;
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      const along = ox - L / 2 + 100 + pitch * (i + 0.5) - C / 2, off = oy + (s < 0 ? -Wd / 2 - 80 - C : Wd / 2 + 80);
      out.push({ soft: true, kind: "chair", side: horiz ? (s < 0 ? "S" : "N") : (s < 0 ? "W" : "E"), rect: horiz ? rect(cx + along, cy + off, C, C) : rect(cx + off, cy + along, C, C) });
    }
    return out;
  };
  const alts = [];
  // Bigger table first; a table that would sit in front of a door is slid along the room, then made smaller.
  for (const [dl, ds] of [[2200, 2000], [2800, 2400], [3400, 2700], [4000, 3000]]) {
    const L = Math.max(1200, Math.min(4800, long - dl)), Wd = Math.max(800, Math.min(1400, short - ds));
    for (const ox of [0, -600, 600, -1200, 1200]) for (const oy of [0, -300, 300]) alts.push(set(L, Wd, ox, oy, true));
  }
  return [{ alts }];
}

function openPlan(room, b, brief) {
  const horiz = b.w >= b.h, margin = 300, deskW = 1400, deskD = 700, pitchAlong = 1500, pitchAcross = 1900;
  const along0 = horiz ? b.x : b.y, alongLen = horiz ? b.w : b.h, acrossLen = horiz ? b.h : b.w;
  const cols = Math.max(0, Math.floor((alongLen - 2 * margin + 100) / pitchAlong));
  const rows = Math.max(0, Math.floor((acrossLen - 2 * margin - 600 + 670) / pitchAcross)); // one 600 mm aisle; the last chair may sit in it
  const seats = Math.floor((b.w * b.h) / 1e6 / (brief.m2PerSeat ?? 4.5));
  const want = Math.max(1, Math.min(cols * rows, seats));
  const out = [];
  // Rows start at the far wall and face it, so the chair edge faces the aisle in the middle.
  for (let r = 0; r < rows && out.length / 2 < want; r++) for (let c = 0; c < cols && out.length / 2 < want; c++) {
    const a = (horiz ? along0 : 0) + margin + c * pitchAlong, d = margin + r * pitchAcross + (r >= rows / 2 ? 600 : 0);
    if (horiz) {
      out.push({ kind: "desk", side: "N", rect: rect(a, b.y + b.h - d - deskD, deskW, deskD) });
      out.push({ kind: "chair", side: "S", rect: rect(a + (deskW - C) / 2, b.y + b.h - d - deskD - 80 - C, C, C) });
    } else {
      out.push({ kind: "desk", side: "W", rect: rect(b.x + d, b.y + b.h - a - deskW, deskD, deskW) });
      out.push({ kind: "chair", side: "E", rect: rect(b.x + d + deskD + 80, b.y + b.h - a - deskW + (deskW - C) / 2, C, C) });
    }
  }
  return out;
}

const opp = { N: "S", S: "N", E: "W", W: "E" };

// A desk and chair against each wall in turn (long walls first, then slid along it), so one that
// sits in front of a door is dropped for the next. Same alternatives idea as reception().
function deskSets(b, dw, dd, visitors) {
  const horiz = b.w >= b.h, sets = [];
  for (const s of horiz ? ["N", "S", "E", "W"] : ["W", "E", "N", "S"]) for (const f of [0.5, 0.8, 0.2, 1, 0]) {
    const desk = onWall(b, s, dw, dd, f), vertical = s === "E" || s === "W";
    const mid = vertical ? (desk[1] + desk[3]) / 2 : (desk[0] + desk[2]) / 2;
    const cs = (off) => { // chair on the room side of the desk, `off` further out
      const e = { N: [mid - C / 2, desk[1] - 80 - C - off], S: [mid - C / 2, desk[3] + 80 + off], W: [desk[2] + 80 + off, mid - C / 2], E: [desk[0] - 80 - C - off, mid - C / 2] }[s];
      return rect(e[0], e[1], C, C);
    };
    const set = [{ kind: "desk", side: s, rect: desk }, { kind: "chair", side: opp[s], rect: cs(0) }];
    if (visitors) for (const k of [-1, 1]) { const r = cs(700); const sh = vertical ? [0, k * 350] : [k * 350, 0]; set.push({ soft: true, kind: "chair", side: s, rect: [r[0] + sh[0], r[1] + sh[1], r[2] + sh[0], r[3] + sh[1]] }); }
    sets.push(set);
  }
  return sets;
}

function cabin(room, b) {
  const depth = Math.min(b.w, b.h), big = depth >= 2400;
  return [{ alts: [...deskSets(b, big ? 1500 : 1300, big ? 750 : 700, true)] }];
}

// A piece against one wall, centred along it (or at a fraction). Same `group` = alternatives, first fit wins.
function onWall(b, side, w, d, frac = 0.5) {
  const vertical = side === "E" || side === "W", aw = vertical ? d : w, ah = vertical ? w : d;
  const x = side === "W" ? b.x + 30 : side === "E" ? b.x + b.w - 30 - aw : b.x + (b.w - aw) * frac;
  const y = side === "S" ? b.y + 30 : side === "N" ? b.y + b.h - 30 - ah : b.y + (b.h - ah) * frac;
  return rect(x, y, aw, ah);
}

function reception(room, b) {
  const out = [], opp = { N: "S", S: "N", E: "W", W: "E" };
  const sides = b.w >= b.h ? ["N", "W", "E", "S"] : ["W", "N", "S", "E"];
  for (const s of sides) for (const f of [0.5, 0.25, 0.75]) out.push({ group: "counter", kind: "counter", side: s, rect: onWall(b, s, 2400, 650, f) });
  for (const s of sides.map((x) => opp[x])) for (const f of [0.3, 0.7, 0.5]) out.push({ group: "sofa", kind: "sofa", side: s, rect: onWall(b, s, 2000, 870, f) });
  for (const s of sides.map((x) => opp[x])) for (const f of [0.3, 0.7, 0.5]) out.push({ group: "sofa", kind: "sofa", side: s, rect: onWall(b, s, 1500, 800, f) });
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  for (const [dx, dy] of [[0, 0], [500, 0], [-500, 0], [0, 500], [0, -500]]) out.push({ group: "table", kind: "table", side: "N", rect: rect(cx + dx - 450, cy + dy - 250, 900, 500) });
  return out;
}

export function officeProgram(room, kind, brief = {}) {
  const b = bbox(room);
  return { conference, open: openPlan, cabin, reception }[kind](room, b, brief).map((p) => (p.alts ? { alts: p.alts.map((set) => set.map((q) => ({ ...q, room: room.id }))) } : { ...p, room: room.id }));
}
