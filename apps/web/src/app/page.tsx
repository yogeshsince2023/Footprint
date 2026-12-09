"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import {
  AppWindow,
  Columns2,
  DoorOpen,
  Download,
  Box,
  MousePointer2,
  PenLine,
  Redo2,
  Square,
  Undo2,
  Upload,
} from "lucide-react";
import { buildScene } from "@sketchforge/geometry";
import { STYLE_PRESETS, getMaterialSpec } from "@sketchforge/materials";
import type { HouseModel } from "@sketchforge/schema";
import { useModelStore, type EditorTool } from "@/store/modelStore";
import { Plan2DCanvas } from "@/components/Plan2DCanvas";
import { Viewport3D } from "@/components/Viewport3D";
import { QuestionPanel, type QuestionItem } from "@/components/QuestionPanel";
import { Inspector, type Finding } from "@/components/Inspector";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
const SAMPLE_SKETCH = "/samples/hand-2bhk.jpg";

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

type View = "2d" | "split" | "3d";
type Tab = "questions" | "inspect" | "style";

async function apiError(res: Response, what: string): Promise<Error> {
  let detail = "";
  try {
    const body = await res.json();
    detail = typeof body?.detail === "string" ? body.detail : "";
  } catch {
    /* body was not JSON */
  }
  return new Error(detail ? `${what}: ${detail}` : `${what} failed (HTTP ${res.status})`);
}

function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export default function StudioPage() {
  const {
    model,
    tool,
    history,
    future,
    setModel,
    setTool,
    selectedId,
    toggleDisplayUnits,
    setStylePreset,
    undo,
    redo,
  } = useModelStore();

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [analysing, setAnalysing] = useState(false);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [projectName, setProjectName] = useState("Untitled");
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [answered, setAnswered] = useState(0);
  const [aiModel, setAiModel] = useState<string | null>(null);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [sketchUrl, setSketchUrl] = useState<string | null>(null);
  const [view, setView] = useState<View>("split");
  const [tab, setTab] = useState<Tab>("questions");
  const [dragOver, setDragOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  // Selecting something in the plan or 3D view shows it in the Inspector, unless a question is being answered.
  useEffect(() => {
    if (selectedId && tab === "style") setTab("inspect");
  }, [selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input, textarea, select")) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (!e.ctrlKey && !e.metaKey) {
        const map: Record<string, EditorTool> = { v: "select", w: "wall", d: "door", n: "window" };
        if (map[e.key]) setTool(map[e.key]!);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo, setTool]);

  const analyse = useCallback(
    async (file: File) => {
      if (!file.type.startsWith("image/")) {
        setError("That file is not an image. Upload a JPG or PNG photo of the sketch.");
        return;
      }
      setSketchUrl(URL.createObjectURL(file));
      setProjectName(file.name.replace(/\.[^.]+$/, ""));
      setError(null);
      setAnalysing(true);
      try {
        const pRes = await fetch(`${API_URL}/v1/projects`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: file.name }),
        });
        if (!pRes.ok) throw await apiError(pRes, "Create project");
        const proj = await pRes.json();

        const fd = new FormData();
        fd.append("file", file);
        const sRes = await fetch(`${API_URL}/v1/projects/${proj.id}/sketches`, { method: "POST", body: fd });
        if (!sRes.ok) throw await apiError(sRes, "Upload");
        const sk = await sRes.json();

        const aRes = await fetch(`${API_URL}/v1/sketches/${sk.id}/analyse`, { method: "POST" });
        if (!aRes.ok) throw await apiError(aRes, "Analysis");
        const an = await aRes.json();
        setProjectId(proj.id);
        setModel(an.model);
        setQuestions(an.questions ?? []);
        setAnswered(0);
        setAiModel(an.aiModel ?? null);
        setTab("questions");
        setView("split");
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setError(
          msg === "Failed to fetch"
            ? `Can't reach the analysis server at ${API_URL}. Start it with: uv run --directory apps/api uvicorn app.main:app --port 8000`
            : msg,
        );
      } finally {
        setAnalysing(false);
      }
    },
    [setModel],
  );

  const trySample = async () => {
    const blob = await (await fetch(SAMPLE_SKETCH)).blob();
    await analyse(new File([blob], "Sample 2BHK sketch.jpg", { type: blob.type || "image/jpeg" }));
  };

  const openDemo = () => {
    setProjectId(null);
    setQuestions([]);
    setAnswered(0);
    setAiModel(null);
    setSketchUrl(null);
    setProjectName("Demo 1BHK");
    setError(null);
    setModel(SAMPLE_MODEL);
    setTab("inspect");
  };

  const answer = async (questionId: string, value: unknown, skip: boolean) => {
    if (!projectId || !model) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/v1/projects/${projectId}/questions/${questionId}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ value, skip, model }),
      });
      if (!res.ok) throw await apiError(res, "Couldn't use that answer");
      const data = await res.json();
      setModel(data.model);
      setQuestions(data.questions ?? []);
      setAnswered((n) => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  // Design checks (door access, room sizes, overlaps) re-run a moment after any model change.
  useEffect(() => {
    if (!model || !projectId) return;
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`${API_URL}/v1/models/${model.id}/check`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(model),
        });
        if (res.ok) setFindings((await res.json()).findings ?? []);
      } catch {
        /* checks are advice; ignore network errors */
      }
    }, 400);
    return () => clearTimeout(t);
  }, [model, projectId]);

  const resolve = async () => {
    if (!model || !projectId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/v1/models/${model.id}/solve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(model),
      });
      if (!res.ok) throw await apiError(res, "Re-fit");
      const data = await res.json();
      setModel(data.model);
      setQuestions(data.questions ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const exportGLB = () => {
    if (!model) return;
    new GLTFExporter().parse(
      buildScene(model),
      (res) => download(new Blob([res as ArrayBuffer], { type: "model/gltf-binary" }), `${projectName}.glb`),
      () => setError("GLB export failed"),
      { binary: true },
    );
  };

  const exportDXF = async () => {
    if (!model || !projectId) return;
    try {
      const res = await fetch(`${API_URL}/v1/models/${model.id}/exports/dxf`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(model),
      });
      if (!res.ok) throw await apiError(res, "DXF export");
      download(await res.blob(), `${projectName}.dxf`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const exportJSON = () => {
    if (model) download(new Blob([JSON.stringify(model, null, 2)], { type: "application/json" }), `${projectName}.housemodel.json`);
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) void analyse(f);
  };

  const fileField = (
    <input
      ref={fileInput}
      type="file"
      accept="image/*"
      className="hidden"
      onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (f) void analyse(f);
      }}
    />
  );

  /* ---------- Analysing ---------- */
  if (analysing) {
    return (
      <main className="drafting-grid flex h-screen flex-col items-center justify-center gap-6 px-6">
        <div className="relative max-h-[60vh] overflow-hidden rounded-md border border-rule bg-sheet p-2 shadow-[0_20px_60px_-25px_rgb(27_42_58/0.45)]">
          {sketchUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={sketchUrl} alt="Your sketch" className="max-h-[56vh] w-auto rounded-sm opacity-90" />
          )}
          <div className="scan-line" />
        </div>
        <div className="text-center">
          <p className="font-display text-3xl text-ink">Reading your sketch…</p>
          <p className="mt-1 text-sm text-ink-2">Tracing walls, closing rooms, reading labels and dimensions.</p>
        </div>
      </main>
    );
  }

  /* ---------- Landing ---------- */
  if (!model) {
    return (
      <main
        className="drafting-grid paper-grain min-h-screen"
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
      >
        {fileField}
        <header className="flex items-center justify-between px-8 py-6">
          <Logo />
          <span className="font-mono text-[11px] tracking-wider text-ink-3 uppercase">Sketch → editable 3D</span>
        </header>

        <section className="mx-auto grid max-w-6xl gap-12 px-8 pt-8 pb-16 lg:grid-cols-[1.1fr_1fr] lg:items-center">
          <div className="rise">
            <p className="mb-4 font-mono text-xs tracking-wider text-pencil uppercase">For architects &amp; designers</p>
            <h1 className="font-display text-[clamp(44px,6vw,84px)] leading-[0.95] tracking-tight text-ink">
              Photograph the sketch.
              <br />
              <em className="text-pencil">Walk</em> through the house.
            </h1>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-ink-2">
              Upload a photo of a hand-drawn floor plan. SketchForge traces the walls and rooms, asks only for the
              numbers it can&apos;t read, and builds a dimension-correct 3D model you can edit and export.
            </p>

            <ol className="mt-10 grid max-w-lg grid-cols-4 gap-3 font-mono text-[11px] text-ink-2">
              {["Upload", "Review draft", "Answer a few", "Export"].map((s, i) => (
                <li key={s} className="border-t-2 border-ink pt-2" style={{ animationDelay: `${i * 80}ms` }}>
                  <span className="text-ink-3">0{i + 1}</span>
                  <br />
                  {s}
                </li>
              ))}
            </ol>
          </div>

          <div className="rise flex flex-col gap-3" style={{ animationDelay: "120ms" }}>
            <button
              onClick={() => fileInput.current?.click()}
              className={`group relative flex aspect-[4/3] flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed bg-sheet/80 transition ${
                dragOver ? "scale-[1.01] border-pencil bg-sheet" : "border-ink/30 hover:border-ink"
              }`}
            >
              <Upload className="h-8 w-8 text-ink transition group-hover:-translate-y-1" strokeWidth={1.5} />
              <span className="font-display text-3xl text-ink">Drop a sketch photo</span>
              <span className="text-sm text-ink-2">or click to choose · JPG or PNG</span>
              <CornerMarks />
            </button>

            {error && (
              <p role="alert" className="rounded-md border border-bad/30 bg-bad/5 px-3 py-2 text-sm text-bad">
                {error}
              </p>
            )}

            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={trySample}
                className="flex items-center gap-3 rounded-md border border-rule bg-sheet p-2 text-left transition hover:border-ink"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={SAMPLE_SKETCH} alt="" className="h-12 w-16 rounded-sm border border-rule object-cover" />
                <span className="text-sm leading-tight">
                  <span className="block font-medium text-ink">Try a sample sketch</span>
                  <span className="text-ink-3">Hand-drawn 2BHK</span>
                </span>
              </button>
              <button
                onClick={openDemo}
                className="flex items-center gap-3 rounded-md border border-rule bg-sheet p-2 text-left transition hover:border-ink"
              >
                <span className="flex h-12 w-16 items-center justify-center rounded-sm bg-ink text-sheet">
                  <Box className="h-5 w-5" strokeWidth={1.5} />
                </span>
                <span className="text-sm leading-tight">
                  <span className="block font-medium text-ink">Open a finished model</span>
                  <span className="text-ink-3">1BHK, no server needed</span>
                </span>
              </button>
            </div>

            <details className="rounded-md border border-rule bg-sheet/60 px-3 py-2 text-sm text-ink-2">
              <summary className="cursor-pointer text-ink">Tips for a good result</summary>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                <li>Shoot from straight above, in even light, with the whole sheet in frame.</li>
                <li>Close the walls: corners that meet make rooms the system can find.</li>
                <li>Write room names and at least one overall dimension, e.g. 30&apos;-0&quot;.</li>
                <li>Dark pen on white paper reads better than pencil.</li>
              </ul>
            </details>
          </div>
        </section>
      </main>
    );
  }

  /* ---------- Studio ---------- */
  const required = questions.filter((q) => q.required).length;
  const preset = model.style?.preset ?? "contemporary_indian";

  return (
    <div className="flex h-screen flex-col bg-paper text-ink">
      {fileField}
      <header className="flex items-center gap-4 border-b border-rule bg-sheet px-4 py-2">
        <button onClick={() => useModelStore.setState({ model: null })} title="Back to start">
          <Logo small />
        </button>
        <span className="h-5 w-px bg-rule" />
        <span className="max-w-[22ch] truncate font-display text-lg text-ink">{projectName}</span>
        {aiModel && (
          <span className="font-mono text-[10px] text-ink-3 uppercase">
            {aiModel === "mock" ? "offline analysis" : `read by ${aiModel}`}
          </span>
        )}

        <div className="mx-auto flex rounded-md border border-rule bg-paper p-0.5">
          {(
            [
              ["2d", "Plan", Square],
              ["split", "Split", Columns2],
              ["3d", "3D", Box],
            ] as const
          ).map(([v, label, Icon]) => (
            <button
              key={v}
              onClick={() => setView(v)}
              className={`flex items-center gap-1.5 rounded px-3 py-1 text-xs ${
                view === v ? "bg-ink text-sheet" : "text-ink-2 hover:text-ink"
              }`}
            >
              <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          <IconBtn title="Undo (Ctrl+Z)" onClick={undo} disabled={history.length === 0}>
            <Undo2 className="h-4 w-4" />
          </IconBtn>
          <IconBtn title="Redo (Ctrl+Shift+Z)" onClick={redo} disabled={future.length === 0}>
            <Redo2 className="h-4 w-4" />
          </IconBtn>
          <button
            onClick={toggleDisplayUnits}
            className="ml-1 rounded border border-rule px-2 py-1 font-mono text-[11px] text-ink-2 hover:border-ink hover:text-ink"
            title="Switch display units"
          >
            {model.displayUnits === "ft_in" ? "ft-in" : "metric"}
          </button>
          <button
            onClick={() => fileInput.current?.click()}
            className="ml-2 flex items-center gap-1.5 rounded-md bg-ink px-3 py-1.5 text-xs font-medium text-sheet hover:bg-pencil"
          >
            <Upload className="h-3.5 w-3.5" /> New sketch
          </button>
        </div>
      </header>

      {aiModel === "mock" && (
        <div className="border-b border-warn/30 bg-warn/10 px-4 py-1.5 text-xs text-ink-2">
          <b className="text-ink">Offline analysis.</b> Walls and rooms come from image tracing; room names and written
          dimensions need the AI reader. Answer the questions on the right, or set <code className="font-mono">ANTHROPIC_API_KEY</code> on the API server
          for automatic labels.
        </div>
      )}
      {error && (
        <div role="alert" className="flex items-center justify-between border-b border-bad/30 bg-bad/5 px-4 py-1.5 text-xs text-bad">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="underline">
            dismiss
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        {/* Tool rail */}
        <nav className="flex w-12 flex-col items-center gap-1 border-r border-rule bg-sheet py-3" aria-label="Drawing tools">
          {(
            [
              ["select", "Select (V)", MousePointer2],
              ["wall", "Draw wall (W)", PenLine],
              ["door", "Add door (D)", DoorOpen],
              ["window", "Add window (N)", AppWindow],
            ] as const
          ).map(([t, label, Icon]) => (
            <button
              key={t}
              title={label}
              aria-label={label}
              aria-pressed={tool === t}
              onClick={() => setTool(t)}
              className={`flex h-9 w-9 items-center justify-center rounded-md transition ${
                tool === t ? "bg-ink text-sheet" : "text-ink-2 hover:bg-paper-2 hover:text-ink"
              }`}
            >
              <Icon className="h-4 w-4" strokeWidth={1.75} />
            </button>
          ))}
        </nav>

        {/* Canvases */}
        <main className={`grid min-w-0 flex-1 ${view === "split" ? "grid-cols-2" : "grid-cols-1"}`}>
          {view !== "3d" && (
            <div className="relative min-h-0 border-r border-rule">
              <Plan2DCanvas />
              <PaneLabel>Plan · {model.levels.length > 1 ? `${model.levels.length} floors` : "ground floor"}</PaneLabel>
            </div>
          )}
          {view !== "2d" && (
            <div className="relative min-h-0">
              <Viewport3D />
              <PaneLabel>3D · {STYLE_PRESETS[preset]?.name ?? preset}</PaneLabel>
            </div>
          )}
        </main>

        {/* Sidebar */}
        <aside className="flex w-[380px] shrink-0 flex-col border-l border-rule bg-sheet">
          <div className="flex border-b border-rule" role="tablist">
            {(
              [
                ["questions", `Questions${questions.length ? ` · ${questions.length}` : ""}`],
                ["inspect", "Inspect"],
                ["style", "Style & export"],
              ] as const
            ).map(([t, label]) => (
              <button
                key={t}
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={`relative flex-1 py-2.5 text-xs font-medium ${tab === t ? "text-ink" : "text-ink-3 hover:text-ink-2"}`}
              >
                {label}
                {t === "questions" && required > 0 && (
                  <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-pencil align-middle" />
                )}
                {tab === t && <span className="absolute inset-x-3 bottom-0 h-0.5 bg-ink" />}
              </button>
            ))}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {tab === "questions" &&
              (projectId ? (
                <QuestionPanel questions={questions} onAnswer={answer} busy={busy} answeredCount={answered} />
              ) : (
                <p className="p-5 text-sm text-ink-2">
                  This is a finished demo model, so there is nothing to ask. Upload a sketch to see the question flow.
                </p>
              ))}
            {tab === "inspect" && <Inspector findings={findings} />}
            {tab === "style" && (
              <div className="flex flex-col gap-6 p-5">
                <section>
                  <h3 className="mb-2 font-mono text-[10px] tracking-wider text-ink-3 uppercase">Style</h3>
                  <div className="grid grid-cols-2 gap-2">
                    {Object.values(STYLE_PRESETS).map((p) => (
                      <button
                        key={p.id}
                        onClick={() => setStylePreset(p.id)}
                        className={`rounded-md border p-2 text-left transition ${
                          preset === p.id ? "border-ink bg-paper" : "border-rule hover:border-ink-3"
                        }`}
                      >
                        <span className="mb-1.5 flex h-6 overflow-hidden rounded-sm">
                          {[p.slots.wallExterior, p.slots.floor, p.slots.openingFrame, p.slots.roofCover].map((m, i) => (
                            <span key={i} className="flex-1" style={{ background: getMaterialSpec(m).color }} />
                          ))}
                        </span>
                        <span className="text-xs text-ink">{p.name}</span>
                      </button>
                    ))}
                  </div>
                </section>

                <section>
                  <h3 className="mb-2 font-mono text-[10px] tracking-wider text-ink-3 uppercase">Export</h3>
                  <div className="flex flex-col gap-2">
                    <ExportBtn onClick={exportGLB} title="3D model · GLB" sub="SketchUp, Blender, Unreal, web viewers" />
                    <ExportBtn
                      onClick={exportDXF}
                      disabled={!projectId}
                      title="2D plan · DXF"
                      sub={projectId ? "AutoCAD, BricsCAD, LibreCAD" : "Needs the analysis server"}
                    />
                    <ExportBtn onClick={exportJSON} title="HouseModel · JSON" sub="The editable source of truth" />
                  </div>
                </section>

                {projectId && (
                  <section>
                    <h3 className="mb-2 font-mono text-[10px] tracking-wider text-ink-3 uppercase">Geometry</h3>
                    <button
                      onClick={resolve}
                      disabled={busy}
                      className="w-full rounded-md border border-rule px-3 py-2 text-left text-sm hover:border-ink disabled:opacity-40"
                    >
                      Re-fit to dimensions
                      <span className="block text-xs text-ink-3">Straighten walls and match confirmed numbers after hand edits</span>
                    </button>
                  </section>
                )}

                {sketchUrl && (
                  <section>
                    <h3 className="mb-2 font-mono text-[10px] tracking-wider text-ink-3 uppercase">Original sketch</h3>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={sketchUrl} alt="Uploaded sketch" className="w-full rounded-md border border-rule" />
                  </section>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

function Logo({ small = false }: { small?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <svg viewBox="0 0 24 24" className={small ? "h-5 w-5" : "h-7 w-7"} fill="none" stroke="currentColor" strokeWidth="1.6">
        <path d="M3 20V9l9-6 9 6v11" className="text-ink" />
        <path d="M3 20h18M9 20v-6h6v6" className="text-pencil" stroke="var(--color-pencil)" />
      </svg>
      <span className={`font-display text-ink ${small ? "text-lg" : "text-2xl"}`}>
        Sketch<span className="italic">Forge</span>
      </span>
    </span>
  );
}

function CornerMarks() {
  const c = "absolute h-4 w-4 border-ink";
  return (
    <>
      <span className={`${c} top-3 left-3 border-t-2 border-l-2`} />
      <span className={`${c} top-3 right-3 border-t-2 border-r-2`} />
      <span className={`${c} bottom-3 left-3 border-b-2 border-l-2`} />
      <span className={`${c} right-3 bottom-3 border-r-2 border-b-2`} />
    </>
  );
}

function PaneLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="pointer-events-none absolute top-3 left-3 rounded-sm bg-sheet/90 px-2 py-0.5 font-mono text-[10px] tracking-wider text-ink-2 uppercase">
      {children}
    </span>
  );
}

function IconBtn({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      aria-label={props.title}
      className="flex h-8 w-8 items-center justify-center rounded-md text-ink-2 hover:bg-paper-2 hover:text-ink disabled:opacity-30"
    >
      {children}
    </button>
  );
}

function ExportBtn({ title, sub, onClick, disabled }: { title: string; sub: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="flex items-center gap-3 rounded-md border border-rule px-3 py-2 text-left hover:border-ink disabled:opacity-40"
    >
      <Download className="h-4 w-4 shrink-0 text-ink-2" />
      <span>
        <span className="block text-sm text-ink">{title}</span>
        <span className="text-xs text-ink-3">{sub}</span>
      </span>
    </button>
  );
}
