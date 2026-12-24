// First-person walk-through. Plan mm (x, y) maps to scene metres (x, -z); walls block you, doors do not.
const { GLTFLoader, OrbitControls } = THREE;
const D = JSON.parse(document.getElementById("data").textContent);
const $ = (id) => document.getElementById(id);
const R = 0.25, EYE = 1.65, WALK = 1.6, RUN = 3.4;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
$("stage").appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xdfe6ec);
const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 400);
camera.rotation.order = "YXZ";
const hemi0 = new THREE.HemisphereLight(0xffffff, 0xb9b2a3, 1.9); scene.add(hemi0);
const sun = new THREE.DirectionalLight(0xfff6e8, 1.6); sun.position.set(30, 60, 20); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.001; sun.shadow.normalBias = 0.08; scene.add(sun); scene.add(sun.target);
const LIGHT = [["Day", 1.9, 1.6, 0xdfe6ec, 0.6, 0.3], ["Evening", 1.0, 0.7, 0xe8b88a, 4, 1.2], ["Night", 0.55, 0.05, 0x10151c, 9, 2.2]]; let li = 0;
const orbit = new OrbitControls(camera, renderer.domElement); orbit.enabled = false;

// A box with rounded edges and corners at real size (w,h,d metres), edge radius r metres, with smooth normals.
function roundBox(w, h, d, r) {
  const g = new THREE.BoxGeometry(w, h, d, 4, 4, 4), P = g.attributes.position, N = g.attributes.normal, hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), ix = Math.max(-hx, Math.min(hx, x)), iy = Math.max(-hy, Math.min(hy, y)), iz = Math.max(-hz, Math.min(hz, z));
    let dx = x - ix, dy = y - iy, dz = z - iz; const l = Math.hypot(dx, dy, dz);
    if (l > 1e-6) { dx /= l; dy /= l; dz /= l; P.setXYZ(i, ix + dx * r, iy + dy * r, iz + dz * r); N.setXYZ(i, dx, dy, dz); }
  }
  return g;
}
const bytes = Uint8Array.from(atob(D.glb), (c) => c.charCodeAt(0));
let house, hidable = [];
new GLTFLoader().parse(bytes.buffer, "", (g) => {
  house = g.scene; scene.add(house);
  house.traverse((o) => { if (o.isMesh && o.material && o.material.transparent === false) o.material.side = 2; });
  // the auto slab shares its top face with the room slabs: push it back so the floors do not flicker
  house.traverse((o) => { if (o.isMesh && ["slab", "plinth"].includes(o.userData?.elementType)) { o.position.y -= 3; o.material = o.material.clone(); o.material.polygonOffset = true; o.material.polygonOffsetFactor = 4; o.material.polygonOffsetUnits = 4; } });
  house.traverse((o) => { if (/^(roofs_|ceiling_)/.test(o.name)) hidable.push(o); });
  const furn = new THREE.Group(); furn.name = "furniture";
  const mats = {};
  matFor = (color) => mats[color] ?? (mats[color] = new THREE.MeshStandardMaterial({ color, roughness: 0.7 }));
  for (const [x0, x1, z0, z1, y0, h, color, piece, role, shape] of D.parts) {
    const w = x1 - x0, d = z1 - z0, soft = ["sofa", "linen", "chair"].includes(role) || ["sofa", "beanbag"].includes(piece), leg = role === "desk" && w < 0.09 && d < 0.09 && h > 0.25;
    const g = shape === "cyl" || leg ? new THREE.CylinderGeometry(0.5, 0.5, 1, 16) : shape === "blob" ? new THREE.IcosahedronGeometry(0.5, 2) : role === "tv" ? new THREE.BoxGeometry(1, 1, 1) : roundBox(w, h, d, Math.min(soft ? 0.045 : 0.012, 0.45 * Math.min(w, h, d)));
    const b = new THREE.Mesh(g, matFor(color)); if (g.type === "BoxGeometry" && g.parameters.widthSegments === 4 && g.parameters.width !== 1) b.scale.set(1, 1, 1); else b.scale.set(w, h, d); b.position.set((x0 + x1) / 2, y0 + h / 2, (z0 + z1) / 2); b.userData = { c0: color, piece, role }; furn.add(b);
  }
  furnGroup = furn;
  house.traverse((o) => { if (o.isMesh && o.material && !o.material.transparent && (o.userData?.elementType === "room" || /^walls_/.test(o.parent.name))) { o.material = o.material.clone(); o.userData.c0 = o.material.color.getHex(); } });
  scene.add(furn);
  house.traverse((o) => { if (o.isMesh && !/^(roofs_|ceiling_)/.test(o.name)) { o.castShadow = true; o.receiveShadow = true; } });
  furn.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  { const hb = new THREE.Box3().setFromObject(house), hc = hb.getCenter(new THREE.Vector3()), hs = hb.getSize(new THREE.Vector3()), r = Math.hypot(hs.x, hs.z) / 2 + 2; sun.target.position.copy(hc); sun.position.set(hc.x + r * 0.6, hc.y + r * 1.5, hc.z + r * 0.5); const c = sun.shadow.camera; c.left = -r; c.right = r; c.top = r; c.bottom = -r; c.near = 0.5; c.far = r * 4; c.updateProjectionMatrix(); }
  const KIND = { ac: [0x2f7fd8, 0.6, 0.12, 0.6, 0.35], light: [0xfff2a8, 0.25, 0.03, 0.25, 0.1], fan: [0x888888, 0.9, 0.05, 0.9, 0.3], socket6: [0xd33, 0.08, 0.08, 0.04, -1], socket16: [0xd33, 0.1, 0.1, 0.04, -1], switchboard: [0x333333, 0.2, 0.3, 0.05, -1] };
  svcGroup = new THREE.Group(); svcGroup.visible = false;
  const GROUP = { ac: "AC", light: "Lights", fan: "Fans", socket6: "Sockets", socket16: "Sockets", switchboard: "Board" };
  for (const [kind, lv, px, py] of D.services) {
    const k = KIND[kind], L = levels.find((l) => l.id === lv); if (!k || !L) continue;
    const drop = (D.drop ?? 0.3), top = L.y + L.h - drop, y = k[4] < 0 ? L.y + (kind === "switchboard" ? 1.3 : 0.3) : top - k[4] / 2 + 0.05;
    const m = new THREE.Mesh(new THREE.BoxGeometry(k[1], k[2], k[3]), new THREE.MeshBasicMaterial({ color: k[0] }));
    m.position.set(px / 1000, y, -py / 1000); m.userData.g = GROUP[kind]; svcGroup.add(m);
  }
  scene.add(svcGroup);
  const names = [...new Set(svcGroup.children.map((m) => m.userData.g))];
  $("chips").innerHTML = names.map((n) => "<button class='on' data-g='" + n + "'>" + n + "</button>").join("");
  $("chips").style.display = "none";
  $("chips").onclick = (e) => { const g = e.target.dataset?.g; if (!g) return; e.target.classList.toggle("on"); const on = e.target.classList.contains("on"); svcGroup.children.forEach((m) => { if (m.userData.g === g) m.visible = on; }); };
  // room name tags: HTML labels pinned to a point in each room
  labelGroup = { visible: true, items: [] };
  for (const r of D.rooms) {
    const L = levels.find((l) => l.id === r.level); if (!L) continue;
    const xs = r.polygon.map((p) => p[0]), ys = r.polygon.map((p) => p[1]);
    const el = document.createElement("div"); el.className = "lbl"; el.textContent = r.name; $("stage").appendChild(el);
    labelGroup.items.push({ el, pos: new THREE.Vector3((Math.min(...xs) + Math.max(...xs)) / 2000, L.y + 1.2, -(Math.min(...ys) + Math.max(...ys)) / 2000), level: r.level });
  }
  const box = new THREE.Box3().setFromObject(house);
  ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshStandardMaterial({ color: 0xcfcab9, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(0, box.min.y - 0.01, 0); scene.add(ground); groundC0 = ground.material.color.getHex(); ground.receiveShadow = true;
  buildSite(box);
  // finish: grey canvas textures multiplied by the room colour, warm lamps, pendant lights
  const canvasTex = (draw) => { const c = document.createElement("canvas"); c.width = c.height = 512; const g = c.getContext("2d"); draw(g); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = 1000; return t; };
  const rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  const TEX = {
    wood: canvasTex((g) => { for (let i = 0; i < 4; i++) { const v = 205 + rnd() * 50; g.fillStyle = `rgb(${v},${v * 0.97},${v * 0.93})`; g.fillRect(0, i * 128, 512, 128);
      for (let k = 0; k < 40; k++) { g.strokeStyle = `rgba(60,35,15,${0.05 + rnd() * 0.12})`; g.lineWidth = 1; g.beginPath(); const y = i * 128 + rnd() * 128; g.moveTo(0, y); g.bezierCurveTo(150, y + rnd() * 8 - 4, 350, y + rnd() * 8 - 4, 512, y + rnd() * 6 - 3); g.stroke(); }
      g.fillStyle = "rgba(40,22,10,.55)"; g.fillRect(0, i * 128, 512, 2); g.fillRect(((i * 173) % 512), i * 128, 2, 128); } }),
    tile: canvasTex((g) => { g.fillStyle = "#f2f2f2"; g.fillRect(0, 0, 512, 512); for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const v = 236 + rnd() * 18; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(i * 256 + 3, j * 256 + 3, 250, 250); }
      g.strokeStyle = "rgba(90,85,75,.55)"; g.lineWidth = 4; g.strokeRect(0, 0, 512, 512); g.beginPath(); g.moveTo(256, 0); g.lineTo(256, 512); g.moveTo(0, 256); g.lineTo(512, 256); g.stroke(); }),
  };
  const floorFx = (m, tex, per) => {
    m.userData.fx = tex; m.onBeforeCompile = (s) => {
      s.uniforms.fxMap = { value: tex }; s.uniforms.fxPer = { value: per };
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvWp = (modelMatrix * vec4(position, 1.0)).xyz;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp; uniform sampler2D fxMap; uniform float fxPer;").replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb *= texture2D(fxMap, vWp.xz * fxPer).rgb;");
    }; m.needsUpdate = true;
  };
  house.traverse((o) => { if (o.isMesh && o.userData?.elementType === "room" && o.material) { const c = new THREE.Color(o.userData.c0), lum = 0.3 * c.r + 0.59 * c.g + 0.11 * c.b; o.material.roughness = lum < 0.4 ? 0.45 : 0.3; floorFx(o.material, lum < 0.4 ? TEX.wood : TEX.tile, lum < 0.4 ? 1 / 2.4 : 1 / 1.2); } });
  lamps = new THREE.Group(); scene.add(lamps);
  for (const r of D.rooms) {
    const L = levels.find((l) => l.id === r.level); if (!L) continue;
    const xs = r.polygon.map((p) => p[0]), ys = r.polygon.map((p) => p[1]), big = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const n = big > 9000 ? 3 : big > 5000 ? 2 : 1;
    for (let k = 0; k < n; k++) { const f = (k + 1) / (n + 1), horiz = Math.max(...xs) - Math.min(...xs) > Math.max(...ys) - Math.min(...ys);
      const px = horiz ? Math.min(...xs) + (Math.max(...xs) - Math.min(...xs)) * f : (Math.min(...xs) + Math.max(...xs)) / 2, py = horiz ? (Math.min(...ys) + Math.max(...ys)) / 2 : Math.min(...ys) + (Math.max(...ys) - Math.min(...ys)) * f;
      const p = new THREE.PointLight(0xffcf94, 0, 7, 2); p.position.set(px / 1000, L.y + L.h - 0.6, -py / 1000); lamps.add(p); }
  }
  pendants = new THREE.Group(); scene.add(pendants);
  const shade = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.5 }), glow = new THREE.MeshStandardMaterial({ color: 0xffe2b0, emissive: 0xffc070, emissiveIntensity: 0.3 });
  pendMat = glow;
  for (const [x0, x1, z0, z1, y0, h, , , role] of D.parts) {
    if (!(role === "table" || role === "counter")) continue; const w = Math.max(x1 - x0, z1 - z0); if (w < 1.3) continue;
    const L = levels.find((l) => y0 >= l.y - 0.05 && y0 < l.y + l.h); if (!L) continue;
    const alongX = x1 - x0 > z1 - z0, n = Math.max(1, Math.round(w / 1.6)), top = L.y + L.h - 0.32;
    for (let k = 0; k < n; k++) { const f = (k + 0.5) / n, cx = alongX ? x0 + (x1 - x0) * f : (x0 + x1) / 2, cz = alongX ? (z0 + z1) / 2 : z0 + (z1 - z0) * f, yy = y0 + h + 0.95;
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, top - yy, 6), shade); cord.position.set(cx, (top + yy) / 2, cz);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.19, 0.2, 20), shade); cap.position.set(cx, yy + 0.1, cz);
      const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.02, 16), glow); bulb.position.set(cx, yy - 0.005, cz); pendants.add(cord, cap, bulb); }
  }
  $("load").remove(); start();
}, (e) => { $("load").textContent = "Could not read the 3D file: " + e; });

let lamps, pendants, pendMat, matFor, furnGroup, siteGroup, ground, groundC0, svcGroup, labelGroup, hemi, dir, lvl = 0, x = 0, z = 0, yaw = 0, pitch = 0, mode = "walk";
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
  $("here").style.display = m === "orbit" ? "none" : "";
  $("help").style.display = m === "orbit" ? "none" : "";
  $("top").style.display = m === "orbit" ? "none" : "";
  mode = m; orbit.enabled = m === "orbit"; if (m !== "orbit") cutaway(false); if (m === "walk") { camera.fov = 70; camera.updateProjectionMatrix(); }
  $("mode").textContent = m === "walk" ? "Overview" : "Walk";
  hidable.forEach((o) => (o.visible = m === "site" || (m !== "orbit" && !hideTop)));
  siteGroup.visible = m === "site"; ground.position.y = m === "site" ? 0 : ground.position.y; if (m !== "site") ground.position.y = new THREE.Box3().setFromObject(house).min.y - 0.01;
  ground.material.color.setHex(m === "site" ? 0xaabd96 : groundC0); $("site").classList.toggle("on", m === "site");
  if (m === "site") {
    const b = new THREE.Box3().setFromObject(house), c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
    camera.fov = 38; camera.updateProjectionMatrix(); c.y = b.max.y * 0.45; orbit.enabled = true;
    const d = Math.max(s.x, s.z, b.max.y * 1.4) * 2.1;
    camera.position.set(c.x + d * 0.6, c.y + d * 0.45, c.z + d * 0.8); orbit.target.copy(c); orbit.update();
    document.exitPointerLock?.();
  }
  if (m === "orbit") {
    const b = new THREE.Box3().setFromObject(house), c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
    c.y = b.min.y + 1; camera.fov = 38; camera.updateProjectionMatrix();
    const need = Math.max(s.z / 2 / Math.tan(camera.fov * Math.PI / 360) / 0.8, s.x / 2 / Math.tan(camera.fov * Math.PI / 360) / camera.aspect / 0.9, Math.max(s.x, s.z) * 0.9) * 1.36;
    camera.position.set(c.x + need * 0.14, c.y + need * 0.9, c.z + need * 0.4); orbit.target.copy(c); orbit.update();
    document.exitPointerLock?.();
  }
}
let hideTop = false;
function hud() { $("lvl").innerHTML = levels.map((l, i) => "<button data-i='" + i + "' class='" + (i === lvl ? "on" : "") + "'>" + l.name + "</button>").join(""); }

const keys = {};
addEventListener("keydown", (e) => { keys[e.code] = true; if (e.code === "KeyO") setMode(mode === "walk" ? "orbit" : "walk"); if (e.code === "KeyH") toggleTop(); });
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
$("mode").onclick = () => setMode(mode === "walk" ? "orbit" : "walk");
$("site").onclick = () => setMode(mode === "site" ? "orbit" : "site");
$("themes").innerHTML = "<button data-i='-1' class='on'>As built</button>" + D.themes.map((t, i) => "<button data-i='" + i + "'>" + t.name + "</button>").join("");
$("themes").onclick = (e) => { const i = e.target.dataset?.i; if (i != null) applyTheme(+i); };
$("design").onclick = () => { const on = $("themes").style.display !== "inline"; $("themes").style.display = on ? "inline" : "none"; $("design").classList.toggle("on", on); };
$("top").onclick = toggleTop;
$("svc").onclick = () => { svcGroup.visible = !svcGroup.visible; $("svc").classList.toggle("on", svcGroup.visible); $("chips").style.display = svcGroup.visible ? "inline" : "none"; if (svcGroup.visible && !hideTop) toggleTop(); };
$("reset").onclick = () => { hideTop = false; setMode("orbit"); if (labelGroup) labelGroup.visible = true; $("labels").classList.add("on"); };
const cutPlane = { normal: new THREE.Vector3(0, -1, 0), constant: 0 }; // the trimmed THREE bundle has no Plane class; the renderer only reads these two fields
function cutaway(on) {
  const y = levels[lvl].y + 1.3; cutPlane.constant = y;
  renderer.clippingPlanes = on ? [cutPlane] : [];
  $("cut").classList.toggle("on", on);
}
$("cut").onclick = () => { const on = !$("cut").classList.contains("on"); if (on && mode !== "orbit") setMode("orbit"); cutaway(on); }; // cut walls only make sense from above
$("labels").onclick = () => { labelGroup.visible = !labelGroup.visible; $("labels").classList.toggle("on", labelGroup.visible); };
$("light").onclick = () => { li = (li + 1) % 3; const [n, h, d, bg, pl, pe] = LIGHT[li]; lamps.children.forEach((l) => (l.intensity = pl)); pendMat.emissiveIntensity = pe; hemi0.intensity = h; sun.intensity = d; scene.background = new THREE.Color(bg); $("light").textContent = "Light: " + n; };
$("plan").onclick = () => { const v = $("planview"); v.innerHTML = D.plans[Math.max(0, lvl)] ?? D.plans[0] ?? "No plan"; v.style.display = "block"; };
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
function labels() {
  if (!labelGroup) return;
  const w = $("stage").clientWidth, h = $("stage").clientHeight, v = new THREE.Vector3();
  for (const l of labelGroup.items) {
    v.copy(l.pos).project(camera);
    const on = labelGroup.visible && v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05 && mode !== "site" && (mode === "orbit" || l.level === levels[lvl].id);
    l.el.style.display = on ? "block" : "none";
    if (on) l.el.style.transform = "translate(-50%,-50%) translate(" + ((v.x + 1) / 2) * w + "px," + ((1 - v.y) / 2) * h + "px)";
  }
}
// Street, podium and trees for the Site view. The office is one floor of a bigger building, so the floors below are a plain block.
function buildSite(box) {
  siteGroup = new THREE.Group(); siteGroup.visible = false; scene.add(siteGroup);
  const M = (c, r = 0.9) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
  const sx = box.max.x - box.min.x, sz = box.max.z - box.min.z, cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
  const add = (g, m, x, y, z, rx = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.x = rx; o.castShadow = o.receiveShadow = true; siteGroup.add(o); return o; };
  if (box.min.y > 0.5) { add(new THREE.BoxGeometry(sx, box.min.y, sz), M(0xcfc8b8), cx, box.min.y / 2, cz); for (let y = 1.2; y < box.min.y - 0.5; y += 3.2) add(new THREE.BoxGeometry(sx + 0.02, 0.9, sz + 0.02), M(0x7d8b94, 0.3), cx, y + 0.45, cz); }
  const zs = box.max.z + 3.2;
  add(new THREE.PlaneGeometry(200, 3), M(0xbdb8ac), cx, 0.02, zs, -Math.PI / 2);
  add(new THREE.PlaneGeometry(200, 9), M(0x3a3d40), cx, 0.025, zs + 6, -Math.PI / 2);
  for (let x = cx - 60; x < cx + 60; x += 4) add(new THREE.PlaneGeometry(2, 0.18), M(0xf2f2ee), x, 0.03, zs + 6, -Math.PI / 2);
  for (let i = -3; i <= 3; i++) { const x = cx + i * 7 + 2; add(new THREE.CylinderGeometry(0.14, 0.2, 2.4, 8), M(0x6b4a2f), x, 1.2, zs + 0.2); add(new THREE.IcosahedronGeometry(1.6, 1), M(0x4f7f45), x, 3.6, zs + 0.2); }

}
function applyTheme(i) {
  const T = i < 0 ? null : D.themes[i];
  document.querySelectorAll("#themes button").forEach((b) => b.classList.toggle("on", +b.dataset.i === i));
  house.traverse((o) => {
    if (o.userData?.c0 == null || !o.isMesh || (o.userData.piece != null)) return;
    if (o.userData.elementType === "room") o.material.color.setHex(T ? parseInt((/boss/.test(o.userData.elementId) ? T.warm : T.floor).slice(1), 16) : o.userData.c0);
    else { const c = new THREE.Color(o.userData.c0), lum = 0.3 * c.r + 0.59 * c.g + 0.11 * c.b; if (lum > 0.62) o.material.color.setHex(T ? parseInt(T.wall.slice(1), 16) : o.userData.c0); }
  });
  const MAP = { sofa: "sofa", beanbag: "sofa", chair: "chair", desk: "wood", table: "wood", counter: "counter", wardrobe: "wardrobe" };
  furnGroup.children.forEach((m) => { const k = MAP[m.userData.role]; m.material = matFor(T && k && T.furn[k] ? parseInt(T.furn[k].slice(1), 16) : m.userData.c0); });
}
function resize() { const w = $("stage").clientWidth, h = $("stage").clientHeight; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); if (house && mode === "orbit") setMode("orbit"); }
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
    $("here").textContent = roomAt(x * 1000, -z * 1000, lvl); $("here").style.display = $("here").textContent ? "" : "none";
  } else orbit.update();
  labels();
  minimap(); renderer.render(scene, camera); requestAnimationFrame(frame);
}
function start() { resize(); goto(D.rooms[D.start ?? 0]); setMode("orbit"); requestAnimationFrame(frame); }
window.__walk = { get house() { return house; }, get rooms() { return D.rooms; }, get levels() { return levels; }, light() { $("light").click(); }, mode: setMode, cutaway, theme: applyTheme, look(pitch_) { pitch = pitch_; }, cam(p, t) { setMode("orbit"); camera.position.set(...p); orbit.target.set(...t); orbit.update(); }, top() { setMode("orbit"); const b = new THREE.Box3().setFromObject(house), c = b.getCenter(new THREE.Vector3()); const sz = b.getSize(new THREE.Vector3()); camera.position.set(c.x, c.y + Math.max(sz.x, sz.z) * 0.62, c.z + 0.01); orbit.target.copy(c); orbit.update(); }, get pos() { return [x, z, lvl, yaw]; }, set(px, pz, l = 0, yw = 0) { x = px; z = pz; lvl = l; yaw = yw; }, key(c, v) { keys[c] = v; }, walk(dx, dz, n) { for (let i = 0; i < n; i++) move(dx, dz); return [x, z]; } };
