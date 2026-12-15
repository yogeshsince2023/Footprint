import fs from "node:fs";
import path from "node:path";
import { serve } from "./server.mjs";
import { Store } from "./store.mjs";

const [cmd, studio, arg, ...args] = process.argv.slice(2);
const folder = path.resolve(process.env.FOOTPRINT_DATA || "out/studio-private");
const origin = process.env.FOOTPRINT_ORIGIN;
const output = (value) => console.log(JSON.stringify(value, null, 2));

async function main() {
  if (cmd === "start" || cmd === "demo") {
    const demo = cmd === "demo";
    if (
      demo &&
      process.env.FOOTPRINT_BIND &&
      process.env.FOOTPRINT_BIND !== "127.0.0.1"
    )
      throw Error("Run demo only on loopback.");
    const instance = await serve({
      folder: demo ? path.join(folder, "demo") : folder,
      port: Number(process.env.PORT || 4317),
      bind: process.env.FOOTPRINT_BIND || "127.0.0.1",
      origin,
      demo,
    });
    try {
      if (demo && instance.store.list("Atelier").length === 0) {
        const img = fs.readFileSync("examples/villa-3bhk/sketch.png");
        const id = instance.store.add(
          "Atelier",
          "Pune family villa",
          "Compare three interior schemes. Confirm north and the unlabelled room before issuing drawings.",
          img,
        );
        if (studio) instance.store.publish("Atelier", id, studio, arg, args[0]);
        instance.store.add(
          "Atelier",
          "Courtyard study",
          "Identify the entrance and confirm the handwritten dimensions before modelling.",
          fs.readFileSync("examples/hand-2bhk/sketch.jpg"),
        );
      }
    } catch (e) {
      instance.server.close();
      throw e;
    }
    console.log("Footprint Studio " + instance.origin);
    return;
  }
  const store = new Store(
    process.env.FOOTPRINT_DEMO === "1" ? path.join(folder, "demo") : folder,
  );
  try {
    if (!studio)
      throw Error(
        "Use start, demo, invite, revoke, list, checkout, publish or changes. Provide the studio name for operator commands.",
      );
    if (cmd === "backup") {
      const { backup } = await import("node:sqlite");
      if (fs.existsSync(studio)) throw Error("Choose a new backup filename");
      await backup(store.db, studio);
      console.log("Backup complete");
    } else if (cmd === "invite") {
      const code = store.invite(studio, arg);
      console.log(
        (origin || "http://127.0.0.1:" + (process.env.PORT || 4317)) +
          "/#invite=" +
          code,
      );
    } else if (cmd === "revoke") store.revoke(studio, arg);
    else if (cmd === "list") output(store.list(studio));
    else if (cmd === "checkout") {
      const row = store.get(studio, arg);
      const dir = path.resolve(args[0]);
      fs.mkdirSync(dir, { mode: 0o700 });
      const write = (name, bytes) =>
        fs.writeFileSync(path.join(dir, name), bytes, {
          mode: 0o600,
          flag: "wx",
        });
      write(
        row.mime === "image/png" ? "sketch.png" : "sketch.jpg",
        store.sketch(studio, arg),
      );
      write("intake.json", JSON.stringify(row, null, 2));
      const rid = store.history(studio, arg)[0]?.id;
      if (rid) {
        const p = store.release(studio, arg, rid);
        for (const name of ["model", "brief", "review"])
          write(name + ".json", JSON.stringify(p[name], null, 2));
        write(
          "studio-review.json",
          JSON.stringify(store.changes(studio, arg, rid), null, 2),
        );
        const draft = store.latest(rid);
        if (draft)
          write("Footprint-changes.json", JSON.stringify(draft, null, 2));
      }
      console.log(dir);
    } else if (cmd === "publish")
      output({ release: store.publish(studio, arg, ...args) });
    else if (cmd === "changes") {
      const rid = args[0] || store.history(studio, arg)[0]?.id;
      output(
        rid
          ? store.changes(studio, arg, rid)
          : { status: "Awaiting first proposal" },
      );
    } else throw Error("Unknown studio command");
  } finally {
    store.db.close();
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
