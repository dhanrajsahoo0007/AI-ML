import "server-only";
import { cloudflareBindings } from "../env";
import { setConnectionStringSource } from "./config";

export { createDb, onQuery, withDb, type CreateDbOptions, type Db, type DbHandle } from "./connect";

// The request-time entry to the database layer: the handle itself lives in ./connect.ts (one lazy, one-connection
// pool per request, plan §8.1), re-exported here behind `server-only`.

// ── Hyperdrive ────────────────────────────────────────────────────────────────────────────────────────────────
// On Workers the connection string is the HYPERDRIVE binding's, read per request (Cloudflare hands each request
// its env), so it is registered here, once per isolate when the DB layer is first loaded: only /api/* handlers and
// the account pages load this module, and registering is a function reference, no I/O. Without the binding
// (`next dev`, `next start`, CI, a Worker before the account exists) the source returns undefined and
// `databaseUrl()` falls back to DATABASE_URL. Either way createDb() runs the boot guard on the resolved string.

/** Hyperdrive's connection string for this request, or undefined off Cloudflare or without the binding. */
export function hyperdriveConnectionString(bindings: CloudflareEnv | null = cloudflareBindings()): string | undefined {
  const value = bindings?.HYPERDRIVE?.connectionString;
  return typeof value === "string" && value ? value : undefined;
}

setConnectionStringSource(() => hyperdriveConnectionString());
