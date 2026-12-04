import { describe, expect, it } from "vitest";
import { classArmWhere, portalStudentIds, resultSheetWhere, studentWhere } from "@/lib/scope";
import { admin, hod, parent, principal, student, teacher } from "./fixtures";

const NOTHING = { id: { in: [] } };

describe("studentWhere", () => {
  it("gives leadership and HODs the whole school", () => {
    for (const u of [admin, principal, hod]) {
      expect(studentWhere(u, "sess")).toEqual({ schoolId: "school" });
    }
  });

  it("limits teachers to students enrolled this session in arms they teach", () => {
    expect(studentWhere(teacher, "sess")).toEqual({
      schoolId: "school",
      OR: [{ enrollments: { some: { sessionId: "sess", classArmId: { in: ["ss2a", "ss2b"] } } } }],
    });
  });

  it("limits a parent to linked children and a student to themselves", () => {
    expect(studentWhere(parent, "sess")).toEqual({
      schoolId: "school",
      OR: [{ id: { in: ["stu-1", "stu-2"] } }],
    });
    expect(studentWhere(student, "sess")).toEqual({ schoolId: "school", OR: [{ id: "stu-1" }] });
  });

  it("matches nothing for a teacher with no assignments", () => {
    expect(studentWhere({ ...teacher, assignments: [] }, "sess")).toEqual(NOTHING);
  });
});

describe("classArmWhere", () => {
  it("limits teachers to their arms", () => {
    expect(classArmWhere(teacher)).toEqual({ id: { in: ["ss2a", "ss2b"] } });
    expect(classArmWhere(parent)).toEqual(NOTHING);
  });
});

describe("resultSheetWhere", () => {
  it("gives leadership every sheet in the term", () => {
    expect(resultSheetWhere(admin, "t1")).toEqual({ termId: "t1" });
  });

  it("gives a subject + class teacher their subject sheets and their form arm", () => {
    expect(resultSheetWhere(teacher, "t1")).toEqual({
      termId: "t1",
      OR: [
        { classArmId: "ss2a", subjectId: "maths" },
        { classArmId: "ss2b", subjectId: "maths" },
        { classArmId: { in: ["ss2a"] } },
      ],
    });
  });

  it("gives an HOD their department plus their own teaching", () => {
    expect(resultSheetWhere(hod, "t1")).toEqual({
      termId: "t1",
      OR: [
        { subject: { departmentId: { in: ["sciences"] } } },
        { classArmId: "ss1a", subjectId: "physics" },
      ],
    });
  });

  it("gives portal users nothing through the staff filter", () => {
    expect(resultSheetWhere(parent, "t1")).toEqual({ termId: "t1", ...NOTHING });
  });
});

describe("portalStudentIds", () => {
  it("returns own id for students and children for parents", () => {
    expect(portalStudentIds(student)).toEqual(["stu-1"]);
    expect(portalStudentIds(parent)).toEqual(["stu-1", "stu-2"]);
    expect(portalStudentIds(teacher)).toEqual([]);
  });
});
