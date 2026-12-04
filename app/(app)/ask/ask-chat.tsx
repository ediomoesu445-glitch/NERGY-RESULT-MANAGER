"use client";

import { Info, Loader2, Send, Sparkles } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { askAction, presetAction } from "@/app/actions/ai";
import { HBarChart } from "@/components/charts/charts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import type { Display } from "@/lib/ai/ask";
import { cn } from "@/lib/utils";

type Turn = { id: string; question: string; answer: string; source: "ai" | "direct"; displays: Display[]; createdAt: string; error?: string };

export function AskChat({
  available,
  unavailableReason,
  presets,
  history,
}: {
  available: boolean;
  unavailableReason: string;
  presets: { id: string; label: string }[];
  history: Turn[];
}) {
  const [turns, setTurns] = useState<Turn[]>(history);
  const [question, setQuestion] = useState("");
  const [pending, start] = useTransition();
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns.length, pending]);

  const push = (t: Turn) => setTurns((ts) => [...ts, t]);

  const ask = (q: string) =>
    start(async () => {
      const res = await askAction({ question: q });
      if (res.ok) push(res.data);
      else push({ id: `err-${Date.now()}`, question: q, answer: "", source: "ai", displays: [], createdAt: new Date().toISOString(), error: res.error });
      setQuestion("");
    });

  const preset = (id: string) =>
    start(async () => {
      const res = await presetAction({ presetId: id });
      if (res.ok) push(res.data);
    });

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {!available && (
        <p className="flex items-start gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          <Info className="mt-0.5 size-4 shrink-0" />
          {unavailableReason} The quick questions below still work: they run the same analytics directly, without AI.
        </p>
      )}

      {turns.length === 0 && (
        <Card>
          <CardContent className="py-6 text-center text-sm text-muted-foreground">
            <Sparkles className="mx-auto mb-2 size-6 text-brand" />
            Try &ldquo;What percentage of SS3 students failed Mathematics?&rdquo; or &ldquo;Which subjects declined most this term?&rdquo;
          </CardContent>
        </Card>
      )}

      <div className="space-y-5">
        {turns.map((t) => (
          <div key={t.id} className="space-y-2">
            <div className="flex justify-end">
              <p className="max-w-[85%] rounded-2xl rounded-br-sm bg-brand px-4 py-2 text-sm text-white">{t.question}</p>
            </div>
            <Card className="gap-3 py-4">
              <CardContent className="space-y-3 px-4">
                {t.error ? (
                  <p className="text-sm text-destructive">{t.error}</p>
                ) : (
                  <>
                    {t.answer && <p className="text-sm leading-relaxed">{t.answer}</p>}
                    {t.displays.map((d, i) => (
                      <DisplayBlock key={i} display={d} />
                    ))}
                    <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <Badge variant="outline" className="font-normal">
                        {t.source === "ai" ? "AI answer" : "Direct from records"}
                      </Badge>
                      {t.source === "ai" ? "Figures in the table come from the school's records, not the AI." : "No AI used."}
                    </p>
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        ))}
        {pending && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Looking that up…
          </p>
        )}
        <div ref={end} />
      </div>

      <div className="flex flex-wrap gap-2">
        {presets.map((p) => (
          <Button key={p.id} variant="outline" size="sm" className="h-auto max-w-full shrink whitespace-normal py-1.5 text-left" disabled={pending} onClick={() => preset(p.id)}>
            {p.label}
          </Button>
        ))}
      </div>

      <form
        className="sticky bottom-3 flex gap-2 rounded-xl border bg-background/95 p-2 shadow-sm backdrop-blur"
        onSubmit={(e) => {
          e.preventDefault();
          if (question.trim().length >= 3) ask(question.trim());
        }}
      >
        <Textarea
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              if (question.trim().length >= 3 && available && !pending) ask(question.trim());
            }
          }}
          rows={1}
          maxLength={500}
          disabled={!available}
          placeholder={available ? "Ask about results, attendance or support…" : "Typed questions need AI. Use the quick questions above."}
          className="min-h-10 resize-none border-0 shadow-none focus-visible:ring-0"
          aria-label="Your question"
        />
        <Button type="submit" size="icon" disabled={!available || pending || question.trim().length < 3} aria-label="Ask">
          {pending ? <Loader2 className="animate-spin" /> : <Send />}
        </Button>
      </form>
    </div>
  );
}

function DisplayBlock({ display }: { display: Display }) {
  const chartData =
    display.chart && display.rows.length > 1
      ? display.rows.map((r) => ({ label: String(r[0]), value: typeof r[display.chart!.valueColumn] === "number" ? (r[display.chart!.valueColumn] as number) : null }))
      : null;
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <p className="text-sm font-medium">{display.title}</p>
      {chartData && <HBarChart data={chartData} label="label" valueKey="value" name={display.chart!.label} max={display.chart!.max} rowHeight={26} />}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              {display.columns.map((c) => (
                <th key={c} className="py-1.5 pr-3 font-medium">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {display.rows.map((r, i) => (
              <tr key={i} className="border-b last:border-0">
                {r.map((v, j) => (
                  <td key={j} className={cn("py-1.5 pr-3", typeof v === "number" && "tabular-nums", cellWidth(v))}>
                    {v ?? "—"}
                  </td>
                ))}
              </tr>
            ))}
            {display.rows.length === 0 && (
              <tr>
                <td colSpan={display.columns.length} className="py-3 text-center text-muted-foreground">
                  No results to show.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {display.note && <p className="text-xs text-muted-foreground">{display.note}</p>}
    </div>
  );
}

/** Short values stay on one line and long text gets room, so on a phone the table scrolls sideways instead of growing very tall rows. */
function cellWidth(v: unknown) {
  if (typeof v !== "string") return "whitespace-nowrap";
  return v.length > 30 ? "min-w-56" : "whitespace-nowrap";
}
