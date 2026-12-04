import "server-only";
import { writeAudit } from "../audit";
import type { Tx } from "../db";
import { AppError, forbidden, notFound } from "../errors";
import { scanAndStoreFlags } from "../flag-scan";
import { can, type UserContext } from "../permissions";
import { loadSheet, resourceFor, sheetLabel, sheetTeacher } from "./sheets";

/** Re-run the anomaly rules for a sheet (teacher "Check sheet", reviewer refresh). */
export async function rescanSheet(tx: Tx, user: UserContext, sheetId: string) {
  const s = await loadSheet(tx, sheetId, user.schoolId);
  const t = await sheetTeacher(tx, s);
  if (!can(user, "results.view", resourceFor(s, t?.id ?? null))) throw forbidden();
  return scanAndStoreFlags(tx, s.id);
}

/**
 * A reviewer settles a flag: confirm (it's a real problem, usually followed by returning
 * the sheet) or dismiss (checked, nothing wrong; a note is required).
 */
export async function reviewFlag(
  tx: Tx,
  user: UserContext,
  input: { flagId: string; decision: "confirm" | "dismiss"; note?: string | null },
) {
  const flag = await tx.flag.findFirst({
    where: { id: input.flagId, kind: "ANOMALY", term: { session: { schoolId: user.schoolId } } },
  });
  if (!flag?.resultSheetId) throw notFound("Flag");
  const s = await loadSheet(tx, flag.resultSheetId, user.schoolId);
  const t = await sheetTeacher(tx, s);
  const resource = resourceFor(s, t?.id ?? null);
  const reviewer = can(user, "results.review", resource) || can(user, "results.approve", resource);
  if (!reviewer || (t && t.userId === user.id)) throw forbidden("Only a reviewer who doesn't teach this sheet can settle its flags.");
  if (flag.status !== "OPEN") throw new AppError("This flag has already been settled.");
  const note = input.note?.trim() || null;
  if (input.decision === "dismiss" && (!note || note.length < 5)) {
    throw new AppError("Add a short note saying why this is fine (at least 5 characters).");
  }
  await tx.flag.update({
    where: { id: flag.id },
    data: { status: input.decision === "confirm" ? "ACKNOWLEDGED" : "DISMISSED", reviewedById: user.id, reviewedAt: new Date(), reviewNote: note },
  });
  await writeAudit(tx, {
    schoolId: user.schoolId,
    actorId: user.id,
    action: input.decision === "confirm" ? "flag.confirm" : "flag.dismiss",
    entityType: "Flag",
    entityId: flag.id,
    studentId: flag.studentId,
    summary: `${user.name} ${input.decision === "confirm" ? "confirmed" : "dismissed"} "${flag.title}" on ${sheetLabel(s)}${note ? `: "${note}"` : ""}`,
    reason: note,
  });
}
