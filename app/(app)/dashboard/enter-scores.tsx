import { ArrowRight, PenLine, Undo2 } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/db";
import type { UserContext } from "@/lib/permissions";

/**
 * Subject teachers' way in to score entry: every Draft sheet they teach this term, how
 * many students still have a missing score, and the reviewer's note if it was returned.
 */
export async function EnterScoresCard({ user, termId, sessionId }: { user: UserContext; termId: string; sessionId: string }) {
  const pairs = user.assignments.filter((a) => a.kind === "SUBJECT_TEACHER" && a.subjectId);
  if (!pairs.length) return null;

  const sheets = await db.resultSheet.findMany({
    where: { termId, status: "DRAFT", OR: pairs.map((a) => ({ classArmId: a.classArmId, subjectId: a.subjectId! })) },
    include: {
      subject: true,
      classArm: { include: { class: true } },
      term: { include: { gradingScheme: { include: { _count: { select: { components: true } } } } } },
      history: { where: { toStatus: "DRAFT" }, orderBy: { createdAt: "desc" }, take: 1 },
    },
    orderBy: [{ classArm: { class: { level: "asc" } } }, { classArm: { name: "asc" } }, { subject: { name: "asc" } }],
  });

  const armIds = [...new Set(sheets.map((s) => s.classArmId))];
  const [enrolled, filled] = sheets.length
    ? await Promise.all([
        db.enrollment.groupBy({ by: ["classArmId"], where: { classArmId: { in: armIds }, sessionId, student: { isActive: true } }, _count: true }),
        // One row per entered (or absent) cell; a student is complete when every component is in.
        db.score.groupBy({
          by: ["resultSheetId", "studentId"],
          where: { resultSheetId: { in: sheets.map((s) => s.id) }, OR: [{ value: { not: null } }, { isAbsent: true }] },
          _count: true,
        }),
      ])
    : [[], []];

  const rows = sheets.map((s) => {
    const students = enrolled.find((e) => e.classArmId === s.classArmId)?._count ?? 0;
    const components = s.term.gradingScheme._count.components;
    const complete = filled.filter((f) => f.resultSheetId === s.id && f._count >= components).length;
    const returned = s.history[0]?.fromStatus && s.history[0].fromStatus !== "DRAFT" ? s.history[0].note : null;
    return { id: s.id, label: `${s.classArm.class.name}${s.classArm.name} ${s.subject.name}`, missing: Math.max(students - complete, 0), students, returned };
  });

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <PenLine className="size-4 text-brand" /> Enter scores
        </CardTitle>
        <CardDescription>
          {rows.length
            ? "Your sheets still in draft this term. Open one to type or paste scores; they save as you go."
            : "Nothing to enter: every sheet you teach this term has been submitted."}
        </CardDescription>
      </CardHeader>
      {rows.length > 0 && (
        <CardContent>
          <ul className="divide-y">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="font-medium">{r.label}</p>
                  <p className="text-sm text-muted-foreground">
                    {r.missing ? `${r.missing} of ${r.students} students have missing scores` : "All scores in: ready to submit"}
                  </p>
                  {r.returned && (
                    <p className="mt-1 flex items-start gap-1.5 text-sm text-amber-800 dark:text-amber-300">
                      <Undo2 className="mt-0.5 size-3.5 shrink-0" /> Returned: {r.returned}
                    </p>
                  )}
                </div>
                <Button asChild size="sm" variant={r.missing ? "default" : "outline"}>
                  <Link href={`/results/${r.id}`}>
                    {r.missing ? "Enter scores" : "Review and submit"} <ArrowRight />
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
        </CardContent>
      )}
    </Card>
  );
}
