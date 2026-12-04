"use client";

import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useAction } from "@/hooks/use-action";
import { saveSubject, setDepartmentHod } from "../actions";

type Option = { id: string; name: string };
const NONE = "__none__";

export function HodSelect({ departmentId, value, teachers }: { departmentId: string; value: string | null; teachers: Option[] }) {
  const { pending, run } = useAction();
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">Head of department</Label>
      <Select
        value={value ?? NONE}
        disabled={pending}
        onValueChange={(v) =>
          run(() => setDepartmentHod({ departmentId, teacherId: v === NONE ? null : v }), { success: "Head of department updated" })
        }
      >
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>No HOD (the Principal reviews)</SelectItem>
          {teachers.map((t) => (
            <SelectItem key={t.id} value={t.id}>
              {t.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

type SubjectValue = {
  id: string;
  name: string;
  code: string;
  departmentId: string;
  requiredForPromotion: boolean;
  isActive: boolean;
};

export function SubjectDialog({ departments, subject }: { departments: Option[]; subject?: SubjectValue }) {
  const [open, setOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [departmentId, setDepartmentId] = useState(subject?.departmentId ?? departments[0]?.id ?? "");
  const [required, setRequired] = useState(subject?.requiredForPromotion ?? false);
  const [active, setActive] = useState(subject?.isActive ?? true);
  const { pending, run } = useAction();
  const formId = `subject-${subject?.id ?? "new"}`;

  return (
    <Dialog open={open} onOpenChange={(o) => (setOpen(o), setErrors({}))}>
      <DialogTrigger asChild>
        {subject ? (
          <Button variant="ghost" size="icon-sm" aria-label={`Edit ${subject.name}`}>
            <Pencil />
          </Button>
        ) : (
          <Button>
            <Plus /> Add subject
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{subject ? `Edit ${subject.name}` : "Add a subject"}</DialogTitle>
        </DialogHeader>
        <form
          id={formId}
          className="grid gap-4 sm:grid-cols-[1fr_8rem]"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            run(
              () =>
                saveSubject({
                  subjectId: subject?.id ?? null,
                  name: String(f.get("name") ?? ""),
                  code: String(f.get("code") ?? ""),
                  departmentId,
                  requiredForPromotion: required,
                  isActive: active,
                }),
              {
                success: subject ? "Subject updated" : "Subject added",
                onSuccess: () => setOpen(false),
                onError: (r) => setErrors(r.fieldErrors ?? {}),
              },
            );
          }}
        >
          <FormField label="Name" htmlFor={`${formId}-name`} error={errors.name}>
            <Input id={`${formId}-name`} name="name" defaultValue={subject?.name} required />
          </FormField>
          <FormField label="Code" htmlFor={`${formId}-code`} error={errors.code}>
            <Input id={`${formId}-code`} name="code" defaultValue={subject?.code} className="uppercase" required />
          </FormField>
          <FormField label="Department" className="sm:col-span-2">
            <Select value={departmentId} onValueChange={setDepartmentId}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {departments.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <label className="flex items-center justify-between gap-3 rounded-lg border p-3 sm:col-span-2">
            <span>
              <span className="block text-sm font-medium">Required for promotion</span>
              <span className="block text-xs text-muted-foreground">Students must pass it to be promoted.</span>
            </span>
            <Switch checked={required} onCheckedChange={setRequired} />
          </label>
          <label className="flex items-center justify-between gap-3 rounded-lg border p-3 sm:col-span-2">
            <span>
              <span className="block text-sm font-medium">Active</span>
              <span className="block text-xs text-muted-foreground">Inactive subjects can&apos;t be assigned.</span>
            </span>
            <Switch checked={active} onCheckedChange={setActive} />
          </label>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="submit" form={formId} disabled={pending}>
            {subject ? "Save" : "Add subject"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
