import { ArrowDownRight, ArrowUpRight, ShieldAlert } from "lucide-react";
import { TrendLine } from "@/components/charts/charts";
import { ChartCard } from "@/components/charts/chart-card";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { riskList, studentInsights } from "@/lib/analytics";
import { summaryFacts } from "@/lib/ai/summary";
import { db } from "@/lib/db";
import type { UserContext } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { SummaryCard } from "./summary-card";

/** Staff-only insights for one student. Figures from lib/analytics; the summary text from AI (or rules). */
export async function StudentInsights({ user, studentId, termId, armId, firstName }: { user: UserContext; studentId: string; termId: string; armId: string | undefined; firstName: string }) {
  const [ins, risks] = await Promise.all([studentInsights(user, studentId, termId), riskList(user, termId, { classArmIds: armId ? [armId] : undefined })]);
  const risk = risks.find((r) => r.studentId === studentId)?.risk ?? null;
  const facts = summaryFacts(ins);
  const cached = await db.aiOutput.findFirst({ where: { kind: "PERFORMANCE_SUMMARY", studentId, termId }, orderBy: { createdAt: "desc" } });
  const initial =
    cached && JSON.stringify(cached.input) === JSON.stringify(facts)
      ? {
          text: (cached.output as { text: string }).text.replace(/\{\s*first_name\s*\}/gi, firstName),
          source: cached.model === "template" ? ("template" as const) : ("cached" as const),
          createdAt: cached.createdAt.toISOString(),
        }
      : null;

  if (!ins.subjects.length) {
    return <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No complete results yet, so there&apos;s nothing to analyse.</p>;
  }
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <SummaryCard studentId={studentId} termId={termId} initial={initial} className="lg:col-span-2" />
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldAlert className={cn("size-4", risk?.level === "HIGH" ? "text-red-600" : risk ? "text-amber-600" : "text-emerald-600")} />
            Support indicators
            {risk && <Badge variant={risk.level === "HIGH" ? "destructive" : "secondary"}>{risk.level === "HIGH" ? "High" : "Watch"}</Badge>}
          </CardTitle>
          <CardDescription>Rule-based, from results, attendance and missed work. Staff only.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          {!risk ? (
            <p className="text-muted-foreground">No indicators at the moment.</p>
          ) : (
            <>
              <ul className="space-y-2">
                {risk.factors.map((f) => (
                  <li key={f.code}>
                    <p className="font-medium">{f.label}</p>
                    <p className="text-xs text-muted-foreground">{f.detail}</p>
                  </li>
                ))}
              </ul>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Suggested support</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-5">
                  {risk.interventions.map((i) => (
                    <li key={i}>{i}</li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <ChartCard title="Average by term" description="This session" empty={!ins.trend.some((t) => t.average !== null) && "No results yet."} className="lg:col-span-2">
        <TrendLine data={ins.trend} label="term" valueKey="average" name="Average" height={200} />
      </ChartCard>
      <Card>
        <CardHeader>
          <CardTitle>Strongest and weakest</CardTitle>
          <CardDescription>{ins.termLabel}, with change since last term</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <SubjectList title="Strongest" items={ins.strongest} />
          <SubjectList title="Needs most attention" items={ins.weakest} />
          {ins.attendance !== null && (
            <p className="text-muted-foreground">
              Attendance this term: <span className="font-semibold text-foreground">{ins.attendance}%</span>
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function SubjectList({ title, items }: { title: string; items: { subject: string; total: number; change: number | null; isPass: boolean | null }[] }) {
  return (
    <div>
      <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</p>
      <ul className="space-y-1">
        {items.map((s) => (
          <li key={s.subject} className="flex items-center justify-between gap-2">
            <span className="truncate">{s.subject}</span>
            <span className="flex shrink-0 items-center gap-2 tabular-nums">
              <span className={cn("font-semibold", s.isPass === false && "text-destructive")}>{s.total}</span>
              {s.change !== null && (
                <span className={cn("flex items-center text-xs", s.change > 0 ? "text-emerald-700 dark:text-emerald-400" : s.change < 0 ? "text-red-700 dark:text-red-400" : "text-muted-foreground")}>
                  {s.change > 0 ? <ArrowUpRight className="size-3" /> : s.change < 0 ? <ArrowDownRight className="size-3" /> : null}
                  {s.change > 0 ? "+" : ""}
                  {s.change}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
