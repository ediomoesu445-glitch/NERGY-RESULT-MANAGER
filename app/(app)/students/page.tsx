import { GraduationCap } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { NoAccess } from "@/components/no-access";
import { PageHeader } from "@/components/page-header";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Prisma } from "@/generated/prisma/client";
import { requireUser } from "@/lib/current-user";
import { db } from "@/lib/db";
import { fullName, initials } from "@/lib/format";
import { hasPermission } from "@/lib/permissions";
import { classArmWhere, studentWhere } from "@/lib/scope";
import { getActiveTerm } from "@/lib/terms";
import { DirectoryFilters, Pager } from "./directory-controls";

export const metadata: Metadata = { title: "Students" };

const PAGE_SIZE = 25;

export default async function StudentsPage(props: PageProps<"/students">) {
  const user = await requireUser();
  // Scoped permission: the list query itself is limited by studentWhere() below.
  if (!hasPermission(user, "students.read")) return <NoAccess what="the student directory" />;
  const term = await getActiveTerm(user.schoolId);
  if (!term) return <PageHeader title="Students" description="No session has been set up yet." />;

  const sp = await props.searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const armId = typeof sp.arm === "string" ? sp.arm : "";
  const gender = sp.gender === "MALE" || sp.gender === "FEMALE" ? sp.gender : "";
  const page = Math.max(1, Number(sp.page) || 1);

  const arms = await db.classArm.findMany({
    where: classArmWhere(user),
    include: { class: true },
    orderBy: [{ class: { level: "asc" } }, { name: "asc" }],
  });

  const where: Prisma.StudentWhereInput = {
    AND: [
      studentWhere(user, term.sessionId),
      { isActive: true },
      armId ? { enrollments: { some: { sessionId: term.sessionId, classArmId: armId } } } : {},
      gender ? { gender } : {},
      q
        ? {
            OR: [
              { firstName: { contains: q, mode: "insensitive" } },
              { lastName: { contains: q, mode: "insensitive" } },
              { middleName: { contains: q, mode: "insensitive" } },
              { admissionNo: { contains: q, mode: "insensitive" } },
            ],
          }
        : {},
    ],
  };

  const [total, students] = await Promise.all([
    db.student.count({ where }),
    db.student.findMany({
      where,
      include: {
        enrollments: { where: { sessionId: term.sessionId }, include: { classArm: { include: { class: true } } } },
      },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const armOf = (s: (typeof students)[number]) => {
    const a = s.enrollments[0]?.classArm;
    return a ? `${a.class.name}${a.name}` : "—";
  };

  return (
    <>
      <PageHeader
        title="Students"
        description={`${total} student${total === 1 ? "" : "s"} ${user.assignments.length && !hasPermission(user, "academic.manage") ? "in your classes" : "enrolled"} for ${term.sessionName}.`}
      />
      <DirectoryFilters
        q={q}
        arm={armId}
        gender={gender}
        arms={arms.map((a) => ({ id: a.id, label: `${a.class.name}${a.name}` }))}
      />

      {students.length === 0 ? (
        <EmptyState icon={GraduationCap} title="No students match" description="Try a different name, class or filter." />
      ) : (
        <>
          {/* Phones: a list of cards */}
          <ul className="space-y-2 sm:hidden">
            {students.map((s) => (
              <li key={s.id}>
                <Link href={`/students/${s.id}`} className="flex items-center gap-3 rounded-xl border bg-card p-3 active:bg-muted">
                  <Avatar className="size-10">
                    <AvatarFallback className="bg-brand-soft text-brand-soft-foreground">{initials(`${s.firstName} ${s.lastName}`)}</AvatarFallback>
                  </Avatar>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{fullName(s)}</span>
                    <span className="block text-xs text-muted-foreground">
                      {s.admissionNo} · {armOf(s)}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>

          {/* Tablet and up: a table */}
          <Card className="hidden py-0 sm:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Name</TableHead>
                  <TableHead>Admission no.</TableHead>
                  <TableHead>Class</TableHead>
                  <TableHead className="hidden md:table-cell">Gender</TableHead>
                  <TableHead className="hidden lg:table-cell">House</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {students.map((s) => (
                  <TableRow key={s.id} className="relative">
                    <TableCell className="pl-4">
                      <Link href={`/students/${s.id}`} className="flex items-center gap-3 font-medium after:absolute after:inset-0">
                        <Avatar className="size-8">
                          <AvatarFallback className="bg-brand-soft text-xs text-brand-soft-foreground">
                            {initials(`${s.firstName} ${s.lastName}`)}
                          </AvatarFallback>
                        </Avatar>
                        {fullName(s)}
                      </Link>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{s.admissionNo}</TableCell>
                    <TableCell>{armOf(s)}</TableCell>
                    <TableCell className="hidden capitalize md:table-cell">{s.gender.toLowerCase()}</TableCell>
                    <TableCell className="hidden lg:table-cell">{s.house ?? "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
          <Pager page={page} pages={pages} total={total} pageSize={PAGE_SIZE} />
        </>
      )}
    </>
  );
}
