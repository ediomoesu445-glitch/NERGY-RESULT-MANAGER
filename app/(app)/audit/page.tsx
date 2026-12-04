import { ScrollText } from "lucide-react";
import type { Metadata } from "next";
import { EmptyState } from "@/components/empty-state";
import { NoAccess } from "@/components/no-access";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import type { Prisma } from "@/generated/prisma/client";
import { requireUser } from "@/lib/current-user";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { can } from "@/lib/permissions";
import { DirectoryFilters, FilterSelect, Pager } from "../students/directory-controls";
import { DateRange } from "./audit-client";

export const metadata: Metadata = { title: "Audit log" };

const PAGE_SIZE = 50;

const CATEGORIES = [
  { id: "score", label: "Score changes", prefixes: ["score."] },
  { id: "correction", label: "Corrections", prefixes: ["correction.", "score.correct"] },
  { id: "sheet", label: "Approvals", prefixes: ["sheet.", "term.close"] },
  { id: "comment", label: "Comments", prefixes: ["comment."] },
  { id: "setup", label: "Setup & settings", prefixes: ["term.", "session.", "arm.", "subject.", "department.", "assignment.", "grading.", "settings."] },
  { id: "auth", label: "Sign-ins", prefixes: ["auth."] },
];

const TONE: Record<string, string> = {
  rejected: "bg-destructive/10 text-destructive",
  correct: "bg-violet-100 text-violet-900 dark:bg-violet-500/15 dark:text-violet-200",
  transition: "bg-sky-100 text-sky-900 dark:bg-sky-500/15 dark:text-sky-200",
};

export default async function AuditPage(props: PageProps<"/audit">) {
  const user = await requireUser();
  if (!can(user, "audit.read")) return <NoAccess what="the audit log" />;
  const sp = await props.searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const cat = CATEGORIES.find((c) => c.id === sp.type);
  const actorId = typeof sp.user === "string" ? sp.user : "";
  const from = typeof sp.from === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.from) ? sp.from : "";
  const to = typeof sp.to === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.to) ? sp.to : "";
  const page = Math.max(1, Number(sp.page) || 1);

  const where: Prisma.AuditLogWhereInput = {
    schoolId: user.schoolId,
    ...(q ? { OR: [{ summary: { contains: q, mode: "insensitive" } }, { reason: { contains: q, mode: "insensitive" } }] } : {}),
    ...(cat ? { AND: [{ OR: cat.prefixes.map((p) => ({ action: { startsWith: p } })) }] } : {}),
    ...(actorId ? { actorId } : {}),
    ...(from || to
      ? { createdAt: { ...(from ? { gte: new Date(`${from}T00:00:00+01:00`) } : {}), ...(to ? { lte: new Date(`${to}T23:59:59+01:00`) } : {}) } }
      : {}),
  };

  const [total, rows, staff] = await Promise.all([
    db.auditLog.count({ where }),
    db.auditLog.findMany({ where, include: { actor: true }, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    db.user.findMany({
      where: { schoolId: user.schoolId, roles: { some: { role: { key: { notIn: ["STUDENT", "PARENT"] } } } } },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);

  return (
    <>
      <PageHeader
        title="Audit log"
        description="Every score change, approval, correction and setting change, with who did it and when. Entries can't be edited or deleted."
      />
      <DirectoryFilters
        q={q}
        placeholder="Search the log, e.g. an admission number or subject"
        extra={
          <>
            <FilterSelect param="type" value={cat?.id ?? ""} allLabel="All actions" options={CATEGORIES.map((c) => ({ id: c.id, label: c.label }))} className="h-9 flex-1 sm:w-40" />
            <FilterSelect param="user" value={actorId} allLabel="Anyone" options={staff.map((s) => ({ id: s.id, label: s.name }))} className="h-9 flex-1 sm:w-44" />
          </>
        }
      />
      <DateRange from={from} to={to} />

      {rows.length === 0 ? (
        <EmptyState icon={ScrollText} title="No entries match" description="Try a wider date range or a different filter." />
      ) : (
        <>
          <Card className="divide-y py-0">
            {rows.map((r) => {
              const kind = r.action.split(".")[1] ?? "";
              return (
                <details key={r.id} className="group px-4 py-3 [&_summary::-webkit-details-marker]:hidden">
                  <summary className="flex cursor-pointer list-none flex-col gap-1 sm:flex-row sm:items-start sm:gap-4">
                    <span className="w-40 shrink-0 text-xs tabular-nums text-muted-foreground sm:pt-0.5">{formatDateTime(r.createdAt)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm">{r.summary}</span>
                      {r.reason && <span className="mt-0.5 block text-xs text-muted-foreground">Reason: {r.reason}</span>}
                    </span>
                    <Badge variant="secondary" className={`shrink-0 self-start font-mono text-[11px] ${TONE[kind] ?? ""}`}>
                      {r.action}
                    </Badge>
                  </summary>
                  <div className="mt-3 grid gap-3 text-xs sm:ml-44 sm:grid-cols-2">
                    <Detail label="User" value={r.actor?.name ?? "System"} />
                    <Detail label="Record" value={`${r.entityType} · ${r.entityId}`} />
                    {r.before !== null && <Json label="Before" value={r.before} />}
                    {r.after !== null && <Json label="After" value={r.after} />}
                  </div>
                </details>
              );
            })}
          </Card>
          <Pager page={page} pages={Math.max(1, Math.ceil(total / PAGE_SIZE))} total={total} pageSize={PAGE_SIZE} />
        </>
      )}
    </>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-muted-foreground">{label}</p>
      <p className="break-all font-medium">{value}</p>
    </div>
  );
}

function Json({ label, value }: { label: string; value: Prisma.JsonValue }) {
  return (
    <div>
      <p className="text-muted-foreground">{label}</p>
      <pre className="mt-1 overflow-x-auto rounded-md bg-muted p-2 font-mono text-[11px]">{JSON.stringify(value, null, 2)}</pre>
    </div>
  );
}
