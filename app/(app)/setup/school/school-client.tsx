"use client";

import { useState } from "react";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useAction } from "@/hooks/use-action";
import { updateSchoolSettings } from "../actions";

type School = {
  name: string;
  shortName: string;
  motto: string | null;
  address: string | null;
  hidePositions: boolean;
  aiCommentsEnabled: boolean;
  aiSummaryEnabled: boolean;
  askNergyEnabled: boolean;
  passMark: string;
  promotionMinAverage: string;
};

const AI_FEATURES = [
  { key: "aiCommentsEnabled", label: "AI comment suggestions", hint: "Teachers can ask for a suggested report comment, then accept, edit or reject it." },
  { key: "aiSummaryEnabled", label: "AI performance summaries", hint: "A short written summary on each student's page, built from their figures." },
  { key: "askNergyEnabled", label: "Ask NERGY", hint: "Leadership can ask questions about results in plain English." },
] as const;

export function SchoolSettingsForm({ school, aiReady }: { school: School; aiReady: boolean }) {
  const [hidePositions, setHidePositions] = useState(school.hidePositions);
  const [ai, setAi] = useState({
    aiCommentsEnabled: school.aiCommentsEnabled,
    aiSummaryEnabled: school.aiSummaryEnabled,
    askNergyEnabled: school.askNergyEnabled,
  });
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const { pending, run } = useAction();

  return (
    <form
      className="grid gap-4 lg:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const s = (k: string) => String(f.get(k) ?? "").trim();
        run(
          () =>
            updateSchoolSettings({
              name: s("name"),
              shortName: s("shortName"),
              motto: s("motto") || null,
              address: s("address") || null,
              hidePositions,
              ...ai,
              passMark: s("passMark"),
              promotionMinAverage: s("promotionMinAverage"),
            }),
          { success: "Settings saved", onError: (r) => setErrors(r.fieldErrors ?? {}) },
        );
      }}
    >
      <Card>
        <CardHeader>
          <CardTitle>School details</CardTitle>
          <CardDescription>Shown on report cards and in the app header.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-[1fr_8rem]">
          <FormField label="School name" htmlFor="name" error={errors.name}>
            <Input id="name" name="name" defaultValue={school.name} required />
          </FormField>
          <FormField label="Short name" htmlFor="shortName" error={errors.shortName}>
            <Input id="shortName" name="shortName" defaultValue={school.shortName} required />
          </FormField>
          <FormField label="Motto" htmlFor="motto" error={errors.motto} className="sm:col-span-2">
            <Input id="motto" name="motto" defaultValue={school.motto ?? ""} />
          </FormField>
          <FormField label="Address" htmlFor="address" error={errors.address} className="sm:col-span-2">
            <Input id="address" name="address" defaultValue={school.address ?? ""} />
          </FormField>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Result policy</CardTitle>
          <CardDescription>How results are ranked and when students are promoted.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <label className="flex items-center justify-between gap-3 rounded-lg border p-3 sm:col-span-2">
            <span>
              <span className="block text-sm font-medium">Hide class positions</span>
              <span className="block text-xs text-muted-foreground">
                Positions (1st, 2nd, 2nd, 4th…) are left off report cards and dashboards.
              </span>
            </span>
            <Switch checked={hidePositions} onCheckedChange={setHidePositions} />
          </label>
          <FormField label="Pass mark" htmlFor="passMark" error={errors.passMark} hint="Used for pass-rate figures.">
            <Input id="passMark" name="passMark" inputMode="decimal" defaultValue={school.passMark} required />
          </FormField>
          <FormField
            label="Promotion average"
            htmlFor="promotionMinAverage"
            error={errors.promotionMinAverage}
            hint="Session average needed, plus a pass in every required subject."
          >
            <Input id="promotionMinAverage" name="promotionMinAverage" inputMode="decimal" defaultValue={school.promotionMinAverage} required />
          </FormField>
        </CardContent>
      </Card>

      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>AI features</CardTitle>
          <CardDescription>
            AI only suggests and summarises; staff review everything, and anomaly flags and at-risk indicators are rule-based and always on.
            {!aiReady && " No AI key is configured, so these features show clearly labelled non-AI versions."}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-3">
          {AI_FEATURES.map((f) => (
            <label key={f.key} className="flex items-start justify-between gap-3 rounded-lg border p-3">
              <span>
                <span className="block text-sm font-medium">{f.label}</span>
                <span className="block text-xs text-muted-foreground">{f.hint}</span>
              </span>
              <Switch checked={ai[f.key]} onCheckedChange={(v) => setAi((a) => ({ ...a, [f.key]: v }))} />
            </label>
          ))}
        </CardContent>
      </Card>

      <div className="flex justify-end lg:col-span-2">
        <Button type="submit" disabled={pending}>
          Save settings
        </Button>
      </div>
    </form>
  );
}
