// Export a HouseModel JSON to GLB in Node with the same geometry core the browser uses (decision D7).
//   pnpm --filter @sketchforge/geometry build   (once, so packages/geometry/dist exists)
//   node .claude/skills/blender-render/scripts/export_glb.mjs tests/fixtures/models/04-g1-duplex.json house.glb
import fs from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const geometryPkg = new URL("../../../../packages/geometry/package.json", import.meta.url);
const require = createRequire(geometryPkg);

// GLTFExporter's binary path reads Blobs with FileReader, which Node does not have.
globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((buf) => {
      this.result = buf;
      this.onloadend?.();
    });
  }
  readAsDataURL(blob) {
    blob.arrayBuffer().then((buf) => {
      this.result = `data:${blob.type || "application/octet-stream"};base64,${Buffer.from(buf).toString("base64")}`;
      this.onloadend?.();
    });
  }
};

const [, , input, output] = process.argv;
if (!input || !output) {
  console.error("usage: node export_glb.mjs <model.json> <out.glb>");
  process.exit(2);
}

const { GLTFExporter } = await import(pathToFileURL(require.resolve("three/examples/jsm/exporters/GLTFExporter.js")).href);
const { buildScene } = await import(new URL("../../../../packages/geometry/dist/index.js", import.meta.url).href);

const scene = buildScene(JSON.parse(fs.readFileSync(input, "utf8")));
new GLTFExporter().parse(
  scene,
  (result) => {
    fs.writeFileSync(output, Buffer.from(result));
    console.log(`wrote ${output} (${fs.statSync(output).size} bytes)`);
  },
  (err) => {
    console.error(err);
    process.exit(1);
  },
  { binary: true },
);
