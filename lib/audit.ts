import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { Tx } from "./db";

// Append-only audit trail (spec §15). This module deliberately exposes no update or
// delete, and the database rejects both with a trigger (see the init migration).
// Callers pass the transaction that makes the change, so the audit row commits with it.

export type AuditEntry = {
  schoolId: string;
  /** null for system actions (seed, scheduled jobs). */
  actorId: string | null;
  /** Dotted verb, e.g. score.update, score.rejected, sheet.transition, correction.approve. */
  action: string;
  entityType: string;
  entityId: string;
  studentId?: string | null;
  /** One plain sentence for the audit page, e.g. "Mrs Okafor changed CA1 for GMC/2023/0045 from 7 to 9". */
  summary: string;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
  reason?: string | null;
};

export async function writeAudit(tx: Pick<Tx, "auditLog">, entry: AuditEntry) {
  return tx.auditLog.create({
    data: {
      schoolId: entry.schoolId,
      actorId: entry.actorId,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      studentId: entry.studentId ?? null,
      summary: entry.summary,
      before: entry.before,
      after: entry.after,
      reason: entry.reason ?? null,
    },
  });
}

export async function writeAuditMany(tx: Pick<Tx, "auditLog">, entries: AuditEntry[]) {
  if (!entries.length) return;
  await tx.auditLog.createMany({
    data: entries.map((e) => ({
      schoolId: e.schoolId,
      actorId: e.actorId,
      action: e.action,
      entityType: e.entityType,
      entityId: e.entityId,
      studentId: e.studentId ?? null,
      summary: e.summary,
      before: e.before,
      after: e.after,
      reason: e.reason ?? null,
    })),
  });
}
