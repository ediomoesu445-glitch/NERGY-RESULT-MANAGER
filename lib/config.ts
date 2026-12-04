/** True when the one-click demo accounts are enabled. */
export function isDemoMode() {
  return process.env.DEMO_MODE === "true";
}

/**
 * The date the app treats as "today". In the demo this is pinned (DEMO_TODAY) so the
 * seeded term is always mid-processing, whatever the real date is.
 */
export function today(): Date {
  const pinned = process.env.DEMO_TODAY;
  if (pinned && /^\d{4}-\d{2}-\d{2}$/.test(pinned)) return new Date(`${pinned}T12:00:00Z`);
  return new Date();
}
