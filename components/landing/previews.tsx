import { AlertTriangle, Check, Sparkles } from "lucide-react";
import { StatusBadge } from "@/components/results/status-badge";
import { WorkflowStepper } from "@/components/results/workflow-stepper";
import { cn } from "@/lib/utils";

// Static previews for the landing page, built from the app's own components and
// styles so they match the product and follow light/dark mode. Fictional data.

function Frame({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-xl border bg-card text-card-foreground shadow-sm", className)} aria-hidden>
      <div className="flex items-center gap-1.5 border-b bg-muted/40 px-3 py-2">
        <span className="size-2 rounded-full bg-red-400/70" />
        <span className="size-2 rounded-full bg-amber-400/70" />
        <span className="size-2 rounded-full bg-emerald-400/70" />
        <span className="ml-2 truncate text-xs text-muted-foreground">{title}</span>
      </div>
      <div className="p-3 sm:p-4">{children}</div>
    </div>
  );
}

const GRID = [
  { name: "Amaka Obi", s: [8, 9, 7, 8, 52], total: 84, grade: "B" },
  { name: "Tunde Bello", s: [7, 6, 8, 7, 41], total: 69, grade: "C" },
  { name: "Zainab Musa", s: [9, 10, 9, 9, 57], total: 94, grade: "AB" },
  { name: "Efe Okoro", s: [6, 7, null, 6, 105], total: null, grade: null },
];

/** On phones the preview drops Assignment and Project so the grade stays in view. */
const NARROW_HIDE = (i: number) => (i === 2 || i === 3 ? "hidden sm:table-cell" : "");

export function ScoreGridPreview() {
  return (
    <Frame title="SS2A Mathematics · Third Term">
      <div className="mb-2 flex items-center justify-between gap-2 text-xs">
        <StatusBadge status="DRAFT" />
        <span className="text-muted-foreground">All changes saved</span>
      </div>
      <div className="overflow-hidden rounded-lg border">
        <table className="w-full text-xs tabular-nums">
          <thead className="bg-muted/50 text-muted-foreground">
            <tr>
              <th className="px-2 py-1.5 text-left font-medium">Student</th>
              {["CA1", "CA2", "ASG", "PRJ", "EXAM", "Tot", "Gr"].map((h, i) => (
                <th key={h} className={cn("px-1 py-1.5 text-center font-medium", NARROW_HIDE(i))}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {GRID.map((r) => (
              <tr key={r.name} className="border-t">
                <td className="truncate px-2 py-1.5 font-medium">{r.name}</td>
                {r.s.map((v, i) => (
                  <td key={i} className={cn("px-1 py-1 text-center", NARROW_HIDE(i))}>
                    <span
                      className={cn(
                        "inline-block min-w-7 rounded border px-1 py-0.5",
                        v === 105 && "border-red-500 bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300",
                        v === null && "border-dashed text-muted-foreground",
                      )}
                    >
                      {v ?? "–"}
                    </span>
                  </td>
                ))}
                <td className="px-1 text-center font-semibold">{r.total ?? "–"}</td>
                <td className="px-1 text-center font-semibold">{r.grade ?? "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 flex items-center gap-1.5 text-xs text-red-700 dark:text-red-300">
        <AlertTriangle className="size-3.5" /> 105 is above the maximum of 60 for Examination.
      </p>
    </Frame>
  );
}

export function WorkflowPreview() {
  return (
    <Frame title="Approval progress">
      <WorkflowStepper
        status="APPROVED"
        steps={{
          DRAFT: { who: "Mrs Okafor", when: "8 Jul" },
          SUBMITTED: { who: "Mrs Okafor", when: "10 Jul" },
          REVIEWED: { who: "Mr Musa (HOD)", when: "13 Jul" },
          APPROVED: { who: "Dr Bello", when: "15 Jul" },
        }}
      />
      <p className="mt-4 rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
        Every step is recorded with who and when. Published results change only through an approved correction.
      </p>
    </Frame>
  );
}

export function ReportCardPreview() {
  const rows = [
    ["English Language", "80", "B", "Satisfactory"],
    ["Mathematics", "86", "AB", "Very Good"],
    ["Basic Science", "74", "C", "Average"],
    ["Civic Education", "95", "A", "Distinction"],
  ];
  return (
    <Frame title="Terminal result sheet · PDF">
      <div className="rounded-md border bg-white p-3 text-[10px] text-slate-900 shadow-inner">
        <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
          <span className="grid size-7 place-items-center rounded-full bg-brand text-[8px] font-bold text-white">GMC</span>
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-brand">GREENFIELD MODEL COLLEGE</p>
            <p className="text-[9px] text-slate-500">Third Term Performance Report</p>
          </div>
        </div>
        <table className="mt-2 w-full">
          <tbody>
            {rows.map(([s, t, g, r]) => (
              <tr key={s} className="border-b border-slate-100">
                <td className="py-0.5 font-semibold">{s}</td>
                <td className="text-center">{t}</td>
                <td className="text-center font-bold">{g}</td>
                <td className="text-right text-slate-500">{r}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-2 flex items-end justify-between gap-2">
          <div className="space-y-0.5 text-[9px]">
            <p>
              <span className="font-semibold">Average:</span> 83.75 · <span className="font-semibold">Position:</span> 3rd of 25
            </p>
            <p>
              <span className="font-semibold">Promotion:</span> Promoted
            </p>
          </div>
          <div className="grid size-8 grid-cols-3 gap-px bg-white p-0.5 outline outline-slate-300">
            {Array.from({ length: 9 }, (_, i) => (
              <span key={i} className={cn("block", [0, 2, 4, 6, 7].includes(i) ? "bg-slate-900" : "bg-white")} />
            ))}
          </div>
        </div>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Scan the QR code to confirm a printed card is genuine.</p>
    </Frame>
  );
}

const BARS = [
  ["Civic Education", 78.6],
  ["Economics", 72.2],
  ["English Language", 71.7],
  ["Geography", 70.2],
  ["Biology", 69.7],
  ["Mathematics", 64.6],
] as const;

export function AnalyticsPreview() {
  return (
    <Frame title="School dashboard · subject averages">
      <div className="mb-3 grid grid-cols-3 gap-2">
        {[
          ["School average", "70.14", "+0.8"],
          ["Pass rate", "94.8%", "+1.2"],
          ["Attendance", "93.2%", "−0.4"],
        ].map(([l, v, d]) => (
          <div key={l} className="rounded-lg border p-2">
            <p className="truncate text-[11px] text-muted-foreground">{l}</p>
            <p className="text-base font-semibold tabular-nums">{v}</p>
            <p className={cn("text-[11px] tabular-nums", d.startsWith("+") ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400")}>
              {d.startsWith("+") ? "▲" : "▼"} {d}
            </p>
          </div>
        ))}
      </div>
      <ul className="space-y-1.5">
        {BARS.map(([name, v]) => (
          <li key={name} className="grid grid-cols-[7.5rem_1fr_2.5rem] items-center gap-2 text-xs">
            <span className="truncate text-muted-foreground">{name}</span>
            <span className="h-3 rounded-r bg-[var(--chart-series-1)]" style={{ width: `${v}%` }} />
            <span className="text-right tabular-nums">{v.toFixed(1)}</span>
          </li>
        ))}
      </ul>
    </Frame>
  );
}

export function AiPreview() {
  return (
    <Frame title="Ask NERGY · anomaly flags">
      <div className="space-y-3 text-sm">
        <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-3 py-2 text-primary-foreground">
          What percentage of SS3 students failed Mathematics?
        </p>
        <div className="max-w-[92%] rounded-2xl rounded-bl-sm border bg-muted/40 px-3 py-2">
          <p className="mb-1 flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
            <Sparkles className="size-3" /> From the school&apos;s records
          </p>
          <p>
            <span className="font-semibold">4%</span> of SS3 students (2 of 50) scored below the pass mark in Mathematics last term.
          </p>
        </div>
        <div className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
          <div>
            <p className="font-medium">Needs review: unusual rise of 41 points</p>
            <p className="mt-0.5 opacity-80">Mathematics 38 → 79. Confirm or dismiss before marking reviewed.</p>
          </div>
        </div>
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <Check className="size-3.5" /> AI suggests and explains; people make every decision.
        </p>
      </div>
    </Frame>
  );
}
