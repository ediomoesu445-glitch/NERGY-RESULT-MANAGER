"use client";

import { CheckCheck, Lock } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useAction } from "@/hooks/use-action";
import { bulkTransitionAction, closeTermAction } from "../results/actions";

export function BulkButton({
  sheetIds,
  action,
  label,
  armLabel,
}: {
  sheetIds: string[];
  action: "approve" | "publish";
  label: string;
  armLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const { pending, run } = useAction();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" disabled={pending}>
          <CheckCheck /> {label}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {action === "publish" ? "Publish" : "Approve"} {sheetIds.length} sheets for {armLabel}?
          </DialogTitle>
          <DialogDescription>
            {action === "publish"
              ? "Students and parents will see these results. When the last sheet for the class is published, they get a notification that results are available."
              : "Each sheet is checked individually and recorded in the audit log with your name."}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={pending}
            onClick={() =>
              run(() => bulkTransitionAction({ sheetIds, action }), {
                success: `${armLabel}: ${sheetIds.length} sheets ${action === "publish" ? "published" : "approved"}`,
                onSuccess: () => setOpen(false),
              })
            }
          >
            {label}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function CloseTermButton({ termId, termLabel, ready, pending: notPublished }: { termId: string; termLabel: string; ready: boolean; pending: number }) {
  const [open, setOpen] = useState(false);
  const { pending, run } = useAction();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" disabled={!ready} title={ready ? undefined : `${notPublished} sheets are not published yet`}>
          <Lock /> Close term
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Close {termLabel}?</DialogTitle>
          <DialogDescription>
            Every published sheet becomes locked. Locked results are final: no edits and no corrections, for anyone. This can&apos;t be undone.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() => run(() => closeTermAction({ termId }), { success: "Term closed and results locked", onSuccess: () => setOpen(false) })}
          >
            Close term and lock results
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
