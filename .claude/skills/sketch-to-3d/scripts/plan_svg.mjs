// Detailed 2D floor plan per level as an SVG string: rooms (name, size, area), walls, doors (with swing), windows,
// furniture, overall dimensions, north arrow. Pure code, unit-tested. Plan mm -> SVG with y flipped.
const DOORS = new Set(["door", "french_door", "sliding_door"]);
const FILL = { living: "#f3e9d2", dining: "#f3e9d2", bedroom: "#e8eef3", kitchen: "#f6ecd9", toilet: "#e2eef0", bath: "#e2eef0", wc: "#e2eef0", study: "#ece8f2", puja: "#fbeed6" };
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const f1 = (n) => (Math.round(n * 10) / 10).toString();
const VERDICT = { good: "#2f7d32", ok: "#9a7b00", avoid: "#b3261e" };

function openingGeom(model, o) {
  const w = model.walls.find((x) => x.id === o.wall);
  const len = Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]);
  const ux = (w.end[0] - w.start[0]) / len, uy = (w.end[1] - w.start[1]) / len;
  const a = o.offsetMode === "ratio" ? o.offset * len : o.offset;
  return { w, ux, uy, nx: -uy, ny: ux, x0: w.start[0] + ux * a, y0: w.start[1] + uy * a, x1: w.start[0] + ux * (a + o.width), y1: w.start[1] + uy * (a + o.width) };
}

export function planSvgs(model, furniture = [], { vastu = null } = {}) {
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
      out.push(`<polygon data-room="${esc(r.id)}" class="room" points="${r.polygon.map((p) => `${X(p[0])},${Y(p[1])}`).join(" ")}" fill="${FILL[r.type] ?? "#f1efe8"}"/>`);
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
    for (const w of walls) out.push(`<line x1="${X(w.start[0])}" y1="${Y(w.start[1])}" x2="${X(w.end[0])}" y2="${Y(w.end[1])}" stroke="#2b2b2b" stroke-width="${w.thickness}" stroke-linecap="square"/>`);
    const wallIds = new Set(walls.map((w) => w.id));
    for (const o of model.openings.filter((o) => wallIds.has(o.wall))) {
      const g = openingGeom(model, o), t = g.w.thickness + 14;
      out.push(`<line x1="${X(g.x0)}" y1="${Y(g.y0)}" x2="${X(g.x1)}" y2="${Y(g.y1)}" stroke="#fdfbf5" stroke-width="${t}"/>`);
      if (DOORS.has(o.kind)) { // leaf + quarter-circle swing, hinged at the first end, opening to the wall normal side
        const hx = g.x0, hy = g.y0, lx = hx + g.nx * o.width, ly = hy + g.ny * o.width;
        out.push(`<line class="door" data-opening="${esc(o.id)}" x1="${X(hx)}" y1="${Y(hy)}" x2="${X(lx)}" y2="${Y(ly)}" stroke="#2b2b2b" stroke-width="22"/>`);
        const sweep = (g.ux * g.ny - g.uy * g.nx) > 0 ? 0 : 1;
        out.push(`<path d="M ${X(lx)} ${Y(ly)} A ${o.width} ${o.width} 0 0 ${sweep} ${X(g.x1)} ${Y(g.y1)}" fill="none" stroke="#8a8372" stroke-width="12" stroke-dasharray="40 30"/>`);
      } else {
        for (const k of [-1, 1]) out.push(`<line class="window" data-opening="${esc(o.id)}" x1="${X(g.x0 + g.nx * k * th * 0.45)}" y1="${Y(g.y0 + g.ny * k * th * 0.45)}" x2="${X(g.x1 + g.nx * k * th * 0.45)}" y2="${Y(g.y1 + g.ny * k * th * 0.45)}" stroke="#3b7ea1" stroke-width="16"/>`);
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
