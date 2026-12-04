import { Download, Table2 } from "lucide-react";
import type { Metadata } from "next";
import { EmptyState } from "@/components/empty-state";
import { NoAccess } from "@/components/no-access";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/results/status-badge";
import { Button } from "@/components/ui/button";
import { buildBroadsheet, type BroadsheetCell } from "@/lib/broadsheet";
import { requireUser } from "@/lib/current-user";
import { db } from "@/lib/db";
import { can, hasPermission } from "@/lib/permissions";
import { ordinal } from "@/lib/results";
import { classTeacherArmIds } from "@/lib/scope";
import { getActiveTerm } from "@/lib/terms";
import { cn } from "@/lib/utils";
import { FilterSelect } from "../students/directory-controls";

export const metadata: Metadata = { title: "Broadsheets" };

const FOOTER = [
  ["Class average", "average"],
  ["Highest", "highest"],
  ["Lowest", "lowest"],
] as const;

export default async function BroadsheetsPage(props: PageProps<"/broadsheets">) {
  const user = await requireUser();
  if (!hasPermission(user, "broadsheets.view")) return <NoAccess what="broadsheets" />;
  const term = await getActiveTerm(user.schoolId);
  if (!term) return <PageHeader title="Broadsheets" description="No term set up yet." />;

  // Leadership and HODs pick any arm; a class teacher only their own.
  const everyArm = can(user, "broadsheets.view");
  const arms = await db.classArm.findMany({
    where: { class: { schoolId: user.schoolId }, ...(everyArm ? {} : { id: { in: classTeacherArmIds(user) } }) },
    include: { class: true },
    orderBy: [{ class: { level: "asc" } }, { name: "asc" }],
  });
  const sp = await props.searchParams;
  const arm = arms.find((a) => a.id === sp.arm) ?? arms[0];
  if (!arm) return <EmptyState icon={Table2} title="No class to show" description="You aren't class teacher of an arm this session." />;
  if (!can(user, "broadsheets.view", { classArmId: arm.id })) return <NoAccess what="this broadsheet" />;

  const b = await buildBroadsheet(user, arm.id, term.id);
  const n = b.components.length;
  const pos = b.showPositions;
  const overall = !b.partial;
  // Alternate subject groups are shaded so each subject's columns read as one block.
  const shade = (j: number) => (j % 2 === 0 ? "bg-muted/50" : "");
  const sub = [
    ...b.components.map((c) => ({ key: c.code, label: c.code, title: `${c.name} (out of ${c.max})`, strong: false })),
    { key: "tot", label: "Tot", title: "Total (out of 100)", strong: true },
    { key: "gr", label: "Gr", title: "Grade", strong: true },
  ];

  return (
    <>
      <PageHeader
        title="Broadsheets"
        description={`${b.arm.label}${b.arm.stream ? ` (${b.arm.stream})` : ""} · ${b.term.label} · ${b.students.length} students`}
        actions={
          <>
            {arms.length > 1 && (
              <FilterSelect
                param="arm"
                value={arm.id}
                allLabel={b.arm.label}
                options={arms.map((a) => ({ id: a.id, label: `${a.class.name}${a.name}` }))}
                className="h-9 w-32"
              />
            )}
            {b.subjects.length > 0 && (
              <Button variant="outline" size="sm" asChild>
                <a href={`/api/broadsheets/${arm.id}/${term.id}`} download>
                  <Download /> PDF
                </a>
              </Button>
            )}
          </>
        }
      />

      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <span
          className={cn(
            "rounded-full px-2.5 py-0.5 text-xs font-medium",
            b.final
              ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-200"
              : "bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200",
          )}
        >
          {b.final ? "Final: every subject is published" : "Provisional: not every subject is published"}
        </span>
        {b.classAverage && (
          <span className="text-muted-foreground">
            Class average <span className="font-medium tabular-nums text-foreground">{b.classAverage}</span>
          </span>
        )}
        {b.partial && (
          <span className="text-muted-foreground">
            Showing your department&apos;s subjects only, so overall totals, averages and positions are left out.
          </span>
        )}
      </div>

      {b.subjects.length === 0 ? (
        <EmptyState icon={Table2} title="No result sheets yet" description="Nothing has been entered for this class and term." />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="border-collapse text-xs tabular-nums">
            <thead>
              <tr className="border-b">
                <th rowSpan={2} scope="col" className="sticky left-0 z-10 min-w-32 bg-card px-3 py-2 sm:min-w-44 text-left align-bottom text-sm font-medium">
                  Student
                </th>
                {b.subjects.map((s, j) => (
                  <th key={s.id} colSpan={n + 2} scope="colgroup" className={cn("border-l px-2 py-1.5 text-center font-medium", shade(j))}>
                    <span className="block whitespace-nowrap">{s.name}</span>
                    <StatusBadge status={s.status} className="mt-1 px-1.5 py-0 text-[10px]" />
                  </th>
                ))}
                {overall && (
                  <th colSpan={pos ? 4 : 3} scope="colgroup" className="border-l px-2 py-1.5 text-center text-sm font-medium">
                    Overall
                  </th>
                )}
              </tr>
              <tr className="border-b">
                {b.subjects.map((s, j) =>
                  sub.map((c, k) => (
                    <th
                      key={`${s.id}-${c.key}`}
                      scope="col"
                      title={c.title}
                      className={cn("px-1.5 py-1 text-center", k === 0 && "border-l", shade(j), c.strong ? "font-medium" : "font-normal text-muted-foreground")}
                    >
                      {c.label}
                    </th>
                  )),
                )}
                {overall && (
                  <>
                    <th scope="col" className="border-l px-2 py-1 text-center font-medium">
                      Total
                    </th>
                    <th scope="col" className="px-2 py-1 text-center font-medium">
                      Avg
                    </th>
                    {pos && (
                      <th scope="col" className="px-2 py-1 text-center font-medium">
                        Pos.
                      </th>
                    )}
                    <th scope="col" title="Subjects passed of subjects graded" className="px-2 py-1 text-center font-medium">
                      Passed
                    </th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {b.students.map((st) => (
                <tr key={st.id} className="border-b last:border-0">
                  <th scope="row" className="sticky left-0 z-10 bg-card px-3 py-1.5 text-left font-normal">
                    <span className="block max-w-32 truncate text-sm font-medium sm:max-w-52">{st.name}</span>
                    <span className="font-mono text-[11px] text-muted-foreground">{st.admissionNo}</span>
                  </th>
                  {st.cells.map((cell, j) => (
                    <SubjectCells key={b.subjects[j].id} cell={cell} n={n} shadeClass={shade(j)} />
                  ))}
                  {overall && (
                    <>
                      <td className="border-l px-2 py-1.5 text-center font-semibold">{st.total}</td>
                      <td className="px-2 py-1.5 text-center font-semibold">{st.average ?? "—"}</td>
                      {pos && <td className="px-2 py-1.5 text-center">{st.position ? ordinal(st.position) : "—"}</td>}
                      <td className="px-2 py-1.5 text-center">
                        {st.passed}/{st.graded}
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2">
              {FOOTER.map(([label, key]) => (
                <tr key={key} className="border-b last:border-0">
                  <th scope="row" className="sticky left-0 z-10 bg-card px-3 py-1.5 text-left text-xs font-medium text-muted-foreground">
                    {label}
                  </th>
                  {b.subjects.map((s, j) => (
                    <td key={s.id} colSpan={n + 2} className={cn("border-l px-2 py-1.5 text-center font-medium", shade(j))}>
                      {s[key] ?? "—"}
                    </td>
                  ))}
                  {overall && (
                    <td colSpan={pos ? 4 : 3} className="border-l px-2 py-1.5 text-center font-medium">
                      {key === "average" ? (b.classAverage ?? "—") : ""}
                    </td>
                  )}
                </tr>
              ))}
            </tfoot>
          </table>
        </div>
      )}
      <p className="mt-3 text-xs text-muted-foreground">
        Totals in italics are incomplete (a score is still missing): they get no grade and don&apos;t count towards the average or
        position. Grades in red are below the pass mark.
      </p>
    </>
  );
}

function SubjectCells({ cell, n, shadeClass }: { cell: BroadsheetCell | null; n: number; shadeClass: string }) {
  if (!cell)
    return (
      <td colSpan={n + 2} className={cn("border-l px-2 py-1.5 text-center text-muted-foreground", shadeClass)}>
        —
      </td>
    );
  return (
    <>
      {cell.scores.map((v, k) => (
        <td key={k} className={cn("px-1.5 py-1.5 text-center", k === 0 && "border-l", shadeClass, (v === "ABS" || v === "—") && "text-muted-foreground")}>
          {v}
        </td>
      ))}
      <td className={cn("px-1.5 py-1.5 text-center font-semibold", shadeClass, !cell.complete && "font-normal italic text-muted-foreground")}>
        {cell.total ?? "—"}
      </td>
      <td className={cn("px-1.5 py-1.5 text-center font-semibold", shadeClass, cell.grade && !cell.isPass && "text-red-700 dark:text-red-400")}>
        {cell.grade ?? "—"}
      </td>
    </>
  );
}
