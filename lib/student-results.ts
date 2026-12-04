import "server-only";
import type { SheetStatus } from "@/generated/prisma/enums";
import { db } from "./db";
import { fmtScore, gradeTotal, studentTotal, summarise } from "./results";
import { TERM_LABELS } from "./terms";
import { isReleased } from "./workflow";

export type TermResults = {
  id: string;
  label: string;
  short: string;
  /** Every sheet for the arm is published: the report card is available. */
  complete: boolean;
  rows: {
    subject: string;
    status: SheetStatus;
    scores: string[];
    total: string | null;
    grade: string | null;
    remark: string | null;
    isPass: boolean;
  }[];
  average: string | null;
};

/**
 * One student's results per term of their latest session. With releasedOnly (portal),
 * only PUBLISHED/LOCKED sheets are included: unreleased results never reach students
 * or parents.
 */
export async function studentResults(studentId: string, schoolId: string, opts: { releasedOnly: boolean }) {
  const enrollment = await db.enrollment.findFirst({
    where: { studentId, student: { schoolId } },
    include: { session: true, classArm: { include: { class: true } } },
    orderBy: { session: { startsOn: "desc" } },
  });
  if (!enrollment) return null;
  const terms = await db.term.findMany({
    where: { sessionId: enrollment.sessionId },
    include: { gradingScheme: { include: { components: { orderBy: { order: "asc" } }, bands: true } } },
    orderBy: { startsOn: "asc" },
  });

  // One query for every term's sheets (not one per term).
  const allSheets = await db.resultSheet.findMany({
    where: { termId: { in: terms.map((t) => t.id) }, classArmId: enrollment.classArmId },
    include: { subject: true, scores: { where: { studentId } } },
    orderBy: { subject: { name: "asc" } },
  });

  const out: TermResults[] = [];
  for (const term of terms) {
    const sheets = allSheets.filter((s) => s.termId === term.id);
    const visible = opts.releasedOnly ? sheets.filter((s) => isReleased(s.status)) : sheets;
    const components = term.gradingScheme.components.map((c) => ({ ...c, maxScore: c.maxScore.toString() }));
    const bands = term.gradingScheme.bands.map((b) => ({ ...b, minScore: b.minScore.toString(), maxScore: b.maxScore.toString() }));
    const rows = visible.map((sh) => {
      const cells = sh.scores.map((x) => ({ componentId: x.componentId, value: x.value?.toString() ?? null, isAbsent: x.isAbsent }));
      const t = studentTotal(cells, components);
      const g = gradeTotal(t.total, bands);
      return {
        subject: sh.subject.name,
        status: sh.status,
        scores: components.map((c) => {
          const cell = cells.find((x) => x.componentId === c.id);
          return !cell ? "—" : cell.isAbsent ? "ABS" : fmtScore(cell.value);
        }),
        total: t.total ? fmtScore(t.total) : null,
        totalRaw: t.total,
        grade: g?.grade ?? null,
        remark: g?.remark ?? null,
        isPass: g?.isPass ?? false,
      };
    });
    const avg = summarise(rows.map((r) => r.totalRaw)).average;
    out.push({
      id: term.id,
      label: `${TERM_LABELS[term.name]} ${enrollment.session.name}`,
      short: TERM_LABELS[term.name],
      complete: sheets.length > 0 && sheets.every((s) => isReleased(s.status)),
      rows: rows.map((r) => ({ subject: r.subject, status: r.status, scores: r.scores, total: r.total, grade: r.grade, remark: r.remark, isPass: r.isPass })),
      average: avg ? avg.toFixed(2) : null,
    });
  }
  return {
    arm: `${enrollment.classArm.class.name}${enrollment.classArm.name}`,
    sessionName: enrollment.session.name,
    components: terms[0]?.gradingScheme.components.map((c) => ({ code: c.code, name: c.name, max: fmtScore(c.maxScore.toString()) })) ?? [],
    terms: out,
  };
}
