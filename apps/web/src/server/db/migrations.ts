import { z } from "zod";

// Which migrations a database has applied (plan T-050, T-052). Drizzle's migrator records each applied file in
// `drizzle.__drizzle_migrations` with `created_at` = the journal entry's `when` (apps/web/drizzle/meta/_journal.json),
// and on the next run applies every journal entry newer than the newest recorded one. No Node APIs here: the deep
// health check (Worker) uses the query, and `npm run db:status -w web` (migration-status.ts, which reads the
// journal from disk) uses the rest.

export const journalSchema = z.object({
  entries: z.array(z.object({ idx: z.number().int(), when: z.number().int(), tag: z.string().min(1) })),
});

export type MigrationEntry = z.infer<typeof journalSchema>["entries"][number];

/** The journal entries a database whose newest applied migration has `created_at = lastApplied` has not applied. */
export function pendingMigrations(lastApplied: number | null, entries: readonly MigrationEntry[]): MigrationEntry[] {
  return entries.filter((e) => lastApplied === null || e.when > lastApplied).sort((a, b) => a.when - b.when);
}

/** The journal entry with `when = lastApplied`, or null (nothing applied, or a migration this code doesn't know). */
export function appliedEntry(lastApplied: number | null, entries: readonly MigrationEntry[]): MigrationEntry | null {
  return lastApplied === null ? null : (entries.find((e) => e.when === lastApplied) ?? null);
}

interface Queryable {
  query(sql: string): Promise<{ rows: Record<string, unknown>[] }>;
}

/** Postgres error codes meaning "drizzle has never run here": undefined_table, invalid_schema_name. */
const NEVER_MIGRATED = new Set(["42P01", "3F000"]);

export interface AppliedMigrations {
  /** `created_at` of the newest applied migration (its journal `when`); null when never migrated. */
  lastApplied: number | null;
  count: number;
}

/** What drizzle has applied. Other errors (no connection, permission denied) are thrown. */
export async function appliedMigrations(client: Queryable): Promise<AppliedMigrations> {
  try {
    const { rows } = await client.query(
      "select max(created_at) as last_applied, count(*) as applied from drizzle.__drizzle_migrations"
    );
    const last = rows[0]?.last_applied;
    return {
      lastApplied: last === undefined || last === null ? null : Number(last),
      count: Number(rows[0]?.applied ?? 0),
    };
  } catch (err) {
    const code = (err as { code?: unknown }).code;
    if (typeof code === "string" && NEVER_MIGRATED.has(code)) return { lastApplied: null, count: 0 };
    throw err;
  }
}
