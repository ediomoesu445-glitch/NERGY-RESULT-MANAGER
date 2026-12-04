import { StatusBadge } from "@/components/results/status-badge";
import type { TermResults } from "@/lib/student-results";
import { cn } from "@/lib/utils";

/** A student's subjects for one term: cards on phones, a table on wider screens. */
export function TermResultsTable({
  term,
  components,
  showStatus = false,
}: {
  term: TermResults;
  components: { code: string; name: string; max: string }[];
  showStatus?: boolean;
}) {
  return (
    <>
      <ul className="space-y-2 sm:hidden">
        {term.rows.map((r) => (
          <li key={r.subject} className="rounded-lg border p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">{r.subject}</span>
              <span className={cn("text-lg font-semibold tabular-nums", !r.isPass && r.grade && "text-destructive")}>
                {r.total ?? "—"} <span className="text-sm">{r.grade ?? ""}</span>
              </span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {components.map((c, i) => `${c.code} ${r.scores[i]}`).join(" · ")}
              {r.remark && ` · ${r.remark}`}
            </p>
            {showStatus && <StatusBadge status={r.status} className="mt-2" />}
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="py-2 pr-3 font-medium">Subject</th>
              {components.map((c) => (
                <th key={c.code} className="px-2 py-2 text-center font-medium" title={c.name}>
                  {c.code} <span className="font-normal">/{c.max}</span>
                </th>
              ))}
              <th className="px-2 py-2 text-center font-medium">Total</th>
              <th className="px-2 py-2 text-center font-medium">Grade</th>
              <th className="px-2 py-2 font-medium">Remark</th>
              {showStatus && <th className="py-2 pl-2 font-medium">Status</th>}
            </tr>
          </thead>
          <tbody>
            {term.rows.map((r) => (
              <tr key={r.subject} className="border-b last:border-0">
                <td className="py-2 pr-3 font-medium">{r.subject}</td>
                {r.scores.map((v, i) => (
                  <td key={i} className="px-2 py-2 text-center tabular-nums text-muted-foreground">
                    {v}
                  </td>
                ))}
                <td className="px-2 py-2 text-center font-semibold tabular-nums">{r.total ?? "—"}</td>
                <td className={cn("px-2 py-2 text-center font-semibold", !r.isPass && r.grade && "text-destructive")}>{r.grade ?? "—"}</td>
                <td className="px-2 py-2 text-muted-foreground">{r.remark ?? ""}</td>
                {showStatus && (
                  <td className="py-2 pl-2">
                    <StatusBadge status={r.status} />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
