// HouseModel JSON -> ONE self-contained HTML file (bundled Three.js, house embedded as a GLB).
//   node build_viewer.mjs model.json house.html [--lat 28.6] [--city "Delhi"] [--title "My house"]
// Needs only Node 18+: the geometry core and three.js are bundled in vendor/viewer_core.mjs (see tools/sync-skill.mjs).
// Viewer: orbit, roof cutaway, Play/Replay intro, Walk (arrows + mouse, no walking through walls),
// sun slider 6am-9pm with Summer/Winter and real shadows, a 20 s guided Tour, auto-furniture, and lot extras
// (lawn, driveway, patio, white fence, trees; pool only with --pool). North comes from model.north.angle (deg clockwise from plan +y).
// Interior concepts (3, room by room), a clickable 2D plan linked to the 3D, Vastu verdicts, and a layout-to-3D
// Transform video that can be recorded to .webm in the browser.
// Flags: --pool  --no-site (plain lawn)  --no-furniture  --trees N  --sketch <image>  --vastu-json <file>
import {sunlight, solarVector} from "./sunlight.mjs";
import {sketchFurniture} from "./sketch_furniture.mjs";
import path from "node:path";
import fs from "node:fs";
import { entryPoint, planSite, planFurniture, planTour } from "./site_plan.mjs";
import { planConcepts, personalize } from "./concepts.mjs";
import { siteFromBrief } from "./plot.mjs";
import { propose, checkLayout, components } from "./layout.mjs";
import { planSvgs, legendHtml } from "./plan_svg.mjs";
import { planServices } from "./services.mjs";
import { planExterior } from "./exterior.mjs";
import { estimateBudget, budgetCsv } from "./budget.mjs";

globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) { blob.arrayBuffer().then((b) => { this.result = b; this.onloadend?.(); }); }
  readAsDataURL(blob) { blob.arrayBuffer().then((b) => { this.result = `data:${blob.type || "application/octet-stream"};base64,${Buffer.from(b).toString("base64")}`; this.onloadend?.(); }); }
};

const args = process.argv.slice(2);
const FLAGS = new Set(["pool", "no-site", "no-furniture", "no-services", "no-exterior"]);
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const has = (name) => args.includes(`--${name}`);
const pos = [];
for (let i = 0; i < args.length; i++) { if (args[i].startsWith("--")) { if (!FLAGS.has(args[i].slice(2))) i++; } else pos.push(args[i]); }
const [input, output] = pos;
const vastu = opt("vastu-json", null) ? JSON.parse(fs.readFileSync(opt("vastu-json", null), "utf8")) : null;
const sketchPath = opt("sketch", null);
const sketch = sketchPath ? `data:image/${/\.png$/i.test(sketchPath) ? "png" : "jpeg"};base64,${fs.readFileSync(sketchPath).toString("base64")}` : null;
if (!input || !output) { console.error('usage: node build_viewer.mjs <model.json> <out.html> [--lat 28.6] [--city "Delhi"] [--title "..."] [--pool] [--no-site] [--no-furniture] [--trees N]'); process.exit(2); }

const model = JSON.parse(fs.readFileSync(input, "utf8"));
const { GLTFExporter, buildScene } = await import(new URL("./vendor/viewer_core.mjs", import.meta.url).href);

const building = buildScene(model);
const glb = await new Promise((res, rej) => new GLTFExporter().parse(building, res, rej, { binary: true }));
if (has("glb")) fs.writeFileSync(opt("glb"), Buffer.from(glb), {flag:"wx"});
const brief=has("brief-json")?JSON.parse(fs.readFileSync(opt("brief-json"),"utf8")):{};
const entry = entryPoint(model);
const services = has("no-services") ? null : planServices(model, { vastu, services: brief.services });
if (has("services-json") && services) fs.writeFileSync(opt("services-json"), JSON.stringify(services, null, 2), { flag: "wx" });
const exterior = has("no-exterior") ? null : planExterior(model);
const site = has("no-site") ? null : brief.site ? siteFromBrief(model,brief.site) : planSite(model, entry, { pool: has("pool"), trees: Number(opt("trees", 6)) });
const furniture = has("no-furniture") ? { items: [], notes: [] } : has("furniture-json")
  ? sketchFurniture(model, JSON.parse(fs.readFileSync(opt("furniture-json"), "utf8")))
  : planFurniture(model);
const exposure = sunlight(model, building, Number(opt("lat",20)), site?.pool);
const assumptions = [!has("lat") && "20° latitude assumed", (!model.north || model.north.source==="default") && "north assumed"].filter(Boolean).join(", ");
if(has("sun-json")) fs.writeFileSync(opt("sun-json"), JSON.stringify({latitude:Number(opt("lat",20)),north:model.north,assumptions,exposure},null,2),{flag:"wx"});
const tour = planTour(model, entry);
const defaults = planConcepts(model, furniture.items);
const choices=has("design-json")? JSON.parse(fs.readFileSync(opt("design-json"),"utf8")):null;
const design=choices?personalize(defaults,choices):defaults;

if(brief.clearance!=null && (!Number.isFinite(brief.clearance)||brief.clearance<600||brief.clearance>2000))throw Error("clearance must be 600–2000 mm");
const options=design.concepts.map((concept,i)=>{
 const choice=choices?.[i];
 const fixed=has("no-furniture")?[]:(has("furniture-json")?JSON.parse(fs.readFileSync(opt("furniture-json"),"utf8")):choice?.layout);
 const option=fixed!=null?{layout:fixed,notes:[]}:propose(model,i,{...brief,preferredSides:{...brief.preferredSides,...choice?.preferredSides}});
 const items=checkLayout(model,option.layout);
 const variant=planConcepts(model,items);
 const updated=choice?personalize(variant,[choice]).concepts[0]:variant.concepts[i];
 concept.rooms=updated.rooms;
 return option;
});
if(has("package-dir")){
 const dir=opt("package-dir");
 const write=(name,data)=>fs.writeFileSync(path.join(dir,name),typeof data==="string"?data:JSON.stringify(data,null,2),{flag:"wx"});
 options.forEach((option,i)=>{
  const items=checkLayout(model,option.layout);
  const c=design.concepts[i];
  write("layout-"+(i+1)+".json",option.layout);
  write("interior-"+(i+1)+".json",{concept:c,rooms:design.rooms,walls:model.walls,openings:model.openings,parts:components(items),notes:option.notes});
  planSvgs(model,items,{vastu}).forEach((level,k)=>write("plan-"+(i+1)+"-floor-"+(k+1)+".svg",level.svg));
 });
 const firstEst=estimateBudget(model,{layout:options[0]?.layout??[],concept:design.concepts[0]??null,services,tier:brief.budget?.tier??"standard",rates:brief.budget?.rates??{}});
 write("budget.json",firstEst);
 write("boq.csv",budgetCsv(firstEst));
}
const studioCode=["sunlight","sketch_furniture","layout","plan_svg","budget","studio_view"].map(name=>
 fs.readFileSync(new URL("./"+name+".mjs",import.meta.url),"utf8").replace(/^import .*;$/gm,"").replace(/^export /gm,"")).join("\n");

const plans = planSvgs(model, furniture.items, { vastu, services }).map((p) => ({ level: p.level, name: p.name, svg: p.svg }));
const cfg = {
  entry, site, services, exterior, legend: services && { elec: legendHtml("elec"), cool: legendHtml("cool"), water: legendHtml("water"), drain: legendHtml("drain") }, furniture: furniture.items, concepts: design.concepts, roomsGeo: design.rooms, plans, vastu, sketch, tour: tour.pts, floorY: (model.levels.find((l) => l.index === 0) ?? model.levels[0]).elevation / 1000,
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
${fs.readFileSync(new URL("./viewer.css",import.meta.url),"utf8")}
</style></head><body>
<div id="bar"><b>${cfg.title.replace(/</g, "&lt;")}</b>
<button id="fit">Reset</button><button id="plan2d">2D plan</button><button id="site">Site</button><button id="svcbtn">Services</button><button id="panel" aria-controls="side">Design</button>
<details id="more"><summary>More</summary><div id="actions">
<label style="font-size:12px;color:#4f5c55">View mode<select id="viewMode" aria-label="View mode"><option value="shaded">Shaded</option><option value="white">White model</option><option value="wire">Wireframe</option><option value="exploded">Exploded floors</option><option value="section">Section cut</option></select></label>
<div id="secWrap" hidden>Section <span id="secVal">2.2 m</span><input id="secSlider" type="range" min="0.4" max="8" step="0.1" value="2.2"></div>
<button id="play">Play</button><button id="cut" class="on">Roof cutaway</button><button id="walk">Walk</button><button id="tour">Tour</button><button id="furn" class="on">Furniture</button><button id="vbtn">Vastu</button><button id="xform">Transform</button><button id="rec">Record video</button><a id="dl" style="display:none" download="transformation.webm">Download video</a>
</div></details></div>
<div id="stage"></div>
<div id="side">
<details class="card" id="edit" hidden><summary>Refine layout</summary>
<select id="piece" aria-label="Furniture"></select>
<fieldset id="moves"><select id="step" aria-label="Move by"><option value="100">10 cm</option><option value="25">2.5 cm</option><option value="500">50 cm</option></select>
<button data-delta="-1,0" aria-label="Move left">←</button><button data-delta="0,1" aria-label="Move up">↑</button><button data-delta="0,-1" aria-label="Move down">↓</button><button data-delta="1,0" aria-label="Move right">→</button><button id="rotatePiece">Rotate</button></fieldset>
<div id="editNote" role="status"></div>
<button id="undoMove">Undo</button> <button id="restoreLayout">Reset</button>
<button id="saveLayout">Save layout</button> <button id="savePlan">Save SVG</button></details>
<details class="card" id="archEdit"><summary>Edit structure</summary>
<div class="ae-sec"><b>Room</b>
<select id="aeRoom" aria-label="Room"></select>
<div class="ae-row"><input id="aeRoomName" placeholder="Room name"><select id="aeRoomType" aria-label="Room type"><option value="living">living</option><option value="dining">dining</option><option value="bedroom">bedroom</option><option value="kitchen">kitchen</option><option value="study">study</option><option value="puja">puja</option><option value="bath">bath</option><option value="toilet">toilet</option><option value="wc">wc</option><option value="store">store</option><option value="utility">utility</option><option value="passage">passage</option></select></div>
<button id="aeApplyRoom" type="button">Apply room</button></div>
<div class="ae-sec"><b>Wall</b>
<select id="aeWall" aria-label="Wall"></select>
<div class="ae-row"><input id="aeWStart" aria-label="Wall start mm" placeholder="x1,y1"><input id="aeWEnd" aria-label="Wall end mm" placeholder="x2,y2"><input id="aeWThick" type="number" min="50" max="600" aria-label="Thickness mm" placeholder="mm"></div>
<div class="ae-row"><button id="aeApplyWall" type="button">Apply wall</button><button id="aeAddWall" type="button">Add wall</button></div></div>
<div class="ae-sec"><b>Door / Window</b>
<select id="aeOpening" aria-label="Opening"></select>
<div class="ae-row"><select id="aeOpKind" aria-label="Opening kind"><option value="door">door</option><option value="window">window</option><option value="french_door">french_door</option><option value="sliding_door">sliding_door</option><option value="ventilator">ventilator</option></select><input id="aeOpOff" type="number" min="0" aria-label="Offset mm" placeholder="offset"><input id="aeOpWid" type="number" min="300" max="4000" aria-label="Width mm" placeholder="width"></div>
<div class="ae-row"><button id="aeApplyOp" type="button">Apply</button><button id="aeAddOp" type="button">Add</button><button id="aeDelOp" type="button">Remove</button></div></div>
<div id="aeNote" role="status"></div>
<button id="saveModel" type="button">Save model.json</button></details><div id="sun" class="card"><div id="clock">12:00</div><input id="time" type="range" min="6" max="21" step="0.25" value="12">
<div style="margin-top:6px"><button id="summer" class="on">Summer</button> <button id="winter">Winter</button></div>
<div id="sunInfo" style="margin-top:6px;color:#555"></div>
<details id="exposure"><summary style="cursor:pointer;margin-top:8px">Direct sun hours</summary>
<div id="hours"></div><small>Average over each floor or pool surface, sampled every 10 minutes in solar time. Clear sky, building shadows only. Excludes neighbours, trees and furnishings.</small></details></div>
<div id="concept" class="card"><div id="conBtns"></div><div id="conInfo" style="margin-top:6px"></div></div>
<div id="budget" class="card"></div>
<div id="vastu" class="card" style="display:none"></div>
<div id="svc" class="card" style="display:none"></div>
<div id="roomInfo" class="card" style="display:none"></div></div>
<div id="plan" class="card"><div id="planTabs"></div><div id="planTools"><button id="measureBtn" type="button">Measure</button><span id="measureOut"></span></div><div id="planSvg"></div></div>
<div id="ov"><img id="ovImg" alt="original layout"></div><div id="cap"></div>
<div id="hint">Click to look · arrows move · Esc exits</div>
<script type="module">
${fs.readFileSync(new URL("./vendor/browser.js",import.meta.url),"utf8").replaceAll(/<\/script/gi,"<\\/script")}
const { OrbitControls, GLTFLoader } = THREE;
const CFG = ${JSON.stringify({ model, options, exposure, assumptions, budgetTier: brief.budget?.tier ?? "standard", budgetRates: brief.budget?.rates ?? {}, sketchReview: has("review-json") ? JSON.parse(fs.readFileSync(opt("review-json"),"utf8")) : undefined, reviewPoints: has("pitch") ? brief.reviewPoints : undefined, lat: cfg.lat, city: cfg.city, north: cfg.north, entry: cfg.entry, doorIds: cfg.doorIds, windowIds: cfg.windowIds, site: cfg.site, furniture: cfg.furniture, tour: cfg.tour, floorY: cfg.floorY, concepts: cfg.concepts, roomsGeo: cfg.roomsGeo, plans: cfg.plans, vastu: cfg.vastu, services: cfg.services, exterior: cfg.exterior, legend: cfg.legend, sketch: cfg.sketch }).replaceAll("<", "\\u003c")};
const GLB = "${cfg.glb}";
const $ = (id) => document.getElementById(id);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(Math.max(devicePixelRatio,innerWidth<800?1.75:1),2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.04;
$("stage").appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xeeeae2);
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.05, 500);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
scene.add(new THREE.HemisphereLight(0xffffff, 0xb8b09a, 1.48));
const sun = new THREE.DirectionalLight(0xfffaf1, 2.4);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.00015; sun.shadow.normalBias=.012;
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
const lawn = new THREE.Mesh(new THREE.PlaneGeometry(span * 100, span * 100), new THREE.MeshStandardMaterial({color:0xe6e4de,roughness:1}));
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
  slab(S.plot, 0, 0.01, 0xa3b58c);
  if (S.drive) slab(S.drive, 0, 0.025, 0xb9b4a8);
  if (S.patio) slab(S.patio, 0, 0.04, 0xc9b99a);
  if (S.pool) { const r = S.pool, e = 0.3; slab({ x0: r.x0 - e, x1: r.x1 + e, z0: r.z0 - e, z1: r.z1 + e }, 0, 0.1, 0xe8e2d4); slab(r, 0, 0.105, 0x3aa6c9, siteGroup, mat(0x3aa6c9, 0.1, { metalness: 0.2 })); }
  for (const f of S.fence) {
    const dx = f.x1 - f.x0, dz = f.z1 - f.z0, len = Math.hypot(dx, dz);
    const b = new THREE.Mesh(new THREE.BoxGeometry(len, 1.0, 0.04), mat(0xf7f6f2));
    b.position.set((f.x0 + f.x1) / 2, gy + 0.65, (f.z0 + f.z1) / 2); b.rotation.y = -Math.atan2(dz, dx); b.castShadow = b.receiveShadow = true; siteGroup.add(b); solid.push(b);
    const n = Math.max(1, Math.ceil(len / 2.2));
    for (let k = 0; k <= n; k++) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.25, 0.1), mat(0xffffff)); p.position.set(f.x0 + (dx * k) / n, gy + 0.62, f.z0 + (dz * k) / n); p.castShadow = true; siteGroup.add(p); }
  }
  S.trees.forEach((t, i) => {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, t.h * 0.45, 8), mat(0x6b4f33)); trunk.position.set(t.x, gy + t.h * 0.225, t.z);
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(t.r, 2), mat(i % 2 ? 0x76936a : 0x527958, 1)); crown.position.set(t.x, gy + t.h * 0.45 + t.r * 0.7, t.z); crown.scale.y = 0.85;
    trunk.castShadow = crown.castShadow = true; siteGroup.add(trunk, crown);
  });
  const px = Math.max(Math.abs(S.plot.x0 - mid.x), Math.abs(S.plot.x1 - mid.x)), pz = Math.max(Math.abs(S.plot.z0 - mid.z), Math.abs(S.plot.z1 - mid.z));
  reach = Math.max(span, Math.hypot(px, pz));
}
const furnMeshes = [], staticSolids=[];
function resetStaticSolids() {
  staticSolids.length = 0;
  for (const o of solid) staticSolids.push(o);
}
resetStaticSolids();
function furnMat(f) {
  if (["sofa", "chair", "linen"].includes(f.kind)) return new THREE.MeshStandardMaterial({ color: f.color, roughness: 0.9, metalness: 0.02 });
  if (f.kind === "counter") return new THREE.MeshStandardMaterial({ color: f.color, roughness: 0.28, metalness: 0.08 });
  if (f.kind === "tv") return new THREE.MeshStandardMaterial({ color: f.color, roughness: 0.18, metalness: 0.35 });
  return new THREE.MeshStandardMaterial({ color: f.color, roughness: 0.48, metalness: 0.04 });
}
function mountFurniture(parts) {
 for(const {o} of furnMeshes){o.geometry.dispose();o.material.dispose();}
 furnGroup.clear();solid.length=0;for(const s of staticSolids)solid.push(s);furnMeshes.length=0;
 $("furn").style.display=parts.length?"":"none";
 for (const f of parts) {
  const o = slab({ x0: f.x0, x1: f.x1, z0: f.z0, z1: f.z1 }, f.y0 - gy, f.h, f.color, furnGroup, furnMat(f));
  if (["linen","sofa","chair"].includes(f.kind)) {
    const w=f.x1-f.x0, d=f.z1-f.z0, h=f.h;
    const radius=Math.min(.075, Math.min(w,d,h)*.35);
    const g=new THREE.BoxGeometry(w,h,d,8,8,8), pos=g.attributes.position;
    const limit=new THREE.Vector3(w/2-radius,h/2-radius,d/2-radius);
    const lower=limit.clone().negate();
    for(let i=0;i<pos.count;i++){
      const p=new THREE.Vector3().fromBufferAttribute(pos,i), q=p.clone().clamp(lower,limit);
      const normal=p.sub(q).normalize();
      q.addScaledVector(normal,radius);
      pos.setXYZ(i,q.x,q.y,q.z);
      g.attributes.normal.setXYZ(i,normal.x,normal.y,normal.z);
    }
    o.geometry.dispose();o.geometry=g;
  }
  if (f.h > 0.3 || f.index!=null) solid.push(o);
  furnMeshes.push({ o, f, base: o.position.y - f.h / 2 });
}
}
$("furn").onclick = () => { const on = $("furn").classList.toggle("on"); furnGroup.visible = on; if(conIdx>=0)applyConcept(conIdx); };
if (!CFG.furniture.length) $("furn").style.display = "none";
sun.shadow.camera.left = sun.shadow.camera.bottom = -reach; sun.shadow.camera.right = sun.shadow.camera.top = reach;
sun.shadow.camera.far = reach * 6; sun.shadow.camera.updateProjectionMatrix();

// ---- Rooms: pick slabs (floor tint per concept), concepts, 2D plan <-> 3D link, Vastu panel.
const escapeHtml = (value) => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const roomGeo = new Map(CFG.roomsGeo.map((r) => [r.id, r]));
const roomSlabs = new Map(), conGroup = new THREE.Group(), lightGroup = new THREE.Group(); scene.add(conGroup, lightGroup);
for (const r of CFG.roomsGeo) {
  const g = new THREE.ShapeGeometry(new THREE.Shape(r.poly.map((p) => new THREE.Vector2(p[0], p[1])))); g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  m.position.y = r.y + 0.004; m.receiveShadow = true; m.userData.roomId = r.id; scene.add(m); roomSlabs.set(r.id, m);
}
const hl = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0x568e72, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide })); hl.visible = false; scene.add(hl);
const WOODS = [0x8b6b4a, 0xa77b50];
function furnColour(it, c) {
  const k = it.kind, o = it.color;
  if (k === "sofa") return c.furn.sofa; if (k === "wardrobe") return c.furn.wardrobe; if (k === "chair") return c.furn.chair;
  if (k === "counter") return c.furn.counter;
  if (["table", "desk", "bed"].includes(k) && WOODS.includes(o)) return c.furn.wood;
  return o;
}
let conIdx = -1, conFade = 1, selectedRoom = null, planLevel=0;
${fs.readFileSync(new URL("./finishes.js",import.meta.url),"utf8")}
let footprints=[];
const originalPlans=CFG.plans;
const studio=(()=>{
${studioCode}
return {
 ...editor({model:CFG.model,options:CFG.options,report:CFG.vastu,services:CFG.services,$,blocked:()=>!!(xf||intro||tour||walking),refresh:applyConcept,
  draw(parts,plans,items){footprints=items;mountFurniture(parts);CFG.plans=plans;}}),
 budget: { estimateBudget, budgetCsv, formatINR },
 checkLayout,
};
})();
${fs.readFileSync(new URL("./workspace_tools.js",import.meta.url),"utf8")}
const wsTools = initWorkspaceTools(studio.budget);
function applyConcept(i, fade = 1) {
  studio.show(i);
  if(i<0){mountFurniture(CFG.furniture);CFG.plans=originalPlans;}
  if($("plan").style.display==="block")showPlan();
  conIdx = i; conFade = fade; const c = CFG.concepts[i];
  for (const mesh of conGroup.children) { mesh.geometry.dispose(); mesh.material.dispose(); }
  conGroup.clear(); lightGroup.clear(); conGroup.visible = fade >= 0.99;
  for (const r of CFG.roomsGeo) {
    const m = roomSlabs.get(r.id), d = c?.rooms.find((x) => x.room === r.id);
    floorFinish(m,r,d?.floor,$("furn").classList.contains("on")?footprints:[]);
    m.material.opacity = d ? fade : 0; if (d) m.material.color.setHex(d.floor.color);
    if (d?.accent) { const a = d.accent; const o = new THREE.Mesh(new THREE.BoxGeometry(a.x1 - a.x0, a.h, a.z1 - a.z0), new THREE.MeshStandardMaterial({ color: a.color, roughness: 0.9 })); o.position.set((a.x0 + a.x1) / 2, a.y0 + a.h / 2, (a.z0 + a.z1) / 2); o.receiveShadow = true; conGroup.add(o); }
    if (d && lightGroup.children.length < 12) { const L = new THREE.PointLight(d.light.color, d.light.intensity * 0.16 * fade, 7, 2); L.userData.strength = d.light.intensity * 0.16; L.position.set(d.light.x, d.light.y, d.light.z); lightGroup.add(L); }
  }
  for (const { o, f } of furnMeshes) o.material.color.setHex(c ? furnColour(f, c) : f.color);
  document.querySelectorAll("#conBtns button").forEach((b, k) => b.classList.toggle("on", k - 1 === i));
  const dots = (c?.palette ?? []).map((h) => '<span class="sw" style="background:' + h + '"></span>').join("");
  $("conInfo").innerHTML = c ? "<b>" + escapeHtml(c.name) + "</b> " + dots + '<div style="color:#555;margin-top:3px">' + escapeHtml(c.blurb) + "</div>" + c.rooms.map((r) => '<div class="rl"><b>' + escapeHtml(r.name) + "</b>" + escapeHtml(r.text) + "</div>").join("") : '<span style="color:#555">Original: plain floors and walls. Pick a concept to compare designs.</span>';
  if (selectedRoom) updateRoomInfo(selectedRoom);
  wsTools.onConcept();
}
$("conBtns").innerHTML = ["Original", ...CFG.concepts.map((c) => c.name)].map((n) => "<button>" + escapeHtml(n) + "</button>").join(" ");
document.querySelectorAll("#conBtns button").forEach((b, k) => (b.onclick = () => {
 if(xf || walking || intro || tour)return;
 applyConcept(k - 1);
}));
applyConcept(CFG.concepts.length ? 0 : -1);

// 2D plan: one SVG per level, click a room to find it in 3D (and click a floor in 3D to find it in the plan).

function showPlan() {
  $("planTabs").innerHTML = CFG.plans.length > 1 ? CFG.plans.map((p, k) => '<button data-k="' + k + '"' + (k === planLevel ? ' class="on"' : "") + ">" + escapeHtml(p.name) + "</button>").join(" ") : "";
  $("planSvg").innerHTML = CFG.plans[planLevel].svg;
  $("planSvg").querySelectorAll(".furn").forEach(el=>el.onclick=()=>{
   selectRoom(el.dataset.owner,true);
   if(conIdx>=0){panel(true);studio.pick(Number(el.dataset.item));}
  });
  $("planSvg").querySelectorAll(".room").forEach((p) => p.classList.toggle("sel", p.dataset.room === selectedRoom?.id));
  $("planTabs").querySelectorAll("button").forEach((b) => (b.onclick = () => { planLevel = Number(b.dataset.k); showPlan(); }));
  $("planSvg").querySelectorAll(".room").forEach((p) => (p.onclick = () => selectRoom(p.dataset.room, true)));
  wsTools.onPlanRender();
}
$("plan2d").onclick = () => { const on = $("plan").style.display !== "block"; $("plan").style.display = on ? "block" : "none"; $("plan2d").classList.toggle("on", on); document.body.classList.toggle("planning",on); if (on) {showPlan();if(compact.matches)panel(false);} resizeView(); };
function selectRoom(id, fly) {
  const r = roomGeo.get(id); if (!r) return;
  const g = new THREE.ShapeGeometry(new THREE.Shape(r.poly.map((p) => new THREE.Vector2(p[0], p[1])))); g.rotateX(-Math.PI / 2);
  hl.geometry.dispose(); hl.geometry = g; hl.position.y = r.y + 0.012; hl.visible = true;
  document.querySelectorAll("#planSvg .room").forEach((p) => p.classList.toggle("sel", p.dataset.room === id));
  selectedRoom = r;
  const levelIndex = CFG.plans.findIndex((p) => p.level === r.level);
  if (levelIndex >= 0 && levelIndex !== planLevel) { planLevel = levelIndex; showPlan(); }
  updateRoomInfo(r);
  $("side").scrollTop = 0;
  if (fly && !tour && !walking && !xf) { const xs = r.poly.map((p) => p[0]), zs = r.poly.map((p) => -p[1]); const nt = new THREE.Vector3((Math.min(...xs) + Math.max(...xs)) / 2, r.y, (Math.min(...zs) + Math.max(...zs)) / 2);
    if (!$("cut").classList.contains("on")) $("cut").click();
    const radius = Math.max((Math.max(...xs) - Math.min(...xs)) / camera.aspect, Math.max(...zs) - Math.min(...zs));
    camera.position.set(nt.x, nt.y + Math.max(r.ceil + 1, radius * 1.75), nt.z + 0.6);
    orbit.target.copy(nt); orbit.update();
  }
}
function updateRoomInfo(r) {
  const id = r.id;
  const c = CFG.concepts[conIdx]?.rooms.find((x) => x.room === id), v = CFG.vastu?.rooms.find((x) => x.room === id);
  $("roomInfo").style.display = "block";
  $("roomInfo").innerHTML = "<b>" + escapeHtml(r.name) + "</b>" + (c ? '<div class="rl">' + escapeHtml(c.text) + "</div>" : "") + (v && v.verdict !== "unknown" ? '<div class="rl ' + v.verdict + '">Vastu' + (CFG.vastu.north_known ? '' : ' (assumed north)') + ': ' + v.zone + " zone, " + v.verdict + (v.advice ? ". " + escapeHtml(v.advice) : "") + "</div>" : "");
}
let down = null;
renderer.domElement.addEventListener("pointerdown", (e) => (down = [e.clientX, e.clientY]));
renderer.domElement.addEventListener("pointerup", (e) => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4 || walking || tour || xf || intro) return;
  const bounds=renderer.domElement.getBoundingClientRect();
  const rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2((e.clientX-bounds.left)/bounds.width*2-1,1-(e.clientY-bounds.top)/bounds.height*2),camera);
  const walls = rc.intersectObjects(solid, false)[0], hit = rc.intersectObjects([...roomSlabs.values()], false)[0];
  if (hit && (!walls || hit.distance < walls.distance)) selectRoom(hit.object.userData.roomId, false);
});
const V = CFG.vastu;
if (V) {
  $("vastu").innerHTML = "<b>Vastu-friendly review</b>" + '<div style="color:#555;margin:3px 0">North ' + Math.round(V.north_angle) + "° " + (V.north_known ? "(given)" : "(ASSUMED: confirm it)") + "; entrance faces " + (V.entrance_facing ?? "?") + ' <span class="' + V.entrance_verdict + '">' + V.entrance_verdict + "</span></div>" +
    V.rooms.filter((r) => r.verdict !== "unknown").map((r) => '<div class="rl ' + r.verdict + '"><b>' + escapeHtml(r.name) + " · " + r.zone + " · " + r.verdict + "</b>" + (r.advice ? '<span style="color:#333">' + escapeHtml(r.advice) + "</span>" : "") + "</div>").join("") +
    [...V.suggestions, ...V.notes].map((t) => '<div class="rl" style="color:#555">' + escapeHtml(t) + "</div>").join("");
  $("vbtn").onclick = () => { const on = $("vastu").style.display !== "block"; $("vastu").style.display = on ? "block" : "none"; $("vbtn").classList.toggle("on", on); if (on) {panel(true);$("vastu").scrollIntoView({ block: "nearest" });} };
} else $("vbtn").style.display = "none";

// Exterior kit: pitched roofs, pillars, canopies, steps, ramps, railings, coping. Planned in exterior.mjs, drawn here.
const EX = CFG.exterior;
if (EX) {
  const X = new THREE.Group(); X.name = "exterior"; scene.add(X);
  const em = (c, r) => new THREE.MeshStandardMaterial({ color: c, roughness: r ?? 0.85, side: THREE.DoubleSide });
  const E = { plaster: em(0xf1ece0), trim: em(0xe3dccb), roof: em(0xa65a3c, 0.9), metal: em(0x6f7a80, 0.5), rail: em(0x2c3236, 0.5), glass: new THREE.MeshStandardMaterial({ color: 0xbfe3f0, transparent: true, opacity: 0.35, roughness: 0.1 }), conc: em(0xbdb8ac, 0.95) };
  const add = (g, m, x, y, z, ry, parent, extra) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); if (ry) o.rotation.y = ry; o.castShadow = true; o.receiveShadow = true; (parent || X).add(o); if (extra) extra(o); return o; };
  const bx = (w, h, d, m, x, y, z, ry, parent) => add(new THREE.BoxGeometry(w, h, d), m, x, y, z, ry, parent);
  const P = (x, y) => [x / 1000, -y / 1000];
  for (const c of EX.coping) { const a = P(c.a[0], c.a[1]), b = P(c.b[0], c.b[1]); const cp = bx(Math.hypot(b[0] - a[0], b[1] - a[1]) + 0.1, 0.06, 0.3, E.trim, (a[0] + b[0]) / 2, c.y / 1000 + 0.03, (a[1] + b[1]) / 2, Math.atan2(c.b[1] - c.a[1], c.b[0] - c.a[0])); cutters.push(cp); }
  for (const c of EX.columns) {
    const [x, z] = P(c.x, c.y), h = (c.y1 - c.y0) / 1000, w = c.w / 1000, d = c.d / 1000;
    bx(w, h, d, E.plaster, x, c.y0 / 1000 + h / 2, z, -c.rot);
    if (c.pillar) { bx(w + 0.08, 0.2, d + 0.08, E.trim, x, c.y0 / 1000 + 0.1, z); bx(w + 0.08, 0.12, d + 0.08, E.trim, x, c.y1 / 1000 - 0.06, z); }
  }
  for (const s of EX.canopies) {
    const w = (s.x1 - s.x0) / 1000, d = (s.y1 - s.y0) / 1000, cx = (s.x0 + s.x1) / 2000, cz = -(s.y0 + s.y1) / 2000;
    const cover = bx(w, s.t / 1000, d, s.floor ? E.conc : E.plaster, cx, s.y / 1000 + (s.floor ? -s.t / 2000 : s.t / 2000), cz);
    if (!s.floor) {
      const trim = bx(w + 0.04, 0.12, d + 0.04, E.trim, cx, s.y / 1000 + s.t / 1000 + 0.04, cz);
      if ($("mast")) cutters.push(cover, trim);
    }
  }
  for (const s of EX.steps) { const [x, z] = P(s.cx, s.cy); bx(s.w / 1000, s.h / 1000, s.d / 1000, E.conc, x, s.h / 2000, z, s.ang); }
  for (const r of EX.ramps) {
    const g = new THREE.Group(), [x, z] = P(r.cx, r.cy), len = Math.hypot(r.run, r.rise) / 1000, sl = Math.atan2(r.rise, r.run);
    g.position.set(x, r.rise / 2000 - 0.05, z); g.rotation.y = Math.atan2(r.ny, r.nx); X.add(g);
    const m = bx(len, 0.1, r.w / 1000, E.conc, 0, 0, 0, 0, g); m.rotation.z = -sl;
  }
  for (const r of EX.railings) {
    const a = P(r.a[0], r.a[1]), b = P(r.b[0], r.b[1]), len = Math.hypot(b[0] - a[0], b[1] - a[1]), ry = Math.atan2(r.b[1] - r.a[1], r.b[0] - r.a[0]), y0 = r.y / 1000, h = r.h / 1000;
    const cx = (a[0] + b[0]) / 2, cz = (a[1] + b[1]) / 2, ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
    bx(len, 0.05, 0.06, E.rail, cx, y0 + h, cz, ry);
    if (r.style === "glass") bx(len, h - 0.1, 0.02, E.glass, cx, y0 + h / 2, cz, ry);
    else { bx(len, 0.03, 0.03, E.rail, cx, y0 + h * 0.5, cz, ry); const n = Math.max(1, Math.round(len / 1.1)); for (let i = 0; i <= n; i++) { const t = (i / n) * len - len / 2; bx(0.04, h, 0.04, E.rail, cx + ux * t, y0 + h / 2, cz + uz * t); } }
  }
  for (const p of EX.projections) { const [x, z] = P(p.cx, p.cy); bx(p.w / 1000, p.t / 1000, p.d / 1000, E.plaster, x, (p.y0 + p.t / 2) / 1000, z, p.ang); }
  // Pitched roofs from flat-shaded triangles. Hip and gable ridge along the longer side unless the model says otherwise.
  for (const r of EX.roofs) {
    const o = r.overhang, x0 = (r.x0 - o) / 1000, x1 = (r.x1 + o) / 1000, y0 = (r.y0 - o) / 1000, y1 = (r.y1 + o) / 1000, base = r.baseY / 1000, t = Math.tan((r.pitch * Math.PI) / 180);
    const alongX = r.ridge === "x", span = alongX ? y1 - y0 : x1 - x0, half = span / 2, rise = r.kind === "shed" ? span * t : half * t;
    const pos = [], tri = (a, b, c) => pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    const wall = [], wtri = (a, b, c) => wall.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    // local frame: u along the ridge, v across it; plan y maps to three -z
    const U0 = alongX ? x0 : y0, U1 = alongX ? x1 : y1, V0 = alongX ? y0 : x0, V1 = alongX ? y1 : x1, Vm = (V0 + V1) / 2;
    const pt = (u, v, h) => (alongX ? [u, base + h, -v] : [v, base + h, -u]);
    if (r.kind === "shed") { tri(pt(U0, V0, 0), pt(U1, V0, 0), pt(U1, V1, rise)); tri(pt(U0, V0, 0), pt(U1, V1, rise), pt(U0, V1, rise)); wtri(pt(U0, V0, 0), pt(U0, V1, 0), pt(U0, V1, rise)); wtri(pt(U1, V0, 0), pt(U1, V1, 0), pt(U1, V1, rise)); }
    else if (r.kind === "gable") {
      tri(pt(U0, V0, 0), pt(U1, V0, 0), pt(U1, Vm, rise)); tri(pt(U0, V0, 0), pt(U1, Vm, rise), pt(U0, Vm, rise));
      tri(pt(U0, V1, 0), pt(U1, V1, 0), pt(U1, Vm, rise)); tri(pt(U0, V1, 0), pt(U1, Vm, rise), pt(U0, Vm, rise));
      wtri(pt(U0, V0, 0), pt(U0, V1, 0), pt(U0, Vm, rise)); wtri(pt(U1, V0, 0), pt(U1, V1, 0), pt(U1, Vm, rise));
    } else {
      const ru0 = Math.min(U0 + half, (U0 + U1) / 2), ru1 = Math.max(U1 - half, (U0 + U1) / 2), rh = Math.min(rise, ((U1 - U0) / 2) * t);
      const hh = (U1 - U0) / 2 < half ? rh : rise;
      tri(pt(U0, V0, 0), pt(U1, V0, 0), pt(ru1, Vm, hh)); tri(pt(U0, V0, 0), pt(ru1, Vm, hh), pt(ru0, Vm, hh));
      tri(pt(U0, V1, 0), pt(U1, V1, 0), pt(ru1, Vm, hh)); tri(pt(U0, V1, 0), pt(ru1, Vm, hh), pt(ru0, Vm, hh));
      tri(pt(U0, V0, 0), pt(U0, V1, 0), pt(ru0, Vm, hh)); tri(pt(U1, V0, 0), pt(U1, V1, 0), pt(ru1, Vm, hh));
    }
    const mk = (arr, m) => { if (!arr.length) return; const pts = []; for (let i = 0; i < arr.length; i += 3) pts.push(new THREE.Vector3(arr[i], arr[i + 1], arr[i + 2])); const g = new THREE.BufferGeometry().setFromPoints(pts); g.computeVertexNormals(); add(g, m, 0, 0, 0, 0, X, (q) => { q.receiveShadow = false; cutters.push(q); }); };
    mk(pos, /metal|sheet|zinc|steel/i.test(r.cover) ? E.metal : E.roof); mk(wall, E.plaster);
  }
  for (const id of EX.hideParapet) house.traverse((o) => { if (o.isMesh && o.userData.elementId === id && o.userData.elementType === "parapet") o.visible = false; });
}

// Services: three layers (electrical, cooling, water and drains). Plan layer + 3D markers + a plain-language card, all from CFG.services.
const SV = CFG.services, svcGroups = { elec: new THREE.Group(), cool: new THREE.Group(), water: new THREE.Group(), drain: new THREE.Group() };
Object.values(svcGroups).forEach((g) => { g.visible = false; scene.add(g); });
if (SV) {
  const lvl = new Map(CFG.model.levels.map((l) => [l.id, l])), top = CFG.model.levels.reduce((a, l) => (l.index > a.index ? l : a));
  const roofY = (top.elevation + top.floorToFloor) / 1000 + 0.15;
  const M = { yellow: mat(0xf2c200, 0.5, { emissive: 0x8a6a00 }), white: mat(0xf4f8fb, 0.6), blue: mat(0x1f6fa5, 0.5), brown: mat(0x6b4a2b), red: mat(0xb3261e), green: mat(0x2f7d32), tank: mat(0x2b5c8a, 0.4), cyan: mat(0x00b7ff, 0.3, { emissive: 0x007aa8 }), grey: mat(0x8a8f96), teal: mat(0x0f766e), ac: mat(0x3d9be0, 0.4, { emissive: 0x0a3a60 }) };
  const BOTH = new Set(["wc", "shower", "tap", "sink", "basin"]);
  const GROUP = { light: "elec", socket6: "elec", socket16: "elec", switchboard: "elec", db: "elec", exhaust: "elec", ev: "elec", bell: "elec", fan: "cool", ac: "cool", ac_out: "cool", cooler: "cool" };
  let G = svcGroups.water;
  const put = (g, m, x, y, z, ry) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); if (ry) o.rotation.y = ry; o.castShadow = true; G.add(o); return o; };
  const box = (w, h, d, m, x, y, z, ry) => put(new THREE.BoxGeometry(w, h, d), m, x, y, z, ry), cyl = (r, h, m, x, y, z) => put(new THREE.CylinderGeometry(r, r, h, 20), m, x, y, z);
  // Runs follow the planned routes: cables on the ceiling (sockets low), water pipes low on the wall, AC pipes high, drains under the floor.
  // Short vertical legs join each run to its fixtures and the roof tank pipe drops down its shaft.
  const RUN = { wire: ["elec", 0xf2a900, 0.07], supply: ["water", 0x1f6fa5, 0.09], riser: ["water", 0x1f6fa5, 0.11], pipe: ["cool", 0x3d9be0, 0.09], duct: ["cool", 0x94a3b8, 0.15], drain: ["drain", 0x7a4b2a, 0.13] };
  const seg = (g, m, a, b, y, w) => { const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz); if (len < 0.02) return; const o = new THREE.Mesh(new THREE.BoxGeometry(len + w, w, w), m); o.position.set((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2); o.rotation.y = -Math.atan2(dz, dx); g.add(o); };
  const leg = (g, m, p, y0, y1, w) => { if (Math.abs(y1 - y0) < 0.02) return; const o = new THREE.Mesh(new THREE.BoxGeometry(w, Math.abs(y1 - y0), w), m); o.position.set(p[0], (y0 + y1) / 2, p[1]); g.add(o); };
  for (const r of SV.runs) {
    const spec = RUN[r.kind]; if (!spec) continue; const l = lvl.get(r.level) || top, fy = l.elevation / 1000, ceil = fy + l.floorToFloor / 1000 - 0.25;
    const y = r.kind === "wire" ? (r.sub === "sock" ? fy + 0.3 : ceil) : r.kind === "supply" ? fy + 0.35 : r.kind === "pipe" ? fy + 2.55 : r.kind === "duct" ? ceil - 0.06 : r.kind === "riser" ? roofY - 0.1 : fy + 0.05;
    const m = mat(spec[1], 0.5, r.kind === "wire" ? { emissive: 0x7a5200 } : undefined), w = r.sub === "lf" || r.sub === "sock" ? spec[2] * 0.7 : spec[2], g = svcGroups[spec[0]];
    const pts = r.path.map((p) => [p[0] / 1000, -p[1] / 1000]);
    if (r.sub === "rise") { const up = lvl.get(r.toLevel); if (up) leg(g, m, pts[0], ceil, up.elevation / 1000 + up.floorToFloor / 1000 - 0.25, w * 1.3); continue; }
    for (let i = 0; i + 1 < pts.length; i++) seg(g, m, pts[i], pts[i + 1], y, w);
    const e = pts[pts.length - 1], s0 = pts[0];
    if (r.kind === "wire" && r.sub === "trunk") leg(g, m, s0, fy + 1.2, ceil, w), leg(g, m, e, fy + 1.2, ceil, w);
    else if (r.kind === "wire" && r.sub === "lf") leg(g, m, s0, fy + 1.2, ceil, w);
    else if (r.kind === "wire") leg(g, m, s0, fy + 0.3, fy + 1.2, w);
    else if (r.kind === "supply") { leg(g, m, e, fy + 0.35, fy + 0.9, w); leg(g, m, s0, fy + 0.35, roofY - 0.1, w); }
    else if (r.kind === "riser") leg(g, m, e, fy + 0.35, roofY - 0.1, w);
  }
  for (const it of SV.items) {
    for (const gk of (BOTH.has(it.kind) ? ["water", "drain"] : [it.kind === "stack" || it.kind === "chamber" ? "drain" : GROUP[it.kind] ?? "water"])) {
    G = svcGroups[gk];
    const l = lvl.get(it.level), fy = l.elevation / 1000, ch = l.floorToFloor / 1000 - 0.15, x = it.x / 1000, z = -it.y / 1000, ry = it.n ? Math.atan2(it.n[0], -it.n[1]) : 0;
    if (it.kind === "light") cyl(0.14, 0.04, M.yellow, x, fy + ch - 0.02, z);
    else if (it.kind === "fan") { cyl(0.06, 0.16, M.grey, x, fy + ch - 0.1, z); for (let k = 0; k < 3; k++) box(1.2, 0.03, 0.16, M.white, x, fy + ch - 0.2, z, (k * Math.PI) / 3); }
    else if (it.kind === "switchboard") box(0.14, 0.16, 0.04, M.green, x, fy + 1.2, z);
    else if (it.kind === "socket6") box(0.1, 0.1, 0.04, M.green, x, fy + 0.4, z);
    else if (it.kind === "socket16") box(0.13, 0.13, 0.04, M.red, x, fy + 1.1, z);
    else if (it.kind === "ac") box(1.0, 0.32, 0.25, M.ac, x, fy + 2.3, z, ry);
    else if (it.kind === "ac_out") box(0.85, 0.6, 0.35, M.grey, x, fy + 0.9, z, ry);
    else if (it.kind === "cooler") box(0.65, 0.95, 0.5, M.teal, x, fy + 0.48, z, ry);
    else if (it.kind === "geyser") cyl(0.2, 0.5, M.white, x, fy + 1.9, z);
    else if (it.kind === "exhaust") box(0.3, 0.3, 0.08, M.grey, x, fy + 2.2, z);
    else if (it.kind === "wc") box(0.42, 0.42, 0.58, M.white, x, fy + 0.21, z);
    else if (it.kind === "shower") { cyl(0.025, 1.0, M.grey, x, fy + 1.5, z); cyl(0.11, 0.04, M.grey, x, fy + 2.0, z); }
    else if (["tap", "sink", "ro", "basin"].includes(it.kind)) { box(0.55, 0.1, 0.42, M.white, x, fy + 0.8, z, ry); cyl(0.04, 0.8, M.grey, x, fy + 0.4, z); cyl(0.03, 0.22, M.grey, x, fy + 0.97, z); put(new THREE.IcosahedronGeometry(0.17, 1), M.cyan, x, fy + 1.2, z); }
    else if (it.kind === "stack") cyl(0.09, roofY + 0.4 - fy, M.brown, x, (fy + roofY + 0.4) / 2, z);
    else if (it.kind === "chamber") box(0.7, 0.06, 0.7, M.brown, x, 0.04, z);
    else if (it.kind === "sump") box(0.9, 0.06, 0.7, M.tank, x, 0.04, z);
    else if (it.kind === "db") box(0.4, 0.55, 0.14, M.red, x, fy + 1.5, z);
    else if (it.kind === "tank") { const r = Math.sqrt(it.litres / 1000 / (Math.PI * 1.1)); cyl(r, 1.1, M.tank, x, roofY + 1.75, z); box(2 * r + 0.2, 0.1, 2 * r + 0.2, M.grey, x, roofY + 1.15, z); for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) box(0.1, 1.1, 0.1, M.grey, x + a * r * 0.8, roofY + 0.6, z + b * r * 0.8); }
    }
  }
  const T = SV.totals, W = SV.water, E = SV.electrical, P = (h) => "<p>" + h + "</p>", li = (a) => "<ul>" + a.map((t) => "<li>" + t + "</li>").join("") + "</ul>";
  const roomName = (id) => escapeHtml(CFG.model.rooms.find((r) => r.id === id)?.name ?? id);
  const plain = {
    elec: P("Power reaches every room from one <b>distribution board (DB)</b>, placed " + (E.db ? "near the entrance" : "by the entrance") + " so the incoming cable is short. From it, separate circuits feed lights and fans, sockets, each AC and each geyser, so one fault never switches off the whole house.") +
      P("<b>" + T.lights + "</b> lights · <b>" + T.fans + "</b> fans · <b>" + T.sockets6 + "</b> 6 A sockets · <b>" + T.sockets16 + "</b> 16 A sockets · <b>" + T.exhausts + "</b> exhaust fans") +
      P("Total connected load <b>" + (E.connectedW / 1000).toFixed(1) + " kW</b>. Not everything runs at once, so expect about <b>" + E.maxDemandKw + " kW</b>. Apply for a <b>" + E.sanctionKw + " kW " + (E.phase === 3 ? "three" : "single") + "-phase</b> connection. About " + E.cableM + " m of cable from the board to the rooms.") +
      "<details open><summary>" + SV.circuits.length + " circuits on the board</summary><table class='tb'><tr><th>Circuit</th><th>MCB</th><th>Wire</th></tr>" + SV.circuits.map((c) => "<tr><td>" + escapeHtml(c.name) + "</td><td>" + c.mcb + " A</td><td>" + c.wire + "</td></tr>").join("") + "</table></details>",
    cool: P("Bedrooms get an <b>AC</b> sized by floor area (about 1 ton per 110 sq ft, more under the roof slab or with a west window). The outdoor unit sits on an outside wall so the pipe stays short. Fans and coolers are placed by room size.") +
      "<table class='tb'><tr><th>Room</th><th>Cooling</th></tr>" + SV.rooms.filter((r) => r.ac || r.cooler || r.fans).map((r) => "<tr><td>" + escapeHtml(r.name) + "</td><td>" + [r.ac && "AC " + r.ac.tr + " TR, outdoor unit faces " + r.ac.zone + ", pipe " + r.ac.pipeM + " m", r.cooler && "air cooler", r.fans && r.fans + " fan" + (r.fans > 1 ? "s" : "")].filter(Boolean).join("<br>") + "</td></tr>").join("") + "</table>",
    water: P("Water goes <b>up once</b> to an overhead tank on the roof, then <b>falls by gravity</b> to every tap, shower and toilet, on every floor. Pipes run along the walls from the riser in each shaft.") +
      P("<b>" + W.occupants + "</b> people use about <b>" + W.litresPerDay + " L</b> a day. Overhead tank <b>" + W.overheadTank + " L</b> (half a day) on the " + W.tankZone + " side of the roof. Underground sump <b>" + W.sump + " L</b> (one day).") +
      P("About <b>" + T.supplyM + " m</b> of supply pipe. Taps, basins, showers and toilets are drawn with a bright blue ball so you can find them."),
    drain: P("Used water leaves each fixture by a sloping pipe to a vertical <b>soil stack</b>, then to an <b>inspection chamber</b> outside. Gravity does the work, so the pipes only run downhill.") +
      P("<b>" + SV.stacks.length + "</b> soil stack" + (SV.stacks.length === 1 ? "" : "s") + " serve " + SV.stacks.reduce((n, s) => n + s.rooms.length, 0) + " bathroom" + (SV.stacks.reduce((n, s) => n + s.rooms.length, 0) === 1 ? "" : "s") + ": " + SV.stacks.map((s) => s.rooms.map(roomName).join(" + ")).join("; ") + ".") + P("About <b>" + T.drainM + " m</b> of drain pipe."),
  };
  const why = (k) => { const d = (SV.design || []).filter((x) => x.k === k); return d.length ? "<div class='whyh'>Why it is planned this way</div>" + d.map((x) => "<div class='why'><b>" + escapeHtml(x.title) + "</b><br>" + escapeHtml(x.text) + "</div>").join("") : ""; };
  const NAMES = { elec: "Wiring", cool: "AC and fans", water: "Water pipes", drain: "Drains" };
  $("svc").innerHTML = "<b style='font-size:17px'>Services plan</b><div class='sub'>Where the wiring, cooling and plumbing go. Pick a layer, then look at the 2D plan and the 3D model.</div>" +
    "<div id='svcTabs'>" + Object.keys(NAMES).map((k) => "<button data-l='" + k + "' class='c-" + k + "'>" + NAMES[k] + "</button>").join("") + "</div>" +
    Object.keys(NAMES).map((k) => "<div class='lay' data-l='" + k + "'><div class='lgd'>" + CFG.legend[k] + "</div>" + plain[k] + why(k) + "</div>").join("") +
    (SV.tips.length || SV.notes.length ? "<div class='fix'><b>Things to know</b>" + li([...SV.tips.map((t) => "<span class='good'>" + escapeHtml(t) + "</span>"), ...SV.notes.map((t) => "<span class='avoid'>" + escapeHtml(t) + "</span>")]) + "</div>" : "") +
    "<div class='sub'>" + SV.assumptions.map(escapeHtml).join(" · ") + ".</div>";
  const ALL = Object.keys(NAMES), on = new Set();
  const chips = document.createElement("div"); chips.id = "svcChips"; chips.style.display = "none";
  chips.innerHTML = ALL.map((k) => "<button data-l='" + k + "' class='c-" + k + "'>" + NAMES[k] + "</button>").join("") + "<button data-l='all' class='c-all'>All</button>";
  $("stage").appendChild(chips);
  const apply = () => {
    for (const [n, g] of Object.entries(svcGroups)) g.visible = on.has(n);
    document.querySelectorAll("#svcTabs button, #svcChips button").forEach((b) => b.classList.toggle("on", b.dataset.l === "all" ? on.size === ALL.length : on.has(b.dataset.l)));
    $("svc").querySelectorAll(".lay").forEach((d) => (d.style.display = on.has(d.dataset.l) ? "block" : "none"));
    ALL.forEach((k) => $("plan").classList.toggle("layer-" + k, on.has(k)));
    document.body.classList.toggle("svcMode", on.size > 0);
    chips.style.display = $("svc").style.display === "block" ? "flex" : "none";
    if (on.size && $("plan").style.display !== "block") $("plan2d").click();
    if (on.size && !$("cut").classList.contains("on")) $("cut").click();
    resizeView();
  };
  const toggle = (k) => { if (k === "all") { if (on.size === ALL.length) on.clear(); else ALL.forEach((x) => on.add(x)); } else if (on.has(k)) on.delete(k); else on.add(k); apply(); };
  document.querySelectorAll("#svcTabs button, #svcChips button").forEach((b) => (b.onclick = () => toggle(b.dataset.l)));
  $("svcbtn").onclick = () => { const open = $("svc").style.display !== "block"; $("svc").style.display = open ? "block" : "none"; $("svcbtn").classList.toggle("on", open); if (open) { panel(true); if (!on.size) on.add("elec"); apply(); $("svc").scrollIntoView({ block: "start" }); } else { on.clear(); apply(); } };
} else $("svcbtn").style.display = "none";
if (!CFG.concepts.length) $("concept").style.display = "none";

// Sun: solar time = clock time; north arrow = model north angle (deg clockwise from plan +y; plan y maps to three -z).
let season = "summer";
${solarVector.toString()}
function sunDir(hour) {
  const v = new THREE.Vector3(...solarVector(CFG.lat, CFG.north, season === "summer" ? 172 : 355, hour));
  return {v, alt:Math.asin(Math.max(-1,Math.min(1,v.y)))};
}
function setSun() {
  const h = Number($("time").value), { v, alt } = sunDir(h);
  $("hours").textContent = CFG.assumptions;
  for (const r of CFG.exposure[season]) {
    const row = document.createElement("div"); row.className="rl";
    row.textContent = r.name + (r.hours == null ? " · insufficient samples" : " · " + r.hours + " h (" + r.am + " am / " + r.pm + " pm)");
    $("hours").append(row);
  }
  $("clock").textContent = String(Math.floor(h)).padStart(2, "0") + ":" + String(Math.round((h % 1) * 60)).padStart(2, "0") + " · " + (season === "summer" ? "Jun 21" : "Dec 21") + (CFG.city ? " · " + CFG.city : "");
  sun.position.copy(mid).addScaledVector(v, reach * 3); sun.target.position.copy(mid);
  sun.visible = alt > 0.02; sun.intensity = 1.52 * Math.min(1, alt * 3);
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
$("play").onclick = () => { $("play").textContent = "Replay"; tour && stopTour(); xf && stopXform(); intro = { t0: performance.now() }; walking && stopWalk(); };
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
let tour = null, tourLook = new THREE.Vector3(); // also used by Transform
const TP = CFG.tour.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
const curve = TP.length > 1 ? new THREE.CatmullRomCurve3(TP, false, "centripetal") : null;
if (!curve) $("tour").title = "No ground-floor entry door found: exterior flyaround only";
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const aim = (u) => { const q = curve.getPointAt(u), tg = curve.getTangentAt(u); tg.y = 0; return q.addScaledVector(tg.normalize(), 2.5); }; // 2.5 m ahead, level with the eyes
function startTour() {
  walking && stopWalk(); xf && stopXform(); intro = null; tour = { t0: performance.now() }; orbit.enabled = false;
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

// Transform (26 s): original layout -> walls rise -> floors, furniture and lights fade in -> walkthrough -> top view.
// "Record video" runs the same sequence and saves it as transformation.webm (recorded in the browser, no server).
let xf = null, rec = null, ovAlpha = 0, capText = "";
const ovSrc = CFG.sketch || "data:image/svg+xml;charset=utf-8," + encodeURIComponent(CFG.plans[0].svg.replace('width="100%"', 'width="900" height="900"'));
$("ovImg").src = ovSrc; const ovImg = new Image(); ovImg.src = ovSrc;
const setCap = (t) => { capText = t; $("cap").textContent = t; $("cap").style.display = t ? "block" : "none"; };
const clamp01 = (x) => Math.max(0, Math.min(1, x));
function startXform(record) {
  walking && stopWalk(); tour && stopTour(); xf && stopXform();
  hl.visible = false;
  intro = null; xf = { t0: performance.now() }; orbit.enabled = false;
  cutters.forEach((o) => (o.visible = false)); $("cut").classList.add("on"); doors.forEach((o) => (o.visible = false));
  $("xform").classList.add("on"); $("xform").textContent = "Stop"; $("dl").style.display = "none";
  if (CFG.concepts.length) applyConcept(conIdx < 0 ? 0 : conIdx, 0);
  document.querySelectorAll("#conBtns button").forEach(b=>b.disabled=true);
  if (record) startRec();
}
function stopXform() {
  if (!xf) return;
  document.querySelectorAll("#conBtns button").forEach(b=>b.disabled=false);
  hl.visible = !!selectedRoom; xf = null; orbit.enabled = true;
  growers.forEach((o) => (o.scale.y = 1)); doors.forEach((o) => (o.visible = true));
  for (const m of furnMeshes) { m.o.scale.y = 1; m.o.position.y = m.base + m.f.h / 2; }
  lawn.visible = siteGroup.visible = true; furnGroup.visible = $("furn").classList.contains("on"); applyConcept(conIdx < 0 && CFG.concepts.length ? 0 : conIdx, 1);
  $("ov").style.display = "none"; ovAlpha = 0; setCap(""); $("xform").classList.remove("on"); $("xform").textContent = "Transform";
  camera.position.copy(home); orbit.target.copy(mid); orbit.update(); stopRec();
}
function xformStep(now) {
  const t = (now - xf.t0) / 1000, ease3 = (x) => 1 - Math.pow(1 - clamp01(x), 3);
  const name = CFG.concepts[Math.max(conIdx, 0)]?.name ?? "";
  const top = new THREE.Vector3(mid.x, gy + span * 1.9, mid.z + 0.001), p = new THREE.Vector3(), look = mid.clone();
  ovAlpha = t < 2.5 ? 1 : 1 - clamp01((t - 2.5) / 2);
  $("ov").style.display = ovAlpha > 0.01 ? "flex" : "none"; $("ov").style.opacity = ovAlpha;
  setCap(t < 2.5 ? "1. Your layout" : t < 8.5 ? "2. Walls rise to the real dimensions" : t < 12.5 ? "3. Furnished: " + name : t < 22.5 ? "4. Walkthrough" : "");
  const w = ease3((t - 4.5) / 4);
  growers.forEach((o) => (o.scale.y = Math.max(0.001, w)));
  lawn.visible = siteGroup.visible = t > 8.5; furnGroup.visible = t > 8.5;
  const k = clamp01((t - 8.5) / 3);
  if (t > 8.5 && conFade !== k && CFG.concepts.length) {
    conFade = k;
    for (const m of roomSlabs.values()) m.material.opacity = k;
    for (const light of lightGroup.children) light.intensity = light.userData.strength * k;
    conGroup.visible = k >= 0.99;
   }
  furnMeshes.forEach((m, i) => { const s = ease3((t - 9 - (i / Math.max(1, furnMeshes.length)) * 2.5) / 0.6); m.o.scale.y = Math.max(0.001, s); m.o.position.y = m.base + (m.f.h * Math.max(0.001, s)) / 2; });
  if (t < 4.5) { p.copy(top); }
  else if (t < 8.5) { const u = ease3((t - 4.5) / 4); p.copy(top).lerp(home, u); }
  else if (t < 12.5) { const a = Math.PI / 4 + (t - 8.5) * 0.18; p.set(mid.x + Math.sin(a) * reach * 1.4, gy + reach * 0.85, mid.z + Math.cos(a) * reach * 1.4); p.lerp(home, 0.0); if (curve) { const j = smooth(0.6, 1, (t - 8.5) / 4); p.lerp(curve.getPointAt(0), j); look.lerp(aim(0), j); } }
  else if (t < 22.5) {
    if (curve) { const u = (t - 12.5) / 10; curve.getPointAt(u, p); look.copy(aim(u)); }
    else { const a = Math.PI / 4 + (t - 12.5) * 0.4; p.set(mid.x + Math.sin(a) * reach * 1.3, gy + reach * 0.8, mid.z + Math.cos(a) * reach * 1.3); }
  } else if (t < 26) { const u = smooth(0, 1, (t - 22.5) / 3.5); if (curve) { p.copy(curve.getPointAt(1)).lerp(home, u); look.copy(aim(1)).lerp(mid, u); } else p.copy(home); }
  else return stopXform();
  camera.position.copy(p); tourLook.lerp(look, t < 4.5 ? 1 : 0.12); camera.lookAt(tourLook);
}
$("xform").onclick = () => (xf ? stopXform() : startXform(false));
function startRec() {
  if (!window.MediaRecorder) { stopXform(); setCap("Recording is not supported in this browser"); return; }
  const c = document.createElement("canvas"); c.width = 1280; c.height = 720;
  // Render the live canvas at 1280x720 while recording (shown letterboxed), so the video is always 16:9.
  renderer.setPixelRatio(1); renderer.setSize(1280, 720, false); camera.aspect = 16 / 9; camera.updateProjectionMatrix(); document.body.classList.add("recording");
  const mime = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m));
  if (!mime || !c.captureStream) { stopXform(); setCap("WebM recording is unavailable in this browser"); return; }
  const session = rec = { c, g: c.getContext("2d"), chunks: [], mr: new MediaRecorder(c.captureStream(30), { mimeType: mime, videoBitsPerSecond: 6e6 }) };
  session.mr.ondataavailable = (e) => e.data.size && session.chunks.push(e.data);
  session.mr.onstop = () => {
    session.mr.stream.getTracks().forEach((track) => track.stop());
    if (rec || xf) return;
    if ($("dl").href) URL.revokeObjectURL($("dl").href);
    const blob = new Blob(session.chunks, { type: "video/webm" }); window.__lastVideo = { size: blob.size, type: blob.type }; $("dl").href = URL.createObjectURL(blob); $("dl").textContent = "Download video (" + (blob.size / 1e6).toFixed(1) + " MB)"; $("dl").style.display = "inline"; $("more").open=true; $("dl").scrollIntoView({block:"nearest"}); };
  rec.mr.start(250); $("rec").classList.add("on");
}
function stopRec() { if (!rec) return; rec.mr.state !== "inactive" && rec.mr.stop(); rec = null; document.body.classList.remove("recording"); renderer.setPixelRatio(Math.min(Math.max(devicePixelRatio, innerWidth < 800 ? 1.75 : 1), 2)); resizeView(); $("rec").classList.remove("on"); }
function composeRec() { // WebGL canvas + original-layout overlay + caption -> 1280x720
  const { g, c } = rec; g.drawImage(renderer.domElement, 0, 0, c.width, c.height);
  if (ovAlpha > 0.01 && ovImg.naturalWidth > 0) { g.globalAlpha = ovAlpha; g.fillStyle = "#fdfbf5"; g.fillRect(0, 0, c.width, c.height); const s = Math.min((c.width * 0.92) / ovImg.naturalWidth, (c.height * 0.92) / ovImg.naturalHeight); g.drawImage(ovImg, (c.width - ovImg.naturalWidth * s) / 2, (c.height - ovImg.naturalHeight * s) / 2, ovImg.naturalWidth * s, ovImg.naturalHeight * s); g.globalAlpha = 1; }
  if (capText) { g.font = "600 26px system-ui,sans-serif"; const tw = g.measureText(capText).width; g.fillStyle = "#000b"; g.beginPath(); g.roundRect((c.width - tw) / 2 - 20, c.height - 70, tw + 40, 44, 22); g.fill(); g.fillStyle = "#fff"; g.fillText(capText, (c.width - tw) / 2, c.height - 40); }
}
$("rec").onclick = () => { if (rec) return; startXform(true); };
if (!CFG.concepts.length) { $("xform").style.display = "none"; $("rec").style.display = "none"; }

// Walk: eye height 1.6 m, arrows move, mouse looks, rays block walls and glass.
let walking = false, yaw = 0, pitch = 0; const keys = {}, ray = new THREE.Raycaster();
function startWalk() {
  walking = true; orbit.enabled = false; $("walk").classList.add("on"); $("hint").style.display = "block";
  const e = CFG.entry;
  if (e) { camera.position.set(e.x, CFG.floorY + 1.6, e.z); yaw = Math.atan2(-e.fx, -e.fz); }
  else { camera.position.set(mid.x, CFG.floorY + 1.6, box.max.z + 1.5); yaw = 0; }
  pitch = 0; doors.forEach((o) => (o.visible = false)); // doors count as open while walking
  tour && stopTour(); xf && stopXform();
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
${fs.readFileSync(new URL("./framing.js",import.meta.url),"utf8")}
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (intro) introStep(now); else if (xf) xformStep(now); else if (tour) tourStep(now); else if (walking) walkStep(dt); else orbit.update();
  if(!intro&&!tour&&!xf&&!walking) siteGroup.visible=showSite;
  renderer.render(scene, camera);
  if (rec) composeRec();
});
</script></body></html>`;

if (has("pitch")) {
  const asset=(name)=>fs.readFileSync(new URL("./pitch."+name,import.meta.url),"utf8");
  const workspace=fs.readFileSync(new URL("./workspace.css",import.meta.url),"utf8");
  const pitch=html.replace("</style>",()=>workspace+'</style><style id="meetingStyle">'+asset("css")+'</style>')
    .replace("<body>",()=>'<body><div id="meeting">'+asset("html")+'</div>' )
    .replace("</script></body>",()=>asset("js")+"\n</script></body>");
  fs.writeFileSync(opt("pitch"),pitch,{flag:"wx"});
}
fs.writeFileSync(output, html);
console.log(`wrote ${output} (${(html.length / 1e6).toFixed(2)} MB, lat ${cfg.lat}, north ${cfg.north}°)`);
console.log(`concepts: ${design.concepts.map((c) => c.name).join(", ")}; 2D plans: ${plans.length}${vastu ? "; vastu: on" : ""}${sketch ? "; sketch embedded" : ""}`);
const extras = site ? ["lawn", site.drive && "driveway", site.patio && "patio", site.pool && "pool", site.fence.length && "white fence", site.trees.length && `${site.trees.length} trees`].filter(Boolean).join(", ") : "none (--no-site)";
console.log(`site extras (${brief.site?"from brief":"suggested defaults"}): ${extras}`);
console.log(`proposed furniture counts: ${options.map(o=>o.layout.length).join(", ")}`);
console.log(`original furniture (${has("no-furniture")?"off":has("furniture-json")?"sketch":"suggested"}): ${furniture.items.length} boxes in ${new Set(furniture.items.map((i) => i.room)).size} rooms; tour: ${tour.length.toFixed(1)} m through ${tour.rooms.length} room(s)`);
for (const n of furniture.notes) console.log(`note: ${n}`);
