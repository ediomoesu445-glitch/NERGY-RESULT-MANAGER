import { cronRoute } from "@/lib/route";
import { resetDemoData } from "@/lib/services/demo";

// Nightly demo reset (vercel.json schedules it for 01:00 UTC, 02:00 in Lagos).
export const maxDuration = 300;

export const GET = cronRoute(async () => Response.json(await resetDemoData(null)));
