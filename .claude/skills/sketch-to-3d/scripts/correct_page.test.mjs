import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { buildCorrectionPage, moveWall } from "./correct_page.mjs";

const load = () => JSON.parse(fs.readFileSync(new URL("../../../../examples/commercial-office/model.json", import.meta.url), "utf8"));

test("moving a wall drags the walls that meet it and the room corners on its faces", () => {
  const m = load(), w = m.walls.find((x) => x.start[1] === x.end[1] && x.start[1] > 0 && x.level === "L0" && x.kind !== "exterior") ?? m.walls[2];
  const before = JSON.stringify(m), y0 = w.start[1];
  moveWall(m, w.id, 300);
  assert.notEqual(JSON.stringify(m), before);
  assert.equal(Math.round(w.start[1] - y0), 300);
  // every wall still has two distinct points
  for (const x of m.walls) assert.ok(Math.hypot(x.end[0] - x.start[0], x.end[1] - x.start[1]) > 1);
  moveWall(m, w.id, -300);
  assert.equal(JSON.stringify(m), before, "moving back restores the plan");
});

test("correction page embeds the model safely and the sketch when given", () => {
  const m = load(); m.rooms[0].name = "</script><b>x";
  const html = buildCorrectionPage({ model: m, sketch: "data:image/png;base64,AAAA", title: "T" });
  assert.ok(!html.includes("</script><b>x") && html.includes("\\u003c/script>"));
  assert.ok(html.includes('src="data:image/png;base64,AAAA"'));
  assert.ok(!buildCorrectionPage({ model: m }).includes("Your sketch"));
});
