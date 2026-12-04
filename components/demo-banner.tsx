import { FlaskConical } from "lucide-react";
import { isDemoMode } from "@/lib/config";

/** Thin strip on every page in demo mode, so nobody mistakes the data for real records. */
export function DemoBanner() {
  if (!isDemoMode()) return null;
  return (
    <div role="note" className="border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-center text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
      <FlaskConical className="mr-1 inline size-3.5 align-[-2px]" aria-hidden />
      <span className="font-medium">Demo:</span>{" "}
      <span className="sm:hidden">fictional data, reset nightly.</span>
      <span className="hidden sm:inline">all names, schools and results are fictional. Data resets every night.</span>
    </div>
  );
}
