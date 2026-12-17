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
  const horiz = b.w >= b.h, long = horiz ? b.w : b.h, short = horiz ? b.h : b.w;
  const L = Math.max(1200, Math.min(4800, long - 2200)), Wd = Math.max(800, Math.min(1400, short - 2000));
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2, out = [];
  const t = horiz ? rect(cx - L / 2, cy - Wd / 2, L, Wd) : rect(cx - Wd / 2, cy - L / 2, Wd, L);
  out.push({ kind: "table", side: horiz ? "N" : "W", rect: t });
  const n = Math.max(2, Math.floor((L - 200) / 720));
  const pitch = (L - 200) / n;
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
    const along = -L / 2 + 100 + pitch * (i + 0.5) - C / 2;
    const off = s < 0 ? -Wd / 2 - 80 - C : Wd / 2 + 80;
    out.push({ kind: "chair", side: horiz ? (s < 0 ? "S" : "N") : (s < 0 ? "W" : "E"), rect: horiz ? rect(cx + along, cy + off, C, C) : rect(cx + off, cy + along, C, C) });
  }
  for (const s of [-1, 1]) { // heads of the table
    const off = s < 0 ? -L / 2 - 80 - C : L / 2 + 80;
    out.push({ kind: "chair", side: horiz ? (s < 0 ? "W" : "E") : (s < 0 ? "S" : "N"), rect: horiz ? rect(cx + off, cy - C / 2, C, C) : rect(cx - C / 2, cy + off, C, C) });
  }
  return out;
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
    const a = along0 + margin + c * pitchAlong, d = margin + r * pitchAcross + (r >= rows / 2 ? 600 : 0);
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

function cabin(room, b) {
  const horiz = b.w >= b.h, out = [], depth = horiz ? b.h : b.w;
  // Desk across the middle when the room is deep enough (boss behind it, two visitors in front).
  if (depth >= 3000) {
    const along = horiz ? b.x + (b.w - 1500) / 2 : b.y + (b.h - 1500) / 2, mid = depth / 2;
    if (horiz) {
      out.push({ kind: "desk", side: "N", rect: rect(along, b.y + mid, 1500, 750) });
      out.push({ kind: "chair", side: "N", rect: rect(along + 525, b.y + mid + 750 + 80, C + 50, C + 50) });
      for (const k of [0, 1]) out.push({ kind: "chair", side: "S", rect: rect(along + 150 + k * 700, b.y + mid - 80 - C, C, C) });
    } else {
      out.push({ kind: "desk", side: "W", rect: rect(b.x + mid, along, 750, 1500) });
      out.push({ kind: "chair", side: "W", rect: rect(b.x + mid + 750 + 80, along + 525, C + 50, C + 50) });
      for (const k of [0, 1]) out.push({ kind: "chair", side: "E", rect: rect(b.x + mid - 80 - C, along + 150 + k * 700, C, C) });
    }
  } else { // small cabin: desk on a wall, one chair, one visitor chair
    const side = horiz ? "N" : "W";
    if (horiz) { out.push({ kind: "desk", side, rect: rect(b.x + 300, b.y + b.h - 30 - 700, 1300, 700) }); out.push({ kind: "chair", side: "S", rect: rect(b.x + 300 + 425, b.y + b.h - 30 - 700 - 80 - C, C, C) }); }
    else { out.push({ kind: "desk", side, rect: rect(b.x + 30, b.y + b.h - 300 - 1300, 700, 1300) }); out.push({ kind: "chair", side: "E", rect: rect(b.x + 30 + 700 + 80, b.y + b.h - 300 - 1300 + 425, C, C) }); }
  }
  return out;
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
  return { conference, open: openPlan, cabin, reception }[kind](room, b, brief).map((p) => ({ ...p, room: room.id }));
}
