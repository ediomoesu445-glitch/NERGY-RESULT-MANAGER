"use client";

import Decimal from "decimal.js";
import { AlertTriangle, CheckCircle2, Copy, Lock, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { validateBands, validateComponents } from "@/lib/grading";
import { cn } from "@/lib/utils";
import { duplicateGradingScheme, saveGradingScheme } from "../actions";

type Component = { id: string | null; code: string; name: string; maxScore: string };
type Band = { grade: string; minScore: string; maxScore: string; remark: string; isPass: boolean };

const isNum = (v: string) => /^\d{1,3}(\.\d{1,2})?$/.test(v.trim());

export function SchemePicker({ schemes, value }: { schemes: { id: string; name: string }[]; value: string }) {
  const router = useRouter();
  if (schemes.length < 2) return null;
  return (
    <Select value={value} onValueChange={(v) => router.push(`/setup/grading?scheme=${v}`)}>
      <SelectTrigger className="w-64" aria-label="Grading scheme">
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
  );
}

export function GradingEditor({
  scheme,
  frozen,
  usedBy,
}: {
  scheme: { id: string; name: string; components: Component[]; bands: Band[] };
  frozen: boolean;
  usedBy: string[];
}) {
  const router = useRouter();
  const [name, setName] = useState(scheme.name);
  const [components, setComponents] = useState<Component[]>(scheme.components);
  const [bands, setBands] = useState<Band[]>(scheme.bands);
  const { pending, run } = useAction();

  const numbersOk = components.every((c) => isNum(c.maxScore)) && bands.every((b) => isNum(b.minScore) && isNum(b.maxScore));
  const componentErrors = useMemo(
    () => (components.every((c) => isNum(c.maxScore)) ? validateComponents(components) : ["Component maximums must be numbers."]),
    [components],
  );
  const bandErrors = useMemo(
    () => (bands.every((b) => isNum(b.minScore) && isNum(b.maxScore)) ? validateBands(bands) : ["Band boundaries must be numbers."]),
    [bands],
  );
  const total = components.reduce((s, c) => (isNum(c.maxScore) ? s.plus(c.maxScore) : s), new Decimal(0));
  const dirty =
    name !== scheme.name ||
    JSON.stringify(components) !== JSON.stringify(scheme.components) ||
    JSON.stringify(bands) !== JSON.stringify(scheme.bands);
  const valid = numbersOk && !componentErrors.length && !bandErrors.length;

  const setComp = (i: number, patch: Partial<Component>) =>
    setComponents((cs) => cs.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const setBand = (i: number, patch: Partial<Band>) => setBands((bs) => bs.map((b, j) => (j === i ? { ...b, ...patch } : b)));

  return (
    <div className="space-y-4">
      {frozen ? (
        <Alert>
          <Lock />
          <AlertTitle>This scheme is read-only</AlertTitle>
          <AlertDescription>
            <p>It grades results that are already published, so changing it would rewrite those results.</p>
            <Button
              size="sm"
              variant="outline"
              className="mt-2"
              disabled={pending}
              onClick={() =>
                run(() => duplicateGradingScheme({ schemeId: scheme.id }), {
                  success: "Copy created",
                  onSuccess: (d) => router.push(`/setup/grading?scheme=${d.schemeId}`),
                })
              }
            >
              <Copy /> Duplicate to make changes
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-1.5">
            <Label htmlFor="scheme-name">Scheme name</Label>
            <Input id="scheme-name" value={name} onChange={(e) => setName(e.target.value)} disabled={frozen} />
          </div>
          <p className="text-sm text-muted-foreground sm:max-w-sm">
            {usedBy.length ? <>Used by {usedBy.join(", ")}.</> : "Not used by any term yet."}
          </p>
        </CardContent>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-2">
            <div>
              <CardTitle>Assessment components</CardTitle>
              <CardDescription>Each component&apos;s maximum is also its weight, so they must add up to 100.</CardDescription>
            </div>
            {!frozen && (
              <Button
                size="sm"
                variant="outline"
                disabled={components.length >= 10}
                onClick={() => setComponents((cs) => [...cs, { id: null, code: "", name: "", maxScore: "0" }])}
              >
                <Plus /> Add
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="hidden grid-cols-[5.5rem_1fr_5rem_2rem] gap-2 px-1 text-xs font-medium text-muted-foreground sm:grid">
              <span>Code</span>
              <span>Name</span>
              <span className="text-right">Max</span>
              <span />
            </div>
            {components.map((c, i) => (
              <div key={c.id ?? `new-${i}`} className="grid grid-cols-[5.5rem_1fr_5rem_2rem] items-center gap-2">
                <Input aria-label="Component code" value={c.code} disabled={frozen} className="font-mono uppercase" onChange={(e) => setComp(i, { code: e.target.value.toUpperCase() })} />
                <Input aria-label="Component name" value={c.name} disabled={frozen} onChange={(e) => setComp(i, { name: e.target.value })} />
                <Input
                  aria-label="Maximum score"
                  inputMode="decimal"
                  value={c.maxScore}
                  disabled={frozen}
                  aria-invalid={!isNum(c.maxScore)}
                  className="text-right tabular-nums"
                  onChange={(e) => setComp(i, { maxScore: e.target.value })}
                />
                {!frozen && (
                  <Button variant="ghost" size="icon-sm" aria-label={`Remove ${c.name || "component"}`} onClick={() => setComponents((cs) => cs.filter((_, j) => j !== i))}>
                    <Trash2 />
                  </Button>
                )}
              </div>
            ))}
            <div className={cn("flex justify-between rounded-md px-2 py-1.5 text-sm", total.eq(100) ? "bg-muted" : "bg-destructive/10 text-destructive")}>
              <span>Total</span>
              <span className="font-semibold tabular-nums">{total.toString()} / 100</span>
            </div>
            <Problems errors={componentErrors} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-2">
            <div>
              <CardTitle>Grade bands</CardTitle>
              <CardDescription>Must cover 0–100 with no gaps or overlaps. A total of 69.50 counts as 60–69.</CardDescription>
            </div>
            {!frozen && (
              <Button
                size="sm"
                variant="outline"
                disabled={bands.length >= 15}
                onClick={() => setBands((bs) => [...bs, { grade: "", minScore: "0", maxScore: "0", remark: "", isPass: true }])}
              >
                <Plus /> Add
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="hidden grid-cols-[3.5rem_4.5rem_4.5rem_1fr_3rem_2rem] gap-2 px-1 text-xs font-medium text-muted-foreground sm:grid">
              <span>Grade</span>
              <span className="text-right">From</span>
              <span className="text-right">To</span>
              <span>Remark</span>
              <span className="text-center">Pass</span>
              <span />
            </div>
            {bands.map((b, i) => (
              <div key={i} className="grid grid-cols-[3.5rem_4.5rem_4.5rem_1fr_3rem_2rem] items-center gap-2">
                <Input aria-label="Grade" value={b.grade} disabled={frozen} className="text-center font-semibold uppercase" onChange={(e) => setBand(i, { grade: e.target.value.toUpperCase() })} />
                <Input aria-label="From" inputMode="decimal" value={b.minScore} disabled={frozen} aria-invalid={!isNum(b.minScore)} className="text-right tabular-nums" onChange={(e) => setBand(i, { minScore: e.target.value })} />
                <Input aria-label="To" inputMode="decimal" value={b.maxScore} disabled={frozen} aria-invalid={!isNum(b.maxScore)} className="text-right tabular-nums" onChange={(e) => setBand(i, { maxScore: e.target.value })} />
                <Input aria-label="Remark" value={b.remark} disabled={frozen} onChange={(e) => setBand(i, { remark: e.target.value })} />
                <div className="flex justify-center">
                  <Checkbox aria-label="Counts as a pass" checked={b.isPass} disabled={frozen} onCheckedChange={(v) => setBand(i, { isPass: v === true })} />
                </div>
                {!frozen && (
                  <Button variant="ghost" size="icon-sm" aria-label={`Remove grade ${b.grade}`} onClick={() => setBands((bs) => bs.filter((_, j) => j !== i))}>
                    <Trash2 />
                  </Button>
                )}
              </div>
            ))}
            <Problems errors={bandErrors} />
          </CardContent>
        </Card>
      </div>

      {!frozen && (
        <div className="sticky bottom-4 z-10 flex flex-col gap-2 rounded-xl border bg-background/95 p-3 shadow-sm backdrop-blur sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">
            {valid ? (dirty ? "Ready to save." : "No unsaved changes.") : "Fix the problems above to save."}
          </p>
          <div className="flex gap-2">
            <Button
              variant="outline"
              disabled={!dirty || pending}
              onClick={() => (setName(scheme.name), setComponents(scheme.components), setBands(scheme.bands))}
            >
              Discard
            </Button>
            <Button
              disabled={!dirty || !valid || pending}
              onClick={() =>
                run(() => saveGradingScheme({ schemeId: scheme.id, name, components, bands }), { success: "Grading scheme saved" })
              }
            >
              Save scheme
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Problems({ errors }: { errors: string[] }) {
  if (!errors.length) {
    return (
      <p className="flex items-center gap-1.5 pt-1 text-sm text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="size-4" /> Looks good
      </p>
    );
  }
  return (
    <ul className="space-y-1 pt-1 text-sm text-destructive">
      {errors.map((e) => (
        <li key={e} className="flex gap-1.5">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          {e}
        </li>
      ))}
    </ul>
  );
}
