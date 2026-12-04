import "server-only";
import { cache } from "react";
import type { NotificationItem } from "@/components/shell/notifications-bell";
import { db } from "./db";
import { formatDateTime } from "./format";
import { ROLE_LABELS, type UserContext } from "./permissions";
import { listTerms, TERM_LABELS } from "./terms";

/** Everything the top bar needs, for staff and portal layouts alike. */
export const loadShell = cache(async (user: UserContext) => {
  const [school, terms, recent, unread] = await Promise.all([
    db.school.findUniqueOrThrow({ where: { id: user.schoolId } }),
    listTerms(user.schoolId),
    db.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 8 }),
    db.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);
  const notifications: NotificationItem[] = recent.map((n) => ({
    id: n.id,
    title: n.title,
    body: n.body,
    link: n.link,
    createdAt: formatDateTime(n.createdAt),
    read: !!n.readAt,
  }));
  return {
    school: { name: school.name, shortName: school.shortName },
    terms: terms.map((t) => ({
      id: t.id,
      label: `${TERM_LABELS[t.name]} ${t.session.name}`,
      sessionName: t.session.name,
      isCurrent: t.isCurrent,
    })),
    notifications,
    unread,
    roleLabels: user.roles.map((r) => ROLE_LABELS[r]),
  };
});
