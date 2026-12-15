import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { serve } from "./server.mjs";
import { Store } from "./store.mjs";

test("Studio project boundaries, draft checks, client links and persistence", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "studio-test-"));
  const { server, origin, store } = await serve({ folder });
  t.after(async () => {
    if (server.listening) await new Promise((resolve) => server.close(resolve));
    rmSync(folder, { recursive: true, force: true });
  });
  const send = (url, cookie = "", data, from = origin) =>
    fetch(origin + url, {
      method: data ? "POST" : "GET",
      body: Buffer.isBuffer(data) ? data : JSON.stringify(data),
      headers: {
        cookie,
        origin: from,
        "content-type": Buffer.isBuffer(data)
          ? "application/octet-stream"
          : "application/json",
      },
    });
  const login = async (studio) => {
    const code = store.invite(studio, "Alice");
    const res = await send("/login", "", { code });
    assert.equal(res.status, 200);
    assert.equal((await send("/login", "", { code })).status, 401);
    return res.headers.get("set-cookie").split(";")[0];
  };
  const a = await login("A"),
    b = await login("B");
  assert.equal((await send("/projects")).status, 401);
  assert.equal(
    (await send("/projects", a, Buffer.from("invalid"))).status,
    400,
  );
  const image = readFileSync(
    new URL("../examples/villa-3bhk/sketch.png", import.meta.url),
  );
  const upload = Buffer.concat([
    Buffer.from('{"title":"Test","brief":"Check access"}\n'),
    image,
  ]);
  assert.equal(
    (await send("/projects", a, upload, "https://example.org")).status,
    403,
  );
  const { id } = await (await send("/projects", a, upload)).json();
  assert.ok(id);
  assert.deepEqual(await (await send("/projects", b)).json(), []);
  const root = "/p/" + id + "/";
  const model = JSON.parse(
    readFileSync(new URL("../examples/villa-3bhk/model.json", import.meta.url)),
  );
  const sketchHash = createHash("sha256").update(image).digest("hex"),
    brief = { designs: [{}] };
  const revision = createHash("sha256")
    .update(JSON.stringify([sketchHash, model, brief]))
    .digest("hex");
  for (const [k, v] of Object.entries({
    model,
    brief,
    review: { sketchHash, revision },
    "layout-1": [],
  }))
    writeFileSync(join(folder, k + ".json"), JSON.stringify(v));
  writeFileSync(
    join(folder, "present.html"),
    "<script>function mountPresentation(){const changedLayouts=()=>[];const report=" +
      JSON.stringify({ revision }) +
      ";\n  /* FOOTPRINT_LIVE */\n}\nmountPresentation();</script>",
  );
  writeFileSync(join(folder, "proposal.pdf"), "%PDF-1.7");
  writeFileSync(join(folder, "rooms.csv"), "Rooms");
  writeFileSync(join(folder, "services.csv"), "Services");
  writeFileSync(join(folder, "boq.xlsx"), "XLSX");
  writeFileSync(join(folder, "house.obj"), "o wall_1");
  writeFileSync(join(folder, "house.ifc"), "ISO-10303-21;");
  const rid = store.publish("A", id, folder, ".");
  const base = root + rid + "/";
  for (const url of [
    root,
    root + "sketch",
    base,
    base + "changes",
    base + "rooms.csv",
    base + "services.csv",
    base + "boq.xlsx",
    base + "house.obj",
    base + "house.ifc",
    base + "pdf",
    base + "cover",
    base + "reviews",
    base + "summary",
  ])
    assert.equal((await send(url, b)).status, 404, url);
  assert.equal(await (await send(base + "rooms.csv", a)).text(), "Rooms");
  assert.equal(await (await send(base + "services.csv", a)).text(), "Services");
  assert.equal(await (await send(base + "boq.xlsx", a)).text(), "XLSX");
  assert.equal(await (await send(base + "house.obj", a)).text(), "o wall_1");
  assert.equal(await (await send(base + "house.ifc", a)).text(), "ISO-10303-21;");
  const draft = {
    version: 0,
    revision,
    notes: [],
    preferred: null,
    edits: [],
    view: {
      option: 1,
      room: null,
      level: 0,
      layers: [],
      season: "summer",
      hour: 10,
      furniture: true,
      cutaway: true,
    },
  };
  assert.equal((await send(base + "save", b, draft)).status, 404);
  assert.equal((await send(base + "save", a, draft)).status, 200);
  assert.equal((await send(base + "save", a, draft)).status, 409);
  assert.equal(
    (await send(base + "save", a, { ...draft, version: 1, revision: "other" }))
      .status,
    422,
  );
  assert.equal(
    (await send(base + "share", b, { recipient: "Others" })).status,
    404,
  );
  const share = async () =>
    (await (await send(base + "share", a, { recipient: "Client" })).json())
      .value;
  const code = await share();
  const preview = await (await send("/review", "", { code })).json();
  assert.equal(preview.title, "Test");
  assert.equal(preview.brief, undefined);
  assert.equal((await send("/review/pdf", "", { code })).status, 200);
  const message = { code, decision: "revise", comment: "Move table" };
  assert.equal((await send("/review/respond", "", message)).status, 200);
  assert.equal((await send("/review/respond", "", message)).status, 409);
  assert.equal(store.changes("A", id, rid).responses[0].comment, "Move table");
  const links = await (await send(base + "reviews", a)).json();
  assert.equal(links[0].digest, undefined);
  await send(base + "revoke", a, { id: links[0].id });
  assert.equal((await send("/review/pdf", "", { code })).status, 404);
  const stale = await share();
  store.publish("A", id, folder, ".");
  assert.equal((await send("/review", "", { code: stale })).status, 404);
  assert.equal(
    (await send(base + "save", a, { ...draft, version: 1 })).status,
    409,
  );
  assert.equal(
    (await send(root + "archive", b, { archive: true })).status,
    404,
  );
  await send(root + "archive", a, { archive: true });
  assert.equal(store.list("A")[0].archived, 1);
  store.revoke("A", "Alice");
  assert.equal((await send("/projects", a)).status, 401);
  assert.equal((await send("/projects", b)).status, 200);
  await new Promise((resolve) => server.close(resolve));
  const reopened = new Store(folder);
  assert.equal(reopened.history("A", id).length, 2);
  assert.equal(reopened.latest(rid).version, 1);
  reopened.db.close();
});
test("pilot refuses non-local plain HTTP and hosted demo mode", async () => {
  await assert.rejects(serve({ bind: "0.0.0.0" }), /loopback/);
  await assert.rejects(
    serve({ origin: "https://studio.example", demo: true }),
    /loopback/,
  );
});
