"use client";

import { AlertCircle, Check, CloudOff, Loader2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { fmtScore, ordinal, parseCell, processSheet, type Band, type ScoreCell } from "@/lib/results";
import { cn } from "@/lib/utils";
import { saveScoresAction } from "../actions";

export type GridComponent = { id: string; code: string; name: string; max: string };
export type GridStudent = { id: string; name: string; admissionNo: string };
export type GridState = { dirty: number; errors: number; saving: boolean; complete: boolean; incomplete: number };

const key = (s: string, c: string) => `${s}:${c}`;
const SAVE_DELAY = 800;

export function ScoreGrid({
  sheetId,
  editable,
  components,
  bands,
  students,
  initial,
  showPositions,
  onStateChange,
}: {
  sheetId: string;
  editable: boolean;
  components: GridComponent[];
  bands: Band[];
  students: GridStudent[];
  /** Cell text keyed "studentId:componentId": a number, "ABS" or "". */
  initial: Record<string, string>;
  showPositions: boolean;
  onStateChange?: (s: GridState) => void;
}) {
  const [values, setValues] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const saving = useRef(false);
  const latest = useRef({ values, saved });
  useEffect(() => {
    latest.current = { values, saved };
  }, [values, saved]);
  const inputs = useRef(new Map<string, HTMLInputElement>());

  const maxOf = useMemo(() => new Map(components.map((c) => [c.id, c.max])), [components]);

  /** Validation message for a cell, or null. */
  const errorOf = useCallback(
    (k: string, v: string) => {
      const parsed = parseCell(v, maxOf.get(k.split(":")[1])!);
      if (parsed.kind === "error") return parsed.message;
      return serverErrors[k] ?? null;
    },
    [maxOf, serverErrors],
  );

  // Live totals, grades and positions from what's on screen (valid cells only).
  const processed = useMemo(
    () =>
      processSheet({
        components: components.map((c) => ({ id: c.id, code: c.code, name: c.name, maxScore: c.max })),
        bands,
        students: students.map((s) => ({
          studentId: s.id,
          cells: components.flatMap((c): ScoreCell[] => {
            const p = parseCell(values[key(s.id, c.id)] ?? "", c.max);
            return p.kind === "value"
              ? [{ componentId: c.id, value: p.value, isAbsent: false }]
              : p.kind === "absent"
                ? [{ componentId: c.id, value: null, isAbsent: true }]
                : [];
          }),
        })),
      }),
    [values, components, bands, students],
  );
  const rowOf = useMemo(() => new Map(processed.rows.map((r) => [r.studentId, r])), [processed]);

  const dirtyKeys = Object.keys(values).filter((k) => (values[k] ?? "") !== (saved[k] ?? ""));
  const errorCount = Object.keys(values).filter((k) => errorOf(k, values[k] ?? "")).length;

  useEffect(() => {
    onStateChange?.({
      dirty: dirtyKeys.length,
      errors: errorCount,
      saving: saveState === "saving",
      complete: processed.summary.incomplete === 0,
      incomplete: processed.summary.incomplete,
    });
  }, [dirtyKeys.length, errorCount, saveState, processed.summary.incomplete, onStateChange]);

  const runSave = useCallback(async () => {
    // One save at a time; when it lands, `saved` changes and the debounce effect
    // below runs again for anything edited meanwhile.
    if (saving.current) return;
    const { values: v, saved: sv } = latest.current;
    const cells = Object.keys(v)
      .filter((k) => (v[k] ?? "") !== (sv[k] ?? "") && parseCell(v[k] ?? "", maxOf.get(k.split(":")[1])!).kind !== "error")
      .map((k) => {
        const [studentId, componentId] = k.split(":");
        return { studentId, componentId, raw: v[k] ?? "" };
      });
    if (!cells.length) return;
    saving.current = true;
    setSaveState("saving");
    const res = await saveScoresAction({ sheetId, cells });
    saving.current = false;
    if (!res.ok) {
      setSaveState("failed");
      setServerErrors((e) => ({ ...e, ...Object.fromEntries(cells.map((c) => [key(c.studentId, c.componentId), res.error])) }));
      return;
    }
    const okKeys = res.data.filter((r) => r.ok).map((r) => key(r.studentId, r.componentId));
    const sent = Object.fromEntries(cells.map((c) => [key(c.studentId, c.componentId), c.raw]));
    setSaved((s) => ({ ...s, ...Object.fromEntries(okKeys.map((k) => [k, sent[k]])) }));
    setServerErrors((e) => {
      const next = { ...e };
      for (const k of okKeys) delete next[k];
      for (const r of res.data.filter((r) => !r.ok)) next[key(r.studentId, r.componentId)] = r.message ?? "Rejected";
      return next;
    });
    setSaveState("saved");
    setLastSaved(new Date().toLocaleTimeString("en-NG", { hour: "numeric", minute: "2-digit" }));
  }, [maxOf, sheetId]);

  // Debounced auto-save whenever valid cells differ from what the server has.
  useEffect(() => {
    if (!editable || !dirtyKeys.length) return;
    const t = setTimeout(() => void runSave(), SAVE_DELAY);
    return () => clearTimeout(t);
  }, [values, saved, editable, dirtyKeys.length, runSave]);

  // Don't let the teacher leave with unsaved scores.
  useEffect(() => {
    if (!dirtyKeys.length && saveState !== "saving") return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirtyKeys.length, saveState]);

  const setCell = (k: string, v: string) => {
    setValues((vals) => ({ ...vals, [k]: v }));
    setServerErrors((e) => {
      if (!e[k]) return e;
      const next = { ...e };
      delete next[k];
      return next;
    });
  };

  const focusCell = (row: number, col: number) => {
    const s = students[row];
    const c = components[col];
    if (!s || !c) return;
    const el = inputs.current.get(key(s.id, c.id));
    el?.focus();
    el?.select();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, row: number, col: number) => {
    const el = e.currentTarget;
    const atStart = el.selectionStart === 0 && el.selectionEnd === 0;
    const atEnd = el.selectionStart === el.value.length;
    const allSelected = el.selectionStart === 0 && el.selectionEnd === el.value.length;
    if (e.key === "ArrowDown" || (e.key === "Enter" && !e.shiftKey)) {
      e.preventDefault();
      focusCell(row + 1, col);
    } else if (e.key === "ArrowUp" || (e.key === "Enter" && e.shiftKey)) {
      e.preventDefault();
      focusCell(row - 1, col);
    } else if (e.key === "ArrowRight" && (atEnd || allSelected)) {
      e.preventDefault();
      focusCell(row, col + 1);
    } else if (e.key === "ArrowLeft" && (atStart || allSelected)) {
      e.preventDefault();
      focusCell(row, col - 1);
    } else if (e.key === "Escape") {
      const k = key(students[row].id, components[col].id);
      setCell(k, saved[k] ?? "");
    }
  };

  // Paste a block copied from Excel/Sheets: tab-separated columns, one row per line.
  const onPaste = (e: React.ClipboardEvent<HTMLInputElement>, row: number, col: number) => {
    const text = e.clipboardData.getData("text/plain");
    if (!/[\t\n]/.test(text.trim())) return; // single value: let the input handle it
    e.preventDefault();
    const lines = text.replace(/\r/g, "").replace(/\n+$/, "").split("\n");
    const patch: Record<string, string> = {};
    lines.forEach((line, r) =>
      line.split("\t").forEach((cell, c) => {
        const s = students[row + r];
        const comp = components[col + c];
        if (s && comp) patch[key(s.id, comp.id)] = cell.trim().toUpperCase() === "ABS" ? "ABS" : cell.trim();
      }),
    );
    setValues((v) => ({ ...v, ...patch }));
    setServerErrors((er) => {
      const next = { ...er };
      for (const k of Object.keys(patch)) delete next[k];
      return next;
    });
  };

  const s = processed.summary;

  return (
    <div className="space-y-3">
      {/* Summary bar */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border bg-card px-4 py-3 text-sm">
        <Stat label="Class average" value={s.average ? s.average.toFixed(2) : "—"} />
        <Stat label="Highest" value={s.highest ? fmtScore(s.highest) : "—"} />
        <Stat label="Lowest" value={s.lowest ? fmtScore(s.lowest) : "—"} />
        <Stat
          label="Incomplete"
          value={`${s.incomplete} of ${s.total}`}
          tone={s.incomplete ? "warn" : "ok"}
        />
        {editable && (
          <span className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground" role="status" aria-live="polite">
            {saveState === "saving" ? (
              <>
                <Loader2 className="size-3.5 animate-spin" /> Saving…
              </>
            ) : errorCount ? (
              <span className="flex items-center gap-1.5 text-destructive">
                <AlertCircle className="size-3.5" /> {errorCount === 1 ? "1 cell needs" : `${errorCount} cells need`} fixing
              </span>
            ) : saveState === "failed" ? (
              <span className="flex items-center gap-1.5 text-destructive">
                <CloudOff className="size-3.5" /> Not saved
              </span>
            ) : dirtyKeys.length ? (
              <>Unsaved changes…</>
            ) : lastSaved ? (
              <span className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                <Check className="size-3.5" /> Saved {lastSaved}
              </span>
            ) : (
              <>All changes saved</>
            )}
          </span>
        )}
      </div>

      {editable && (
        <p className="text-xs text-muted-foreground">
          Type a score, or <kbd className="rounded border px-1 font-mono">ABS</kbd> for absent. Arrow keys and Enter move between cells;
          paste a block straight from Excel. Changes save automatically.
        </p>
      )}

      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full border-separate border-spacing-0 text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="sticky left-0 z-20 min-w-[8.5rem] border-b bg-card px-3 py-2 font-medium sm:min-w-[14rem]">Student</th>
              {components.map((c) => (
                <th key={c.id} className="border-b px-1 py-2 text-center font-medium">
                  <span className="block">{c.code}</span>
                  <span className="block text-[10px] font-normal">/ {c.max}</span>
                </th>
              ))}
              <th className="border-b px-2 py-2 text-center font-medium">Total</th>
              <th className="border-b px-2 py-2 text-center font-medium">Grade</th>
              {showPositions && <th className="border-b px-2 py-2 text-center font-medium">Pos.</th>}
            </tr>
          </thead>
          <tbody>
            {students.map((st, r) => {
              const row = rowOf.get(st.id)!;
              return (
                <tr key={st.id} className="group">
                  <td className="sticky left-0 z-10 border-b bg-card px-3 py-1.5 group-hover:bg-muted/50">
                    <span className="block max-w-[7.5rem] truncate font-medium sm:max-w-[13rem]">{st.name}</span>
                    <span className="block font-mono text-[11px] text-muted-foreground">{st.admissionNo}</span>
                  </td>
                  {components.map((c, ci) => {
                    const k = key(st.id, c.id);
                    const v = values[k] ?? "";
                    const err = errorOf(k, v);
                    const dirty = v !== (saved[k] ?? "");
                    if (!editable) {
                      return (
                        <td key={c.id} className="border-b px-1 py-1.5 text-center tabular-nums group-hover:bg-muted/50">
                          {v === "ABS" ? <span className="text-xs text-muted-foreground">ABS</span> : v || <span className="text-muted-foreground">—</span>}
                        </td>
                      );
                    }
                    const input = (
                      <input
                        ref={(el) => {
                          if (el) inputs.current.set(k, el);
                          else inputs.current.delete(k);
                        }}
                        value={v}
                        inputMode="decimal"
                        autoComplete="off"
                        aria-label={`${c.name} for ${st.name}`}
                        aria-invalid={!!err}
                        onFocus={(e) => e.currentTarget.select()}
                        onChange={(e) => setCell(k, e.target.value)}
                        onKeyDown={(e) => onKeyDown(e, r, ci)}
                        onPaste={(e) => onPaste(e, r, ci)}
                        className={cn(
                          "h-8 w-14 rounded-md border bg-background text-center tabular-nums outline-none transition focus:border-brand focus:ring-3 focus:ring-ring/40",
                          dirty && !err && "border-amber-400 bg-amber-50 dark:bg-amber-500/10",
                          err && "border-destructive bg-destructive/10 text-destructive focus:border-destructive focus:ring-destructive/30",
                          v === "ABS" && !err && "text-xs text-muted-foreground",
                        )}
                      />
                    );
                    return (
                      <td key={c.id} className="border-b px-1 py-1 text-center group-hover:bg-muted/50">
                        {err ? (
                          <Tooltip>
                            <TooltipTrigger asChild>{input}</TooltipTrigger>
                            <TooltipContent side="top">{err}</TooltipContent>
                          </Tooltip>
                        ) : (
                          input
                        )}
                      </td>
                    );
                  })}
                  <td className="border-b px-2 py-1.5 text-center font-semibold tabular-nums group-hover:bg-muted/50">
                    {row.total ? fmtScore(row.total) : <span className="font-normal text-muted-foreground">{row.partialTotal.gt(0) ? `(${fmtScore(row.partialTotal)})` : "—"}</span>}
                  </td>
                  <td className="border-b px-2 py-1.5 text-center group-hover:bg-muted/50">
                    {row.graded ? (
                      <span className={cn("font-semibold", !row.graded.isPass && "text-destructive")} title={row.graded.remark}>
                        {row.graded.grade}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  {showPositions && (
                    <td className="border-b px-2 py-1.5 text-center text-xs tabular-nums text-muted-foreground group-hover:bg-muted/50">
                      {row.position ? ordinal(row.position) : "—"}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "warn" | "ok" }) {
  return (
    <span>
      <span className="text-muted-foreground">{label} </span>
      <span
        className={cn(
          "font-semibold tabular-nums",
          tone === "warn" && "text-amber-700 dark:text-amber-400",
          tone === "ok" && "text-emerald-700 dark:text-emerald-400",
        )}
      >
        {value}
      </span>
    </span>
  );
}
