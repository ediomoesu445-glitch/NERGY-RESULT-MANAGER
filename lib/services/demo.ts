import "server-only";
import { writeAudit } from "../audit";
import { isDemoMode } from "../config";
import { db } from "../db";
import { restoreSnapshot } from "../demo-data";
import { AppError } from "../errors";

/**
 * Put the demo back to its freshly seeded state (Super Admin button or nightly cron).
 * Demo mode only. Restores in one transaction, then records who reset it.
 */
export async function resetDemoData(actor: { id: string; name: string } | null) {
  if (!isDemoMode()) throw new AppError("Resetting is only available in demo mode.");
  const started = Date.now();
  const counts = await db.$transaction((tx) => restoreSnapshot(tx), { timeout: 240_000, maxWait: 20_000 });
  const rows = Object.values(counts).reduce((a, b) => a + b, 0);
  const school = await db.school.findFirstOrThrow({ select: { id: true } });
  // The actor's user row was restored with everything else (ids are fixed in the seed).
  const actorExists = actor ? await db.user.count({ where: { id: actor.id } }) : 0;
  await db.$transaction((tx) =>
    writeAudit(tx, {
      schoolId: school.id,
      actorId: actorExists ? actor!.id : null,
      action: "demo.reset",
      entityType: "School",
      entityId: school.id,
      summary: `${actor ? actor.name : "The nightly job"} reset the demo data (${rows.toLocaleString("en-NG")} rows restored)`,
      after: { tables: Object.keys(counts).length, rows, seconds: Math.round((Date.now() - started) / 100) / 10 },
    }),
  );
  return { rows, seconds: Math.round((Date.now() - started) / 100) / 10 };
}
