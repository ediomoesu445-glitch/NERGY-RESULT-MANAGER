import "server-only";
import { headers } from "next/headers";
import type { Tx } from "./db";
import { db } from "./db";
import { AppError } from "./errors";

// Fixed-window rate limits stored in Postgres, so they hold across serverless
// instances (decision H3). One atomic upsert per check.

export const LIMITS = {
  /** Password sign-in attempts per email + IP. */
  login: { max: 10, windowSeconds: 15 * 60 },
  /** One-click demo sign-ins per IP. */
  demoLogin: { max: 30, windowSeconds: 15 * 60 },
  /** AI feature requests per user (comments, summaries, Ask NERGY). */
  ai: { max: 30, windowSeconds: 60 * 60 },
} as const;

export type LimitName = keyof typeof LIMITS;

type Client = Pick<Tx, "$queryRaw" | "rateLimit">;

/**
 * Count one hit for `id` under `name`. Returns whether it's allowed and when the
 * window resets. `now` is injectable for tests.
 */
export async function hit(name: LimitName, id: string, client: Client = db, now = new Date()) {
  const { max, windowSeconds } = LIMITS[name];
  const window = Math.floor(now.getTime() / 1000 / windowSeconds);
  const resetAt = new Date((window + 1) * windowSeconds * 1000);
  const key = `${name}:${id}:${window}`;
  const rows = await client.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimit" ("key", "count", "expiresAt") VALUES (${key}, 1, ${resetAt})
    ON CONFLICT ("key") DO UPDATE SET "count" = "RateLimit"."count" + 1
    RETURNING "count"`;
  const count = rows[0]?.count ?? 1;
  // Opportunistic clean-up of expired windows (about 1 call in 50).
  if (Math.random() < 0.02) await client.rateLimit.deleteMany({ where: { expiresAt: { lt: now } } });
  return { allowed: count <= max, count, remaining: Math.max(0, max - count), resetAt };
}

/** Throws a friendly error when over the limit. */
export async function enforce(name: LimitName, id: string) {
  const r = await hit(name, id);
  if (!r.allowed) {
    const minutes = Math.max(1, Math.ceil((r.resetAt.getTime() - Date.now()) / 60_000));
    throw new AppError(`Too many requests. Please wait about ${minutes} minute${minutes === 1 ? "" : "s"} and try again.`);
  }
  return r;
}

/** Best-effort client IP (Vercel sets x-forwarded-for). */
export async function clientIp() {
  try {
    const h = await headers();
    return (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "unknown").trim();
  } catch {
    return "unknown";
  }
}
