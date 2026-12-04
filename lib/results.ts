// Result processing engine (spec §6). Pure functions on decimal.js values, used by the
// score grid (live totals), the sheet page, report cards and the portal alike.
// Totals, grades and positions are always computed from scores + the grading scheme;
// none of them is stored.

import Decimal from "decimal.js";
import { gradeFor, round2, type BandInput } from "./grading";

export type ComponentDef = { id: string; code: string; name: string; maxScore: Decimal.Value };
export type ScoreCell = { componentId: string; value: Decimal.Value | null; isAbsent: boolean };
export type Band = BandInput & { gradePoint?: Decimal.Value | null };

export type StudentTotal = {
  /** Sum of entered components (absent counts 0). Shown while a row is incomplete. */
  partialTotal: Decimal;
  /** Only set when every component has a score or is marked absent. */
  total: Decimal | null;
  complete: boolean;
  /** Component ids with neither a score nor an absence. */
  missing: string[];
  absent: string[];
};

/** Total for one student in one subject. A row is complete when every component is filled or absent. */
export function studentTotal(cells: ScoreCell[], components: ComponentDef[]): StudentTotal {
  let sum = new Decimal(0);
  const missing: string[] = [];
  const absent: string[] = [];
  for (const c of components) {
    const cell = cells.find((x) => x.componentId === c.id);
    if (!cell || (cell.value === null && !cell.isAbsent)) {
      missing.push(c.id);
      continue;
    }
    if (cell.isAbsent) absent.push(c.id);
    else sum = sum.plus(cell.value!);
  }
  const partialTotal = round2(sum);
  const complete = missing.length === 0;
  return { partialTotal, total: complete ? partialTotal : null, complete, missing, absent };
}

export type Graded = { grade: string; remark: string; isPass: boolean; gradePoint: Decimal | null } | null;

export function gradeTotal(total: Decimal.Value | null, bands: Band[]): Graded {
  if (total === null) return null;
  const b = gradeFor(total, bands);
  if (!b) return null;
  return {
    grade: b.grade,
    remark: b.remark,
    isPass: b.isPass,
    gradePoint: b.gradePoint == null ? null : new Decimal(b.gradePoint),
  };
}

/**
 * Competition ranking ("1, 2, 2, 4"): equal values share a position and the next
 * position skips. Values are compared after rounding to 2 dp; nulls get no position.
 */
export function rankWithTies(entries: { id: string; value: Decimal.Value | null }[]): Map<string, number> {
  const ranked = entries
    .filter((e): e is { id: string; value: Decimal.Value } => e.value !== null)
    .map((e) => ({ id: e.id, v: round2(e.value) }))
    .sort((a, b) => b.v.comparedTo(a.v));
  const positions = new Map<string, number>();
  ranked.forEach((e, i) => {
    const prev = ranked[i - 1];
    positions.set(e.id, prev && prev.v.eq(e.v) ? positions.get(prev.id)! : i + 1);
  });
  return positions;
}

export type Summary = { count: number; average: Decimal | null; highest: Decimal | null; lowest: Decimal | null };

export function summarise(values: (Decimal.Value | null)[]): Summary {
  const present = values.filter((v): v is Decimal.Value => v !== null).map((v) => new Decimal(v));
  if (!present.length) return { count: 0, average: null, highest: null, lowest: null };
  const sum = present.reduce((a, v) => a.plus(v), new Decimal(0));
  return {
    count: present.length,
    average: round2(sum.div(present.length)),
    highest: Decimal.max(...present),
    lowest: Decimal.min(...present),
  };
}

export type SheetRow = StudentTotal & { studentId: string; graded: Graded; position: number | null };

/** Everything the score grid and sheet page show for one subject sheet. */
export function processSheet(input: {
  components: ComponentDef[];
  bands: Band[];
  students: { studentId: string; cells: ScoreCell[] }[];
}) {
  const rows = input.students.map((s) => {
    const t = studentTotal(s.cells, input.components);
    return { studentId: s.studentId, ...t, graded: gradeTotal(t.total, input.bands) };
  });
  const positions = rankWithTies(rows.map((r) => ({ id: r.studentId, value: r.total })));
  const summary = summarise(rows.map((r) => r.total));
  const out: SheetRow[] = rows.map((r) => ({ ...r, position: positions.get(r.studentId) ?? null }));
  return {
    rows: out,
    summary: { ...summary, incomplete: rows.filter((r) => !r.complete).length, total: rows.length },
  };
}

/** Average of a student's complete subject totals for a term. */
export function termAverage(subjectTotals: (Decimal.Value | null)[]): Decimal | null {
  return summarise(subjectTotals).average;
}

export type Promotion = { promoted: boolean; reasons: string[] };

/**
 * Promotion rule (decision E3): session average ≥ the school's minimum AND a pass in
 * every required subject (judged on that subject's session average). Thresholds come
 * from School/Subject settings, never from constants here.
 */
export function promotionStatus(input: {
  sessionAverage: Decimal.Value | null;
  minAverage: Decimal.Value;
  required: { name: string; sessionAverage: Decimal.Value | null }[];
  bands: Band[];
}): Promotion {
  const reasons: string[] = [];
  if (input.sessionAverage === null) {
    return { promoted: false, reasons: ["Results for the session are incomplete."] };
  }
  if (round2(input.sessionAverage).lt(input.minAverage)) {
    reasons.push(`Session average ${round2(input.sessionAverage).toFixed(2)} is below ${new Decimal(input.minAverage).toFixed(2)}.`);
  }
  for (const r of input.required) {
    const g = gradeTotal(r.sessionAverage, input.bands);
    if (!g?.isPass) reasons.push(`${r.name} was not passed.`);
  }
  return { promoted: reasons.length === 0, reasons };
}

/** "1st", "2nd", "3rd", "11th", "22nd"… */
export function ordinal(n: number) {
  const s = n % 100;
  if (s >= 11 && s <= 13) return `${n}th`;
  return `${n}${({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;
}

/** Display a score: whole numbers without decimals, otherwise 2 dp. */
export function fmtScore(v: Decimal.Value | null | undefined) {
  if (v === null || v === undefined) return "";
  const d = round2(v);
  return d.isInteger() ? d.toFixed(0) : d.toFixed(2);
}

const CELL = /^\d{1,3}(\.\d{1,2})?$/;

export type CellParse =
  | { kind: "empty" }
  | { kind: "absent" }
  | { kind: "value"; value: string }
  | { kind: "error"; message: string };

/** Parse what a teacher typed into a score cell: a number 0–max (≤2 dp), "ABS", or blank. */
export function parseCell(raw: string, maxScore: Decimal.Value): CellParse {
  const t = raw.trim();
  if (!t) return { kind: "empty" };
  if (/^(abs|a)$/i.test(t)) return { kind: "absent" };
  if (!CELL.test(t)) return { kind: "error", message: "Numbers only, up to 2 decimal places (or ABS for absent)" };
  const v = new Decimal(t);
  if (v.gt(maxScore)) return { kind: "error", message: `Too high: the maximum is ${fmtScore(maxScore)}` };
  return { kind: "value", value: v.toString() };
}
