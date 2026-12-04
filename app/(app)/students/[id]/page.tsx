import { ArrowLeft, Lock, Mail, MapPin, Phone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ChartSkeleton } from "@/components/charts/chart-card";
import { NoAccess } from "@/components/no-access";
import { TermResultsTable } from "@/components/results/term-results-table";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/current-user";
import { db } from "@/lib/db";
import { formatDay, fullName, initials, percent } from "@/lib/format";
import { can } from "@/lib/permissions";
import { studentResults } from "@/lib/student-results";
import { getActiveTerm, TERM_LABELS } from "@/lib/terms";
import { StudentInsights } from "./insights";

export const metadata: Metadata = { title: "Student" };

export default async function StudentPage(props: PageProps<"/students/[id]">) {
  const user = await requireUser();
  const { id } = await props.params;
  const term = await getActiveTerm(user.schoolId);

  const student = await db.student.findFirst({
    where: { id, schoolId: user.schoolId },
    include: {
      enrollments: { include: { classArm: { include: { class: true } }, session: true }, orderBy: { session: { startsOn: "desc" } } },
      guardians: { include: { guardian: true }, orderBy: { isPrimary: "desc" } },
    },
  });
  if (!student) notFound();

  const current = student.enrollments.find((e) => e.sessionId === term?.sessionId) ?? student.enrollments[0];
  const resource = { studentId: student.id, studentArmId: current?.classArmId };
  if (!can(user, "students.read", resource)) return <NoAccess what="this student's record" />;
  const sensitive = can(user, "students.readSensitive", resource);

  const attendance = await db.attendance.groupBy({
    by: ["termId", "status"],
    where: { studentId: student.id, ...(current ? { term: { sessionId: current.sessionId } } : {}) },
    _count: true,
  });
  const terms = current
    ? await db.term.findMany({ where: { sessionId: current.sessionId }, orderBy: { startsOn: "asc" } })
    : [];
  const att = (termId: string, statuses: string[]) =>
    attendance.filter((a) => a.termId === termId && statuses.includes(a.status)).reduce((n, a) => n + a._count, 0);

  const arm = current ? `${current.classArm.class.name}${current.classArm.name}` : "—";
  // Staff see results in every status (marked), within the scope can() allowed above.
  const results = await studentResults(student.id, user.schoolId, { releasedOnly: false });
  const shownTerm = results?.terms.find((t) => t.id === term?.id) ?? results?.terms.at(-1);
  const canDownload = can(user, "reportCards.download", resource);

  return (
    <>
      <Link href="/students" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Students
      </Link>

      <Card className="mb-4">
        <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <Avatar className="size-20 text-2xl">
            <AvatarFallback className="bg-brand-soft font-semibold text-brand-soft-foreground">
              {initials(`${student.firstName} ${student.lastName}`)}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-semibold tracking-tight">{fullName(student)}</h1>
            <p className="mt-1 font-mono text-sm text-muted-foreground">{student.admissionNo}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Badge>{arm}</Badge>
              {current?.classArm.stream && <Badge variant="secondary">{current.classArm.stream}</Badge>}
              {student.house && <Badge variant="outline">{student.house} House</Badge>}
              {!student.isActive && <Badge variant="destructive">Inactive</Badge>}
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Details</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="space-y-2 text-sm">
              <Row label="Gender" value={<span className="capitalize">{student.gender.toLowerCase()}</span>} />
              <Row label="Date of birth" value={sensitive ? formatDay(student.dateOfBirth) : <Hidden />} />
              <Row label="Admitted" value={formatDay(student.admittedOn)} />
              <Row label="House" value={student.house ?? "—"} />
              <Row label="Class history" value={student.enrollments.map((e) => `${e.session.name}: ${e.classArm.class.name}${e.classArm.name}`).join(", ")} />
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Parents & guardians</CardTitle>
            {!sensitive && <CardDescription>Contact details are visible to the class teacher and school leadership.</CardDescription>}
          </CardHeader>
          <CardContent className="space-y-4">
            {student.guardians.map(({ guardian: g, relationship, isPrimary }) => (
              <div key={g.id} className="text-sm">
                <p className="font-medium">
                  {[g.title, g.name].filter(Boolean).join(" ")}
                  <span className="ml-2 font-normal text-muted-foreground">
                    {relationship}
                    {isPrimary && " · primary"}
                  </span>
                </p>
                {sensitive ? (
                  <ul className="mt-1.5 space-y-1 text-muted-foreground">
                    {g.phone && (
                      <li className="flex items-center gap-2">
                        <Phone className="size-3.5" /> {g.phone}
                      </li>
                    )}
                    {g.email && (
                      <li className="flex items-center gap-2 break-all">
                        <Mail className="size-3.5 shrink-0" /> {g.email}
                      </li>
                    )}
                    {g.address && (
                      <li className="flex items-center gap-2">
                        <MapPin className="size-3.5" /> {g.address}
                      </li>
                    )}
                  </ul>
                ) : (
                  <p className="mt-1 text-muted-foreground">
                    <Hidden />
                  </p>
                )}
              </div>
            ))}
            {student.guardians.length === 0 && <p className="text-sm text-muted-foreground">No guardian linked.</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Attendance</CardTitle>
            <CardDescription>{current?.session.name} session</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {terms.map((t) => {
              const present = att(t.id, ["PRESENT", "LATE"]);
              const total = att(t.id, ["PRESENT", "LATE", "ABSENT", "EXCUSED"]);
              const late = att(t.id, ["LATE"]);
              const absent = att(t.id, ["ABSENT"]);
              return (
                <div key={t.id}>
                  <div className="flex items-baseline justify-between text-sm">
                    <span>{TERM_LABELS[t.name]}</span>
                    <span className="font-semibold tabular-nums">{percent(present, total)}</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-brand" style={{ width: total ? `${(present / total) * 100}%` : 0 }} />
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {total ? `${total} school days · ${absent} absent · ${late} late` : "No records yet"}
                  </p>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>

      {term && (
        <section className="mt-6">
          <h2 className="mb-3 text-lg font-semibold">Insights</h2>
          <Suspense
            fallback={
              <div className="grid gap-4 lg:grid-cols-3">
                <ChartSkeleton height={120} />
                <ChartSkeleton height={120} />
                <ChartSkeleton height={120} />
              </div>
            }
          >
            <StudentInsights user={user} studentId={student.id} termId={term.id} armId={current?.classArmId} firstName={student.firstName} />
          </Suspense>
        </section>
      )}

      {results && shownTerm && (
        <Card className="mt-4">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>{shownTerm.label} results</CardTitle>
              <CardDescription>
                Average {shownTerm.average ?? "—"} ·{" "}
                {results.terms
                  .filter((t) => t.average)
                  .map((t) => `${t.short}: ${t.average}`)
                  .join(" · ")}
              </CardDescription>
            </div>
            {shownTerm.complete && canDownload && (
              <Button asChild variant="outline" size="sm">
                <a href={`/api/report-cards/${student.id}/${shownTerm.id}`}>Download report card</a>
              </Button>
            )}
          </CardHeader>
          <CardContent>
            <TermResultsTable term={shownTerm} components={results.components} showStatus />
          </CardContent>
        </Card>
      )}
    </>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="text-right">{value}</dd>
    </div>
  );
}

function Hidden() {
  return (
    <span className="inline-flex items-center gap-1 text-muted-foreground">
      <Lock className="size-3" /> Restricted
    </span>
  );
}
