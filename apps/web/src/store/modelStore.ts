import { create } from "zustand";
import type { HouseModel, Opening, Point2D, Wall } from "@sketchforge/schema";

export type EditorTool = "select" | "wall" | "door" | "window";

interface ModelState {
  model: HouseModel | null;
  history: HouseModel[];
  future: HouseModel[];
  selectedId: string | null;
  activeLevelId: string;
  tool: EditorTool;
  sketchImageUrl: string | null;
  sketchOpacity: number;

  setModel: (model: HouseModel, pushHistory?: boolean) => void;
  selectElement: (id: string | null) => void;
  setActiveLevel: (levelId: string) => void;
  setTool: (tool: EditorTool) => void;
  setSketchOverlay: (url: string | null, opacity?: number) => void;
  toggleDisplayUnits: () => void;
  setStylePreset: (preset: string) => void;
  toggleLock: (elementId: string) => void;
  addWall: (start: Point2D, end: Point2D) => void;
  addOpening: (wallId: string, kind: "door" | "window", offsetMm: number) => void;
  deleteElement: (elementId: string) => void;
  renameRoom: (roomId: string, name: string) => void;
  undo: () => void;
  redo: () => void;
}

function cloneModel(m: HouseModel): HouseModel {
  return structuredClone(m);
}

export const useModelStore = create<ModelState>((set, get) => ({
  model: null,
  history: [],
  future: [],
  selectedId: null,
  activeLevelId: "L0",
  tool: "select",
  sketchImageUrl: null,
  sketchOpacity: 0.35,

  setModel: (next, pushHistory = true) => {
    const prev = get().model;
    set({
      model: next,
      activeLevelId: next.levels[0]?.id ?? "L0",
      history: pushHistory && prev ? [...get().history.slice(-30), prev] : get().history,
      future: pushHistory ? [] : get().future,
    });
  },

  selectElement: (id) => set({ selectedId: id }),
  setActiveLevel: (levelId) => set({ activeLevelId: levelId }),
  setTool: (tool) => set({ tool }),
  setSketchOverlay: (url, opacity) =>
    set((s) => ({
      sketchImageUrl: url,
      sketchOpacity: opacity ?? s.sketchOpacity,
    })),

  toggleDisplayUnits: () => {
    const cur = get().model;
    if (!cur) return;
    const next = cloneModel(cur);
    next.displayUnits = cur.displayUnits === "ft_in" ? "metric" : "ft_in";
    get().setModel(next);
  },

  setStylePreset: (preset) => {
    const cur = get().model;
    if (!cur) return;
    const next = cloneModel(cur);
    next.style = { ...next.style, preset };
    get().setModel(next);
  },

  toggleLock: (elementId) => {
    const cur = get().model;
    if (!cur) return;
    const next = cloneModel(cur);
    const w = next.walls.find((x) => x.id === elementId);
    if (w) w.locked = !w.locked;
    const o = next.openings.find((x) => x.id === elementId);
    if (o) o.locked = !o.locked;
    const r = next.rooms.find((x) => x.id === elementId);
    if (r) r.locked = !r.locked;
    get().setModel(next);
  },

  addWall: (start, end) => {
    const cur = get().model;
    if (!cur) return;
    const len = Math.hypot(end[0] - start[0], end[1] - start[1]);
    if (len < 100) return;
    const next = cloneModel(cur);
    const newWall: Wall = {
      id: `w_u_${Date.now().toString(36)}`,
      level: get().activeLevelId,
      start,
      end,
      thickness: 115,
      kind: "interior",
      source: "user",
      confidence: 1,
    };
    next.walls.push(newWall);
    get().setModel(next);
    set({ selectedId: newWall.id });
  },

  addOpening: (wallId, kind, offsetMm) => {
    const cur = get().model;
    if (!cur) return;
    const wall = cur.walls.find((w) => w.id === wallId);
    if (!wall || wall.locked) return;
    const wLen = Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1]);
    const width = kind === "door" ? 900 : 1200;
    if (wLen < width + 120) return;
    const clamped = Math.max(60, Math.min(offsetMm - width / 2, wLen - width - 60));

    const next = cloneModel(cur);
    const op: Opening = {
      id: `o_u_${Date.now().toString(36)}`,
      wall: wallId,
      kind,
      subtype: kind === "door" ? "single" : "casement",
      offset: Math.round(clamped),
      offsetMode: "absolute",
      width,
      height: kind === "door" ? 2100 : 1200,
      sill: kind === "door" ? 0 : 900,
      swing: kind === "door" ? "left_in" : "none",
      source: "user",
      confidence: 1,
    };
    next.openings.push(op);
    get().setModel(next);
    set({ selectedId: op.id });
  },

  renameRoom: (roomId, name) => {
    const { model } = get();
    if (!model) return;
    const next = cloneModel(model);
    const room = next.rooms.find((r) => r.id === roomId);
    if (!room || room.locked) return;
    room.name = name;
    room.labelText = name;
    room.source = "user";
    get().setModel(next);
  },

  deleteElement: (elementId) => {
    const cur = get().model;
    if (!cur) return;
    const w = cur.walls.find((x) => x.id === elementId);
    if (w?.locked) return;
    const o = cur.openings.find((x) => x.id === elementId);
    if (o?.locked) return;
    if (cur.rooms.find((x) => x.id === elementId)?.locked) return;

    const next = cloneModel(cur);
    next.walls = next.walls.filter((x) => x.id !== elementId);
    next.rooms = next.rooms.filter((x) => x.id !== elementId);
    next.openings = next.openings.filter((x) => x.id !== elementId && x.wall !== elementId);
    get().setModel(next);
    set({ selectedId: null });
  },

  undo: () => {
    const { history, model, future } = get();
    if (history.length === 0 || !model) return;
    const prev = history[history.length - 1]!;
    set({
      model: prev,
      history: history.slice(0, -1),
      future: [model, ...future],
    });
  },

  redo: () => {
    const { history, model, future } = get();
    if (future.length === 0 || !model) return;
    const next = future[0]!;
    set({
      model: next,
      history: [...history, model],
      future: future.slice(1),
    });
  },
}));
