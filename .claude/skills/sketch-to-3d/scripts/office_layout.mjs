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

function conference(room, b, brief) {
  const target = seatTargets(brief).meeting;
  const horiz = b.w >= b.h, long = horiz ? b.w : b.h, short = horiz ? b.h : b.w, cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  const set = (L, Wd, ox, oy, chairs) => {
    const out = [{ kind: "table", side: horiz ? "N" : "W", rect: horiz ? rect(cx + ox - L / 2, cy + oy - Wd / 2, L, Wd) : rect(cx + oy - Wd / 2, cy + ox - L / 2, Wd, L) }];
    if (!chairs) return out;
    const n = target ? Math.min(Math.ceil(target/2), Math.floor((L-100)/650)) : Math.max(2, Math.floor((L-200)/720));
    const pitch = (L-100)/n;
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      if (target && out.length > target) break;
      const along = ox - L / 2 + 50 + pitch * (i + 0.5) - C / 2, off = oy + (s < 0 ? -Wd / 2 - 80 - C : Wd / 2 + 80);
      out.push({ soft: true, kind: "chair", side: horiz ? (s < 0 ? "S" : "N") : (s < 0 ? "W" : "E"), rect: horiz ? rect(cx + along, cy + off, C, C) : rect(cx + off, cy + along, C, C) });
    }
    return out;
  };
  const alts = [];
  if (target) {
    const L = Math.max(1200, Math.ceil(target/2)*700+100);
    if (L <= long - 1200 && short >= 3000) {
      for (const ox of [0, -200, 200]) for (const oy of [0, 200, -200]) alts.push(set(L, 950, ox, oy, true));
    }
  }
  // Bigger table first; a table that would sit in front of a door is slid along the room, then made smaller.
  for (const [dl, ds] of [[2200, 2000], [2800, 2400], [3400, 2700], [4000, 3000]]) {
    const L = Math.max(1200, Math.min(4800, long - dl)), Wd = Math.max(800, Math.min(1400, short - ds));
    for (const ox of [0, -600, 600, -1200, 1200]) for (const oy of [0, -300, 300]) alts.push(set(L, Wd, ox, oy, true));
  }
  return [{ alts }];
}

// Explicit counts override short English brief phrases. A range sets a minimum.
export function seatTargets(brief = {}) {
  const text = String(brief.requirements ?? "");
  const staff = text.match(/\b(\d+)(?:\s*(?:-|to|\u2013)\s*\d+)?\s*(?:staff|employees?|workstations?|desks?)\b/i);
  const meeting = text.match(/\b(\d+)[ -]*(?:seats?|seater|person)[ -]+(?:conference|meeting|boardroom)/i);
  const count = value => Number.isSafeInteger(+value) && +value > 0 ? +value : 0;
  return { staff: count(brief.workstations ?? staff?.[1]), meeting: count(brief.conferenceSeats ?? meeting?.[1]) };
}

// Verify final footprints, including retained layouts. Each chair can serve only one desk.
export function reviewCapacity(model, layout, brief) {
  const requested = seatTargets(brief);
  const issues = [], rooms = [];
  let staff = 0, meeting = 0;
  for (const room of model.rooms) {
    const kind = commercialKind(room, model);
    if (!kind) continue;
    const items = layout.filter(i => i.room === room.id);
    const chairs = items.filter(i => i.kind === "chair");
    const desks = items.filter(i => i.kind === "desk");
    let paired = 0;
    for (const desk of desks) {
      const [x,y,X,Y] = desk.rect;
      const i = chairs.findIndex(({rect:[a,b,A,B]}) => {
        const u = (a+A)/2, v = (b+B)/2;
        return (u >= x && u <= X && ((B <= y && y-B <= 350) || (b >= Y && b-Y <= 350))) ||
          (v >= y && v <= Y && ((A <= x && x-A <= 350) || (a >= X && a-X <= 350)));
      });
      if (i >= 0) { chairs.splice(i,1); paired++; }
    }
    if (paired < desks.length) issues.push(room.name + ": " + (desks.length-paired) + " desk(s) without a nearby chair");
    if (kind === "open") staff += paired;
    const seats = kind === "conference" && items.some(i => i.kind === "table") ? chairs.length : 0;
    meeting = Math.max(meeting, seats);
    if (kind === "reception" && /reception lounge/i.test(brief.requirements ?? "") &&
      !items.some(i => ["chair","sofa","beanbag"].includes(i.kind))) issues.push(room.name + ": waiting seats missing");
    rooms.push({ room: room.id, paired, seats });
  }
  if (staff < requested.staff) issues.push("Open workstations: " + staff + " of " + requested.staff + " requested");
  if (meeting < requested.meeting) issues.push("Conference seats: " + meeting + " of " + requested.meeting + " requested");
  return { requested, actual: { staff, meeting }, rooms, issues };
}

function openPlan(room, b, brief) {
  const gap = Math.max(600, Number(brief.clearance) || 800);
  const limit = brief.roomTarget || Math.max(1, Math.floor(b.w * b.h / 1e6 / (brief.m2PerSeat || 4.5)));
  const rows = [];
  for (const horizontal of [b.w >= b.h, b.w < b.h]) {
    const length = horizontal ? b.w : b.h, width = horizontal ? b.h : b.w;
    const box = (u,v,w,d) => horizontal ? rect(b.x+u,b.y+v,w,d) : rect(b.x+v,b.y+u,d,w);
    for (const [w,d] of [[1400,700],[1200,600]]) {
      const depth = d + 80 + C;
      const bench = width >= 2 * (depth + gap);
      const sides = bench || width >= 2 * depth + gap + 100 ? 2 : 1;
      if (width < depth + gap + 50) continue;
      const cols = Math.floor((length - 2 * (bench ? gap : 50) + 50) / (w+50));
      if (cols < 1) continue;
      const pairs = [];
      for (let i=0; i<cols; i++) for (let j=0; j<sides; j++) {
        const u = (length - cols*(w+50)+50)/2 + i*(w+50);
        const forward = bench ? j === 1 : j === 0;
        const pos = bench ? width/2 + (forward ? 0 : -d) : (forward ? 50 : width-50-d);
        const side = horizontal ? (forward ? "S" : "N") : (forward ? "W" : "E");
        pairs.push([
          {kind:"desk", side, room:room.id, rect:box(u,pos,w,d)},
          {kind:"chair", side:opp[side], room:room.id, rect:box(u+(w-C)/2,pos+(forward ? d+80 : -80-C),C,C)}
        ]);
      }
      rows.push(pairs);
    }
  }
  if (!rows.length) return [];
  return [{ rows, limit }];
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
  for (const s of sides) for (const f of [.02, .98]) out.push({ group: "sofa", kind: "sofa", side: s, rect: onWall(b, s, 1000, 740, f) });
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  for (const [dx, dy] of [[0, 0], [500, 0], [-500, 0], [0, 500], [0, -500]]) out.push({ group: "table", kind: "table", side: "N", rect: rect(cx + dx - 450, cy + dy - 250, 900, 500) });
  return out;
}

export function officeProgram(room, kind, brief = {}) {
  const b = bbox(room);
  return { conference, open: openPlan, cabin, reception }[kind](room, b, brief).map((p) => (p.alts ? { alts: p.alts.map((set) => set.map((q) => ({ ...q, room: room.id }))) } : { ...p, room: room.id }));
}
