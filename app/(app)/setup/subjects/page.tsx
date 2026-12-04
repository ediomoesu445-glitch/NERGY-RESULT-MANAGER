import type { Metadata } from "next";
import { NoAccess } from "@/components/no-access";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireUser } from "@/lib/current-user";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { getActiveTerm } from "@/lib/terms";
import { HodSelect, SubjectDialog } from "./subjects-client";

export const metadata: Metadata = { title: "Subjects" };

export default async function SubjectsPage() {
  const user = await requireUser();
  if (!can(user, "academic.manage")) return <NoAccess what="academic setup" />;
  const term = await getActiveTerm(user.schoolId);

  const [departments, subjects, teachers] = await Promise.all([
    db.department.findMany({ where: { schoolId: user.schoolId }, orderBy: { name: "asc" }, include: { _count: { select: { subjects: true } } } }),
    db.subject.findMany({
      where: { schoolId: user.schoolId },
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      include: {
        department: true,
        _count: { select: { assignments: { where: { sessionId: term?.sessionId, kind: "SUBJECT_TEACHER" } } } },
      },
    }),
    db.teacher.findMany({ where: { schoolId: user.schoolId, isActive: true }, include: { user: true }, orderBy: { user: { name: "asc" } } }),
  ]);
  const deptOptions = departments.map((d) => ({ id: d.id, name: d.name }));
  const teacherOptions = teachers.map((t) => ({ id: t.id, name: t.user.name }));

  return (
    <>
      <PageHeader
        title="Subjects"
        description="Subjects, their departments, and the heads of department who review submitted results."
        actions={<SubjectDialog departments={deptOptions} />}
      />

      <div className="mb-6 grid gap-3 md:grid-cols-3">
        {departments.map((d) => (
          <Card key={d.id} className="gap-3 py-4">
            <CardHeader className="px-4">
              <CardTitle className="text-base">{d.name}</CardTitle>
              <CardDescription>{d._count.subjects} subjects</CardDescription>
            </CardHeader>
            <CardContent className="px-4">
              <HodSelect departmentId={d.id} value={d.hodTeacherId} teachers={teacherOptions} />
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="py-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Subject</TableHead>
              <TableHead>Code</TableHead>
              <TableHead className="hidden sm:table-cell">Department</TableHead>
              <TableHead className="hidden md:table-cell">Arms taught</TableHead>
              <TableHead className="hidden md:table-cell">Promotion</TableHead>
              <TableHead className="w-12 pr-4" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {subjects.map((s) => (
              <TableRow key={s.id} className={s.isActive ? undefined : "opacity-60"}>
                <TableCell className="pl-4 font-medium">
                  {s.name}
                  {!s.isActive && <Badge variant="outline" className="ml-2">Inactive</Badge>}
                </TableCell>
                <TableCell className="font-mono text-xs">{s.code}</TableCell>
                <TableCell className="hidden sm:table-cell">{s.department.name}</TableCell>
                <TableCell className="hidden tabular-nums md:table-cell">{s._count.assignments}</TableCell>
                <TableCell className="hidden md:table-cell">
                  {s.requiredForPromotion ? <Badge variant="secondary">Required</Badge> : <span className="text-muted-foreground">—</span>}
                </TableCell>
                <TableCell className="pr-4 text-right">
                  <SubjectDialog
                    departments={deptOptions}
                    subject={{
                      id: s.id,
                      name: s.name,
                      code: s.code,
                      departmentId: s.departmentId,
                      requiredForPromotion: s.requiredForPromotion,
                      isActive: s.isActive,
                    }}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}
