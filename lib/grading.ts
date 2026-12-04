// Grading-scheme rules (spec §5, §6). Pure functions on decimal.js values: no floats.
// The only place grade boundaries live is the GradingScheme/GradeBand rows passed in.

import Decimal from "decimal.js";

export type BandInput = {
  grade: string;
  minScore: Decimal.Value;
  maxScore: Decimal.Value;
  remark: string;
  isPass: boolean;
};

export type ComponentInput = {
  code: string;
  name: string;
  maxScore: Decimal.Value;
};

const D = (v: Decimal.Value) => new Decimal(v);

/** Round half-up to 2 decimal places: the one rounding rule used everywhere. */
export function round2(v: Decimal.Value): Decimal {
  return D(v).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

const fmt = (v: Decimal.Value) => D(v).toString();

/**
 * Bands must cover 0–100 with no gaps or overlaps. A band applies from its minScore up
 * to the next band's minScore, so a 2-decimal total like 69.50 falls in "60–69" (B).
 * The labelled maxScore must sit within 1 of the next band's min (69 → 70 is fine,
 * 68 → 70 leaves 69 unaccounted for and is a gap).
 */
export function validateBands(bands: BandInput[]): string[] {
  const errors: string[] = [];
  if (!bands.length) return ["Add at least one grade band."];

  const seen = new Set<string>();
  for (const b of bands) {
    const g = b.grade.trim();
    if (!g) errors.push("Every band needs a grade letter.");
    else if (seen.has(g.toUpperCase())) errors.push(`Grade "${g}" is used twice.`);
    seen.add(g.toUpperCase());
    if (!b.remark.trim()) errors.push(`Grade "${g}" needs a remark.`);
    if (D(b.minScore).lt(0) || D(b.maxScore).gt(100)) {
      errors.push(`Grade "${g}" must stay within 0–100.`);
    }
    if (D(b.minScore).gt(b.maxScore)) {
      errors.push(`Grade "${g}": the lower bound ${fmt(b.minScore)} is above the upper bound ${fmt(b.maxScore)}.`);
    }
  }
  if (errors.length) return errors;

  const sorted = [...bands].sort((a, b) => D(a.minScore).comparedTo(b.minScore));
  if (!D(sorted[0].minScore).eq(0)) {
    errors.push(`Scores from 0 to ${fmt(D(sorted[0].minScore).minus(0.01))} have no grade: the lowest band must start at 0.`);
  }
  const top = sorted[sorted.length - 1];
  if (!D(top.maxScore).eq(100)) {
    errors.push(`Scores above ${fmt(top.maxScore)} have no grade: the highest band must end at 100.`);
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const lo = sorted[i];
    const hi = sorted[i + 1];
    if (D(hi.minScore).lte(lo.maxScore)) {
      errors.push(`Grades "${lo.grade}" (${fmt(lo.minScore)}–${fmt(lo.maxScore)}) and "${hi.grade}" (${fmt(hi.minScore)}–${fmt(hi.maxScore)}) overlap.`);
    } else if (D(hi.minScore).minus(lo.maxScore).gt(1)) {
      errors.push(`Gap between grade "${lo.grade}" (ends ${fmt(lo.maxScore)}) and grade "${hi.grade}" (starts ${fmt(hi.minScore)}).`);
    }
  }
  // Passing grades must all sit above failing ones, or "pass rate" stops making sense.
  const firstPass = sorted.findIndex((b) => b.isPass);
  if (firstPass !== -1 && sorted.slice(firstPass).some((b) => !b.isPass)) {
    errors.push("Pass grades must all be above fail grades.");
  }
  return errors;
}

/** Component maxima double as weights, so they must add up to exactly 100. */
export function validateComponents(components: ComponentInput[]): string[] {
  const errors: string[] = [];
  if (!components.length) return ["Add at least one assessment component."];
  const codes = new Set<string>();
  for (const c of components) {
    const code = c.code.trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9]{0,9}$/.test(code)) {
      errors.push(`Component code "${c.code}" must be 1–10 letters or digits, starting with a letter.`);
    } else if (codes.has(code)) errors.push(`Component code "${code}" is used twice.`);
    codes.add(code);
    if (!c.name.trim()) errors.push(`Component "${c.code}" needs a name.`);
    if (D(c.maxScore).lte(0)) errors.push(`Component "${c.code}" needs a maximum above 0.`);
  }
  const total = components.reduce((s, c) => s.plus(c.maxScore), new Decimal(0));
  if (!total.eq(100)) {
    errors.push(`Component maximums add up to ${fmt(total)}; they must add up to 100.`);
  }
  return errors;
}

/** The band a total falls in: the highest band whose minScore ≤ the total rounded to 2 dp. */
export function gradeFor<B extends BandInput>(total: Decimal.Value, bands: B[]): B | null {
  const t = round2(total);
  if (t.lt(0) || t.gt(100)) return null;
  let best: B | null = null;
  for (const b of bands) {
    if (D(b.minScore).lte(t) && (!best || D(b.minScore).gt(best.minScore))) best = b;
  }
  return best;
}

/** Display label for a band range, e.g. "60–69". */
export const bandRange = (b: BandInput) => `${fmt(b.minScore)}–${fmt(b.maxScore)}`;
