import { ArrowRight, BarChart3, ClipboardCheck, FileText, ShieldCheck, Sparkles, Table2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AiPreview, AnalyticsPreview, ReportCardPreview, ScoreGridPreview, WorkflowPreview } from "@/components/landing/previews";
import { NergyLogo } from "@/components/nergy-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { isDemoMode } from "@/lib/config";
import { getCurrentUser } from "@/lib/current-user";

export const metadata: Metadata = {
  title: { absolute: "NERGY · School result management" },
  description: "Accurate results, faster approvals, and AI insight for every student.",
};

const FEATURES = [
  {
    id: "results",
    icon: Table2,
    title: "Result processing",
    body: "Teachers enter scores in a spreadsheet-style grid: keyboard navigation, paste from Excel, autosave and instant checks against each component's maximum. Totals, grades, averages and positions are calculated from your grading scheme, never typed by hand.",
    points: ["Configurable components and grade bands", "Broadsheets for every class", "Works on a phone"],
    preview: <BroadsheetStrip />,
  },
  {
    id: "workflow",
    icon: ClipboardCheck,
    title: "Approval workflow",
    body: "Every result sheet moves from Draft to Submitted, Reviewed by the head of department, Approved by the Principal and Published, then Locked when the term closes. Each step is recorded, and published results change only through an approved correction.",
    points: ["Clear queue of work for each role", "Corrections with old value, new value and reason", "Append-only audit log"],
    preview: <WorkflowPreview />,
  },
  {
    id: "report-cards",
    icon: FileText,
    title: "Report cards",
    body: "A terminal result sheet per student, as Nigerian schools know it: component scores, grades, subject positions, attendance, affective and psychomotor ratings, comments and promotion status. Download one or a whole class at once.",
    points: ["Parents download from their phone", "QR code proves a card is genuine", "Only published results appear"],
    preview: <ReportCardPreview />,
  },
  {
    id: "analytics",
    icon: BarChart3,
    title: "Analytics",
    body: "School, class and student dashboards show averages, pass rates, attendance and trends across terms, with a subject heatmap and students who may benefit from support. Every figure comes straight from the school's own results.",
    points: ["Term-on-term changes", "Class and subject comparisons", "At-risk indicators with suggested support"],
    preview: <AnalyticsPreview />,
  },
  {
    id: "ai",
    icon: Sparkles,
    title: "AI insight",
    body: "NERGY drafts report-card comments, summarises each student's strengths and gaps, flags unusual entries before approval, and answers leadership's questions in plain English. AI only suggests: teachers and leaders accept, edit or reject everything it produces.",
    points: ["No student names sent to the AI", "Flags explain the numbers behind them", "Works without AI too, with clear fallbacks"],
    preview: <AiPreview />,
  },
];

export default async function Landing() {
  const user = await getCurrentUser();
  const demo = isDemoMode();
  const cta = user ? { href: "/start", label: "Open NERGY" } : { href: "/login", label: demo ? "Try the demo" : "Sign in" };

  return (
    <div className="min-h-dvh bg-background">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-background px-3 py-2 text-sm font-medium shadow focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-20 border-b bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2" aria-label="NERGY home">
            <NergyLogo compact />
            <span className="font-semibold">NERGY</span>
          </Link>
          <nav aria-label="Features" className="ml-6 hidden items-center gap-5 text-sm text-muted-foreground md:flex">
            {FEATURES.map((f) => (
              <a key={f.id} href={`#${f.id}`} className="hover:text-foreground">
                {f.title}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1.5">
            <ThemeToggle />
            <Button asChild size="sm">
              <Link href={cta.href}>{cta.label}</Link>
            </Button>
          </div>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="outline-none">
        {/* Hero */}
        <section className="relative overflow-hidden border-b">
          <div aria-hidden className="pointer-events-none absolute -right-40 -top-40 size-[32rem] rounded-full bg-brand/10 blur-3xl" />
          <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-[1.05fr_1fr]">
            <div>
              <p className="mb-3 inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
                <ShieldCheck className="size-3.5 text-brand" /> Built for Nigerian secondary schools
              </p>
              <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
                NERGY <span className="text-brand">result management</span>
              </h1>
              <p className="mt-4 max-w-xl text-lg text-muted-foreground text-pretty">
                Accurate results, faster approvals, and AI insight for every student.
              </p>
              <p className="mt-3 max-w-xl text-sm text-muted-foreground text-pretty">
                From the first CA score to the parent&apos;s report card: one place for score entry, approvals, report cards,
                broadsheets and school-wide analytics.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Button asChild size="lg">
                  <Link href={cta.href}>
                    {cta.label} <ArrowRight />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline">
                  <a href="#results">See how it works</a>
                </Button>
              </div>
              {demo && !user && (
                <p className="mt-4 text-xs text-muted-foreground">
                  One-click demo accounts for Principal, Admin, Head of Department, Teacher, Student and Parent. All data is fictional.
                </p>
              )}
            </div>
            <ScoreGridPreview />
          </div>
        </section>

        {/* Features */}
        {FEATURES.map((f, i) => (
          <section key={f.id} id={f.id} className="scroll-mt-16 border-b">
            <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-14 sm:px-6 lg:grid-cols-2 lg:gap-14">
              <div className={i % 2 === 1 ? "lg:order-2" : ""}>
                <span className="mb-3 grid size-10 place-items-center rounded-lg bg-brand/10 text-brand">
                  <f.icon className="size-5" />
                </span>
                <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{f.title}</h2>
                <p className="mt-3 text-muted-foreground text-pretty">{f.body}</p>
                <ul className="mt-5 space-y-2 text-sm">
                  {f.points.map((p) => (
                    <li key={p} className="flex gap-2">
                      <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-brand" aria-hidden />
                      {p}
                    </li>
                  ))}
                </ul>
              </div>
              <div className={i % 2 === 1 ? "lg:order-1" : ""}>{f.preview}</div>
            </div>
          </section>
        ))}

        {/* Closing call to action */}
        <section className="mx-auto max-w-6xl px-4 py-16 text-center sm:px-6">
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">See a full term, end to end</h2>
          <p className="mx-auto mt-3 max-w-xl text-muted-foreground">
            Sign in as a teacher, head of department, principal, admin or parent and follow the same results from entry to report card.
          </p>
          <Button asChild size="lg" className="mt-6">
            <Link href={cta.href}>
              {cta.label} <ArrowRight />
            </Link>
          </Button>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-6 text-xs text-muted-foreground sm:px-6">
          <span>NERGY · AI-powered school result management</span>
          {demo && <span>Demo: Greenfield Model College is fictional, and so are its staff and students.</span>}
        </div>
      </footer>
    </div>
  );
}

/** Result processing shows a broadsheet strip; the hero already shows the score grid. */
function BroadsheetStrip() {
  const rows = [
    ["Uchenna Nnadi", "87.89", "1st"],
    ["Kelechi Ezeh", "82.22", "2nd"],
    ["Chiamaka Eze", "81.56", "3rd"],
    ["Itoro Akpan", "80.78", "4th"],
  ];
  return (
    <div className="overflow-hidden rounded-xl border bg-card shadow-sm" aria-hidden>
      <div className="flex items-center justify-between border-b bg-muted/40 px-3 py-2 text-xs">
        <span className="text-muted-foreground">SS2A broadsheet · Second Term</span>
        <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-medium text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-200">Final</span>
      </div>
      <table className="w-full text-sm tabular-nums">
        <thead className="text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2 text-left font-medium">Student</th>
            <th className="px-3 py-2 text-right font-medium">Average</th>
            <th className="px-3 py-2 text-right font-medium">Position</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([n, a, p]) => (
            <tr key={n} className="border-t">
              <td className="px-3 py-2 font-medium">{n}</td>
              <td className="px-3 py-2 text-right">{a}</td>
              <td className="px-3 py-2 text-right">{p}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t px-3 py-2 text-xs text-muted-foreground">Class average 69.44 · 9 subjects · every component shown in the full sheet</p>
    </div>
  );
}
