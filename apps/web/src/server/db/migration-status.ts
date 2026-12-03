import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Pool } from "pg";
import { assertDatabaseAllowed, readAppEnv } from "./config";
import { MIGRATIONS_DIR } from "./migrate";
import { appliedEntry, appliedMigrations, journalSchema, pendingMigrations, type MigrationEntry } from "./migrations";

// `npm run db:status -w web`: prints the newest applied migration and the SQL of every pending one, changing
// nothing. `.github/workflows/migrate.yml` runs it before and after `db:migrate`. Same connection rules as
// migrate.ts: DATABASE_URL_DIRECT or DATABASE_URL, and the boot guard.

export function readJournal(dir: string = MIGRATIONS_DIR): MigrationEntry[] {
  return journalSchema.parse(JSON.parse(fs.readFileSync(path.join(dir, "meta/_journal.json"), "utf8"))).entries;
}

export async function migrationStatus(connectionString: string, out: (line: string) => void = console.log) {
  assertDatabaseAllowed(connectionString, readAppEnv());
  const entries = readJournal();
  const pool = new Pool({ connectionString, max: 1, application_name: "tts-migrate-status" });
  try {
    const { lastApplied, count } = await appliedMigrations(pool);
    const applied = appliedEntry(lastApplied, entries);
    const name = applied ? applied.tag : lastApplied === null ? "none" : `unknown (created_at ${lastApplied})`;
    out(`Applied: ${count} migration(s), newest ${name}`);
    const pending = pendingMigrations(lastApplied, entries);
    out(`Pending: ${pending.length}`);
    for (const entry of pending) {
      out(`\n-- ${entry.tag}.sql`);
      out(fs.readFileSync(path.join(MIGRATIONS_DIR, `${entry.tag}.sql`), "utf8").trimEnd());
    }
    return { applied: applied?.tag ?? null, pending: pending.map((e) => e.tag) };
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const url = process.env.DATABASE_URL_DIRECT ?? process.env.DATABASE_URL;
  if (!url) {
    console.error("db:status: set DATABASE_URL (local: postgres://tts:tts@127.0.0.1:54329/tts_dev)");
    process.exit(1);
  }
  migrationStatus(url).catch((err: unknown) => {
    console.error("db:status failed:", err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
