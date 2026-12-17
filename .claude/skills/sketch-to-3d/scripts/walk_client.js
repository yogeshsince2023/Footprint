// First-person walk-through. Plan mm (x, y) maps to scene metres (x, -z); walls block you, doors do not.
const { GLTFLoader, OrbitControls } = THREE;
const D = JSON.parse(document.getElementById("data").textContent);
const $ = (id) => document.getElementById(id);
const R = 0.25, EYE = 1.65, WALK = 1.6, RUN = 3.4;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
$("stage").appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xdfe6ec);
const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 400);
camera.rotation.order = "YXZ";
scene.add(new THREE.HemisphereLight(0xffffff, 0xb9b2a3, 1.9));
const sun = new THREE.DirectionalLight(0xfff6e8, 1.6); sun.position.set(30, 60, 20); scene.add(sun);
const orbit = new OrbitControls(camera, renderer.domElement); orbit.enabled = false;

const bytes = Uint8Array.from(atob(D.glb), (c) => c.charCodeAt(0));
let house, hidable = [];
new GLTFLoader().parse(bytes.buffer, "", (g) => {
  house = g.scene; scene.add(house);
  house.traverse((o) => { if (o.isMesh && o.material && o.material.transparent === false) o.material.side = 2; });
  house.traverse((o) => { if (/^(roofs_|ceiling_)/.test(o.name)) hidable.push(o); });
  const furn = new THREE.Group(); furn.name = "furniture";
  const mats = {};
  for (const [x0, x1, z0, z1, y0, h, color] of D.parts) {
    const m = mats[color] ?? (mats[color] = new THREE.MeshStandardMaterial({ color, roughness: 0.7 }));
    const b = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, h, z1 - z0), m); b.position.set((x0 + x1) / 2, y0 + h / 2, (z0 + z1) / 2); furn.add(b);
  }
  scene.add(furn);
  const KIND = { ac: [0x2f7fd8, 0.6, 0.12, 0.6, 0.35], light: [0xfff2a8, 0.25, 0.03, 0.25, 0.1], fan: [0x888888, 0.9, 0.05, 0.9, 0.3], socket6: [0xd33, 0.08, 0.08, 0.04, -1], socket16: [0xd33, 0.1, 0.1, 0.04, -1], switchboard: [0x333333, 0.2, 0.3, 0.05, -1] };
  svcGroup = new THREE.Group(); svcGroup.visible = false;
  for (const [kind, lv, px, py] of D.services) {
    const k = KIND[kind], L = levels.find((l) => l.id === lv); if (!k || !L) continue;
    const drop = (D.drop ?? 0.3), top = L.y + L.h - drop, y = k[4] < 0 ? L.y + (kind === "switchboard" ? 1.3 : 0.3) : top - k[4] / 2 + 0.05;
    const m = new THREE.Mesh(new THREE.BoxGeometry(k[1], k[2], k[3]), new THREE.MeshBasicMaterial({ color: k[0] }));
    m.position.set(px / 1000, y, -py / 1000); svcGroup.add(m);
  }
  scene.add(svcGroup);
  const box = new THREE.Box3().setFromObject(house);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshStandardMaterial({ color: 0xcfcab9, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(0, box.min.y - 0.01, 0); scene.add(ground);
  $("load").remove(); start();
}, (e) => { $("load").textContent = "Could not read the 3D file: " + e; });

let svcGroup, lvl = 0, x = 0, z = 0, yaw = 0, pitch = 0, mode = "walk";
const levels = D.levels;
const segs = (l) => D.segments.filter((s) => s.level === levels[l].id);
const blocks = (l) => D.blocks.filter((s) => s.level === levels[l].id);
function hitCircle(px, pz, l) { // px, pz in metres; walls in mm
  const X = px * 1000, Y = -pz * 1000, r = R * 1000;
  for (const s of segs(l)) {
    const dx = s.x1 - s.x0, dy = s.y1 - s.y0, len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((X - s.x0) * dx + (Y - s.y0) * dy) / len2)) : 0;
    if (Math.hypot(X - (s.x0 + t * dx), Y - (s.y0 + t * dy)) < r + s.t / 2) return true;
  }
  for (const b of blocks(l)) if (Math.hypot(Math.max(b.x0 - X, 0, X - b.x1), Math.max(b.y0 - Y, 0, Y - b.y1)) < r * 0.8) return true;
  return false;
}
function move(dx, dz) {
  if (!hitCircle(x + dx, z, lvl)) x += dx;
  if (!hitCircle(x, z + dz, lvl)) z += dz;
}
function roomAt(X, Y, l) {
  for (const r of D.rooms) if (r.level === levels[l].id && inPoly(X, Y, r.polygon)) return r.name;
  return "";
}
function inPoly(X, Y, p) { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (((p[i][1] > Y) !== (p[j][1] > Y)) && (X < (p[j][0] - p[i][0]) * (Y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0])) c = !c; return c; }
function goto(room) {
  lvl = levels.findIndex((l) => l.id === room.level);
  const xs = room.polygon.map((p) => p[0]), ys = room.polygon.map((p) => p[1]);
  let cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  if (!inPoly(cx, cy, room.polygon)) { cx = room.polygon[0][0] + 600; cy = room.polygon[0][1] + 600; }
  x = cx / 1000; z = -cy / 1000; setMode("walk"); hud();
}
function setMode(m) {
  mode = m; orbit.enabled = m === "orbit";
  $("mode").textContent = m === "orbit" ? "Walk" : "Overview";
  hidable.forEach((o) => (o.visible = m !== "orbit" && !hideTop));
  if (m === "orbit") {
    const b = new THREE.Box3().setFromObject(house), c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
    camera.position.set(c.x + s.x * 0.3, c.y + Math.max(s.x, s.z) * 1.1, c.z + s.z * 0.9); orbit.target.copy(c); orbit.update();
    document.exitPointerLock?.();
  }
}
let hideTop = false;
function hud() { $("lvl").innerHTML = levels.map((l, i) => "<button data-i='" + i + "' class='" + (i === lvl ? "on" : "") + "'>" + l.name + "</button>").join(""); }

const keys = {};
addEventListener("keydown", (e) => { keys[e.code] = true; if (e.code === "KeyO") setMode(mode === "orbit" ? "walk" : "orbit"); if (e.code === "KeyH") toggleTop(); });
addEventListener("keyup", (e) => (keys[e.code] = false));
function toggleTop() { hideTop = !hideTop; hidable.forEach((o) => (o.visible = !hideTop && mode !== "orbit")); $("top").classList.toggle("on", hideTop); }
let drag = false;
const cv = () => renderer.domElement;
addEventListener("mousemove", (e) => {
  if (mode !== "walk") return;
  if (document.pointerLockElement === cv()) { yaw -= e.movementX * 0.0022; pitch = Math.max(-1.3, Math.min(1.3, pitch - e.movementY * 0.0022)); }
  else if (drag) { yaw -= e.movementX * 0.004; pitch = Math.max(-1.3, Math.min(1.3, pitch - e.movementY * 0.004)); }
});
renderer.domElement.addEventListener("mousedown", () => { if (mode !== "walk") return; drag = true; try { cv().requestPointerLock?.(); } catch (_) {} $("help").style.opacity = 0; });
addEventListener("mouseup", () => (drag = false));
renderer.domElement.addEventListener("touchmove", (e) => { if (mode !== "walk" || !e.touches[0]) return; const t = e.touches[0]; if (window._lt) { yaw -= (t.clientX - window._lt[0]) * 0.005; pitch = Math.max(-1.3, Math.min(1.3, pitch - (t.clientY - window._lt[1]) * 0.005)); } window._lt = [t.clientX, t.clientY]; e.preventDefault(); }, { passive: false });
renderer.domElement.addEventListener("touchend", () => (window._lt = null));
$("lvl").onclick = (e) => { const i = e.target.dataset?.i; if (i == null) return; const r = D.rooms.find((q) => q.level === levels[i].id); if (r) goto(r); };
$("rooms").innerHTML = D.rooms.map((r, i) => "<option value='" + i + "'>" + r.name + "</option>").join("");
$("rooms").onchange = (e) => goto(D.rooms[e.target.value]);
$("mode").onclick = () => setMode(mode === "orbit" ? "walk" : "orbit");
$("top").onclick = toggleTop;
$("svc").onclick = () => { svcGroup.visible = !svcGroup.visible; $("svc").classList.toggle("on", svcGroup.visible); if (svcGroup.visible && !hideTop) toggleTop(); };
const mm = $("map"), mc = mm.getContext("2d");
function minimap() {
  const W = mm.width, H = mm.height, b = D.bounds, k = Math.min((W - 16) / (b.x1 - b.x0), (H - 16) / (b.y1 - b.y0));
  const P = (X, Y) => [8 + (X - b.x0) * k, H - 8 - (Y - b.y0) * k];
  mc.clearRect(0, 0, W, H); mc.fillStyle = "rgba(255,255,255,.85)"; mc.fillRect(0, 0, W, H);
  mc.strokeStyle = "#333"; mc.lineWidth = 2;
  for (const s of segs(lvl)) { const a = P(s.x0, s.y0), c = P(s.x1, s.y1); mc.beginPath(); mc.moveTo(a[0], a[1]); mc.lineTo(c[0], c[1]); mc.stroke(); }
  const p = P(x * 1000, -z * 1000); mc.fillStyle = "#d33"; mc.beginPath(); mc.arc(p[0], p[1], 5, 0, 7); mc.fill();
  mc.strokeStyle = "#d33"; mc.beginPath(); mc.moveTo(p[0], p[1]); mc.lineTo(p[0] - Math.sin(yaw) * 14, p[1] - Math.cos(yaw) * 14); mc.stroke();
}
function resize() { const w = $("stage").clientWidth, h = $("stage").clientHeight; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }
addEventListener("resize", resize);
let last = performance.now();
function frame(t) {
  const dt = Math.min(0.05, (t - last) / 1000); last = t;
  if (mode === "walk") {
    const sp = (keys.ShiftLeft || keys.ShiftRight ? RUN : WALK) * dt;
    const f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0), s = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    yaw -= ((keys.ArrowLeft ? 1 : 0) - (keys.ArrowRight ? 1 : 0)) * dt * 1.8;
    if (f || s) {
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw), n = Math.hypot(f, s);
      move(((fx * f + rx * s) / n) * sp, ((fz * f + rz * s) / n) * sp);
    }
    camera.position.set(x, levels[lvl].y + EYE, z); camera.rotation.set(pitch, yaw, 0);
    $("here").textContent = roomAt(x * 1000, -z * 1000, lvl);
  } else orbit.update();
  minimap(); renderer.render(scene, camera); requestAnimationFrame(frame);
}
function start() { resize(); goto(D.rooms[D.start ?? 0]); requestAnimationFrame(frame); }
window.__walk = { get pos() { return [x, z, lvl, yaw]; }, set(px, pz, l = 0, yw = 0) { x = px; z = pz; lvl = l; yaw = yw; }, key(c, v) { keys[c] = v; }, walk(dx, dz, n) { for (let i = 0; i < n; i++) move(dx, dz); return [x, z]; } };
