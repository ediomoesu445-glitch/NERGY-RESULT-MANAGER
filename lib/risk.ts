// At-risk indicators (spec §10). Rule-based points from contributing factors; staff
// only. Wording describes support a student may benefit from, never a prediction.

import Decimal from "decimal.js";

export type RiskInput = {
  /** Term averages so far this session, oldest first (null = no complete results). */
  termAverages: (Decimal.Value | null)[];
  /** Present (incl. late) / school days this term, 0–1. null when no records. */
  attendanceRate: Decimal.Value | null;
  /** Subjects failed in the latest term with results. */
  failedSubjects: string[];
  /** Assessments marked absent this term. */
  missedAssessments: number;
};

export type RiskFactor = { code: "DECLINING" | "ATTENDANCE" | "FAILS" | "MISSED"; points: number; label: string; detail: string };
export type RiskLevel = "HIGH" | "WATCH" | "NONE";
export type Risk = { score: number; level: RiskLevel; factors: RiskFactor[]; interventions: string[] };

export const RISK_RULES = {
  declinePoints: 5,
  attendanceBelow: 0.75,
  failedSubjects: 2,
  missedAssessments: 2,
  high: 4,
  watch: 2,
} as const;

export function assessRisk(input: RiskInput): Risk {
  const factors: RiskFactor[] = [];
  const avgs = input.termAverages.filter((a): a is Decimal.Value => a !== null).map((a) => new Decimal(a));

  if (avgs.length >= 2) {
    const last = avgs[avgs.length - 1];
    const prev = avgs[avgs.length - 2];
    const first = avgs[0];
    const drop = Decimal.max(prev.minus(last), first.minus(last));
    if (drop.gte(RISK_RULES.declinePoints)) {
      factors.push({
        code: "DECLINING",
        points: 2,
        label: "Declining results",
        detail: `Average fell from ${(prev.gte(first) ? prev : first).toFixed(1)} to ${last.toFixed(1)} (${drop.toFixed(1)} points).`,
      });
    }
  }
  if (input.attendanceRate !== null && new Decimal(input.attendanceRate).lt(RISK_RULES.attendanceBelow)) {
    factors.push({
      code: "ATTENDANCE",
      points: 2,
      label: "Low attendance",
      detail: `Attendance is ${new Decimal(input.attendanceRate).times(100).toFixed(1)}% this term (below ${RISK_RULES.attendanceBelow * 100}%).`,
    });
  }
  if (input.failedSubjects.length >= RISK_RULES.failedSubjects) {
    factors.push({
      code: "FAILS",
      points: 2,
      label: `${input.failedSubjects.length} subjects below pass`,
      detail: input.failedSubjects.join(", "),
    });
  }
  if (input.missedAssessments >= RISK_RULES.missedAssessments) {
    factors.push({
      code: "MISSED",
      points: 1,
      label: "Missed assessments",
      detail: `${input.missedAssessments} assessments marked absent this term.`,
    });
  }

  const score = factors.reduce((a, f) => a + f.points, 0);
  const level: RiskLevel = score >= RISK_RULES.high ? "HIGH" : score >= RISK_RULES.watch ? "WATCH" : "NONE";
  const interventions: string[] = [];
  const has = (c: RiskFactor["code"]) => factors.some((f) => f.code === c);
  if (has("FAILS")) interventions.push(`Subject support or extra lessons in ${input.failedSubjects.slice(0, 3).join(", ")}`);
  if (has("DECLINING")) interventions.push("A check-in with the class teacher to understand what has changed");
  if (has("ATTENDANCE")) interventions.push("A parent meeting about attendance");
  if (has("MISSED")) interventions.push("Catch-up assessments for the missed work");
  if (level === "HIGH" && !has("ATTENDANCE")) interventions.push("A parent meeting to agree a support plan");
  return { score, level, factors, interventions };
}
