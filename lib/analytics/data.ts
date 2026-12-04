import "server-only";
import { Decimal } from "decimal.js";
import { Prisma } from "@/generated/prisma/client";
import type { SheetStatus } from "@/generated/prisma/enums";
import { db } from "../db";
import { gradeFor } from "../grading";
import type { UserContext } from "../permissions";
import { resultSheetWhere } from "../scope";
import type { ResultRow } from "./aggregate";

// Loads per-student-per-subject result rows for the terms asked, limited to the
// result sheets the user may see (lib/scope.ts). Totals are summed in SQL, grades
// come from each term's own grading scheme.

export type LoadOptions = {
  /** Portal-style: PUBLISHED/LOCKED only. Staff dashboards include work in progress. */
  releasedOnly?: boolean;
  classArmIds?: string[];
  subjectIds?: string[];
};

export async function loadRows(user: UserContext, termIds: string[], opts: LoadOptions = {}): Promise<ResultRow[]> {
  if (!termIds.length) return [];
  const statuses: SheetStatus[] | undefined = opts.releasedOnly ? ["PUBLISHED", "LOCKED"] : undefined;
  const sheets = await db.resultSheet.findMany({
    where: {
      AND: [
        { OR: termIds.map((t) => resultSheetWhere(user, t)) },
        statuses ? { status: { in: statuses } } : {},
        opts.classArmIds ? { classArmId: { in: opts.classArmIds } } : {},
        opts.subjectIds ? { subjectId: { in: opts.subjectIds } } : {},
      ],
    },
    select: { id: true, termId: true, classArmId: true, subjectId: true },
  });
  if (!sheets.length) return [];

  const terms = await db.term.findMany({
    where: { id: { in: termIds } },
    include: { gradingScheme: { include: { bands: true, _count: { select: { components: true } } } } },
  });
  const schemeOf = new Map(terms.map((t) => [t.id, t.gradingScheme]));
  const sheetOf = new Map(sheets.map((s) => [s.id, s]));

  const agg = await db.$queryRaw<{ sheetId: string; studentId: string; total: string; n: number; absent: number }[]>`
    SELECT sc."resultSheetId" AS "sheetId", sc."studentId" AS "studentId",
           COALESCE(SUM(sc.value), 0)::text AS total,
           COUNT(*)::int AS n,
           SUM(CASE WHEN sc."isAbsent" THEN 1 ELSE 0 END)::int AS absent
    FROM "Score" sc
    WHERE sc."resultSheetId" IN (${Prisma.join(sheets.map((s) => s.id))})
    GROUP BY sc."resultSheetId", sc."studentId"`;

  return agg.map((a) => {
    const sheet = sheetOf.get(a.sheetId)!;
    const scheme = schemeOf.get(sheet.termId)!;
    const complete = a.n >= scheme._count.components;
    const total = new Decimal(a.total);
    const band = complete
      ? gradeFor(total, scheme.bands.map((b) => ({ ...b, minScore: b.minScore.toString(), maxScore: b.maxScore.toString() })))
      : null;
    return {
      termId: sheet.termId,
      classArmId: sheet.classArmId,
      subjectId: sheet.subjectId,
      studentId: a.studentId,
      total,
      complete,
      isPass: band ? band.isPass : null,
      absences: a.absent,
    };
  });
}

/** Terms of the active session, oldest first, up to and including `termId`. */
export async function sessionTermsUpTo(termId: string, schoolId: string) {
  const term = await db.term.findFirstOrThrow({ where: { id: termId, session: { schoolId } } });
  const terms = await db.term.findMany({ where: { sessionId: term.sessionId }, orderBy: { startsOn: "asc" } });
  return terms.filter((t) => t.startsOn <= term.startsOn);
}

/** Attendance per student for a term: present (incl. late) and total days recorded. */
export async function attendanceByStudent(termId: string, studentIds?: string[]) {
  const groups = await db.attendance.groupBy({
    by: ["studentId", "status"],
    where: { termId, ...(studentIds ? { studentId: { in: studentIds } } : {}) },
    _count: true,
  });
  const out = new Map<string, { present: number; total: number }>();
  for (const g of groups) {
    const cur = out.get(g.studentId) ?? { present: 0, total: 0 };
    cur.total += g._count;
    if (g.status === "PRESENT" || g.status === "LATE") cur.present += g._count;
    out.set(g.studentId, cur);
  }
  return out;
}

export async function labels(schoolId: string) {
  const [subjects, arms] = await Promise.all([
    db.subject.findMany({ where: { schoolId }, select: { id: true, name: true, code: true } }),
    db.classArm.findMany({ where: { class: { schoolId } }, include: { class: true }, orderBy: [{ class: { level: "asc" } }, { name: "asc" }] }),
  ]);
  return {
    subject: new Map(subjects.map((s) => [s.id, s.name])),
    subjectCode: new Map(subjects.map((s) => [s.id, s.code])),
    arm: new Map(arms.map((a) => [a.id, `${a.class.name}${a.name}`])),
    armOrder: arms.map((a) => a.id),
    arms,
    subjects,
  };
}
