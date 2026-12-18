// One-file first-person walk-through (opens offline, no server). Walls and furniture block you.
import fs from "node:fs";

const DOOR = new Set(["door", "french_door", "sliding_door", "opening"]);
const BLOCK = new Set(["desk", "table", "counter", "sofa", "wardrobe", "bed", "tv", "beanbag", "fridge", "plant"]);

import { CONCEPTS } from "./concepts.mjs";
export function walkData(model, layout = []) {
  const segments = [], len = (w) => Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]);
  for (const w of model.walls) {
    if (["parapet", "compound"].includes(w.kind)) continue;
    const L = len(w), ux = (w.end[0] - w.start[0]) / L, uy = (w.end[1] - w.start[1]) / L;
    const gaps = model.openings.filter((o) => o.wall === w.id && DOOR.has(o.kind) && (o.sill ?? 0) < 200)
      .map((o) => { const a = o.offsetMode === "ratio" ? o.offset * L : o.offset; return [a, a + o.width]; }).sort((p, q) => p[0] - q[0]);
    let cur = 0;
    const add = (a, c) => { if (c - a > 1) segments.push({ level: w.level, x0: w.start[0] + ux * a, y0: w.start[1] + uy * a, x1: w.start[0] + ux * c, y1: w.start[1] + uy * c, t: w.thickness }); };
    for (const [a, c] of gaps) { add(cur, Math.max(cur, a)); cur = Math.max(cur, c); }
    add(cur, L);
  }
  const blocks = layout.filter((i) => BLOCK.has(i.kind)).map((i) => ({ level: model.rooms.find((r) => r.id === i.room)?.level, x0: i.rect[0], y0: i.rect[1], x1: i.rect[2], y1: i.rect[3] }));
  const xs = model.walls.flatMap((w) => [w.start[0], w.end[0]]), ys = model.walls.flatMap((w) => [w.start[1], w.end[1]]);
  const entry = model.rooms.findIndex((r) => /reception|lobby|living|entry|foyer/i.test(r.name));
  return {
    levels: model.levels.filter((l) => !l.isRoof).map((l) => ({ id: l.id, name: l.name, y: l.elevation / 1000, h: (l.floorToFloor ?? 3000) / 1000 })),
    rooms: model.rooms.map((r) => ({ id: r.id, name: r.name, level: r.level, polygon: r.polygon })),
    segments, blocks, start: Math.max(0, entry),
    bounds: { x0: Math.min(...xs) - 300, x1: Math.max(...xs) + 300, y0: Math.min(...ys) - 300, y1: Math.max(...ys) + 300 },
  };
}

export function buildWalkViewer({ model, glb, layout = [], parts = [], services = [], plans = [], title = "Walk-through" }) {
  const here = (f) => new URL(f, import.meta.url);
  const data = { ...walkData(model, layout), plans: plans.map((p) => p.svg), services: services.filter((i) => ["ac", "light", "fan", "socket6", "socket16", "switchboard"].includes(i.kind)).map((i) => [i.kind, i.level, i.x, i.y]), glb: Buffer.from(glb).toString("base64"),
    themes: CONCEPTS.map((c) => ({ name: c.name, wall: c.palette[0], furn: c.furn, floor: c.floors.living[1], warm: c.floors.bedroom[1] })),
    parts: parts.map((p) => [p.x0, p.x1, p.z0, p.z1, p.y0, p.h, p.color, p.piece ?? "", p.kind ?? "", p.shape ?? "box"].map((v) => (typeof v === "number" ? +v.toFixed(3) : v))) };
  const esc = (s) => s.replaceAll(/<\/script/gi, "<\\/script");
  const js = fs.readFileSync(here("./walk_client.js"), "utf8"), three = fs.readFileSync(here("./vendor/browser.js"), "utf8");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title.replace(/[<&]/g, "")} · walk-through</title>
<style>
html,body{margin:0;height:100%;font:14px system-ui,sans-serif;background:#dfe6ec;overflow:hidden}
#stage{position:absolute;inset:0}
#bar{position:absolute;top:10px;left:10px;right:10px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;z-index:3;pointer-events:none}
#bar>*{pointer-events:auto}
button,select{font:inherit;border:1px solid #bbb;background:#fff;border-radius:8px;padding:7px 12px;cursor:pointer}
button.on{background:#1f3a2e;color:#fff;border-color:#1f3a2e}
#here{background:#fffd;border-radius:8px;padding:7px 12px;font-weight:700}
#lvl{display:flex;gap:6px}
#map{position:absolute;left:10px;bottom:10px;width:200px;height:200px;border:1px solid #999;border-radius:8px;z-index:3}
#help{position:absolute;left:50%;bottom:28px;transform:translateX(-50%);background:#000a;color:#fff;border-radius:10px;padding:10px 16px;z-index:3;transition:opacity .6s;text-align:center;line-height:1.5}
#load{position:absolute;inset:0;display:grid;place-items:center;font-size:18px;z-index:5;background:#dfe6ec}
#planview{display:none;position:absolute;inset:0;z-index:6;background:#fffe;overflow:auto;padding:24px;text-align:center}#planview svg{max-width:96%;max-height:92vh;height:auto}#chips button,#themes button{margin-right:4px;padding:5px 9px}#themes{display:none}.lbl{position:absolute;left:0;top:0;z-index:2;pointer-events:none;background:#14281fd0;color:#fff;font:600 12px system-ui;padding:3px 8px;border-radius:6px;white-space:nowrap}
#cross{position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px;border-radius:50%;background:#fff;box-shadow:0 0 0 1px #0007;z-index:2;pointer-events:none}
</style></head><body>
<div id="stage"></div><div id="cross"></div>
<div id="bar"><button id="reset">Reset</button><button id="plan">2D plan</button><div id="lvl"></div><select id="rooms" title="Go to a room"></select><span id="here"></span><button id="site" title="See the building from the street">Site</button><button id="design" title="Try finish and furniture themes">Design</button><span id="themes"></span><button id="mode">Overview</button><button id="light" title="Day, evening or night">Light: Day</button><button id="labels" class="on" title="Room names">Labels</button><button id="svc" title="Show lights, AC and sockets">Services</button><span id="chips"></span><button id="cut" title="Cut the walls low so every room shows from above">Cutaway</button><button id="top" title="Hide the ceiling and roof (H)">Hide ceiling</button></div>
<canvas id="map" width="400" height="400"></canvas>
<div id="help"><b>Click</b> the view, then <b>W A S D</b> to walk, mouse to look, <b>Shift</b> to run.<br>Walls and furniture stop you; doors let you through. <b>O</b> overview · <b>H</b> hide ceiling</div>
<div id="planview" onclick="this.style.display='none'"></div><div id="load">Loading ${title.replace(/[<&]/g, "")}…</div>
<script id="data" type="application/json">${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
<script>${esc(three)}</script>
<script>${esc(js)}</script></body></html>`;
}
