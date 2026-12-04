import { CalendarCheck, Download, FileText, GraduationCap } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { TermResultsTable } from "@/components/results/term-results-table";
import { TrendLine } from "@/components/charts/charts";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/current-user";
import { db } from "@/lib/db";
import { fullName, initials, percent } from "@/lib/format";
import { can } from "@/lib/permissions";
import { portalStudentIds } from "@/lib/scope";
import { studentResults } from "@/lib/student-results";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "My results" };

export default async function PortalPage(props: PageProps<"/portal">) {
  const user = await requireUser();
  const sp = await props.searchParams;
  const ids = portalStudentIds(user);
  const students = await db.student.findMany({ where: { id: { in: ids }, schoolId: user.schoolId }, orderBy: { firstName: "asc" } });
  if (!students.length) return <EmptyState icon={GraduationCap} title="No student linked to this account" description="Ask the school to link your account." />;

  // Only ever one of the caller's own students: anything else in ?student= is ignored.
  const student = students.find((s) => s.id === sp.student) ?? students[0];
  if (!can(user, "students.read", { studentId: student.id })) return null;
  const results = await studentResults(student.id, user.schoolId, { releasedOnly: true });
  const released = results?.terms.filter((t) => t.rows.length) ?? [];
  const term = released.find((t) => t.id === sp.term) ?? released[released.length - 1];
  const att = await db.attendance.groupBy({ by: ["status"], where: { studentId: student.id, termId: term?.id }, _count: true });
  const present = att.filter((a) => a.status === "PRESENT" || a.status === "LATE").reduce((n, a) => n + a._count, 0);
  const days = att.reduce((n, a) => n + a._count, 0);
  const isParent = user.roles.includes("PARENT");
  const qs = (patch: Record<string, string>) => `/portal?${new URLSearchParams({ student: student.id, ...(term ? { term: term.id } : {}), ...patch })}`;

  return (
    <>
      {isParent && students.length > 1 && (
        <nav className="mb-5 flex gap-2 overflow-x-auto pb-1" aria-label="Your children">
          {students.map((s) => (
            <Link
              key={s.id}
              href={`/portal?student=${s.id}`}
              className={cn(
                "flex shrink-0 items-center gap-2 rounded-full border bg-card py-1 pl-1 pr-3 text-sm",
                s.id === student.id && "border-brand bg-brand-soft font-medium",
              )}
              aria-current={s.id === student.id ? "page" : undefined}
            >
              <Avatar className="size-7">
                <AvatarFallback className="bg-brand-soft text-xs text-brand-soft-foreground">{initials(`${s.firstName} ${s.lastName}`)}</AvatarFallback>
              </Avatar>
              {s.firstName}
            </Link>
          ))}
        </nav>
      )}

      <div className="mb-5 flex items-center gap-3">
        <Avatar className="size-14 text-lg">
          <AvatarFallback className="bg-brand-soft font-semibold text-brand-soft-foreground">{initials(`${student.firstName} ${student.lastName}`)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <h1 className="truncate text-xl font-semibold tracking-tight sm:text-2xl">{fullName(student)}</h1>
          <p className="text-sm text-muted-foreground">
            <span className="font-mono">{student.admissionNo}</span> · {results?.arm} · {results?.sessionName}
          </p>
        </div>
      </div>

      {!term ? (
        <EmptyState icon={FileText} title="No published results yet" description="Results appear here as soon as the school publishes them. You'll get a notification." />
      ) : (
        <div className="space-y-4">
          <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Term">
            {released.map((t) => (
              <Link
                key={t.id}
                href={qs({ term: t.id })}
                role="tab"
                aria-selected={t.id === term.id}
                className={cn("shrink-0 rounded-lg border px-3 py-1.5 text-sm", t.id === term.id ? "border-brand bg-brand text-white" : "bg-card hover:bg-muted")}
              >
                {t.short}
              </Link>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <Card className="gap-1 py-4">
              <CardContent className="px-4">
                <p className="text-sm text-muted-foreground">Average</p>
                <p className="text-3xl font-semibold tabular-nums tracking-tight">{term.average ?? "—"}</p>
                <p className="text-xs text-muted-foreground">{term.rows.length} subjects published</p>
              </CardContent>
            </Card>
            <Card className="gap-1 py-4">
              <CardContent className="px-4">
                <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  <CalendarCheck className="size-4" /> Attendance
                </p>
                <p className="text-3xl font-semibold tabular-nums tracking-tight">{percent(present, days)}</p>
                <p className="text-xs text-muted-foreground">{days ? `${present} of ${days} school days` : "No records"}</p>
              </CardContent>
            </Card>
            <Card className="gap-2 py-4">
              <CardContent className="px-4">
                <p className="text-sm text-muted-foreground">Report card</p>
                {term.complete ? (
                  <Button asChild className="mt-2 w-full">
                    <a href={`/api/report-cards/${student.id}/${term.id}`}>
                      <Download /> Download PDF
                    </a>
                  </Button>
                ) : (
                  <p className="mt-2 text-sm text-muted-foreground">Available once every subject is published.</p>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2">
                {term.label} results {!term.complete && <Badge variant="secondary">More subjects to come</Badge>}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <TermResultsTable term={term} components={results!.components} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Average by term</CardTitle>
              <CardDescription>Published terms only.</CardDescription>
            </CardHeader>
            <CardContent>
              <TrendLine data={released.map((t) => ({ term: t.short, average: t.average ? Number(t.average) : null }))} label="term" valueKey="average" name="Average" />
            </CardContent>
          </Card>
        </div>
      )}
    </>
  );
}
