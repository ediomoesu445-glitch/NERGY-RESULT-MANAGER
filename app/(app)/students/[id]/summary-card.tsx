"use client";

import { Loader2, RefreshCw, Sparkles } from "lucide-react";
import { useState } from "react";
import { studentSummaryAction } from "@/app/actions/ai";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAction } from "@/hooks/use-action";

type S = { text: string; source: "ai" | "template" | "cached"; note?: string | null; createdAt: string };

/** AI performance summary: generated on request (no API spend on every page view). */
export function SummaryCard({ studentId, termId, initial, className }: { studentId: string; termId: string; initial: S | null; className?: string }) {
  const [summary, setSummary] = useState<S | null>(initial);
  const { pending, run } = useAction();
  const generate = (refresh: boolean) => run(() => studentSummaryAction({ studentId, termId, refresh }), { onSuccess: (d) => d && setSummary(d) });
  const isAi = summary && summary.source !== "template";

  return (
    <Card className={className}>
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="size-4 text-brand" /> Performance summary
            {summary && <Badge variant="outline" className="font-normal">{isAi ? "AI suggestion" : "Rule-based"}</Badge>}
          </CardTitle>
          <CardDescription>Written from the figures on this page. Check it against them before relying on it.</CardDescription>
        </div>
        {summary && (
          <Button variant="ghost" size="sm" disabled={pending} onClick={() => generate(true)} aria-label="Regenerate summary">
            {pending ? <Loader2 className="animate-spin" /> : <RefreshCw />} Regenerate
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {summary ? (
          <>
            <p className="leading-relaxed">{summary.text}</p>
            {summary.note && <p className="mt-2 text-xs text-muted-foreground">{summary.note}</p>}
          </>
        ) : (
          <div className="flex flex-col items-start gap-2">
            <p className="text-sm text-muted-foreground">A 3–4 sentence summary naming strong, weak, improving and declining subjects with their numbers.</p>
            <Button disabled={pending} onClick={() => generate(false)}>
              {pending ? <Loader2 className="animate-spin" /> : <Sparkles />} Generate summary
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
