import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { buildSharePage } from "./share_page.mjs";

test("share page is one file with the viewer embedded, a schedule row per room and no script break-out", () => {
  const m = JSON.parse(fs.readFileSync(new URL("../../../../examples/commercial-office/model.json", import.meta.url), "utf8"));
  const html = buildSharePage({ model: m, walkHtml: "<script>x</script><p>viewer</p>", planSvg: "<svg></svg>", title: "Test <office>", furniture: 7 });
  assert.equal((html.match(/<tr><td>/g) ?? []).length, m.rooms.length);
  assert.ok(html.includes("Test &lt;office&gt;") && !html.includes("Test <office>"));
  assert.ok(!html.includes("<script>x"), "viewer source is encoded, it cannot close the page script");
  assert.ok(html.includes(Buffer.from("<script>x</script><p>viewer</p>").toString("base64")));
  assert.match(html, /7<\/b><span>furniture pieces/);
});
