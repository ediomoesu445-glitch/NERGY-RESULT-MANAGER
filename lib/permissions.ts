// Role-based access control (spec §2). Pure functions, no database access, so the
// whole matrix is unit-tested. Every server action and route handler calls `can()`
// through the wrappers in lib/action.ts and lib/route.ts.

import type { RoleKey } from "@/generated/prisma/enums";

export type Assignment = {
  classArmId: string;
  subjectId: string | null;
  kind: "SUBJECT_TEACHER" | "CLASS_TEACHER";
};

/** Everything permission checks need about the signed-in user, loaded once per request. */
export type UserContext = {
  id: string;
  schoolId: string;
  name: string;
  email: string;
  roles: RoleKey[];
  teacherId: string | null;
  studentId: string | null;
  guardianId: string | null;
  /** Assignments for the active academic session. */
  assignments: Assignment[];
  hodDepartmentIds: string[];
  childStudentIds: string[];
};

/** The thing being accessed. Scoped grants only pass when the relevant fields match. */
export type Resource = {
  classArmId?: string;
  subjectId?: string;
  departmentId?: string;
  /** False when the subject's department has no HOD (the Principal reviews instead). */
  departmentHasHod?: boolean;
  studentId?: string;
  /** The arm the student is enrolled in this session, for teacher scope checks. */
  studentArmId?: string;
};

type Scope =
  | "all"
  | "teachesArmSubject"
  | "teachesArm"
  | "classTeacherOfArm"
  | "headsDepartment"
  | "departmentWithoutHod"
  | "self"
  | "ownChild";

const ADMINS = { SUPER_ADMIN: "all", SCHOOL_ADMIN: "all" } as const;
const LEADERSHIP = { ...ADMINS, PRINCIPAL: "all" } as const;
const STAFF = { ...LEADERSHIP, HOD: "all", CLASS_TEACHER: "all", SUBJECT_TEACHER: "all" } as const;

const GRANTS = {
  "dashboard.view": STAFF,
  "students.read": {
    ...LEADERSHIP,
    HOD: "all",
    CLASS_TEACHER: "teachesArm",
    SUBJECT_TEACHER: "teachesArm",
    STUDENT: "self",
    PARENT: "ownChild",
  },
  "students.readSensitive": {
    ...LEADERSHIP,
    CLASS_TEACHER: "classTeacherOfArm",
    STUDENT: "self",
    PARENT: "ownChild",
  },
  "teachers.read": { ...LEADERSHIP, HOD: "all" },
  "academic.manage": ADMINS,
  "grading.manage": ADMINS,
  "settings.manage": ADMINS,
  "users.manage": { SUPER_ADMIN: "all" },
  /** Restore the demo to its seeded state (DEMO_MODE only). */
  "demo.reset": { SUPER_ADMIN: "all" },
  "results.view": {
    ...LEADERSHIP,
    HOD: "headsDepartment",
    CLASS_TEACHER: "classTeacherOfArm",
    SUBJECT_TEACHER: "teachesArmSubject",
  },
  "scores.enter": { SUBJECT_TEACHER: "teachesArmSubject" },
  "results.submit": { SUBJECT_TEACHER: "teachesArmSubject" },
  "results.review": { HOD: "headsDepartment", PRINCIPAL: "departmentWithoutHod" },
  "results.approve": { PRINCIPAL: "all" },
  "results.publish": ADMINS,
  "results.lock": ADMINS,
  "corrections.request": {
    ...ADMINS,
    HOD: "headsDepartment",
    SUBJECT_TEACHER: "teachesArmSubject",
  },
  "corrections.decide": { PRINCIPAL: "all" },
  "comments.classTeacher": { CLASS_TEACHER: "classTeacherOfArm" },
  "comments.principal": { PRINCIPAL: "all" },
  /** Affective and psychomotor ratings on the report card: the arm's class teacher. */
  "ratings.classTeacher": { CLASS_TEACHER: "classTeacherOfArm" },
  "audit.read": LEADERSHIP,
  /** Class broadsheet: leadership and HODs (HODs see their department's subjects), or the arm's class teacher. */
  "broadsheets.view": { ...LEADERSHIP, HOD: "all", CLASS_TEACHER: "classTeacherOfArm" },
  "reportCards.download": {
    ...LEADERSHIP,
    CLASS_TEACHER: "classTeacherOfArm",
    STUDENT: "self",
    PARENT: "ownChild",
  },
  "portal.view": { STUDENT: "all", PARENT: "all" },
  /** Ask NERGY analytics assistant (decision G5: leadership only for now). */
  "ai.ask": LEADERSHIP,
  /** School-wide dashboard with every class and the needs-attention panel. */
  "dashboard.school": { ...LEADERSHIP, HOD: "all" },
  /** Read and dismiss your own notifications, switch your own view settings. */
  "self.manage": { ...STAFF, STUDENT: "all", PARENT: "all" },
} as const satisfies Record<string, Partial<Record<RoleKey, Scope>>>;

export type Permission = keyof typeof GRANTS;
export const PERMISSIONS = Object.keys(GRANTS) as Permission[];

function scopeMatches(scope: Scope, user: UserContext, r: Resource | undefined): boolean {
  if (scope === "all") return true;
  if (!r) return false; // a scoped grant never passes without a resource to check
  const arm = r.classArmId ?? r.studentArmId;
  switch (scope) {
    case "teachesArmSubject":
      return (
        !!r.classArmId &&
        !!r.subjectId &&
        user.assignments.some(
          (a) =>
            a.kind === "SUBJECT_TEACHER" &&
            a.classArmId === r.classArmId &&
            a.subjectId === r.subjectId,
        )
      );
    case "teachesArm":
      return !!arm && user.assignments.some((a) => a.classArmId === arm);
    case "classTeacherOfArm":
      return (
        !!arm && user.assignments.some((a) => a.kind === "CLASS_TEACHER" && a.classArmId === arm)
      );
    case "headsDepartment":
      return !!r.departmentId && user.hodDepartmentIds.includes(r.departmentId);
    case "departmentWithoutHod":
      return !!r.departmentId && r.departmentHasHod === false;
    case "self":
      return !!r.studentId && r.studentId === user.studentId;
    case "ownChild":
      return !!r.studentId && user.childStudentIds.includes(r.studentId);
  }
}

/**
 * Can `user` do `permission` on `resource`? Unscoped grants ("all") pass on their own;
 * scoped grants (assigned arm, own child, ...) pass only when the resource matches.
 */
export function can(user: UserContext | null, permission: Permission, resource?: Resource): boolean {
  if (!user) return false;
  const grants: Partial<Record<RoleKey, Scope>> = GRANTS[permission];
  return user.roles.some((role) => {
    const scope = grants[role];
    return scope !== undefined && scopeMatches(scope, user, resource);
  });
}

/** Does any of the user's roles carry this permission at all? For navigation only, never for access. */
export function hasPermission(user: UserContext | null, permission: Permission): boolean {
  if (!user) return false;
  const grants: Partial<Record<RoleKey, Scope>> = GRANTS[permission];
  return user.roles.some((role) => grants[role] !== undefined);
}

export const ROLE_LABELS: Record<RoleKey, string> = {
  SUPER_ADMIN: "Super Admin",
  SCHOOL_ADMIN: "School Admin",
  PRINCIPAL: "Principal",
  HOD: "Head of Department",
  CLASS_TEACHER: "Class Teacher",
  SUBJECT_TEACHER: "Subject Teacher",
  STUDENT: "Student",
  PARENT: "Parent",
};

const ROLE_ORDER: RoleKey[] = [
  "SUPER_ADMIN",
  "SCHOOL_ADMIN",
  "PRINCIPAL",
  "HOD",
  "CLASS_TEACHER",
  "SUBJECT_TEACHER",
  "STUDENT",
  "PARENT",
];

/** The most senior role, used for labels such as the user menu subtitle. */
export function primaryRole(roles: RoleKey[]): RoleKey | undefined {
  return ROLE_ORDER.find((r) => roles.includes(r));
}

export const isStaff = (u: UserContext | null) => hasPermission(u, "dashboard.view");
export const isPortalUser = (u: UserContext | null) => !isStaff(u) && hasPermission(u, "portal.view");
