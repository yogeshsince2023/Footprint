import { inside } from "./sunlight.mjs";
const pieces = {
  bed: [0.5, 0xe4d8c4],
  sofa: [0.48, 0x738885],
  wardrobe: [2.05, 0x8b6b4a],
  desk: [0.75, 0xa77b50],
  table: [0.75, 0xa77b50],
  chair: [0.46, 0x997754],
  counter: [0.9, 0xe8e4da],
  tv: [0.6, 0x444444],
  beanbag: [0.42, 0x3d5a80],
  plant: [1.1, 0x4f7f45],
  fridge: [1.75, 0xd9dcde],
};
export function sketchFurniture(model, layout) {
  if (!Array.isArray(layout)) throw Error("Expected a list of confirmed furniture items");
  const items = [];
  for (const { kind, room, rect } of layout) {
    const r = model.rooms.find((r) => r.id === room);
    if (
      !r ||
      !Object.hasOwn(pieces, kind) ||
      !Array.isArray(rect) ||
      rect.length !== 4 ||
      !rect.every(Number.isFinite)
    )
      throw Error("Invalid furniture room, kind or footprint: " + room);
    const [a, b, c, d] = rect;
    const contains = ([x, y]) => inside([x, y], r.polygon);
    if (
      c <= a ||
      d <= b ||
      ![
        [a + 0.01, b + 0.01],
        [a + 0.01, d - 0.01],
        [c - 0.01, b + 0.01],
        [c - 0.01, d - 0.01],
      ].every(contains)
    )
      throw Error(kind + " outside " + room);
    // Reject a notch crossing the footprint even when all four corners fit.
    for (let i = 0; i < r.polygon.length; i++) {
      const [x, y] = r.polygon[i],
        [u, v] = r.polygon[(i + 1) % r.polygon.length];
      const range = (p, q, lo, hi) =>
        p === q
          ? p > lo && p < hi
            ? [0, 1]
            : [1, 0]
          : [(lo - p) / (q - p), (hi - p) / (q - p)].sort((x, y) => x - y);
      const X = range(x, u, a, c),
        Y = range(y, v, b, d);
      if (Math.max(0, X[0], Y[0]) < Math.min(1, X[1], Y[1]))
        throw Error(kind + " crosses boundary of " + room);
    }
    const [h, color] = pieces[kind],
      level = model.levels.find((l) => l.id === r.level);
    const item = {
      kind,
      room,
      x0: a / 1000,
      x1: c / 1000,
      z0: -d / 1000,
      z1: -b / 1000,
      y0: level.elevation / 1000,
      h,
      color,
      source: "sketch",
    };
    if (
      items.some(
        (o) =>
          o.room === room && o.x0 < item.x1 && o.x1 > item.x0 && o.z0 < item.z1 && o.z1 > item.z0,
      )
    )
      throw Error("Overlapping furniture in " + room);
    items.push(item);
  }
  return {
    items,
    notes: ["Only confirmed sketch footprints shown. Heights and finishes are illustrative."],
  };
}
