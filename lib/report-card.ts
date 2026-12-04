import "server-only";
import { createHash } from "node:crypto";
import { Decimal } from "decimal.js";
import type { Tx } from "./db";
import { db } from "./db";
import { AppError, notFound } from "./errors";
import { formatDay, fullName } from "./format";
import { round2 } from "./grading";
import {
  fmtScore,
  gradeTotal,
  promotionStatus,
  rankWithTies,
  studentTotal,
  summarise,
  type Band,
  type ComponentDef,
  type Promotion,
} from "./results";
import { TERM_LABELS } from "./terms";
import { isReleased } from "./workflow";

// Everything a report card shows (spec §12), built from published results only.
// Used by the PDF route, the portal and the verify page.

type Client = Tx | typeof db;

export type ReportCard = {
  school: { name: string; shortName: string; motto: string | null; address: string | null };
  term: {
    id: string;
    label: string;
    termLabel: string;
    sessionName: string;
    nextTermBegins: string | null;
    nextTermEnds: string | null;
    isThird: boolean;
  };
  student: {
    id: string;
    name: string;
    admissionNo: string;
    gender: string;
    house: string | null;
    arm: string;
    stream: string | null;
    /** "Junior" or "Senior" (secondary school section). */
    section: string;
  };
  components: { code: string; name: string; max: string }[];
  subjects: {
    name: string;
    scores: string[];
    total: string | null;
    grade: string | null;
    remark: string | null;
    classAverage: string | null;
    highest: string | null;
    lowest: string | null;
    position: number | null;
    /** The subject teacher's remark, if any. */
    comment: string | null;
  }[];
  summary: {
    totalScore: string;
    /** Sum of every subject's maximum (100 per subject). */
    totalObtainable: string;
    average: string | null;
    /** Mean of every classmate's average. */
    classAverage: string | null;
    position: number | null;
    outOf: number;
    passed: number;
    subjects: number;
  };
  /** Days the student's attendance was taken (school days so far), present (incl. late) and absent. */
  attendance: { present: number; total: number; absent: number; percent: string | null };
  /** How many subjects fell in each grade band, highest band first. */
  gradeAnalysis: { grade: string; count: number }[];
  /** Affective and psychomotor ratings (A–E) from the class teacher; null when not rated. */
  traits: { affective: { name: string; rating: string | null }[]; psychomotor: { name: string; rating: string | null }[] };
  comments: { classTeacher: string | null; classTeacherName: string | null; principal: string | null; principalName: string | null };
  /** Printed under the signature lines, whether or not they wrote a comment. */
  signatories: { classTeacher: string | null; principal: string | null };
  promotion: Promotion | null;
  showPositions: boolean;
  scoresHash: string;
  bands: { grade: string; range: string; remark: string }[];
};

/** Stable fingerprint of a student's term scores; changes after any correction. */
export async function scoresHash(client: Client, studentId: string, termId: string) {
  const scores = await client.score.findMany({
    where: { studentId, resultSheet: { termId } },
    include: { component: true, resultSheet: { include: { subject: true } } },
  });
  const lines = scores
    .map((s) => `${s.resultSheet.subject.code}:${s.component.code}:${s.isAbsent ? "ABS" : s.value?.toString()}`)
    .sort();
  return createHash("sha256").update(lines.join("|")).digest("hex");
}

export async function buildReportCard(client: Client, studentId: string, termId: string, schoolId: string): Promise<ReportCard> {
  const term = await client.term.findFirst({
    where: { id: termId, session: { schoolId } },
    include: { session: { include: { school: true } }, gradingScheme: { include: { components: { orderBy: { order: "asc" } }, bands: true } } },
  });
  if (!term) throw notFound("Term");
  const enrollment = await client.enrollment.findFirst({
    where: { studentId, sessionId: term.sessionId, student: { schoolId } },
    include: { student: true, classArm: { include: { class: true } } },
  });
  if (!enrollment) throw notFound("Student");
  const armId = enrollment.classArmId;

  const sheets = await client.resultSheet.findMany({
    where: { termId, classArmId: armId },
    include: { subject: true, scores: true },
    orderBy: { subject: { name: "asc" } },
  });
  if (!sheets.length || !sheets.every((s) => isReleased(s.status))) {
    throw new AppError("Report cards are available once every subject for this class and term is published.", "FORBIDDEN");
  }

  const components: ComponentDef[] = term.gradingScheme.components.map((c) => ({ ...c, maxScore: c.maxScore.toString() }));
  const bands: Band[] = term.gradingScheme.bands.map((b) => ({ ...b, minScore: b.minScore.toString(), maxScore: b.maxScore.toString(), gradePoint: b.gradePoint?.toString() ?? null }));
  const classmates = await client.enrollment.findMany({ where: { classArmId: armId, sessionId: term.sessionId, student: { isActive: true } }, select: { studentId: true } });
  const ids = classmates.map((c) => c.studentId);

  const comments = await client.comment.findMany({ where: { studentId, termId }, include: { author: true } });
  const subjectComment = new Map(comments.filter((c) => c.kind === "SUBJECT_TEACHER" && c.subjectId).map((c) => [c.subjectId!, c.body]));

  const cellsOf = (sheet: (typeof sheets)[number], sid: string) =>
    sheet.scores.filter((x) => x.studentId === sid).map((x) => ({ componentId: x.componentId, value: x.value?.toString() ?? null, isAbsent: x.isAbsent }));

  // Per subject: this student's row plus class stats and subject position.
  const subjects = sheets.map((sheet) => {
    const totals = ids.map((sid) => ({ id: sid, value: studentTotal(cellsOf(sheet, sid), components).total }));
    const mine = studentTotal(cellsOf(sheet, studentId), components);
    const stats = summarise(totals.map((t) => t.value));
    const g = gradeTotal(mine.total, bands);
    return {
      name: sheet.subject.name,
      comment: subjectComment.get(sheet.subjectId) ?? null,
      scores: components.map((c) => {
        const cell = cellsOf(sheet, studentId).find((x) => x.componentId === c.id);
        return !cell ? "—" : cell.isAbsent ? "ABS" : fmtScore(cell.value);
      }),
      total: mine.total ? fmtScore(mine.total) : null,
      totalRaw: mine.total,
      grade: g?.grade ?? null,
      remark: g?.remark ?? null,
      isPass: g?.isPass ?? false,
      classAverage: stats.average ? stats.average.toFixed(2) : null,
      highest: stats.highest ? fmtScore(stats.highest) : null,
      lowest: stats.lowest ? fmtScore(stats.lowest) : null,
      position: rankWithTies(totals).get(studentId) ?? null,
      perStudent: totals,
    };
  });

  // Overall: average of each classmate's subject totals, ranked across the arm.
  const averages = ids.map((sid) => ({
    id: sid,
    value: summarise(subjects.map((s) => s.perStudent.find((p) => p.id === sid)?.value ?? null)).average,
  }));
  const mineAvg = averages.find((a) => a.id === studentId)?.value ?? null;
  const totalScore = subjects.reduce((sum, s) => (s.totalRaw ? sum.plus(s.totalRaw) : sum), new Decimal(0));

  const attendance = await client.attendance.groupBy({ by: ["status"], where: { studentId, termId }, _count: true });
  const count = (statuses: string[]) => attendance.filter((a) => statuses.includes(a.status)).reduce((n, a) => n + a._count, 0);
  const present = count(["PRESENT", "LATE"]);
  const days = count(["PRESENT", "LATE", "ABSENT", "EXCUSED"]);
  const ct = comments.find((c) => c.kind === "CLASS_TEACHER");
  const pr = comments.find((c) => c.kind === "PRINCIPAL");

  // Promotion appears on the Third Term card only, from the session's released results.
  let promotion: Promotion | null = null;
  if (term.name === "THIRD") {
    const sessionSheets = await client.resultSheet.findMany({
      where: { classArmId: armId, term: { sessionId: term.sessionId }, status: { in: ["PUBLISHED", "LOCKED"] } },
      include: { subject: true, scores: { where: { studentId } } },
    });
    const bySubject = new Map<string, { name: string; required: boolean; totals: (Decimal | null)[] }>();
    for (const sh of sessionSheets) {
      const entry = bySubject.get(sh.subjectId) ?? { name: sh.subject.name, required: sh.subject.requiredForPromotion, totals: [] };
      entry.totals.push(
        studentTotal(sh.scores.map((x) => ({ componentId: x.componentId, value: x.value?.toString() ?? null, isAbsent: x.isAbsent })), components).total,
      );
      bySubject.set(sh.subjectId, entry);
    }
    const subjectAverages = [...bySubject.values()].map((s) => ({ ...s, avg: summarise(s.totals).average }));
    promotion = promotionStatus({
      sessionAverage: summarise(subjectAverages.map((s) => s.avg)).average,
      minAverage: term.session.school.promotionMinAverage.toString(),
      required: subjectAverages.filter((s) => s.required).map((s) => ({ name: s.name, sessionAverage: s.avg })),
      bands,
    });
  }

  const classAvgs = averages.map((a) => a.value).filter((v): v is Decimal => v !== null);
  const classAverage = classAvgs.length ? classAvgs.reduce((a, b) => a.plus(b), new Decimal(0)).div(classAvgs.length) : null;

  const [traitList, traitRatings, classTeacherAssignment, principalUser] = await Promise.all([
    client.trait.findMany({ where: { schoolId }, orderBy: [{ domain: "asc" }, { order: "asc" }] }),
    client.traitRating.findMany({ where: { studentId, termId } }),
    client.teacherAssignment.findFirst({
      where: { classArmId: armId, sessionId: term.sessionId, kind: "CLASS_TEACHER" },
      include: { teacher: { include: { user: true } } },
    }),
    client.user.findFirst({ where: { schoolId, isActive: true, roles: { some: { role: { key: "PRINCIPAL" } } } } }),
  ]);
  const ratingOf = (traitId: string) => traitRatings.find((r) => r.traitId === traitId)?.rating ?? null;
  const traitRows = (domain: "AFFECTIVE" | "PSYCHOMOTOR") =>
    traitList.filter((t) => t.domain === domain).map((t) => ({ name: t.name, rating: ratingOf(t.id) }));
  const sortedBands = [...bands].sort((a, b) => new Decimal(b.minScore).comparedTo(a.minScore));

  const school = term.session.school;
  return {
    school: { name: school.name, shortName: school.shortName, motto: school.motto, address: school.address },
    term: {
      id: term.id,
      label: `${TERM_LABELS[term.name]} ${term.session.name}`,
      termLabel: TERM_LABELS[term.name],
      sessionName: term.session.name,
      nextTermBegins: term.nextTermBegins ? formatDay(term.nextTermBegins, { weekday: "long" }) : null,
      nextTermEnds: term.nextTermEnds ? formatDay(term.nextTermEnds, { weekday: "long" }) : null,
      isThird: term.name === "THIRD",
    },
    student: {
      id: enrollment.student.id,
      name: fullName(enrollment.student),
      admissionNo: enrollment.student.admissionNo,
      gender: enrollment.student.gender === "MALE" ? "Male" : "Female",
      house: enrollment.student.house,
      arm: `${enrollment.classArm.class.name}${enrollment.classArm.name}`,
      stream: enrollment.classArm.stream,
      section: enrollment.classArm.class.section,
    },
    components: components.map((c) => ({ code: c.code, name: c.name, max: fmtScore(c.maxScore) })),
    subjects: subjects.map((x) => ({
      name: x.name,
      scores: x.scores,
      total: x.total,
      grade: x.grade,
      remark: x.remark,
      classAverage: x.classAverage,
      highest: x.highest,
      lowest: x.lowest,
      position: x.position,
      comment: x.comment,
    })),
    summary: {
      totalScore: fmtScore(round2(totalScore)),
      totalObtainable: fmtScore(components.reduce((sum, c) => sum.plus(c.maxScore), new Decimal(0)).times(subjects.length)),
      average: mineAvg ? mineAvg.toFixed(2) : null,
      classAverage: classAverage ? classAverage.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2) : null,
      position: rankWithTies(averages).get(studentId) ?? null,
      outOf: ids.length,
      passed: subjects.filter((s) => s.isPass).length,
      subjects: subjects.length,
    },
    attendance: { present, total: days, absent: days - present, percent: days ? ((present / days) * 100).toFixed(1) : null },
    gradeAnalysis: sortedBands.map((b) => ({ grade: b.grade, count: subjects.filter((x) => x.grade === b.grade).length })),
    traits: { affective: traitRows("AFFECTIVE"), psychomotor: traitRows("PSYCHOMOTOR") },
    comments: {
      classTeacher: ct?.body ?? null,
      classTeacherName: ct?.author.name ?? null,
      principal: pr?.body ?? null,
      principalName: pr?.author.name ?? null,
    },
    signatories: { classTeacher: classTeacherAssignment?.teacher.user.name ?? null, principal: principalUser?.name ?? null },
    promotion,
    showPositions: !school.hidePositions,
    scoresHash: await scoresHash(client, studentId, termId),
    bands: sortedBands.map((b) => ({ grade: b.grade, range: `${fmtScore(b.minScore)}–${fmtScore(b.maxScore)}`, remark: b.remark })),
  };
}
