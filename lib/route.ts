import "server-only";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { getCurrentUser } from "./current-user";
import { AppError } from "./errors";
import { can, type Permission, type Resource } from "./permissions";
import { getActiveTerm } from "./terms";
import type { ActionContext } from "./action";

// Route handlers are built with `route()`: it loads the user and checks `can()` before
// the handler runs, mirroring lib/action.ts for server actions.

type RouteArgs<P> = { params: Promise<P> };

/** Every dynamic segment is a record id: letters, digits, "_" and "-" only. */
const paramValue = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);
const routeParams = z.record(z.string(), z.union([paramValue, z.array(paramValue)]));

export function route<P extends Record<string, string | string[]>>(
  config: {
    permission: Permission;
    resource?: (params: P, ctx: ActionContext) => Promise<Resource | undefined> | Resource | undefined;
  },
  handler: (req: Request, params: P, ctx: ActionContext) => Promise<Response>,
) {
  return async (req: Request, args: RouteArgs<P>): Promise<Response> => {
    try {
      const user = await getCurrentUser();
      if (!user) return Response.json({ error: "Not signed in" }, { status: 401 });
      const raw = await args.params;
      if (!routeParams.safeParse(raw).success) return Response.json({ error: "Bad request" }, { status: 400 });
      const params = raw;
      const ctx: ActionContext = { user, term: await getActiveTerm(user.schoolId) };
      const resource = config.resource ? await config.resource(params, ctx) : undefined;
      if (!can(user, config.permission, resource)) {
        return Response.json({ error: "Forbidden" }, { status: 403 });
      }
      return await handler(req, params, ctx);
    } catch (err) {
      unstable_rethrow(err);
      if (err instanceof AppError) {
        const status = err.code === "NOT_FOUND" ? 404 : err.code === "FORBIDDEN" ? 403 : 400;
        return Response.json({ error: err.message }, { status });
      }
      console.error("[route] unexpected error", err);
      return Response.json({ error: "Server error" }, { status: 500 });
    }
  };
}

/**
 * Scheduled jobs (Vercel Cron) have no user. They prove themselves with the
 * CRON_SECRET bearer token that Vercel sends; without a configured secret they never run.
 */
export function cronRoute(handler: (req: Request) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    const secret = process.env.CRON_SECRET;
    if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
      return Response.json({ error: "Not allowed" }, { status: 401 });
    }
    try {
      return await handler(req);
    } catch (err) {
      unstable_rethrow(err);
      if (err instanceof AppError) return Response.json({ error: err.message }, { status: 400 });
      console.error("[cron] unexpected error", err);
      return Response.json({ error: "Server error" }, { status: 500 });
    }
  };
}
