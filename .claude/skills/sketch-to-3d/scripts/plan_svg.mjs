// Detailed 2D floor plan per level as an SVG string: rooms (name, size, area), walls, doors (with swing), windows,
// furniture, overall dimensions, north arrow. Pure code, unit-tested. Plan mm -> SVG with y flipped.
const DOORS = new Set(["door", "french_door", "sliding_door"]);
const FILL = { living: "#f3e9d2", dining: "#f3e9d2", bedroom: "#e8eef3", kitchen: "#f6ecd9", toilet: "#e2eef0", bath: "#e2eef0", wc: "#e2eef0", study: "#ece8f2", puja: "#fbeed6" };
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const f1 = (n) => (Math.round(n * 10) / 10).toString();
const VERDICT = { good: "#2f7d32", ok: "#9a7b00", avoid: "#b3261e" };
const unc = (item) => (item?.source === "ai" && (item.confidence == null || item.confidence < 0.75) ? ' data-uncertain="1"' : "");

function openingGeom(model, o) {
  const w = model.walls.find((x) => x.id === o.wall);
  const len = Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]);
  const ux = (w.end[0] - w.start[0]) / len, uy = (w.end[1] - w.start[1]) / len;
  const a = o.offsetMode === "ratio" ? o.offset * len : o.offset;
  return { w, ux, uy, nx: -uy, ny: ux, x0: w.start[0] + ux * a, y0: w.start[1] + uy * a, x1: w.start[0] + ux * (a + o.width), y1: w.start[1] + uy * (a + o.width) };
}

const SYM = { // services symbols, drawn in mm around (cx,cy); colours follow trade: electrical amber/green, water blue, drain brown
  light: (c) => `<circle r="75" fill="#fff6c9" stroke="#b58900" stroke-width="14"/>`,
  fan: (c) => `<circle r="250" fill="none" stroke="#7a6a00" stroke-width="12" stroke-dasharray="30 24"/><path d="M-210 0H210M0-210V210" stroke="#7a6a00" stroke-width="22"/><circle r="40" fill="#7a6a00"/>`,
  socket6: (c) => `<rect x="-55" y="-55" width="110" height="110" fill="#fff" stroke="#2f7d32" stroke-width="16"/><circle r="22" fill="#2f7d32"/>`,
  socket16: (c) => `<rect x="-75" y="-75" width="150" height="150" fill="#fde9e7" stroke="#b3261e" stroke-width="18"/><circle r="30" fill="#b3261e"/>`,
  switchboard: (c) => `<rect x="-120" y="-70" width="240" height="140" fill="#2f7d32"/><path d="M-60 0h120" stroke="#fff" stroke-width="20"/>`,
  db: (c) => `<rect x="-190" y="-120" width="380" height="240" fill="#b3261e"/><text y="45" font-size="130" font-weight="700" fill="#fff" text-anchor="middle">DB</text>`,
  exhaust: (c) => `<circle r="140" fill="#eef" stroke="#555" stroke-width="14"/><path d="M-90-90L90 90M90-90L-90 90" stroke="#555" stroke-width="16"/>`,
  ac: (c) => `<rect x="-450" y="-110" width="900" height="220" rx="60" fill="#e3f1fb" stroke="#1f6fa5" stroke-width="18"/><path d="M-330 40H330" stroke="#1f6fa5" stroke-width="14"/>`,
  ac_out: (c) => `<rect x="-330" y="-190" width="660" height="380" fill="#fff" stroke="#1f6fa5" stroke-width="18" stroke-dasharray="40 24"/><circle r="130" fill="none" stroke="#1f6fa5" stroke-width="14"/>`,
  cooler: (c) => `<rect x="-300" y="-220" width="600" height="440" fill="#dff5f2" stroke="#0f766e" stroke-width="18"/><path d="M-180-90H180M-180 0H180M-180 90H180" stroke="#0f766e" stroke-width="12"/>`,
  geyser: (c) => `<circle r="150" fill="#ffe9d1" stroke="#c2570c" stroke-width="18"/><text y="45" font-size="130" font-weight="700" fill="#c2570c" text-anchor="middle">G</text>`,
  wc: (c) => `<ellipse rx="170" ry="230" fill="#fff" stroke="#1f6fa5" stroke-width="18"/><ellipse rx="110" ry="130" cy="40" fill="none" stroke="#1f6fa5" stroke-width="12"/>`,
  shower: (c) => `<rect x="-190" y="-190" width="380" height="380" fill="#e3f1fb" stroke="#1f6fa5" stroke-width="18"/><circle r="70" fill="#1f6fa5"/>`,
  tap: (c) => `<g transform="scale(2.1)"><circle r="120" fill="#fff" stroke="#1f6fa5" stroke-width="14"/><path d="M0-95C55-25 85 20 0 80C-85 20-55-25 0-95Z" fill="#00b7ff" stroke="#1f6fa5" stroke-width="12"/></g>`,
  stack: (c) => `<circle r="130" fill="#6b4a2b"/><circle r="70" fill="#fff"/>`,
  chamber: (c) => `<rect x="-190" y="-190" width="380" height="380" fill="#efe3d3" stroke="#6b4a2b" stroke-width="20"/><path d="M-190-190L190 190M190-190L-190 190" stroke="#6b4a2b" stroke-width="14"/>`,
  sump: (c) => `<rect x="-420" y="-300" width="840" height="600" fill="#cfe8f7" stroke="#1f6fa5" stroke-width="24"/>`,
  tank: (c) => `<circle r="${Math.round(Math.sqrt((c.litres ?? 500) / 1000 / (Math.PI * 1.1)) * 1000 + 120)}" fill="#cfe8f7" fill-opacity=".7" stroke="#1f6fa5" stroke-width="26" stroke-dasharray="70 40"/>`,
  ev: (c) => `<rect x="-90" y="-90" width="180" height="180" fill="#e6f7e6" stroke="#2f7d32" stroke-width="18"/>`,
  bell: (c) => `<circle r="80" fill="#fff6c9" stroke="#b58900" stroke-width="14"/>`,
};
SYM.wc2 = SYM.wc; SYM.basin = SYM.tap; SYM.sink = SYM.tap; SYM.ro = SYM.tap;
const RUN = { pipe: ["#1f6fa5", "30", "70 45"], drain: ["#6b4a2b", "30", "100 55"] };
// which layer(s) each symbol belongs to: elec = wiring points, cool = fans / AC / cooler, water = taps, tank, drains
const LAYER = { light: "elec", fan: "elec cool", socket6: "elec", socket16: "elec", switchboard: "elec", db: "elec", exhaust: "elec", ev: "elec", bell: "elec", ac: "cool", ac_out: "cool", cooler: "cool",
  geyser: "water elec", wc: "water drain", shower: "water drain", tap: "water drain", sink: "water drain", ro: "water", basin: "water drain", stack: "drain", chamber: "drain", sump: "water", tank: "water" };
const LABELED = new Set(["ac", "ac_out", "cooler", "geyser", "tank", "sump", "chamber", "stack", "wc", "shower", "ro", "ev", "tap", "sink", "basin"]);
export const SERVICE_LEGEND = {
  elec: [["db", "Distribution board (DB)"], ["switchboard", "Switchboard at the door"], ["light", "Ceiling light"], ["fan", "Ceiling fan"], ["socket6", "6 A socket"], ["socket16", "16 A socket (heavy load)"], ["exhaust", "Exhaust fan"]],
  cool: [["ac", "AC indoor unit"], ["ac_out", "AC outdoor unit"], ["fan", "Ceiling fan"], ["cooler", "Air cooler"]],
  water: [["tank", "Overhead tank (on the roof)"], ["sump", "Underground sump"], ["tap", "Tap / sink / basin"], ["shower", "Shower"], ["wc", "Toilet (WC)"], ["geyser", "Geyser (hot water)"]],
  drain: [["wc", "Toilet (WC)"], ["shower", "Shower"], ["tap", "Basin / sink drain"], ["stack", "Soil stack (vertical drain)"], ["chamber", "Inspection chamber"]],
};
export const LAYER_LINES = { elec: "Thick amber: main cable from the board to each room, through doors. Thin amber dots: lights and fans joined in a loop. Green dots: sockets, low along the walls.", cool: "Blue dashed line: AC copper pipe and drain from indoor to outdoor unit.", water: "Solid blue: cold-water pipe from the riser to each fixture along the wall. Faint blue dots: pipe on the roof from the tank to the riser. Bright blue drop: tap, basin or sink.", drain: "Brown dashed: drain falling from each fixture to the soil stack, then to the inspection chamber outside." };
export function legendHtml(layer) {
  return SERVICE_LEGEND[layer].map(([k, t]) => `<span class="lg"><svg viewBox="-330 -330 660 660" width="26" height="26">${SYM[k]({ litres: 500 })}</svg>${t}</span>`).join("") + `<div class="lgn">${LAYER_LINES[layer]}</div>`;
}

function servicesLayer(svc, levelId, X, Y, fs, rooms) {
  const o = [], pl = (pts, cls, stroke, w, dash, op) => `<polyline class="L ${cls}" points="${pts.join(" ")}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-dasharray="${dash}" stroke-linejoin="round" opacity="${op}"/>`;
  for (const r of svc.runs.filter((r) => r.level === levelId)) {
    const pts = r.path.map((q) => `${X(q[0])},${Y(q[1])}`);
    const st = r.kind === "wire" ? (r.sub === "trunk" ? ["L-elec", "#d98e04", 70, "0", 0.95] : r.sub === "lf" ? ["L-elec", "#d98e04", 42, "90 90", 0.95] : ["L-elec", "#2f7d32", 42, "50 90", 0.95])
      : r.kind === "supply" ? ["L-water", "#1f6fa5", 64, "0", 0.9]
      : r.kind === "riser" ? ["L-water", "#1f6fa5", 50, "20 120", 0.65]
      : r.kind === "pipe" ? ["L-cool", "#3d9be0", 64, "160 90", 0.95]
      : r.kind === "duct" ? ["L-cool", "#64748b", 52, "100 60", 0.8]
      : ["L-drain", "#7a4b2a", 70, "200 110", 0.95];
    o.push(pl(pts, st[0], st[1], st[2], st[3], st[4]));
  }
  for (const it of svc.items.filter((i) => i.level === levelId)) {
    const sym = SYM[it.kind]; if (!sym) continue;
    const cls = "L " + LAYER[it.kind].split(" ").map((l) => "L-" + l).join(" ") + (/AC 16A|cooler 6A/.test(it.label ?? "") ? " L-cool" : "");
    o.push(`<g class="sym ${cls} ${it.kind}" data-room="${esc(it.room ?? "")}" transform="translate(${X(it.x)},${Y(it.y)}) scale(1.35)" font-family="system-ui,sans-serif"><title>${esc(it.label ?? it.kind)}</title>${sym(it)}</g>`);
    if (LABELED.has(it.kind) && it.label) o.push(`<text class="${cls}" x="${X(it.x)}" y="${Number(Y(it.y)) + (it.kind === "tank" || it.kind === "sump" ? 0 : 400)}" font-family="system-ui" font-size="${fs * 0.8}" font-weight="700" fill="#223" text-anchor="middle" stroke="#fdfbf5" stroke-width="${fs * 0.2}" paint-order="stroke" stroke-linejoin="round">${esc(it.label)}</text>`);
  }
  // one plain-language line per room and layer, under the room name
  for (const r of rooms) {
    const row = svc.rooms.find((x) => x.room === r.id); if (!row) continue;
    const xs = r.polygon.map((p) => p[0]), ys = r.polygon.map((p) => p[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const sock = row.sockets6 + row.sockets16, plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
    const lines = {
      elec: [plural(row.lights, "light"), row.fans && plural(row.fans, "fan"), sock && plural(sock, "socket")].filter(Boolean).join(" · "),
      cool: row.ac ? `AC ${row.ac.tr} TR` + (row.fans ? ` + ${plural(row.fans, "fan")}` : "") : row.cooler ? "air cooler" + (row.fans ? ` + ${plural(row.fans, "fan")}` : "") : row.fans ? plural(row.fans, "fan") : "",
      water: [...row.fixtures, row.geyser && "geyser"].filter(Boolean).join(" · "),
    }, col = { elec: "#8a5a00", cool: "#14587f", water: "#14587f" };
    for (const [l, t] of Object.entries(lines)) if (t) { // stacked lines with a halo, so small rooms stay readable
      const parts = t.split(" · "), fz = fs * 0.85;
      o.push(`<text class="L L-${l}" pointer-events="none" x="${X(cx)}" y="${Number(Y(cy)) + fs * 3.2}" font-family="system-ui,sans-serif" font-size="${fz}" font-weight="700" fill="${col[l]}" text-anchor="middle" stroke="#fdfbf5" stroke-width="${fz * 0.3}" paint-order="stroke" stroke-linejoin="round">` +
        parts.map((x, i) => `<tspan x="${X(cx)}" dy="${i ? fz * 1.15 : 0}">${esc(x)}</tspan>`).join("") + `</text>`);
    }
  }
  return o.join("");
}

export function planSvgs(model, furniture = [], { vastu = null, services = null } = {}) {
  const roomLevel = new Map(model.rooms.map((r) => [r.id, r.level]));
  const vz = new Map((vastu?.rooms ?? []).map((r) => [r.room, r]));
  return model.levels.map((lv) => {
    const walls = model.walls.filter((w) => w.level === lv.id);
    const rooms = model.rooms.filter((r) => r.level === lv.id);
    const pts = [...walls.flatMap((w) => [w.start, w.end]), ...rooms.flatMap((r) => r.polygon)];
    if(!pts.length)pts.push([0,0],[1000,1000]);
    const x0 = Math.min(...pts.map((p) => p[0])), x1 = Math.max(...pts.map((p) => p[0])), y0 = Math.min(...pts.map((p) => p[1])), y1 = Math.max(...pts.map((p) => p[1]));
    const th = Math.max(...walls.map((w) => w.thickness), 115) / 2, M = 1800;
    const W = x1 - x0 + 2 * M, H = y1 - y0 + 2 * M;
    const X = (x) => Number(f1(x - x0 + M)), Y = (y) => Number(f1(y1 - y + M)); // numbers, so Y(cy) + k adds
    const fs = Math.max(190, Math.min(300, Math.min(W, H) / 32));
    const out = [];
    out.push(`<rect width="${f1(W)}" height="${f1(H)}" fill="#fdfbf5"/>`);
    for (const r of rooms) {
      const xs = r.polygon.map((p) => p[0]), ys = r.polygon.map((p) => p[1]);
      const area = Math.abs(r.polygon.reduce((s, p, i) => s + p[0] * r.polygon[(i + 1) % r.polygon.length][1] - r.polygon[(i + 1) % r.polygon.length][0] * p[1], 0)) / 2 / 1e6;
      out.push(`<polygon data-room="${esc(r.id)}"${unc(r)} class="room" points="${r.polygon.map((p) => `${X(p[0])},${Y(p[1])}`).join(" ")}" fill="${FILL[r.type] ?? "#f1efe8"}"/>`);
      void xs; void ys; void area;
    }
    for (const it of furniture.filter((i) => roomLevel.get(i.room) === lv.id && i.kind !== "pillow" && i.h > 0.05)) {
      out.push(`<rect class="furn" data-owner="${esc(it.room)}" data-item="${furniture.indexOf(it)}" x="${X(it.x0 * 1000)}" y="${Y(-it.z0 * 1000)}" width="${f1((it.x1 - it.x0) * 1000)}" height="${f1((it.z1 - it.z0) * 1000)}" fill="#ffffff" fill-opacity="0.65" stroke="#8a8372" stroke-width="12"><title>${esc(it.kind)}</title></rect>`);
      if(it.side){
        const cx=X((it.x0+it.x1)*500),cy=Y(-(it.z0+it.z1)*500);
        const w=(it.x1-it.x0)*1000,h=(it.z1-it.z0)*1000;
        const size=Math.min(fs*.65,Math.max(w,h)/(it.kind.length*.72),Math.min(w,h)*.42);
        out.push(`<text class="piece-label" pointer-events="none" transform="translate(${cx},${cy}) rotate(${h>w?-90:0})" font-size="${size}" font-family="system-ui" fill="#5a5042" dominant-baseline="central" text-anchor="middle">${esc(it.kind)}</text>`);
      }
    }
    for (const w of walls) out.push(`<line class="wall" data-wall="${esc(w.id)}"${unc(w)} x1="${X(w.start[0])}" y1="${Y(w.start[1])}" x2="${X(w.end[0])}" y2="${Y(w.end[1])}" stroke="#2b2b2b" stroke-width="${w.thickness}" stroke-linecap="square"/>`);
    const wallIds = new Set(walls.map((w) => w.id));
    for (const o of model.openings.filter((o) => wallIds.has(o.wall))) {
      const g = openingGeom(model, o), t = g.w.thickness + 14;
      out.push(`<line x1="${X(g.x0)}" y1="${Y(g.y0)}" x2="${X(g.x1)}" y2="${Y(g.y1)}" stroke="#fdfbf5" stroke-width="${t}"/>`);
      if (DOORS.has(o.kind)) { // leaf + quarter-circle swing, hinged at the first end, opening to the wall normal side
        const hx = g.x0, hy = g.y0, lx = hx + g.nx * o.width, ly = hy + g.ny * o.width;
        out.push(`<line class="door" data-opening="${esc(o.id)}"${unc(o)} x1="${X(hx)}" y1="${Y(hy)}" x2="${X(lx)}" y2="${Y(ly)}" stroke="#2b2b2b" stroke-width="22"/>`);
        const sweep = (g.ux * g.ny - g.uy * g.nx) > 0 ? 0 : 1;
        out.push(`<path d="M ${X(lx)} ${Y(ly)} A ${o.width} ${o.width} 0 0 ${sweep} ${X(g.x1)} ${Y(g.y1)}" fill="none" stroke="#8a8372" stroke-width="12" stroke-dasharray="40 30"/>`);
      } else {
        for (const k of [-1, 1]) out.push(`<line class="window" data-opening="${esc(o.id)}"${unc(o)} x1="${X(g.x0 + g.nx * k * th * 0.45)}" y1="${Y(g.y0 + g.ny * k * th * 0.45)}" x2="${X(g.x1 + g.nx * k * th * 0.45)}" y2="${Y(g.y1 + g.ny * k * th * 0.45)}" stroke="#3b7ea1" stroke-width="16"/>`);
      }
    }
    for (const r of rooms) {
      const xs = r.polygon.map((p) => p[0]), ys = r.polygon.map((p) => p[1]);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      const area = Math.abs(r.polygon.reduce((s, p, i) => s + p[0] * r.polygon[(i + 1) % r.polygon.length][1] - r.polygon[(i + 1) % r.polygon.length][0] * p[1], 0)) / 2 / 1e6;
      const dim = `${f1((Math.max(...xs) - Math.min(...xs)) / 1000)} x ${f1((Math.max(...ys) - Math.min(...ys)) / 1000)} m`;
      const v = vz.get(r.id);
      out.push(`<g class="label" data-room="${esc(r.id)}" font-family="system-ui,sans-serif" text-anchor="middle" pointer-events="none" stroke="#fdfbf5" stroke-width="${f1(fs * 0.22)}" paint-order="stroke" stroke-linejoin="round">` +
        `<text x="${X(cx)}" y="${Y(cy) - fs * 0.5}" font-size="${fs}" font-weight="700" fill="#222">${esc(r.name)}</text>` +
        `<text x="${X(cx)}" y="${Y(cy) + fs * 0.7}" font-size="${fs * 0.8}" fill="#444">${dim}</text>` +
        `<text x="${X(cx)}" y="${Y(cy) + fs * 1.65}" font-size="${fs * 0.8}" fill="#666">${f1(area)} m2</text>` +
        (v && v.verdict !== "unknown" ? `<text x="${X(cx)}" y="${Y(cy) + fs * 2.6}" font-size="${fs * 0.75}" font-weight="700" fill="${VERDICT[v.verdict]}">Vastu ${esc(v.zone)}: ${v.verdict}</text>` : "") + `</g>`);
    }
    if (services) out.push(`<g class="svc">${servicesLayer(services, lv.id, X, Y, fs, rooms)}</g>`);
    // overall dimensions (outside the walls), then the north arrow
    const dw = (x1 - x0 + 2 * th) / 1000, dh = (y1 - y0 + 2 * th) / 1000, oy = Y(y0 - th - 700), ox = X(x0 - th - 700);
    out.push(`<g stroke="#555" stroke-width="12" fill="#555" font-family="system-ui,sans-serif" font-size="${fs * 0.9}" text-anchor="middle">` +
      `<line x1="${X(x0 - th)}" y1="${oy}" x2="${X(x1 + th)}" y2="${oy}" fill="none"/><text class="dim" x="${X((x0 + x1) / 2)}" y="${Number(oy) + fs * 1.3}" stroke="none">${f1(dw)} m</text>` +
      `<line x1="${ox}" y1="${Y(y1 + th)}" x2="${ox}" y2="${Y(y0 - th)}" fill="none"/><text class="dim" transform="translate(${Number(ox) - fs * 0.5},${Y((y0 + y1) / 2)}) rotate(-90)" stroke="none">${f1(dh)} m</text></g>`);
    if(vastu && !vastu.north_known) out.push(`<text x="${M}" y="620" font-family="system-ui" font-size="${fs*.75}" fill="#755125">Vastu provisional · north assumed</text>`);
    const a = ((model.north?.angle ?? 0) * Math.PI) / 180, nx = Math.sin(a), ny = -Math.cos(a), nc = [W - 900, 900], r = 520;
    out.push(`<g font-family="system-ui,sans-serif" text-anchor="middle"><circle cx="${nc[0]}" cy="${nc[1]}" r="${r}" fill="none" stroke="#555" stroke-width="12"/>` +
      `<line x1="${f1(nc[0] - nx * r * 0.7)}" y1="${f1(nc[1] - ny * r * 0.7)}" x2="${f1(nc[0] + nx * r * 0.9)}" y2="${f1(nc[1] + ny * r * 0.9)}" stroke="#b3261e" stroke-width="40"/>` +
      `<text x="${f1(nc[0] + nx * r * 1.45)}" y="${f1(nc[1] + ny * r * 1.45 + fs * 0.3)}" font-size="${fs}" font-weight="700" fill="#b3261e">N${model.north?.source === "default" || !model.north ? "?" : ""}</text></g>`);
    return { level: lv.id, name: lv.name, width: W, height: H, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f1(W)} ${f1(H)}" width="100%" preserveAspectRatio="xMidYMid meet">${out.join("")}</svg>` };
  });
}
