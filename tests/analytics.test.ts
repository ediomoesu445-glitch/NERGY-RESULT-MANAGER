import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { byArm, bySubject, byTerm, delta, histogram, pct, rankStudents, stats, studentAverages, subjectChanges, type ResultRow } from "@/lib/analytics/aggregate";

const r = (termId: string, classArmId: string, subjectId: string, studentId: string, total: number, isPass = total >= 40, complete = true): ResultRow => ({
  termId,
  classArmId,
  subjectId,
  studentId,
  total: new Decimal(total),
  complete,
  isPass: complete ? isPass : null,
  absences: 0,
});

// Two students, two subjects, two terms, two arms.
const ROWS: ResultRow[] = [
  r("t1", "a", "mth", "s1", 80), r("t1", "a", "eng", "s1", 70),
  r("t1", "a", "mth", "s2", 30), r("t1", "a", "eng", "s2", 50),
  r("t2", "a", "mth", "s1", 60), r("t2", "a", "eng", "s1", 75),
  r("t2", "a", "mth", "s2", 35), r("t2", "a", "eng", "s2", 52),
  r("t2", "b", "mth", "s3", 90), r("t2", "b", "eng", "s3", 88, true, false), // incomplete row
];

describe("stats", () => {
  it("averages student averages and counts pass rate over complete results", () => {
    const st = stats(ROWS.filter((x) => x.termId === "t1"));
    // s1 avg 75, s2 avg 40 → 57.5; 3 of 4 passed
    expect(st.average?.toString()).toBe("57.5");
    expect(st.passRate?.toString()).toBe("75");
    expect([st.passed, st.failed, st.entries, st.students]).toEqual([3, 1, 4, 2]);
  });

  it("ignores incomplete rows entirely", () => {
    const st = stats(ROWS.filter((x) => x.classArmId === "b"));
    expect(st.entries).toBe(1);
    expect(st.average?.toString()).toBe("90");
  });

  it("returns nulls on no data", () => {
    expect(stats([])).toMatchObject({ average: null, passRate: null, entries: 0 });
  });

  it("rounds pass rate to 2 dp", () => {
    const rows = [r("t", "a", "m", "x", 50), r("t", "a", "m", "y", 50), r("t", "a", "m", "z", 10)];
    expect(stats(rows).passRate?.toString()).toBe("66.67");
  });
});

describe("groupings", () => {
  it("averages subjects over their totals", () => {
    const t2 = bySubject(ROWS.filter((x) => x.termId === "t2"));
    expect(t2.find((s) => s.subjectId === "mth")).toMatchObject({ entries: 3 });
    expect(t2.find((s) => s.subjectId === "mth")!.average!.toString()).toBe("61.67"); // (60+35+90)/3
    expect(t2.find((s) => s.subjectId === "mth")!.passRate!.toString()).toBe("66.67");
  });

  it("compares arms and terms", () => {
    expect(byArm(ROWS.filter((x) => x.termId === "t2")).map((a) => [a.classArmId, a.average?.toString()])).toEqual([
      ["a", "55.5"], // s1 67.5, s2 43.5
      ["b", "90"],
    ]);
    expect(byTerm(ROWS.filter((x) => x.classArmId === "a"), ["t1", "t2"]).map((t) => t.average?.toString())).toEqual(["57.5", "55.5"]);
  });

  it("lists subject changes with the biggest fall first", () => {
    const c = subjectChanges(ROWS.filter((x) => x.classArmId === "a"), "t1", "t2");
    expect(c.map((x) => [x.subjectId, x.change.toString()])).toEqual([
      ["mth", "-7.5"], // 55 → 47.5
      ["eng", "3.5"], // 60 → 63.5
    ]);
  });
});

describe("helpers", () => {
  it("bins totals in 10s with 100 in the top bin", () => {
    const bins = histogram([0, 9.99, 10, 55, 99, 100].map((n) => new Decimal(n)));
    expect(bins.map((b) => b.count)).toEqual([2, 1, 0, 0, 0, 1, 0, 0, 0, 2]);
    expect(bins[9]).toMatchObject({ from: 90, to: 100 });
  });

  it("ranks students by average in both directions", () => {
    const t2 = ROWS.filter((x) => x.termId === "t2");
    expect(rankStudents(t2, "top", 2).map((x) => x.studentId)).toEqual(["s3", "s1"]);
    expect(rankStudents(t2, "bottom", 1).map((x) => [x.studentId, x.average.toString()])).toEqual([["s2", "43.5"]]);
  });

  it("computes student averages over complete subjects", () => {
    expect(studentAverages(ROWS.filter((x) => x.termId === "t2")).get("s3")?.toString()).toBe("90");
  });

  it("computes percentages and deltas exactly", () => {
    expect(pct(1, 3)?.toString()).toBe("33.33");
    expect(pct(1, 0)).toBeNull();
    expect(delta(new Decimal("61.1"), new Decimal("58.75"))?.toString()).toBe("2.35");
    expect(delta(null, new Decimal(1))).toBeNull();
  });
});
