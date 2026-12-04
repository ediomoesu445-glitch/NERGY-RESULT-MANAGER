import { cn } from "@/lib/utils";

/** NERGY wordmark: a brand-coloured monogram tile plus the name. */
export function NergyLogo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      <span
        aria-hidden
        className="grid size-8 place-items-center rounded-lg bg-brand text-sm font-bold text-white shadow-sm"
      >
        N
      </span>
      {!compact && <span className="text-lg">NERGY</span>}
    </span>
  );
}
