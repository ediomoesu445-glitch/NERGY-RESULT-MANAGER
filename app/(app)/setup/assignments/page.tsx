import type { Metadata } from "next";
import { NoAccess } from "@/components/no-access";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/current-user";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { getActiveTerm } from "@/lib/terms";
import { AddSubjectToArm, ArmPicker, ClassTeacherSelect, SubjectTeacherSelect } from "./assignments-client";

export const metadata: Metadata = { title: "Teacher assignments" };

export default async function AssignmentsPage(props: PageProps<"/setup/assignments">) {
  const user = await requireUser();
  if (!can(user, "academic.manage")) return <NoAccess what="academic setup" />;
  const term = await getActiveTerm(user.schoolId);
  if (!term) return <PageHeader title="Teacher assignments" description="Set up a session first." />;
  const { arm: armParam } = await props.searchParams;

  const [arms, teachers, subjects] = await Promise.all([
    db.classArm.findMany({
      where: { class: { schoolId: user.schoolId } },
      include: { class: true },
      orderBy: [{ class: { level: "asc" } }, { name: "asc" }],
    }),
    db.teacher.findMany({ where: { schoolId: user.schoolId, isActive: true }, include: { user: true }, orderBy: { user: { name: "asc" } } }),
    db.subject.findMany({ where: { schoolId: user.schoolId, isActive: true }, include: { department: true }, orderBy: { name: "asc" } }),
  ]);
  const arm = arms.find((a) => a.id === armParam) ?? arms[0];
  if (!arm) return <PageHeader title="Teacher assignments" description="Add classes and arms first." />;

  const assignments = await db.teacherAssignment.findMany({
    where: { sessionId: term.sessionId, classArmId: arm.id },
    include: { subject: { include: { department: true } }, teacher: { include: { user: true } } },
  });
  const ct = assignments.find((a) => a.kind === "CLASS_TEACHER");
  const subjectRows = assignments
    .filter((a) => a.kind === "SUBJECT_TEACHER" && a.subject)
    .sort((a, b) => a.subject!.name.localeCompare(b.subject!.name));
  const teacherOptions = teachers.map((t) => ({ id: t.id, name: t.user.name }));
  const unassigned = subjects.filter((s) => !subjectRows.some((r) => r.subjectId === s.id)).map((s) => ({ id: s.id, name: s.name }));
  const label = `${arm.class.name}${arm.name}`;

  return (
    <>
      <PageHeader
        title="Teacher assignments"
        description={`Who teaches what in each arm for the ${term.sessionName} session. Teachers only see the arms and subjects assigned here.`}
        actions={<ArmPicker arms={arms.map((a) => ({ id: a.id, label: `${a.class.name}${a.name}` }))} value={arm.id} />}
      />
      <div className="grid gap-4 lg:grid-cols-[20rem_1fr]">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>{label}</CardTitle>
            <CardDescription>{arm.stream ?? arm.class.section} · {subjectRows.length} subjects</CardDescription>
          </CardHeader>
          <CardContent>
            <ClassTeacherSelect sessionId={term.sessionId} classArmId={arm.id} value={ct?.teacherId ?? null} teachers={teacherOptions} />
            <p className="mt-2 text-xs text-muted-foreground">
              The class teacher writes report-card comments and records attendance.
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>Subjects and teachers</CardTitle>
              <CardDescription>Changes apply straight away and are recorded in the audit log.</CardDescription>
            </div>
            <AddSubjectToArm sessionId={term.sessionId} classArmId={arm.id} subjects={unassigned} teachers={teacherOptions} />
          </CardHeader>
          <CardContent className="divide-y">
            {subjectRows.map((a) => (
              <div key={a.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="font-medium">{a.subject!.name}</p>
                  <p className="text-xs text-muted-foreground">{a.subject!.department.name}</p>
                </div>
                <SubjectTeacherSelect
                  sessionId={term.sessionId}
                  classArmId={arm.id}
                  subjectId={a.subjectId!}
                  subjectName={a.subject!.name}
                  value={a.teacherId}
                  teachers={teacherOptions}
                />
              </div>
            ))}
            {subjectRows.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">No subjects assigned yet.</p>}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
