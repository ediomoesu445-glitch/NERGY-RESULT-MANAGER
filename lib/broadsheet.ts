import "server-only";
import { Decimal } from "decimal.js";
import type { SheetStatus } from "@/generated/prisma/enums";
import { db } from "./db";
import { notFound } from "./errors";
import { fullName } from "./format";
import type { UserContext } from "./permissions";
import { fmtScore, gradeTotal, rankWithTies, studentTotal, summarise, type Band, type ComponentDef } from "./results";
import { resultSheetWhere } from "./scope";
import { TERM_LABELS } from "./terms";
import { isReleased } from "./workflow";

// A class broadsheet: every student × every subject (each component, total, grade),
// then the student's total, average, position and passes. Built from whatever state each
// sheet is in, so it is "provisional" until every subject is published. Figures are
// computed the same way as the report card (lib/report-card.ts).

export type BroadsheetCell = {
  scores: string[];
  /** Sum of entered components; shown even when the row is incomplete. */
  total: string | null;
  complete: boolean;
  grade: string | null;
  isPass: boolean;
};

export type Broadsheet = {
  school: { name: string; shortName: string; motto: string | null; address: string | null };
  arm: { id: string; label: string; stream: string | null };
  term: { id: string; label: string };
  components: { code: string; name: string; max: string }[];
  subjects: { id: string; name: string; status: SheetStatus; average: string | null; highest: string | null; lowest: string | null }[];
  students: {
    id: string;
    name: string;
    admissionNo: string;
    cells: (BroadsheetCell | null)[];
    total: string;
    average: string | null;
    position: number | null;
    passed: number;
    graded: number;
  }[];
  classAverage: string | null;
  showPositions: boolean;
  /** Every subject the arm takes is published or locked. */
  final: boolean;
  /**
   * The viewer sees only some of the arm's subjects (an HOD outside their department).
   * Overall total, average, position and class average are then left out: from a subset
   * of subjects they would be misleading.
   */
  partial: boolean;
  signatories: { classTeacher: string | null; principal: string | null };
};

export async function buildBroadsheet(user: UserContext, classArmId: string, termId: string): Promise<Broadsheet> {
  const [term, arm] = await Promise.all([
    db.term.findFirst({
      where: { id: termId, session: { schoolId: user.schoolId } },
      include: { session: { include: { school: true } }, gradingScheme: { include: { components: { orderBy: { order: "asc" } }, bands: true } } },
    }),
    db.classArm.findFirst({ where: { id: classArmId, class: { schoolId: user.schoolId } }, include: { class: true } }),
  ]);
  if (!term || !arm) throw notFound("Class or term");

  const [sheets, allSheets, enrolments, classTeacher, principal] = await Promise.all([
    db.resultSheet.findMany({
      where: { AND: [resultSheetWhere(user, termId), { classArmId }] },
      include: { subject: true, scores: true },
      orderBy: { subject: { name: "asc" } },
    }),
    db.resultSheet.findMany({ where: { termId, classArmId }, select: { status: true } }),
    db.enrollment.findMany({
      where: { classArmId, sessionId: term.sessionId, student: { isActive: true } },
      include: { student: true },
      orderBy: [{ student: { lastName: "asc" } }, { student: { firstName: "asc" } }],
    }),
    db.teacherAssignment.findFirst({
      where: { classArmId, sessionId: term.sessionId, kind: "CLASS_TEACHER" },
      include: { teacher: { include: { user: true } } },
    }),
    db.user.findFirst({ where: { schoolId: user.schoolId, isActive: true, roles: { some: { role: { key: "PRINCIPAL" } } } } }),
  ]);

  const components: ComponentDef[] = term.gradingScheme.components.map((c) => ({ ...c, maxScore: c.maxScore.toString() }));
  const bands: Band[] = term.gradingScheme.bands.map((b) => ({
    ...b,
    minScore: b.minScore.toString(),
    maxScore: b.maxScore.toString(),
    gradePoint: b.gradePoint?.toString() ?? null,
  }));

  // cells[student][subject]
  const grid = enrolments.map(({ student }) =>
    sheets.map((sheet) => {
      const mine = sheet.scores.filter((x) => x.studentId === student.id);
      if (!mine.length) return { cell: null, total: null as Decimal | null };
      const cells = mine.map((x) => ({ componentId: x.componentId, value: x.value?.toString() ?? null, isAbsent: x.isAbsent }));
      const t = studentTotal(cells, components);
      const g = gradeTotal(t.total, bands);
      const cell: BroadsheetCell = {
        scores: components.map((c) => {
          const x = mine.find((m) => m.componentId === c.id);
          return !x ? "—" : x.isAbsent ? "ABS" : fmtScore(x.value?.toString() ?? null);
        }),
        total: fmtScore(t.partialTotal),
        complete: t.complete,
        grade: g?.grade ?? null,
        isPass: g?.isPass ?? false,
      };
      return { cell, total: t.total };
    }),
  );

  // Overall: average of complete subject totals, ranked across the arm (as on the report card).
  const averages = enrolments.map(({ student }, i) => ({ id: student.id, value: summarise(grid[i].map((g) => g.total)).average }));
  const partial = sheets.length < allSheets.length;
  const positions = rankWithTies(averages);
  const classAvgs = averages.map((a) => a.value).filter((v): v is Decimal => v !== null);
  const school = term.session.school;

  return {
    school: { name: school.name, shortName: school.shortName, motto: school.motto, address: school.address },
    arm: { id: arm.id, label: `${arm.class.name}${arm.name}`, stream: arm.stream },
    term: { id: term.id, label: `${TERM_LABELS[term.name]} ${term.session.name}` },
    components: components.map((c) => ({ code: c.code, name: c.name, max: fmtScore(c.maxScore) })),
    subjects: sheets.map((sheet, j) => {
      const st = summarise(grid.map((row) => row[j].total));
      return {
        id: sheet.subjectId,
        name: sheet.subject.name,
        status: sheet.status,
        average: st.average ? st.average.toFixed(2) : null,
        highest: st.highest ? fmtScore(st.highest) : null,
        lowest: st.lowest ? fmtScore(st.lowest) : null,
      };
    }),
    students: enrolments.map(({ student }, i) => {
      const row = grid[i];
      const total = row.reduce((sum, g) => (g.cell?.total ? sum.plus(g.cell.total) : sum), new Decimal(0));
      const avg = averages[i].value;
      return {
        id: student.id,
        name: fullName(student),
        admissionNo: student.admissionNo,
        cells: row.map((g) => g.cell),
        total: partial ? "" : fmtScore(total),
        average: !partial && avg ? avg.toFixed(2) : null,
        position: partial ? null : (positions.get(student.id) ?? null),
        passed: row.filter((g) => g.cell?.isPass).length,
        graded: row.filter((g) => g.cell?.grade).length,
      };
    }),
    classAverage: !partial && classAvgs.length ? classAvgs.reduce((a, b) => a.plus(b), new Decimal(0)).div(classAvgs.length).toFixed(2) : null,
    showPositions: !school.hidePositions,
    final: allSheets.length > 0 && allSheets.every((s) => isReleased(s.status)),
    partial,
    signatories: { classTeacher: classTeacher?.teacher.user.name ?? null, principal: principal?.name ?? null },
  };
}
