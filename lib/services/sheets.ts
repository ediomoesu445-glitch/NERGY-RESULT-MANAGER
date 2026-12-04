import "server-only";
import { Decimal } from "decimal.js";
import type { Prisma } from "@/generated/prisma/client";
import type { SheetStatus } from "@/generated/prisma/enums";
import { writeAudit, writeAuditMany, type AuditEntry } from "../audit";
import type { Tx } from "../db";
import { AppError, forbidden, notFound } from "../errors";
import { scanAndStoreFlags } from "../flag-scan";
import { notify, usersWithRole } from "../notify";
import { can, type Resource, type UserContext } from "../permissions";
import { fmtScore, parseCell, processSheet } from "../results";
import { TERM_LABELS } from "../terms";
import {
  checkTransition,
  correctable,
  permissionFor,
  scoresEditable,
  STATUS_LABELS,
  transitionTarget,
  verbFor,
  type WorkflowAction,
} from "../workflow";

// Result-sheet services. Each takes the transaction its caller opened, so a change,
// its audit rows and its notifications commit (or roll back) together.

const sheetInclude = {
  term: { include: { session: true, gradingScheme: { include: { components: { orderBy: { order: "asc" } }, bands: true } } } },
  classArm: { include: { class: true } },
  subject: { include: { department: true } },
} satisfies Prisma.ResultSheetInclude;

export type LoadedSheet = Prisma.ResultSheetGetPayload<{ include: typeof sheetInclude }>;

export async function loadSheet(tx: Tx, sheetId: string, schoolId: string): Promise<LoadedSheet> {
  const sheet = await tx.resultSheet.findFirst({
    where: { id: sheetId, term: { session: { schoolId } } },
    include: sheetInclude,
  });
  if (!sheet) throw notFound("Result sheet");
  return sheet;
}

export const sheetLabel = (s: LoadedSheet) =>
  `${s.classArm.class.name}${s.classArm.name} ${s.subject.name} (${TERM_LABELS[s.term.name]} ${s.term.session.name})`;

/** The subject teacher assigned to this sheet's arm + subject for its session. */
export async function sheetTeacher(tx: Tx, s: Pick<LoadedSheet, "classArmId" | "subjectId" | "term">) {
  const a = await tx.teacherAssignment.findFirst({
    where: { classArmId: s.classArmId, subjectId: s.subjectId, sessionId: s.term.sessionId, kind: "SUBJECT_TEACHER" },
    include: { teacher: { include: { user: true } } },
  });
  return a?.teacher ?? null;
}

/**
 * Permission resource for a sheet. The department "has an HOD" for review purposes only
 * if that HOD isn't the sheet's own teacher; otherwise the Principal reviews.
 */
export function resourceFor(s: LoadedSheet, teacherId: string | null): Resource {
  const hod = s.subject.department.hodTeacherId;
  return {
    classArmId: s.classArmId,
    subjectId: s.subjectId,
    departmentId: s.subject.departmentId,
    departmentHasHod: !!hod && hod !== teacherId,
  };
}

export async function sheetResource(tx: Tx, sheetId: string, schoolId: string): Promise<Resource> {
  const s = await loadSheet(tx, sheetId, schoolId);
  const t = await sheetTeacher(tx, s);
  return resourceFor(s, t?.id ?? null);
}

/** Students enrolled in the sheet's arm for its session, in register order. */
export async function sheetStudents(tx: Tx, s: Pick<LoadedSheet, "classArmId" | "term">) {
  const rows = await tx.enrollment.findMany({
    where: { classArmId: s.classArmId, sessionId: s.term.sessionId, student: { isActive: true } },
    include: { student: true },
    orderBy: [{ student: { lastName: "asc" } }, { student: { firstName: "asc" } }],
  });
  return rows.map((r) => r.student);
}

export async function computeSheet(tx: Tx, s: LoadedSheet) {
  const [students, scores] = await Promise.all([
    sheetStudents(tx, s),
    tx.score.findMany({ where: { resultSheetId: s.id } }),
  ]);
  const processed = processSheet({
    components: s.term.gradingScheme.components.map((c) => ({ ...c, maxScore: c.maxScore.toString() })),
    bands: s.term.gradingScheme.bands.map((b) => ({ ...b, minScore: b.minScore.toString(), maxScore: b.maxScore.toString() })),
    students: students.map((st) => ({
      studentId: st.id,
      cells: scores
        .filter((x) => x.studentId === st.id)
        .map((x) => ({ componentId: x.componentId, value: x.value?.toString() ?? null, isAbsent: x.isAbsent })),
    })),
  });
  return { students, scores, ...processed };
}

/** Create any missing sheets for a term from the session's subject assignments. */
export async function ensureSheets(tx: Tx, termId: string) {
  const term = await tx.term.findUniqueOrThrow({ where: { id: termId } });
  const assignments = await tx.teacherAssignment.findMany({
    where: { sessionId: term.sessionId, kind: "SUBJECT_TEACHER", subjectId: { not: null } },
    select: { classArmId: true, subjectId: true },
  });
  if (!assignments.length) return;
  await tx.resultSheet.createMany({
    data: assignments.map((a) => ({ termId, classArmId: a.classArmId, subjectId: a.subjectId! })),
    skipDuplicates: true,
  });
}

// ─── Score entry ─────────────────────────────────────────────────────────────

export type CellInput = { studentId: string; componentId: string; raw: string };
export type CellResult = { studentId: string; componentId: string; ok: boolean; message?: string };

const show = (v: { value: Prisma.Decimal | null; isAbsent: boolean } | null) =>
  !v ? "blank" : v.isAbsent ? "ABS" : fmtScore(v.value!.toString());

/**
 * Save a batch of score cells. Only DRAFT sheets accept scores (the lock). Each changed
 * cell writes one audit row; each rejected value writes a score.rejected row, so
 * attempts like 105 out of 70 stay on record.
 */
export async function saveScores(tx: Tx, user: UserContext, sheetId: string, cells: CellInput[]) {
  const s = await loadSheet(tx, sheetId, user.schoolId);
  const teacher = await sheetTeacher(tx, s);
  if (!can(user, "scores.enter", resourceFor(s, teacher?.id ?? null))) throw forbidden();
  if (!scoresEditable(s.status)) {
    throw new AppError(
      s.status === "LOCKED"
        ? "This sheet is locked. Locked results can't change."
        : s.status === "PUBLISHED"
          ? "This sheet is published. Use a correction request to change a score."
          : `This sheet is ${STATUS_LABELS[s.status].toLowerCase()} and waiting on someone else, so scores can't change. Ask for it to be returned to draft.`,
      "CONFLICT",
    );
  }

  const components = new Map(s.term.gradingScheme.components.map((c) => [c.id, c]));
  const students = new Map((await sheetStudents(tx, s)).map((st) => [st.id, st]));
  const existing = await tx.score.findMany({ where: { resultSheetId: s.id } });
  const label = sheetLabel(s);
  const results: CellResult[] = [];
  const audits: AuditEntry[] = [];

  for (const cell of cells) {
    const comp = components.get(cell.componentId);
    const student = students.get(cell.studentId);
    if (!comp || !student) {
      results.push({ ...cell, ok: false, message: "Not part of this sheet" });
      continue;
    }
    const parsed = parseCell(cell.raw, comp.maxScore.toString());
    const where = `${comp.name} for ${student.admissionNo} in ${label}`;
    if (parsed.kind === "error") {
      results.push({ studentId: cell.studentId, componentId: cell.componentId, ok: false, message: parsed.message });
      audits.push({
        schoolId: user.schoolId,
        actorId: user.id,
        action: "score.rejected",
        entityType: "ResultSheet",
        entityId: s.id,
        studentId: student.id,
        summary: `${user.name} tried to enter "${cell.raw.trim().slice(0, 12)}" for ${where}; it was rejected (${parsed.message.toLowerCase()})`,
        after: { component: comp.code, value: cell.raw.trim().slice(0, 12), max: comp.maxScore.toString() },
      });
      continue;
    }
    const prev = existing.find((x) => x.studentId === student.id && x.componentId === comp.id) ?? null;
    const next =
      parsed.kind === "empty"
        ? null
        : { value: parsed.kind === "value" ? new Decimal(parsed.value) : null, isAbsent: parsed.kind === "absent" };
    const same =
      (!prev && !next) ||
      (prev && next && prev.isAbsent === next.isAbsent && (prev.value?.toString() ?? null) === (next.value?.toString() ?? null));
    if (same) {
      results.push({ studentId: cell.studentId, componentId: cell.componentId, ok: true });
      continue;
    }
    if (!next) {
      await tx.score.delete({ where: { id: prev!.id } });
    } else {
      await tx.score.upsert({
        where: { resultSheetId_studentId_componentId: { resultSheetId: s.id, studentId: student.id, componentId: comp.id } },
        create: { resultSheetId: s.id, studentId: student.id, componentId: comp.id, value: next.value?.toString() ?? null, isAbsent: next.isAbsent, enteredById: user.id },
        update: { value: next.value?.toString() ?? null, isAbsent: next.isAbsent, enteredById: user.id },
      });
    }
    const after = next ? { value: next.value?.toString() ?? null, isAbsent: next.isAbsent } : null;
    const nextShown = !next ? "blank" : next.isAbsent ? "ABS" : fmtScore(next.value!.toString());
    audits.push({
      schoolId: user.schoolId,
      actorId: user.id,
      action: !prev ? "score.create" : !next ? "score.clear" : "score.update",
      entityType: "Score",
      entityId: prev?.id ?? `${s.id}:${student.id}:${comp.id}`,
      studentId: student.id,
      summary: !prev
        ? `${user.name} entered ${where} as ${nextShown}`
        : !next
          ? `${user.name} cleared ${where} (was ${show(prev)})`
          : `${user.name} changed ${where} from ${show(prev)} to ${nextShown}`,
      before: prev ? { value: prev.value?.toString() ?? null, isAbsent: prev.isAbsent } : undefined,
      after: after ?? undefined,
    });
    results.push({ studentId: cell.studentId, componentId: cell.componentId, ok: true });
  }
  await writeAuditMany(tx, audits);
  if (audits.some((a) => a.action !== "score.rejected")) {
    await tx.resultSheet.update({ where: { id: s.id }, data: { updatedAt: new Date() } });
  }
  return results;
}

// ─── Workflow transitions ────────────────────────────────────────────────────

async function recipientsAfter(tx: Tx, s: LoadedSheet, to: SheetStatus, teacherUserId: string | null, teacherId: string | null) {
  if (to === "SUBMITTED") {
    const hodId = s.subject.department.hodTeacherId;
    if (hodId && hodId !== teacherId) {
      const hod = await tx.teacher.findUnique({ where: { id: hodId } });
      return hod ? [hod.userId] : [];
    }
    return usersWithRole(tx, s.term.session.schoolId, "PRINCIPAL");
  }
  if (to === "REVIEWED") return usersWithRole(tx, s.term.session.schoolId, "PRINCIPAL");
  if (to === "APPROVED") return usersWithRole(tx, s.term.session.schoolId, "SCHOOL_ADMIN");
  if (to === "DRAFT") return teacherUserId ? [teacherUserId] : [];
  return [];
}

export async function transitionSheet(
  tx: Tx,
  user: UserContext,
  input: { sheetId: string; action: WorkflowAction; note?: string | null },
) {
  const s = await loadSheet(tx, input.sheetId, user.schoolId);
  const teacher = await sheetTeacher(tx, s);
  const permission = permissionFor(input.action, s.status);
  if (!permission || !can(user, permission, resourceFor(s, teacher?.id ?? null))) {
    // Distinguish "wrong state" from "wrong person" for a clearer message.
    if (!transitionTarget(input.action, s.status)) {
      throw new AppError(checkTransition({ action: input.action, status: s.status, complete: true, actorTeachesSheet: false, note: input.note }) ?? "Not allowed.");
    }
    throw forbidden(`You can't ${input.action} this sheet.`);
  }
  const { summary } = await computeSheet(tx, s);
  const openFlags =
    input.action === "review" ? await tx.flag.count({ where: { resultSheetId: s.id, kind: "ANOMALY", status: "OPEN" } }) : 0;
  const problem = checkTransition({
    action: input.action,
    status: s.status,
    note: input.note,
    complete: summary.incomplete === 0 && summary.total > 0,
    actorTeachesSheet: !!teacher && teacher.userId === user.id,
    openFlags,
  });
  if (problem) throw new AppError(problem);

  const to = transitionTarget(input.action, s.status)!;
  const now = new Date();
  // Optimistic lock: only move it if nobody else moved it first.
  const moved = await tx.resultSheet.updateMany({
    where: { id: s.id, status: s.status },
    data: {
      status: to,
      ...(to === "SUBMITTED" ? { submittedAt: now } : {}),
      ...(to === "PUBLISHED" ? { publishedAt: now } : {}),
    },
  });
  if (moved.count !== 1) throw new AppError("Someone else just changed this sheet. Refresh to see its current state.", "CONFLICT");

  const note = input.note?.trim() || null;
  await tx.statusHistory.create({ data: { resultSheetId: s.id, fromStatus: s.status, toStatus: to, actorId: user.id, note } });
  const label = sheetLabel(s);
  await writeAudit(tx, {
    schoolId: user.schoolId,
    actorId: user.id,
    action: "sheet.transition",
    entityType: "ResultSheet",
    entityId: s.id,
    summary: `${user.name} ${verbFor(input.action)} ${label}${note ? `: "${note}"` : ""}`,
    before: { status: s.status },
    after: { status: to },
    reason: note,
  });

  const recipients = (await recipientsAfter(tx, s, to, teacher?.userId ?? null, teacher?.id ?? null)).filter((id) => id !== user.id);
  const short = `${s.classArm.class.name}${s.classArm.name} ${s.subject.name}`;
  const titles: Partial<Record<SheetStatus, string>> = {
    SUBMITTED: `${short} is waiting for your review`,
    REVIEWED: `${short} is waiting for your approval`,
    APPROVED: `${short} is approved and ready to publish`,
    DRAFT: `${short} was returned to you`,
  };
  if (titles[to]) {
    await notify(tx, recipients, {
      type: `sheet.${to.toLowerCase()}`,
      title: titles[to]!,
      body: to === "DRAFT" ? `${user.name}: "${note}"` : `${user.name} ${verbFor(input.action)} it.`,
      link: `/results/${s.id}`,
    });
  }
  if (to === "PUBLISHED") await announceIfArmComplete(tx, s);
  // Run the anomaly rules on submit so the reviewer sees any flags with the sheet.
  const flags = to === "SUBMITTED" ? await scanAndStoreFlags(tx, s.id, { checkMissing: true }) : [];
  return { from: s.status, to, flags: flags.length };
}

/** Decision E4: one notice per student and parent when the arm's last sheet is published. */
async function announceIfArmComplete(tx: Tx, s: LoadedSheet) {
  const pending = await tx.resultSheet.count({
    where: { termId: s.termId, classArmId: s.classArmId, status: { notIn: ["PUBLISHED", "LOCKED"] } },
  });
  if (pending) return;
  const students = await tx.enrollment.findMany({
    where: { classArmId: s.classArmId, sessionId: s.term.sessionId },
    include: { student: { include: { guardians: { include: { guardian: true } } } } },
  });
  const userIds = students.flatMap((e) => [e.student.userId, ...e.student.guardians.map((g) => g.guardian.userId)]).filter((x): x is string => !!x);
  const termLabel = `${TERM_LABELS[s.term.name]} ${s.term.session.name}`;
  await notify(tx, userIds, {
    type: "result.published",
    title: `${TERM_LABELS[s.term.name]} results are now available`,
    body: `${termLabel} results for ${s.classArm.class.name}${s.classArm.name} have been published. View them and download the report card.`,
    link: "/portal",
  });
}

/** Admin "close term": lock every published sheet. Only once all sheets are published (E2). */
export async function closeTerm(tx: Tx, user: UserContext, termId: string) {
  if (!can(user, "results.lock")) throw forbidden();
  const term = await tx.term.findFirst({ where: { id: termId, session: { schoolId: user.schoolId } }, include: { session: true } });
  if (!term) throw notFound("Term");
  if (term.closedAt) throw new AppError("This term is already closed.");
  const sheets = await tx.resultSheet.findMany({ where: { termId }, select: { id: true, status: true } });
  const open = sheets.filter((x) => x.status !== "PUBLISHED" && x.status !== "LOCKED");
  if (!sheets.length || open.length) {
    throw new AppError(`${open.length} sheet${open.length === 1 ? " is" : "s are"} not published yet. Every sheet must be published before the term can close.`);
  }
  const toLock = sheets.filter((x) => x.status === "PUBLISHED");
  const now = new Date();
  await tx.resultSheet.updateMany({ where: { id: { in: toLock.map((x) => x.id) } }, data: { status: "LOCKED", lockedAt: now } });
  await tx.statusHistory.createMany({
    data: toLock.map((x) => ({ resultSheetId: x.id, fromStatus: "PUBLISHED" as const, toStatus: "LOCKED" as const, actorId: user.id, note: "Term closed" })),
  });
  await tx.term.update({ where: { id: termId }, data: { closedAt: now } });
  const termLabel = `${TERM_LABELS[term.name]} ${term.session.name}`;
  await writeAudit(tx, {
    schoolId: user.schoolId,
    actorId: user.id,
    action: "term.close",
    entityType: "Term",
    entityId: termId,
    summary: `${user.name} closed ${termLabel} and locked ${toLock.length} result sheets`,
    after: { locked: toLock.length },
  });
  return { locked: toLock.length };
}

// ─── Corrections (§14) ───────────────────────────────────────────────────────

export async function requestCorrection(
  tx: Tx,
  user: UserContext,
  input: { sheetId: string; studentId: string; componentId: string; raw: string; reason: string },
) {
  const s = await loadSheet(tx, input.sheetId, user.schoolId);
  const teacher = await sheetTeacher(tx, s);
  if (!can(user, "corrections.request", resourceFor(s, teacher?.id ?? null))) throw forbidden();
  if (!correctable(s.status)) {
    throw new AppError(
      s.status === "LOCKED"
        ? "This term is closed and its results are locked. Locked results are final."
        : "Corrections are for published results. While a sheet is in the workflow, ask for it to be returned to draft instead.",
    );
  }
  const comp = s.term.gradingScheme.components.find((c) => c.id === input.componentId);
  const student = (await sheetStudents(tx, s)).find((st) => st.id === input.studentId);
  if (!comp || !student) throw new AppError("That student or component isn't on this sheet.");
  const parsed = parseCell(input.raw, comp.maxScore.toString());
  if (parsed.kind === "error") throw new AppError(parsed.message);
  if (parsed.kind === "empty") throw new AppError("Enter the corrected score, or ABS for absent.");
  const current = await tx.score.findUnique({
    where: { resultSheetId_studentId_componentId: { resultSheetId: s.id, studentId: student.id, componentId: comp.id } },
  });
  const newValue = parsed.kind === "value" ? parsed.value : null;
  if (current && current.isAbsent === (parsed.kind === "absent") && (current.value?.toString() ?? null) === newValue) {
    throw new AppError("That is already the recorded score.");
  }
  const open = await tx.correctionRequest.findFirst({
    where: { resultSheetId: s.id, studentId: student.id, componentId: comp.id, status: "PENDING" },
  });
  if (open) throw new AppError("There is already a pending correction for this score.");

  const req = await tx.correctionRequest.create({
    data: {
      resultSheetId: s.id,
      studentId: student.id,
      componentId: comp.id,
      oldValue: current?.value ?? null,
      oldIsAbsent: current?.isAbsent ?? false,
      newValue,
      newIsAbsent: parsed.kind === "absent",
      reason: input.reason.trim(),
      requestedById: user.id,
    },
  });
  const oldShown = show(current);
  const newShown = parsed.kind === "absent" ? "ABS" : fmtScore(newValue);
  await writeAudit(tx, {
    schoolId: user.schoolId,
    actorId: user.id,
    action: "correction.request",
    entityType: "CorrectionRequest",
    entityId: req.id,
    studentId: student.id,
    summary: `${user.name} requested a correction to ${s.subject.name} (${comp.name}) for ${student.admissionNo} from ${oldShown} to ${newShown}`,
    before: { value: current?.value?.toString() ?? null, isAbsent: current?.isAbsent ?? false },
    after: { value: newValue, isAbsent: parsed.kind === "absent" },
    reason: input.reason.trim(),
  });
  await notify(tx, await usersWithRole(tx, user.schoolId, "PRINCIPAL"), {
    type: "correction.requested",
    title: `Correction requested: ${s.classArm.class.name}${s.classArm.name} ${s.subject.name}`,
    body: `${user.name} asks to change ${comp.name} for ${student.firstName} ${student.lastName} from ${oldShown} to ${newShown}.`,
    link: "/corrections",
  });
  return req;
}

export async function decideCorrection(
  tx: Tx,
  user: UserContext,
  input: { requestId: string; approve: boolean; note?: string | null },
) {
  if (!can(user, "corrections.decide")) throw forbidden();
  const req = await tx.correctionRequest.findFirst({
    where: { id: input.requestId, resultSheet: { term: { session: { schoolId: user.schoolId } } } },
    include: { student: true, component: true, requestedBy: true },
  });
  if (!req) throw notFound("Correction request");
  if (req.status !== "PENDING") throw new AppError("This request has already been decided.");
  const s = await loadSheet(tx, req.resultSheetId, user.schoolId);
  const note = input.note?.trim() || null;
  if (!input.approve && (!note || note.length < 5)) throw new AppError("Add a short note explaining why the correction is rejected.");

  const oldShown = req.oldIsAbsent ? "ABS" : req.oldValue ? fmtScore(req.oldValue.toString()) : "blank";
  const newShown = req.newIsAbsent ? "ABS" : fmtScore(req.newValue?.toString() ?? null);

  if (input.approve) {
    if (!correctable(s.status)) throw new AppError("The sheet is locked now, so this correction can't be applied.");
    const current = await tx.score.findUnique({
      where: { resultSheetId_studentId_componentId: { resultSheetId: s.id, studentId: req.studentId, componentId: req.componentId } },
    });
    const unchanged =
      (current?.value?.toString() ?? null) === (req.oldValue?.toString() ?? null) && (current?.isAbsent ?? false) === req.oldIsAbsent;
    if (!unchanged) throw new AppError("The score changed after this request was made. Reject it and ask for a fresh request.", "CONFLICT");
    await tx.score.upsert({
      where: { resultSheetId_studentId_componentId: { resultSheetId: s.id, studentId: req.studentId, componentId: req.componentId } },
      create: { resultSheetId: s.id, studentId: req.studentId, componentId: req.componentId, value: req.newValue, isAbsent: req.newIsAbsent, enteredById: req.requestedById },
      update: { value: req.newValue, isAbsent: req.newIsAbsent, enteredById: req.requestedById },
    });
    // The spec §15 audit record: user, action, student, old, new, time, reason.
    await writeAudit(tx, {
      schoolId: user.schoolId,
      actorId: user.id,
      action: "score.correct",
      entityType: "Score",
      entityId: current?.id ?? req.id,
      studentId: req.studentId,
      summary: `${req.requestedBy.name} modified ${s.subject.name} score (${req.component.name}) for ${req.student.admissionNo} from ${oldShown} to ${newShown}, approved by ${user.name}`,
      before: { value: req.oldValue?.toString() ?? null, isAbsent: req.oldIsAbsent },
      after: { value: req.newValue?.toString() ?? null, isAbsent: req.newIsAbsent },
      reason: req.reason,
    });
  }
  await tx.correctionRequest.update({
    where: { id: req.id },
    data: { status: input.approve ? "APPROVED" : "REJECTED", decidedById: user.id, decidedAt: new Date(), decisionNote: note },
  });
  await writeAudit(tx, {
    schoolId: user.schoolId,
    actorId: user.id,
    action: input.approve ? "correction.approve" : "correction.reject",
    entityType: "CorrectionRequest",
    entityId: req.id,
    studentId: req.studentId,
    summary: `${user.name} ${input.approve ? "approved" : "rejected"} the correction to ${s.subject.name} (${req.component.name}) for ${req.student.admissionNo}${note ? `: "${note}"` : ""}`,
    reason: note,
  });
  await notify(tx, [req.requestedById], {
    type: input.approve ? "correction.approved" : "correction.rejected",
    title: `Correction ${input.approve ? "approved" : "rejected"}: ${s.classArm.class.name}${s.classArm.name} ${s.subject.name}`,
    body: input.approve
      ? `${req.component.name} for ${req.student.firstName} ${req.student.lastName} is now ${newShown}.`
      : `${user.name}: "${note}"`,
    link: `/results/${s.id}`,
  });
}
