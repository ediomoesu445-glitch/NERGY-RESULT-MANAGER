// Auth.js endpoints (sign-in, sign-out, session). Public by design: this is how users
// authenticate. Excluded from the route-wrapper test in tests/wrappers.test.ts.
import { handlers } from "@/lib/auth";

export const { GET, POST } = handlers;
