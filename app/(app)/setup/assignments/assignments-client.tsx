"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { setClassTeacher, setSubjectTeacher } from "../actions";

type Option = { id: string; name: string };
const REMOVE = "__remove__";
const NONE = "__none__";

export function ArmPicker({ arms, value }: { arms: { id: string; label: string }[]; value: string }) {
  const router = useRouter();
  return (
    <Select value={value} onValueChange={(v) => router.push(`/setup/assignments?arm=${v}`)}>
      <SelectTrigger className="w-36" aria-label="Class arm">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {arms.map((a) => (
          <SelectItem key={a.id} value={a.id}>
            {a.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function ClassTeacherSelect({
  sessionId,
  classArmId,
  value,
  teachers,
}: {
  sessionId: string;
  classArmId: string;
  value: string | null;
  teachers: Option[];
}) {
  const { pending, run } = useAction();
  return (
    <div className="space-y-1.5">
      <Label>Class teacher</Label>
      <Select
        value={value ?? NONE}
        disabled={pending}
        onValueChange={(v) =>
          run(() => setClassTeacher({ sessionId, classArmId, teacherId: v === NONE ? null : v }), { success: "Class teacher updated" })
        }
      >
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>Not assigned</SelectItem>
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

export function SubjectTeacherSelect({
  sessionId,
  classArmId,
  subjectId,
  subjectName,
  value,
  teachers,
}: {
  sessionId: string;
  classArmId: string;
  subjectId: string;
  subjectName: string;
  value: string;
  teachers: Option[];
}) {
  const { pending, run } = useAction();
  return (
    <Select
      value={value}
      disabled={pending}
      onValueChange={(v) =>
        run(() => setSubjectTeacher({ sessionId, classArmId, subjectId, teacherId: v === REMOVE ? null : v }), {
          success: v === REMOVE ? `${subjectName} removed` : "Teacher updated",
        })
      }
    >
      <SelectTrigger className="w-full sm:w-64" aria-label={`Teacher for ${subjectName}`}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {teachers.map((t) => (
          <SelectItem key={t.id} value={t.id}>
            {t.name}
          </SelectItem>
        ))}
        <SelectSeparator />
        <SelectItem value={REMOVE} className="text-destructive">
          Remove subject from this arm
        </SelectItem>
      </SelectContent>
    </Select>
  );
}

export function AddSubjectToArm({
  sessionId,
  classArmId,
  subjects,
  teachers,
}: {
  sessionId: string;
  classArmId: string;
  subjects: Option[];
  teachers: Option[];
}) {
  const [open, setOpen] = useState(false);
  const [subjectId, setSubjectId] = useState("");
  const [teacherId, setTeacherId] = useState("");
  const { pending, run } = useAction();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" disabled={!subjects.length}>
          <Plus /> Add subject
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a subject to this arm</DialogTitle>
          <DialogDescription>A result sheet is created for it each term.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <FormField label="Subject">
            <Select value={subjectId} onValueChange={setSubjectId}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Choose a subject" />
              </SelectTrigger>
              <SelectContent>
                {subjects.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField label="Teacher">
            <Select value={teacherId} onValueChange={setTeacherId}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Choose a teacher" />
              </SelectTrigger>
              <SelectContent>
                {teachers.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={pending || !subjectId || !teacherId}
            onClick={() =>
              run(() => setSubjectTeacher({ sessionId, classArmId, subjectId, teacherId }), {
                success: "Subject added",
                onSuccess: () => (setOpen(false), setSubjectId(""), setTeacherId("")),
              })
            }
          >
            Add subject
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
