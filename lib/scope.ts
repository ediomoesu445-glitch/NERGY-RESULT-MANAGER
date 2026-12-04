// Query filters that limit list queries to what the user may see. They mirror the
// grants in lib/permissions.ts: teachers see their assigned arms and subjects,
// parents their linked children, students themselves. Pure, so they are unit-tested.

import type { Prisma } from "@/generated/prisma/client";
import type { UserContext } from "./permissions";

const NOTHING = { id: { in: [] as string[] } };

const hasRole = (u: UserContext, ...roles: UserContext["roles"]) =>
  u.roles.some((r) => roles.includes(r));

const seesAllStudents = (u: UserContext) =>
  hasRole(u, "SUPER_ADMIN", "SCHOOL_ADMIN", "PRINCIPAL", "HOD");

const seesAllSheets = (u: UserContext) => hasRole(u, "SUPER_ADMIN", "SCHOOL_ADMIN", "PRINCIPAL");

/** Arms the user teaches in (any assignment) in the active session. */
export function taughtArmIds(u: UserContext): string[] {
  return [...new Set(u.assignments.map((a) => a.classArmId))];
}

export function classTeacherArmIds(u: UserContext): string[] {
  return u.assignments.filter((a) => a.kind === "CLASS_TEACHER").map((a) => a.classArmId);
}

/** Students the user may list. `sessionId` decides which enrolment counts for teachers. */
export function studentWhere(u: UserContext, sessionId: string): Prisma.StudentWhereInput {
  if (seesAllStudents(u)) return { schoolId: u.schoolId };
  const or: Prisma.StudentWhereInput[] = [];
  const arms = taughtArmIds(u);
  if (arms.length && hasRole(u, "CLASS_TEACHER", "SUBJECT_TEACHER")) {
    or.push({ enrollments: { some: { sessionId, classArmId: { in: arms } } } });
  }
  if (u.studentId && hasRole(u, "STUDENT")) or.push({ id: u.studentId });
  if (u.childStudentIds.length && hasRole(u, "PARENT")) {
    or.push({ id: { in: u.childStudentIds } });
  }
  if (!or.length) return NOTHING;
  return { schoolId: u.schoolId, OR: or };
}

/** Class arms the user may pick from (directories, score entry, dashboards). */
export function classArmWhere(u: UserContext): Prisma.ClassArmWhereInput {
  if (seesAllStudents(u)) return { class: { schoolId: u.schoolId } };
  const arms = taughtArmIds(u);
  if (!arms.length) return NOTHING;
  return { id: { in: arms } };
}

/** Result sheets the user may open in staff screens for a term. */
export function resultSheetWhere(u: UserContext, termId: string): Prisma.ResultSheetWhereInput {
  if (seesAllSheets(u)) return { termId };
  const or: Prisma.ResultSheetWhereInput[] = [];
  if (hasRole(u, "HOD") && u.hodDepartmentIds.length) {
    or.push({ subject: { departmentId: { in: u.hodDepartmentIds } } });
  }
  if (hasRole(u, "SUBJECT_TEACHER")) {
    for (const a of u.assignments) {
      if (a.kind === "SUBJECT_TEACHER" && a.subjectId) {
        or.push({ classArmId: a.classArmId, subjectId: a.subjectId });
      }
    }
  }
  if (hasRole(u, "CLASS_TEACHER")) {
    const arms = classTeacherArmIds(u);
    if (arms.length) or.push({ classArmId: { in: arms } });
  }
  if (!or.length) return { termId, ...NOTHING };
  return { termId, OR: or };
}

/** Students whose published results a portal user may see. */
export function portalStudentIds(u: UserContext): string[] {
  const ids: string[] = [];
  if (u.studentId && hasRole(u, "STUDENT")) ids.push(u.studentId);
  if (hasRole(u, "PARENT")) ids.push(...u.childStudentIds);
  return [...new Set(ids)];
}
