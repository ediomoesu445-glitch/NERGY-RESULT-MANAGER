import { AlertTriangle, ArrowRight, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { ColumnChart, HBarChart, TrendLine } from "@/components/charts/charts";
import { ChartCard } from "@/components/charts/chart-card";
import { Kpi } from "@/components/charts/kpi";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { riskList, schoolOverview } from "@/lib/analytics";
import { db } from "@/lib/db";
import type { UserContext } from "@/lib/permissions";
import { resultSheetWhere } from "@/lib/scope";

/** KPIs and charts. Every figure comes from lib/analytics (SQL/Prisma), never from AI. */
export async function SchoolCharts({ user, termId, scoped = false }: { user: UserContext; termId: string; scoped?: boolean }) {
  const o = await schoolOverview(user, termId);
  const vs = o.previous?.label ?? null;
  return (
    <div className="space-y-4">
      {o.provisional && (
        <p className="rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">
          {o.term.label} figures are provisional: {o.kpis.completion.done} of {o.kpis.completion.total} result sheets are published. Totals count once every assessment is entered.
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Students" value={o.kpis.students} hint="Enrolled this session" />
        <Kpi label="Teachers" value={o.kpis.teachers} hint="Active staff" />
        <Kpi label="Results published" value={o.kpis.completion.value} unit="%" hint={`${o.kpis.completion.done} of ${o.kpis.completion.total} sheets`} />
        <Kpi label={scoped ? "Average (your classes)" : "School average"} value={o.kpis.average.value} change={o.kpis.average.change} vs={vs} />
        <Kpi label="Pass rate" value={o.kpis.passRate.value} unit="%" change={o.kpis.passRate.change} changeUnit=" pts" vs={vs} />
        <Kpi label="Attendance" value={o.kpis.attendance.value} unit="%" change={o.kpis.attendance.change} changeUnit=" pts" vs={vs} />
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard title="Subject performance" description={`Average total per subject, ${o.term.label}`} empty={!o.subjects.length && "No complete results yet this term."}>
          <HBarChart data={o.subjects} label="name" valueKey="average" name="Average" />
        </ChartCard>
        <div className="grid min-w-0 gap-4">
          <ChartCard title={scoped ? "Average by term" : "School average by term"} description="This session" empty={!o.trend.some((t) => t.average !== null) && "No results yet."}>
            <TrendLine data={o.trend} label="term" valueKey="average" name="Average" height={180} />
          </ChartCard>
          <ChartCard title="Class comparison" description={`Average per class arm, ${o.term.label}`} empty={!o.classes.length && "No complete results yet this term."}>
            <ColumnChart data={o.classes} label="name" valueKey="average" name="Average" max={100} height={200} />
            <p className="mt-2 text-xs text-muted-foreground">
              Open a class:{" "}
              {o.classes.map((c, i) => (
                <span key={c.id}>
                  {i > 0 && " · "}
                  <Link href={`/classes/${c.id}`} className="text-primary hover:underline">
                    {c.name}
                  </Link>
                </span>
              ))}
            </p>
          </ChartCard>
        </div>
      </div>
    </div>
  );
}

/** Open anomaly flags and high-risk students the user can see. */
export async function NeedsAttention({ user, termId }: { user: UserContext; termId: string }) {
  const [flags, flagCount, risks] = await Promise.all([
    db.flag.findMany({
      where: { kind: "ANOMALY", status: "OPEN", termId, resultSheet: resultSheetWhere(user, termId) },
      include: { resultSheet: { include: { subject: true, classArm: { include: { class: true } } } } },
      orderBy: [{ severity: "desc" }, { createdAt: "desc" }],
      take: 6,
    }),
    db.flag.count({ where: { kind: "ANOMALY", status: "OPEN", termId, resultSheet: resultSheetWhere(user, termId) } }),
    riskList(user, termId),
  ]);
  const high = risks.filter((r) => r.risk.level === "HIGH");
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <AlertTriangle className="size-4 text-amber-600" /> Flags to review
            <Badge variant="secondary">{flagCount}</Badge>
          </CardTitle>
          <CardDescription>Rule-based checks on result sheets. A reviewer confirms or dismisses each one.</CardDescription>
        </CardHeader>
        <CardContent>
          {flags.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Nothing flagged.</p>
          ) : (
            <ul className="divide-y">
              {flags.map((f) => (
                <li key={f.id}>
                  <Link href={`/results/${f.resultSheetId}?tab=flags`} className="-mx-2 flex items-start justify-between gap-3 rounded-md px-2 py-2.5 hover:bg-muted">
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{f.title}</span>
                      <span className="block text-xs text-muted-foreground">
                        {f.resultSheet?.classArm.class.name}
                        {f.resultSheet?.classArm.name} {f.resultSheet?.subject.name}
                      </span>
                    </span>
                    <ArrowRight className="mt-1 size-4 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldAlert className="size-4 text-red-600" /> Students who may need support
            <Badge variant="secondary">{high.length}</Badge>
          </CardTitle>
          <CardDescription>
            High-risk indicators from results and attendance. {risks.length - high.length} more on watch.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {high.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No students at high risk.</p>
          ) : (
            <ul className="divide-y">
              {high.slice(0, 6).map((r) => (
                <li key={r.studentId}>
                  <Link href={`/students/${r.studentId}`} className="-mx-2 flex items-start justify-between gap-3 rounded-md px-2 py-2.5 hover:bg-muted">
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">
                        {r.name} <span className="font-normal text-muted-foreground">· {r.arm}</span>
                      </span>
                      <span className="block text-xs text-muted-foreground">{r.risk.factors.map((f) => f.label).join(" · ")}</span>
                    </span>
                    <ArrowRight className="mt-1 size-4 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
