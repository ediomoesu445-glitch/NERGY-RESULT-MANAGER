import { ListChecks, MessageSquareText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { CommentsPanel } from "@/components/comments/comments-panel";
import { EmptyState } from "@/components/empty-state";
import { NoAccess } from "@/components/no-access";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { aiConfigured, aiFeatureEnabled } from "@/lib/ai";
import { studentAverages } from "@/lib/analytics/aggregate";
import { loadRows } from "@/lib/analytics/data";
import { requireUser } from "@/lib/current-user";
import { db } from "@/lib/db";
import { fullName } from "@/lib/format";
import { can, hasPermission } from "@/lib/permissions";
import { classTeacherArmIds } from "@/lib/scope";
import { armTermReleased } from "@/lib/services/comments";
import { getActiveTerm } from "@/lib/terms";
import { FilterSelect } from "../students/directory-controls";

export const metadata: Metadata = { title: "Report comments" };

export default async function CommentsPage(props: PageProps<"/comments">) {
  const user = await requireUser();
  const isPrincipal = can(user, "comments.principal");
  if (!isPrincipal && !hasPermission(user, "comments.classTeacher")) return <NoAccess what="report-card comments" />;
  const term = await getActiveTerm(user.schoolId);
  if (!term) return <PageHeader title="Report comments" description="No term set up yet." />;

  const allowedArms = isPrincipal ? undefined : classTeacherArmIds(user);
  const arms = await db.classArm.findMany({
    where: { class: { schoolId: user.schoolId }, ...(allowedArms ? { id: { in: allowedArms } } : {}) },
    include: { class: true },
    orderBy: [{ class: { level: "asc" } }, { name: "asc" }],
  });
  const sp = await props.searchParams;
  const arm = arms.find((a) => a.id === sp.arm) ?? arms[0];
  if (!arm) return <EmptyState icon={MessageSquareText} title="No class to comment on" description="You aren't class teacher of an arm this session." />;
  const kind = isPrincipal ? "PRINCIPAL" : "CLASS_TEACHER";

  const [enrolments, comments, released, rows, suggestions, enabled] = await Promise.all([
    db.enrollment.findMany({
      where: { classArmId: arm.id, sessionId: term.sessionId, student: { isActive: true } },
      include: { student: true },
      orderBy: [{ student: { lastName: "asc" } }, { student: { firstName: "asc" } }],
    }),
    db.comment.findMany({ where: { termId: term.id, kind: { in: ["CLASS_TEACHER", "PRINCIPAL"] }, student: { enrollments: { some: { classArmId: arm.id, sessionId: term.sessionId } } } } }),
    armTermReleased(db, arm.id, term.id),
    loadRows(user, [term.id], { classArmIds: [arm.id] }),
    db.aiOutput.findMany({ where: { kind: "TEACHER_COMMENT", status: "SUGGESTED", termId: term.id, targetType: `comment:${kind}`, targetId: arm.id } }),
    aiFeatureEnabled(user.schoolId, "comments"),
  ]);
  const avgs = studentAverages(rows);
  const subjectsDone = (id: string) => rows.filter((r) => r.studentId === id && r.complete).length;
  const subjectsTotal = new Set(rows.map((r) => r.subjectId)).size;

  return (
    <>
      <PageHeader
        title="Report comments"
        description={`${isPrincipal ? "Principal's" : "Class teacher's"} comments for ${term.label}. They print on each report card.`}
        actions={
          <>
            {!isPrincipal && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/ratings?arm=${arm.id}`}>
                  <ListChecks /> Traits &amp; skills
                </Link>
              </Button>
            )}
            {arms.length > 1 && (
              <FilterSelect param="arm" value={arm.id} allLabel={`${arm.class.name}${arm.name}`} options={arms.map((a) => ({ id: a.id, label: `${a.class.name}${a.name}` }))} className="h-9 w-36" />
            )}
          </>
        }
      />
      <CommentsPanel
        key={`${arm.id}-${kind}`}
        target={{ kind, termId: term.id }}
        locked={released}
        lockedReason={`${arm.class.name}${arm.name}'s results for this term are published, so comments are locked.`}
        otherLabel={kind === "PRINCIPAL" ? "Class teacher" : "Principal"}
        aiLabel={!enabled ? "Template suggestions (AI comments are off in settings)" : aiConfigured() ? "AI suggestions" : "Template suggestions (AI isn't set up)"}
        students={enrolments.map(({ student }) => ({
          id: student.id,
          name: fullName(student),
          admissionNo: student.admissionNo,
          info: `Average ${avgs.get(student.id)?.toFixed(2) ?? "—"} (${subjectsDone(student.id)}/${subjectsTotal} subjects)`,
          comment: comments.find((c) => c.studentId === student.id && c.kind === kind)?.body ?? "",
          otherComment: comments.find((c) => c.studentId === student.id && c.kind !== kind)?.body ?? null,
        }))}
        suggestions={suggestions.map((s) => ({
          aiOutputId: s.id,
          studentId: s.studentId!,
          text: (s.output as { text: string }).text,
          source: s.model === "template" ? "template" : "ai",
        }))}
      />
    </>
  );
}
