import { Table2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { NoAccess } from "@/components/no-access";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/results/status-badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Prisma } from "@/generated/prisma/client";
import type { SheetStatus } from "@/generated/prisma/enums";
import { requireUser } from "@/lib/current-user";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { hasPermission } from "@/lib/permissions";
import { resultSheetWhere } from "@/lib/scope";
import { ensureSheets } from "@/lib/services/sheets";
import { getActiveTerm } from "@/lib/terms";
import { STATUS_LABELS, STATUS_ORDER } from "@/lib/workflow";
import { DirectoryFilters, FilterSelect } from "../students/directory-controls";

export const metadata: Metadata = { title: "Result sheets" };

export default async function ResultsPage(props: PageProps<"/results">) {
  const user = await requireUser();
  if (!hasPermission(user, "results.view")) return <NoAccess what="result sheets" />;
  const term = await getActiveTerm(user.schoolId);
  if (!term) return <PageHeader title="Result sheets" description="No term set up yet." />;
  await ensureSheets(db, term.id);

  const sp = await props.searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 60) : "";
  const status = typeof sp.status === "string" && (STATUS_ORDER as string[]).includes(sp.status) ? (sp.status as SheetStatus) : undefined;
  const armId = typeof sp.arm === "string" ? sp.arm : "";
  const mine = sp.mine === "1";

  const where: Prisma.ResultSheetWhereInput = {
    AND: [
      resultSheetWhere(user, term.id),
      status ? { status } : {},
      armId ? { classArmId: armId } : {},
      q ? { subject: { name: { contains: q, mode: "insensitive" } } } : {},
      mine
        ? { OR: user.assignments.filter((a) => a.kind === "SUBJECT_TEACHER").map((a) => ({ classArmId: a.classArmId, subjectId: a.subjectId! })) }
        : {},
    ],
  };
  const [sheets, arms, enrolments, scoreCounts, components] = await Promise.all([
    db.resultSheet.findMany({
      where,
      include: { classArm: { include: { class: true } }, subject: true },
      orderBy: [{ classArm: { class: { level: "asc" } } }, { classArm: { name: "asc" } }, { subject: { name: "asc" } }],
    }),
    db.classArm.findMany({ where: { class: { schoolId: user.schoolId } }, include: { class: true }, orderBy: [{ class: { level: "asc" } }, { name: "asc" }] }),
    db.enrollment.groupBy({ by: ["classArmId"], where: { sessionId: term.sessionId, student: { isActive: true } }, _count: true }),
    db.score.groupBy({ by: ["resultSheetId"], where: { resultSheet: { termId: term.id } }, _count: true }),
    db.assessmentComponent.count({ where: { gradingSchemeId: term.gradingSchemeId } }),
  ]);
  const teachers = await db.teacherAssignment.findMany({
    where: { sessionId: term.sessionId, kind: "SUBJECT_TEACHER" },
    include: { teacher: { include: { user: true } } },
  });
  const teacherOf = (armId: string, subjectId: string) => teachers.find((t) => t.classArmId === armId && t.subjectId === subjectId)?.teacher.user.name ?? "—";
  const expected = (armId: string) => (enrolments.find((e) => e.classArmId === armId)?._count ?? 0) * components;
  const entered = (sheetId: string) => scoreCounts.find((c) => c.resultSheetId === sheetId)?._count ?? 0;
  const teaches = user.assignments.some((a) => a.kind === "SUBJECT_TEACHER");

  return (
    <>
      <PageHeader
        title="Result sheets"
        description={`${term.label}. One sheet per class arm and subject. Open a sheet to enter scores or move it through approval.`}
      />
      <DirectoryFilters
        q={q}
        placeholder="Search by subject"
        extra={
          <>
            <FilterSelect param="arm" value={armId} allLabel="All classes" options={arms.map((a) => ({ id: a.id, label: `${a.class.name}${a.name}` }))} className="h-9 flex-1 sm:w-36" />
            <FilterSelect param="status" value={status ?? ""} allLabel="Any status" options={STATUS_ORDER.map((s) => ({ id: s, label: STATUS_LABELS[s] }))} className="h-9 flex-1 sm:w-36" />
            {teaches && <FilterSelect param="mine" value={mine ? "1" : ""} allLabel="All I can see" options={[{ id: "1", label: "Only my subjects" }]} className="h-9 flex-1 sm:w-40" />}
          </>
        }
      />

      {sheets.length === 0 ? (
        <EmptyState icon={Table2} title="No result sheets match" description="Try another filter, or switch term in the top bar." />
      ) : (
        <>
          <ul className="space-y-2 md:hidden">
            {sheets.map((s) => {
              const total = expected(s.classArmId);
              const done = entered(s.id);
              return (
                <li key={s.id}>
                  <Link href={`/results/${s.id}`} className="block rounded-xl border bg-card p-3 active:bg-muted">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">
                        {s.classArm.class.name}
                        {s.classArm.name} {s.subject.name}
                      </span>
                      <StatusBadge status={s.status} />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {teacherOf(s.classArmId, s.subjectId)} · {done}/{total} scores
                    </p>
                  </Link>
                </li>
              );
            })}
          </ul>
          <Card className="hidden py-0 md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Class</TableHead>
                  <TableHead>Subject</TableHead>
                  <TableHead>Teacher</TableHead>
                  <TableHead>Scores entered</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden pr-4 lg:table-cell">Last change</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sheets.map((s) => {
                  const total = expected(s.classArmId);
                  const done = entered(s.id);
                  return (
                    <TableRow key={s.id} className="relative">
                      <TableCell className="pl-4 font-medium">
                        <Link href={`/results/${s.id}`} className="after:absolute after:inset-0">
                          {s.classArm.class.name}
                          {s.classArm.name}
                        </Link>
                      </TableCell>
                      <TableCell>{s.subject.name}</TableCell>
                      <TableCell className="text-muted-foreground">{teacherOf(s.classArmId, s.subjectId)}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted">
                            <div className="h-full rounded-full bg-brand" style={{ width: total ? `${Math.min(100, (done / total) * 100)}%` : 0 }} />
                          </div>
                          <span className="text-xs tabular-nums text-muted-foreground">
                            {done}/{total}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={s.status} />
                      </TableCell>
                      <TableCell className="hidden pr-4 text-xs text-muted-foreground lg:table-cell">{formatDateTime(s.updatedAt)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>
        </>
      )}
    </>
  );
}
