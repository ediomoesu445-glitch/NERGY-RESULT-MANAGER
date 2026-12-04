"use client";

import { Check, X } from "lucide-react";
import { useState } from "react";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/use-action";
import { decideCorrectionAction } from "../results/actions";

export function DecideButtons({ requestId }: { requestId: string }) {
  const { pending, run } = useAction();
  const [open, setOpen] = useState(false);
  const [approveOpen, setApproveOpen] = useState(false);
  const [note, setNote] = useState("");
  return (
    <div className="flex shrink-0 gap-2">
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button variant="outline" size="sm" disabled={pending}>
            <X /> Reject
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject this correction</DialogTitle>
            <DialogDescription>The requester sees your note. The published score stays as it is.</DialogDescription>
          </DialogHeader>
          <FormField label="Reason" htmlFor={`reject-${requestId}`}>
            <Textarea id={`reject-${requestId}`} value={note} onChange={(e) => setNote(e.target.value)} rows={3} />
          </FormField>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={pending || note.trim().length < 5}
              onClick={() =>
                run(() => decideCorrectionAction({ requestId, approve: false, note }), { success: "Correction rejected", onSuccess: () => setOpen(false) })
              }
            >
              Reject
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={approveOpen} onOpenChange={setApproveOpen}>
        <DialogTrigger asChild>
          <Button size="sm" disabled={pending}>
            <Check /> Approve
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Approve this correction</DialogTitle>
            <DialogDescription>
              The published score changes now, and totals, grades and positions recalculate. The old value, new value and reason are kept
              in the audit log with your name.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setApproveOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={pending}
              onClick={() =>
                run(() => decideCorrectionAction({ requestId, approve: true }), {
                  success: "Correction approved and applied",
                  onSuccess: () => setApproveOpen(false),
                })
              }
            >
              Approve and apply
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
