import { describe, expect, it } from "vitest";
import { scanSheet, stdDev, type SheetInput } from "@/lib/anomalies";
import { assessRisk } from "@/lib/risk";
import Decimal from "decimal.js";

const COMPONENTS = [
  { id: "ca1", code: "CA1", name: "First CA", maxScore: 10 },
  { id: "ca2", code: "CA2", name: "Second CA", maxScore: 10 },
  { id: "asg", code: "ASSIGN", name: "Assignment", maxScore: 10 },
  { id: "exam", code: "EXAM", name: "Examination", maxScore: 70 },
];

const row = (id: string, v: [number | null, number | null, number | null, number | null]) => ({
  studentId: id,
  label: id.toUpperCase(),
  cells: COMPONENTS.flatMap((c, i) => (v[i] === null ? [] : [{ componentId: c.id, value: v[i]!, isAbsent: false }])),
});

/** A plausible, varied class of 12: should produce no findings. */
function cleanClass(): SheetInput {
  const totals = [
    [7, 6, 8, 41], [5, 6, 4, 30], [9, 8, 9, 55], [6, 7, 5, 38], [4, 5, 6, 27], [8, 7, 7, 49],
    [6, 5, 6, 35], [9, 9, 8, 60], [3, 4, 5, 22], [7, 8, 6, 44], [5, 5, 7, 33], [8, 6, 9, 51],
  ] as [number, number, number, number][];
  return {
    components: COMPONENTS,
    students: totals.map((t, i) => row(`s${i + 1}`, t)),
    history: { s1: [60, 64], s2: [48, 45], s3: [80, 77] },
    rejected: [],
    otherArmAverages: [58, 61, 55],
    checkMissing: true,
  };
}

const codes = (f: ReturnType<typeof scanSheet>) => f.map((x) => x.ruleCode).sort();

describe("scanSheet", () => {
  it("raises nothing on a normal class", () => {
    expect(scanSheet(cleanClass())).toEqual([]);
  });

  it("catches the planted identical-scores sheet (JSS3B Social Studies: 8, 8, 8, 52 for all)", () => {
    // History that would show jumps on its own: the identical flag covers them.
    const input = { ...cleanClass(), history: { s1: [48, 51], s2: [40, 44] }, students: Array.from({ length: 25 }, (_, i) => row(`s${i}`, [8, 8, 8, 52])) };
    const f = scanSheet(input);
    expect(codes(f)).toEqual(["IDENTICAL_SCORES"]);
    expect(f[0].severity).toBe("HIGH");
    expect(f[0].title).toMatch(/^Needs review/);
  });

  it("catches the planted 41-point jump (41, 38 then 79)", () => {
    const input = cleanClass();
    input.students[0] = row("s1", [8, 9, 7, 55]); // 79
    input.history = { s1: [41, 38] };
    const f = scanSheet(input).filter((x) => x.ruleCode === "JUMP");
    expect(f).toHaveLength(1);
    expect(f[0].studentId).toBe("s1");
    expect(f[0].evidence.change).toBe("39.5");
    expect(f[0].detail).toMatch(/79 this term against 41, 38/);
  });

  it("does not flag ordinary term-to-term movement", () => {
    const input = cleanClass();
    input.history = { s1: [55, 58] }; // now 62: +5.5
    expect(scanSheet(input).some((x) => x.ruleCode === "JUMP")).toBe(false);
  });

  it("surfaces the planted rejected entry of 105 (exam max 70)", () => {
    const input = { ...cleanClass(), rejected: [{ studentId: "s2", label: "S2", component: "EXAM", value: "105", max: "70" }] };
    const f = scanSheet(input);
    expect(codes(f)).toEqual(["REJECTED_ENTRY"]);
    expect(f[0].title).toBe("Needs review: an entry of 105 was refused");
  });

  it("flags stored values over the maximum or below zero", () => {
    const input = cleanClass();
    input.students[0] = row("s1", [11, 6, 8, 41]);
    input.students[1] = row("s2", [5, 6, 4, -1]);
    const f = scanSheet(input).filter((x) => x.ruleCode === "OUT_OF_RANGE");
    expect(f.map((x) => x.studentId)).toEqual(["s1", "s2"]);
  });

  it("flags missing scores only when asked", () => {
    const input = cleanClass();
    input.students[3] = row("s4", [6, 7, 5, null]);
    expect(scanSheet(input).filter((x) => x.ruleCode === "MISSING")).toHaveLength(1);
    expect(scanSheet({ ...input, checkMissing: false }).some((x) => x.ruleCode === "MISSING")).toBe(false);
  });

  it("flags a run of three identical consecutive rows, not two", () => {
    const two = cleanClass();
    two.students[4] = row("s5", [6, 7, 5, 38]); // same as s4
    expect(scanSheet(two).some((x) => x.ruleCode === "DUPLICATE_ROWS")).toBe(false);
    const three = cleanClass();
    three.students[4] = row("s5", [6, 7, 5, 38]);
    three.students[5] = row("s6", [6, 7, 5, 38]);
    const f = scanSheet(three).filter((x) => x.ruleCode === "DUPLICATE_ROWS");
    expect(f).toHaveLength(1);
    expect(f[0].evidence.students).toEqual(["S4", "S5", "S6"]);
  });

  it("flags unusually uniform scores and class averages far from other classes", () => {
    const uniform = {
      ...cleanClass(),
      students: Array.from({ length: 12 }, (_, i) => row(`s${i}`, [6, 6, 6, 40 + (i % 3)])),
      otherArmAverages: [80, 82],
    };
    expect(codes(scanSheet(uniform))).toEqual(["CLASS_OUTLIER", "UNIFORM_SCORES"]);
  });

  it("computes a population standard deviation", () => {
    expect(stdDev([2, 4, 4, 4, 5, 5, 7, 9].map((n) => new Decimal(n))).toString()).toBe("2");
  });
});

describe("assessRisk", () => {
  it("rates a steady student as no risk", () => {
    expect(assessRisk({ termAverages: [62, 63, 61], attendanceRate: 0.95, failedSubjects: [], missedAssessments: 0 })).toMatchObject({
      level: "NONE",
      score: 0,
      factors: [],
    });
  });

  it("adds up the factors into HIGH with interventions", () => {
    const r = assessRisk({ termAverages: [48, 43, 36], attendanceRate: "0.70", failedSubjects: ["Mathematics", "Physics"], missedAssessments: 3 });
    expect(r.factors.map((f) => f.code)).toEqual(["DECLINING", "ATTENDANCE", "FAILS", "MISSED"]);
    expect(r.score).toBe(7);
    expect(r.level).toBe("HIGH");
    expect(r.factors[0].detail).toBe("Average fell from 48.0 to 36.0 (12.0 points).");
    expect(r.interventions).toContain("A parent meeting about attendance");
    expect(r.interventions[0]).toMatch(/Mathematics, Physics/);
  });

  it("rates a single factor as WATCH", () => {
    expect(assessRisk({ termAverages: [60, 54], attendanceRate: 0.9, failedSubjects: [], missedAssessments: 0 }).level).toBe("WATCH");
  });

  it("uses thresholds exactly: 75% attendance and 1 fail don't count", () => {
    expect(assessRisk({ termAverages: [50], attendanceRate: "0.75", failedSubjects: ["Physics"], missedAssessments: 1 }).score).toBe(0);
  });

  it("ignores terms with no results", () => {
    expect(assessRisk({ termAverages: [null, 55, 49.5], attendanceRate: null, failedSubjects: [], missedAssessments: 0 }).factors[0].code).toBe("DECLINING");
  });
});
