"use client";

import { BookOpenCheck, Building2, GraduationCap, Loader2, ShieldCheck, Users, UserRoundCheck } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { DEMO_ACCOUNTS, type DemoAccountKey } from "@/lib/demo-accounts";
import { loginAsDemo } from "./actions";

const ICONS: Record<DemoAccountKey, typeof ShieldCheck> = {
  principal: ShieldCheck,
  admin: Building2,
  hod: BookOpenCheck,
  teacher: UserRoundCheck,
  student: GraduationCap,
  parent: Users,
};

export function DemoAccountsPanel() {
  const [pending, start] = useTransition();
  const [active, setActive] = useState<DemoAccountKey | null>(null);

  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <span className="h-px flex-1 bg-border" />
        <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Demo accounts</span>
        <span className="h-px flex-1 bg-border" />
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {DEMO_ACCOUNTS.map((a) => {
          const Icon = ICONS[a.key];
          const busy = pending && active === a.key;
          return (
            <button
              key={a.key}
              type="button"
              disabled={pending}
              onClick={() => {
                setActive(a.key);
                start(async () => {
                  const res = await loginAsDemo({ account: a.key });
                  if (res && !res.ok) toast.error(res.error);
                });
              }}
              className="group flex items-start gap-3 rounded-lg border bg-card p-3 text-left transition hover:border-brand/50 hover:bg-brand-soft focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-60"
            >
              <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-md bg-brand-soft text-brand-soft-foreground">
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Icon className="size-4" />}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium">{a.label}</span>
                <span className="block text-xs text-muted-foreground">{a.blurb}</span>
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-center text-xs text-muted-foreground">
        One click signs you in. Demo data only: Greenfield Model College is fictional.
      </p>
    </div>
  );
}
