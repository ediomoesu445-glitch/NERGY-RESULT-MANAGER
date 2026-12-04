import "server-only";
import bcrypt from "bcryptjs";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { z } from "zod";
import { authConfig } from "./auth.config";
import { writeAudit } from "./audit";
import { isDemoMode } from "./config";
import { db } from "./db";
import { demoAccountEmail } from "./demo-accounts";

const passwordLogin = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(200),
});

let dummy: string | undefined;
const dummyHash = () => (dummy ??= bcrypt.hashSync("not-a-real-password", 10));

async function recordLogin(userId: string, schoolId: string, email: string, method: string) {
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } });
    await writeAudit(tx, {
      schoolId,
      actorId: userId,
      action: "auth.login",
      entityType: "User",
      entityId: userId,
      summary: `${email} signed in (${method})`,
    });
  });
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      id: "credentials",
      credentials: { email: {}, password: {} },
      async authorize(raw) {
        const parsed = passwordLogin.safeParse(raw);
        if (!parsed.success) return null;
        const user = await db.user.findUnique({ where: { email: parsed.data.email } });
        // Compare against a dummy hash when the user doesn't exist, so timing doesn't reveal it.
        const ok = await bcrypt.compare(parsed.data.password, user?.passwordHash ?? dummyHash());
        if (!user || !ok || !user.isActive) return null;
        await recordLogin(user.id, user.schoolId, user.email, "password");
        return { id: user.id, name: user.name, email: user.email };
      },
    }),
    // One-click demo sign-in. Refuses unless DEMO_MODE=true, and only for the fixed demo accounts.
    Credentials({
      id: "demo",
      credentials: { account: {} },
      async authorize(raw) {
        if (!isDemoMode()) return null;
        const email = demoAccountEmail(String(raw?.account ?? ""));
        if (!email) return null;
        const user = await db.user.findUnique({ where: { email } });
        if (!user || !user.isActive) return null;
        await recordLogin(user.id, user.schoolId, user.email, "demo account");
        return { id: user.id, name: user.name, email: user.email };
      },
    }),
  ],
});
