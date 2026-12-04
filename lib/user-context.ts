import "server-only";
import { db } from "./db";
import type { UserContext } from "./permissions";

/** Build the permission context for a user id. sessionId selects which assignments count. */
export async function loadUserContext(userId: string, sessionId: string | null): Promise<UserContext | null> {
  const u = await db.user.findUnique({
    where: { id: userId },
    include: {
      roles: { include: { role: true } },
      teacher: { include: { departmentsHead: { select: { id: true } } } },
      student: { select: { id: true } },
      guardian: { include: { students: { select: { studentId: true } } } },
    },
  });
  if (!u || !u.isActive) return null;
  const assignments =
    u.teacher && sessionId
      ? await db.teacherAssignment.findMany({
          where: { teacherId: u.teacher.id, sessionId },
          select: { classArmId: true, subjectId: true, kind: true },
        })
      : [];
  return {
    id: u.id,
    schoolId: u.schoolId,
    name: u.name,
    email: u.email,
    roles: u.roles.map((r) => r.role.key),
    teacherId: u.teacher?.id ?? null,
    studentId: u.student?.id ?? null,
    guardianId: u.guardian?.id ?? null,
    assignments,
    hodDepartmentIds: u.teacher?.departmentsHead.map((d) => d.id) ?? [],
    childStudentIds: u.guardian?.students.map((s) => s.studentId) ?? [],
  };
}
