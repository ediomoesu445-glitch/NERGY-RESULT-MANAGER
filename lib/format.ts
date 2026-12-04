// Display helpers shared by server and client components.

export function initials(name: string) {
  const parts = name
    .replace(/^(Mr|Mrs|Ms|Dr|Alhaji|Hajiya|Prof)\.?\s+/i, "")
    .split(/\s+/)
    .filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

const LAGOS = "Africa/Lagos";

export function formatDate(d: Date | string | null | undefined, opts: Intl.DateTimeFormatOptions = {}) {
  if (!d) return "—";
  return new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", year: "numeric", timeZone: LAGOS, ...opts }).format(
    new Date(d),
  );
}

export function formatDateTime(d: Date | string | null | undefined) {
  if (!d) return "—";
  return new Intl.DateTimeFormat("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: LAGOS,
  }).format(new Date(d));
}

/** Calendar date stored as @db.Date (UTC midnight): format without shifting the day. */
export function formatDay(d: Date | string | null | undefined, opts: Intl.DateTimeFormatOptions = {}) {
  if (!d) return "—";
  return new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC", ...opts }).format(
    new Date(d),
  );
}

export const fullName = (p: { firstName: string; middleName?: string | null; lastName: string }) =>
  [p.firstName, p.middleName, p.lastName].filter(Boolean).join(" ");

export const armLabel = (arm: { name: string; class: { name: string } }) => `${arm.class.name}${arm.name}`;

export function percent(part: number, whole: number, digits = 1) {
  if (!whole) return "—";
  return `${((part / whole) * 100).toFixed(digits)}%`;
}
