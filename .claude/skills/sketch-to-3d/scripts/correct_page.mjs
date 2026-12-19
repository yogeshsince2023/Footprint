// Sketch correction page: the sketch beside the parsed plan. The user renames rooms, drags walls, removes or resizes doors and windows, then downloads the fixed model.json.
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// Move one wall sideways by `delta` mm (along its left normal). Wall ends that touch other walls, and room corners on the wall's faces, follow.
// shortcut: a neighbour that runs in line with the wall gets skewed, not moved; fine for sketches that are mostly boxes.
export function moveWall(model, wallId, delta) {
  const w = model.walls.find((x) => x.id === wallId); if (!w) throw new Error("no wall " + wallId);
  const dx = w.end[0] - w.start[0], dy = w.end[1] - w.start[1], L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
  const shift = (p) => [p[0] + nx * delta, p[1] + ny * delta], same = (p, q) => Math.abs(p[0] - q[0]) < 1 && Math.abs(p[1] - q[1]) < 1;
  const ends = [w.start, w.end].map((p) => [...p]);
  for (const o of model.walls) {
    if (o.level !== w.level) continue;
    if (o.id === wallId) { o.start = shift(o.start); o.end = shift(o.end); continue; }
    for (const e of ends) { if (same(o.start, e)) o.start = shift(o.start); if (same(o.end, e)) o.end = shift(o.end); }
  }
  for (const r of model.rooms) {
    if (r.level !== w.level) continue;
    r.polygon = r.polygon.map((p) => {
      const rx = p[0] - ends[0][0], ry = p[1] - ends[0][1], along = rx * ux + ry * uy, off = Math.abs(rx * nx + ry * ny);
      return off <= w.thickness / 2 + 5 && along >= -w.thickness && along <= L + w.thickness ? shift(p) : p;
    });
  }
  return model;
}

export function buildCorrectionPage({ model, sketch = "", title = "Check the plan" }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>
:root{--ink:#1d2b24;--paper:#f6f1e7;--card:#fffdf8;--line:#ddd5c3;--acc:#b4572f;--ok:#2f7d4f}
*{box-sizing:border-box}body{margin:0;font:15px/1.45 "Segoe UI",system-ui,sans-serif;background:var(--paper);color:var(--ink);display:grid;grid-template-rows:auto 1fr;height:100vh}
header{display:flex;gap:12px;align-items:center;padding:10px 16px;border-bottom:1px solid var(--line);background:var(--card);flex-wrap:wrap}
h1{font:600 20px Georgia,serif;margin:0 auto 0 0}
button,select,input{font:inherit}button{border:1px solid var(--line);background:#fff;border-radius:8px;padding:6px 12px;cursor:pointer}button.pri{background:#1f3a2e;color:#fff;border-color:#1f3a2e}button.on{background:#1f3a2e;color:#fff}
main{display:grid;grid-template-columns:${sketch ? "1fr 1.3fr" : "1.3fr"} 300px;min-height:0}
.pane{min-height:0;overflow:auto;border-right:1px solid var(--line);padding:10px;background:var(--card)}
.pane h2{font:600 13px system-ui;text-transform:uppercase;letter-spacing:.08em;color:#6a766e;margin:0 0 8px}
.sk img{width:100%;display:block;border:1px solid var(--line);border-radius:8px}
svg{width:100%;height:calc(100% - 28px);background:#fbf8f0;border:1px solid var(--line);border-radius:8px;touch-action:none}
.wall{stroke:#2c3a33;stroke-linecap:butt;cursor:move}.wall:hover{stroke:var(--acc)}.wall.sel{stroke:var(--acc)}
.room{fill:#e9e2cf;stroke:none;cursor:pointer;opacity:.75}.room:hover{fill:#d8cfb5}.room.sel{fill:#f1c9a8}
.open{cursor:pointer}.open.sel rect{stroke:var(--acc);stroke-width:30}
.side label{display:block;font-size:12px;color:#6a766e;margin:10px 0 3px}.side input,.side select{width:100%;padding:6px 8px;border:1px solid var(--line);border-radius:7px}
.side .row{display:flex;gap:6px;margin-top:10px}.hint{color:#6a766e;font-size:13px}.msg{color:var(--ok);font-size:13px;min-height:1.2em}
</style></head><body>
<header><h1>${esc(title)}</h1><span class="hint" id="count"></span><span id="lv"></span><button id="undo">Undo</button><button class="pri" id="save">Download corrected model.json</button></header>
<main>${sketch ? `<div class="pane sk"><h2>Your sketch</h2><img src="${sketch}" alt="sketch"></div>` : ""}
<div class="pane" style="padding:10px 10px 0"><h2>Parsed plan &middot; drag a wall, click a room or an opening</h2><svg id="svg"></svg></div>
<div class="pane side" id="side"><h2>Selected</h2><p class="hint">Click a room, a door or a window. Drag a wall to change a room size. Compare with the sketch and fix anything the reader got wrong.</p></div></main>
<script>
const moveWall = ${moveWall.toString()};
const M = ${JSON.stringify(model).replace(/</g, "\\u003c")}; const ORIG = JSON.stringify(M);
const $ = (id) => document.getElementById(id), NS = "http://www.w3.org/2000/svg";
let lvl = M.levels.find((l) => !l.isRoof)?.id, sel = null, hist = [];
const snap = (v) => Math.round(v / 50) * 50, push = () => hist.push(JSON.stringify(M));
function tabs() { $("lv").innerHTML = M.levels.filter((l) => !l.isRoof).map((l) => "<button data-l='" + l.id + "' class='" + (l.id === lvl ? "on" : "") + "'>" + (l.name || l.id) + "</button>").join(" "); $("lv").onclick = (e) => { if (e.target.dataset.l) { lvl = e.target.dataset.l; sel = null; draw(); } }; }
function draw() {
  tabs(); const svg = $("svg"), W = M.walls.filter((w) => w.level === lvl); svg.innerHTML = "";
  const xs = W.flatMap((w) => [w.start[0], w.end[0]]), ys = W.flatMap((w) => [w.start[1], w.end[1]]), pad = 600;
  const x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys) - pad, y1 = Math.max(...ys) + pad;
  svg.setAttribute("viewBox", [x0, -y1, x1 - x0, y1 - y0].join(" ")); // y flipped so north is up
  const el = (n, a, p = svg) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); p.appendChild(e); return e; };
  const fs = Math.max(220, (x1 - x0) / 34);
  for (const r of M.rooms.filter((r) => r.level === lvl)) {
    const p = el("polygon", { points: r.polygon.map((q) => q[0] + "," + -q[1]).join(" "), class: "room" + (sel?.k === "r" && sel.id === r.id ? " sel" : "") });
    p.onclick = () => { sel = { k: "r", id: r.id }; draw(); };
    const cx = r.polygon.reduce((s, q) => s + q[0], 0) / r.polygon.length, cy = r.polygon.reduce((s, q) => s + q[1], 0) / r.polygon.length;
    const t = el("text", { x: cx, y: -cy, "text-anchor": "middle", "font-size": fs, fill: "#1d2b24", "pointer-events": "none" }); t.textContent = r.name || r.id;
  }
  for (const w of W) {
    const l = el("line", { x1: w.start[0], y1: -w.start[1], x2: w.end[0], y2: -w.end[1], "stroke-width": w.thickness, class: "wall" + (sel?.k === "w" && sel.id === w.id ? " sel" : "") });
    l.onpointerdown = (e) => startDrag(e, w);
  }
  for (const o of M.openings) {
    const w = W.find((x) => x.id === o.wall); if (!w) continue;
    const L = Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]), a = o.offsetMode === "ratio" ? o.offset * L : o.offset, ux = (w.end[0] - w.start[0]) / L, uy = (w.end[1] - w.start[1]) / L;
    const cx = w.start[0] + ux * (a + o.width / 2), cy = w.start[1] + uy * (a + o.width / 2), ang = -Math.atan2(uy, ux) * 180 / Math.PI, win = /window/.test(o.kind);
    const g = el("g", { transform: "translate(" + cx + "," + -cy + ") rotate(" + ang + ")", class: "open" + (sel?.k === "o" && sel.id === o.id ? " sel" : "") });
    el("rect", { x: -o.width / 2, y: -w.thickness * 0.8, width: o.width, height: w.thickness * 1.6, fill: win ? "#8fc3e8" : "#b4572f", stroke: "#fff", "stroke-width": 12 }, g);
    g.onclick = (e) => { e.stopPropagation(); sel = { k: "o", id: o.id }; draw(); };
  }
  $("count").textContent = M.rooms.filter((r) => r.level === lvl).length + " rooms, " + W.length + " walls, " + M.openings.length + " openings";
  panel();
}
let drag = null;
function startDrag(e, w) {
  e.preventDefault(); sel = { k: "w", id: w.id }; const svg = $("svg"), pt = svg.createSVGPoint(); push();
  const to = (ev) => { pt.x = ev.clientX; pt.y = ev.clientY; const p = pt.matrixTransform(svg.getScreenCTM().inverse()); return [p.x, -p.y]; };
  const dx = w.end[0] - w.start[0], dy = w.end[1] - w.start[1], L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L, p0 = to(e); let done = 0;
  const mv = (ev) => { const p = to(ev), d = snap((p[0] - p0[0]) * nx + (p[1] - p0[1]) * ny); if (d !== done) { moveWall(M, w.id, d - done); done = d; draw(); } };
  const up = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); if (!done) hist.pop(); draw(); };
  addEventListener("pointermove", mv); addEventListener("pointerup", up); draw();
}
const TYPES = ["living", "bedroom", "kitchen", "bathroom", "dining", "study", "balcony", "storage", "corridor", "office", "cabin", "conference", "reception", "other"];
function panel() {
  const s = $("side"); if (!sel) return;
  if (sel.k === "r") { const r = M.rooms.find((x) => x.id === sel.id); const xs = r.polygon.map((p) => p[0]), ys = r.polygon.map((p) => p[1]);
    s.innerHTML = "<h2>Room</h2><label>Name</label><input id='f_name' value='" + (r.name || "").replace(/'/g, "&#39;") + "'><label>Type</label><select id='f_type'>" + [...new Set([r.type, ...TYPES])].map((t) => "<option" + (t === r.type ? " selected" : "") + ">" + t + "</option>").join("") + "</select><p class='hint'>Size about " + ((Math.max(...xs) - Math.min(...xs)) / 304.8).toFixed(1) + " x " + ((Math.max(...ys) - Math.min(...ys)) / 304.8).toFixed(1) + " ft (" + Math.round(Math.max(...xs) - Math.min(...xs)) + " x " + Math.round(Math.max(...ys) - Math.min(...ys)) + " mm)</p>";
    $("f_name").oninput = (e) => { push(); r.name = e.target.value; draw2(); }; $("f_type").onchange = (e) => { push(); r.type = e.target.value; draw2(); }; }
  else if (sel.k === "o") { const o = M.openings.find((x) => x.id === sel.id);
    s.innerHTML = "<h2>" + o.kind.replace(/_/g, " ") + "</h2><label>Width (mm)</label><input id='f_w' type='number' step='50' value='" + o.width + "'><label>Position along wall (mm)</label><input id='f_o' type='number' step='50' value='" + Math.round(o.offsetMode === "ratio" ? 0 : o.offset) + "'><div class='row'><button id='f_del'>Remove</button></div>";
    $("f_w").onchange = (e) => { push(); o.width = +e.target.value; draw(); }; $("f_o").onchange = (e) => { push(); o.offset = +e.target.value; o.offsetMode = "absolute"; draw(); };
    $("f_del").onclick = () => { push(); M.openings = M.openings.filter((x) => x !== o); sel = null; draw(); }; }
  else if (sel.k === "w") { const w = M.walls.find((x) => x.id === sel.id); s.innerHTML = "<h2>Wall " + w.id + "</h2><p class='hint'>Length " + Math.round(Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1])) + " mm. Drag it sideways to resize the rooms next to it (snaps to 50 mm).</p>"; }
}
function draw2() { const a = document.activeElement?.id, v = document.activeElement?.value; const keep = sel; draw(); sel = keep; if (a && $(a)) { $(a).focus(); } }
$("undo").onclick = () => { const h = hist.pop(); if (!h) return; Object.assign(M, JSON.parse(h)); draw(); };
$("save").onclick = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(M, null, 2)], { type: "application/json" })); a.download = "model.corrected.json"; a.click(); $("side").insertAdjacentHTML("beforeend", "<p class='msg'>Saved" + (JSON.stringify(M) === ORIG ? " (no changes)" : "") + ". Give this file back to the agent to rebuild.</p>"); };
draw();
</script></body></html>`;
}
