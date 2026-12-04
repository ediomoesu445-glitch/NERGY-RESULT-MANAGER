import "server-only";
import type { CommentKind, CommentSource } from "@/generated/prisma/enums";
import { writeAudit } from "../audit";
import type { Tx } from "../db";
import { AppError, forbidden, notFound } from "../errors";
import { can, type UserContext } from "../permissions";
import { TERM_LABELS } from "../terms";
import { scoresEditable } from "../workflow";
import { loadSheet, resourceFor, sheetTeacher } from "./sheets";

/**
 * Report-card comments follow the result lock (CLAUDE.md): class-teacher and principal
 * comments are editable until every sheet for the student's arm and term is published.
 */
export async function armTermReleased(tx: Tx, classArmId: string, termId: string) {
  const [total, open] = await Promise.all([
    tx.resultSheet.count({ where: { classArmId, termId } }),
    tx.resultSheet.count({ where: { classArmId, termId, status: { notIn: ["PUBLISHED", "LOCKED"] } } }),
  ]);
  return total > 0 && open === 0;
}

export type CommentTarget =
  | { kind: "SUBJECT_TEACHER"; sheetId: string }
  | { kind: "CLASS_TEACHER" | "PRINCIPAL"; termId: string };

/**
 * Who may write this comment for this student, and is it still open? Throws if not.
 * Subject comments: the subject teacher, while the sheet is DRAFT.
 * Class-teacher / principal comments: until the arm's sheets are all published.
 */
export async function assertCanComment(tx: Tx, user: UserContext, target: CommentTarget, studentId: string) {
  if (target.kind === "SUBJECT_TEACHER") {
    const s = await loadSheet(tx, target.sheetId, user.schoolId);
    const t = await sheetTeacher(tx, s);
    if (!can(user, "scores.enter", resourceFor(s, t?.id ?? null))) throw forbidden();
    if (!scoresEditable(s.status)) throw new AppError("This sheet has left draft, so its subject comments are locked.");
    const enrolled = await tx.enrollment.findFirst({ where: { studentId, classArmId: s.classArmId, sessionId: s.term.sessionId } });
    if (!enrolled) throw notFound("Student");
    return { termId: s.termId, subjectId: s.subjectId, classArmId: s.classArmId, termLabel: `${TERM_LABELS[s.term.name]} ${s.term.session.name}` };
  }
  const term = await tx.term.findFirst({ where: { id: target.termId, session: { schoolId: user.schoolId } }, include: { session: true } });
  if (!term) throw notFound("Term");
  const enrollment = await tx.enrollment.findFirst({ where: { studentId, sessionId: term.sessionId, student: { schoolId: user.schoolId } } });
  if (!enrollment) throw notFound("Student");
  const permission = target.kind === "CLASS_TEACHER" ? "comments.classTeacher" : "comments.principal";
  if (!can(user, permission, { studentId, studentArmId: enrollment.classArmId })) throw forbidden();
  if (await armTermReleased(tx, enrollment.classArmId, term.id)) {
    throw new AppError("These results are published, so report-card comments are locked.");
  }
  return { termId: term.id, subjectId: null, classArmId: enrollment.classArmId, termLabel: `${TERM_LABELS[term.name]} ${term.session.name}` };
}

const WHO: Record<CommentKind, string> = {
  SUBJECT_TEACHER: "subject teacher's",
  CLASS_TEACHER: "class teacher's",
  PRINCIPAL: "principal's",
};

export async function saveComment(
  tx: Tx,
  user: UserContext,
  input: { target: CommentTarget; studentId: string; body: string; source?: CommentSource; aiOutputId?: string | null },
) {
  const ctx = await assertCanComment(tx, user, input.target, input.studentId);
  const kind = input.target.kind;
  const student = await tx.student.findUniqueOrThrow({ where: { id: input.studentId } });
  const body = input.body.trim();
  const existing = await tx.comment.findFirst({
    where: { studentId: input.studentId, termId: ctx.termId, kind, subjectId: ctx.subjectId },
  });
  if ((existing?.body ?? "") === body && !input.aiOutputId) return existing;

  const data = { body, authorId: user.id, source: input.source ?? "MANUAL", aiOutputId: input.aiOutputId ?? null };
  const saved = existing
    ? body
      ? await tx.comment.update({ where: { id: existing.id }, data })
      : await tx.comment.delete({ where: { id: existing.id } })
    : body
      ? await tx.comment.create({ data: { ...data, studentId: input.studentId, termId: ctx.termId, kind, subjectId: ctx.subjectId } })
      : null;

  const via = input.source === "AI_ACCEPTED" ? " (accepted an AI suggestion)" : input.source === "AI_EDITED" ? " (edited an AI suggestion)" : "";
  await writeAudit(tx, {
    schoolId: user.schoolId,
    actorId: user.id,
    action: existing ? (body ? "comment.update" : "comment.delete") : "comment.create",
    entityType: "Comment",
    entityId: saved?.id ?? existing!.id,
    studentId: input.studentId,
    summary: `${user.name} ${existing ? (body ? "edited" : "removed") : "wrote"} the ${WHO[kind]} comment for ${student.admissionNo} (${ctx.termLabel})${via}`,
    before: existing ? { body: existing.body } : undefined,
    after: body ? { body, source: data.source } : undefined,
  });
  return saved;
}
