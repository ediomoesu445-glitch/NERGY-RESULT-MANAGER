"use server";

import { AuthError } from "next-auth";
import { z } from "zod";
import { publicAction } from "@/lib/action";
import { signIn } from "@/lib/auth";
import { isDemoMode } from "@/lib/config";
import { DEMO_ACCOUNTS } from "@/lib/demo-accounts";
import { AppError } from "@/lib/errors";
import { clientIp, enforce } from "@/lib/rate-limit";

/** Only same-site relative paths, so ?next= can't send users elsewhere. */
function safeNext(next: string | undefined) {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/start";
}

export const loginWithPassword = publicAction(
  z.object({
    email: z.string().trim().min(1, "Enter your email").max(200),
    password: z.string().min(1, "Enter your password").max(200),
    next: z.string().max(500).optional(),
  }),
  async ({ email, password, next }) => {
    await enforce("login", `${email.toLowerCase()}:${await clientIp()}`);
    try {
      await signIn("credentials", { email, password, redirectTo: safeNext(next) });
    } catch (err) {
      if (err instanceof AuthError) throw new AppError("That email and password don't match an active account.");
      throw err;
    }
  },
);

const demoKeys = DEMO_ACCOUNTS.map((a) => a.key) as [string, ...string[]];

export const loginAsDemo = publicAction(z.object({ account: z.enum(demoKeys) }), async ({ account }) => {
  if (!isDemoMode()) throw new AppError("Demo accounts are switched off.");
  await enforce("demoLogin", await clientIp());
  try {
    await signIn("demo", { account, redirectTo: "/start" });
  } catch (err) {
    if (err instanceof AuthError) throw new AppError("That demo account isn't available. Has the database been seeded?");
    throw err;
  }
});
