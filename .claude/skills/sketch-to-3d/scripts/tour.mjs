// node tour.mjs <walk.html> <out.mp4>: record a 15 s video of the walk-through (orbit, evening light, corridor walk).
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
const g = await pg.evaluate(() => {
  const b = new THREE.Box3().setFromObject(__walk.house), c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
  const L = __walk.levels[0], here = __walk.rooms.filter((r) => r.level === L.id), cor = here.find((r) => /corridor|passage|hall/i.test(r.name)) ?? here[0];
  const xs = cor.polygon.map((p) => p[0] / 1000), zs = cor.polygon.map((p) => -p[1] / 1000);
  return { cx: c.x, cz: c.z, y: L.y + 0.5, R: Math.max(s.x, s.z), cor: { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) } };
});
const orbit = async (i, N, a0, a1) => {
  const a = a0 + (a1 - a0) * i / N, r = g.R * 0.8, h = g.y + g.R * (0.7 - 0.25 * i / N);
  await pg.evaluate(([p, t]) => __walk.cam(p, t), [[g.cx + Math.sin(a) * r, h, g.cz + Math.cos(a) * r], [g.cx, g.y, g.cz]]); await pg.waitForTimeout(40); await shot();
};
await pg.evaluate(() => __walk.cutaway(true));
for (let i = 0; i < 120; i++) await orbit(i, 120, 0.9, 2.1);
await pg.evaluate(() => __walk.light());                        // evening for the rest of the video
for (let i = 0; i < 90; i++) await orbit(i, 90, 2.1, 3.1);
await pg.evaluate(() => { __walk.cutaway(false); __walk.mode("walk"); });
const c = g.cor, alongZ = c.z1 - c.z0 >= c.x1 - c.x0, mx = (c.x0 + c.x1) / 2, mz = (c.z0 + c.z1) / 2, len = alongZ ? c.z1 - c.z0 : c.x1 - c.x0;
for (let i = 0; i < 210; i++) {
  const t = i / 209, p = alongZ ? [mx, c.z0 + 0.5 + (len - 1) * t] : [c.x1 - 0.5 - (len - 1) * t, mz];
  await pg.evaluate(([x, z, yaw]) => { __walk.set(x, z, 0, yaw); __walk.look(0); }, [p[0], p[1], alongZ ? Math.PI : Math.PI / 2]); await shot();
}
await browser.close();
execFileSync("ffmpeg", ["-v", "error", "-y", "-framerate", "30", "-i", path.join(frames, "f%04d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-movflags", "+faststart", path.resolve(out)]);
fs.rmSync(frames, { recursive: true, force: true });
console.log("wrote " + out + " (" + Math.round(n / 30) + " s)");
