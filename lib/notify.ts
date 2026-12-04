import "server-only";
import type { RoleKey } from "@/generated/prisma/enums";
import type { Tx } from "./db";

// In-app notifications only (CLAUDE.md: no SMS/email in the demo). Written in the
// same transaction as the event that causes them.

export type NotificationInput = { type: string; title: string; body: string; link?: string | null };

export async function notify(tx: Tx, userIds: string[], n: NotificationInput) {
  const ids = [...new Set(userIds)];
  if (!ids.length) return;
  await tx.notification.createMany({
    data: ids.map((userId) => ({ userId, type: n.type, title: n.title, body: n.body, link: n.link ?? null })),
  });
}

export async function usersWithRole(tx: Tx, schoolId: string, role: RoleKey) {
  const users = await tx.user.findMany({
    where: { schoolId, isActive: true, roles: { some: { role: { key: role } } } },
    select: { id: true },
  });
  return users.map((u) => u.id);
}
