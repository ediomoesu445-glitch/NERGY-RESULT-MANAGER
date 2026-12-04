import { CheckCircle2, ShieldAlert, XCircle } from "lucide-react";
import type { Metadata } from "next";
import { NergyLogo } from "@/components/nergy-logo";
import { Card, CardContent } from "@/components/ui/card";
import { db } from "@/lib/db";
import { formatDateTime, fullName } from "@/lib/format";
import { scoresHash } from "@/lib/report-card";
import { TERM_LABELS } from "@/lib/terms";

// Public by design (decision E5): anyone holding a printed report card can check it.
// The token is unguessable, and the page shows only what's needed to confirm the card
// is genuine: no individual scores, no contact details.

export const metadata: Metadata = { title: "Verify report card", robots: { index: false } };

export default async function VerifyPage(props: PageProps<"/verify/[token]">) {
  const { token } = await props.params;
  const issue = /^[A-Za-z0-9_-]{8,40}$/.test(token)
    ? await db.reportCardIssue.findUnique({
        where: { token },
        include: {
          student: { include: { school: true } },
          term: { include: { session: true } },
        },
      })
    : null;

  let state: "valid" | "superseded" | "unknown" = "unknown";
  let arm = "";
  if (issue) {
    state = (await scoresHash(db, issue.studentId, issue.termId)) === issue.scoresHash ? "valid" : "superseded";
    const e = await db.enrollment.findFirst({
      where: { studentId: issue.studentId, sessionId: issue.term.sessionId },
      include: { classArm: { include: { class: true } } },
    });
    arm = e ? `${e.classArm.class.name}${e.classArm.name}` : "";
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-muted/40 px-4 py-10">
      <div className="w-full max-w-md">
        <NergyLogo className="mb-6" />
        <Card>
          <CardContent className="space-y-4">
            {state === "unknown" ? (
              <Status icon={XCircle} tone="text-destructive" title="Not recognised" text="This verification code doesn't match any report card issued through NERGY." />
            ) : state === "valid" ? (
              <Status icon={CheckCircle2} tone="text-emerald-600" title="Genuine report card" text="The results on this card match the school's published record." />
            ) : (
              <Status
                icon={ShieldAlert}
                tone="text-amber-600"
                title="Superseded"
                text="This card was genuine when issued, but a score has since been corrected. Ask the school for the current report card."
              />
            )}
            {issue && (
              <dl className="grid grid-cols-[8rem_1fr] gap-y-2 border-t pt-4 text-sm">
                <dt className="text-muted-foreground">School</dt>
                <dd>{issue.student.school.name}</dd>
                <dt className="text-muted-foreground">Student</dt>
                <dd>{fullName(issue.student)}</dd>
                <dt className="text-muted-foreground">Admission no.</dt>
                <dd className="font-mono">{issue.student.admissionNo}</dd>
                <dt className="text-muted-foreground">Class</dt>
                <dd>{arm}</dd>
                <dt className="text-muted-foreground">Term</dt>
                <dd>
                  {TERM_LABELS[issue.term.name]} {issue.term.session.name}
                </dd>
                <dt className="text-muted-foreground">Average</dt>
                <dd>{issue.average?.toFixed(2) ?? "—"}</dd>
                <dt className="text-muted-foreground">Issued</dt>
                <dd>{formatDateTime(issue.issuedAt)}</dd>
              </dl>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

function Status({ icon: Icon, tone, title, text }: { icon: typeof CheckCircle2; tone: string; title: string; text: string }) {
  return (
    <div className="flex gap-3">
      <Icon className={`mt-0.5 size-7 shrink-0 ${tone}`} aria-hidden />
      <div>
        <h1 className="text-lg font-semibold">{title}</h1>
        <p className="text-sm text-muted-foreground">{text}</p>
      </div>
    </div>
  );
}
