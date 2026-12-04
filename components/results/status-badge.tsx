import { Lock } from "lucide-react";
import type { SheetStatus } from "@/generated/prisma/enums";
import { cn } from "@/lib/utils";
import { STATUS_LABELS } from "@/lib/workflow";

// Same colours everywhere (CLAUDE.md): Draft grey, Submitted amber, Reviewed sky,
// Approved violet, Published green, Locked slate with a lock.
const STYLES: Record<SheetStatus, string> = {
  DRAFT: "bg-muted text-muted-foreground border-transparent",
  SUBMITTED: "bg-amber-100 text-amber-900 border-amber-200 dark:bg-amber-500/15 dark:text-amber-200 dark:border-amber-500/30",
  REVIEWED: "bg-sky-100 text-sky-900 border-sky-200 dark:bg-sky-500/15 dark:text-sky-200 dark:border-sky-500/30",
  APPROVED: "bg-violet-100 text-violet-900 border-violet-200 dark:bg-violet-500/15 dark:text-violet-200 dark:border-violet-500/30",
  PUBLISHED: "bg-emerald-100 text-emerald-900 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-200 dark:border-emerald-500/30",
  LOCKED: "bg-slate-200 text-slate-800 border-slate-300 dark:bg-slate-500/20 dark:text-slate-200 dark:border-slate-500/40",
};

export function StatusBadge({ status, className }: { status: SheetStatus; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium",
        STYLES[status],
        className,
      )}
    >
      {status === "LOCKED" && <Lock className="size-3" />}
      {STATUS_LABELS[status]}
    </span>
  );
}
