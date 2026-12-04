import type { UserContext } from "@/lib/permissions";

// Test users. Arm/subject/department ids are plain strings; no database needed.
const base = {
  schoolId: "school",
  teacherId: null,
  studentId: null,
  guardianId: null,
  assignments: [],
  hodDepartmentIds: [],
  childStudentIds: [],
} satisfies Partial<UserContext>;

export const superAdmin: UserContext = { ...base, id: "u-super", name: "Super", email: "s@x", roles: ["SUPER_ADMIN"] };
export const admin: UserContext = { ...base, id: "u-admin", name: "Admin", email: "a@x", roles: ["SCHOOL_ADMIN"] };
export const principal: UserContext = { ...base, id: "u-principal", name: "Principal", email: "p@x", roles: ["PRINCIPAL"] };

/** Teaches Maths in SS2A and SS2B, class teacher of SS2A. */
export const teacher: UserContext = {
  ...base,
  id: "u-teacher",
  name: "Teacher",
  email: "t@x",
  teacherId: "t-1",
  roles: ["SUBJECT_TEACHER", "CLASS_TEACHER"],
  assignments: [
    { classArmId: "ss2a", subjectId: "maths", kind: "SUBJECT_TEACHER" },
    { classArmId: "ss2b", subjectId: "maths", kind: "SUBJECT_TEACHER" },
    { classArmId: "ss2a", subjectId: null, kind: "CLASS_TEACHER" },
  ],
};

/** HOD of Sciences who also teaches Physics in SS1A. */
export const hod: UserContext = {
  ...base,
  id: "u-hod",
  name: "HOD",
  email: "h@x",
  teacherId: "t-2",
  roles: ["HOD", "SUBJECT_TEACHER"],
  hodDepartmentIds: ["sciences"],
  assignments: [{ classArmId: "ss1a", subjectId: "physics", kind: "SUBJECT_TEACHER" }],
};

export const student: UserContext = {
  ...base,
  id: "u-student",
  name: "Student",
  email: "st@x",
  studentId: "stu-1",
  roles: ["STUDENT"],
};

export const parent: UserContext = {
  ...base,
  id: "u-parent",
  name: "Parent",
  email: "pa@x",
  guardianId: "g-1",
  roles: ["PARENT"],
  childStudentIds: ["stu-1", "stu-2"],
};
