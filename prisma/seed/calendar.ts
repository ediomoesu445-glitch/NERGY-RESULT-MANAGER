// The 2025/2026 school calendar for the demo school.

export type TermPlan = {
  name: "FIRST" | "SECOND" | "THIRD";
  startsOn: string;
  endsOn: string;
  resultDeadline: string;
  nextTermBegins: string;
  nextTermEnds: string;
  /** Public holidays and mid-term breaks (no attendance). */
  closed: string[];
};

export const SESSION = { name: "2025/2026", startsOn: "2025-09-15", endsOn: "2026-07-24" };

export const TERMS: TermPlan[] = [
  {
    name: "FIRST",
    startsOn: "2025-09-15",
    endsOn: "2025-12-12",
    resultDeadline: "2025-12-05",
    nextTermBegins: "2026-01-12",
    nextTermEnds: "2026-04-02",
    closed: ["2025-10-01", "2025-10-30", "2025-10-31"],
  },
  {
    name: "SECOND",
    startsOn: "2026-01-12",
    endsOn: "2026-04-02",
    resultDeadline: "2026-03-27",
    nextTermBegins: "2026-04-27",
    nextTermEnds: "2026-07-24",
    closed: ["2026-02-19", "2026-02-20", "2026-03-20", "2026-03-23"],
  },
  {
    name: "THIRD",
    startsOn: "2026-04-27",
    endsOn: "2026-07-24",
    resultDeadline: "2026-07-17",
    nextTermBegins: "2026-09-14",
    nextTermEnds: "2026-12-11",
    closed: ["2026-05-01", "2026-05-27", "2026-05-28", "2026-06-04", "2026-06-05", "2026-06-12"],
  },
];

export const date = (iso: string) => new Date(`${iso}T00:00:00Z`);

/** Weekdays from start to end (inclusive, capped at `until`) that aren't closed days. */
export function schoolDays(term: TermPlan, until: string): Date[] {
  const days: Date[] = [];
  const end = term.endsOn < until ? term.endsOn : until;
  for (let d = date(term.startsOn); d <= date(end); d = new Date(d.getTime() + 86_400_000)) {
    const iso = d.toISOString().slice(0, 10);
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6 && !term.closed.includes(iso)) days.push(d);
  }
  return days;
}

/** A timestamp on a given day at a given hour (Africa/Lagos is UTC+1). */
export const at = (iso: string, hour: number, minute = 0) =>
  new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10), hour - 1, minute));
