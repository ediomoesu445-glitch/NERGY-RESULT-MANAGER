import { describe, expect, it } from "vitest";
import { gradeFor, round2, validateBands, validateComponents, type BandInput } from "@/lib/grading";

const STANDARD: BandInput[] = [
  { grade: "A", minScore: 70, maxScore: 100, remark: "Excellent", isPass: true },
  { grade: "B", minScore: 60, maxScore: 69, remark: "Very Good", isPass: true },
  { grade: "C", minScore: 50, maxScore: 59, remark: "Good", isPass: true },
  { grade: "D", minScore: 45, maxScore: 49, remark: "Pass", isPass: true },
  { grade: "E", minScore: 40, maxScore: 44, remark: "Fair", isPass: true },
  { grade: "F", minScore: 0, maxScore: 39, remark: "Fail", isPass: false },
];

const replace = (grade: string, patch: Partial<BandInput>) =>
  STANDARD.map((b) => (b.grade === grade ? { ...b, ...patch } : b));

describe("validateBands", () => {
  it("accepts the default A–F scheme in any order", () => {
    expect(validateBands(STANDARD)).toEqual([]);
    expect(validateBands([...STANDARD].reverse())).toEqual([]);
  });

  it("rejects a gap between bands", () => {
    const errors = validateBands(replace("B", { maxScore: 68 }));
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/Gap between grade "B".*"A"/);
  });

  it("rejects overlapping bands", () => {
    expect(validateBands(replace("B", { maxScore: 72 }))[0]).toMatch(/overlap/);
  });

  it("rejects a scheme that doesn't start at 0 or end at 100", () => {
    expect(validateBands(replace("F", { minScore: 1 }))[0]).toMatch(/must start at 0/);
    expect(validateBands(replace("A", { maxScore: 99 }))[0]).toMatch(/must end at 100/);
  });

  it("rejects duplicate grades, missing remarks and inverted ranges", () => {
    expect(validateBands(replace("B", { grade: "A" }))).toContain('Grade "A" is used twice.');
    expect(validateBands(replace("C", { remark: " " }))).toContain('Grade "C" needs a remark.');
    expect(validateBands(replace("C", { minScore: 59, maxScore: 50 }))[0]).toMatch(/lower bound 59 is above/);
  });

  it("rejects values outside 0–100", () => {
    expect(validateBands(replace("A", { maxScore: 101 }))[0]).toMatch(/within 0–100/);
  });

  it("rejects a fail grade above a pass grade", () => {
    expect(validateBands(replace("E", { isPass: false, grade: "E" }).map((b) =>
      b.grade === "F" ? { ...b, isPass: true } : b,
    ))).toContain("Pass grades must all be above fail grades.");
  });

  it("accepts decimal boundaries that are contiguous", () => {
    const bands: BandInput[] = [
      { grade: "P", minScore: 0, maxScore: 49.99, remark: "Below", isPass: false },
      { grade: "Q", minScore: 50, maxScore: 100, remark: "Above", isPass: true },
    ];
    expect(validateBands(bands)).toEqual([]);
  });
});

describe("validateComponents", () => {
  const DEFAULT = [
    { code: "CA1", name: "First CA", maxScore: 10 },
    { code: "CA2", name: "Second CA", maxScore: 10 },
    { code: "ASSIGN", name: "Assignment", maxScore: 10 },
    { code: "EXAM", name: "Examination", maxScore: 70 },
  ];

  it("accepts components that sum to 100", () => {
    expect(validateComponents(DEFAULT)).toEqual([]);
  });

  it("rejects components that don't sum to 100", () => {
    expect(validateComponents(DEFAULT.slice(0, 3))[0]).toMatch(/add up to 30/);
  });

  it("handles decimal maxima without float error", () => {
    expect(
      validateComponents([
        { code: "A", name: "A", maxScore: "33.33" },
        { code: "B", name: "B", maxScore: "33.33" },
        { code: "C", name: "C", maxScore: "33.34" },
      ]),
    ).toEqual([]);
  });

  it("rejects duplicate or malformed codes and zero maxima", () => {
    const errors = validateComponents([
      { code: "CA1", name: "x", maxScore: 50 },
      { code: "ca1", name: "y", maxScore: 50 },
      { code: "1X", name: "z", maxScore: 0 },
    ]);
    expect(errors).toContain('Component code "CA1" is used twice.');
    expect(errors.some((e) => e.includes('"1X" must be'))).toBe(true);
    expect(errors).toContain('Component "1X" needs a maximum above 0.');
  });
});

describe("gradeFor", () => {
  it("grades boundary totals", () => {
    expect(gradeFor(100, STANDARD)?.grade).toBe("A");
    expect(gradeFor(70, STANDARD)?.grade).toBe("A");
    expect(gradeFor(69, STANDARD)?.grade).toBe("B");
    expect(gradeFor(45, STANDARD)?.grade).toBe("D");
    expect(gradeFor(44.99, STANDARD)?.grade).toBe("E");
    expect(gradeFor(0, STANDARD)?.grade).toBe("F");
  });

  it("puts 69.50 in B: no rounding up to the next band (decision D5)", () => {
    expect(gradeFor("69.50", STANDARD)?.grade).toBe("B");
  });

  it("rounds to 2 dp half-up before comparing", () => {
    expect(gradeFor("69.995", STANDARD)?.grade).toBe("A"); // 69.995 → 70.00
    expect(gradeFor("69.994", STANDARD)?.grade).toBe("B");
  });

  it("returns null outside 0–100", () => {
    expect(gradeFor(-1, STANDARD)).toBeNull();
    expect(gradeFor(100.01, STANDARD)).toBeNull();
  });
});

describe("round2", () => {
  it("rounds half-up, avoiding float artefacts", () => {
    expect(round2("1.005").toString()).toBe("1.01");
    expect(round2(0.1 + 0.2).toString()).toBe("0.3");
    expect(round2("2.675").toString()).toBe("2.68");
  });
});
