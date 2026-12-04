"use client";

import { useState } from "react";
import { ColumnChart } from "@/components/charts/charts";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Subject = { id: string; name: string; average: number | null; passRate: number | null; bins: { band: string; label: string; count: number }[] };

/** One histogram at a time, with a subject picker (keeps the card readable on phones). */
export function SubjectHistograms({ subjects }: { subjects: Subject[] }) {
  const [id, setId] = useState(subjects[0]?.id ?? "");
  const s = subjects.find((x) => x.id === id) ?? subjects[0];
  if (!s) return null;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Select value={s.id} onValueChange={setId}>
          <SelectTrigger className="h-9 w-56" aria-label="Subject">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {subjects.map((x) => (
              <SelectItem key={x.id} value={x.id}>
                {x.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-sm text-muted-foreground">
          Average <span className="font-semibold text-foreground">{s.average ?? "—"}</span> · pass rate{" "}
          <span className="font-semibold text-foreground">{s.passRate ?? "—"}%</span>
        </p>
      </div>
      <ColumnChart data={s.bins} label="band" valueKey="count" name="Students" height={220} showValues />
      <p className="mt-1 text-center text-xs text-muted-foreground">Total score band</p>
    </div>
  );
}
