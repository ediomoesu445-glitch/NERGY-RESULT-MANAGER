import { describe, expect, it } from "vitest";
import { can, hasPermission, PERMISSIONS, type Permission } from "@/lib/permissions";
import { admin, hod, parent, principal, student, superAdmin, teacher } from "./fixtures";

describe("can(): unscoped grants", () => {
  it("lets admins manage the academic structure and grading, nobody else", () => {
    for (const p of ["academic.manage", "grading.manage", "settings.manage"] as Permission[]) {
      expect(can(superAdmin, p)).toBe(true);
      expect(can(admin, p)).toBe(true);
      for (const u of [principal, hod, teacher, student, parent]) expect(can(u, p)).toBe(false);
    }
  });

  it("keeps user management to the Super Admin", () => {
    expect(can(superAdmin, "users.manage")).toBe(true);
    expect(can(admin, "users.manage")).toBe(false);
  });

  it("gives approval and correction decisions only to the Principal", () => {
    for (const p of ["results.approve", "corrections.decide"] as Permission[]) {
      expect(can(principal, p)).toBe(true);
      for (const u of [superAdmin, admin, hod, teacher, student, parent]) expect(can(u, p)).toBe(false);
    }
  });

  it("gives publishing and locking only to admins", () => {
    for (const p of ["results.publish", "results.lock"] as Permission[]) {
      expect(can(admin, p)).toBe(true);
      expect(can(principal, p)).toBe(false);
      expect(can(teacher, p)).toBe(false);
    }
  });

  it("shows the audit log to leadership only", () => {
    expect(can(admin, "audit.read")).toBe(true);
    expect(can(principal, "audit.read")).toBe(true);
    for (const u of [hod, teacher, student, parent]) expect(can(u, "audit.read")).toBe(false);
  });

  it("returns false for a signed-out user on every permission", () => {
    for (const p of PERMISSIONS) expect(can(null, p)).toBe(false);
  });
});

describe("can(): teacher scope", () => {
  it("allows score entry only for an assigned arm + subject", () => {
    expect(can(teacher, "scores.enter", { classArmId: "ss2a", subjectId: "maths" })).toBe(true);
    expect(can(teacher, "scores.enter", { classArmId: "ss2b", subjectId: "maths" })).toBe(true);
    expect(can(teacher, "scores.enter", { classArmId: "ss3a", subjectId: "maths" })).toBe(false);
    expect(can(teacher, "scores.enter", { classArmId: "ss2a", subjectId: "physics" })).toBe(false);
  });

  it("never passes a scoped grant without a resource", () => {
    expect(can(teacher, "scores.enter")).toBe(false);
    expect(can(teacher, "students.read")).toBe(false);
    expect(hasPermission(teacher, "scores.enter")).toBe(true); // nav only
  });

  it("does not let a class-teacher assignment stand in for a subject assignment", () => {
    // Class teacher of SS2A, but SS2A English isn't theirs.
    expect(can(teacher, "scores.enter", { classArmId: "ss2a", subjectId: "english" })).toBe(false);
  });

  it("limits student records to arms the teacher teaches", () => {
    expect(can(teacher, "students.read", { studentId: "x", studentArmId: "ss2b" })).toBe(true);
    expect(can(teacher, "students.read", { studentId: "x", studentArmId: "jss1a" })).toBe(false);
  });

  it("limits sensitive details to the class teacher of the student's arm", () => {
    expect(can(teacher, "students.readSensitive", { studentId: "x", studentArmId: "ss2a" })).toBe(true);
    expect(can(teacher, "students.readSensitive", { studentId: "x", studentArmId: "ss2b" })).toBe(false);
  });

  it("shows a broadsheet to leadership, HODs and the arm's class teacher only", () => {
    for (const u of [admin, principal, hod]) expect(can(u, "broadsheets.view", { classArmId: "ss2b" })).toBe(true);
    expect(can(teacher, "broadsheets.view", { classArmId: "ss2a" })).toBe(true);
    // Teaches SS2B Maths but isn't its class teacher.
    expect(can(teacher, "broadsheets.view", { classArmId: "ss2b" })).toBe(false);
    for (const u of [student, parent]) expect(can(u, "broadsheets.view", { classArmId: "ss2a" })).toBe(false);
  });

  it("gives trait ratings only to the class teacher of the student's arm", () => {
    expect(can(teacher, "ratings.classTeacher", { studentId: "x", studentArmId: "ss2a" })).toBe(true);
    expect(can(teacher, "ratings.classTeacher", { studentId: "x", studentArmId: "ss2b" })).toBe(false);
    expect(can(teacher, "ratings.classTeacher")).toBe(false);
    for (const u of [admin, principal, hod, student, parent]) expect(can(u, "ratings.classTeacher", { studentId: "x", studentArmId: "ss2a" })).toBe(false);
  });

  it("lets admins and the principal (but not HODs) see sensitive details of any student", () => {
    expect(can(admin, "students.readSensitive", { studentId: "x" })).toBe(true);
    expect(can(principal, "students.readSensitive", { studentId: "x" })).toBe(true);
    expect(can(hod, "students.readSensitive", { studentId: "x", studentArmId: "ss1a" })).toBe(false);
  });
});

describe("can(): HOD review", () => {
  it("lets an HOD review only their department's sheets", () => {
    expect(can(hod, "results.review", { departmentId: "sciences", departmentHasHod: true })).toBe(true);
    expect(can(hod, "results.review", { departmentId: "languages", departmentHasHod: true })).toBe(false);
  });

  it("lets the Principal review only when the department has no HOD", () => {
    expect(can(principal, "results.review", { departmentId: "languages", departmentHasHod: true })).toBe(false);
    expect(can(principal, "results.review", { departmentId: "languages", departmentHasHod: false })).toBe(true);
  });

  it("does not let a subject teacher review their own sheet", () => {
    expect(can(teacher, "results.review", { departmentId: "sciences", departmentHasHod: true })).toBe(false);
  });
});

describe("can(): students and parents", () => {
  it("lets a student see only themselves", () => {
    expect(can(student, "students.read", { studentId: "stu-1" })).toBe(true);
    expect(can(student, "students.read", { studentId: "stu-2" })).toBe(false);
    expect(can(student, "reportCards.download", { studentId: "stu-2" })).toBe(false);
  });

  it("lets a parent see only linked children", () => {
    expect(can(parent, "students.read", { studentId: "stu-1" })).toBe(true);
    expect(can(parent, "reportCards.download", { studentId: "stu-2" })).toBe(true);
    expect(can(parent, "reportCards.download", { studentId: "stu-3" })).toBe(false);
    expect(can(parent, "students.readSensitive", { studentId: "stu-3" })).toBe(false);
  });

  it("keeps students and parents out of staff screens", () => {
    for (const u of [student, parent]) {
      expect(can(u, "dashboard.view")).toBe(false);
      expect(can(u, "results.view", { classArmId: "ss2a", subjectId: "maths" })).toBe(false);
      expect(can(u, "scores.enter", { classArmId: "ss2a", subjectId: "maths" })).toBe(false);
    }
  });
});
