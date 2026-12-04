import type { Metadata } from "next";
import { NoAccess } from "@/components/no-access";
import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/current-user";
import { db } from "@/lib/db";
import { schemeIsFrozen } from "@/lib/grading-server";
import { can } from "@/lib/permissions";
import { TERM_LABELS } from "@/lib/terms";
import { GradingEditor, SchemePicker } from "./grading-client";

export const metadata: Metadata = { title: "Grading scheme" };

export default async function GradingPage(props: PageProps<"/setup/grading">) {
  const user = await requireUser();
  if (!can(user, "grading.manage")) return <NoAccess what="grading configuration" />;
  const { scheme: schemeParam } = await props.searchParams;

  const schemes = await db.gradingScheme.findMany({
    where: { schoolId: user.schoolId },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    include: {
      components: { orderBy: { order: "asc" } },
      bands: { orderBy: { minScore: "desc" } },
      terms: { include: { session: true }, orderBy: { startsOn: "asc" } },
    },
  });
  const scheme = schemes.find((s) => s.id === schemeParam) ?? schemes[0];
  if (!scheme) return <PageHeader title="Grading scheme" description="No grading scheme yet." />;
  const frozen = await schemeIsFrozen(scheme.id);

  return (
    <>
      <PageHeader
        title="Grading scheme"
        description="Assessment components and grade bands. Grades are only ever worked out from these settings, never from fixed rules in the code."
        actions={<SchemePicker schemes={schemes.map((s) => ({ id: s.id, name: s.name }))} value={scheme.id} />}
      />
      <GradingEditor
        key={scheme.id + scheme.updatedAt.toISOString()}
        frozen={frozen}
        usedBy={scheme.terms.map((t) => `${TERM_LABELS[t.name]} ${t.session.name}`)}
        scheme={{
          id: scheme.id,
          name: scheme.name,
          components: scheme.components.map((c) => ({ id: c.id, code: c.code, name: c.name, maxScore: c.maxScore.toString() })),
          bands: scheme.bands.map((b) => ({
            grade: b.grade,
            minScore: b.minScore.toString(),
            maxScore: b.maxScore.toString(),
            remark: b.remark,
            isPass: b.isPass,
          })),
        }}
      />
    </>
  );
}
