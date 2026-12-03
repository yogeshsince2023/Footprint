import Ajv2020 from "ajv/dist/2020.js";
import schemaJson from "../housemodel.schema.json" with { type: "json" };
import type { HouseModel, Point2D, Polygon2D, ValidationIssue, ValidationResult } from "./types.js";

const ajv = new Ajv2020({ allErrors: true, strict: false });
const validateSchemaFn = ajv.compile(schemaJson);

function wallLength(start: Point2D, end: Point2D): number {
  return Math.hypot(end[0] - start[0], end[1] - start[1]);
}

function signedArea(poly: Polygon2D): number {
  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area / 2;
}

function orient(a: Point2D, b: Point2D, c: Point2D): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function onSegment(a: Point2D, b: Point2D, p: Point2D, eps = 1e-6): boolean {
  return (
    Math.min(a[0], b[0]) - eps <= p[0] &&
    p[0] <= Math.max(a[0], b[0]) + eps &&
    Math.min(a[1], b[1]) - eps <= p[1] &&
    p[1] <= Math.max(a[1], b[1]) + eps &&
    Math.abs(orient(a, b, p)) <= eps * Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1]))
  );
}

function segmentsProperlyIntersect(a1: Point2D, a2: Point2D, b1: Point2D, b2: Point2D): boolean {
  const o1 = orient(a1, a2, b1);
  const o2 = orient(a1, a2, b2);
  const o3 = orient(b1, b2, a1);
  const o4 = orient(b1, b2, a2);
  const eps = 1e-6;
  return (
    ((o1 > eps && o2 < -eps) || (o1 < -eps && o2 > eps)) &&
    ((o3 > eps && o4 < -eps) || (o3 < -eps && o4 > eps))
  );
}

function isSimplePolygon(poly: Polygon2D): boolean {
  if (poly.length < 3) return false;
  if (Math.abs(signedArea(poly)) < 1e-3) return false;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a1 = poly[i]!;
    const a2 = poly[(i + 1) % n]!;
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const b1 = poly[j]!;
      const b2 = poly[(j + 1) % n]!;
      if (segmentsProperlyIntersect(a1, a2, b1, b2)) return false;
      if (onSegment(a1, a2, b1) || onSegment(a1, a2, b2)) return false;
    }
  }
  return true;
}

function pointStrictlyInPolygon(pt: Point2D, poly: Polygon2D): boolean {
  for (let i = 0; i < poly.length; i++) {
    if (onSegment(poly[i]!, poly[(i + 1) % poly.length]!, pt, 1e-3)) {
      return false;
    }
  }
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i]![0];
    const yi = poly[i]![1];
    const xj = poly[j]![0];
    const yj = poly[j]![1];
    const intersect =
      yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function polygonsOverlap(a: Polygon2D, b: Polygon2D): boolean {
  for (let i = 0; i < a.length; i++) {
    const a1 = a[i]!;
    const a2 = a[(i + 1) % a.length]!;
    for (let j = 0; j < b.length; j++) {
      const b1 = b[j]!;
      const b2 = b[(j + 1) % b.length]!;
      if (segmentsProperlyIntersect(a1, a2, b1, b2)) return true;
    }
  }
  for (const pt of a) {
    if (pointStrictlyInPolygon(pt, b)) return true;
  }
  for (const pt of b) {
    if (pointStrictlyInPolygon(pt, a)) return true;
  }
  // Also check midpoint of each edge in case all vertices lie on boundary
  for (let i = 0; i < a.length; i++) {
    const p1 = a[i]!;
    const p2 = a[(i + 1) % a.length]!;
    if (pointStrictlyInPolygon([(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2], b)) return true;
  }
  return false;
}

function bboxOf(poly: Polygon2D): [number, number, number, number] {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of poly) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return [minX, minY, maxX, maxY];
}

export function validateHouseModel(model: unknown): ValidationResult {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];

  const schemaOk = validateSchemaFn(model);
  if (!schemaOk && validateSchemaFn.errors) {
    for (const err of validateSchemaFn.errors) {
      errors.push({
        severity: "error",
        code: "SCHEMA_INVALID",
        message: `${err.instancePath || "/"} ${err.message ?? "invalid"}`.trim(),
      });
    }
    return { valid: false, errors, warnings };
  }

  const hm = model as HouseModel;

  // Rule 7: All IDs unique
  const seenIds = new Set<string>();
  const registerId = (id: string, kind: string) => {
    if (seenIds.has(id)) {
      errors.push({
        severity: "error",
        code: "DUPLICATE_ID",
        message: `Duplicate id '${id}' (${kind})`,
        elementId: id,
      });
    }
    seenIds.add(id);
  };

  for (const l of hm.levels) registerId(l.id, "level");
  for (const w of hm.walls) registerId(w.id, "wall");
  for (const o of hm.openings) registerId(o.id, "opening");
  for (const r of hm.rooms) registerId(r.id, "room");
  for (const st of hm.stairs ?? []) registerId(st.id, "stair");
  for (const c of hm.columns ?? []) registerId(c.id, "column");
  for (const b of hm.beams ?? []) registerId(b.id, "beam");
  for (const s of hm.slabs ?? []) registerId(s.id, "slab");
  for (const rf of hm.roofs ?? []) registerId(rf.id, "roof");
  for (const bl of hm.balconies ?? []) registerId(bl.id, "balcony");
  for (const p of hm.projections ?? []) registerId(p.id, "projection");
  for (const d of hm.dimensions ?? []) registerId(d.id, "dimension");
  for (const f of hm.furniture ?? []) registerId(f.id, "furniture");
  for (const cam of hm.cameras ?? []) registerId(cam.id, "camera");

  const levelMap = new Map(hm.levels.map((l) => [l.id, l]));
  const wallMap = new Map(hm.walls.map((w) => [w.id, w]));

  // Rule 5: Level elevations strictly increase
  const sortedLevels = [...hm.levels].sort((a, b) => a.index - b.index);
  for (let i = 0; i < sortedLevels.length - 1; i++) {
    const curr = sortedLevels[i]!;
    const next = sortedLevels[i + 1]!;
    if (next.elevation <= curr.elevation) {
      errors.push({
        severity: "error",
        code: "LEVEL_ELEVATION_NOT_INCREASING",
        message: `Level '${next.id}' elevation (${next.elevation}) must be greater than '${curr.id}' (${curr.elevation})`,
        elementId: next.id,
      });
    }
  }

  // Reference checks for walls, columns, beams, slabs, roofs, balconies, projections, stairs
  for (const w of hm.walls) {
    if (!levelMap.has(w.level)) {
      errors.push({
        severity: "error",
        code: "MISSING_LEVEL_REF",
        message: `Wall '${w.id}' references unknown level '${w.level}'`,
        elementId: w.id,
      });
    }
  }
  for (const c of hm.columns ?? []) {
    if (!levelMap.has(c.level)) {
      errors.push({
        severity: "error",
        code: "MISSING_LEVEL_REF",
        message: `Column '${c.id}' references unknown level '${c.level}'`,
        elementId: c.id,
      });
    }
  }
  for (const b of hm.beams ?? []) {
    if (!levelMap.has(b.level)) {
      errors.push({
        severity: "error",
        code: "MISSING_LEVEL_REF",
        message: `Beam '${b.id}' references unknown level '${b.level}'`,
        elementId: b.id,
      });
    }
  }
  for (const s of hm.slabs ?? []) {
    if (!levelMap.has(s.level)) {
      errors.push({
        severity: "error",
        code: "MISSING_LEVEL_REF",
        message: `Slab '${s.id}' references unknown level '${s.level}'`,
        elementId: s.id,
      });
    }
  }
  for (const rf of hm.roofs ?? []) {
    if (!levelMap.has(rf.level)) {
      errors.push({
        severity: "error",
        code: "MISSING_LEVEL_REF",
        message: `Roof '${rf.id}' references unknown level '${rf.level}'`,
        elementId: rf.id,
      });
    }
  }
  for (const bl of hm.balconies ?? []) {
    if (!levelMap.has(bl.level)) {
      errors.push({
        severity: "error",
        code: "MISSING_LEVEL_REF",
        message: `Balcony '${bl.id}' references unknown level '${bl.level}'`,
        elementId: bl.id,
      });
    }
  }
  for (const p of hm.projections ?? []) {
    if (!levelMap.has(p.level)) {
      errors.push({
        severity: "error",
        code: "MISSING_LEVEL_REF",
        message: `Projection '${p.id}' references unknown level '${p.level}'`,
        elementId: p.id,
      });
    }
    if (!wallMap.has(p.hostWall)) {
      errors.push({
        severity: "error",
        code: "MISSING_WALL_REF",
        message: `Projection '${p.id}' references unknown wall '${p.hostWall}'`,
        elementId: p.id,
      });
    }
  }

  // Rules 1, 2, 3: Openings
  const openingsByWall = new Map<string, Array<{ id: string; start: number; end: number }>>();
  for (const o of hm.openings) {
    const w = wallMap.get(o.wall);
    if (!w) {
      errors.push({
        severity: "error",
        code: "MISSING_WALL_REF",
        message: `Opening '${o.id}' references unknown wall '${o.wall}'`,
        elementId: o.id,
      });
      continue;
    }
    const wLen = wallLength(w.start, w.end);
    const absOffset = o.offsetMode === "ratio" ? o.offset * wLen : o.offset;
    if (absOffset < 0 || absOffset + o.width > wLen - 50) {
      errors.push({
        severity: "error",
        code: "OPENING_OUT_OF_WALL",
        message: `Opening '${o.id}' (${absOffset}..${absOffset + o.width}) exceeds wall '${w.id}' length (${wLen.toFixed(1)} mm minus 50 mm margin)`,
        elementId: o.id,
      });
    }

    const lvl = levelMap.get(w.level);
    const maxWallH = w.height ?? (lvl ? lvl.floorToFloor - lvl.slabThickness : Infinity);
    if (o.sill + o.height > maxWallH) {
      errors.push({
        severity: "error",
        code: "OPENING_EXCEEDS_HEIGHT",
        message: `Opening '${o.id}' sill+height (${o.sill + o.height}) exceeds wall height (${maxWallH})`,
        elementId: o.id,
      });
    }

    const list = openingsByWall.get(w.id) ?? [];
    list.push({ id: o.id, start: absOffset, end: absOffset + o.width });
    openingsByWall.set(w.id, list);
  }

  for (const [wallId, list] of openingsByWall.entries()) {
    list.sort((a, b) => a.start - b.start);
    for (let i = 0; i < list.length - 1; i++) {
      const a = list[i]!;
      const b = list[i + 1]!;
      if (b.start - a.end < 50) {
        errors.push({
          severity: "error",
          code: "OPENINGS_OVERLAP",
          message: `Openings '${a.id}' and '${b.id}' on wall '${wallId}' are less than 50 mm apart`,
          elementId: b.id,
        });
      }
    }
  }

  // Rule 4: Rooms simple, CCW, no overlap per level
  const roomsByLevel = new Map<string, typeof hm.rooms>();
  for (const r of hm.rooms) {
    if (!levelMap.has(r.level)) {
      errors.push({
        severity: "error",
        code: "MISSING_LEVEL_REF",
        message: `Room '${r.id}' references unknown level '${r.level}'`,
        elementId: r.id,
      });
    }
    for (const bw of r.boundaryWalls ?? []) {
      if (!wallMap.has(bw)) {
        errors.push({
          severity: "error",
          code: "MISSING_WALL_REF",
          message: `Room '${r.id}' boundaryWalls references unknown wall '${bw}'`,
          elementId: r.id,
        });
      }
    }
    if (!isSimplePolygon(r.polygon)) {
      errors.push({
        severity: "error",
        code: "ROOM_POLYGON_INVALID",
        message: `Room '${r.id}' polygon is not simple or has zero area`,
        elementId: r.id,
      });
    } else if (signedArea(r.polygon) <= 0) {
      errors.push({
        severity: "error",
        code: "ROOM_POLYGON_NOT_CCW",
        message: `Room '${r.id}' polygon must be counter-clockwise`,
        elementId: r.id,
      });
    }
    const list = roomsByLevel.get(r.level) ?? [];
    list.push(r);
    roomsByLevel.set(r.level, list);
  }

  for (const [lvlId, list] of roomsByLevel.entries()) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const r1 = list[i]!;
        const r2 = list[j]!;
        if (polygonsOverlap(r1.polygon, r2.polygon)) {
          errors.push({
            severity: "error",
            code: "ROOMS_OVERLAP",
            message: `Rooms '${r1.id}' and '${r2.id}' overlap on level '${lvlId}'`,
            elementId: r2.id,
          });
        }
      }
    }
  }

  // Rule 6: Stairs fit check
  for (const st of hm.stairs ?? []) {
    if (!levelMap.has(st.fromLevel)) {
      errors.push({
        severity: "error",
        code: "MISSING_LEVEL_REF",
        message: `Stair '${st.id}' references unknown fromLevel '${st.fromLevel}'`,
        elementId: st.id,
      });
    }
    if (!levelMap.has(st.toLevel)) {
      errors.push({
        severity: "error",
        code: "MISSING_LEVEL_REF",
        message: `Stair '${st.id}' references unknown toLevel '${st.toLevel}'`,
        elementId: st.id,
      });
    }
    const fromL = levelMap.get(st.fromLevel);
    const toL = levelMap.get(st.toLevel);
    if (fromL && toL) {
      const riseTotal = toL.elevation - fromL.elevation;
      if (riseTotal <= 0) {
        errors.push({
          severity: "error",
          code: "STAIR_INVALID_LEVELS",
          message: `Stair '${st.id}' toLevel must be above fromLevel`,
          elementId: st.id,
        });
      } else {
        const tread = st.tread ?? 275;
        const maxRiser = 190;
        const risers = st.riser ? Math.round(riseTotal / st.riser) : Math.ceil(riseTotal / 175);
        const actualRiser = riseTotal / Math.max(1, risers);
        if (actualRiser > maxRiser) {
          warnings.push({
            severity: "warning",
            code: "STAIR_RISER_TOO_HIGH",
            message: `Stair '${st.id}' riser ${actualRiser.toFixed(1)} mm exceeds ${maxRiser} mm`,
            elementId: st.id,
          });
        }
        if (tread < 250) {
          warnings.push({
            severity: "warning",
            code: "STAIR_TREAD_TOO_SMALL",
            message: `Stair '${st.id}' tread ${tread} mm is below 250 mm`,
            elementId: st.id,
          });
        }
        const [minX, minY, maxX, maxY] = bboxOf(st.box);
        const boxLen = Math.max(maxX - minX, maxY - minY);
        const neededRun =
          st.kind === "straight"
            ? (risers - 1) * tread
            : Math.ceil((risers - 1) / 2) * tread + st.width;
        if (boxLen + 1 < neededRun) {
          warnings.push({
            severity: "warning",
            code: "STAIR_DOES_NOT_FIT",
            message: `Stair '${st.id}' needs ~${Math.round(neededRun)} mm run but box length is ${Math.round(boxLen)} mm`,
            elementId: st.id,
          });
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}
