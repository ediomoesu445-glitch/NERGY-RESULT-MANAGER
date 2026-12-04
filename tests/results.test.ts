import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import {
  fmtScore,
  ordinal,
  parseCell,
  processSheet,
  promotionStatus,
  rankWithTies,
  studentTotal,
  summarise,
  termAverage,
  type Band,
  type ComponentDef,
} from "@/lib/results";

const COMPONENTS: ComponentDef[] = [
  { id: "ca1", code: "CA1", name: "CA1", maxScore: 10 },
  { id: "ca2", code: "CA2", name: "CA2", maxScore: 10 },
  { id: "asg", code: "ASSIGN", name: "Assignment", maxScore: 10 },
  { id: "exam", code: "EXAM", name: "Exam", maxScore: 70 },
];

const BANDS: Band[] = [
  { grade: "A", minScore: 70, maxScore: 100, remark: "Excellent", isPass: true },
  { grade: "B", minScore: 60, maxScore: 69, remark: "Very Good", isPass: true },
  { grade: "C", minScore: 50, maxScore: 59, remark: "Good", isPass: true },
  { grade: "D", minScore: 45, maxScore: 49, remark: "Pass", isPass: true },
  { grade: "E", minScore: 40, maxScore: 44, remark: "Fair", isPass: true },
  { grade: "F", minScore: 0, maxScore: 39, remark: "Fail", isPass: false },
];

const cells = (ca1: number | null | "ABS", ca2: number | null | "ABS", asg: number | null | "ABS", exam: number | null | "ABS") =>
  (["ca1", "ca2", "asg", "exam"] as const)
    .map((id, i) => ({ id, v: [ca1, ca2, asg, exam][i] }))
    .filter((x) => x.v !== null)
    .map((x) => ({ componentId: x.id, value: x.v === "ABS" ? null : (x.v as number), isAbsent: x.v === "ABS" }));

describe("studentTotal", () => {
  it("adds components into a total", () => {
    const t = studentTotal(cells(8, 9, 7, 55), COMPONENTS);
    expect(t.total?.toString()).toBe("79");
    expect(t.complete).toBe(true);
  });

  it("gives no total while any component is missing, but keeps the partial sum", () => {
    const t = studentTotal(cells(8, 9, 7, null), COMPONENTS);
    expect(t.total).toBeNull();
    expect(t.partialTotal.toString()).toBe("24");
    expect(t.missing).toEqual(["exam"]);
  });

  it("counts an absence as zero and as complete", () => {
    const t = studentTotal(cells("ABS", 9, 7, 50), COMPONENTS);
    expect(t.total?.toString()).toBe("66");
    expect(t.absent).toEqual(["ca1"]);
  });

  it("adds decimals exactly (no float drift)", () => {
    const t = studentTotal(
      [
        { componentId: "ca1", value: "0.1", isAbsent: false },
        { componentId: "ca2", value: "0.2", isAbsent: false },
        { componentId: "asg", value: "9.35", isAbsent: false },
        { componentId: "exam", value: "60.35", isAbsent: false },
      ],
      COMPONENTS,
    );
    expect(t.total?.toString()).toBe("70");
  });
});

describe("rankWithTies", () => {
  it("ranks 1, 2, 2, 4", () => {
    const r = rankWithTies([
      { id: "a", value: 90 },
      { id: "b", value: 80 },
      { id: "c", value: 80 },
      { id: "d", value: 70 },
    ]);
    expect([...r.entries()]).toEqual([
      ["a", 1],
      ["b", 2],
      ["c", 2],
      ["d", 4],
    ]);
  });

  it("handles a three-way tie at the top", () => {
    const r = rankWithTies([
      { id: "a", value: 75 },
      { id: "b", value: 75 },
      { id: "c", value: 75 },
      { id: "d", value: 60 },
    ]);
    expect(r.get("d")).toBe(4);
    expect(r.get("a")).toBe(1);
  });

  it("ties on values equal after rounding to 2 dp", () => {
    const r = rankWithTies([
      { id: "a", value: "66.666" },
      { id: "b", value: "66.67" },
      { id: "c", value: "66.66" },
    ]);
    expect(r.get("a")).toBe(1);
    expect(r.get("b")).toBe(1);
    expect(r.get("c")).toBe(3);
  });

  it("gives no position to incomplete results", () => {
    const r = rankWithTies([
      { id: "a", value: null },
      { id: "b", value: 50 },
    ]);
    expect(r.has("a")).toBe(false);
    expect(r.get("b")).toBe(1);
  });
});

describe("processSheet", () => {
  const sheet = processSheet({
    components: COMPONENTS,
    bands: BANDS,
    students: [
      { studentId: "s1", cells: cells(10, 10, 10, 60) }, // 90 A
      { studentId: "s2", cells: cells(5, 5, 5, 30) }, // 45 D
      { studentId: "s3", cells: cells(5, 5, 5, 30) }, // 45 D (tie)
      { studentId: "s4", cells: cells(1, 1, 1, null) }, // incomplete
      { studentId: "s5", cells: cells(3, 3, 3, 20) }, // 29 F
    ],
  });

  it("grades and ranks complete rows", () => {
    const by = Object.fromEntries(sheet.rows.map((r) => [r.studentId, r]));
    expect(by.s1.graded?.grade).toBe("A");
    expect(by.s2.graded?.grade).toBe("D");
    expect(by.s5.graded?.isPass).toBe(false);
    expect([by.s1.position, by.s2.position, by.s3.position, by.s5.position]).toEqual([1, 2, 2, 4]);
    expect(by.s4.position).toBeNull();
    expect(by.s4.graded).toBeNull();
  });

  it("summarises over complete rows only and counts the missing", () => {
    expect(sheet.summary.average?.toString()).toBe("52.25"); // (90+45+45+29)/4
    expect(sheet.summary.highest?.toString()).toBe("90");
    expect(sheet.summary.lowest?.toString()).toBe("29");
    expect(sheet.summary.incomplete).toBe(1);
  });
});

describe("averages and rounding", () => {
  it("rounds averages half-up to 2 dp", () => {
    expect(summarise([70, 70, 71]).average?.toString()).toBe("70.33");
    expect(summarise([66.665, 66.665]).average?.toString()).toBe("66.67");
    expect(termAverage([null, null])).toBeNull();
  });
});

describe("promotionStatus", () => {
  const required = (eng: number, mth: number) => [
    { name: "English", sessionAverage: eng },
    { name: "Mathematics", sessionAverage: mth },
  ];

  it("promotes with average ≥ 45 and English + Mathematics passed", () => {
    expect(promotionStatus({ sessionAverage: 45, minAverage: 45, required: required(50, 40), bands: BANDS })).toEqual({
      promoted: true,
      reasons: [],
    });
  });

  it("holds back a student below the average", () => {
    const p = promotionStatus({ sessionAverage: "44.99", minAverage: 45, required: required(60, 60), bands: BANDS });
    expect(p.promoted).toBe(false);
    expect(p.reasons[0]).toMatch(/44.99 is below 45.00/);
  });

  it("holds back a student who failed a required subject, whatever the average", () => {
    const p = promotionStatus({ sessionAverage: 72, minAverage: 45, required: required(65, 38), bands: BANDS });
    expect(p.promoted).toBe(false);
    expect(p.reasons).toEqual(["Mathematics was not passed."]);
  });

  it("reports incomplete results instead of guessing", () => {
    expect(promotionStatus({ sessionAverage: null, minAverage: 45, required: [], bands: BANDS }).promoted).toBe(false);
  });
});

describe("parseCell", () => {
  it("accepts numbers within the maximum, ABS and blanks", () => {
    expect(parseCell("7", 10)).toEqual({ kind: "value", value: "7" });
    expect(parseCell(" 9.5 ", 10)).toEqual({ kind: "value", value: "9.5" });
    expect(parseCell("abs", 10)).toEqual({ kind: "absent" });
    expect(parseCell("", 10)).toEqual({ kind: "empty" });
  });

  it("rejects scores above the maximum (the planted 105)", () => {
    expect(parseCell("105", 70)).toMatchObject({ kind: "error", message: expect.stringMatching(/maximum is 70/) });
    expect(parseCell("10.01", 10).kind).toBe("error");
  });

  it("rejects negatives, text and too many decimals", () => {
    for (const bad of ["-1", "seven", "7.555", "1e2"]) expect(parseCell(bad, 70).kind).toBe("error");
  });
});

describe("display helpers", () => {
  it("formats ordinals and scores", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 101].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "101st"]);
    expect(fmtScore(new Decimal("64.00"))).toBe("64");
    expect(fmtScore("64.5")).toBe("64.50");
    expect(fmtScore(null)).toBe("");
  });
});
