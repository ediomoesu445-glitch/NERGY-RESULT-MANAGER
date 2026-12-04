// Demo snapshot: a copy of the freshly seeded data, kept in its own schema, so the demo
// can be reset in seconds instead of re-running the multi-minute seed. The seed saves
// it; "Reset demo data" and the nightly cron restore it. No "server-only": the seed uses
// this file too.

export const SNAPSHOT_SCHEMA = "demo_snapshot";

/** Never copied or cleared: migration history, and live rate-limit windows. */
const SKIP = new Set(["_prisma_migrations", "RateLimit"]);

type RawClient = {
  $executeRawUnsafe(query: string, ...values: unknown[]): Promise<number>;
  $queryRawUnsafe<T = unknown>(query: string, ...values: unknown[]): Promise<T>;
};

const q = (name: string) => `"${name.replace(/"/g, '""')}"`;

async function tablesIn(client: RawClient, schema: string) {
  const rows = await client.$queryRawUnsafe<{ tablename: string }[]>(`SELECT tablename FROM pg_tables WHERE schemaname = $1`, schema);
  return rows.map((r) => r.tablename).filter((t) => !SKIP.has(t));
}

type Column = { name: string; required: boolean };

/**
 * Columns of every table in both schemas, from one catalog query ("required" = NOT
 * NULL without a default). information_schema is far slower: one lookup per table
 * took about a third of a second on the local database.
 */
async function allColumns(client: RawClient) {
  const rows = await client.$queryRawUnsafe<{ schema: string; tbl: string; col: string; notnull: boolean; hasdef: boolean }[]>(
    `SELECT n.nspname AS schema, c.relname AS tbl, a.attname AS col, a.attnotnull AS notnull, a.atthasdef AS hasdef
     FROM pg_attribute a
     JOIN pg_class c ON c.oid = a.attrelid
     JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname IN ('public', $1) AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped
     ORDER BY a.attnum`,
    SNAPSHOT_SCHEMA,
  );
  const map = new Map<string, Column[]>();
  for (const r of rows) {
    const key = `${r.schema}.${r.tbl}`;
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push({ name: r.col, required: r.notnull && !r.hasdef });
  }
  return (schema: string, table: string) => map.get(`${schema}.${table}`) ?? [];
}

/** Tables ordered so every table comes after the tables its foreign keys point to. */
async function insertOrder(client: RawClient, tables: string[]) {
  const fks = await client.$queryRawUnsafe<{ child: string; parent: string }[]>(
    `SELECT cl.relname AS child, pl.relname AS parent
     FROM pg_constraint c
     JOIN pg_class cl ON cl.oid = c.conrelid
     JOIN pg_class pl ON pl.oid = c.confrelid
     WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace`,
  );
  const deps = new Map(tables.map((t) => [t, new Set<string>()]));
  for (const { child, parent } of fks) if (child !== parent && deps.has(child) && deps.has(parent)) deps.get(child)!.add(parent);
  const order: string[] = [];
  const placed = new Set<string>();
  while (order.length < tables.length) {
    const ready = tables.filter((t) => !placed.has(t) && [...deps.get(t)!].every((p) => placed.has(p)));
    if (!ready.length) throw new Error("Foreign keys form a cycle; the demo snapshot can't be restored in order.");
    for (const t of ready) {
      order.push(t);
      placed.add(t);
    }
  }
  return order;
}

/** Copy every public table into the snapshot schema, replacing any earlier snapshot. */
export async function saveSnapshot(client: RawClient) {
  const tables = await tablesIn(client, "public");
  await client.$executeRawUnsafe(`DROP SCHEMA IF EXISTS ${q(SNAPSHOT_SCHEMA)} CASCADE`);
  await client.$executeRawUnsafe(`CREATE SCHEMA ${q(SNAPSHOT_SCHEMA)}`);
  for (const t of tables) {
    await client.$executeRawUnsafe(`CREATE TABLE ${q(SNAPSHOT_SCHEMA)}.${q(t)} AS TABLE public.${q(t)}`);
  }
  return tables.length;
}

export async function hasSnapshot(client: RawClient) {
  return (await tablesIn(client, SNAPSHOT_SCHEMA)).length > 0;
}

/**
 * Replace the live data with the snapshot. Run inside one transaction so a failure
 * leaves the data as it was. TRUNCATE skips the audit log's row trigger by design; the
 * caller writes a "demo.reset" audit row afterwards.
 */
export async function restoreSnapshot(client: RawClient) {
  const live = await tablesIn(client, "public");
  const saved = new Set(await tablesIn(client, SNAPSHOT_SCHEMA));
  if (!saved.size) throw new Error("No demo snapshot yet. Run the seed once (npm run seed) to create it.");

  // Columns to copy per table. A column added after the snapshot is fine if it can be
  // left empty or has a default; otherwise the snapshot is stale and the seed must rerun.
  const columns = await allColumns(client);
  const plan = new Map<string, string[]>();
  for (const t of live) {
    const cols = columns("public", t);
    if (!saved.has(t)) {
      if (cols.some((c) => c.required)) throw new Error(`The demo snapshot has no "${t}" table. Re-run the seed to refresh it.`);
      continue;
    }
    const snap = new Set(columns(SNAPSHOT_SCHEMA, t).map((c) => c.name));
    const missing = cols.filter((c) => !snap.has(c.name) && c.required);
    if (missing.length) throw new Error(`The demo snapshot is out of date ("${t}" lacks ${missing[0].name}). Re-run the seed.`);
    plan.set(t, cols.map((c) => c.name).filter((c) => snap.has(c)));
  }

  // The snapshot is a consistent copy, so foreign-key checks during the copy only cost
  // time (about 5x on the local database). Skipping them needs a superuser; on managed
  // Postgres (Neon) that is refused, and the inserts run in dependency order instead.
  await client.$executeRawUnsafe(`SAVEPOINT demo_fk`);
  try {
    await client.$executeRawUnsafe(`SET LOCAL session_replication_role = replica`);
    await client.$executeRawUnsafe(`RELEASE SAVEPOINT demo_fk`);
  } catch {
    await client.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT demo_fk`);
  }

  await client.$executeRawUnsafe(`TRUNCATE TABLE ${live.map((t) => `public.${q(t)}`).join(", ")} RESTART IDENTITY CASCADE`);
  const counts: Record<string, number> = {};
  for (const t of await insertOrder(client, [...plan.keys()])) {
    const cols = plan.get(t)!.map(q).join(", ");
    counts[t] = await client.$executeRawUnsafe(`INSERT INTO public.${q(t)} (${cols}) SELECT ${cols} FROM ${q(SNAPSHOT_SCHEMA)}.${q(t)}`);
  }
  return counts;
}
