import type { Metadata } from "next";
import { NoAccess } from "@/components/no-access";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/current-user";
import { db } from "@/lib/db";
import { formatDay } from "@/lib/format";
import { can } from "@/lib/permissions";
import { TERM_LABELS } from "@/lib/terms";
import { NewSessionDialog, SetCurrentButton, TermEditDialog } from "./terms-client";

export const metadata: Metadata = { title: "Sessions & terms" };

const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export default async function TermsPage() {
  const user = await requireUser();
  if (!can(user, "academic.manage")) return <NoAccess what="academic setup" />;

  const [sessions, schemes, sheetCounts] = await Promise.all([
    db.academicSession.findMany({
      where: { schoolId: user.schoolId },
      include: { terms: { include: { gradingScheme: true }, orderBy: { startsOn: "asc" } } },
      orderBy: { startsOn: "desc" },
    }),
    db.gradingScheme.findMany({ where: { schoolId: user.schoolId }, orderBy: { name: "asc" } }),
    db.resultSheet.groupBy({ by: ["termId", "status"], _count: true, where: { term: { session: { schoolId: user.schoolId } } } }),
  ]);
  const countFor = (termId: string, statuses: string[]) =>
    sheetCounts.filter((c) => c.termId === termId && statuses.includes(c.status)).reduce((a, c) => a + c._count, 0);

  return (
    <>
      <PageHeader
        title="Sessions & terms"
        description="Academic sessions, term dates, result deadlines and the grading scheme each term uses."
        actions={<NewSessionDialog />}
      />
      <div className="space-y-6">
        {sessions.map((s) => (
          <Card key={s.id}>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2">
                {s.name} session
                {s.isCurrent && <Badge>Current</Badge>}
              </CardTitle>
              <p className="text-sm text-muted-foreground">
                {formatDay(s.startsOn)} – {formatDay(s.endsOn)}
              </p>
            </CardHeader>
            <CardContent className="grid gap-3 md:grid-cols-3">
              {s.terms.map((t) => {
                const total = countFor(t.id, ["DRAFT", "SUBMITTED", "REVIEWED", "APPROVED", "PUBLISHED", "LOCKED"]);
                const published = countFor(t.id, ["PUBLISHED", "LOCKED"]);
                return (
                  <div key={t.id} className="flex flex-col rounded-lg border p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-medium">{TERM_LABELS[t.name]}</p>
                        <p className="text-xs text-muted-foreground">
                          {formatDay(t.startsOn)} – {formatDay(t.endsOn)}
                        </p>
                      </div>
                      {t.isCurrent ? (
                        <Badge variant="secondary">Current</Badge>
                      ) : t.closedAt ? (
                        <Badge variant="outline">Closed</Badge>
                      ) : null}
                    </div>
                    <dl className="mt-3 space-y-1 text-sm">
                      <div className="flex justify-between gap-2">
                        <dt className="text-muted-foreground">Result deadline</dt>
                        <dd>{formatDay(t.resultDeadline)}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-muted-foreground">Next term begins</dt>
                        <dd>{formatDay(t.nextTermBegins)}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-muted-foreground">Next term ends</dt>
                        <dd>{formatDay(t.nextTermEnds)}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-muted-foreground">Grading</dt>
                        <dd className="truncate">{t.gradingScheme.name}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-muted-foreground">Sheets published</dt>
                        <dd className="tabular-nums">
                          {published} / {total}
                        </dd>
                      </div>
                    </dl>
                    <div className="mt-4 flex flex-wrap gap-2 pt-1">
                      <TermEditDialog
                        term={{
                          id: t.id,
                          label: `${TERM_LABELS[t.name]} ${s.name}`,
                          startsOn: iso(t.startsOn)!,
                          endsOn: iso(t.endsOn)!,
                          resultDeadline: iso(t.resultDeadline),
                          nextTermBegins: iso(t.nextTermBegins),
                          nextTermEnds: iso(t.nextTermEnds),
                          gradingSchemeId: t.gradingSchemeId,
                          schemeLocked: total > 0,
                        }}
                        schemes={schemes.map((g) => ({ id: g.id, name: g.name }))}
                      />
                      {!t.isCurrent && <SetCurrentButton termId={t.id} />}
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}
