"use client";

import { CalendarPlus, Pencil, Star } from "lucide-react";
import { useState } from "react";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { createSession, setCurrentTerm, updateTerm } from "../actions";

type FieldErrors = Record<string, string[] | undefined>;

export function SetCurrentButton({ termId }: { termId: string }) {
  const { pending, run } = useAction();
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      onClick={() => run(() => setCurrentTerm({ termId }), { success: "Current term updated" })}
    >
      <Star /> Make current
    </Button>
  );
}

export function TermEditDialog({
  term,
  schemes,
}: {
  term: {
    id: string;
    label: string;
    startsOn: string;
    endsOn: string;
    resultDeadline: string | null;
    nextTermBegins: string | null;
    nextTermEnds: string | null;
    gradingSchemeId: string;
    schemeLocked: boolean;
  };
  schemes: { id: string; name: string }[];
}) {
  const [open, setOpen] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [schemeId, setSchemeId] = useState(term.gradingSchemeId);
  const { pending, run } = useAction();

  return (
    <Dialog open={open} onOpenChange={(o) => (setOpen(o), setErrors({}))}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Pencil /> Edit
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{term.label}</DialogTitle>
          <DialogDescription>Term dates appear on report cards and drive attendance.</DialogDescription>
        </DialogHeader>
        <form
          id={`term-${term.id}`}
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const val = (k: string) => String(f.get(k) ?? "") || null;
            run(
              () =>
                updateTerm({
                  termId: term.id,
                  startsOn: val("startsOn") ?? "",
                  endsOn: val("endsOn") ?? "",
                  resultDeadline: val("resultDeadline"),
                  nextTermBegins: val("nextTermBegins"),
                  nextTermEnds: val("nextTermEnds"),
                  gradingSchemeId: schemeId,
                }),
              {
                success: "Term updated",
                onSuccess: () => setOpen(false),
                onError: (r) => setErrors(r.fieldErrors ?? {}),
              },
            );
          }}
        >
          <FormField label="Starts" htmlFor="startsOn" error={errors.startsOn}>
            <Input id="startsOn" name="startsOn" type="date" defaultValue={term.startsOn} required />
          </FormField>
          <FormField label="Ends" htmlFor="endsOn" error={errors.endsOn}>
            <Input id="endsOn" name="endsOn" type="date" defaultValue={term.endsOn} required />
          </FormField>
          <FormField label="Result deadline" htmlFor="resultDeadline" error={errors.resultDeadline}>
            <Input id="resultDeadline" name="resultDeadline" type="date" defaultValue={term.resultDeadline ?? ""} />
          </FormField>
          <FormField label="Next term begins" htmlFor="nextTermBegins" error={errors.nextTermBegins}>
            <Input id="nextTermBegins" name="nextTermBegins" type="date" defaultValue={term.nextTermBegins ?? ""} />
          </FormField>
          <FormField label="Next term ends" htmlFor="nextTermEnds" error={errors.nextTermEnds}>
            <Input id="nextTermEnds" name="nextTermEnds" type="date" defaultValue={term.nextTermEnds ?? ""} />
          </FormField>
          <FormField
            label="Grading scheme"
            className="sm:col-span-2"
            hint={term.schemeLocked ? "Locked: this term already has result sheets." : undefined}
          >
            <Select value={schemeId} onValueChange={setSchemeId} disabled={term.schemeLocked}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {schemes.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="submit" form={`term-${term.id}`} disabled={pending}>
            Save term
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function NewSessionDialog() {
  const [open, setOpen] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const { pending, run } = useAction();
  return (
    <Dialog open={open} onOpenChange={(o) => (setOpen(o), setErrors({}))}>
      <DialogTrigger asChild>
        <Button>
          <CalendarPlus /> New session
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New academic session</DialogTitle>
          <DialogDescription>
            Creates three terms spread across the session. Adjust each term&apos;s dates afterwards.
          </DialogDescription>
        </DialogHeader>
        <form
          id="new-session"
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            run(
              () =>
                createSession({
                  name: String(f.get("name") ?? ""),
                  startsOn: String(f.get("startsOn") ?? ""),
                  endsOn: String(f.get("endsOn") ?? ""),
                }),
              { success: "Session created", onSuccess: () => setOpen(false), onError: (r) => setErrors(r.fieldErrors ?? {}) },
            );
          }}
        >
          <FormField label="Session" htmlFor="name" error={errors.name} className="sm:col-span-2">
            <Input id="name" name="name" placeholder="2026/2027" required />
          </FormField>
          <FormField label="Starts" htmlFor="s-startsOn" error={errors.startsOn}>
            <Input id="s-startsOn" name="startsOn" type="date" required />
          </FormField>
          <FormField label="Ends" htmlFor="s-endsOn" error={errors.endsOn}>
            <Input id="s-endsOn" name="endsOn" type="date" required />
          </FormField>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="submit" form="new-session" disabled={pending}>
            Create session
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
