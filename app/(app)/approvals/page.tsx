import { AlertTriangle, ClipboardCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { NoAccess } from "@/components/no-access";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/results/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { SheetStatus } from "@/generated/prisma/enums";
import { requireUser } from "@/lib/current-user";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { can, hasPermission } from "@/lib/permissions";
import { getActiveTerm } from "@/lib/terms";
import { STATUS_ORDER, type WorkflowAction } from "@/lib/workflow";
import { BulkButton, CloseTermButton } from "./approvals-client";

export const metadata: Metadata = { title: "Approvals" };

/** What each colour in the completion bars means: who the sheet is waiting on. */
const STATUS_KEY: { status: SheetStatus; label: string; meaning: string }[] = [
  { status: "DRAFT", label: "Draft", meaning: "Teacher still entering scores" },
  { status: "SUBMITTED", label: "Submitted", meaning: "Waiting for the head of department to review" },
  { status: "REVIEWED", label: "Reviewed", meaning: "Waiting for the Principal to approve" },
  { status: "APPROVED", label: "Approved", meaning: "Waiting for the Admin to publish" },
  { status: "PUBLISHED", label: "Published", meaning: "Visible to students and parents" },
  { status: "LOCKED", label: "Locked", meaning: "Term closed; results are final" },
];

type Stage = { action: Extract<WorkflowAction, "review" | "approve" | "publish">; from: SheetStatus; title: string; verb: string };
const STAGES: Stage[] = [
  { action: "review", from: "SUBMITTED", title: "Waiting for your review", verb: "Review" },
  { action: "approve", from: "REVIEWED", title: "Waiting for your approval", verb: "Approve" },
  { action: "publish", from: "APPROVED", title: "Ready to publish", verb: "Publish" },
];

export default async function ApprovalsPage() {
  const user = await requireUser();
  const mayAct = ["results.review", "results.approve", "results.publish"] as const;
  if (!mayAct.some((p) => hasPermission(user, p))) return <NoAccess what="the approvals queue" />;
  const term = await getActiveTerm(user.schoolId);
  if (!term) return <PageHeader title="Approvals" description="No term set up yet." />;

  const [sheets, assignments] = await Promise.all([
    db.resultSheet.findMany({
      where: { termId: term.id },
      include: {
        classArm: { include: { class: true } },
        subject: { include: { department: true } },
        history: { orderBy: { createdAt: "desc" }, take: 1, include: { actor: true } },
        _count: { select: { flags: { where: { kind: "ANOMALY", status: "OPEN" } } } },
      },
      orderBy: [{ classArm: { class: { level: "asc" } } }, { classArm: { name: "asc" } }, { subject: { name: "asc" } }],
    }),
    db.teacherAssignment.findMany({ where: { sessionId: term.sessionId, kind: "SUBJECT_TEACHER" }, include: { teacher: true } }),
  ]);
  const teacherOf = (s: (typeof sheets)[number]) => assignments.find((a) => a.classArmId === s.classArmId && a.subjectId === s.subjectId)?.teacher;
  const resourceOf = (s: (typeof sheets)[number]) => {
    const t = teacherOf(s);
    const hod = s.subject.department.hodTeacherId;
    return { classArmId: s.classArmId, subjectId: s.subjectId, departmentId: s.subject.departmentId, departmentHasHod: !!hod && hod !== t?.id };
  };
  const mineToAct = (stage: Stage, s: (typeof sheets)[number]) => {
    const perm = stage.action === "review" ? "results.review" : stage.action === "approve" ? "results.approve" : "results.publish";
    return s.status === stage.from && can(user, perm, resourceOf(s)) && teacherOf(s)?.userId !== user.id;
  };

  const queues = STAGES.map((stage) => ({ stage, sheets: sheets.filter((s) => mineToAct(stage, s)) })).filter((q) => hasPermission(user, q.stage.action === "review" ? "results.review" : q.stage.action === "approve" ? "results.approve" : "results.publish"));

  // Completion per class: sheets past the user's own stage.
  const myStage = [...queues].reverse()[0]?.stage;
  const doneFrom = myStage ? STATUS_ORDER.indexOf(myStage.from) + 1 : STATUS_ORDER.indexOf("PUBLISHED");
  const relevant = sheets.filter((s) => can(user, "results.view", resourceOf(s)));
  const arms = [...new Map(relevant.map((s) => [s.classArmId, `${s.classArm.class.name}${s.classArm.name}`])).entries()];
  const allPublished = sheets.length > 0 && sheets.every((s) => s.status === "PUBLISHED" || s.status === "LOCKED");

  return (
    <>
      <PageHeader
        title="Approvals"
        description={`${term.label}. Result sheets waiting on you, and how far each class has got.`}
        actions={can(user, "results.lock") && !term.closedAt ? <CloseTermButton termId={term.id} termLabel={term.label} ready={allPublished} pending={sheets.filter((s) => s.status !== "PUBLISHED" && s.status !== "LOCKED").length} /> : null}
      />

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Completion by class</CardTitle>
          <CardDescription>
            Share of sheets that are past {myStage ? `the ${myStage.verb.toLowerCase()} step` : "publication"}.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-4">
          {arms.map(([armId, label]) => {
            const mine = relevant.filter((s) => s.classArmId === armId);
            const done = mine.filter((s) => STATUS_ORDER.indexOf(s.status) >= doneFrom).length;
            const pct = mine.length ? Math.round((done / mine.length) * 100) : 0;
            return (
              <div key={armId}>
                <div className="flex justify-between text-sm">
                  <span className="font-medium">{label}</span>
                  <span className="tabular-nums text-muted-foreground">{pct}%</span>
                </div>
                <div className="mt-1 flex h-2 overflow-hidden rounded-full bg-muted">
                  {STATUS_ORDER.map((st) => {
                    const n = mine.filter((s) => s.status === st).length;
                    return n ? <div key={st} className={`status-bar-${st.toLowerCase()}`} style={{ width: `${(n / mine.length) * 100}%` }} title={`${n} ${st.toLowerCase()}`} /> : null;
                  })}
                </div>
                <p className="sr-only">
                  {STATUS_ORDER.map((st) => [st, mine.filter((s) => s.status === st).length] as const)
                    .filter(([, n]) => n)
                    .map(([st, n]) => `${n} ${st.toLowerCase()}`)
                    .join(", ")}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {done} of {mine.length} sheets
                </p>
              </div>
            );
          })}
        </CardContent>
        <CardContent className="border-t pt-4">
          <p className="mb-2 text-xs font-medium text-muted-foreground">What the colours mean</p>
          <ul className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {STATUS_KEY.map((k) => {
              const n = relevant.filter((s) => s.status === k.status).length;
              return (
                <li key={k.status} className="flex items-start gap-2">
                  <span aria-hidden className={`status-bar-${k.status.toLowerCase()} mt-1 size-3 shrink-0 rounded-sm`} />
                  <span className="min-w-0">
                    <span className="font-medium">{k.label}</span>
                    <span className="ml-1 tabular-nums text-muted-foreground">({n})</span>
                    <span className="block text-xs text-muted-foreground">{k.meaning}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>

      {queues.every((q) => q.sheets.length === 0) ? (
        <EmptyState icon={ClipboardCheck} title="Nothing waiting for you" description="When sheets reach your step, they'll appear here and you'll get a notification." />
      ) : (
        <div className="space-y-6">
          {queues
            .filter((q) => q.sheets.length)
            .map(({ stage, sheets: list }) => {
              const byArm = [...new Set(list.map((s) => s.classArmId))];
              return (
                <section key={stage.action}>
                  <h2 className="mb-2 flex items-center gap-2 text-lg font-semibold">
                    {stage.title} <Badge variant="secondary">{list.length}</Badge>
                  </h2>
                  <div className="grid gap-3 md:grid-cols-2">
                    {byArm.map((armId) => {
                      const armSheets = list.filter((s) => s.classArmId === armId);
                      const armLabel = `${armSheets[0].classArm.class.name}${armSheets[0].classArm.name}`;
                      return (
                        <Card key={armId} className="gap-3">
                          <CardHeader className="flex flex-row items-center justify-between gap-2">
                            <CardTitle className="text-base">{armLabel}</CardTitle>
                            {stage.action !== "review" && armSheets.length > 1 && (
                              <BulkButton
                                sheetIds={armSheets.map((s) => s.id)}
                                action={stage.action}
                                label={`${stage.verb} all ${armSheets.length}`}
                                armLabel={armLabel}
                              />
                            )}
                          </CardHeader>
                          <CardContent>
                            <ul className="divide-y">
                              {armSheets.map((s) => (
                                <li key={s.id}>
                                  <Link href={s._count.flags ? `/results/${s.id}?tab=flags` : `/results/${s.id}`} className="-mx-2 flex items-center justify-between gap-2 rounded-md px-2 py-2 hover:bg-muted">
                                    <span className="min-w-0">
                                      <span className="block truncate text-sm font-medium">{s.subject.name}</span>
                                      {s.history[0] && (
                                        <span className="block text-xs text-muted-foreground">
                                          {s.history[0].actor.name}, {formatDateTime(s.history[0].createdAt)}
                                        </span>
                                      )}
                                    </span>
                                    <span className="flex shrink-0 items-center gap-1.5">
                                      {s._count.flags > 0 && (
                                        <span className="flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-500/15 dark:text-amber-200" title="Open flags to review">
                                          <AlertTriangle className="size-3" /> {s._count.flags}
                                        </span>
                                      )}
                                      <StatusBadge status={s.status} />
                                    </span>
                                  </Link>
                                </li>
                              ))}
                            </ul>
                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>
                </section>
              );
            })}
        </div>
      )}
    </>
  );
}
