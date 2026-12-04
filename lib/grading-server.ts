import "server-only";
import { db } from "./db";

/** A scheme is frozen once any term using it has a PUBLISHED or LOCKED sheet. */
export async function schemeIsFrozen(schemeId: string) {
  const published = await db.resultSheet.count({
    where: { term: { gradingSchemeId: schemeId }, status: { in: ["PUBLISHED", "LOCKED"] } },
  });
  return published > 0;
}
