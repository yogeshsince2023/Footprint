// HouseModel JSON -> ONE self-contained HTML file (three.js from a CDN, house embedded as a GLB).
//   node build_viewer.mjs model.json house.html [--lat 28.6] [--city "Delhi"] [--title "My house"]
// Needs only Node 18+: the geometry core and three.js are bundled in vendor/viewer_core.mjs (see tools/sync-skill.mjs).
// Viewer: orbit, roof cutaway, Play/Replay intro, Walk (arrows + mouse, no walking through walls),
// sun slider 6am-9pm with Summer/Winter and real shadows, a 20 s guided Tour, auto-furniture, and lot extras
// (lawn, driveway, patio, white fence, trees; pool only with --pool). North comes from model.north.angle (deg clockwise from plan +y).
// Flags: --pool  --no-site (plain lawn)  --no-furniture  --trees N
import fs from "node:fs";
import { entryPoint, planSite, planFurniture, planTour } from "./site_plan.mjs";

globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) { blob.arrayBuffer().then((b) => { this.result = b; this.onloadend?.(); }); }
  readAsDataURL(blob) { blob.arrayBuffer().then((b) => { this.result = `data:${blob.type || "application/octet-stream"};base64,${Buffer.from(b).toString("base64")}`; this.onloadend?.(); }); }
};

const args = process.argv.slice(2);
const FLAGS = new Set(["pool", "no-site", "no-furniture"]);
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const has = (name) => args.includes(`--${name}`);
const pos = [];
for (let i = 0; i < args.length; i++) { if (args[i].startsWith("--")) { if (!FLAGS.has(args[i].slice(2))) i++; } else pos.push(args[i]); }
const [input, output] = pos;
if (!input || !output) { console.error('usage: node build_viewer.mjs <model.json> <out.html> [--lat 28.6] [--city "Delhi"] [--title "..."] [--pool] [--no-site] [--no-furniture] [--trees N]'); process.exit(2); }

const model = JSON.parse(fs.readFileSync(input, "utf8"));
const { GLTFExporter, buildScene } = await import(new URL("./vendor/viewer_core.mjs", import.meta.url).href);

const glb = await new Promise((res, rej) => new GLTFExporter().parse(buildScene(model), res, rej, { binary: true }));
const entry = entryPoint(model);
const site = has("no-site") ? null : planSite(model, entry, { pool: has("pool"), trees: Number(opt("trees", 6)) });
const furniture = has("no-furniture") ? { items: [], notes: [] } : planFurniture(model);
const tour = planTour(model, entry);
const cfg = {
  entry, site, furniture: furniture.items, tour: tour.pts, floorY: (model.levels.find((l) => l.index === 0) ?? model.levels[0]).elevation / 1000,
  doorIds: model.openings.filter((o) => ["door", "french_door", "sliding_door"].includes(o.kind)).map((o) => o.id),
  windowIds: model.openings.filter((o) => ["window", "ventilator"].includes(o.kind)).map((o) => o.id),
  lat: Number(opt("lat", 20)),
  city: opt("city", ""),
  north: model.north?.angle ?? 0,
  title: opt("title", model.id),
  glb: Buffer.from(glb).toString("base64"),
};

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${cfg.title.replace(/</g, "&lt;")}</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
html,body{margin:0;height:100%;background:#e9e4d8;font:13px/1.3 system-ui,sans-serif;color:#222;overflow:hidden}
#bar{position:fixed;left:12px;top:12px;display:flex;flex-wrap:wrap;gap:6px;align-items:center;background:#fffdf7ee;border:1px solid #cfc8b6;border-radius:8px;padding:8px 10px}
button{font:inherit;padding:5px 10px;border:1px solid #8a826c;background:#fff;border-radius:5px;cursor:pointer}
button.on{background:#222;color:#fff}
#hint{position:fixed;left:12px;bottom:12px;background:#fffdf7ee;border:1px solid #cfc8b6;border-radius:8px;padding:6px 10px;display:none}
#sun{position:fixed;right:12px;top:12px;background:#fffdf7ee;border:1px solid #cfc8b6;border-radius:8px;padding:8px 10px;min-width:210px}
#sun input{width:100%}
</style></head><body>
<div id="bar"><b>${cfg.title.replace(/</g, "&lt;")}</b>
<button id="play">Play</button><button id="cut" class="on">Roof cutaway</button><button id="walk">Walk</button><button id="tour">Tour</button><button id="furn" class="on">Furniture</button></div>
<div id="sun"><div id="clock">12:00</div><input id="time" type="range" min="6" max="21" step="0.25" value="12">
<div style="margin-top:6px"><button id="summer" class="on">Summer</button> <button id="winter">Winter</button></div>
<div id="sunInfo" style="margin-top:6px;color:#555"></div></div>
<div id="hint">Click to look · arrows move · Esc exits</div>
<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"}}</script>
<script type="module">
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
const CFG = ${JSON.stringify({ lat: cfg.lat, city: cfg.city, north: cfg.north, entry: cfg.entry, doorIds: cfg.doorIds, windowIds: cfg.windowIds, site: cfg.site, furniture: cfg.furniture, tour: cfg.tour, floorY: cfg.floorY })};
const GLB = "${cfg.glb}";
const $ = (id) => document.getElementById(id);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xe9e4d8);
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.05, 500);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
scene.add(new THREE.HemisphereLight(0xffffff, 0xb8b09a, 1.25));
const sun = new THREE.DirectionalLight(0xfff3d6, 2.4);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005;
scene.add(sun, sun.target);

const house = (await new GLTFLoader().parseAsync(Uint8Array.from(atob(GLB), (c) => c.charCodeAt(0)).buffer, "")).scene;
scene.add(house);
const solid = [], cutters = [], growers = [], doors = [];
house.traverse((o) => {
  if (!o.isMesh) return;
  o.castShadow = true; o.receiveShadow = true;
  const t = o.userData.elementType;
  if (["roof", "parapet", "slab"].includes(t)) cutters.push(o);
  if (t === "wall" || CFG.windowIds.includes(o.userData.elementId)) solid.push(o);
  if (CFG.doorIds.includes(o.userData.elementId)) doors.push(o);
  if (t === "wall" || t === "parapet") growers.push(o);
});
const box = new THREE.Box3().setFromObject(house), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
const span = Math.max(size.x, size.z);
const lawn = new THREE.Mesh(new THREE.PlaneGeometry(span * 4, span * 4), new THREE.MeshStandardMaterial({ color: CFG.site ? 0xd8d1bb : 0x7ea65a, roughness: 1 }));
lawn.rotation.x = -Math.PI / 2; lawn.position.set(mid.x, box.min.y - 0.002, mid.z); lawn.receiveShadow = true;
scene.add(lawn);
// Lot extras + furniture (built from the plan computed in site_plan.mjs).
const mats = {}, mat = (c, r = 0.85, extra = {}) => (mats[c + "_" + r] ??= new THREE.MeshStandardMaterial({ color: c, roughness: r, ...extra }));
const siteGroup = new THREE.Group(), furnGroup = new THREE.Group(); scene.add(siteGroup, furnGroup);
const gy = box.min.y;
function slab(r, y0, h, color, grp = siteGroup, m = mat(color)) {
  const o = new THREE.Mesh(new THREE.BoxGeometry(r.x1 - r.x0, h, r.z1 - r.z0), m);
  o.position.set((r.x0 + r.x1) / 2, gy + y0 + h / 2, (r.z0 + r.z1) / 2); o.castShadow = o.receiveShadow = true; grp.add(o); return o;
}
let reach = span;
const S = CFG.site;
if (S) {
  slab(S.plot, 0, 0.01, 0x7ea65a);
  if (S.drive) slab(S.drive, 0, 0.025, 0xb9b4a8);
  if (S.patio) slab(S.patio, 0, 0.04, 0xc9b99a);
  if (S.pool) { const r = S.pool, e = 0.3; slab({ x0: r.x0 - e, x1: r.x1 + e, z0: r.z0 - e, z1: r.z1 + e }, 0, 0.1, 0xe8e2d4); slab(r, 0, 0.09, 0x3aa6c9, siteGroup, mat(0x3aa6c9, 0.1, { metalness: 0.2 })); }
  for (const f of S.fence) {
    const dx = f.x1 - f.x0, dz = f.z1 - f.z0, len = Math.hypot(dx, dz);
    const b = new THREE.Mesh(new THREE.BoxGeometry(len, 1.0, 0.04), mat(0xf7f6f2));
    b.position.set((f.x0 + f.x1) / 2, gy + 0.65, (f.z0 + f.z1) / 2); b.rotation.y = -Math.atan2(dz, dx); b.castShadow = b.receiveShadow = true; siteGroup.add(b); solid.push(b);
    const n = Math.max(1, Math.ceil(len / 2.2));
    for (let k = 0; k <= n; k++) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.25, 0.1), mat(0xffffff)); p.position.set(f.x0 + (dx * k) / n, gy + 0.62, f.z0 + (dz * k) / n); p.castShadow = true; siteGroup.add(p); }
  }
  S.trees.forEach((t, i) => {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, t.h * 0.45, 8), mat(0x6b4f33)); trunk.position.set(t.x, gy + t.h * 0.225, t.z);
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(t.r, 1), mat(i % 2 ? 0x5f8f3f : 0x4e7d34, 1)); crown.position.set(t.x, gy + t.h * 0.45 + t.r * 0.7, t.z); crown.scale.y = 0.85;
    trunk.castShadow = crown.castShadow = true; siteGroup.add(trunk, crown);
  });
  const px = Math.max(Math.abs(S.plot.x0 - mid.x), Math.abs(S.plot.x1 - mid.x)), pz = Math.max(Math.abs(S.plot.z0 - mid.z), Math.abs(S.plot.z1 - mid.z));
  reach = Math.max(span, Math.hypot(px, pz));
}
for (const f of CFG.furniture) {
  const o = slab({ x0: f.x0, x1: f.x1, z0: f.z0, z1: f.z1 }, f.y0 - gy, f.h, f.color, furnGroup);
  if (f.h > 0.3) solid.push(o);
}
$("furn").onclick = () => { const on = $("furn").classList.toggle("on"); furnGroup.visible = on; };
if (!CFG.furniture.length) $("furn").style.display = "none";
sun.shadow.camera.left = sun.shadow.camera.bottom = -reach; sun.shadow.camera.right = sun.shadow.camera.top = reach;
sun.shadow.camera.far = reach * 6; sun.shadow.camera.updateProjectionMatrix();

// Sun: solar time = clock time; north arrow = model north angle (deg clockwise from plan +y; plan y maps to three -z).
let season = "summer";
function sunDir(hour) {
  const rad = Math.PI / 180, phi = CFG.lat * rad;
  const n = season === "summer" ? 172 : 355;
  const decl = 23.44 * rad * Math.sin(2 * Math.PI * (284 + n) / 365);
  const H = 15 * (hour - 12) * rad;
  const sinAlt = Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(H);
  const alt = Math.asin(sinAlt);
  let az = Math.acos(Math.max(-1, Math.min(1, (Math.sin(decl) - sinAlt * Math.sin(phi)) / (Math.cos(alt) * Math.cos(phi) || 1e-6))));
  if (H > 0) az = 2 * Math.PI - az;
  const a = CFG.north * rad, N = Math.cos(alt) * Math.cos(az), E = Math.cos(alt) * Math.sin(az);
  const px = Math.sin(a) * N + Math.cos(a) * E, py = Math.cos(a) * N - Math.sin(a) * E; // plan x,y
  return { v: new THREE.Vector3(px, sinAlt, -py), alt };
}
function setSun() {
  const h = Number($("time").value), { v, alt } = sunDir(h);
  $("clock").textContent = String(Math.floor(h)).padStart(2, "0") + ":" + String(Math.round((h % 1) * 60)).padStart(2, "0") + " · " + (season === "summer" ? "Jun 21" : "Dec 21") + (CFG.city ? " · " + CFG.city : "");
  sun.position.copy(mid).addScaledVector(v, reach * 3); sun.target.position.copy(mid);
  sun.visible = alt > 0.02; sun.intensity = 2.4 * Math.min(1, alt * 3);
  $("sunInfo").textContent = alt > 0.02 ? "sun " + Math.round(alt * 180 / Math.PI) + "° up" : "sun below horizon";
}
$("time").oninput = setSun;
for (const s of ["summer", "winter"]) $(s).onclick = () => { season = s; $("summer").classList.toggle("on", s === "summer"); $("winter").classList.toggle("on", s === "winter"); setSun(); };
$("cut").onclick = () => { const on = $("cut").classList.toggle("on"); cutters.forEach((o) => (o.visible = !on)); };
cutters.forEach((o) => (o.visible = false));

const home = new THREE.Vector3(mid.x + span * 1.2, span * 1.0, mid.z + span * 1.5);
camera.position.copy(home); orbit.target.copy(mid); orbit.update(); setSun();

// Intro: top-down on the paper, camera tilts, walls grow from the plan lines (6 s), then a slow turn.
let intro = null;
$("play").onclick = () => { $("play").textContent = "Replay"; tour && stopTour(); intro = { t0: performance.now() }; walking && stopWalk(); };
const ease = (t) => 1 - Math.pow(1 - t, 3);
function introStep(now) {
  const t = (now - intro.t0) / 1000;
  const k = ease(Math.min(1, t / 4));
  growers.forEach((o) => (o.scale.y = Math.max(0.001, ease(Math.min(1, Math.max(0, (t - 0.8) / 3))))));
  lawn.visible = siteGroup.visible = t > 1.5; furnGroup.visible = t > 4.5 && $("furn").classList.contains("on");
  const ang = Math.PI / 4 + Math.max(0, t - 4) * 0.35, r = span * (0.4 + k * 1.2), el = (1 - k) * span * 1.6 + k * span * 0.7;
  camera.position.set(mid.x + Math.sin(ang) * r, el + 0.1, mid.z + Math.cos(ang) * r); camera.lookAt(mid);
  orbit.enabled = false;
  if (t > 12) { intro = null; siteGroup.visible = true; furnGroup.visible = $("furn").classList.contains("on"); orbit.enabled = true; orbit.target.copy(mid); orbit.update(); }
}

// Tour (20 s): orbit the plot, glide through the entry door and connected rooms, rise to a top view.
let tour = null, tourLook = new THREE.Vector3();
const TP = CFG.tour.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
const curve = TP.length > 1 ? new THREE.CatmullRomCurve3(TP, false, "centripetal") : null;
if (!curve) $("tour").title = "No ground-floor entry door found: exterior flyaround only";
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const aim = (u) => { const q = curve.getPointAt(u), tg = curve.getTangentAt(u); tg.y = 0; return q.addScaledVector(tg.normalize(), 2.5); }; // 2.5 m ahead, level with the eyes
function startTour() {
  walking && stopWalk(); intro = null; tour = { t0: performance.now() }; orbit.enabled = false;
  $("tour").classList.add("on"); $("tour").textContent = "Stop tour";
  cutters.forEach((o) => (o.visible = false)); $("cut").classList.add("on");
  doors.forEach((o) => (o.visible = false)); siteGroup.visible = true; furnGroup.visible = $("furn").classList.contains("on");
  tourLook.copy(mid);
}
function stopTour() { tour = null; doors.forEach((o) => (o.visible = true)); orbit.enabled = true; $("tour").classList.remove("on"); $("tour").textContent = "Tour"; camera.position.copy(home); orbit.target.copy(mid); orbit.update(); }
$("tour").onclick = () => (tour ? stopTour() : startTour());
function tourStep(now) {
  const t = (now - tour.t0) / 1000, T1 = curve ? 6 : 20, T2 = 16, T3 = 20;
  const ring = (u) => { const a = Math.PI / 4 + u * (curve ? 1.7 : 6.28), r = reach * 1.5; return new THREE.Vector3(mid.x + Math.sin(a) * r, gy + reach * (0.9 - 0.45 * u), mid.z + Math.cos(a) * r); };
  const p = new THREE.Vector3(), look = new THREE.Vector3();
  if (t < T1) {
    const u = t / T1; p.copy(ring(u)); look.copy(mid);
    if (curve) { const k = smooth(0.55, 1, u); p.lerp(curve.getPointAt(0), k); look.lerp(aim(0), k); }
  } else if (t < T2) {
    const u = (t - T1) / (T2 - T1); curve.getPointAt(u, p); look.copy(aim(u));
  } else if (t < T3) {
    const u = smooth(0, 1, (t - T2) / (T3 - T2)), end = curve.getPointAt(1), endLook = aim(1);
    p.copy(end).lerp(home, u); look.copy(endLook).lerp(mid, u);
  } else return stopTour();
  camera.position.copy(p); tourLook.lerp(look, 0.12); camera.lookAt(tourLook);
}

// Walk: eye height 1.6 m, arrows move, mouse looks, rays block walls and glass.
let walking = false, yaw = 0, pitch = 0; const keys = {}, ray = new THREE.Raycaster();
function startWalk() {
  walking = true; orbit.enabled = false; $("walk").classList.add("on"); $("hint").style.display = "block";
  const e = CFG.entry;
  if (e) { camera.position.set(e.x, CFG.floorY + 1.6, e.z); yaw = Math.atan2(-e.fx, -e.fz); }
  else { camera.position.set(mid.x, CFG.floorY + 1.6, box.max.z + 1.5); yaw = 0; }
  pitch = 0; doors.forEach((o) => (o.visible = false)); // doors count as open while walking
  tour && stopTour();
  lock();
}
function stopWalk() { doors.forEach((o) => (o.visible = true)); walking = false; orbit.enabled = true; $("walk").classList.remove("on"); $("hint").style.display = "none"; document.exitPointerLock?.(); camera.position.copy(home); orbit.target.copy(mid); orbit.update(); }
$("walk").onclick = () => (walking ? stopWalk() : startWalk());
const lock = () => { try { renderer.domElement.requestPointerLock?.()?.catch?.(() => {}); } catch {} };
renderer.domElement.addEventListener("click", () => walking && lock());
addEventListener("keydown", (e) => { keys[e.key] = true; if (e.key === "Escape" && walking) stopWalk(); if (walking && e.key.startsWith("Arrow")) e.preventDefault(); });
addEventListener("keyup", (e) => (keys[e.key] = false));
addEventListener("mousemove", (e) => { if (!walking || document.pointerLockElement !== renderer.domElement) return; yaw -= e.movementX * 0.0022; pitch = Math.max(-1.2, Math.min(1.2, pitch - e.movementY * 0.0022)); });
function blocked(dir) {
  for (const y of [0.3, 1.3]) { ray.set(new THREE.Vector3(camera.position.x, CFG.floorY + y, camera.position.z), dir); ray.far = 0.45; if (ray.intersectObjects(solid, false).length) return true; }
  return false;
}
let last = performance.now();
function walkStep(dt) {
  camera.rotation.set(pitch, yaw, 0, "YXZ");
  const f = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)), r = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const mv = new THREE.Vector3();
  if (keys.ArrowUp) mv.add(f); if (keys.ArrowDown) mv.sub(f); if (keys.ArrowRight) mv.add(r); if (keys.ArrowLeft) mv.sub(r);
  if (mv.lengthSq() === 0) return;
  mv.normalize();
  const x = new THREE.Vector3(mv.x, 0, 0), z = new THREE.Vector3(0, 0, mv.z); // slide along walls
  if (mv.x && !blocked(x.clone().normalize())) camera.position.x += mv.x * 2.2 * dt;
  if (mv.z && !blocked(z.clone().normalize())) camera.position.z += mv.z * 2.2 * dt;
}
addEventListener("resize", () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (intro) introStep(now); else if (tour) tourStep(now); else if (walking) walkStep(dt); else orbit.update();
  renderer.render(scene, camera);
});
</script></body></html>`;

fs.writeFileSync(output, html);
console.log(`wrote ${output} (${(html.length / 1e6).toFixed(2)} MB, lat ${cfg.lat}, north ${cfg.north}°)`);
const extras = site ? ["lawn", site.drive && "driveway", site.patio && "patio", site.pool && "pool", site.fence.length && "white fence", site.trees.length && `${site.trees.length} trees`].filter(Boolean).join(", ") : "none (--no-site)";
console.log(`site extras (defaults, not from the sketch): ${extras}`);
console.log(`furniture: ${furniture.items.length} boxes in ${new Set(furniture.items.map((i) => i.room)).size} rooms; tour: ${tour.length.toFixed(1)} m through ${tour.rooms.length} room(s)`);
for (const n of furniture.notes) console.log(`note: ${n}`);
