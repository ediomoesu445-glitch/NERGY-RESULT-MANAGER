import { ArrowLeft, Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ChartSkeleton, KpiSkeletons } from "@/components/charts/chart-card";
import { NoAccess } from "@/components/no-access";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/current-user";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { getActiveTerm } from "@/lib/terms";
import { isReleased } from "@/lib/workflow";
import { ClassBody } from "./class-body";

export const metadata: Metadata = { title: "Class dashboard" };

export default async function ClassDashboardPage(props: PageProps<"/classes/[armId]">) {
  const user = await requireUser();
  const { armId } = await props.params;
  const arm = await db.classArm.findFirst({ where: { id: armId, class: { schoolId: user.schoolId } }, include: { class: true } });
  if (!arm) notFound();
  // Leadership and HODs see every class; teachers see the arms they teach (and, for
  // subject teachers, only their own subjects: the analytics are scoped the same way).
  if (!can(user, "students.read", { studentArmId: arm.id }) || !can(user, "dashboard.view")) return <NoAccess what="this class" />;
  const term = await getActiveTerm(user.schoolId);
  if (!term) return <PageHeader title="Class dashboard" description="No term set up yet." />;
  const label = `${arm.class.name}${arm.name}`;
  // The class's report cards as one zip, once every subject for the term is published.
  const sheets = await db.resultSheet.findMany({ where: { termId: term.id, classArmId: arm.id }, select: { status: true } });
  const canZip =
    can(user, "reportCards.download", { classArmId: arm.id }) && sheets.length > 0 && sheets.every((s) => isReleased(s.status));

  return (
    <>
      <Link href="/dashboard" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Dashboard
      </Link>
      <PageHeader
        title={`${label} dashboard`}
        description={`${arm.stream ? `${arm.stream} · ` : ""}${term.label}${can(user, "audit.read") ? "" : " · showing the subjects you can see"}`}
        actions={
          canZip && (
            <Button variant="outline" size="sm" asChild>
              <a href={`/api/report-cards/arm/${arm.id}/${term.id}`} download>
                <Download /> All report cards (.zip)
              </a>
            </Button>
          )
        }
      />
      <Suspense
        fallback={
          <div className="space-y-4">
            <KpiSkeletons count={4} />
            <ChartSkeleton height={260} />
            <ChartSkeleton height={420} />
          </div>
        }
      >
        <ClassBody user={user} armId={arm.id} termId={term.id} />
      </Suspense>
    </>
  );
}
