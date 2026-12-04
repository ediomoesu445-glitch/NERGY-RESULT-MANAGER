import { Users } from "lucide-react";
import type { Metadata } from "next";
import { EmptyState } from "@/components/empty-state";
import { NoAccess } from "@/components/no-access";
import { PageHeader } from "@/components/page-header";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Prisma } from "@/generated/prisma/client";
import { requireUser } from "@/lib/current-user";
import { db } from "@/lib/db";
import { initials } from "@/lib/format";
import { can } from "@/lib/permissions";
import { getActiveTerm } from "@/lib/terms";
import { DirectoryFilters, FilterSelect } from "../students/directory-controls";

export const metadata: Metadata = { title: "Teachers" };

export default async function TeachersPage(props: PageProps<"/teachers">) {
  const user = await requireUser();
  if (!can(user, "teachers.read")) return <NoAccess what="the teacher directory" />;
  const term = await getActiveTerm(user.schoolId);
  const sp = await props.searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const dept = typeof sp.dept === "string" ? sp.dept : "";

  const where: Prisma.TeacherWhereInput = {
    schoolId: user.schoolId,
    isActive: true,
    ...(q ? { OR: [{ user: { name: { contains: q, mode: "insensitive" } } }, { staffNo: { contains: q, mode: "insensitive" } }] } : {}),
    ...(dept
      ? { assignments: { some: { sessionId: term?.sessionId, subject: { departmentId: dept } } } }
      : {}),
  };

  const [departments, teachers] = await Promise.all([
    db.department.findMany({ where: { schoolId: user.schoolId }, orderBy: { name: "asc" } }),
    db.teacher.findMany({
      where,
      include: {
        user: { include: { roles: { include: { role: true } } } },
        departmentsHead: true,
        assignments: {
          where: { sessionId: term?.sessionId },
          include: { subject: true, classArm: { include: { class: true } } },
        },
      },
      orderBy: { user: { name: "asc" } },
    }),
  ]);

  const rows = teachers.map((t) => {
    const subjects = new Map<string, string[]>();
    for (const a of t.assignments.filter((a) => a.kind === "SUBJECT_TEACHER" && a.subject)) {
      const list = subjects.get(a.subject!.name) ?? [];
      list.push(`${a.classArm.class.name}${a.classArm.name}`);
      subjects.set(a.subject!.name, list);
    }
    const ct = t.assignments.find((a) => a.kind === "CLASS_TEACHER");
    return {
      id: t.id,
      name: t.user.name,
      email: t.user.email,
      staffNo: t.staffNo,
      hod: t.departmentsHead.map((d) => d.name),
      classTeacher: ct ? `${ct.classArm.class.name}${ct.classArm.name}` : null,
      subjects: [...subjects.entries()].map(([name, arms]) => ({ name, arms: arms.sort() })),
      load: t.assignments.filter((a) => a.kind === "SUBJECT_TEACHER").length,
    };
  });

  return (
    <>
      <PageHeader title="Teachers" description={`${rows.length} teacher${rows.length === 1 ? "" : "s"} · ${term?.sessionName ?? ""} assignments`} />
      <DirectoryFilters
        q={q}
        placeholder="Search by name or staff number"
        extra={
          <FilterSelect
            param="dept"
            value={dept}
            allLabel="All departments"
            options={departments.map((d) => ({ id: d.id, label: d.name }))}
          />
        }
      />
      {rows.length === 0 ? (
        <EmptyState icon={Users} title="No teachers match" />
      ) : (
        <>
          <ul className="space-y-2 md:hidden">
            {rows.map((t) => (
              <li key={t.id} className="rounded-xl border bg-card p-3">
                <div className="flex items-center gap-3">
                  <Avatar className="size-10">
                    <AvatarFallback className="bg-brand-soft text-brand-soft-foreground">{initials(t.name)}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <p className="truncate font-medium">{t.name}</p>
                    <p className="text-xs text-muted-foreground">{t.staffNo}</p>
                  </div>
                </div>
                <Roles hod={t.hod} classTeacher={t.classTeacher} className="mt-2" />
                <p className="mt-2 text-sm text-muted-foreground">
                  {t.subjects.map((s) => `${s.name} (${s.arms.join(", ")})`).join("; ") || "No subjects"}
                </p>
              </li>
            ))}
          </ul>
          <Card className="hidden py-0 md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Teacher</TableHead>
                  <TableHead>Roles</TableHead>
                  <TableHead>Teaches</TableHead>
                  <TableHead className="pr-4 text-right">Classes</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((t) => (
                  <TableRow key={t.id}>
                    <TableCell className="pl-4">
                      <div className="flex items-center gap-3">
                        <Avatar className="size-8">
                          <AvatarFallback className="bg-brand-soft text-xs text-brand-soft-foreground">{initials(t.name)}</AvatarFallback>
                        </Avatar>
                        <div>
                          <p className="font-medium">{t.name}</p>
                          <p className="text-xs text-muted-foreground">{t.staffNo}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Roles hod={t.hod} classTeacher={t.classTeacher} />
                    </TableCell>
                    <TableCell className="max-w-md whitespace-normal">
                      <ul className="space-y-0.5 text-sm">
                        {t.subjects.map((s) => (
                          <li key={s.name}>
                            {s.name} <span className="text-muted-foreground">· {s.arms.join(", ")}</span>
                          </li>
                        ))}
                      </ul>
                    </TableCell>
                    <TableCell className="pr-4 text-right tabular-nums">{t.load}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </>
      )}
    </>
  );
}

function Roles({ hod, classTeacher, className }: { hod: string[]; classTeacher: string | null; className?: string }) {
  return (
    <div className={`flex flex-wrap gap-1 ${className ?? ""}`}>
      {hod.map((d) => (
        <Badge key={d}>HOD · {d}</Badge>
      ))}
      {classTeacher && <Badge variant="secondary">Class teacher · {classTeacher}</Badge>}
      {!hod.length && !classTeacher && <span className="text-sm text-muted-foreground">Subject teacher</span>}
    </div>
  );
}
