"use client";

import { AlertTriangle, Check, Info, Loader2, ShieldAlert, ShieldCheck, X } from "lucide-react";
import { useState } from "react";
import { rescanSheetAction, reviewFlagAction } from "@/app/actions/ai";
import { FormField } from "@/components/form-field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/use-action";
import { cn } from "@/lib/utils";

export type FlagView = {
  id: string;
  title: string;
  detail: string | null;
  severity: "INFO" | "WARNING" | "HIGH";
  status: "OPEN" | "ACKNOWLEDGED" | "DISMISSED" | "RESOLVED";
  reviewNote: string | null;
  reviewer: string | null;
  reviewedAt: string | null;
};

const ICON = { HIGH: ShieldAlert, WARNING: AlertTriangle, INFO: Info } as const;
const TONE = {
  HIGH: "text-red-600 dark:text-red-400",
  WARNING: "text-amber-600 dark:text-amber-400",
  INFO: "text-sky-600 dark:text-sky-400",
} as const;
const STATUS = { ACKNOWLEDGED: "Confirmed", DISMISSED: "Dismissed", RESOLVED: "Resolved", OPEN: "Open" } as const;

export function FlagsPanel({ sheetId, flags, canReview, canRescan }: { sheetId: string; flags: FlagView[]; canReview: boolean; canRescan: boolean }) {
  const { pending, run } = useAction();
  const open = flags.filter((f) => f.status === "OPEN");
  const settled = flags.filter((f) => f.status !== "OPEN");
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 rounded-xl border bg-muted/30 p-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          Automatic checks: scores out of range, refused entries, missing or duplicated rows, identical scores, unusual jumps and unusual
          class distributions. They ask for a second look; they don&apos;t say anything is wrong.
        </p>
        {canRescan && (
          <Button variant="outline" size="sm" disabled={pending} onClick={() => run(() => rescanSheetAction({ sheetId }), { onSuccess: (d) => void d })}>
            {pending ? <Loader2 className="animate-spin" /> : <ShieldCheck />} Run checks again
          </Button>
        )}
      </div>

      {open.length === 0 && (
        <p className="flex items-center gap-2 rounded-lg border p-4 text-sm text-muted-foreground">
          <ShieldCheck className="size-4 text-emerald-600" /> No open flags on this sheet.
        </p>
      )}
      {open.map((f) => (
        <FlagCard key={f.id} flag={f} sheetId={sheetId} canReview={canReview} />
      ))}

      {settled.length > 0 && (
        <details className="rounded-lg border p-3">
          <summary className="cursor-pointer text-sm font-medium">Settled flags ({settled.length})</summary>
          <div className="mt-3 space-y-3">
            {settled.map((f) => (
              <FlagCard key={f.id} flag={f} sheetId={sheetId} canReview={false} />
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

function FlagCard({ flag, sheetId, canReview }: { flag: FlagView; sheetId: string; canReview: boolean }) {
  const Icon = ICON[flag.severity];
  const { pending, run } = useAction();
  const [note, setNote] = useState("");
  const [open, setOpen] = useState(false);
  return (
    <Card className={cn("gap-0 py-3", flag.status !== "OPEN" && "opacity-75")}>
      <CardContent className="flex flex-col gap-3 px-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 gap-3">
          <Icon className={cn("mt-0.5 size-5 shrink-0", TONE[flag.severity])} />
          <div className="min-w-0">
            <p className="font-medium">{flag.title}</p>
            {flag.detail && <p className="mt-0.5 text-sm text-muted-foreground">{flag.detail}</p>}
            {flag.status !== "OPEN" && (
              <p className="mt-1 text-xs text-muted-foreground">
                <Badge variant="outline" className="mr-1 font-normal">
                  {STATUS[flag.status]}
                </Badge>
                {flag.reviewer && `${flag.reviewer}, ${flag.reviewedAt}`}
                {flag.reviewNote && `: "${flag.reviewNote}"`}
              </p>
            )}
          </div>
        </div>
        {canReview && flag.status === "OPEN" && (
          <div className="flex shrink-0 gap-2">
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button variant="outline" size="sm" disabled={pending}>
                  <X /> Dismiss
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Dismiss this flag</DialogTitle>
                  <DialogDescription>Say why it&apos;s fine. Your note and name are kept with the flag and in the audit log.</DialogDescription>
                </DialogHeader>
                <FormField label="Note" htmlFor={`note-${flag.id}`} hint="At least 5 characters.">
                  <Textarea id={`note-${flag.id}`} value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="e.g. Checked the script: the student did score 79 after extra lessons." />
                </FormField>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setOpen(false)}>
                    Cancel
                  </Button>
                  <Button
                    disabled={pending || note.trim().length < 5}
                    onClick={() => run(() => reviewFlagAction({ flagId: flag.id, sheetId, decision: "dismiss", note }), { success: "Flag dismissed", onSuccess: () => setOpen(false) })}
                  >
                    Dismiss flag
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
            <Button size="sm" disabled={pending} onClick={() => run(() => reviewFlagAction({ flagId: flag.id, sheetId, decision: "confirm" }), { success: "Flag confirmed. Return the sheet if the teacher needs to fix it." })}>
              <Check /> Confirm
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
