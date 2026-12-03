"use client";

import React, { useState } from "react";
import { STYLE_PRESETS } from "@sketchforge/materials";
import { useModelStore } from "@/store/modelStore";

export interface QuestionItem {
  id: string;
  kind: string;
  priority: number;
  required: boolean;
  prompt: string;
  why: string;
  targets: string[];
  input: Record<string, unknown>;
  default?: { value: unknown; source?: string } | null;
  status: string;
}

interface QuestionPanelProps {
  questions: QuestionItem[];
  onAnswer: (questionId: string, value: unknown, skip: boolean) => Promise<void>;
  onSolve: () => Promise<void>;
  busy: boolean;
}

export function QuestionPanel({ questions, onAnswer, onSolve, busy }: QuestionPanelProps) {
  const { selectElement } = useModelStore();
  const [idx, setIdx] = useState(0);
  const [valA, setValA] = useState("");
  const [valB, setValB] = useState("");

  if (questions.length === 0) {
    return (
      <div className="flex items-center justify-between px-4 py-2 text-xs text-zinc-400">
        <span>No open questions.</span>
        <button
          onClick={onSolve}
          disabled={busy}
          className="rounded bg-sky-700 px-2.5 py-1 text-white hover:bg-sky-600 disabled:opacity-40"
        >
          Re-solve
        </button>
      </div>
    );
  }

  const safeIdx = Math.min(idx, questions.length - 1);
  const q = questions[safeIdx]!;
  const inputType = String(q.input?.type ?? "text");

  const highlightTargets = () => {
    if (q.targets.length > 0) {
      const raw = q.targets[0]!.replace(/^(room:|opening:|wall:)/, "");
      selectElement(raw);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inputType === "size2d" || inputType === "thickness_pair") {
      await onAnswer(q.id, [Number(valA) || 3000, Number(valB) || 3000], false);
    } else if (inputType === "length" || inputType === "integer" || inputType === "angle_deg") {
      await onAnswer(q.id, Number(valA), false);
    } else if (inputType === "dim_list") {
      await onAnswer(q.id, q.default?.value ?? {}, false);
    } else {
      await onAnswer(q.id, valA || q.default?.value, false);
    }
    setValA("");
    setValB("");
  };

  return (
    <div className="flex flex-col gap-2 border-t border-zinc-800 bg-zinc-900/95 px-4 py-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="rounded bg-zinc-800 px-2 py-0.5 font-medium text-sky-400">
            {safeIdx + 1} / {questions.length}
          </span>
          {q.required && (
            <span className="rounded bg-red-900/60 px-1.5 py-0.5 text-[10px] text-red-300">
              Required
            </span>
          )}
          <button
            type="button"
            onClick={highlightTargets}
            className="font-medium text-zinc-100 hover:text-sky-300"
          >
            {q.prompt}
          </button>
          <span className="text-zinc-400">— {q.why}</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={safeIdx === 0}
            onClick={() => setIdx((i) => Math.max(0, i - 1))}
            className="rounded bg-zinc-800 px-2 py-1 disabled:opacity-40"
          >
            Prev
          </button>
          <button
            type="button"
            disabled={safeIdx >= questions.length - 1}
            onClick={() => setIdx((i) => Math.min(questions.length - 1, i + 1))}
            className="rounded bg-zinc-800 px-2 py-1 disabled:opacity-40"
          >
            Next
          </button>
          <button
            type="button"
            onClick={onSolve}
            disabled={busy}
            className="rounded bg-emerald-700 px-2.5 py-1 text-white hover:bg-emerald-600 disabled:opacity-40"
          >
            Solve
          </button>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-wrap items-center gap-2">
        {inputType === "choice" && Array.isArray(q.input?.options) ? (
          (q.input.options as string[]).map((opt) => (
            <button
              key={opt}
              type="button"
              disabled={busy}
              onClick={() => onAnswer(q.id, opt, false)}
              className="rounded bg-zinc-800 px-2.5 py-1 capitalize hover:bg-sky-700"
            >
              {opt.replace("_", " ")}
            </button>
          ))
        ) : inputType === "style_preset" ? (
          <div className="flex items-center gap-2">
            <select
              value={valA || String(q.default?.value ?? "contemporary_indian")}
              onChange={(e) => setValA(e.target.value)}
              className="rounded bg-zinc-800 px-2 py-1"
            >
              {Object.values(STYLE_PRESETS).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={busy}
              className="rounded bg-sky-600 px-2.5 py-1 text-white hover:bg-sky-500"
            >
              Apply
            </button>
          </div>
        ) : inputType === "size2d" || inputType === "thickness_pair" ? (
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              placeholder="Width (mm)"
              value={valA}
              onChange={(e) => setValA(e.target.value)}
              className="w-28 rounded bg-zinc-800 px-2 py-1 text-zinc-100"
              required
            />
            <span>×</span>
            <input
              type="number"
              placeholder="Length (mm)"
              value={valB}
              onChange={(e) => setValB(e.target.value)}
              className="w-28 rounded bg-zinc-800 px-2 py-1 text-zinc-100"
              required
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded bg-sky-600 px-2.5 py-1 text-white hover:bg-sky-500"
            >
              Apply
            </button>
          </div>
        ) : inputType === "dim_list" ? (
          <button
            type="submit"
            disabled={busy}
            className="rounded bg-sky-600 px-2.5 py-1 text-white hover:bg-sky-500"
          >
            Confirm OCR Dimensions
          </button>
        ) : (
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              placeholder="Value (mm)"
              value={valA}
              onChange={(e) => setValA(e.target.value)}
              className="w-32 rounded bg-zinc-800 px-2 py-1 text-zinc-100"
              required
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded bg-sky-600 px-2.5 py-1 text-white hover:bg-sky-500"
            >
              Apply
            </button>
          </div>
        )}

        {!q.required && q.default !== undefined && q.default !== null && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onAnswer(q.id, null, true)}
            className="rounded bg-zinc-800 px-2.5 py-1 text-zinc-300 hover:bg-zinc-700"
          >
            Skip (use default)
          </button>
        )}
      </form>
    </div>
  );
}
