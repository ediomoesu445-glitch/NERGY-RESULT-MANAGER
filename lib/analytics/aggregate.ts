// Pure aggregation over per-student-per-subject result rows. Every dashboard figure
// and every Ask NERGY answer comes from these functions (never from the model).
// Decimal maths throughout; callers convert to numbers only for charts.

import Decimal from "decimal.js";
import { round2 } from "../grading";

export type ResultRow = {
  termId: string;
  classArmId: string;
  subjectId: string;
  studentId: string;
  /** Subject total; meaningful only when complete. */
  total: Decimal;
  complete: boolean;
  isPass: boolean | null;
  absences: number;
};

export type Stats = {
  /** Mean of student averages (each student weighted equally). */
  average: Decimal | null;
  passRate: Decimal | null;
  passed: number;
  failed: number;
  /** Complete subject results counted. */
  entries: number;
  students: number;
};

const complete = (rows: ResultRow[]) => rows.filter((r) => r.complete);

function mean(values: Decimal[]): Decimal | null {
  if (!values.length) return null;
  return round2(values.reduce((a, v) => a.plus(v), new Decimal(0)).div(values.length));
}

/** Each student's average over their complete subjects. */
export function studentAverages(rows: ResultRow[]): Map<string, Decimal> {
  const by = new Map<string, Decimal[]>();
  for (const r of complete(rows)) by.set(r.studentId, [...(by.get(r.studentId) ?? []), r.total]);
  return new Map([...by].map(([id, totals]) => [id, mean(totals)!]));
}

export function stats(rows: ResultRow[]): Stats {
  const c = complete(rows);
  const passed = c.filter((r) => r.isPass).length;
  const avgs = [...studentAverages(rows).values()];
  return {
    average: mean(avgs),
    passRate: c.length ? round2(new Decimal(passed).div(c.length).times(100)) : null,
    passed,
    failed: c.length - passed,
    entries: c.length,
    students: new Set(c.map((r) => r.studentId)).size,
  };
}

/** Subject averages here are the mean of subject totals (not of student averages). */
export function bySubject(rows: ResultRow[]) {
  const groups = new Map<string, ResultRow[]>();
  for (const r of rows) groups.set(r.subjectId, [...(groups.get(r.subjectId) ?? []), r]);
  return [...groups].map(([subjectId, rs]) => {
    const c = complete(rs);
    const passed = c.filter((r) => r.isPass).length;
    return {
      subjectId,
      average: mean(c.map((r) => r.total)),
      passRate: c.length ? round2(new Decimal(passed).div(c.length).times(100)) : null,
      entries: c.length,
    };
  });
}

export function byArm(rows: ResultRow[]) {
  const groups = new Map<string, ResultRow[]>();
  for (const r of rows) groups.set(r.classArmId, [...(groups.get(r.classArmId) ?? []), r]);
  return [...groups].map(([classArmId, rs]) => ({ classArmId, ...stats(rs) }));
}

export function byTerm(rows: ResultRow[], termIds: string[]) {
  return termIds.map((termId) => ({ termId, ...stats(rows.filter((r) => r.termId === termId)) }));
}

/** Change in subject average between two terms, biggest fall first. */
export function subjectChanges(rows: ResultRow[], fromTermId: string, toTermId: string) {
  const from = new Map(bySubject(rows.filter((r) => r.termId === fromTermId)).map((s) => [s.subjectId, s]));
  return bySubject(rows.filter((r) => r.termId === toTermId))
    .filter((s) => s.average && from.get(s.subjectId)?.average)
    .map((s) => {
      const before = from.get(s.subjectId)!.average!;
      return { subjectId: s.subjectId, before, after: s.average!, change: round2(s.average!.minus(before)) };
    })
    .sort((a, b) => a.change.comparedTo(b.change));
}

/** 10-point bins: 0–9, 10–19 … 90–100 (100 joins the top bin). */
export function histogram(totals: Decimal[]) {
  const bins = Array.from({ length: 10 }, (_, i) => ({ from: i * 10, to: i === 9 ? 100 : i * 10 + 9, count: 0 }));
  for (const t of totals) {
    const i = Math.min(9, Math.max(0, Math.floor(t.toNumber() / 10)));
    bins[i].count++;
  }
  return bins;
}

/** Ranked students by average; ties share a rank (1, 2, 2, 4). */
export function rankStudents(rows: ResultRow[], order: "top" | "bottom", limit: number) {
  const avgs = [...studentAverages(rows)].map(([studentId, average]) => ({ studentId, average }));
  avgs.sort((a, b) => (order === "top" ? b.average.comparedTo(a.average) : a.average.comparedTo(b.average)));
  return avgs.slice(0, limit);
}

/** Percentage helper: part / whole × 100, 2 dp; null when whole is 0. */
export function pct(part: number, whole: number): Decimal | null {
  return whole ? round2(new Decimal(part).div(whole).times(100)) : null;
}

/** Signed change between two optional values (current − previous). */
export function delta(current: Decimal | null, previous: Decimal | null): Decimal | null {
  return current && previous ? round2(current.minus(previous)) : null;
}
