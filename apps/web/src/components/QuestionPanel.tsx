"use client";

import React, { useEffect, useState } from "react";
import { STYLE_PRESETS, getMaterialSpec } from "@sketchforge/materials";
import { useModelStore } from "@/store/modelStore";
import { formatLength } from "@/lib/units";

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
  busy: boolean;
  answeredCount: number;
}

type Units = "ft_in" | "metric";

function fmtDefault(q: QuestionItem, units: Units): string {
  const v = q.default?.value;
  if (v === undefined || v === null) return "";
  const type = String(q.input?.type ?? "");
  if (type === "size2d" && Array.isArray(v)) return `${formatLength(Number(v[0]), units)} × ${formatLength(Number(v[1]), units)}`;
  if (type === "thickness_pair" && Array.isArray(v)) return `${v[0]} mm / ${v[1]} mm`;
  if (type === "length") return formatLength(Number(v), units);
  if (type === "angle_deg") return `${v}°`;
  if (type === "style_preset") return STYLE_PRESETS[String(v)]?.name ?? String(v);
  return String(v).replace(/_/g, " ");
}

const placeholder = (units: Units, pair = false) =>
  pair ? (units === "ft_in" ? `e.g. 12'x14'` : "e.g. 3.6m x 4.2m") : units === "ft_in" ? `e.g. 10'6"` : "e.g. 3.2m";

export function QuestionPanel({ questions, onAnswer, busy, answeredCount }: QuestionPanelProps) {
  const { model, selectElement } = useModelStore();
  const units: Units = model?.displayUnits ?? "ft_in";
  const [activeId, setActiveId] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [text2, setText2] = useState("");
  const [dims, setDims] = useState<Record<string, string>>({});

  const q = questions.find((x) => x.id === activeId) ?? questions[0];
  const type = String(q?.input?.type ?? "");

  useEffect(() => {
    setText("");
    setText2("");
    if (q?.input?.type === "dim_list") {
      const items = (q.input.items as Array<{ id: string; valueMm: number }>) ?? [];
      setDims(Object.fromEntries(items.map((i) => [i.id, formatLength(i.valueMm, units)])));
    }
    const target = q?.targets[0]?.replace(/^(room:|opening:|wall:)/, "");
    if (target) selectElement(target);
  }, [q?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const total = questions.length + answeredCount;
  const required = questions.filter((x) => x.required).length;

  if (!q) {
    return (
      <div className="rise flex flex-col gap-3 p-5">
        <p className="font-display text-3xl leading-tight text-ink">All questions answered.</p>
        <p className="text-sm text-ink-2">
          The model now uses your numbers. Click any wall, room or opening to inspect it, change the style, or export.
        </p>
      </div>
    );
  }

  const submit = async (value: unknown) => {
    await onAnswer(q.id, value, false);
  };

  const onForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (type === "size2d") await submit(text2 ? [text, text2] : text);
    else if (type === "thickness_pair") await submit([text, text2]);
    else if (type === "integer" || type === "angle_deg") await submit(Number(text));
    else if (type === "dim_list") await submit(dims);
    else await submit(text);
  };

  const options = Array.isArray(q.input?.options) ? (q.input.options as string[]) : [];
  const def = fmtDefault(q, units);

  return (
    <div className="flex h-full flex-col">
      {/* Progress */}
      <div className="border-b border-rule px-5 pt-4 pb-3">
        <div className="flex items-baseline justify-between font-mono text-[11px] tracking-wide text-ink-3 uppercase">
          <span>
            Question {answeredCount + 1} of {total}
          </span>
          {required > 0 && <span className="text-pencil">{required} required</span>}
        </div>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-paper-2">
          <div
            className="h-full bg-ink transition-all duration-500"
            style={{ width: `${(answeredCount / Math.max(1, total)) * 100}%` }}
          />
        </div>
      </div>

      {/* Active question */}
      <form key={q.id} onSubmit={onForm} className="rise flex flex-col gap-4 px-5 py-5">
        <div className="flex items-start gap-2">
          {q.required && (
            <span className="mt-1.5 shrink-0 rounded-sm bg-pencil px-1.5 py-0.5 font-mono text-[9px] font-medium tracking-wider text-white uppercase">
              Required
            </span>
          )}
          <h2 className="font-display text-[26px] leading-[1.1] text-ink">{q.prompt}</h2>
        </div>
        <p className="-mt-2 text-sm leading-relaxed text-ink-2">{q.why}</p>

        {(type === "choice" || type === "style_preset") && (
          <div className="flex flex-wrap gap-2">
            {(type === "style_preset" ? Object.keys(STYLE_PRESETS) : options).map((opt) => {
              const preset = STYLE_PRESETS[opt];
              const isDefault = String(q.default?.value) === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  disabled={busy}
                  onClick={() => submit(opt)}
                  className={`group flex items-center gap-2 rounded-md border px-3 py-2 text-sm capitalize transition hover:-translate-y-px hover:border-ink hover:bg-sheet disabled:opacity-40 ${
                    isDefault ? "border-ink/40 bg-sheet" : "border-rule bg-sheet/60"
                  }`}
                >
                  {preset && (
                    <span className="flex">
                      {[preset.slots.wallExterior, preset.slots.openingFrame, preset.slots.roofCover].map((m) => (
                        <span
                          key={m}
                          className="-ml-1 h-4 w-4 rounded-full border border-white first:ml-0"
                          style={{ background: getMaterialSpec(m).color }}
                        />
                      ))}
                    </span>
                  )}
                  {preset ? preset.name : opt.replace(/_/g, " ")}
                </button>
              );
            })}
          </div>
        )}

        {(type === "length" || type === "integer" || type === "angle_deg") && (
          <div className="flex gap-2">
            <input
              autoFocus
              required
              inputMode={type === "length" ? "text" : "numeric"}
              type={type === "length" ? "text" : "number"}
              placeholder={type === "length" ? placeholder(units) : def || "0"}
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="min-w-0 flex-1 rounded-md border border-rule bg-sheet px-3 py-2.5 font-mono text-base text-ink placeholder:text-ink-3 focus:border-ink focus:outline-none"
            />
            <SubmitButton busy={busy} />
          </div>
        )}

        {(type === "size2d" || type === "thickness_pair") && (
          <div className="flex items-center gap-2">
            <input
              autoFocus
              required
              placeholder={type === "size2d" ? placeholder(units, true) : "External, e.g. 230"}
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="min-w-0 flex-1 rounded-md border border-rule bg-sheet px-3 py-2.5 font-mono text-base text-ink placeholder:text-ink-3 focus:border-ink focus:outline-none"
            />
            {type === "thickness_pair" && (
              <input
                required
                placeholder="Internal, e.g. 115"
                value={text2}
                onChange={(e) => setText2(e.target.value)}
                className="min-w-0 flex-1 rounded-md border border-rule bg-sheet px-3 py-2.5 font-mono text-base text-ink placeholder:text-ink-3 focus:border-ink focus:outline-none"
              />
            )}
            <SubmitButton busy={busy} />
          </div>
        )}

        {type === "dim_list" && (
          <div className="flex flex-col gap-1.5">
            {((q.input.items as Array<{ id: string; text: string }>) ?? []).map((it) => (
              <label key={it.id} className="flex items-center gap-3 rounded-md border border-rule bg-sheet/70 px-3 py-1.5">
                <span className="w-20 shrink-0 font-mono text-xs text-ink-3">read “{it.text}”</span>
                <input
                  value={dims[it.id] ?? ""}
                  onChange={(e) => setDims((d) => ({ ...d, [it.id]: e.target.value }))}
                  className="min-w-0 flex-1 bg-transparent font-mono text-sm text-ink focus:outline-none"
                />
              </label>
            ))}
            <div className="mt-1 flex justify-end">
              <SubmitButton busy={busy} label="Confirm all" />
            </div>
          </div>
        )}

        {!q.required && def && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onAnswer(q.id, null, true)}
            className="self-start text-sm text-ink-2 underline decoration-rule underline-offset-4 hover:text-ink hover:decoration-ink disabled:opacity-40"
          >
            Skip — use <span className="font-mono">{def}</span>
          </button>
        )}
      </form>

      {/* Up next */}
      {questions.length > 1 && (
        <div className="mt-auto border-t border-rule px-5 py-3">
          <p className="mb-2 font-mono text-[10px] tracking-wider text-ink-3 uppercase">Up next</p>
          <ol className="flex flex-col">
            {questions
              .filter((x) => x.id !== q.id)
              .slice(0, 6)
              .map((x) => (
                <li key={x.id}>
                  <button
                    type="button"
                    onClick={() => setActiveId(x.id)}
                    className="flex w-full items-center gap-2 rounded px-1.5 py-1 text-left text-[13px] text-ink-2 hover:bg-paper-2 hover:text-ink"
                  >
                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${x.required ? "bg-pencil" : "bg-ink-3"}`} />
                    <span className="truncate">{x.prompt}</span>
                  </button>
                </li>
              ))}
          </ol>
        </div>
      )}
    </div>
  );
}

function SubmitButton({ busy, label = "Apply" }: { busy: boolean; label?: string }) {
  return (
    <button
      type="submit"
      disabled={busy}
      className="shrink-0 rounded-md bg-ink px-4 py-2.5 text-sm font-medium text-sheet transition hover:bg-pencil disabled:opacity-40"
    >
      {busy ? "…" : label}
    </button>
  );
}

