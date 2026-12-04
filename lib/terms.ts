import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import type { TermName } from "@/generated/prisma/enums";
import { db } from "./db";

export const TERM_COOKIE = "nergy-term";

export const TERM_LABELS: Record<TermName, string> = {
  FIRST: "First Term",
  SECOND: "Second Term",
  THIRD: "Third Term",
};

export type ActiveTerm = {
  id: string;
  name: TermName;
  label: string;
  sessionId: string;
  sessionName: string;
  isCurrent: boolean;
  closedAt: Date | null;
  gradingSchemeId: string;
  nextTermBegins: Date | null;
  startsOn: Date;
  endsOn: Date;
};

/** The term the user is looking at: the switcher cookie if valid, else the school's current term. */
export const getActiveTerm = cache(async (schoolId: string): Promise<ActiveTerm | null> => {
  // Outside a request (scripts, tests) there are no cookies: use the current term.
  let chosen: string | undefined;
  try {
    chosen = (await cookies()).get(TERM_COOKIE)?.value;
  } catch {
    chosen = undefined;
  }
  const include = { session: true } as const;
  const term =
    (chosen
      ? await db.term.findFirst({ where: { id: chosen, session: { schoolId } }, include })
      : null) ??
    (await db.term.findFirst({ where: { isCurrent: true, session: { schoolId } }, include })) ??
    (await db.term.findFirst({ where: { session: { schoolId } }, include, orderBy: { startsOn: "desc" } }));
  if (!term) return null;
  return {
    id: term.id,
    name: term.name,
    label: `${TERM_LABELS[term.name]} ${term.session.name}`,
    sessionId: term.sessionId,
    sessionName: term.session.name,
    isCurrent: term.isCurrent,
    closedAt: term.closedAt,
    gradingSchemeId: term.gradingSchemeId,
    nextTermBegins: term.nextTermBegins,
    startsOn: term.startsOn,
    endsOn: term.endsOn,
  };
});

export const listTerms = cache(async (schoolId: string) =>
  db.term.findMany({
    where: { session: { schoolId } },
    include: { session: true },
    orderBy: { startsOn: "desc" },
  }),
);
