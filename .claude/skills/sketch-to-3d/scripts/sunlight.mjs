// Solar time. Return a unit vector in the same Y-up coordinate system as buildScene.
export function solarVector(lat, north, day, hour) {
  const rad = Math.PI / 180,
    p = lat * rad,
    a = north * rad,
    H = (hour - 12) * 15 * rad;
  const d = 23.44 * rad * Math.sin((2 * Math.PI * (284 + day)) / 365);
  const N = Math.cos(p) * Math.sin(d) - Math.sin(p) * Math.cos(d) * Math.cos(H);
  const E = -Math.cos(d) * Math.sin(H);
  return [
    Math.sin(a) * N + Math.cos(a) * E,
    Math.sin(p) * Math.sin(d) + Math.cos(p) * Math.cos(d) * Math.cos(H),
    Math.sin(a) * E - Math.cos(a) * N,
  ];
}

// Keep the full building (including the roof) even if the viewer is in cutaway mode.
function triangles(scene) {
  const faces = [];
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!o.isMesh || o.userData.detail || (o.userData.elementType === "opening" && o.material.transparent)) return;
    const {
      index,
      attributes: { position },
    } = o.geometry;
    const point = (i) =>
      o.position
        .clone()
        .fromBufferAttribute(position, index ? index.getX(i) : i)
        .applyMatrix4(o.matrixWorld);
    for (let i = 0; i < (index?.count ?? position.count); i += 3) {
      const a = point(i),
        b = point(i + 1),
        c = point(i + 2);
      faces.push({ a, b, c, top: Math.max(a.y, b.y, c.y) });
    }
  });
  return faces;
}

// Project every shadow onto the sampling plane. Rasterize only inside the triangle.
function litCount(points, height, faces, [x, y, z]) {
  const sx = x / y,
    sz = z / y;
  const lit = new Set(points);
  for (const { a, b, c, top } of faces) {
    if (top <= height) continue;
    const ax = a.x - (a.y - height) * sx,
      az = a.z - (a.y - height) * sz;
    const bx = b.x - (b.y - height) * sx - ax,
      bz = b.z - (b.y - height) * sz - az;
    const cx = c.x - (c.y - height) * sx - ax,
      cz = c.z - (c.y - height) * sz - az;
    const det = bx * cz - bz * cx;
    if (Math.abs(det) < 1e-10) continue;
    for (const pt of lit) {
      const dx = pt[0] - ax,
        dz = pt[1] - az;
      const u = (dx * cz - dz * cx) / det,
        v = (dz * bx - dx * bz) / det;
      if (
        u >= -1e-8 &&
        v >= -1e-8 &&
        u + v <= 1.00000001 &&
        a.y + u * (b.y - a.y) + v * (c.y - a.y) > height
      )
        lit.delete(pt);
    }
    if (!lit.size) break;
  }
  return lit.size;
}

export function inside([x, y], poly) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [a, b] = poly[i],
      [c, d] = poly[j];
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) hit = !hit;
  }
  return hit;
}

function grid(poly) {
  const xs = poly.map((p) => p[0]),
    zs = poly.map((p) => p[1]);
  const minX = Math.min(...xs),
    minZ = Math.min(...zs),
    w = Math.max(...xs) - minX,
    h = Math.max(...zs) - minZ;
  const pts = [];
  for (let i = 0; i < 9; i++)
    for (let j = 0; j < 9; j++) {
      const pt = [minX + (w * (i + 0.5)) / 9, minZ + (h * (j + 0.5)) / 9];
      if (inside(pt, poly)) pts.push(pt);
    }
  return pts;
}

export function sunlight(model, scene, lat, pool) {
  if (!Number.isFinite(lat) || Math.abs(lat) > 90)
    throw Error("Latitude must be between -90 and 90");
  const faces = triangles(scene);
  const zones = model.rooms.map((r) => ({
    id: r.id,
    name: r.name,
    height: model.levels.find((l) => l.id === r.level).elevation / 1000 + 0.02,
    points: grid(r.polygon.map(([x, y]) => [x / 1000, -y / 1000])),
  }));
  if (pool) {
    const { x0, x1, z0, z1 } = pool;
    zones.push({
      id: "site-pool",
      name: "Pool (suggested)",
      height: 0.1,
      points: grid([
        [x0, z0],
        [x1, z0],
        [x1, z1],
        [x0, z1],
      ]),
    });
  }
  return Object.fromEntries(
    [
      ["summer", 172],
      ["winter", 355],
    ].map(([season, day]) => {
      const rays = Array.from({ length: 144 }, (_, i) =>
        solarVector(lat, model.north?.angle ?? 0, day, (i + 0.5) / 6),
      );
      return [
        season,
        zones.map(({ id, name, height, points }) => {
          let morning = 0,
            afternoon = 0;
          rays.forEach((ray, i) => {
            if (ray[1] <= 0) return;
            const n = litCount(points, height, faces, ray);
            if (i < 72) morning += n;
            else afternoon += n;
          });
          const hours = (n) =>
            points.length ? Number((n / (6 * points.length)).toFixed(2)) : null;
          return {
            id,
            name,
            samples: points.length,
            hours: hours(morning + afternoon),
            am: hours(morning),
            pm: hours(afternoon),
          };
        }),
      ];
    }),
  );
}
