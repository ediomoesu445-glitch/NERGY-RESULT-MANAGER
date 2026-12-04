"use server";

import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import { action, publicAction } from "@/lib/action";
import { signOut } from "@/lib/auth";
import { db } from "@/lib/db";
import { notFound } from "@/lib/errors";
import { TERM_COOKIE } from "@/lib/terms";

// Signing out needs no permission: a signed-out caller just lands on /login.
export const signOutAction = publicAction(z.object({}), async () => {
  await signOut({ redirectTo: "/login" });
});

export const setActiveTerm = action(
  { permission: "self.manage", input: z.object({ termId: z.string().min(1) }) },
  async ({ termId }, { user }) => {
    const term = await db.term.findFirst({ where: { id: termId, session: { schoolId: user.schoolId } } });
    if (!term) throw notFound("Term");
    (await cookies()).set(TERM_COOKIE, term.id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 90 });
    refresh();
  },
);

export const markNotificationsRead = action(
  { permission: "self.manage", input: z.object({ ids: z.array(z.string()).max(200).optional() }) },
  async ({ ids }, { user }) => {
    // Only ever the caller's own notifications.
    await db.notification.updateMany({
      where: { userId: user.id, readAt: null, ...(ids ? { id: { in: ids } } : {}) },
      data: { readAt: new Date() },
    });
    refresh();
  },
);
