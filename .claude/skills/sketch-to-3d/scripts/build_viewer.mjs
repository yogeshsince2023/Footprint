// HouseModel JSON -> ONE self-contained HTML file (three.js from a CDN, house embedded as a GLB).
//   pnpm --filter @sketchforge/geometry build      (once)
//   node .claude/skills/sketch-to-3d/scripts/build_viewer.mjs model.json house.html [--lat 28.6] [--city "Delhi"] [--title "My house"]
// Viewer: orbit, roof cutaway, Play/Replay intro, Walk (arrows + mouse, no walking through walls),
// sun slider 6am-9pm with Summer/Winter and real shadows. North comes from model.north.angle (deg clockwise from plan +y).
import fs from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const geometryPkg = new URL("../../../../packages/geometry/package.json", import.meta.url);
const require = createRequire(geometryPkg);

globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) { blob.arrayBuffer().then((b) => { this.result = b; this.onloadend?.(); }); }
  readAsDataURL(blob) { blob.arrayBuffer().then((b) => { this.result = `data:${blob.type || "application/octet-stream"};base64,${Buffer.from(b).toString("base64")}`; this.onloadend?.(); }); }
};

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const [input, output] = args.filter((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));
if (!input || !output) { console.error('usage: node build_viewer.mjs <model.json> <out.html> [--lat 28.6] [--city "Delhi"] [--title "..."]'); process.exit(2); }

const model = JSON.parse(fs.readFileSync(input, "utf8"));
const { GLTFExporter } = await import(pathToFileURL(require.resolve("three/examples/jsm/exporters/GLTFExporter.js")).href);
const { buildScene } = await import(new URL("../../../../packages/geometry/dist/index.js", import.meta.url).href);

const glb = await new Promise((res, rej) => new GLTFExporter().parse(buildScene(model), res, rej, { binary: true }));
// Walk start: 1.4 m outside the first ground-floor door on an exterior wall, facing it (three coords: x, -plan y).
function entryPoint() {
  const walls = new Map(model.walls.map((w) => [w.id, w]));
  const cs = model.walls.flatMap((w) => [w.start, w.end]);
  const cx = cs.reduce((a, p) => a + p[0], 0) / cs.length, cy = cs.reduce((a, p) => a + p[1], 0) / cs.length;
  const ground = model.levels.find((l) => l.index === 0)?.id;
  const doors = model.openings.filter((o) => ["door", "french_door", "sliding_door"].includes(o.kind) && walls.get(o.wall)?.level === ground);
  const d = doors.find((o) => walls.get(o.wall).kind === "exterior") ?? doors[0];
  if (!d) return null;
  const w = walls.get(d.wall), len = Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]);
  const t = ((d.offsetMode === "ratio" ? d.offset * len : d.offset) + d.width / 2) / len;
  const px = w.start[0] + (w.end[0] - w.start[0]) * t, py = w.start[1] + (w.end[1] - w.start[1]) * t;
  let nx = -(w.end[1] - w.start[1]) / len, ny = (w.end[0] - w.start[0]) / len; // wall normal
  if (nx * (cx - px) + ny * (cy - py) > 0) { nx = -nx; ny = -ny; } // point away from the building centre
  const m = 1400;
  return { x: (px + nx * m) / 1000, z: -(py + ny * m) / 1000, fx: -nx, fz: ny }; // forward = into the door
}
const cfg = {
  entry: entryPoint(),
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
<button id="play">Play</button><button id="cut" class="on">Roof cutaway</button><button id="walk">Walk</button></div>
<div id="sun"><div id="clock">12:00</div><input id="time" type="range" min="6" max="21" step="0.25" value="12">
<div style="margin-top:6px"><button id="summer" class="on">Summer</button> <button id="winter">Winter</button></div>
<div id="sunInfo" style="margin-top:6px;color:#555"></div></div>
<div id="hint">Click to look · arrows move · Esc exits</div>
<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"}}</script>
<script type="module">
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
const CFG = ${JSON.stringify({ lat: cfg.lat, city: cfg.city, north: cfg.north, entry: cfg.entry, doorIds: cfg.doorIds, windowIds: cfg.windowIds })};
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
const lawn = new THREE.Mesh(new THREE.PlaneGeometry(span * 4, span * 4), new THREE.MeshStandardMaterial({ color: 0x7ea65a, roughness: 1 }));
lawn.rotation.x = -Math.PI / 2; lawn.position.set(mid.x, box.min.y - 0.002, mid.z); lawn.receiveShadow = true;
scene.add(lawn);
sun.shadow.camera.left = sun.shadow.camera.bottom = -span; sun.shadow.camera.right = sun.shadow.camera.top = span;
sun.shadow.camera.far = span * 6; sun.shadow.camera.updateProjectionMatrix();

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
  sun.position.copy(mid).addScaledVector(v, span * 3); sun.target.position.copy(mid);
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
$("play").onclick = () => { $("play").textContent = "Replay"; intro = { t0: performance.now() }; walking && stopWalk(); };
const ease = (t) => 1 - Math.pow(1 - t, 3);
function introStep(now) {
  const t = (now - intro.t0) / 1000;
  const k = ease(Math.min(1, t / 4));
  growers.forEach((o) => (o.scale.y = Math.max(0.001, ease(Math.min(1, Math.max(0, (t - 0.8) / 3))))));
  lawn.material.opacity = 1; lawn.visible = t > 1.5;
  const ang = Math.PI / 4 + Math.max(0, t - 4) * 0.35, r = span * (0.4 + k * 1.2), el = (1 - k) * span * 1.6 + k * span * 0.7;
  camera.position.set(mid.x + Math.sin(ang) * r, el + 0.1, mid.z + Math.cos(ang) * r); camera.lookAt(mid);
  orbit.enabled = false;
  if (t > 12) { intro = null; orbit.enabled = true; orbit.target.copy(mid); orbit.update(); }
}

// Walk: eye height 1.6 m, arrows move, mouse looks, rays block walls and glass.
let walking = false, yaw = 0, pitch = 0; const keys = {}, ray = new THREE.Raycaster();
function startWalk() {
  walking = true; orbit.enabled = false; $("walk").classList.add("on"); $("hint").style.display = "block";
  const e = CFG.entry;
  if (e) { camera.position.set(e.x, 1.6 + box.min.y, e.z); yaw = Math.atan2(-e.fx, -e.fz); }
  else { camera.position.set(mid.x, 1.6 + box.min.y, box.max.z + 1.5); yaw = 0; }
  pitch = 0; doors.forEach((o) => (o.visible = false)); // doors count as open while walking cutters.forEach((o) => (o.visible = true)); $("cut").classList.remove("on");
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
  for (const y of [0.4, 1.3]) { ray.set(new THREE.Vector3(camera.position.x, box.min.y + y, camera.position.z), dir); ray.far = 0.45; if (ray.intersectObjects(solid, false).length) return true; }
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
  if (intro) introStep(now); else if (walking) walkStep(dt); else orbit.update();
  renderer.render(scene, camera);
});
</script></body></html>`;

fs.writeFileSync(output, html);
console.log(`wrote ${output} (${(html.length / 1e6).toFixed(2)} MB, lat ${cfg.lat}, north ${cfg.north}°)`);
