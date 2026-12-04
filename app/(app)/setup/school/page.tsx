import type { Metadata } from "next";
import { NoAccess } from "@/components/no-access";
import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/current-user";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { aiConfigured } from "@/lib/ai";
import { isDemoMode } from "@/lib/config";
import { DemoResetCard } from "./demo-reset-card";
import { SchoolSettingsForm } from "./school-client";

export const metadata: Metadata = { title: "School settings" };

export default async function SchoolSettingsPage() {
  const user = await requireUser();
  if (!can(user, "settings.manage")) return <NoAccess what="school settings" />;
  const school = await db.school.findUniqueOrThrow({ where: { id: user.schoolId } });
  return (
    <>
      <PageHeader title="School settings" description="Details printed on report cards, and the school's result policies." />
      <SchoolSettingsForm
        aiReady={aiConfigured()}
        school={{
          name: school.name,
          shortName: school.shortName,
          motto: school.motto,
          address: school.address,
          hidePositions: school.hidePositions,
          aiCommentsEnabled: school.aiCommentsEnabled,
          aiSummaryEnabled: school.aiSummaryEnabled,
          askNergyEnabled: school.askNergyEnabled,
          passMark: school.passMark.toString(),
          promotionMinAverage: school.promotionMinAverage.toString(),
        }}
      />
      {isDemoMode() && can(user, "demo.reset") && <DemoResetCard />}
    </>
  );
}
