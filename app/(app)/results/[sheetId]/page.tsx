import { ArrowLeft, Lock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { NoAccess } from "@/components/no-access";
import { StatusBadge } from "@/components/results/status-badge";
import { WorkflowStepper, type StepInfo } from "@/components/results/workflow-stepper";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { SheetStatus } from "@/generated/prisma/enums";
import { requireUser } from "@/lib/current-user";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { formatDateTime, fullName } from "@/lib/format";
import { can } from "@/lib/permissions";
import { fmtScore } from "@/lib/results";
import { computeSheet, loadSheet, resourceFor, sheetTeacher } from "@/lib/services/sheets";
import { TERM_LABELS } from "@/lib/terms";
import { checkTransition, correctable, permissionFor, STATUS_LABELS, transitionTarget, type WorkflowAction } from "@/lib/workflow";
import { CommentsPanel } from "@/components/comments/comments-panel";
import { aiConfigured, aiFeatureEnabled } from "@/lib/ai";
import { cn } from "@/lib/utils";
import { FlagsPanel } from "./flags-panel";
import { SheetWorkspace, type AvailableActions } from "./sheet-workspace";

export const metadata: Metadata = { title: "Result sheet" };

const ACTIONS: WorkflowAction[] = ["submit", "review", "approve", "publish", "return"];

export default async function SheetPage(props: PageProps<"/results/[sheetId]">) {
  const user = await requireUser();
  const { sheetId } = await props.params;
  const { tab: tabParam } = await props.searchParams;
  const tab = tabParam === "comments" || tabParam === "flags" ? tabParam : "scores";
  const sheet = await loadSheet(db, sheetId, user.schoolId).catch((e) => {
    if (e instanceof AppError) notFound();
    throw e;
  });
  const teacher = await sheetTeacher(db, sheet);
  const resource = resourceFor(sheet, teacher?.id ?? null);
  if (!can(user, "results.view", resource)) return <NoAccess what="this result sheet" />;

  const [computed, history, corrections, school, flags, subjectComments, suggestions, aiOn] = await Promise.all([
    computeSheet(db, sheet),
    db.statusHistory.findMany({ where: { resultSheetId: sheet.id }, include: { actor: true }, orderBy: { createdAt: "asc" } }),
    db.correctionRequest.findMany({
      where: { resultSheetId: sheet.id },
      include: { student: true, component: true, requestedBy: true, decidedBy: true },
      orderBy: { createdAt: "desc" },
    }),
    db.school.findUniqueOrThrow({ where: { id: user.schoolId } }),
    db.flag.findMany({ where: { resultSheetId: sheet.id, kind: "ANOMALY" }, include: { reviewedBy: true }, orderBy: [{ status: "asc" }, { severity: "desc" }, { createdAt: "asc" }] }),
    db.comment.findMany({ where: { termId: sheet.termId, subjectId: sheet.subjectId, kind: "SUBJECT_TEACHER" } }),
    db.aiOutput.findMany({ where: { kind: "TEACHER_COMMENT", status: "SUGGESTED", targetType: "comment:SUBJECT_TEACHER", targetId: sheet.id } }),
    aiFeatureEnabled(user.schoolId, "comments"),
  ]);
  const openFlags = flags.filter((f) => f.status === "OPEN").length;

  // What this user can do right now. Completeness for "submit" is re-checked live in the grid
  // and again on the server.
  const actorTeachesSheet = !!teacher && teacher.userId === user.id;
  const actions: AvailableActions = {};
  let blockedReason: string | null = null;
  for (const a of ACTIONS) {
    const permission = permissionFor(a, sheet.status);
    if (!transitionTarget(a, sheet.status) || !permission || !can(user, permission, resource)) continue;
    const problem = checkTransition({ action: a, status: sheet.status, note: "placeholder note", complete: true, actorTeachesSheet, openFlags });
    if (problem) blockedReason = problem;
    else actions[a] = true;
  }
  const editable = sheet.status === "DRAFT" && can(user, "scores.enter", resource);
  const canCorrect = correctable(sheet.status) && can(user, "corrections.request", resource);

  const steps: Partial<Record<SheetStatus, StepInfo>> = {};
  for (const h of history) {
    if (h.toStatus === "DRAFT") {
      // A return resets the later steps.
      for (const k of Object.keys(steps) as SheetStatus[]) delete steps[k];
    } else steps[h.toStatus] = { who: h.actor.name, when: formatDateTime(h.createdAt) };
  }

  const initial: Record<string, string> = {};
  for (const s of computed.scores) {
    initial[`${s.studentId}:${s.componentId}`] = s.isAbsent ? "ABS" : fmtScore(s.value?.toString() ?? null);
  }
  const arm = `${sheet.classArm.class.name}${sheet.classArm.name}`;
  const label = `${arm} ${sheet.subject.name}`;

  return (
    <>
      <Link href="/results" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Result sheets
      </Link>

      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight">
            {label} <StatusBadge status={sheet.status} />
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {TERM_LABELS[sheet.term.name]} {sheet.term.session.name} · {sheet.subject.department.name} · taught by{" "}
            {teacher?.user.name ?? "no one assigned"}
          </p>
        </div>
        {sheet.status === "LOCKED" && (
          <Badge variant="outline" className="gap-1">
            <Lock className="size-3" /> Term closed: results are final
          </Badge>
        )}
      </div>

      <Card className="mb-4">
        <CardContent>
          <WorkflowStepper status={sheet.status} steps={steps} />
        </CardContent>
      </Card>

      <nav className="mb-4 flex gap-1 border-b" aria-label="Sheet sections">
        {(
          [
            ["scores", "Scores", null],
            ["comments", "Comments", null],
            ["flags", "Flags", openFlags || null],
          ] as const
        ).map(([key, label, count]) => (
          <Link
            key={key}
            href={key === "scores" ? `/results/${sheet.id}` : `/results/${sheet.id}?tab=${key}`}
            aria-current={tab === key ? "page" : undefined}
            className={cn(
              "-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm",
              tab === key ? "border-brand font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
            {count ? <span className="rounded-full bg-amber-100 px-1.5 text-xs font-semibold text-amber-900 dark:bg-amber-500/20 dark:text-amber-200">{count}</span> : null}
          </Link>
        ))}
      </nav>

      {tab === "flags" && (
        <FlagsPanel
          sheetId={sheet.id}
          canRescan={sheet.status !== "LOCKED" && (editable || can(user, "results.review", resource) || can(user, "results.approve", resource))}
          canReview={!actorTeachesSheet && (can(user, "results.review", resource) || can(user, "results.approve", resource))}
          flags={flags.map((f) => ({
            id: f.id,
            title: f.title,
            detail: f.suggestion,
            severity: f.severity,
            status: f.status,
            reviewNote: f.reviewNote,
            reviewer: f.reviewedBy?.name ?? null,
            reviewedAt: f.reviewedAt ? formatDateTime(f.reviewedAt) : null,
          }))}
        />
      )}

      {tab === "comments" && (
        <CommentsPanel
          target={{ kind: "SUBJECT_TEACHER", sheetId: sheet.id }}
          locked={!editable}
          lockedReason={editable ? undefined : sheet.status === "DRAFT" ? "Only the subject teacher writes these comments." : "This sheet has left draft, so its subject comments are locked."}
          aiLabel={!aiOn ? "Template suggestions (AI comments are off in settings)" : aiConfigured() ? "AI suggestions" : "Template suggestions (AI isn't set up)"}
          students={computed.students.map((st) => {
            const row = computed.rows.find((r) => r.studentId === st.id);
            return {
              id: st.id,
              name: fullName(st),
              admissionNo: st.admissionNo,
              info: row?.total ? `Total ${fmtScore(row.total)} · ${row.graded?.grade ?? ""} ${row.graded?.remark ?? ""}` : "Scores incomplete",
              comment: subjectComments.find((c) => c.studentId === st.id)?.body ?? "",
            };
          })}
          suggestions={suggestions.map((x) => ({ aiOutputId: x.id, studentId: x.studentId!, text: (x.output as { text: string }).text, source: x.model === "template" ? "template" : "ai" }))}
        />
      )}

      {tab === "scores" && (
      <SheetWorkspace
        sheetId={sheet.id}
        label={label}
        editable={editable}
        actions={actions}
        blockedReason={blockedReason}
        canCorrect={canCorrect}
        components={sheet.term.gradingScheme.components.map((c) => ({ id: c.id, code: c.code, name: c.name, max: fmtScore(c.maxScore.toString()) }))}
        bands={sheet.term.gradingScheme.bands.map((b) => ({ grade: b.grade, minScore: b.minScore.toString(), maxScore: b.maxScore.toString(), remark: b.remark, isPass: b.isPass }))}
        students={computed.students.map((s) => ({ id: s.id, name: fullName(s), admissionNo: s.admissionNo }))}
        initial={initial}
        showPositions={!school.hidePositions}
      />
      )}

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>History</CardTitle>
          </CardHeader>
          <CardContent>
            {history.length === 0 ? (
              <p className="text-sm text-muted-foreground">Not submitted yet.</p>
            ) : (
              <ol className="relative space-y-4 border-l pl-5">
                {[...history].reverse().map((h) => (
                  <li key={h.id} className="relative">
                    <span className="absolute -left-[1.6rem] top-1 size-2.5 rounded-full border-2 border-background bg-brand" />
                    <p className="text-sm">
                      <span className="font-medium">{h.actor.name}</span>{" "}
                      {h.toStatus === "DRAFT" ? "returned it to draft" : `moved it to ${STATUS_LABELS[h.toStatus].toLowerCase()}`}
                    </p>
                    <p className="text-xs text-muted-foreground">{formatDateTime(h.createdAt)}</p>
                    {h.note && <p className="mt-1 rounded-md bg-muted px-2 py-1 text-sm">&ldquo;{h.note}&rdquo;</p>}
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Correction requests</CardTitle>
          </CardHeader>
          <CardContent>
            {corrections.length === 0 ? (
              <p className="text-sm text-muted-foreground">None.</p>
            ) : (
              <ul className="space-y-3">
                {corrections.map((c) => (
                  <li key={c.id} className="rounded-lg border p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">
                        {c.student.firstName} {c.student.lastName} · {c.component.name}: {c.oldIsAbsent ? "ABS" : fmtScore(c.oldValue?.toString() ?? null) || "blank"} →{" "}
                        {c.newIsAbsent ? "ABS" : fmtScore(c.newValue?.toString() ?? null)}
                      </span>
                      <Badge variant={c.status === "APPROVED" ? "default" : c.status === "REJECTED" ? "destructive" : "secondary"}>
                        {c.status.toLowerCase()}
                      </Badge>
                    </div>
                    <p className="mt-1 text-muted-foreground">
                      &ldquo;{c.reason}&rdquo; — {c.requestedBy.name}, {formatDateTime(c.createdAt)}
                    </p>
                    {c.decidedBy && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {c.status === "APPROVED" ? "Approved" : "Rejected"} by {c.decidedBy.name}, {formatDateTime(c.decidedAt)}
                        {c.decisionNote && `: "${c.decisionNote}"`}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
