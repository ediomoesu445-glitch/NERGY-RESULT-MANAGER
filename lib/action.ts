import "server-only";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { getCurrentUser } from "./current-user";
import { AppError } from "./errors";
import { can, type Permission, type Resource, type UserContext } from "./permissions";
import { getActiveTerm, type ActiveTerm } from "./terms";

// Every server action is built with `action()` (or `publicAction()` for sign-in).
// The wrapper loads the user, validates input with zod and checks `can()` before the
// handler runs. tests/wrappers.test.ts fails if a "use server" export skips it.

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string[] | undefined> };

export type ActionContext = { user: UserContext; term: ActiveTerm | null };

type Config<S extends z.ZodType> = {
  permission: Permission;
  input: S;
  /** Resolve the resource being touched (arm, subject, student...) for scoped permissions. */
  resource?: (input: z.output<S>, ctx: ActionContext) => Promise<Resource | undefined> | Resource | undefined;
};

function failure(err: unknown): { ok: false; error: string } {
  unstable_rethrow(err); // let redirect() / notFound() through
  if (err instanceof AppError) return { ok: false, error: err.message };
  console.error("[action] unexpected error", err);
  return { ok: false, error: "Something went wrong. Please try again." };
}

export function action<S extends z.ZodType, T>(
  config: Config<S>,
  handler: (input: z.output<S>, ctx: ActionContext) => Promise<T>,
) {
  return async (raw: z.input<S>): Promise<ActionResult<T>> => {
    try {
      const user = await getCurrentUser();
      if (!user) return { ok: false, error: "Please sign in again." };
      const parsed = config.input.safeParse(raw);
      if (!parsed.success) {
        return {
          ok: false,
          error: "Please check the highlighted fields.",
          fieldErrors: z.flattenError(parsed.error).fieldErrors as Record<string, string[] | undefined>,
        };
      }
      const ctx: ActionContext = { user, term: await getActiveTerm(user.schoolId) };
      const resource = config.resource ? await config.resource(parsed.data, ctx) : undefined;
      if (!can(user, config.permission, resource)) {
        return { ok: false, error: "You don't have permission to do that." };
      }
      return { ok: true, data: await handler(parsed.data, ctx) };
    } catch (err) {
      return failure(err);
    }
  };
}

/** For the few actions that must work signed out (sign-in). Still validates input. */
export function publicAction<S extends z.ZodType, T>(
  input: S,
  handler: (input: z.output<S>) => Promise<T>,
) {
  return async (raw: z.input<S>): Promise<ActionResult<T>> => {
    const parsed = input.safeParse(raw);
    if (!parsed.success) return { ok: false, error: "Invalid input." };
    try {
      return { ok: true, data: await handler(parsed.data) };
    } catch (err) {
      return failure(err);
    }
  };
}
