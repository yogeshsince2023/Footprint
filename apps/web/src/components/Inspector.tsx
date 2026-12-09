"use client";

import React, { useEffect, useState } from "react";
import type { Point2D } from "@sketchforge/schema";
import { useModelStore } from "@/store/modelStore";
import { formatLength } from "@/lib/units";

export interface Finding {
  code: string;
  severity: "error" | "warning";
  message: string;
  targets: string[];
}

function areaM2(poly: Point2D[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i]!;
    const [x2, y2] = poly[(i + 1) % poly.length]!;
    a += x1 * y2 - x2 * y1;
  }
  return Math.abs(a) / 2 / 1e6;
}

const fmtArea = (m2: number, units: "ft_in" | "metric") =>
  units === "metric" ? `${m2.toFixed(1)} m²` : `${Math.round(m2 * 10.7639)} sq ft`;

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-dashed border-rule py-1.5 text-sm">
      <span className="text-ink-3">{k}</span>
      <span className="text-right font-mono text-ink">{v}</span>
    </div>
  );
}

function Provenance({ source, confidence }: { source?: string; confidence?: number }) {
  if (!source) return null;
  const low = source === "ai" && (confidence ?? 1) < 0.6;
  return (
    <span
      className={`rounded-sm px-1.5 py-0.5 font-mono text-[10px] uppercase ${
        low ? "bg-warn/15 text-warn" : source === "user" ? "bg-blue/10 text-blue" : "bg-paper-2 text-ink-2"
      }`}
    >
      {source}
      {source === "ai" && confidence !== undefined ? ` · ${Math.round(confidence * 100)}%` : ""}
    </span>
  );
}

export function Inspector({ findings = [] }: { findings?: Finding[] }) {
  const { model, selectedId, selectElement, toggleLock, deleteElement, renameRoom } = useModelStore();
  const units = model?.displayUnits ?? "ft_in";
  const wall = model?.walls.find((w) => w.id === selectedId);
  const room = model?.rooms.find((r) => r.id === selectedId);
  const opening = model?.openings.find((o) => o.id === selectedId);
  const el = wall ?? room ?? opening;
  const [name, setName] = useState("");

  useEffect(() => setName(room?.name ?? ""), [room?.id, room?.name]);

  if (!model) return null;
  const rooms = model.rooms;
  const total = rooms.reduce((s, r) => s + areaM2(r.polygon), 0);

  return (
    <div className="flex flex-col gap-5 p-5">
      <section>
        <h3 className="mb-2 font-mono text-[10px] tracking-wider text-ink-3 uppercase">Selection</h3>
        {!el && <p className="text-sm text-ink-2">Click a wall, room or opening in the plan or the 3D view.</p>}

        {el && (
          <div className="rise rounded-md border border-rule bg-sheet p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="font-display text-xl text-ink capitalize">
                {wall ? `${wall.kind} wall` : room ? room.name : `${opening!.kind.replace(/_/g, " ")}`}
              </span>
              <Provenance source={el.source} confidence={el.confidence} />
            </div>

            {wall && (
              <>
                <Row k="Length" v={formatLength(Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1]), units)} />
                <Row k="Thickness" v={`${Math.round(wall.thickness)} mm`} />
                <Row k="Openings" v={model.openings.filter((o) => o.wall === wall.id).length} />
              </>
            )}

            {room && (
              <>
                <form
                  className="mb-1 flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (name.trim()) renameRoom(room.id, name.trim());
                  }}
                >
                  <input
                    value={name}
                    disabled={room.locked}
                    onChange={(e) => setName(e.target.value)}
                    aria-label="Room name"
                    className="min-w-0 flex-1 rounded border border-rule bg-paper px-2 py-1 text-sm focus:border-ink focus:outline-none"
                  />
                  <button
                    disabled={room.locked || name.trim() === room.name}
                    className="rounded bg-ink px-2.5 text-xs text-sheet disabled:opacity-30"
                  >
                    Rename
                  </button>
                </form>
                <Row k="Type" v={room.type} />
                <Row k="Area" v={fmtArea(areaM2(room.polygon), units)} />
              </>
            )}

            {opening && (
              <>
                <Row k="Width" v={formatLength(opening.width, units)} />
                <Row k="Height" v={formatLength(opening.height, units)} />
                <Row k="Sill" v={formatLength(opening.sill, units)} />
                <Row k="Type" v={opening.subtype} />
              </>
            )}

            <div className="mt-3 flex gap-2">
              <button
                onClick={() => toggleLock(el.id)}
                className="flex-1 rounded border border-rule px-2 py-1.5 text-xs text-ink hover:border-ink"
              >
                {el.locked ? "Unlock" : "Lock (AI won't change it)"}
              </button>
              <button
                onClick={() => deleteElement(el.id)}
                disabled={el.locked}
                className="rounded border border-bad/40 px-3 py-1.5 text-xs text-bad hover:bg-bad hover:text-white disabled:opacity-30"
              >
                Delete
              </button>
            </div>
          </div>
        )}
      </section>

      <section>
        <div className="mb-2 flex items-baseline justify-between">
          <h3 className="font-mono text-[10px] tracking-wider text-ink-3 uppercase">Rooms</h3>
          <span className="font-mono text-[11px] text-ink-2">{fmtArea(total, units)} carpet</span>
        </div>
        <ul className="flex flex-col">
          {rooms.map((r) => (
            <li key={r.id}>
              <button
                onClick={() => selectElement(r.id)}
                className={`flex w-full items-baseline justify-between rounded px-2 py-1.5 text-left text-sm hover:bg-paper-2 ${
                  r.id === selectedId ? "bg-paper-2" : ""
                }`}
              >
                <span className={r.type === "unknown" ? "text-warn italic" : "text-ink"}>{r.name}</span>
                <span className="font-mono text-xs text-ink-2">{fmtArea(areaM2(r.polygon), units)}</span>
              </button>
            </li>
          ))}
          {rooms.length === 0 && <li className="text-sm text-ink-3">No closed rooms found yet.</li>}
        </ul>
      </section>

      {findings.length > 0 && (
        <section>
          <h3 className="mb-2 font-mono text-[10px] tracking-wider text-ink-3 uppercase">
            Design checks · {findings.length}
          </h3>
          <ul className="flex flex-col gap-1.5">
            {findings.map((f, i) => (
              <li key={`${f.code}-${i}`}>
                <button
                  onClick={() => f.targets[0] && selectElement(f.targets[0])}
                  className={`w-full rounded border-l-2 bg-sheet/60 px-2 py-1.5 text-left text-xs text-ink-2 hover:bg-paper-2 ${
                    f.severity === "error" ? "border-bad" : "border-warn"
                  }`}
                >
                  {f.message}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="grid grid-cols-3 gap-2 text-center">
        {[
          ["Walls", model.walls.length],
          ["Openings", model.openings.length],
          ["Floors", model.levels.length],
        ].map(([k, v]) => (
          <div key={k} className="rounded-md border border-rule bg-sheet/60 py-2">
            <div className="font-display text-2xl text-ink">{v}</div>
            <div className="font-mono text-[10px] text-ink-3 uppercase">{k}</div>
          </div>
        ))}
      </section>
    </div>
  );
}
