import { isDemoMode } from "./config";
import { DEMO_ACCOUNTS } from "./demo-accounts";
import { AppError } from "./errors";

// Demo-mode guard rails (DEMO_MODE=true). The public demo resets nightly, but some
// changes would spoil it for every other visitor until then: renaming the school, or
// taking classes away from the one-click demo accounts. Those are refused here.

const DEMO_EMAILS = new Set<string>(DEMO_ACCOUNTS.map((a) => a.email));

/** Refuse an action outright in demo mode. */
export function blockInDemo(what: string) {
  if (isDemoMode()) throw new AppError(`${what} is turned off in the demo, so every visitor sees the same school.`);
}

/** Refuse a change that would take an assignment or headship away from a demo account. */
export function protectDemoAccounts(losingEmails: (string | null | undefined)[]) {
  if (isDemoMode() && losingEmails.some((e) => e && DEMO_EMAILS.has(e))) {
    throw new AppError("That would take work away from a demo account, so it's turned off in the demo. Try another teacher or class.");
  }
}
