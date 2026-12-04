import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/**
 * Stat tile: label · value · delta vs a named period. Delta colour = direction ×
 * whether up is good, and always comes with an arrow and sign (never colour alone).
 */
export function Kpi({
  label,
  value,
  unit = "",
  change,
  changeUnit = "",
  vs,
  hint,
  upIsGood = true,
}: {
  label: string;
  value: number | string | null;
  unit?: string;
  change?: number | null;
  changeUnit?: string;
  vs?: string | null;
  hint?: string;
  upIsGood?: boolean;
}) {
  const dir = change == null || change === 0 ? 0 : change > 0 ? 1 : -1;
  const good = dir === 0 ? null : (dir > 0) === upIsGood;
  const Icon = dir > 0 ? ArrowUpRight : dir < 0 ? ArrowDownRight : Minus;
  return (
    <Card className="gap-0 py-4">
      <CardContent className="px-4">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="mt-1 text-2xl font-semibold tracking-tight">
          {value ?? "—"}
          {value != null && unit && <span className="ml-0.5 text-base font-medium text-muted-foreground">{unit}</span>}
        </p>
        {change != null && vs ? (
          <p
            className={cn(
              "mt-1 flex flex-wrap items-center gap-x-1 text-xs",
              good === true && "text-emerald-700 dark:text-emerald-400",
              good === false && "text-red-700 dark:text-red-400",
              good === null && "text-muted-foreground",
            )}
          >
            <span className="inline-flex items-center gap-1 whitespace-nowrap tabular-nums">
              <Icon className="size-3.5" aria-hidden />
              {change > 0 ? "+" : ""}
              {change}
              {changeUnit}
            </span>
            <span className="whitespace-nowrap text-muted-foreground">vs {vs}</span>
          </p>
        ) : hint ? (
          <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
        ) : null}
      </CardContent>
    </Card>
  );
}
