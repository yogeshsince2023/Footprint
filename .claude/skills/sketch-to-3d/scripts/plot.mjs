// All inputs use plan millimetres. Keep a rectangular plot independent of the building schema.
export function siteFromBrief(model, site) {
  const rect = (coords) => {
    if (
      !Array.isArray(coords) ||
      coords.length !== 4 ||
      !coords.every(Number.isFinite) ||
      coords[0] >= coords[2] ||
      coords[1] >= coords[3]
    )
      throw Error("Invalid site rectangle");
    return {
      x0: coords[0] / 1000,
      x1: coords[2] / 1000,
      z0: -coords[3] / 1000,
      z1: -coords[1] / 1000,
    };
  };
  const plot = rect(site.plot);
  const inside = (x, z) => x >= plot.x0 && x <= plot.x1 && z >= plot.z0 && z <= plot.z1;
  const points = model.walls.flatMap((w) => [w.start, w.end]);
  if (points.some(([x, y]) => !inside(x / 1000, -y / 1000))) throw Error("Plot excludes a wall");
  const xs = points.map((p) => p[0] / 1000),
    zs = points.map((p) => -p[1] / 1000);
  const features = [];
  const feature = (coords) => {
    if (!coords) return null;
    const r = rect(coords);
    if (!inside(r.x0, r.z0) || !inside(r.x1, r.z1)) throw Error("Feature outside plot");
    if (
      [
        { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) },
        ...features,
      ].some((f) => f.x0 < r.x1 && r.x0 < f.x1 && f.z0 < r.z1 && r.z0 < f.z1)
    )
      throw Error("Site feature overlaps the building bounds or another feature");
    features.push(r);
    return r;
  };
  const fence = (site.fence ?? []).map((line) => {
    if (!Array.isArray(line) || line.length !== 4 || !line.every(Number.isFinite))
      throw Error("Invalid fence endpoints");
    const [x0, y0, x1, y1] = line.map((n) => n / 1000);
    if (!inside(x0, -y0) || !inside(x1, -y1) || Math.hypot(x1 - x0, y1 - y0) > 500)
      throw Error("Invalid fence segment");
    return { x0, x1, z0: -y0, z1: -y1 };
  });
  const trees = (site.trees ?? []).map(([x, y, h, r]) => {
    if (![x, y, h, r].every(Number.isFinite) || !inside(x / 1000, -y / 1000) || h <= 0 || r <= 0)
      throw Error("Invalid tree");
    return { x: x / 1000, z: -y / 1000, h: h / 1000, r: r / 1000 };
  });
  return {
    plot,
    fence,
    trees,
    drive: feature(site.driveway),
    patio: feature(site.patio),
    pool: feature(site.pool),
  };
}
