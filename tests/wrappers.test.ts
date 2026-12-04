import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// Guard rail for CLAUDE.md rule 1: every server action and route handler checks
// permissions. Server actions must be built with action() (or publicAction() for
// sign-in/out); route handlers with route(). Anything else exported from a
// "use server" file would be a callable endpoint with no permission check.

const ROOT = join(__dirname, "..");
const SCAN = ["app", "lib", "components"];

/** Public by design, reviewed: Auth.js's own endpoints. */
const PUBLIC_ROUTES = new Set(["app/api/auth/[...nextauth]/route.ts"]);
/** Scheduled jobs: cronRoute() (CRON_SECRET bearer token) is allowed only under app/api/cron/. */
const isCron = (path: string) => path.startsWith("app/api/cron/");
/** publicAction() is allowed only in these files. */
const PUBLIC_ACTION_FILES = new Set(["app/(auth)/login/actions.ts", "app/actions/session.ts"]);

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(name) ? [p] : [];
  });
}

const files = SCAN.flatMap((d) => walk(join(ROOT, d))).map((p) => ({
  path: relative(ROOT, p).replace(/\\/g, "/"),
  src: readFileSync(p, "utf8"),
}));

const useServer = files.filter((f) => /^\s*["']use server["']/.test(f.src));
const routes = files.filter((f) => f.path.startsWith("app/") && f.path.endsWith("/route.ts"));

describe("server actions", () => {
  it("finds the action files", () => {
    expect(useServer.length).toBeGreaterThan(0);
  });

  it.each(useServer.map((f) => [f.path, f.src]))("%s exports only wrapped actions", (path, src) => {
    const exports = src.split("\n").filter((l) => /^export\s/.test(l));
    for (const line of exports) {
      const wrapped = /^export const \w+ = action\(/.test(line);
      const publicOk = /^export const \w+ = publicAction\(/.test(line) && PUBLIC_ACTION_FILES.has(path);
      expect(wrapped || publicOk, `${path}: "${line.trim()}" is not wrapped in action()`).toBe(true);
    }
  });
});

describe("route handlers", () => {
  it.each(routes.map((f) => [f.path, f.src]))("%s wraps every method in route()", (path, src) => {
    if (PUBLIC_ROUTES.has(path)) return;
    const methods = src.split("\n").filter((l) => /^export\s+(const|async function|function)\s+(GET|POST|PUT|PATCH|DELETE)\b/.test(l));
    expect(methods.length, `${path} exports no HTTP methods`).toBeGreaterThan(0);
    for (const line of methods) {
      const ok = /^export const (GET|POST|PUT|PATCH|DELETE) = route(<[^>]*>)?\(/.test(line) || (isCron(path) && /^export const GET = cronRoute\(/.test(line));
      expect(ok, `${path}: "${line.trim()}"`).toBe(true);
    }
  });
});
