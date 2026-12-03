import * as THREE from "three";
import type { Level, Opening, Point2D, Wall } from "@sketchforge/schema";
import { getStylePreset } from "@sketchforge/materials";
import { getThreeMaterial } from "./materialsCache.js";

export interface WallFootprint {
  wallId: string;
  polygon: Point2D[];
  length: number;
  dir: Point2D;
  normal: Point2D;
}

interface IncidentEnd {
  wall: Wall;
  isStart: boolean;
  angle: number;
  dir: Point2D;
  halfT: number;
}

function nodeKey(p: Point2D): string {
  return `${Math.round(p[0] * 2) / 2},${Math.round(p[1] * 2) / 2}`;
}

function lineIntersection(
  p1: Point2D,
  d1: Point2D,
  p2: Point2D,
  d2: Point2D,
): Point2D | null {
  const det = d1[0] * d2[1] - d1[1] * d2[0];
  if (Math.abs(det) < 1e-6) return null;
  const dx = p2[0] - p1[0];
  const dy = p2[1] - p1[1];
  const t = (dx * d2[1] - dy * d2[0]) / det;
  return [p1[0] + t * d1[0], p1[1] + t * d1[1]];
}

export function resolveWallJunctions(walls: Wall[]): Map<string, WallFootprint> {
  const nonCurved = walls.filter((w) => !w.arc || Math.abs(w.arc.sagitta) < 1e-3);
  const nodeMap = new Map<string, { point: Point2D; ends: IncidentEnd[] }>();

  for (const w of nonCurved) {
    const dx = w.end[0] - w.start[0];
    const dy = w.end[1] - w.start[1];
    const len = Math.hypot(dx, dy);
    if (len < 1e-3) continue;

    const dirStart: Point2D = [dx / len, dy / len];
    const dirEnd: Point2D = [-dx / len, -dy / len];

    const kStart = nodeKey(w.start);
    if (!nodeMap.has(kStart)) nodeMap.set(kStart, { point: w.start, ends: [] });
    nodeMap.get(kStart)!.ends.push({
      wall: w,
      isStart: true,
      angle: Math.atan2(dirStart[1], dirStart[0]),
      dir: dirStart,
      halfT: w.thickness / 2,
    });

    const kEnd = nodeKey(w.end);
    if (!nodeMap.has(kEnd)) nodeMap.set(kEnd, { point: w.end, ends: [] });
    nodeMap.get(kEnd)!.ends.push({
      wall: w,
      isStart: false,
      angle: Math.atan2(dirEnd[1], dirEnd[0]),
      dir: dirEnd,
      halfT: w.thickness / 2,
    });
  }

  // Corners per wall: startLeft, startRight, endLeft, endRight (in wall's local start->end frame)
  const corners = new Map<
    string,
    { startLeft: Point2D; startRight: Point2D; endLeft: Point2D; endRight: Point2D }
  >();

  for (const w of nonCurved) {
    const dx = w.end[0] - w.start[0];
    const dy = w.end[1] - w.start[1];
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;
    const ht = w.thickness / 2;
    corners.set(w.id, {
      startLeft: [w.start[0] + nx * ht, w.start[1] + ny * ht],
      startRight: [w.start[0] - nx * ht, w.start[1] - ny * ht],
      endLeft: [w.end[0] + nx * ht, w.end[1] + ny * ht],
      endRight: [w.end[0] - nx * ht, w.end[1] - ny * ht],
    });
  }

  for (const { point, ends } of nodeMap.values()) {
    if (ends.length < 2) continue;
    ends.sort((a, b) => a.angle - b.angle);
    const n = ends.length;

    for (let i = 0; i < n; i++) {
      const curr = ends[i]!;
      const next = ends[(i + 1) % n]!;

      // Outgoing left normal of curr: [-curr.dir[1], curr.dir[0]]
      const currLeftN: Point2D = [-curr.dir[1], curr.dir[0]];
      // Outgoing right normal of next: [next.dir[1], -next.dir[0]]
      const nextRightN: Point2D = [next.dir[1], -next.dir[0]];

      const pCurr: Point2D = [
        point[0] + currLeftN[0] * curr.halfT,
        point[1] + currLeftN[1] * curr.halfT,
      ];
      const pNext: Point2D = [
        point[0] + nextRightN[0] * next.halfT,
        point[1] + nextRightN[1] * next.halfT,
      ];

      let inter = lineIntersection(pCurr, curr.dir, pNext, next.dir);
      const maxMitre = 3 * Math.max(curr.halfT, next.halfT);
      if (inter) {
        const dist = Math.hypot(inter[0] - point[0], inter[1] - point[1]);
        if (dist > maxMitre) {
          inter = null;
        }
      }

      if (inter) {
        const cCurr = corners.get(curr.wall.id)!;
        if (curr.isStart) cCurr.startLeft = inter;
        else cCurr.endRight = inter;

        const cNext = corners.get(next.wall.id)!;
        if (next.isStart) cNext.startRight = inter;
        else cNext.endLeft = inter;
      }
    }
  }

  const footprints = new Map<string, WallFootprint>();
  for (const w of nonCurved) {
    const c = corners.get(w.id);
    if (!c) continue;
    const dx = w.end[0] - w.start[0];
    const dy = w.end[1] - w.start[1];
    const len = Math.hypot(dx, dy);
    const dir: Point2D = [dx / len, dy / len];
    const normal: Point2D = [-dir[1], dir[0]];
    footprints.set(w.id, {
      wallId: w.id,
      polygon: [c.startRight, c.endRight, c.endLeft, c.startLeft],
      length: len,
      dir,
      normal,
    });
  }

  return footprints;
}

function createExtrudedFootprint(
  poly: Point2D[],
  yBottom: number,
  height: number,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  poly.forEach((pt, idx) => {
    if (idx === 0) shape.moveTo(pt[0], pt[1]);
    else shape.lineTo(pt[0], pt[1]);
  });
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
    steps: 1,
  });

  // ExtrudeGeometry extrudes along +Z from (x, y, 0..height).
  // Rotate -90 deg around X so (x, y, z) -> (x, z, -y), mapping plan Y -> -Z and extrusion -> +Y.
  geom.rotateX(-Math.PI / 2);
  geom.translate(0, yBottom, 0);

  // World-space box UVs in metres
  const pos = geom.attributes.position!;
  const norm = geom.attributes.normal!;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) * 0.001;
    const y = pos.getY(i) * 0.001;
    const z = pos.getZ(i) * 0.001;
    const nx = Math.abs(norm.getX(i));
    const nz = Math.abs(norm.getZ(i));
    if (nx > nz) {
      uv[i * 2] = z;
      uv[i * 2 + 1] = y;
    } else {
      uv[i * 2] = x;
      uv[i * 2 + 1] = y;
    }
  }
  geom.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

function buildCurvedWallMeshes(
  wall: Wall,
  yBottom: number,
  wallHeight: number,
  mat: THREE.Material,
  group: THREE.Group,
): void {
  const sagitta = wall.arc?.sagitta ?? 0;
  const dx = wall.end[0] - wall.start[0];
  const dy = wall.end[1] - wall.start[1];
  const chord = Math.hypot(dx, dy);
  if (chord < 1e-3) return;

  const mx = (wall.start[0] + wall.end[0]) / 2;
  const my = (wall.start[1] + wall.end[1]) / 2;
  const nx = -dy / chord;
  const ny = dx / chord;

  // Quadratic Bezier control point for sagitta at t=0.5 -> ctrl = mid + 2*sagitta*normal
  const cx = mx + 2 * sagitta * nx;
  const cy = my + 2 * sagitta * ny;

  const segments = 16;
  const centerPts: Point2D[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const u = 1 - t;
    centerPts.push([
      u * u * wall.start[0] + 2 * u * t * cx + t * t * wall.end[0],
      u * u * wall.start[1] + 2 * u * t * cy + t * t * wall.end[1],
    ]);
  }

  const ht = wall.thickness / 2;
  const leftPts: Point2D[] = [];
  const rightPts: Point2D[] = [];
  for (let i = 0; i < centerPts.length; i++) {
    const prev = centerPts[Math.max(0, i - 1)]!;
    const next = centerPts[Math.min(centerPts.length - 1, i + 1)]!;
    const tx = next[0] - prev[0];
    const ty = next[1] - prev[1];
    const tlen = Math.hypot(tx, ty) || 1;
    const pnx = -ty / tlen;
    const pny = tx / tlen;
    leftPts.push([centerPts[i]![0] + pnx * ht, centerPts[i]![1] + pny * ht]);
    rightPts.push([centerPts[i]![0] - pnx * ht, centerPts[i]![1] - pny * ht]);
  }

  const poly: Point2D[] = [...rightPts, ...leftPts.reverse()];
  const geom = createExtrudedFootprint(poly, yBottom, wallHeight);
  const mesh = new THREE.Mesh(geom, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData = { elementId: wall.id, elementType: "wall", levelId: wall.level };
  group.add(mesh);
}

export function buildLevelWalls(
  level: Level,
  walls: Wall[],
  openings: Opening[],
  stylePresetId?: string,
): THREE.Group {
  const group = new THREE.Group();
  group.name = `walls_${level.id}`;

  const preset = getStylePreset(stylePresetId);
  const footprints = resolveWallJunctions(walls);

  const openingsByWall = new Map<string, Opening[]>();
  for (const o of openings) {
    const arr = openingsByWall.get(o.wall) ?? [];
    arr.push(o);
    openingsByWall.set(o.wall, arr);
  }

  for (const w of walls) {
    const defaultMatId =
      w.kind === "exterior"
        ? preset.slots.wallExterior
        : w.kind === "parapet"
          ? preset.slots.parapet
          : preset.slots.wallInterior;
    const matId = w.materials?.sideA ?? defaultMatId;
    const mat = getThreeMaterial(matId);

    const yBottom = level.elevation + (w.baseOffset ?? 0);
    const wallHeight = w.height ?? level.floorToFloor - level.slabThickness;

    if (w.arc && Math.abs(w.arc.sagitta) >= 1e-3) {
      buildCurvedWallMeshes(w, yBottom, wallHeight, mat, group);
      continue;
    }

    const fp = footprints.get(w.id);
    if (!fp) continue;

    const wallOpenings = (openingsByWall.get(w.id) ?? []).slice().sort((a, b) => {
      const oa = a.offsetMode === "ratio" ? a.offset * fp.length : a.offset;
      const ob = b.offsetMode === "ratio" ? b.offset * fp.length : b.offset;
      return oa - ob;
    });

    if (wallOpenings.length === 0) {
      const geom = createExtrudedFootprint(fp.polygon, yBottom, wallHeight);
      const mesh = new THREE.Mesh(geom, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData = { elementId: w.id, elementType: "wall", levelId: level.id };
      group.add(mesh);
      continue;
    }

    // Split wall along centre-line at openings
    const ht = w.thickness / 2;
    const makeSegmentPoly = (s0: number, s1: number, isFirst: boolean, isLast: boolean): Point2D[] => {
      if (isFirst && isLast) return fp.polygon;
      const p0: Point2D = [w.start[0] + fp.dir[0] * s0, w.start[1] + fp.dir[1] * s0];
      const p1: Point2D = [w.start[0] + fp.dir[0] * s1, w.start[1] + fp.dir[1] * s1];
      const sr = isFirst ? fp.polygon[0]! : ([p0[0] - fp.normal[0] * ht, p0[1] - fp.normal[1] * ht] as Point2D);
      const er = isLast ? fp.polygon[1]! : ([p1[0] - fp.normal[0] * ht, p1[1] - fp.normal[1] * ht] as Point2D);
      const el = isLast ? fp.polygon[2]! : ([p1[0] + fp.normal[0] * ht, p1[1] + fp.normal[1] * ht] as Point2D);
      const sl = isFirst ? fp.polygon[3]! : ([p0[0] + fp.normal[0] * ht, p0[1] + fp.normal[1] * ht] as Point2D);
      return [sr, er, el, sl];
    };

    let cursor = 0;
    for (let idx = 0; idx < wallOpenings.length; idx++) {
      const op = wallOpenings[idx]!;
      const oStart = op.offsetMode === "ratio" ? op.offset * fp.length : op.offset;
      const oEnd = oStart + op.width;

      if (oStart > cursor + 1) {
        const segPoly = makeSegmentPoly(cursor, oStart, cursor === 0, false);
        const mesh = new THREE.Mesh(createExtrudedFootprint(segPoly, yBottom, wallHeight), mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData = { elementId: w.id, elementType: "wall", levelId: level.id };
        group.add(mesh);
      }

      const opPoly = makeSegmentPoly(oStart, oEnd, false, false);
      if (op.sill > 1) {
        const sillMesh = new THREE.Mesh(createExtrudedFootprint(opPoly, yBottom, op.sill), mat);
        sillMesh.castShadow = true;
        sillMesh.receiveShadow = true;
        sillMesh.userData = { elementId: w.id, elementType: "wall", levelId: level.id };
        group.add(sillMesh);
      }
      const lintelY = op.sill + op.height;
      if (wallHeight - lintelY > 1) {
        const lintelMesh = new THREE.Mesh(
          createExtrudedFootprint(opPoly, yBottom + lintelY, wallHeight - lintelY),
          mat,
        );
        lintelMesh.castShadow = true;
        lintelMesh.receiveShadow = true;
        lintelMesh.userData = { elementId: w.id, elementType: "wall", levelId: level.id };
        group.add(lintelMesh);
      }

      cursor = oEnd;
    }

    if (fp.length > cursor + 1) {
      const tailPoly = makeSegmentPoly(cursor, fp.length, false, true);
      const mesh = new THREE.Mesh(createExtrudedFootprint(tailPoly, yBottom, wallHeight), mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData = { elementId: w.id, elementType: "wall", levelId: level.id };
      group.add(mesh);
    }
  }

  return group;
}
