"use client";

import { ChevronLeft, ChevronRight, Loader2, Lock } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { saveRatingsAction } from "@/app/(app)/results/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type Rating = "A" | "B" | "C" | "D" | "E";
const VALUES: Rating[] = ["A", "B", "C", "D", "E"];
type Trait = { id: string; name: string; domain: "AFFECTIVE" | "PSYCHOMOTOR" };
type Student = { id: string; name: string; admissionNo: string; ratings: Record<string, Rating> };
type Ratings = Record<string, Record<string, Rating | null>>;

const DOMAINS = [
  { key: "AFFECTIVE", label: "Affective domain" },
  { key: "PSYCHOMOTOR", label: "Psychomotor domain" },
] as const;

/**
 * Class teacher's A–E ratings per student and trait. A table on wide screens, one
 * student at a time on phones. Each student's changes save on their own, half a
 * second after the last change.
 */
export function RatingsGrid({
  termId,
  traits,
  students,
  locked,
  lockedReason,
  ratingKey,
}: {
  termId: string;
  traits: Trait[];
  students: Student[];
  locked: boolean;
  lockedReason: string;
  ratingKey: Record<Rating, string>;
}) {
  const [ratings, setRatings] = useState<Ratings>(() => Object.fromEntries(students.map((s) => [s.id, { ...s.ratings }])));
  const [saving, setSaving] = useState<Set<string>>(new Set());
  const [current, setCurrent] = useState(0);
  // Per student: the traits changed since the last save, and the pending timer.
  const dirty = useRef(new Map<string, Set<string>>());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const latest = useRef(ratings);
  useEffect(() => {
    latest.current = ratings;
  }, [ratings]);
  useEffect(() => {
    const t = timers.current;
    return () => t.forEach(clearTimeout);
  }, []);

  async function flush(studentId: string) {
    const changed = dirty.current.get(studentId);
    if (!changed?.size) return;
    dirty.current.delete(studentId);
    const row = latest.current[studentId] ?? {};
    setSaving((s) => new Set(s).add(studentId));
    const res = await saveRatingsAction({ termId, studentId, ratings: [...changed].map((traitId) => ({ traitId, rating: row[traitId] ?? null })) });
    setSaving((s) => {
      const next = new Set(s);
      next.delete(studentId);
      return next;
    });
    if (!res.ok) toast.error(res.error);
  }

  function set(studentId: string, traitId: string, rating: Rating | null) {
    if (locked) return;
    setRatings((r) => ({ ...r, [studentId]: { ...r[studentId], [traitId]: rating } }));
    const d = dirty.current.get(studentId) ?? new Set<string>();
    d.add(traitId);
    dirty.current.set(studentId, d);
    clearTimeout(timers.current.get(studentId));
    timers.current.set(studentId, setTimeout(() => void flush(studentId), 500));
  }

  const rated = (id: string) => traits.filter((t) => ratings[id]?.[t.id]).length;
  const complete = students.filter((s) => rated(s.id) === traits.length).length;
  const student = students[current];

  if (!students.length) return <p className="text-sm text-muted-foreground">No students in this class.</p>;

  return (
    <div className="space-y-4">
      {locked ? (
        <p className="flex items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          <Lock className="size-4 shrink-0" /> {lockedReason}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {complete} of {students.length} students fully rated ·{" "}
          {saving.size ? (
            <span className="inline-flex items-center gap-1">
              <Loader2 className="size-3 animate-spin" /> Saving…
            </span>
          ) : (
            "All changes saved"
          )}
        </p>
      )}

      {/* Wide screens: the whole class at once. */}
      <div className="hidden overflow-x-auto rounded-xl border bg-card md:block">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b">
              <th rowSpan={2} className="sticky left-0 z-10 min-w-48 bg-card px-3 py-2 text-left align-bottom font-medium">
                Student
              </th>
              {DOMAINS.map((d) => (
                <th key={d.key} colSpan={traits.filter((t) => t.domain === d.key).length} className="border-l px-2 py-1.5 text-xs font-medium text-muted-foreground">
                  {d.label}
                </th>
              ))}
            </tr>
            <tr className="border-b">
              {traits.map((t, i) => (
                <th
                  key={t.id}
                  scope="col"
                  className={cn("h-36 px-1 pb-2 align-bottom text-xs font-medium", i > 0 && traits[i - 1].domain !== t.domain && "border-l")}
                >
                  <span className="mx-auto block max-h-32 rotate-180 whitespace-nowrap [writing-mode:vertical-rl]">{t.name}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {students.map((s) => (
              <tr key={s.id} className="border-b last:border-0">
                <th scope="row" className="sticky left-0 z-10 bg-card px-3 py-1.5 text-left font-normal">
                  <span className="block truncate font-medium">{s.name}</span>
                  <span className="flex items-center gap-1 font-mono text-xs text-muted-foreground">
                    {s.admissionNo}
                    {saving.has(s.id) && <Loader2 className="size-3 animate-spin" aria-label="Saving" />}
                  </span>
                </th>
                {traits.map((t, i) => (
                  <td key={t.id} className={cn("px-0.5 py-1 text-center", i > 0 && traits[i - 1].domain !== t.domain && "border-l")}>
                    <select
                      aria-label={`${t.name} for ${s.name}`}
                      value={ratings[s.id]?.[t.id] ?? ""}
                      disabled={locked}
                      onChange={(e) => set(s.id, t.id, (e.target.value || null) as Rating | null)}
                      className="h-8 w-10 appearance-none rounded-md border border-input bg-background text-center text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-70"
                    >
                      <option value="">–</option>
                      {VALUES.map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Phones: one student at a time. */}
      <div className="space-y-3 md:hidden">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" aria-label="Previous student" disabled={current === 0} onClick={() => setCurrent((c) => c - 1)}>
            <ChevronLeft />
          </Button>
          <div className="min-w-0 flex-1 text-center">
            <p className="truncate font-medium">{student.name}</p>
            <p className="font-mono text-xs text-muted-foreground">{student.admissionNo}</p>
            <p className="text-xs text-muted-foreground">
              Student {current + 1} of {students.length} · {rated(student.id)}/{traits.length} rated
            </p>
          </div>
          <Button variant="outline" size="icon" aria-label="Next student" disabled={current === students.length - 1} onClick={() => setCurrent((c) => c + 1)}>
            <ChevronRight />
          </Button>
        </div>
        {DOMAINS.map((d) => (
          <Card key={d.key} className="gap-0 py-3">
            <CardContent className="px-3">
              <h2 className="mb-2 text-sm font-semibold">{d.label}</h2>
              <ul className="divide-y">
                {traits
                  .filter((t) => t.domain === d.key)
                  .map((t) => {
                    const value = ratings[student.id]?.[t.id] ?? null;
                    return (
                      <li key={t.id} className="flex items-center justify-between gap-2 py-1.5">
                        <span className="min-w-0 text-sm">{t.name}</span>
                        <div role="group" aria-label={t.name} className="flex shrink-0 gap-1">
                          {VALUES.map((v) => (
                            <button
                              key={v}
                              type="button"
                              aria-pressed={value === v}
                              disabled={locked}
                              onClick={() => set(student.id, t.id, value === v ? null : v)}
                              className={cn(
                                "size-8 rounded-md border text-sm font-medium transition-colors disabled:opacity-70",
                                value === v ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-muted",
                              )}
                            >
                              {v}
                            </button>
                          ))}
                        </div>
                      </li>
                    );
                  })}
              </ul>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="rounded-xl border p-3 text-xs text-muted-foreground">
        <p className="mb-1 font-medium text-foreground">Keys to rating</p>
        <dl className="grid gap-x-4 gap-y-0.5 sm:grid-cols-2">
          {VALUES.map((v) => (
            <div key={v} className="flex gap-2">
              <dt className="w-3 font-semibold text-foreground">{v}</dt>
              <dd>{ratingKey[v]}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
