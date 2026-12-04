import { FilePenLine } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { NoAccess } from "@/components/no-access";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { requireUser } from "@/lib/current-user";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { can, hasPermission } from "@/lib/permissions";
import { fmtScore } from "@/lib/results";
import { TERM_LABELS } from "@/lib/terms";
import { DecideButtons } from "./corrections-client";

export const metadata: Metadata = { title: "Corrections" };

export default async function CorrectionsPage() {
  const user = await requireUser();
  const decides = can(user, "corrections.decide");
  if (!decides && !hasPermission(user, "corrections.request")) return <NoAccess what="correction requests" />;

  const requests = await db.correctionRequest.findMany({
    // The Principal sees everything; requesters see their own.
    where: { resultSheet: { term: { session: { schoolId: user.schoolId } } }, ...(decides ? {} : { requestedById: user.id }) },
    include: {
      student: true,
      component: true,
      requestedBy: true,
      decidedBy: true,
      resultSheet: { include: { subject: true, classArm: { include: { class: true } }, term: { include: { session: true } } } },
    },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    take: 200,
  });
  const pending = requests.filter((r) => r.status === "PENDING");
  const decided = requests.filter((r) => r.status !== "PENDING");
  const show = (v: { toString(): string } | null, abs: boolean) => (abs ? "ABS" : v ? fmtScore(v.toString()) : "blank");

  const Item = ({ r }: { r: (typeof requests)[number] }) => (
    <Card className="gap-2 py-4">
      <CardContent className="px-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <p className="font-medium">
              <Link href={`/results/${r.resultSheetId}`} className="hover:underline">
                {r.resultSheet.classArm.class.name}
                {r.resultSheet.classArm.name} {r.resultSheet.subject.name}
              </Link>{" "}
              <span className="font-normal text-muted-foreground">
                · {TERM_LABELS[r.resultSheet.term.name]} {r.resultSheet.term.session.name}
              </span>
            </p>
            <p className="mt-1 text-sm">
              {r.student.firstName} {r.student.lastName} <span className="font-mono text-xs text-muted-foreground">{r.student.admissionNo}</span> ·{" "}
              {r.component.name}:{" "}
              <span className="tabular-nums">
                <span className="text-muted-foreground line-through">{show(r.oldValue, r.oldIsAbsent)}</span> →{" "}
                <span className="font-semibold">{show(r.newValue, r.newIsAbsent)}</span>
              </span>
            </p>
            <p className="mt-2 rounded-md bg-muted px-2 py-1.5 text-sm">&ldquo;{r.reason}&rdquo;</p>
            <p className="mt-1.5 text-xs text-muted-foreground">
              Requested by {r.requestedBy.name}, {formatDateTime(r.createdAt)}
              {r.decidedBy && (
                <>
                  {" "}
                  · {r.status === "APPROVED" ? "approved" : "rejected"} by {r.decidedBy.name}, {formatDateTime(r.decidedAt)}
                  {r.decisionNote && `: "${r.decisionNote}"`}
                </>
              )}
            </p>
          </div>
          {r.status === "PENDING" && decides ? (
            <DecideButtons requestId={r.id} />
          ) : (
            <Badge variant={r.status === "APPROVED" ? "default" : r.status === "REJECTED" ? "destructive" : "secondary"} className="self-start">
              {r.status.toLowerCase()}
            </Badge>
          )}
        </div>
      </CardContent>
    </Card>
  );

  return (
    <>
      <PageHeader
        title="Corrections"
        description={
          decides
            ? "Changes to published results. Approving one updates the score; totals and positions recalculate, and the audit log keeps the old and new values."
            : "Your requests to change published scores. The Principal decides each one."
        }
      />
      {requests.length === 0 ? (
        <EmptyState
          icon={FilePenLine}
          title="No correction requests"
          description="To correct a published score, open its result sheet and choose Request correction."
        />
      ) : (
        <div className="space-y-6">
          {pending.length > 0 && (
            <section className="space-y-3">
              <h2 className="flex items-center gap-2 text-lg font-semibold">
                Pending <Badge variant="secondary">{pending.length}</Badge>
              </h2>
              {pending.map((r) => (
                <Item key={r.id} r={r} />
              ))}
            </section>
          )}
          {decided.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-lg font-semibold">Decided</h2>
              {decided.map((r) => (
                <Item key={r.id} r={r} />
              ))}
            </section>
          )}
        </div>
      )}
    </>
  );
}
