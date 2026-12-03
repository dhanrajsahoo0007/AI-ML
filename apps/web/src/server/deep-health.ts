import "server-only";
import { sql } from "drizzle-orm";
import { createDb } from "./db/client";
import { appliedMigrations, type AppliedMigrations } from "./db/migrations";
import { health } from "./edge/health";

// GET /api/health?deep=1 with the smoke key (governance T-052): the plain health fields, plus a database ping with a
// 2 second limit and the newest applied migration. 200 when the database answered, 503 otherwise. Called by the
// deploy smoke test and the owner's uptime monitor; only ever loaded after server/edge/health.ts `wantsDeepHealth()`
// said yes, so the plain check never opens a connection.

export const DEEP_HEALTH_TIMEOUT_MS = 2_000;

export interface DatabaseProbe {
  latencyMs: number;
  /** null when the migrations journal can't be read (the role has no grant on it: re-run roles.sql). */
  migrations: AppliedMigrations | null;
}

/** Pings the database (`select 1`) and reads the migrations journal. Throws when the database doesn't answer. */
export async function probeDatabase(): Promise<DatabaseProbe> {
  const handle = createDb({ label: "/api/health?deep=1" });
  try {
    const started = Date.now();
    await handle.db.execute(sql`select 1`);
    const latencyMs = Date.now() - started;
    const migrations = await appliedMigrations({
      query: async (text) => ({ rows: (await handle.db.execute(sql.raw(text))).rows }),
    }).catch(() => null);
    return { latencyMs, migrations };
  } finally {
    void handle.close().catch(() => {});
  }
}

class Timeout extends Error {}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Timeout()), ms);
  });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

export async function deepHealthHandler(
  request: Request,
  probe: () => Promise<DatabaseProbe> = probeDatabase,
  timeoutMs: number = DEEP_HEALTH_TIMEOUT_MS
): Promise<Response> {
  const base = health(request);
  const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
  try {
    const result = await withTimeout(probe(), timeoutMs);
    return Response.json(
      { ...base, db: { status: "ok", latencyMs: result.latencyMs }, migrations: result.migrations },
      { headers }
    );
  } catch (err) {
    // No error text in the body: driver messages can name hosts and users.
    const status = err instanceof Timeout ? "timeout" : "error";
    return Response.json(
      { ...base, status: "degraded", db: { status }, migrations: null },
      { status: 503, headers: { ...headers, "Retry-After": "30" } }
    );
  }
}
