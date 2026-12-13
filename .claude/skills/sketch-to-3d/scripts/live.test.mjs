import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { changes, serve } from "./live.mjs";

test("local viewer saves a checked draft, protects stale tabs and resumes after restart", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "footprint-live-"));
  const servers = [];
  t.after(() => {
    for (const s of servers) s.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const save = (name, data) =>
    writeFileSync(join(dir, name), JSON.stringify(data));
  const model = JSON.parse(
    readFileSync(
      new URL("../../../../examples/villa-3bhk/model.json", import.meta.url),
    ),
  );
  const brief = { designs: [{}] },
    sketchHash = "hash";
  const revision = createHash("sha256")
    .update(JSON.stringify([sketchHash, model, brief]))
    .digest("hex");
  save("review.json", { sketchHash, revision });
  save("model.json", model);
  save("brief.json", brief);
  const sofa = {
    room: "r_liv",
    kind: "sofa",
    side: "E",
    rect: [7000, 4950, 7870, 6950],
  };
  save("layout-1.json", [sofa]);
  writeFileSync(
    join(dir, "pitch.html"),
    "<script>function mountPresentation(){const changedLayouts=()=>[];const report=" +
      JSON.stringify({ revision }) +
      ";\n  /* FOOTPRINT_LIVE */\n}\nmountPresentation();</script>",
  );
  const { server, url } = await serve(dir);
  servers.push(server);
  const origin = new URL(url).origin;
  assert.equal(server.address().address, "127.0.0.1");
  assert.equal((await fetch(origin + "/model.json")).status, 404);
  const post = async (data, from = origin) =>
    fetch(url + "save", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: from },
      body: JSON.stringify(data),
    });
  const draft = {
    revision,
    version: 0,
    preferred: 1,
    notes: [{ room: "r_liv", option: 1, text: "Move </script>" }],
    edits: [
      { option: 1, layout: [{ ...sofa, rect: [6900, 4950, 7770, 6950] }] },
    ],
    view: {
      option: 1,
      room: "r_liv",
      layers: ["water"],
      level: 0,
      season: "summer",
      hour: 12,
      cutaway: true,
      furniture: true,
    },
  };
  assert.equal((await post(draft, "https://example.org")).status, 403);
  assert.equal((await post({ ...draft, revision: "other" })).status, 422);
  assert.equal(
    (await post({ ...draft, edits: [{ option: 1, layout: [] }] })).status,
    422,
  );
  assert.equal(changes(dir).version, undefined);
  assert.equal((await post(draft)).status, 200);
  assert.equal((await post({ ...draft, notes: [] })).status, 409);
  const result = changes(dir);
  assert.equal(result.furniture[0].after.rect[0], 6900);
  assert.deepEqual(result.notes, draft.notes);
  assert.deepEqual(result.view.layers, ["water"]);
  assert.equal(result.version, 1);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "layout-1.json"))), [
    sofa,
  ]);
  const other = await serve(dir);
  servers.push(other.server);
  const html = await (await fetch(other.url)).text();
  assert.ok(html.includes("Move ") && !html.includes("Move </script>"));
  assert.equal(
    (await post({ ...draft, version: 1, edits: [], notes: [] })).status,
    200,
  );
  assert.deepEqual(changes(dir).furniture, []);
  save("brief.json", { title: "Different project" });
  assert.throws(() => changes(dir), /project has changed/);
});
