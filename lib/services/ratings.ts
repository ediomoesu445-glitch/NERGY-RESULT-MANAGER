import "server-only";
import type { TraitRatingValue } from "@/generated/prisma/enums";
import { writeAudit } from "../audit";
import type { Tx } from "../db";
import { AppError, forbidden, notFound } from "../errors";
import { can, type UserContext } from "../permissions";
import { TERM_LABELS } from "../terms";
import { armTermReleased } from "./comments";

export const RATING_VALUES = ["A", "B", "C", "D", "E"] as const satisfies readonly TraitRatingValue[];

/** The key printed under the trait tables on the report card. */
export const RATING_KEY: Record<TraitRatingValue, string> = {
  A: "Maintains an excellent degree of observable trait",
  B: "Maintains a high level of observable trait",
  C: "Maintains an acceptable level of observable trait",
  D: "Shows minimal regard for observable trait",
  E: "Has no regard for observable trait",
};

/**
 * Save one student's affective and psychomotor ratings for a term. The arm's class
 * teacher only, and only until every sheet for the arm and term is published (the same
 * lock as class-teacher comments). `null` clears a rating. One audit row per save,
 * listing each changed trait with its old and new rating.
 */
export async function saveRatings(
  tx: Tx,
  user: UserContext,
  input: { termId: string; studentId: string; ratings: { traitId: string; rating: TraitRatingValue | null }[] },
) {
  const term = await tx.term.findFirst({ where: { id: input.termId, session: { schoolId: user.schoolId } }, include: { session: true } });
  if (!term) throw notFound("Term");
  const enrollment = await tx.enrollment.findFirst({
    where: { studentId: input.studentId, sessionId: term.sessionId, student: { schoolId: user.schoolId } },
    include: { student: true },
  });
  if (!enrollment) throw notFound("Student");
  if (!can(user, "ratings.classTeacher", { studentId: input.studentId, studentArmId: enrollment.classArmId })) throw forbidden();
  if (await armTermReleased(tx, enrollment.classArmId, term.id)) {
    throw new AppError("These results are published, so the ratings are locked.");
  }

  const traits = await tx.trait.findMany({ where: { schoolId: user.schoolId, id: { in: input.ratings.map((r) => r.traitId) } } });
  if (traits.length !== new Set(input.ratings.map((r) => r.traitId)).size) throw notFound("Trait");
  const existing = await tx.traitRating.findMany({ where: { studentId: input.studentId, termId: term.id } });

  const changes: { trait: string; before: string | null; after: string | null }[] = [];
  for (const r of input.ratings) {
    const old = existing.find((e) => e.traitId === r.traitId);
    if ((old?.rating ?? null) === r.rating) continue;
    const name = traits.find((t) => t.id === r.traitId)!.name;
    if (r.rating === null) await tx.traitRating.delete({ where: { id: old!.id } });
    else
      await tx.traitRating.upsert({
        where: { studentId_termId_traitId: { studentId: input.studentId, termId: term.id, traitId: r.traitId } },
        create: { studentId: input.studentId, termId: term.id, traitId: r.traitId, rating: r.rating, ratedById: user.id },
        update: { rating: r.rating, ratedById: user.id },
      });
    changes.push({ trait: name, before: old?.rating ?? null, after: r.rating });
  }
  if (!changes.length) return { changed: 0 };

  await writeAudit(tx, {
    schoolId: user.schoolId,
    actorId: user.id,
    action: "ratings.update",
    entityType: "Student",
    entityId: input.studentId,
    studentId: input.studentId,
    summary: `${user.name} updated ${changes.length} trait rating${changes.length === 1 ? "" : "s"} for ${enrollment.student.admissionNo} (${TERM_LABELS[term.name]} ${term.session.name})`,
    before: Object.fromEntries(changes.map((c) => [c.trait, c.before])),
    after: Object.fromEntries(changes.map((c) => [c.trait, c.after])),
  });
  return { changed: changes.length };
}
