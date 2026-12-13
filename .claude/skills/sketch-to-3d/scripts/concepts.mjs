// Interior design concepts, room by room: floor material + colour, accent wall, lighting, furniture colours.
// Pure data + geometry planning (no three.js), so it is unit-tested with node --test. Concepts are suggestions
// layered over the model; they never change the HouseModel.
const hex = (s) => parseInt(s.replace("#", ""), 16);

export const CONCEPTS = [
  {
    id: "warm-modern", wall: "warm off-white", accentName: "terracotta", name: "Warm modern", blurb: "Beige stone floors, oak in the bedrooms, one terracotta accent wall per room, 2700 K warm light.",
    palette: ["#f1e8d8", "#b5654a", "#cfc3ae", "#b98c5e"],
    furn: { sofa: "#8a6f5a", wood: "#b98c5e", wardrobe: "#c8a77f", counter: "#efe9dc", chair: "#6b5a45" },
    accent: "#b5654a", light: { color: "#ffc98a", kelvin: 2700, intensity: 22 },
    floors: { living: ["Vitrified tile, beige, 800x800", "#cfc3ae"], dining: ["Vitrified tile, beige, 800x800", "#cfc3ae"], bedroom: ["Engineered oak, matt", "#b98c5e"], kitchen: ["Anti-skid tile, warm grey", "#9a9a98"], study: ["Engineered oak, matt", "#b98c5e"], toilet: ["Anti-skid tile, light, 300x300", "#dfe5e6"], bath: ["Anti-skid tile, light, 300x300", "#dfe5e6"], wc: ["Anti-skid tile, light, 300x300", "#dfe5e6"], other: ["Vitrified tile, beige", "#cfc3ae"] },
    lighting: { living: "Cove lighting at the ceiling edge, one floor lamp by the sofa", bedroom: "Warm ceiling light on a dimmer, bedside wall lights", kitchen: "Neutral under-cabinet strip over the counter, one ceiling panel", dining: "Pendant over the table, 2700 K", study: "Task lamp on the desk, soft ceiling light", other: "One warm ceiling light" },
  },
  {
    id: "minimal-white", wall: "white", accentName: "sage green", name: "Minimal white", blurb: "White walls, pale grey stone, light oak, a sage accent, 3500 K clean light.",
    palette: ["#f7f7f5", "#9fb39a", "#d9d9d6", "#d4b48c"],
    furn: { sofa: "#a9adb2", wood: "#d4b48c", wardrobe: "#f0eeea", counter: "#ffffff", chair: "#8d8d8d" },
    accent: "#9fb39a", light: { color: "#ffe6c4", kelvin: 3500, intensity: 26 },
    floors: { living: ["Large-format stone tile, light grey", "#d9d9d6"], dining: ["Large-format stone tile, light grey", "#d9d9d6"], bedroom: ["Light oak laminate", "#d4b48c"], kitchen: ["Matt porcelain, pale grey", "#c9c9c6"], study: ["Light oak laminate", "#d4b48c"], toilet: ["Matt porcelain, white", "#eef1f2"], bath: ["Matt porcelain, white", "#eef1f2"], wc: ["Matt porcelain, white", "#eef1f2"], other: ["Stone tile, light grey", "#d9d9d6"] },
    lighting: { living: "Recessed spots on two circuits, a slim floor lamp", bedroom: "Dimmable recessed light, reading lamps", kitchen: "Bright 4000 K panel plus strip under the cabinets", dining: "Linear pendant over the table", study: "Neutral desk lamp, daylight from the window", other: "One recessed light" },
  },
  {
    id: "classic-traditional", wall: "cream", accentName: "deep maroon", name: "Classic traditional", blurb: "Cream walls, marble-look floors, teak, a deep maroon accent, warm 2500 K light.",
    palette: ["#efe0bd", "#7b2d2d", "#e8e0d0", "#8b5a2b"],
    furn: { sofa: "#2f5d62", wood: "#8b5a2b", wardrobe: "#6f4520", counter: "#d9cdb4", chair: "#4a3320" },
    accent: "#7b2d2d", light: { color: "#ffb870", kelvin: 2500, intensity: 20 },
    floors: { living: ["Marble-look vitrified tile, ivory", "#e8e0d0"], dining: ["Marble-look vitrified tile, ivory", "#e8e0d0"], bedroom: ["Teak-finish wood plank", "#8b5a2b"], kitchen: ["Anti-skid tile, terracotta", "#b8704c"], study: ["Teak-finish wood plank", "#8b5a2b"], toilet: ["Anti-skid tile, cream", "#e6dcc6"], bath: ["Anti-skid tile, cream", "#e6dcc6"], wc: ["Anti-skid tile, cream", "#e6dcc6"], other: ["Marble-look tile, ivory", "#e8e0d0"] },
    lighting: { living: "Central chandelier, two table lamps", bedroom: "Warm ceiling fixture, bedside table lamps", kitchen: "Warm ceiling light, brass pendant over the counter", dining: "Chandelier centred on the table", study: "Brass desk lamp, warm ceiling light", other: "One warm ceiling light" },
  },
];

const ACCENT_ROOMS = new Set(["living", "bedroom", "dining"]);
const MAIN = { living: "sofa", bedroom: "bed", dining: "table" };
const bboxOf = (poly) => ({ x0: Math.min(...poly.map((p) => p[0])), x1: Math.max(...poly.map((p) => p[0])), y0: Math.min(...poly.map((p) => p[1])), y1: Math.max(...poly.map((p) => p[1])) });

// Restrict the finish to a solid run of wall. Never cover a door or window.
function solidRun(model,room,b,side,horiz) {
  const i=horiz?0:1, j=1-i, sign=["N","E"].includes(side)?1:-1;
  const edge={N:b.y1,S:b.y0,E:b.x1,W:b.x0}[side];
  const lo=horiz?b.x0:b.y0, hi=horiz?b.x1:b.y1;
  const runs=[];
  for(const wall of model.walls){
    const {start,end,thickness}=wall;
    if(wall.level!==room.level||start[j]!==end[j])continue;
    const face=(start[j]-sign*thickness/2)/1000;
    if(Math.abs(face-edge)>.06)continue;
    const dir=Math.sign(end[i]-start[i]),length=Math.abs(end[i]-start[i]);
    const cuts=model.openings.filter(o=>o.wall===wall.id).map(o=>{
      const a=o.offsetMode==="ratio"?o.offset*length:o.offset;
      return [a,a+o.width];
    }).sort((a,b)=>a[0]-b[0]);
    let cursor=0;
    for(const [a,z] of [...cuts,[length,length]]){
      const p=(start[i]+dir*cursor)/1000,q=(start[i]+dir*a)/1000;
      const left=Math.max(lo,Math.min(p,q))+.04,right=Math.min(hi,Math.max(p,q))-.04;
      if(right-left>=1.4)runs.push({mid:(left+right)/2,w:Math.min(right-left,(hi-lo)*.6),face:sign*Math.min(face*sign,edge*sign)});
      cursor=Math.max(z,cursor);
    }
  }
  return runs.sort((a,b)=>b.w-a.w)[0];
}

export function planConcepts(model, furniture = []) {
  const lvl = new Map(model.levels.map((l) => [l.id, l]));
  const rooms = model.rooms.map((r) => {
    const l = lvl.get(r.level);
    return { id: r.id, level: r.level, name: r.name, type: r.type, poly: r.polygon.map((p) => [p[0] / 1000, p[1] / 1000]), y: l.elevation / 1000, ceil: (l.floorToFloor - l.slabThickness) / 1000 };
  });
  const concepts = CONCEPTS.map((c) => ({
    id: c.id, name: c.name, blurb: c.blurb, palette: c.palette, furn: Object.fromEntries(Object.entries(c.furn).map(([k, v]) => [k, hex(v)])),
    rooms: rooms.map((r) => {
      const [fname, fcol] = c.floors[r.type] ?? c.floors.other;
      const b = bboxOf(r.poly), light = { x: (b.x0 + b.x1) / 2, z: -(b.y0 + b.y1) / 2, y: r.y + Math.min(r.ceil, 2.7) - 0.15, color: hex(c.light.color), intensity: c.light.intensity };
      // Accent wall behind the main piece (bed, sofa, table): the room side nearest to it, 60% of that wall, 30 mm thick.
      let accent = null;
      const main = furniture.find((f) => f.room === r.id && f.kind === MAIN[r.type]);
      if (ACCENT_ROOMS.has(r.type) && main && r.type !== "dining") {
        const cx = (main.x0 + main.x1) / 2, cy = -(main.z0 + main.z1) / 2; // plan metres
        const d = { W: cx - b.x0, E: b.x1 - cx, S: cy - b.y0, N: b.y1 - cy }, side = Object.keys(d).sort((p, q) => d[p] - d[q])[0];
        const horiz=side==="N"||side==="S";
        const run=solidRun(model,r,b,side,horiz);
        if(run){
          const {mid,w,face}=run;
          const inside=face+(["N","E"].includes(side)?-.015:.015);
          const [a,z]=[Math.min(face,inside),Math.max(face,inside)];
          accent={x0:horiz?mid-w/2:a,x1:horiz?mid+w/2:z,
            z0:horiz?-z:-mid-w/2,z1:horiz?-a:-mid+w/2,
            y0:r.y,h:Math.min(r.ceil,2.7),color:hex(c.accent),side};
        }
      }
      const text = `${fname}; walls ${c.wall}${accent ? `, ${c.accentName} accent wall behind the ${MAIN[r.type]}` : ""}; ${c.lighting[r.type] ?? c.lighting.other}.`;
      return { room: r.id, name: r.name, type: r.type, floor: { name: fname, color: hex(fcol) }, accent, light, text };
    }),
  }));
  return { concepts, rooms };
}

// Claude writes these choices in the skill session. Keep geometry and lighting positions local.
export function personalize(design, choices) {
  if (!Array.isArray(choices) || choices.length < 1 || choices.length > 3)
    throw Error("Provide one to three design options");
  const text = (v) => {
    if (typeof v !== "string" || !v.trim() || v.length > 500) throw Error("Missing or invalid design text");
    return v.trim();
  };
  const color = (v) => {
    if (typeof v !== "string" || !/^#[a-f0-9]{6}$/i.test(v)) throw Error("Expected a #RRGGBB color");
    return hex(v);
  };
  const names = new Set();
  const concepts = choices.map((choice,i) => {
    const base = design.concepts.find(c=>c.id===choice.base);
    if (!base) throw Error("Unknown design base");
    const name=text(choice.name);
    if (names.has(name.toLowerCase()) || name.toLowerCase()==="original") throw Error("Choose distinct design names");
    names.add(name.toLowerCase());
    const overrides=choice.rooms;
    if (!overrides || typeof overrides!=="object" || Array.isArray(overrides) || !Object.keys(overrides).length)
      throw Error("Provide at least one room design");
    for (const key of Object.keys(overrides))
      if (!base.rooms.some(r=>r.room===key)) throw Error("Unknown room "+key);
    const rooms=base.rooms.map(r=>{
      if (!Object.hasOwn(overrides,r.room)) return r;
      const spec=overrides[r.room];
      const floor={name:text(spec.floor),color:color(spec.floorColor)};
      const light={...r.light,color:color(spec.lightColor)};
      const accentColor=color(spec.accentColor);
      return {...r,floor,light,accent:r.accent?{...r.accent,color:accentColor}:null,text:floor.name+" · "+text(spec.notes)};
    });
    const furn={...base.furn};
    for (const [kind,value] of Object.entries(choice.furnitureColors??{})) {
      if(!Object.hasOwn(furn,kind))throw Error("Unknown furniture finish "+kind);
      furn[kind]=color(value);
    }
    const first=Object.values(overrides)[0];
    return {...base,id:"custom-"+i,name,blurb:text(choice.reason),rooms,furn,
      palette:[first.floorColor,first.accentColor,first.lightColor]};
  });
  return {...design,concepts};
}
