import { pgTable, text, uuid } from "drizzle-orm/pg-core";
import { tz } from "./columns";

// One row per scheduled job while a run holds it (features/jobs/scheduled.ts, governance review B1). A lease, not a
// session advisory lock: behind a transaction pooler (Hyperdrive, Neon's `-pooler` endpoint) lock and unlock could
// reach different server connections, and a lock left on a pooled connection would stop the job for good. Each
// statement here stands alone, and a lease nobody released expires by `expires_at`. No personal data.
export const jobLease = pgTable("job_lease", {
  name: text("name").primaryKey(),
  /** A random id per run; only the run that took the lease releases it. */
  holder: uuid("holder").notNull(),
  acquiredAt: tz("acquired_at").notNull().defaultNow(),
  expiresAt: tz("expires_at").notNull(),
});
