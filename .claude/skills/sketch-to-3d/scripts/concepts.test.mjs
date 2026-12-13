import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { planFurniture } from "./site_plan.mjs";
import { planConcepts, CONCEPTS } from "./concepts.mjs";

const load = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), "utf8"));
const models = { single: load("../assets/templates/single-storey.json"), two: load("../assets/templates/two-storey.json"), hand: load("../../../../examples/hand-2bhk/model.json") };

for (const [name, m] of Object.entries(models)) {
  test(`${name}: 3 concepts, every room designed, lights and accents inside their room`, () => {
    const { concepts, rooms } = planConcepts(m, planFurniture(m).items);
    assert.equal(concepts.length, 3);
    assert.equal(new Set(concepts.map((c) => c.id)).size, 3);
    for (const c of concepts) {
      assert.equal(c.rooms.length, m.rooms.length);
      for (const r of c.rooms) {
        const g = rooms.find((x) => x.id === r.room), xs = g.poly.map((p) => p[0]), zs = g.poly.map((p) => -p[1]);
        assert.ok(Number.isInteger(r.floor.color) && r.floor.color >= 0 && r.floor.color <= 0xffffff);
        assert.ok(r.text.length > 20 && r.floor.name);
        assert.ok(r.light.x >= Math.min(...xs) && r.light.x <= Math.max(...xs) && r.light.z >= Math.min(...zs) && r.light.z <= Math.max(...zs), "light inside room");
        if (r.accent) {
          const a = r.accent;
          assert.ok(a.x0 >= Math.min(...xs) - 1e-6 && a.x1 <= Math.max(...xs) + 1e-6 && a.z0 >= Math.min(...zs) - 1e-6 && a.z1 <= Math.max(...zs) + 1e-6, "accent inside room");
        }
      }
    }
  });
}

test("concepts differ from each other (palette, floor of the living room)", () => {
  const { concepts } = planConcepts(models.two, planFurniture(models.two).items);
  const living = concepts.map((c) => c.rooms.find((r) => r.type === "living").floor.name);
  assert.equal(new Set(living).size, 3);
  assert.ok(CONCEPTS.every((c) => c.palette.length === 4));
});
import { personalize } from "./concepts.mjs";

test("Claude design inputs apply only to requested rooms and keep defaults intact", () => {
  const model = models.two;
  const design = planConcepts(model, planFurniture(model).items);
  const original = structuredClone(design);
  const id = model.rooms[0].id;
  const room = { floor:"Stone", floorColor:"#D6C7B1", lightColor:"#FFE0BE", accentColor:"#A55237", notes:"Keep the entry clear." };
  const option = {base:"warm-modern", name:"Clay", reason:"Evening use", furnitureColors:{sofa:"#62766C"}, rooms:{[id]:room}};
  const [result] = personalize(design,[option]).concepts;
  assert.equal(result.rooms[0].floor.color,0xd6c7b1);
  assert.equal(result.rooms[0].light.color,0xffe0be);
  assert.equal(result.furn.sofa,0x62766c);
  assert.deepEqual(result.rooms.slice(1),original.concepts[0].rooms.slice(1));
  assert.deepEqual(design,original);
  assert.throws(()=>personalize(design,[option,option]),/distinct/);
  assert.throws(()=>personalize(design,[{...option,rooms:{missing:room}}]),/Unknown room/);
  assert.throws(()=>personalize(design,[{...option,rooms:{[id]:{...room,lightColor:"red"}}}]),/color/);
});

test("a bedroom accent cannot block the villa's north window", () => {
  const model=load("../../../../examples/villa-3bhk/model.json");
  const bed={room:"r_b1",kind:"bed",x0:4.1,x1:5.6,z0:-13.51,z1:-11.51};
  const { concepts }=planConcepts(model,[bed]);
  for(const c of concepts){
    const {accent}=c.rooms.find(r=>r.room==="r_b1");
    assert.ok(!accent || accent.x1<=3.669 || accent.x0>=5.545);
  }
});
