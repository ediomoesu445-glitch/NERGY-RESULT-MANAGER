import Link from "next/link";
import { Heatmap } from "@/components/charts/charts";
import { ChartCard } from "@/components/charts/chart-card";
import { Kpi } from "@/components/charts/kpi";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { classOverview, riskList } from "@/lib/analytics";
import type { UserContext } from "@/lib/permissions";
import { SubjectHistograms } from "./histograms";

export async function ClassBody({ user, armId, termId }: { user: UserContext; armId: string; termId: string }) {
  const [o, risks] = await Promise.all([classOverview(user, armId, termId), riskList(user, termId, { classArmIds: [armId] })]);
  const hasResults = o.heatmap.students.some((s) => s.cells.some((c) => c !== null));
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Students" value={o.kpis.students} hint="Enrolled this session" />
        <Kpi label="Class average" value={o.kpis.average.value} change={o.kpis.average.change} vs="last term" />
        <Kpi label="Pass rate" value={o.kpis.passRate.value} unit="%" change={o.kpis.passRate.change} changeUnit=" pts" vs="last term" />
        <Kpi label="Attendance" value={o.kpis.attendance} unit="%" hint={o.term.label} />
      </div>

      <ChartCard
        title="Score distribution"
        description="How many students scored in each 10-point band, per subject"
        empty={!o.subjects.length && "No results yet for this class."}
      >
        <SubjectHistograms subjects={o.subjects.map((s) => ({ id: s.id, name: s.name, average: s.average, passRate: s.passRate, bins: s.bins.map((b) => ({ band: b.to === 100 ? "90+" : `${b.from}`, label: `${b.from}–${b.to}`, count: b.count })) }))} />
      </ChartCard>

      <ChartCard
        title="Students × subjects"
        description="Each cell is the subject total. Darker means higher. Sorted by average."
        empty={!hasResults && "No complete results yet this term."}
      >
        <Heatmap columns={o.heatmap.subjects} rows={o.heatmap.students} rowHrefPrefix="/students/" />
      </ChartCard>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            Students who may need support <Badge variant="secondary">{risks.length}</Badge>
          </CardTitle>
          <CardDescription>Indicators from results, attendance and missed assessments. They point to support, not a verdict.</CardDescription>
        </CardHeader>
        <CardContent>
          {risks.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">No indicators in this class.</p>
          ) : (
            <ul className="divide-y">
              {risks.map((r) => (
                <li key={r.studentId} className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <Link href={`/students/${r.studentId}`} className="font-medium hover:underline">
                      {r.name}
                    </Link>
                    <p className="text-xs text-muted-foreground">{r.risk.factors.map((f) => f.detail).join(" ")}</p>
                  </div>
                  <Badge variant={r.risk.level === "HIGH" ? "destructive" : "secondary"} className="self-start">
                    {r.risk.level === "HIGH" ? "High" : "Watch"}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
