// Anomaly detection for a result sheet (spec §7). Rules and simple statistics only:
// no AI decides whether a flag exists. Findings use neutral wording ("Needs review")
// and carry the evidence a reviewer needs; they never accuse anyone.

import Decimal from "decimal.js";
import { fmtScore, studentTotal, type ComponentDef, type ScoreCell } from "./results";

export type Severity = "INFO" | "WARNING" | "HIGH";

export type Finding = {
  ruleCode:
    | "OUT_OF_RANGE"
    | "REJECTED_ENTRY"
    | "MISSING"
    | "DUPLICATE_ROWS"
    | "IDENTICAL_SCORES"
    | "JUMP"
    | "UNIFORM_SCORES"
    | "CLASS_OUTLIER";
  severity: Severity;
  title: string;
  /** Plain-language detail with the numbers. */
  detail: string;
  studentId: string | null;
  evidence: Record<string, string | number | null | string[]>;
};

export type SheetInput = {
  components: ComponentDef[];
  students: { studentId: string; label: string; cells: ScoreCell[] }[];
  /** Totals for this subject in earlier terms, oldest first (complete ones only). */
  history: Record<string, Decimal.Value[]>;
  /** Entries refused at save time (score.rejected audit rows) for this sheet. */
  rejected: { studentId: string | null; label: string; component: string; value: string; max: string }[];
  /** Class averages for the same subject and term in the school's other arms. */
  otherArmAverages: Decimal.Value[];
  /** Only flag missing scores once a sheet has left DRAFT (or when asked explicitly). */
  checkMissing: boolean;
};

// Thresholds, kept together so they can become school settings later.
export const RULES = {
  jumpMinPoints: 25,
  jumpMinZ: 3,
  jumpSdFloor: 5,
  identicalMinStudents: 5,
  duplicateRunLength: 3,
  uniformMinStudents: 10,
  uniformMaxSd: 3,
  outlierPoints: 20,
} as const;

const D = (v: Decimal.Value) => new Decimal(v);

function mean(values: Decimal[]) {
  return values.reduce((a, v) => a.plus(v), D(0)).div(values.length);
}

/** Population standard deviation. */
export function stdDev(values: Decimal[]) {
  if (values.length < 2) return D(0);
  const m = mean(values);
  return values.reduce((a, v) => a.plus(v.minus(m).pow(2)), D(0)).div(values.length).sqrt();
}

const cellKey = (cells: ScoreCell[], components: ComponentDef[]) =>
  components
    .map((c) => {
      const cell = cells.find((x) => x.componentId === c.id);
      return !cell ? "_" : cell.isAbsent ? "ABS" : D(cell.value!).toString();
    })
    .join("|");

export function scanSheet(input: SheetInput): Finding[] {
  const out: Finding[] = [];
  const { components } = input;
  const byId = new Map(components.map((c) => [c.id, c]));

  // 1. Out of range: stored values above the maximum or below zero. Save-time
  //    validation prevents these, so finding one means data arrived another way.
  for (const s of input.students) {
    for (const cell of s.cells) {
      const comp = byId.get(cell.componentId);
      if (!comp || cell.value === null) continue;
      const v = D(cell.value);
      if (v.lt(0) || v.gt(comp.maxScore)) {
        out.push({
          ruleCode: "OUT_OF_RANGE",
          severity: "HIGH",
          title: `Needs review: ${comp.name} is outside 0–${fmtScore(comp.maxScore)}`,
          detail: `${s.label} has ${fmtScore(v)} for ${comp.name}; the allowed range is 0–${fmtScore(comp.maxScore)}.`,
          studentId: s.studentId,
          evidence: { component: comp.code, value: v.toString(), max: D(comp.maxScore).toString() },
        });
      }
    }
  }

  // 2. Entries refused at save time (e.g. 105 out of 60): worth a second look at the script.
  for (const r of input.rejected) {
    out.push({
      ruleCode: "REJECTED_ENTRY",
      severity: "INFO",
      title: `Needs review: an entry of ${r.value} was refused`,
      detail: `Someone tried to enter ${r.value} for ${r.component} (maximum ${r.max}) for ${r.label}. It was not saved; check the stored score matches the script.`,
      studentId: r.studentId,
      evidence: { component: r.component, attempted: r.value, max: r.max },
    });
  }

  // 3. Missing entries.
  if (input.checkMissing) {
    for (const s of input.students) {
      const t = studentTotal(s.cells, components);
      if (t.missing.length) {
        out.push({
          ruleCode: "MISSING",
          severity: "WARNING",
          title: "Needs review: missing scores",
          detail: `${s.label} has no score for ${t.missing.map((id) => byId.get(id)!.name).join(", ")}.`,
          studentId: s.studentId,
          evidence: { missing: t.missing.map((id) => byId.get(id)!.code) },
        });
      }
    }
  }

  const complete = input.students
    .map((s) => ({ ...s, t: studentTotal(s.cells, components) }))
    .filter((s) => s.t.complete);
  const totals = complete.map((s) => s.t.total!);

  // 4. Whole-class identical scores.
  const keys = new Set(complete.map((s) => cellKey(s.cells, components)));
  const identical = complete.length >= RULES.identicalMinStudents && keys.size === 1;
  if (identical) {
    out.push({
      ruleCode: "IDENTICAL_SCORES",
      severity: "HIGH",
      title: "Needs review: every student has identical scores",
      detail: `All ${complete.length} students have exactly the same scores (${[...keys][0].replaceAll("|", ", ")}). This often means a column was filled down by mistake.`,
      studentId: null,
      evidence: { students: complete.length, scores: [...keys][0] },
    });
  }

  // 5. Duplicate rows: a run of consecutive students with identical score rows
  //    (a copy-paste slip). Exact duplicate records are impossible: the database
  //    allows one score per student per component.
  if (!identical) {
    let run = 1;
    for (let i = 1; i <= input.students.length; i++) {
      const prev = input.students[i - 1];
      const cur = input.students[i];
      const same =
        cur &&
        prev.cells.length === components.length &&
        cellKey(cur.cells, components) === cellKey(prev.cells, components);
      if (same) run++;
      else {
        if (run >= RULES.duplicateRunLength) {
          const names = input.students.slice(i - run, i).map((s) => s.label);
          out.push({
            ruleCode: "DUPLICATE_ROWS",
            severity: "WARNING",
            title: `Needs review: ${run} consecutive students have identical scores`,
            detail: `${names.join(", ")} have exactly the same row of scores. Check for a copy-paste slip.`,
            studentId: null,
            evidence: { students: names },
          });
        }
        run = 1;
      }
    }
  }

  // 6. Large jump against the student's own history in this subject. Skipped when the
  //    whole class is identical: that flag already explains every jump it causes.
  for (const s of identical ? [] : complete) {
    const past = (input.history[s.studentId] ?? []).map(D);
    if (!past.length) continue;
    const m = mean(past);
    const sd = Decimal.max(stdDev(past), RULES.jumpSdFloor);
    const diff = s.t.total!.minus(m);
    const z = diff.div(sd);
    if (diff.abs().gte(RULES.jumpMinPoints) && z.abs().gte(RULES.jumpMinZ)) {
      out.push({
        ruleCode: "JUMP",
        severity: "WARNING",
        title: `Needs review: ${diff.gt(0) ? "unusual rise" : "unusual drop"} of ${diff.abs().toFixed(0)} points`,
        detail: `${s.label} scored ${fmtScore(s.t.total!)} this term against ${past.map((p) => fmtScore(p)).join(", ")} before (average ${m.toFixed(1)}). It may be genuine; worth checking the script.`,
        studentId: s.studentId,
        evidence: {
          current: s.t.total!.toString(),
          previous: past.map((p) => p.toString()),
          change: diff.toFixed(1),
          z: z.toFixed(1),
        },
      });
    }
  }

  // 7. Unusual distribution for the class.
  if (!identical && totals.length >= RULES.uniformMinStudents) {
    const sd = stdDev(totals);
    if (sd.lt(RULES.uniformMaxSd)) {
      out.push({
        ruleCode: "UNIFORM_SCORES",
        severity: "WARNING",
        title: "Needs review: scores are unusually uniform",
        detail: `Totals vary by only ${sd.toFixed(1)} points (standard deviation) across ${totals.length} students.`,
        studentId: null,
        evidence: { stdDev: sd.toFixed(2), students: totals.length },
      });
    }
  }
  if (totals.length && input.otherArmAverages.length) {
    const avg = mean(totals);
    const others = mean(input.otherArmAverages.map(D));
    const gap = avg.minus(others);
    if (gap.abs().gte(RULES.outlierPoints)) {
      out.push({
        ruleCode: "CLASS_OUTLIER",
        severity: "INFO",
        title: `Needs review: class average is ${gap.abs().toFixed(0)} points ${gap.gt(0) ? "above" : "below"} other classes`,
        detail: `This class averages ${avg.toFixed(1)} against ${others.toFixed(1)} for the same subject in other classes this term.`,
        studentId: null,
        evidence: { classAverage: avg.toFixed(2), otherClasses: others.toFixed(2) },
      });
    }
  }
  return out;
}

/** Stable identity of a finding, so re-scans update rather than duplicate flags. */
export const findingKey = (f: Pick<Finding, "ruleCode" | "studentId">) => `${f.ruleCode}:${f.studentId ?? "-"}`;
