// Runs the anomaly rules (lib/anomalies.ts) against one result sheet and stores the
// findings as Flag rows. Deliberately free of "server-only" so the seed can run the
// same scan; callers pass the database client (or transaction) to use.

import { Decimal } from "decimal.js";
import type { Prisma } from "@/generated/prisma/client";
import type { Tx } from "./db";
import { findingKey, scanSheet, type Finding } from "./anomalies";
import { studentTotal } from "./results";

type Client = Pick<Tx, "resultSheet" | "enrollment" | "score" | "auditLog" | "flag" | "term">;

export async function scanAndStoreFlags(tx: Client, sheetId: string, opts: { checkMissing?: boolean } = {}) {
  const sheet = await tx.resultSheet.findUniqueOrThrow({
    where: { id: sheetId },
    include: { term: { include: { gradingScheme: { include: { components: { orderBy: { order: "asc" } } } } } } },
  });
  if (sheet.status === "LOCKED") return [];
  const components = sheet.term.gradingScheme.components.map((c) => ({ ...c, maxScore: c.maxScore.toString() }));

  const enrolled = await tx.enrollment.findMany({
    where: { classArmId: sheet.classArmId, sessionId: sheet.term.sessionId, student: { isActive: true } },
    include: { student: true },
    orderBy: [{ student: { lastName: "asc" } }, { student: { firstName: "asc" } }],
  });
  const scores = await tx.score.findMany({ where: { resultSheetId: sheet.id } });
  const label = (s: { firstName: string; lastName: string; admissionNo: string }) => `${s.firstName} ${s.lastName} (${s.admissionNo})`;
  const students = enrolled.map((e) => ({
    studentId: e.studentId,
    label: label(e.student),
    cells: scores
      .filter((x) => x.studentId === e.studentId)
      .map((x) => ({ componentId: x.componentId, value: x.value?.toString() ?? null, isAbsent: x.isAbsent })),
  }));

  // History: the same subject in earlier terms of this session.
  const earlier = await tx.term.findMany({
    where: { sessionId: sheet.term.sessionId, startsOn: { lt: sheet.term.startsOn } },
    include: { gradingScheme: { include: { components: true } } },
    orderBy: { startsOn: "asc" },
  });
  const pastScores = earlier.length
    ? await tx.score.findMany({
        where: {
          studentId: { in: enrolled.map((e) => e.studentId) },
          resultSheet: { subjectId: sheet.subjectId, termId: { in: earlier.map((t) => t.id) } },
        },
        include: { resultSheet: { select: { termId: true } } },
      })
    : [];
  const history: Record<string, Decimal.Value[]> = {};
  for (const e of enrolled) {
    for (const t of earlier) {
      const cells = pastScores
        .filter((x) => x.studentId === e.studentId && x.resultSheet.termId === t.id)
        .map((x) => ({ componentId: x.componentId, value: x.value?.toString() ?? null, isAbsent: x.isAbsent }));
      const tot = studentTotal(cells, t.gradingScheme.components.map((c) => ({ ...c, maxScore: c.maxScore.toString() })));
      if (tot.total) (history[e.studentId] ??= []).push(tot.total.toString());
    }
  }

  // Entries refused at save time for this sheet (e.g. the 105).
  const rejectedRows = await tx.auditLog.findMany({ where: { action: "score.rejected", entityId: sheet.id }, orderBy: { createdAt: "asc" } });
  const nameOf = new Map(enrolled.map((e) => [e.studentId, label(e.student)]));
  const rejected = rejectedRows.map((r) => {
    const a = (r.after ?? {}) as Record<string, string>;
    return { studentId: r.studentId, label: (r.studentId && nameOf.get(r.studentId)) || "a student", component: a.component ?? "?", value: a.value ?? "?", max: a.max ?? "?" };
  });

  // Same subject in the school's other arms this term.
  const others = await tx.resultSheet.findMany({
    where: { termId: sheet.termId, subjectId: sheet.subjectId, id: { not: sheet.id } },
    include: { scores: true },
  });
  const otherArmAverages = others
    .map((o) => {
      const byStudent = new Map<string, { componentId: string; value: string | null; isAbsent: boolean }[]>();
      for (const x of o.scores) byStudent.set(x.studentId, [...(byStudent.get(x.studentId) ?? []), { componentId: x.componentId, value: x.value?.toString() ?? null, isAbsent: x.isAbsent }]);
      const totals = [...byStudent.values()].map((c) => studentTotal(c, components).total).filter((t): t is Decimal => !!t);
      return totals.length ? totals.reduce((a, t) => a.plus(t), new Decimal(0)).div(totals.length) : null;
    })
    .filter((v): v is Decimal => !!v)
    .map((v) => v.toString());

  const findings = scanSheet({
    components,
    students,
    history,
    rejected,
    otherArmAverages,
    checkMissing: opts.checkMissing ?? sheet.status !== "DRAFT",
  });
  return storeFindings(tx, sheet, findings);
}

async function storeFindings(tx: Client, sheet: { id: string; termId: string }, findings: Finding[]) {
  const existing = await tx.flag.findMany({ where: { resultSheetId: sheet.id, kind: "ANOMALY" } });
  const seen = new Set<string>();
  for (const f of findings) {
    const key = findingKey(f);
    seen.add(key);
    const match = existing.find((e) => findingKey({ ruleCode: e.ruleCode as Finding["ruleCode"], studentId: e.studentId }) === key);
    const data = {
      severity: f.severity,
      title: f.title,
      suggestion: f.detail,
      evidence: f.evidence as Prisma.InputJsonValue,
    };
    if (!match) {
      await tx.flag.create({
        data: { kind: "ANOMALY", ruleCode: f.ruleCode, termId: sheet.termId, resultSheetId: sheet.id, studentId: f.studentId, ...data },
      });
    } else if (match.status === "OPEN" || match.status === "RESOLVED") {
      // Still present: refresh the evidence and reopen if it had cleared.
      await tx.flag.update({ where: { id: match.id }, data: { ...data, status: "OPEN" } });
    }
    // ACKNOWLEDGED (confirmed) or DISMISSED by a reviewer: keep their decision.
  }
  // Open flags whose cause has gone (e.g. the score was fixed) resolve themselves.
  const gone = existing.filter((e) => e.status === "OPEN" && !seen.has(findingKey({ ruleCode: e.ruleCode as Finding["ruleCode"], studentId: e.studentId })));
  if (gone.length) await tx.flag.updateMany({ where: { id: { in: gone.map((g) => g.id) } }, data: { status: "RESOLVED" } });
  return tx.flag.findMany({ where: { resultSheetId: sheet.id, kind: "ANOMALY", status: "OPEN" }, orderBy: [{ severity: "desc" }, { createdAt: "asc" }] });
}
