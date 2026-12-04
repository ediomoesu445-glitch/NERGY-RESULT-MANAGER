import { Check, Lock } from "lucide-react";
import type { SheetStatus } from "@/generated/prisma/enums";
import { cn } from "@/lib/utils";
import { STATUS_LABELS, STATUS_ORDER } from "@/lib/workflow";

export type StepInfo = { who: string; when: string } | undefined;

/** Draft → Submitted → Reviewed → Approved → Published → Locked, with who/when for each step reached. */
export function WorkflowStepper({ status, steps }: { status: SheetStatus; steps: Partial<Record<SheetStatus, StepInfo>> }) {
  const current = STATUS_ORDER.indexOf(status);
  return (
    <ol className="grid grid-cols-3 gap-y-4 sm:grid-cols-6" aria-label="Approval progress">
      {STATUS_ORDER.map((s, i) => {
        const done = i < current || (i === current && s === "LOCKED");
        const active = i === current && s !== "LOCKED";
        const info = steps[s];
        return (
          <li key={s} className="relative flex flex-col items-center px-1 text-center" aria-current={active ? "step" : undefined}>
            {i > 0 && (
              <span
                aria-hidden
                className={cn(
                  "absolute right-1/2 top-3.5 hidden h-0.5 w-full -translate-y-1/2 sm:block",
                  i <= current ? "bg-brand" : "bg-border",
                )}
              />
            )}
            <span
              className={cn(
                "relative z-10 grid size-7 place-items-center rounded-full border-2 text-xs font-semibold",
                done && "border-brand bg-brand text-white",
                active && "border-brand bg-background text-brand ring-4 ring-brand/15",
                !done && !active && "border-border bg-background text-muted-foreground",
              )}
            >
              {s === "LOCKED" && done ? <Lock className="size-3.5" /> : done ? <Check className="size-3.5" /> : i + 1}
            </span>
            <span className={cn("mt-1.5 text-xs font-medium", !done && !active && "text-muted-foreground")}>{STATUS_LABELS[s]}</span>
            {info && (
              <span className="mt-0.5 line-clamp-2 text-[11px] leading-tight text-muted-foreground">
                {info.who}
                <br />
                {info.when}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
