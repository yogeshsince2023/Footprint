"use client";

import React, { useState } from "react";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { buildScene } from "@sketchforge/geometry";
import { STYLE_PRESETS } from "@sketchforge/materials";
import type { HouseModel } from "@sketchforge/schema";
import { useModelStore } from "@/store/modelStore";
import { Plan2DCanvas } from "@/components/Plan2DCanvas";
import { Viewport3D } from "@/components/Viewport3D";
import { QuestionPanel, type QuestionItem } from "@/components/QuestionPanel";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

const SAMPLE_MODEL: HouseModel = {
  schemaVersion: "1.0",
  id: "hm_demo_1bhk",
  projectId: "prj_demo",
  region: "IN",
  displayUnits: "ft_in",
  conventions: { roomSizes: "clear" },
  levels: [
    {
      id: "L0",
      name: "Ground Floor",
      index: 0,
      elevation: 450,
      floorToFloor: 3050,
      slabThickness: 150,
      isRoof: false,
    },
  ],
  walls: [
    { id: "w_1", level: "L0", start: [0, 0], end: [7315, 0], thickness: 230, kind: "exterior" },
    { id: "w_2", level: "L0", start: [7315, 0], end: [7315, 6705], thickness: 230, kind: "exterior" },
    { id: "w_3", level: "L0", start: [7315, 6705], end: [0, 6705], thickness: 230, kind: "exterior" },
    { id: "w_4", level: "L0", start: [0, 6705], end: [0, 0], thickness: 230, kind: "exterior" },
    { id: "w_5", level: "L0", start: [3658, 0], end: [3658, 6705], thickness: 115, kind: "interior" },
  ],
  openings: [
    {
      id: "o_1",
      wall: "w_1",
      kind: "door",
      subtype: "single",
      offset: 1200,
      offsetMode: "absolute",
      width: 1050,
      height: 2100,
      sill: 0,
      swing: "left_in",
    },
    {
      id: "o_2",
      wall: "w_1",
      kind: "window",
      subtype: "casement",
      offset: 4500,
      offsetMode: "absolute",
      width: 1500,
      height: 1200,
      sill: 900,
      chajja: { depth: 600, overhangSides: 150 },
    },
  ],
  rooms: [
    {
      id: "r_1",
      level: "L0",
      name: "Living Room",
      type: "living",
      polygon: [
        [115, 115],
        [3600.5, 115],
        [3600.5, 6590],
        [115, 6590],
      ],
    },
    {
      id: "r_2",
      level: "L0",
      name: "Bedroom",
      type: "bedroom",
      polygon: [
        [3715.5, 115],
        [7200, 115],
        [7200, 6590],
        [3715.5, 6590],
      ],
    },
  ],
  roofs: [
    {
      id: "rf_1",
      level: "L0",
      kind: "flat",
      polygon: [
        [-115, -115],
        [7430, -115],
        [7430, 6820],
        [-115, 6820],
      ],
      parapetHeight: 1000,
    },
  ],
  style: { preset: "contemporary_indian" },
};

export default function StudioPage() {
  const {
    model,
    selectedId,
    tool,
    history,
    future,
    setModel,
    setTool,
    setSketchOverlay,
    toggleDisplayUnits,
    setStylePreset,
    toggleLock,
    deleteElement,
    undo,
    redo,
  } = useModelStore();

  const [statusMsg, setStatusMsg] = useState<string>("Ready");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<boolean>(false);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<QuestionItem[]>([]);

  const handleUploadSketch = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSketchOverlay(URL.createObjectURL(file), 0.35);
    setStatusMsg("Uploading & analysing sketch...");
    setErrorMsg(null);
    setBusy(true);
    try {
      const pRes = await fetch(`${API_URL}/v1/projects`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: file.name }),
      });
      if (!pRes.ok) throw new Error(`Create project failed (${pRes.status})`);
      const proj = await pRes.json();
      setProjectId(proj.id);

      const fd = new FormData();
      fd.append("file", file);
      const sRes = await fetch(`${API_URL}/v1/projects/${proj.id}/sketches`, {
        method: "POST",
        body: fd,
      });
      if (!sRes.ok) throw new Error(`Upload failed (${sRes.status})`);
      const sk = await sRes.json();

      const aRes = await fetch(`${API_URL}/v1/sketches/${sk.id}/analyse`, { method: "POST" });
      if (!aRes.ok) throw new Error(`Analyse failed (${aRes.status})`);
      const an = await aRes.json();
      setModel(an.model);
      setQuestions(an.questions || []);
      setStatusMsg(`Analysed (${an.questions?.length ?? 0} questions)`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "API unavailable";
      setErrorMsg(`${msg} — loaded demo 1BHK`);
      setModel(SAMPLE_MODEL);
    } finally {
      setBusy(false);
    }
  };

  const handleAnswerQuestion = async (questionId: string, value: unknown, skip: boolean) => {
    if (!projectId) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`${API_URL}/v1/projects/${projectId}/questions/${questionId}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ value, skip }),
      });
      if (!res.ok) throw new Error(`Answer failed (${res.status})`);
      const data = await res.json();
      setModel(data.model);
      setQuestions(data.questions || []);
      setStatusMsg(`Updated (${data.questions?.length ?? 0} questions left)`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to apply answer");
    } finally {
      setBusy(false);
    }
  };

  const handleSolve = async () => {
    if (!model) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`${API_URL}/v1/models/${model.id}/solve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(model),
      });
      if (!res.ok) throw new Error(`Solve failed (${res.status})`);
      const data = await res.json();
      setModel(data.model);
      setQuestions(data.questions || []);
      setStatusMsg(`Solved in ${data.elapsedMs} ms`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Solve failed");
    } finally {
      setBusy(false);
    }
  };

  const handleExportGLB = () => {
    if (!model) return;
    const scene = buildScene(model);
    const exporter = new GLTFExporter();
    exporter.parse(
      scene,
      (res) => {
        const blob = new Blob([res as ArrayBuffer], { type: "model/gltf-binary" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `${model.id}.glb`;
        a.click();
      },
      () => setErrorMsg("GLB export failed"),
      { binary: true },
    );
  };

  return (
    <div className="flex h-screen flex-col bg-zinc-950 text-zinc-100">
      {/* Top Toolbar */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 px-4 py-2">
        <div className="flex items-center gap-3">
          <span className="font-semibold tracking-tight text-sky-400">SketchForge 3D</span>
          <button
            onClick={() => setModel(SAMPLE_MODEL)}
            className="rounded bg-zinc-800 px-2.5 py-1 text-xs hover:bg-zinc-700"
          >
            Load Demo 1BHK
          </button>
          <label className="cursor-pointer rounded bg-sky-600 px-2.5 py-1 text-xs font-medium hover:bg-sky-500">
            Upload Sketch
            <input type="file" accept="image/*" className="hidden" onChange={handleUploadSketch} />
          </label>
        </div>

        {/* Tools */}
        <div className="flex items-center gap-1">
          {(["select", "wall", "door", "window"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTool(t)}
              className={`rounded px-2.5 py-1 text-xs capitalize ${
                tool === t ? "bg-sky-600 text-white" : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
              }`}
            >
              {t}
            </button>
          ))}
          <span className="mx-1 h-4 w-px bg-zinc-800" />
          <button
            onClick={undo}
            disabled={history.length === 0}
            className="rounded bg-zinc-800 px-2 py-1 text-xs disabled:opacity-40"
          >
            Undo
          </button>
          <button
            onClick={redo}
            disabled={future.length === 0}
            className="rounded bg-zinc-800 px-2 py-1 text-xs disabled:opacity-40"
          >
            Redo
          </button>
          {selectedId && (
            <>
              <button
                onClick={() => toggleLock(selectedId)}
                className="rounded bg-amber-700/60 px-2 py-1 text-xs hover:bg-amber-700"
              >
                Lock
              </button>
              <button
                onClick={() => deleteElement(selectedId)}
                className="rounded bg-red-700/60 px-2 py-1 text-xs hover:bg-red-700"
              >
                Delete
              </button>
            </>
          )}
        </div>

        {/* Settings & Export */}
        <div className="flex items-center gap-2 text-xs">
          {model && (
            <>
              <button
                onClick={toggleDisplayUnits}
                className="rounded bg-zinc-800 px-2 py-1 hover:bg-zinc-700"
              >
                Units: {model.displayUnits === "ft_in" ? "ft-in" : "metric"}
              </button>
              <select
                value={model.style?.preset ?? "contemporary_indian"}
                onChange={(e) => setStylePreset(e.target.value)}
                className="rounded bg-zinc-800 px-2 py-1"
              >
                {Object.values(STYLE_PRESETS).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <button
                onClick={handleExportGLB}
                className="rounded bg-emerald-600 px-2.5 py-1 font-medium hover:bg-emerald-500"
              >
                Export GLB
              </button>
            </>
          )}
          <span className="text-zinc-400">{statusMsg}</span>
        </div>
      </header>

      {errorMsg && (
        <div className="border-b border-red-900/60 bg-red-950/60 px-4 py-1 text-xs text-red-300">
          {errorMsg}
        </div>
      )}

      {/* Split View: 2D | 3D */}
      <div className="grid flex-1 grid-cols-1 overflow-hidden md:grid-cols-2">
        <div className="border-r border-zinc-800">
          <Plan2DCanvas />
        </div>
        <div>
          <Viewport3D />
        </div>
      </div>

      {/* Question Panel */}
      <QuestionPanel
        questions={questions}
        onAnswer={handleAnswerQuestion}
        onSolve={handleSolve}
        busy={busy}
      />
    </div>
  );
}
