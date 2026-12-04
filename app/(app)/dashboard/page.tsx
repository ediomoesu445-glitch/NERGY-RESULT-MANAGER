import { ArrowRight, Layers } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChartSkeleton, KpiSkeletons } from "@/components/charts/chart-card";
import { NoAccess } from "@/components/no-access";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { requireUser } from "@/lib/current-user";
import { db } from "@/lib/db";
import { formatDay } from "@/lib/format";
import { can, hasPermission } from "@/lib/permissions";
import { taughtArmIds } from "@/lib/scope";
import { getActiveTerm } from "@/lib/terms";
import { EnterScoresCard } from "./enter-scores";
import { NeedsAttention, SchoolCharts } from "./school-dashboard";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const user = await requireUser();
  if (!can(user, "dashboard.view")) return <NoAccess />;
  const term = await getActiveTerm(user.schoolId);
  if (!term) return <PageHeader title="Dashboard" description="No academic term has been set up yet." />;
  const firstName = user.name.replace(/^(Mr|Mrs|Ms|Dr)\s+/, "").split(" ")[0];
  const schoolView = can(user, "dashboard.school");
  const isHodOnly = schoolView && !can(user, "results.approve") && !can(user, "results.publish");

  // Teachers: their own classes, each linking to its class dashboard.
  const arms = schoolView
    ? []
    : await db.classArm.findMany({
        where: { id: { in: taughtArmIds(user) } },
        include: { class: true },
        orderBy: [{ class: { level: "asc" } }, { name: "asc" }],
      });

  return (
    <>
      <PageHeader
        title={`Welcome, ${firstName}`}
        description={
          <>
            {term.label} · {formatDay(term.startsOn)} to {formatDay(term.endsOn)}
            {isHodOnly && " · your department's subjects"}
          </>
        }
      />

      {hasPermission(user, "scores.enter") && <EnterScoresCard user={user} termId={term.id} sessionId={term.sessionId} />}

      {!schoolView && arms.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-2 text-sm font-medium text-muted-foreground">Your classes</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {arms.map((a) => (
              <Link key={a.id} href={`/classes/${a.id}`}>
                <Card className="py-4 transition hover:border-brand/50 hover:bg-brand-soft/40">
                  <CardContent className="flex items-center justify-between px-4">
                    <span className="flex items-center gap-2 font-medium">
                      <Layers className="size-4 text-muted-foreground" />
                      {a.class.name}
                      {a.name}
                    </span>
                    <ArrowRight className="size-4 text-muted-foreground" />
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        </section>
      )}

      <Suspense
        fallback={
          <div className="space-y-4">
            <KpiSkeletons />
            <div className="grid gap-4 xl:grid-cols-2">
              <ChartSkeleton height={320} />
              <ChartSkeleton height={320} />
            </div>
          </div>
        }
      >
        <SchoolCharts user={user} termId={term.id} scoped={!schoolView} />
      </Suspense>

      <section className="mt-6">
        <h2 className="mb-3 text-lg font-semibold">Needs attention</h2>
        <Suspense
          fallback={
            <div className="grid gap-4 lg:grid-cols-2">
              <ChartSkeleton height={160} />
              <ChartSkeleton height={160} />
            </div>
          }
        >
          <NeedsAttention user={user} termId={term.id} />
        </Suspense>
      </section>
    </>
  );
}
