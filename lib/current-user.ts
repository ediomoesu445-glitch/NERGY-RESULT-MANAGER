import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "./auth";
import { db } from "./db";
import type { UserContext } from "./permissions";
import { getActiveTerm } from "./terms";
import { loadUserContext } from "./user-context";

/**
 * The signed-in user with roles and scope, loaded from the database on every request
 * (so a role or assignment change applies at once). null when signed out or deactivated.
 */
export const getCurrentUser = cache(async (): Promise<UserContext | null> => {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;
  const base = await db.user.findUnique({ where: { id }, select: { schoolId: true } });
  if (!base) return null;
  const term = await getActiveTerm(base.schoolId);
  return loadUserContext(id, term?.sessionId ?? null);
});

/** For pages: the signed-in user, or a redirect to the login page. */
export async function requireUser(): Promise<UserContext> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}
