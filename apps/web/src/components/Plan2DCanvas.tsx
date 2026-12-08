"use client";

import React, { useMemo, useRef, useState } from "react";
import type { Point2D, Wall } from "@sketchforge/schema";
import { useModelStore } from "@/store/modelStore";
import { formatLength } from "@/lib/units";

function confidenceColor(conf?: number, selected?: boolean): string {
  if (selected) return "#2b6c8f";
  if (conf === undefined || conf >= 0.8) return "#1b2a3a";
  if (conf >= 0.6) return "#c58a14";
  return "#c2361b";
}

export function Plan2DCanvas() {
  const {
    model,
    activeLevelId,
    selectedId,
    tool,
    selectElement,
    addWall,
    addOpening,
  } = useModelStore();

  const svgRef = useRef<SVGSVGElement | null>(null);
  const [drawStart, setDrawStart] = useState<Point2D | null>(null);
  const [cursorPt, setCursorPt] = useState<Point2D | null>(null);

  const levelWalls = useMemo(
    () => (model?.walls ?? []).filter((w) => w.level === activeLevelId),
    [model, activeLevelId],
  );
  const levelRooms = useMemo(
    () => (model?.rooms ?? []).filter((r) => r.level === activeLevelId),
    [model, activeLevelId],
  );
  const levelOpenings = useMemo(() => {
    const wallIds = new Set(levelWalls.map((w) => w.id));
    return (model?.openings ?? []).filter((o) => wallIds.has(o.wall));
  }, [model, levelWalls]);

  const viewBox = useMemo(() => {
    if (levelWalls.length === 0) return { minX: -1000, minY: -1000, width: 12000, height: 10000 };
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const w of levelWalls) {
      minX = Math.min(minX, w.start[0], w.end[0]);
      minY = Math.min(minY, w.start[1], w.end[1]);
      maxX = Math.max(maxX, w.start[0], w.end[0]);
      maxY = Math.max(maxY, w.start[1], w.end[1]);
    }
    const pad = 1500;
    return {
      minX: minX - pad,
      minY: -(maxY + pad),
      width: Math.max(4000, maxX - minX + pad * 2),
      height: Math.max(4000, maxY - minY + pad * 2),
    };
  }, [levelWalls]);
  // Labels track the drawing's size so they stay readable on small and large plans alike.
  const labelMm = Math.max(viewBox.width, viewBox.height) * 0.025;

  const clientToPlan = (e: React.MouseEvent<SVGSVGElement>): Point2D => {
    const svg = svgRef.current;
    if (!svg) return [0, 0];
    const rect = svg.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    const x = viewBox.minX + nx * viewBox.width;
    const svgY = viewBox.minY + ny * viewBox.height;
    return [Math.round(x / 50) * 50, Math.round(-svgY / 50) * 50];
  };

  const snapAngle = (start: Point2D, pt: Point2D): Point2D => {
    const dx = pt[0] - start[0];
    const dy = pt[1] - start[1];
    const dist = Math.hypot(dx, dy);
    if (dist < 100) return pt;
    const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
    const snappedDeg = Math.round(deg / 45) * 45;
    if (Math.abs(deg - snappedDeg) < 8) {
      const rad = (snappedDeg * Math.PI) / 180;
      return [
        Math.round((start[0] + Math.cos(rad) * dist) / 50) * 50,
        Math.round((start[1] + Math.sin(rad) * dist) / 50) * 50,
      ];
    }
    return pt;
  };

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (tool === "wall") {
      const pt = clientToPlan(e);
      if (!drawStart) {
        setDrawStart(pt);
        setCursorPt(pt);
      } else {
        addWall(drawStart, snapAngle(drawStart, pt));
        setDrawStart(null);
        setCursorPt(null);
      }
      return;
    }
    if (e.target === svgRef.current) {
      selectElement(null);
    }
  };

  const handleWallClick = (e: React.MouseEvent, w: Wall) => {
    e.stopPropagation();
    if (tool === "door" || tool === "window") {
      const pt = clientToPlan(e as unknown as React.MouseEvent<SVGSVGElement>);
      const dx = w.end[0] - w.start[0];
      const dy = w.end[1] - w.start[1];
      const len = Math.hypot(dx, dy) || 1;
      const proj = ((pt[0] - w.start[0]) * dx + (pt[1] - w.start[1]) * dy) / len;
      addOpening(w.id, tool, proj);
      return;
    }
    selectElement(w.id);
  };

  if (!model) {
    return (
      <div className="flex h-full items-center justify-center font-mono text-xs text-ink-3">
        No plan loaded.
      </div>
    );
  }

  const wallMap = new Map(levelWalls.map((w) => [w.id, w]));

  return (
    <div className="relative h-full w-full select-none drafting-grid">
      <svg
        ref={svgRef}
        className="h-full w-full cursor-crosshair"
        viewBox={`${viewBox.minX} ${viewBox.minY} ${viewBox.width} ${viewBox.height}`}
        onClick={handleSvgClick}
        onMouseMove={(e) => {
          if (tool === "wall" && drawStart) {
            setCursorPt(snapAngle(drawStart, clientToPlan(e)));
          }
        }}
      >
        {/* Rooms */}
        {levelRooms.map((r) => {
          const pts = r.polygon.map(([x, y]) => `${x},${-y}`).join(" ");
          const cx = r.polygon.reduce((s, p) => s + p[0], 0) / r.polygon.length;
          const cy = r.polygon.reduce((s, p) => s + p[1], 0) / r.polygon.length;
          const xs = r.polygon.map((p) => p[0]);
          const ys = r.polygon.map((p) => p[1]);
          const rw = Math.max(...xs) - Math.min(...xs);
          const rl = Math.max(...ys) - Math.min(...ys);
          const isSel = selectedId === r.id;
          return (
            <g key={r.id} onClick={(e) => { e.stopPropagation(); selectElement(r.id); }}>
              <polygon
                points={pts}
                fill={isSel ? "rgba(43,108,143,0.14)" : r.type === "unknown" ? "rgba(197,138,20,0.08)" : "rgba(251,249,243,0.75)"}
                stroke={isSel ? "#2b6c8f" : "transparent"}
                strokeWidth={30}
              />
              <text
                x={cx}
                y={-cy}
                textAnchor="middle"
                fill="#1b2a3a"
                fontSize={labelMm}
                fontFamily="var(--font-instrument-serif), Georgia, serif"
              >
                {r.name}
              </text>
              <text
                x={cx}
                y={-cy + labelMm * 0.9}
                textAnchor="middle"
                fill="#4a5866"
                fontSize={labelMm * 0.56}
                fontFamily="var(--font-plex-mono), monospace"
              >
                {formatLength(rw, model.displayUnits)} × {formatLength(rl, model.displayUnits)}
              </text>
            </g>
          );
        })}

        {/* Walls */}
        {levelWalls.map((w) => {
          const isSel = selectedId === w.id;
          const col = confidenceColor(w.confidence, isSel);
          return (
            <g key={w.id} onClick={(e) => handleWallClick(e, w)} className="cursor-pointer">
              <line
                x1={w.start[0]}
                y1={-w.start[1]}
                x2={w.end[0]}
                y2={-w.end[1]}
                stroke={col}
                strokeWidth={w.thickness}
                strokeLinecap="square"
                opacity={0.88}
              />
              {w.locked && (
                <circle
                  cx={(w.start[0] + w.end[0]) / 2}
                  cy={-(w.start[1] + w.end[1]) / 2}
                  r={110}
                  fill="#d9481c"
                />
              )}
            </g>
          );
        })}

        {/* Openings */}
        {levelOpenings.map((op) => {
          const w = wallMap.get(op.wall);
          if (!w) return null;
          const dx = w.end[0] - w.start[0];
          const dy = w.end[1] - w.start[1];
          const len = Math.hypot(dx, dy) || 1;
          const ux = dx / len;
          const uy = dy / len;
          const off = op.offsetMode === "ratio" ? op.offset * len : op.offset;
          const x1 = w.start[0] + ux * off;
          const y1 = w.start[1] + uy * off;
          const x2 = x1 + ux * op.width;
          const y2 = y1 + uy * op.width;
          const isSel = selectedId === op.id;
          return (
            <line
              key={op.id}
              x1={x1}
              y1={-y1}
              x2={x2}
              y2={-y2}
              stroke={isSel ? "#2b6c8f" : op.kind === "door" ? "#d9481c" : "#7fb2cc"}
              strokeWidth={w.thickness + 60}
              onClick={(e) => {
                e.stopPropagation();
                selectElement(op.id);
              }}
              className="cursor-pointer"
            />
          );
        })}

        {/* Active wall drawing preview */}
        {drawStart && cursorPt && (
          <line
            x1={drawStart[0]}
            y1={-drawStart[1]}
            x2={cursorPt[0]}
            y2={-cursorPt[1]}
            stroke="#2b6c8f"
            strokeWidth={115}
            strokeDasharray="150 100"
          />
        )}
      </svg>
    </div>
  );
}
