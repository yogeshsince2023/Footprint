// One self-contained page to send to someone: summary, the live 3D walk-through, the floor plan and a room schedule.
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const area = (p) => Math.abs(p.reduce((s, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return s + x * v - u * y; }, 0)) / 2e6;

export function buildSharePage({ model, walkHtml, planSvg = "", title = "Floor plan", furniture = 0 }) {
  const rooms = model.rooms.map((r) => ({ name: r.name ?? r.id, type: r.type ?? "", area: area(r.polygon) }));
  const total = rooms.reduce((s, r) => s + r.area, 0);
  const sqft = (m2) => Math.round(m2 * 10.764);
  const stats = [[`${sqft(total)} sq ft`, `${total.toFixed(1)} m² net`], [rooms.length, "rooms"], [furniture, "furniture pieces"], [model.levels.length, model.levels.length === 1 ? "level" : "levels"]];
  const rows = rooms.map((r) => `<tr><td>${esc(r.name)}</td><td>${esc(r.type)}</td><td>${r.area.toFixed(1)} m²</td><td>${sqft(r.area)} sq ft</td></tr>`).join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<style>
:root{--ink:#1d2b24;--paper:#f6f1e7;--card:#fffdf8;--line:#ddd5c3;--accent:#b4572f}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.55 "Segoe UI",system-ui,sans-serif}
header{padding:56px 6vw 28px;max-width:1200px;margin:auto}
.kicker{letter-spacing:.14em;text-transform:uppercase;font-size:12px;color:var(--accent);font-weight:700}
h1{font:600 clamp(32px,5vw,56px)/1.05 Georgia,"Iowan Old Style",serif;margin:.25em 0 .3em}
header p{max-width:62ch;color:#4a574f;margin:0}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:14px;max-width:1200px;margin:0 auto;padding:0 6vw}
.stat{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px 18px}.stat b{display:block;font:600 28px Georgia,serif}.stat span{color:#5d6b62;font-size:14px}
section{max-width:1200px;margin:40px auto;padding:0 6vw}
h2{font:600 26px Georgia,serif;margin:0 0 12px}
.view{position:relative;border:1px solid var(--line);border-radius:16px;overflow:hidden;background:#dfe6ec;box-shadow:0 18px 50px #2a3b3220}
iframe{display:block;width:100%;height:min(78vh,760px);border:0}
.view a{position:absolute;right:12px;bottom:12px;background:#1f3a2e;color:#fff;border-radius:9px;padding:8px 14px;text-decoration:none;font-weight:600;font-size:14px}
.hint{color:#5d6b62;font-size:14px;margin:10px 2px 0}
.plan{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:18px;text-align:center}.plan svg{max-width:100%;max-height:900px;height:auto}
table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line);border-radius:14px;overflow:hidden}
th,td{text-align:left;padding:10px 14px;border-bottom:1px solid var(--line)}th{background:#efe8d8;font-size:13px;text-transform:uppercase;letter-spacing:.06em}tr:last-child td{border:0}
footer{max-width:1200px;margin:50px auto;padding:0 6vw 50px;color:#6a766e;font-size:14px}
</style></head><body>
<header><div class="kicker">3D walk-through</div><h1>${esc(title)}</h1>
<p>Built from a floor-plan sketch. Walk through every room in 3D, change the finishes, see the building from the street, and check the plan and room sizes below.</p></header>
<div class="stats">${stats.map(([a, b]) => `<div class="stat"><b>${esc(a)}</b><span>${esc(b)}</span></div>`).join("")}</div>
<section><h2>Explore in 3D</h2><div class="view"><iframe id="v" title="3D walk-through"></iframe><a id="full" href="#">Open full screen</a></div>
<p class="hint">Starts in overview. Cutaway shows every room from above, Walk takes you inside (W A S D and mouse), Design tries other finishes, Site shows the street.</p></section>
${planSvg ? `<section><h2>Floor plan</h2><div class="plan">${planSvg}</div></section>` : ""}
<section><h2>Room schedule</h2><table><thead><tr><th>Room</th><th>Type</th><th>Area</th><th>Area</th></tr></thead><tbody>${rows}</tbody></table></section>
<footer>Generated with Footprint, a sketch-to-3D tool for AI coding agents. Sizes come from the sketch and are indicative until checked on site.</footer>
<script id="src" type="text/plain">${Buffer.from(walkHtml, "utf8").toString("base64")}</script>
<script>
const html = new TextDecoder().decode(Uint8Array.from(atob(document.getElementById("src").textContent), (c) => c.charCodeAt(0)));
const f = document.getElementById("v"); f.srcdoc = html;
document.getElementById("full").onclick = (e) => { e.preventDefault(); window.open(URL.createObjectURL(new Blob([html], { type: "text/html" })), "_blank"); };
</script></body></html>`;
}
