import { BarChart3, FileCheck2, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import { NergyLogo } from "@/components/nergy-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { isDemoMode } from "@/lib/config";
import { DemoAccountsPanel } from "./demo-accounts-panel";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

const POINTS = [
  { icon: FileCheck2, text: "Score entry, grading and approvals in one place, with every change on record." },
  { icon: BarChart3, text: "School, class and student dashboards built from your own results." },
  { icon: Sparkles, text: "AI that suggests and flags. People always make the final call." },
];

export default async function LoginPage(props: PageProps<"/login">) {
  const { next } = await props.searchParams;
  const demo = isDemoMode();

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-brand p-10 text-white lg:flex lg:flex-col lg:justify-between">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-24 -top-24 size-96 rounded-full bg-white/10 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-32 -left-16 size-96 rounded-full bg-black/20 blur-3xl"
        />
        <div className="relative flex items-center gap-2 text-lg font-semibold">
          <span className="grid size-8 place-items-center rounded-lg bg-white text-sm font-bold text-brand">N</span>
          NERGY
        </div>
        <div className="relative max-w-md">
          <h2 className="text-3xl font-semibold leading-tight tracking-tight">
            Results your school can trust, insight your teachers can use.
          </h2>
          <ul className="mt-8 space-y-4">
            {POINTS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex gap-3 text-white/90">
                <Icon className="mt-0.5 size-5 shrink-0" />
                <span>{text}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-sm text-white/70">AI-powered result management for Nigerian secondary schools</p>
      </aside>

      <main className="flex flex-col px-4 py-6 sm:px-8">
        <div className="flex items-center justify-between lg:justify-end">
          <NergyLogo className="lg:hidden" />
          <ThemeToggle />
        </div>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-8">
          <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
          <p className="mt-1 mb-6 text-sm text-muted-foreground">Greenfield Model College, Abuja</p>
          <LoginForm next={typeof next === "string" ? next : undefined} />
          {demo && (
            <div className="mt-8">
              <DemoAccountsPanel />
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
