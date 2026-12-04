"use client";

import { CheckCheck, FilePenLine, Send, ShieldCheck, Undo2, Upload } from "lucide-react";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/use-action";
import type { Band } from "@/lib/results";
import type { WorkflowAction } from "@/lib/workflow";
import { requestCorrectionAction, transitionAction } from "../actions";
import { ScoreGrid, type GridComponent, type GridState, type GridStudent } from "./score-grid";

export type AvailableActions = Partial<Record<WorkflowAction, true>>;

const FORWARD: { action: Exclude<WorkflowAction, "return">; label: string; icon: typeof Send; hint: string }[] = [
  { action: "submit", label: "Submit for review", icon: Send, hint: "Sends the sheet to the head of department. You can't edit it after this unless it's returned." },
  { action: "review", label: "Mark as reviewed", icon: CheckCheck, hint: "Confirms the scores look right and passes the sheet to the Principal." },
  { action: "approve", label: "Approve", icon: ShieldCheck, hint: "Approves the results. The admin can then publish them." },
  { action: "publish", label: "Publish", icon: Upload, hint: "Students and parents will see these results." },
];

export function SheetWorkspace({
  sheetId,
  label,
  editable,
  actions,
  blockedReason,
  canCorrect,
  components,
  bands,
  students,
  initial,
  showPositions,
}: {
  sheetId: string;
  label: string;
  editable: boolean;
  actions: AvailableActions;
  blockedReason: string | null;
  canCorrect: boolean;
  components: GridComponent[];
  bands: Band[];
  students: GridStudent[];
  initial: Record<string, string>;
  showPositions: boolean;
}) {
  const [grid, setGrid] = useState<GridState>({ dirty: 0, errors: 0, saving: false, complete: false, incomplete: 0 });
  const onState = useCallback((s: GridState) => setGrid(s), []);
  const { pending, run } = useAction();

  const submitBlocked =
    actions.submit &&
    (grid.saving || grid.dirty
      ? "Wait for your changes to save."
      : grid.errors
        ? "Fix the cells marked in red first."
        : !grid.complete
          ? `${grid.incomplete} student${grid.incomplete === 1 ? " has" : "s have"} missing scores. Fill them in or enter ABS.`
          : null);

  const forward = FORWARD.filter((f) => actions[f.action]);

  return (
    <div className="space-y-4">
      {(forward.length > 0 || actions.return || canCorrect || blockedReason) && (
        <div className="flex flex-col gap-3 rounded-xl border bg-brand-soft/40 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">
            {forward[0]?.action === "submit" && submitBlocked ? submitBlocked : forward[0]?.hint ?? blockedReason ?? (canCorrect ? "These results are published. To change a score, request a correction; the Principal approves it." : "")}
          </p>
          <div className="flex flex-wrap gap-2">
            {actions.return && <ReturnDialog sheetId={sheetId} label={label} />}
            {canCorrect && <CorrectionDialog sheetId={sheetId} components={components} students={students} initial={initial} />}
            {forward.map((f) => (
              <ConfirmButton
                key={f.action}
                label={f.label}
                icon={f.icon}
                disabled={pending || (f.action === "submit" && !!submitBlocked)}
                title={`${f.label}: ${label}`}
                description={f.hint}
                onConfirm={() =>
                  run(() => transitionAction({ sheetId, action: f.action }), {
                    success: `${label}: ${f.label.toLowerCase()} done`,
                    onSuccess: (d) => {
                      if (d.flags) toast.info(`${d.flags} item${d.flags === 1 ? "" : "s"} flagged for the reviewer to check. See the Flags tab.`);
                    },
                  })
                }
              />
            ))}
          </div>
        </div>
      )}

      <ScoreGrid
        sheetId={sheetId}
        editable={editable}
        components={components}
        bands={bands}
        students={students}
        initial={initial}
        showPositions={showPositions}
        onStateChange={onState}
      />
    </div>
  );
}

function ConfirmButton({
  label,
  icon: Icon,
  disabled,
  title,
  description,
  onConfirm,
}: {
  label: string;
  icon: typeof Send;
  disabled: boolean;
  title: string;
  description: string;
  onConfirm: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button disabled={disabled}>
          <Icon /> {label}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description} This step is recorded in the audit log with your name and the time.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={() => (setOpen(false), onConfirm())}>{label}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReturnDialog({ sheetId, label }: { sheetId: string; label: string }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const { pending, run } = useAction();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Undo2 /> Return to teacher
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Return {label}</DialogTitle>
          <DialogDescription>The sheet goes back to draft so the subject teacher can fix it. Say what needs changing.</DialogDescription>
        </DialogHeader>
        <FormField label="Note to the teacher" htmlFor="return-note" hint="Required, at least 5 characters.">
          <Textarea id="return-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. CA2 for the last five students looks swapped with the assignment column." rows={4} />
        </FormField>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={pending || note.trim().length < 5}
            onClick={() =>
              run(() => transitionAction({ sheetId, action: "return", note }), {
                success: "Returned to the teacher",
                onSuccess: () => (setOpen(false), setNote("")),
              })
            }
          >
            Return sheet
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CorrectionDialog({
  sheetId,
  components,
  students,
  initial,
}: {
  sheetId: string;
  components: GridComponent[];
  students: GridStudent[];
  initial: Record<string, string>;
}) {
  const [open, setOpen] = useState(false);
  const [studentId, setStudentId] = useState("");
  const [componentId, setComponentId] = useState(components[components.length - 1]?.id ?? "");
  const [raw, setRaw] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const { pending, run } = useAction();
  const current = studentId && componentId ? initial[`${studentId}:${componentId}`] || "blank" : null;
  const comp = components.find((c) => c.id === componentId);

  return (
    <Dialog open={open} onOpenChange={(o) => (setOpen(o), setErrors({}))}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <FilePenLine /> Request correction
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Request a correction</DialogTitle>
          <DialogDescription>
            Published scores change only when the Principal approves. The old value, new value, your reason and both names are kept in the audit log.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Student" className="sm:col-span-2">
            <Select value={studentId} onValueChange={setStudentId}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Choose a student" />
              </SelectTrigger>
              <SelectContent>
                {students.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name} · {s.admissionNo}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField label="Component">
            <Select value={componentId} onValueChange={setComponentId}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {components.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name} (/{c.max})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField label={`New value${current ? ` (now ${current})` : ""}`} htmlFor="corr-value" error={errors.raw}>
            <Input id="corr-value" value={raw} onChange={(e) => setRaw(e.target.value)} inputMode="decimal" placeholder={comp ? `0–${comp.max} or ABS` : ""} />
          </FormField>
          <FormField label="Reason" htmlFor="corr-reason" error={errors.reason} className="sm:col-span-2">
            <Textarea id="corr-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder="e.g. Exam script re-marked: page 4 was missed in the first count." />
          </FormField>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={pending || !studentId || !componentId || !raw.trim()}
            onClick={() =>
              run(() => requestCorrectionAction({ sheetId, studentId, componentId, raw, reason }), {
                success: "Correction sent to the Principal",
                onSuccess: () => (setOpen(false), setRaw(""), setReason(""), setStudentId("")),
                onError: (r) => setErrors(r.fieldErrors ?? {}),
              })
            }
          >
            Send request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
