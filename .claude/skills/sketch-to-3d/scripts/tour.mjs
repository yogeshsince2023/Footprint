// node tour.mjs <walk.html> <out.mp4>: record a video (about 45 s: whole floor, evening, designs, then into every room) of the walk-through (orbit, evening light, corridor walk).
// Needs Playwright (npm i -g playwright) with Chrome or Edge installed, and ffmpeg on PATH.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const [html, out] = process.argv.slice(2);
if (!html || !out) { console.error("Usage: node tour.mjs <walk.html> <out.mp4>"); process.exit(1); }
const win = process.platform === "win32";
try { execFileSync("ffmpeg", ["-version"], { stdio: "ignore", shell: win }); } catch { console.error("ffmpeg not found. Install ffmpeg and put it on PATH."); process.exit(1); }
let chromium;
try { ({ chromium } = createRequire(path.join(execFileSync("npm", ["root", "-g"], { shell: win }).toString().trim(), "/"))("playwright")); }
catch { console.error("Playwright not found. Run: npm i -g playwright"); process.exit(1); }

const frames = fs.mkdtempSync(path.join(os.tmpdir(), "footprint-tour-"));
let browser;
for (const channel of ["chrome", "msedge", undefined]) { try { browser = await chromium.launch({ channel, args: ["--enable-unsafe-swiftshader"] }); break; } catch {} }
if (!browser) { console.error("No Chrome or Edge found for Playwright."); process.exit(1); }
const pg = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await pg.goto(pathToFileURL(path.resolve(html)).href);
await pg.waitForFunction(() => window.__walk?.house, null, { timeout: 90000 }); await pg.waitForTimeout(1500);
await pg.addStyleTag({ content: "#help,#map,#bar{display:none!important}" });
let n = 0; const shot = async () => pg.screenshot({ path: path.join(frames, `f${String(n++).padStart(4, "0")}.png`) });
const caption = (t, sub = "") => pg.evaluate(([t, sub]) => { let e = document.getElementById("cap"); if (!e) { e = document.createElement("div"); e.id = "cap"; e.style.cssText = "position:fixed;left:28px;bottom:28px;padding:12px 20px;background:rgba(20,34,28,.82);color:#fff;border-radius:12px;font:600 26px Georgia,serif;z-index:9"; document.body.appendChild(e); } e.innerHTML = t + (sub ? "<div style='font:15px system-ui;opacity:.8;margin-top:2px'>" + sub + "</div>" : ""); e.style.display = t ? "" : "none"; }, [t, sub]);
const g = await pg.evaluate(() => {
  const b = new THREE.Box3().setFromObject(__walk.house), c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3()), L = __walk.levels[0];
  return { cx: c.x, cz: c.z, y: L.y + 0.5, R: Math.max(s.x, s.z), lvl: L.id, rooms: __walk.rooms.filter((r) => r.level === L.id), themes: document.querySelectorAll("#themes button").length };
});
const orbit = async (i, N, a0, a1) => {
  const e = (u) => u * u * (3 - 2 * u), a = a0 + (a1 - a0) * e(i / N), r = g.R * 0.8, h = g.y + g.R * (0.7 - 0.25 * i / N);
  await pg.evaluate(([p, t]) => __walk.cam(p, t), [[g.cx + Math.sin(a) * r, h, g.cz + Math.cos(a) * r], [g.cx, g.y, g.cz]]); await pg.waitForTimeout(40); await shot();
};
const FPS = 30, sec = (t) => Math.round(t * FPS);
// 1. whole floor, daylight, walls cut low
await pg.evaluate(() => __walk.cutaway(true)); await caption("The whole floor", "walls cut low so every room shows");
for (let i = 0; i < sec(4); i++) await orbit(i, sec(4), 0.9, 1.9);
// 2. evening light
await pg.evaluate(() => __walk.light()); await caption("Evening light", "every room has its own lamps");
for (let i = 0; i < sec(3); i++) await orbit(i, sec(3), 1.9, 2.7);
// 3. design themes
for (const t of [1, 2].filter((t) => t < g.themes)) { await pg.evaluate((t) => __walk.theme(t), t); await caption("Try another design", await pg.evaluate((t) => document.querySelectorAll("#themes button")[t].textContent, t)); for (let i = 0; i < sec(1.6); i++) await orbit(i, sec(1.6), 2.7 + t * 0.2, 2.9 + t * 0.2); }
await pg.evaluate(() => { __walk.theme(0); __walk.cutaway(false); __walk.mode("walk"); __walk.light(); });  // back to the first theme, then Day -> Night cycle ends on Day
await pg.evaluate(() => { while (document.getElementById("light").textContent !== "Light: Evening") document.getElementById("light").click(); });
await pg.addStyleTag({ content: ".lbl{display:none!important}" });
// 4. walk into every room: stand inside, turn slowly along the long side
const inside = (pt, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c; } return c; };
const info = g.rooms.map((r) => {
  const xs = r.polygon.map((p) => p[0]), ys = r.polygon.map((p) => p[1]), w = Math.max(...xs) - Math.min(...xs), d = Math.max(...ys) - Math.min(...ys);
  let pt = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  if (!inside(pt, r.polygon)) pt = [r.polygon.reduce((a, p) => a + p[0], 0) / r.polygon.length, r.polygon.reduce((a, p) => a + p[1], 0) / r.polygon.length];
  // stand at one end of the long side and look along it
  const alongX = w >= d, back = (alongX ? w : d) * 0.3, start = alongX ? [pt[0] + back, pt[1]] : [pt[0], pt[1] + back], eye = inside(start, r.polygon) ? start : pt;
  return { name: r.name, eye: [eye[0] / 1000, -eye[1] / 1000], yaw: alongX ? Math.PI / 2 : Math.PI, ft: Math.round((w / 304.8) * 10) / 10 + " x " + Math.round((d / 304.8) * 10) / 10 + " ft", pos: pt };
});
// visit order: nearest neighbour from the reception or first room
let order = [], left = info.slice(), cur = left.splice(Math.max(0, left.findIndex((r) => /reception|lobby|entry/i.test(r.name))), 1)[0]; order.push(cur);
while (left.length) { left.sort((p, q) => Math.hypot(p.pos[0] - cur.pos[0], p.pos[1] - cur.pos[1]) - Math.hypot(q.pos[0] - cur.pos[0], q.pos[1] - cur.pos[1])); cur = left.shift(); order.push(cur); }
for (const r of order) {
  await caption(r.name, r.ft);
  const N = sec(2.2);
  for (let i = 0; i < N; i++) { const t = (u => u * u * (3 - 2 * u))(i / (N - 1)), yaw = r.yaw + (t - 0.5) * 1.0; await pg.evaluate(([x, z, yaw]) => { __walk.set(x, z, 0, yaw); __walk.look(-0.06); }, [r.eye[0], r.eye[1], yaw]); await pg.waitForTimeout(30); await shot(); }
}
await browser.close();
execFileSync("ffmpeg", ["-v", "error", "-y", "-framerate", "30", "-i", path.join(frames, "f%04d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-movflags", "+faststart", path.resolve(out)]);
fs.rmSync(frames, { recursive: true, force: true });
console.log("wrote " + out + " (" + Math.round(n / 30) + " s)");
