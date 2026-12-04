"use client";

import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { addArm, updateArm } from "../actions";

export function AddArmDialog({ classId, className }: { classId: string; className: string }) {
  const [open, setOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const { pending, run } = useAction();
  return (
    <Dialog open={open} onOpenChange={(o) => (setOpen(o), setErrors({}))}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Plus /> Add arm
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add an arm to {className}</DialogTitle>
        </DialogHeader>
        <form
          id={`add-arm-${classId}`}
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            run(
              () =>
                addArm({
                  classId,
                  name: String(f.get("name") ?? "").toUpperCase(),
                  stream: String(f.get("stream") ?? "") || null,
                }),
              { success: "Arm added", onSuccess: () => setOpen(false), onError: (r) => setErrors(r.fieldErrors ?? {}) },
            );
          }}
        >
          <FormField label="Arm letter" htmlFor="arm-name" error={errors.name}>
            <Input id="arm-name" name="name" maxLength={1} placeholder="C" required />
          </FormField>
          <FormField label="Stream (optional)" htmlFor="arm-stream" error={errors.stream}>
            <Input id="arm-stream" name="stream" placeholder="Science" />
          </FormField>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="submit" form={`add-arm-${classId}`} disabled={pending}>
            Add arm
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function EditArmDialog({ arm }: { arm: { id: string; label: string; stream: string | null } }) {
  const [open, setOpen] = useState(false);
  const { pending, run } = useAction();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Edit ${arm.label}`}>
          <Pencil />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit {arm.label}</DialogTitle>
        </DialogHeader>
        <form
          id={`edit-arm-${arm.id}`}
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            run(() => updateArm({ armId: arm.id, stream: String(f.get("stream") ?? "") || null }), {
              success: "Arm updated",
              onSuccess: () => setOpen(false),
            });
          }}
        >
          <FormField label="Stream" htmlFor={`stream-${arm.id}`} hint="Leave empty for junior arms.">
            <Input id={`stream-${arm.id}`} name="stream" defaultValue={arm.stream ?? ""} />
          </FormField>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="submit" form={`edit-arm-${arm.id}`} disabled={pending}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
