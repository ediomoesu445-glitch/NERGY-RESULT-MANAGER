"use server";

import Decimal from "decimal.js";
import { refresh } from "next/cache";
import { z } from "zod";
import { action } from "@/lib/action";
import { writeAudit } from "@/lib/audit";
import { db, type Tx } from "@/lib/db";
import { schemeIsFrozen } from "@/lib/grading-server";
import { AppError, notFound } from "@/lib/errors";
import { blockInDemo, protectDemoAccounts } from "@/lib/demo-guard";
import { resetDemoData } from "@/lib/services/demo";
import { validateBands, validateComponents } from "@/lib/grading";
import { TERM_LABELS } from "@/lib/terms";

// Academic setup (spec §4). Admin only. Every change is validated, scoped to the
// caller's school, and written with its audit row in one transaction.

const id = z.string().min(1);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date");
const toDate = (s: string) => new Date(`${s}T00:00:00Z`);
const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

// ─── Sessions & terms ────────────────────────────────────────────────────────

export const setCurrentTerm = action(
  { permission: "academic.manage", input: z.object({ termId: id }) },
  async ({ termId }, { user }) => {
    // The current term decides what every visitor sees first; viewers switch their own view with the term switcher.
    blockInDemo("Changing the school's current term");
    const term = await db.term.findFirst({ where: { id: termId, session: { schoolId: user.schoolId } }, include: { session: true } });
    if (!term) throw notFound("Term");
    await db.$transaction(async (tx) => {
      await tx.term.updateMany({ where: { session: { schoolId: user.schoolId } }, data: { isCurrent: false } });
      await tx.term.update({ where: { id: term.id }, data: { isCurrent: true } });
      await tx.academicSession.updateMany({ where: { schoolId: user.schoolId }, data: { isCurrent: false } });
      await tx.academicSession.update({ where: { id: term.sessionId }, data: { isCurrent: true } });
      await writeAudit(tx, {
        schoolId: user.schoolId,
        actorId: user.id,
        action: "term.setCurrent",
        entityType: "Term",
        entityId: term.id,
        summary: `${user.name} made ${TERM_LABELS[term.name]} ${term.session.name} the current term`,
      });
    });
    refresh();
  },
);

export const updateTerm = action(
  {
    permission: "academic.manage",
    input: z
      .object({
        termId: id,
        startsOn: day,
        endsOn: day,
        resultDeadline: day.nullable(),
        nextTermBegins: day.nullable(),
        nextTermEnds: day.nullable(),
        gradingSchemeId: id,
      })
      .refine((v) => v.startsOn < v.endsOn, { message: "The term must end after it starts", path: ["endsOn"] })
      .refine((v) => !v.nextTermBegins || v.nextTermBegins > v.endsOn, {
        message: "Next term must begin after this term ends",
        path: ["nextTermBegins"],
      })
      .refine((v) => !v.nextTermEnds || (v.nextTermBegins !== null && v.nextTermEnds > v.nextTermBegins), {
        message: "Next term must end after it begins",
        path: ["nextTermEnds"],
      }),
  },
  async (input, { user }) => {
    const term = await db.term.findFirst({
      where: { id: input.termId, session: { schoolId: user.schoolId } },
      include: { session: true },
    });
    if (!term) throw notFound("Term");
    if (input.gradingSchemeId !== term.gradingSchemeId) {
      const scheme = await db.gradingScheme.findFirst({ where: { id: input.gradingSchemeId, schoolId: user.schoolId } });
      if (!scheme) throw notFound("Grading scheme");
      const scored = await db.score.count({ where: { resultSheet: { termId: term.id } } });
      if (scored) throw new AppError("This term already has scores, so its grading scheme can't change.");
    }
    const before = {
      startsOn: iso(term.startsOn),
      endsOn: iso(term.endsOn),
      resultDeadline: iso(term.resultDeadline),
      nextTermBegins: iso(term.nextTermBegins),
      nextTermEnds: iso(term.nextTermEnds),
      gradingSchemeId: term.gradingSchemeId,
    };
    const after = {
      startsOn: input.startsOn,
      endsOn: input.endsOn,
      resultDeadline: input.resultDeadline,
      nextTermBegins: input.nextTermBegins,
      nextTermEnds: input.nextTermEnds,
      gradingSchemeId: input.gradingSchemeId,
    };
    await db.$transaction(async (tx) => {
      await tx.term.update({
        where: { id: term.id },
        data: {
          startsOn: toDate(input.startsOn),
          endsOn: toDate(input.endsOn),
          resultDeadline: input.resultDeadline ? toDate(input.resultDeadline) : null,
          nextTermBegins: input.nextTermBegins ? toDate(input.nextTermBegins) : null,
          nextTermEnds: input.nextTermEnds ? toDate(input.nextTermEnds) : null,
          gradingSchemeId: input.gradingSchemeId,
        },
      });
      await writeAudit(tx, {
        schoolId: user.schoolId,
        actorId: user.id,
        action: "term.update",
        entityType: "Term",
        entityId: term.id,
        summary: `${user.name} updated ${TERM_LABELS[term.name]} ${term.session.name}`,
        before,
        after,
      });
    });
    refresh();
  },
);

export const createSession = action(
  {
    permission: "academic.manage",
    input: z
      .object({ name: z.string().regex(/^\d{4}\/\d{4}$/, "Use the form 2026/2027"), startsOn: day, endsOn: day })
      .refine((v) => v.startsOn < v.endsOn, { message: "The session must end after it starts", path: ["endsOn"] })
      .refine((v) => +v.name.slice(5) === +v.name.slice(0, 4) + 1, {
        message: "The second year must follow the first",
        path: ["name"],
      }),
  },
  async (input, { user }) => {
    blockInDemo("Creating a new session");
    const exists = await db.academicSession.findFirst({ where: { schoolId: user.schoolId, name: input.name } });
    if (exists) throw new AppError(`The ${input.name} session already exists.`);
    const scheme = await db.gradingScheme.findFirst({
      where: { schoolId: user.schoolId },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    });
    if (!scheme) throw new AppError("Create a grading scheme first.");
    // Split the session into three equal terms as a starting point; dates are editable.
    const start = toDate(input.startsOn).getTime();
    const span = (toDate(input.endsOn).getTime() - start) / 3;
    const at = (n: number) => new Date(start + Math.round((span * n) / 86_400_000) * 86_400_000);
    const names = ["FIRST", "SECOND", "THIRD"] as const;
    await db.$transaction(async (tx) => {
      const session = await tx.academicSession.create({
        data: {
          schoolId: user.schoolId,
          name: input.name,
          startsOn: toDate(input.startsOn),
          endsOn: toDate(input.endsOn),
          terms: {
            create: names.map((name, i) => ({
              name,
              startsOn: at(i),
              endsOn: i === 2 ? toDate(input.endsOn) : new Date(at(i + 1).getTime() - 86_400_000 * 14),
              gradingSchemeId: scheme.id,
            })),
          },
        },
      });
      await writeAudit(tx, {
        schoolId: user.schoolId,
        actorId: user.id,
        action: "session.create",
        entityType: "AcademicSession",
        entityId: session.id,
        summary: `${user.name} created the ${input.name} session with three terms`,
        after: input,
      });
    });
    refresh();
  },
);

// ─── Classes & arms ──────────────────────────────────────────────────────────

export const addArm = action(
  {
    permission: "academic.manage",
    input: z.object({
      classId: id,
      name: z.string().trim().regex(/^[A-Z]$/, "Use a single capital letter, e.g. C"),
      stream: z.string().trim().max(40).nullable(),
    }),
  },
  async (input, { user }) => {
    const cls = await db.class.findFirst({ where: { id: input.classId, schoolId: user.schoolId } });
    if (!cls) throw notFound("Class");
    const clash = await db.classArm.findFirst({ where: { classId: cls.id, name: input.name } });
    if (clash) throw new AppError(`${cls.name}${input.name} already exists.`);
    await db.$transaction(async (tx) => {
      const arm = await tx.classArm.create({ data: { classId: cls.id, name: input.name, stream: input.stream || null } });
      await writeAudit(tx, {
        schoolId: user.schoolId,
        actorId: user.id,
        action: "arm.create",
        entityType: "ClassArm",
        entityId: arm.id,
        summary: `${user.name} added class arm ${cls.name}${input.name}`,
        after: { name: `${cls.name}${input.name}`, stream: input.stream },
      });
    });
    refresh();
  },
);

export const updateArm = action(
  { permission: "academic.manage", input: z.object({ armId: id, stream: z.string().trim().max(40).nullable() }) },
  async ({ armId, stream }, { user }) => {
    const arm = await db.classArm.findFirst({ where: { id: armId, class: { schoolId: user.schoolId } }, include: { class: true } });
    if (!arm) throw notFound("Class arm");
    await db.$transaction(async (tx) => {
      await tx.classArm.update({ where: { id: arm.id }, data: { stream: stream || null } });
      await writeAudit(tx, {
        schoolId: user.schoolId,
        actorId: user.id,
        action: "arm.update",
        entityType: "ClassArm",
        entityId: arm.id,
        summary: `${user.name} changed the stream of ${arm.class.name}${arm.name}`,
        before: { stream: arm.stream },
        after: { stream: stream || null },
      });
    });
    refresh();
  },
);

// ─── Subjects & departments ──────────────────────────────────────────────────

const subjectInput = z.object({
  name: z.string().trim().min(2, "Enter the subject name").max(80),
  code: z.string().trim().toUpperCase().regex(/^[A-Z]{2,6}$/, "Use 2–6 letters, e.g. MTH"),
  departmentId: id,
  requiredForPromotion: z.boolean(),
  isActive: z.boolean(),
});

export const saveSubject = action(
  { permission: "academic.manage", input: subjectInput.extend({ subjectId: id.nullable() }) },
  async ({ subjectId, ...data }, { user }) => {
    const dept = await db.department.findFirst({ where: { id: data.departmentId, schoolId: user.schoolId } });
    if (!dept) throw notFound("Department");
    const clash = await db.subject.findFirst({
      where: { schoolId: user.schoolId, code: data.code, NOT: subjectId ? { id: subjectId } : undefined },
    });
    if (clash) throw new AppError(`Code ${data.code} is already used by ${clash.name}.`);
    await db.$transaction(async (tx) => {
      if (subjectId) {
        const before = await tx.subject.findFirst({ where: { id: subjectId, schoolId: user.schoolId } });
        if (!before) throw notFound("Subject");
        await tx.subject.update({ where: { id: subjectId }, data });
        await writeAudit(tx, {
          schoolId: user.schoolId,
          actorId: user.id,
          action: "subject.update",
          entityType: "Subject",
          entityId: subjectId,
          summary: `${user.name} updated the subject ${data.name}`,
          before: {
            name: before.name,
            code: before.code,
            departmentId: before.departmentId,
            requiredForPromotion: before.requiredForPromotion,
            isActive: before.isActive,
          },
          after: data,
        });
      } else {
        const created = await tx.subject.create({ data: { ...data, schoolId: user.schoolId } });
        await writeAudit(tx, {
          schoolId: user.schoolId,
          actorId: user.id,
          action: "subject.create",
          entityType: "Subject",
          entityId: created.id,
          summary: `${user.name} added the subject ${data.name} (${data.code})`,
          after: data,
        });
      }
    });
    refresh();
  },
);

export const setDepartmentHod = action(
  { permission: "academic.manage", input: z.object({ departmentId: id, teacherId: id.nullable() }) },
  async ({ departmentId, teacherId }, { user }) => {
    const dept = await db.department.findFirst({ where: { id: departmentId, schoolId: user.schoolId }, include: { hod: { include: { user: true } } } });
    if (!dept) throw notFound("Department");
    const teacher = teacherId
      ? await db.teacher.findFirst({ where: { id: teacherId, schoolId: user.schoolId }, include: { user: true } })
      : null;
    if (teacherId && !teacher) throw notFound("Teacher");
    if (dept.hod && dept.hod.id !== teacher?.id) protectDemoAccounts([dept.hod.user.email]);
    const hodRole = await db.role.findUniqueOrThrow({ where: { key: "HOD" } });
    await db.$transaction(async (tx) => {
      await tx.department.update({ where: { id: dept.id }, data: { hodTeacherId: teacher?.id ?? null } });
      // Keep the HOD role in step with department headship.
      if (teacher) {
        await tx.userRole.upsert({
          where: { userId_roleId: { userId: teacher.userId, roleId: hodRole.id } },
          create: { userId: teacher.userId, roleId: hodRole.id },
          update: {},
        });
      }
      if (dept.hod && dept.hod.id !== teacher?.id) {
        const stillHod = await tx.department.count({ where: { hodTeacherId: dept.hod.id } });
        if (!stillHod) await tx.userRole.deleteMany({ where: { userId: dept.hod.userId, roleId: hodRole.id } });
      }
      await writeAudit(tx, {
        schoolId: user.schoolId,
        actorId: user.id,
        action: "department.setHod",
        entityType: "Department",
        entityId: dept.id,
        summary: `${user.name} made ${teacher?.user.name ?? "nobody"} head of ${dept.name}`,
        before: { hod: dept.hod?.user.name ?? null },
        after: { hod: teacher?.user.name ?? null },
      });
    });
    refresh();
  },
);

// ─── Teacher assignments ─────────────────────────────────────────────────────

async function loadArm(armId: string, schoolId: string) {
  const arm = await db.classArm.findFirst({ where: { id: armId, class: { schoolId } }, include: { class: true } });
  if (!arm) throw notFound("Class arm");
  return arm;
}

async function loadTeacher(teacherId: string, schoolId: string) {
  const t = await db.teacher.findFirst({ where: { id: teacherId, schoolId, isActive: true }, include: { user: true } });
  if (!t) throw notFound("Teacher");
  return t;
}

async function syncTeacherRole(tx: Tx, teacherId: string, kind: "SUBJECT_TEACHER" | "CLASS_TEACHER") {
  const teacher = await tx.teacher.findUniqueOrThrow({ where: { id: teacherId } });
  const role = await tx.role.findUniqueOrThrow({ where: { key: kind } });
  const count = await tx.teacherAssignment.count({ where: { teacherId, kind } });
  if (count) {
    await tx.userRole.upsert({
      where: { userId_roleId: { userId: teacher.userId, roleId: role.id } },
      create: { userId: teacher.userId, roleId: role.id },
      update: {},
    });
  } else {
    await tx.userRole.deleteMany({ where: { userId: teacher.userId, roleId: role.id } });
  }
}

export const setSubjectTeacher = action(
  {
    permission: "academic.manage",
    input: z.object({ sessionId: id, classArmId: id, subjectId: id, teacherId: id.nullable() }),
  },
  async (input, { user }) => {
    const session = await db.academicSession.findFirst({ where: { id: input.sessionId, schoolId: user.schoolId } });
    if (!session) throw notFound("Session");
    const arm = await loadArm(input.classArmId, user.schoolId);
    const subject = await db.subject.findFirst({ where: { id: input.subjectId, schoolId: user.schoolId } });
    if (!subject) throw notFound("Subject");
    const teacher = input.teacherId ? await loadTeacher(input.teacherId, user.schoolId) : null;
    const existing = await db.teacherAssignment.findFirst({
      where: { sessionId: session.id, classArmId: arm.id, subjectId: subject.id, kind: "SUBJECT_TEACHER" },
      include: { teacher: { include: { user: true } } },
    });
    if (existing && existing.teacherId !== teacher?.id) protectDemoAccounts([existing.teacher.user.email]);
    if (!teacher) {
      // Removing a subject from an arm is only safe before any scores exist.
      const scored = await db.score.count({
        where: { resultSheet: { classArmId: arm.id, subjectId: subject.id, term: { sessionId: session.id } } },
      });
      if (scored) throw new AppError(`${arm.class.name}${arm.name} ${subject.name} already has scores; assign another teacher instead.`);
    }
    await db.$transaction(async (tx) => {
      if (existing && teacher) {
        await tx.teacherAssignment.update({ where: { id: existing.id }, data: { teacherId: teacher.id } });
      } else if (existing && !teacher) {
        await tx.teacherAssignment.delete({ where: { id: existing.id } });
      } else if (!existing && teacher) {
        await tx.teacherAssignment.create({
          data: { sessionId: session.id, classArmId: arm.id, subjectId: subject.id, teacherId: teacher.id, kind: "SUBJECT_TEACHER" },
        });
      }
      if (existing) await syncTeacherRole(tx, existing.teacherId, "SUBJECT_TEACHER");
      if (teacher) await syncTeacherRole(tx, teacher.id, "SUBJECT_TEACHER");
      await writeAudit(tx, {
        schoolId: user.schoolId,
        actorId: user.id,
        action: "assignment.subject",
        entityType: "TeacherAssignment",
        entityId: existing?.id ?? `${arm.id}:${subject.id}`,
        summary: teacher
          ? `${user.name} assigned ${teacher.user.name} to teach ${subject.name} in ${arm.class.name}${arm.name}`
          : `${user.name} removed ${subject.name} from ${arm.class.name}${arm.name}`,
        before: { teacher: existing?.teacher.user.name ?? null },
        after: { teacher: teacher?.user.name ?? null },
      });
    });
    refresh();
  },
);

export const setClassTeacher = action(
  { permission: "academic.manage", input: z.object({ sessionId: id, classArmId: id, teacherId: id.nullable() }) },
  async (input, { user }) => {
    const session = await db.academicSession.findFirst({ where: { id: input.sessionId, schoolId: user.schoolId } });
    if (!session) throw notFound("Session");
    const arm = await loadArm(input.classArmId, user.schoolId);
    const teacher = input.teacherId ? await loadTeacher(input.teacherId, user.schoolId) : null;
    // One class teacher per arm per session (subjectId is null, so the DB can't enforce it).
    const existing = await db.teacherAssignment.findMany({
      where: { sessionId: session.id, classArmId: arm.id, kind: "CLASS_TEACHER" },
      include: { teacher: { include: { user: true } } },
    });
    protectDemoAccounts(existing.filter((e) => e.teacherId !== teacher?.id).map((e) => e.teacher.user.email));
    await db.$transaction(async (tx) => {
      await tx.teacherAssignment.deleteMany({ where: { id: { in: existing.map((e) => e.id) } } });
      if (teacher) {
        await tx.teacherAssignment.create({
          data: { sessionId: session.id, classArmId: arm.id, teacherId: teacher.id, kind: "CLASS_TEACHER" },
        });
      }
      for (const e of existing) await syncTeacherRole(tx, e.teacherId, "CLASS_TEACHER");
      if (teacher) await syncTeacherRole(tx, teacher.id, "CLASS_TEACHER");
      await writeAudit(tx, {
        schoolId: user.schoolId,
        actorId: user.id,
        action: "assignment.classTeacher",
        entityType: "ClassArm",
        entityId: arm.id,
        summary: `${user.name} made ${teacher?.user.name ?? "nobody"} class teacher of ${arm.class.name}${arm.name}`,
        before: { teacher: existing[0]?.teacher.user.name ?? null },
        after: { teacher: teacher?.user.name ?? null },
      });
    });
    refresh();
  },
);

// ─── Grading schemes ─────────────────────────────────────────────────────────

const decimalString = z
  .string()
  .trim()
  .regex(/^\d{1,3}(\.\d{1,2})?$/, "Use a number with up to 2 decimal places");

const schemeInput = z.object({
  schemeId: id,
  name: z.string().trim().min(2).max(60),
  components: z
    .array(
      z.object({
        id: z.string().nullable(),
        code: z.string().trim().toUpperCase(),
        name: z.string().trim().max(60),
        maxScore: decimalString,
      }),
    )
    .min(1)
    .max(10),
  bands: z
    .array(
      z.object({
        grade: z.string().trim().max(3),
        minScore: decimalString,
        maxScore: decimalString,
        remark: z.string().trim().max(40),
        isPass: z.boolean(),
      }),
    )
    .min(1)
    .max(15),
});

export const saveGradingScheme = action(
  { permission: "grading.manage", input: schemeInput },
  async (input, { user }) => {
    const scheme = await db.gradingScheme.findFirst({
      where: { id: input.schemeId, schoolId: user.schoolId },
      include: { components: true, bands: true },
    });
    if (!scheme) throw notFound("Grading scheme");
    if (await schemeIsFrozen(scheme.id)) {
      throw new AppError("This scheme grades published results, so it is read-only. Duplicate it to make changes.");
    }
    const errors = [...validateComponents(input.components), ...validateBands(input.bands)];
    if (errors.length) throw new AppError(errors.join(" "));

    // Components that already hold scores can be renamed or resized, but not removed,
    // and never shrunk below a score already entered.
    for (const existing of scheme.components) {
      const next = input.components.find((c) => c.id === existing.id);
      const scored = await db.score.aggregate({ where: { componentId: existing.id }, _max: { value: true }, _count: true });
      if (!scored._count) continue;
      if (!next) throw new AppError(`${existing.name} already has scores, so it can't be removed.`);
      if (scored._max.value && new Decimal(next.maxScore).lt(scored._max.value.toString())) {
        throw new AppError(`${existing.name} has a score of ${scored._max.value.toString()}, so its maximum can't go below that.`);
      }
    }

    await db.$transaction(async (tx) => {
      await tx.gradingScheme.update({ where: { id: scheme.id }, data: { name: input.name } });
      const keep = input.components.filter((c) => c.id).map((c) => c.id!);
      await tx.assessmentComponent.deleteMany({ where: { gradingSchemeId: scheme.id, id: { notIn: keep } } });
      for (const [order, c] of input.components.entries()) {
        const data = { code: c.code, name: c.name, maxScore: c.maxScore, order: order + 1 };
        if (c.id && scheme.components.some((e) => e.id === c.id)) {
          await tx.assessmentComponent.update({ where: { id: c.id }, data });
        } else {
          await tx.assessmentComponent.create({ data: { ...data, gradingSchemeId: scheme.id } });
        }
      }
      await tx.gradeBand.deleteMany({ where: { gradingSchemeId: scheme.id } });
      await tx.gradeBand.createMany({
        data: input.bands.map((b) => ({ ...b, grade: b.grade.toUpperCase(), gradingSchemeId: scheme.id })),
      });
      await writeAudit(tx, {
        schoolId: user.schoolId,
        actorId: user.id,
        action: "grading.update",
        entityType: "GradingScheme",
        entityId: scheme.id,
        summary: `${user.name} updated the grading scheme "${input.name}"`,
        before: {
          components: scheme.components.map((c) => ({ code: c.code, name: c.name, maxScore: c.maxScore.toString() })),
          bands: scheme.bands.map((b) => ({ grade: b.grade, minScore: b.minScore.toString(), maxScore: b.maxScore.toString(), remark: b.remark, isPass: b.isPass })),
        },
        after: { components: input.components.map((c) => ({ code: c.code, name: c.name, maxScore: c.maxScore })), bands: input.bands },
      });
    });
    refresh();
  },
);

export const duplicateGradingScheme = action(
  { permission: "grading.manage", input: z.object({ schemeId: id }) },
  async ({ schemeId }, { user }) => {
    const scheme = await db.gradingScheme.findFirst({
      where: { id: schemeId, schoolId: user.schoolId },
      include: { components: true, bands: true },
    });
    if (!scheme) throw notFound("Grading scheme");
    let name = `${scheme.name} (copy)`;
    for (let n = 2; await db.gradingScheme.findFirst({ where: { schoolId: user.schoolId, name } }); n++) {
      name = `${scheme.name} (copy ${n})`;
    }
    const created = await db.$transaction(async (tx) => {
      const copy = await tx.gradingScheme.create({
        data: {
          schoolId: user.schoolId,
          name,
          components: {
            create: scheme.components.map((c) => ({ code: c.code, name: c.name, maxScore: c.maxScore, order: c.order })),
          },
          bands: {
            create: scheme.bands.map((b) => ({
              grade: b.grade,
              minScore: b.minScore,
              maxScore: b.maxScore,
              remark: b.remark,
              gradePoint: b.gradePoint,
              isPass: b.isPass,
            })),
          },
        },
      });
      await writeAudit(tx, {
        schoolId: user.schoolId,
        actorId: user.id,
        action: "grading.duplicate",
        entityType: "GradingScheme",
        entityId: copy.id,
        summary: `${user.name} created "${name}" from "${scheme.name}"`,
      });
      return copy;
    });
    refresh();
    return { schemeId: created.id };
  },
);

// ─── School settings ─────────────────────────────────────────────────────────

export const updateSchoolSettings = action(
  {
    permission: "settings.manage",
    input: z.object({
      name: z.string().trim().min(3).max(120),
      shortName: z.string().trim().min(2).max(12),
      motto: z.string().trim().max(120).nullable(),
      address: z.string().trim().max(200).nullable(),
      hidePositions: z.boolean(),
      aiCommentsEnabled: z.boolean(),
      aiSummaryEnabled: z.boolean(),
      askNergyEnabled: z.boolean(),
      passMark: decimalString,
      promotionMinAverage: decimalString,
    }),
  },
  async (input, { user }) => {
    if (new Decimal(input.passMark).gt(100) || new Decimal(input.promotionMinAverage).gt(100)) {
      throw new AppError("Marks must be between 0 and 100.");
    }
    const before = await db.school.findUniqueOrThrow({ where: { id: user.schoolId } });
    const identityChanged =
      input.name !== before.name || input.shortName !== before.shortName || input.motto !== before.motto || input.address !== before.address;
    if (identityChanged) blockInDemo("Changing the school's name, motto or address");
    await db.$transaction(async (tx) => {
      await tx.school.update({ where: { id: user.schoolId }, data: input });
      await writeAudit(tx, {
        schoolId: user.schoolId,
        actorId: user.id,
        action: "settings.update",
        entityType: "School",
        entityId: user.schoolId,
        summary: `${user.name} updated the school settings`,
        before: {
          name: before.name,
          shortName: before.shortName,
          motto: before.motto,
          address: before.address,
          hidePositions: before.hidePositions,
          aiCommentsEnabled: before.aiCommentsEnabled,
          aiSummaryEnabled: before.aiSummaryEnabled,
          askNergyEnabled: before.askNergyEnabled,
          passMark: before.passMark.toString(),
          promotionMinAverage: before.promotionMinAverage.toString(),
        },
        after: input,
      });
    });
    refresh();
  },
);

// ─── Demo data ───────────────────────────────────────────────────────────────

/** Super Admin: restore the freshly seeded demo (demo mode only; the service checks). */
export const resetDemoDataAction = action({ permission: "demo.reset", input: z.object({}) }, async (_input, { user }) => {
  const result = await resetDemoData({ id: user.id, name: user.name });
  refresh();
  return result;
});
