---
name: add-migration
description: Use when adding or changing a database table, column, index, enum value or view (anything under apps/web/src/server/db/schema or apps/web/drizzle).
---

# Add a database migration

Background: `apps/web/src/server/db/AGENTS.md`. The database layer needs code-owner review.

1. **Additive only (expand/contract).** Add tables, nullable or defaulted columns, indexes and enum values. Renames
   and drops happen in a later release, after no deployed code uses the old shape.
   - Good: add `bookmark.note text` (nullable), backfill later, read it once deployed
   - Bad: rename `progress.content_key` to `key` in one migration

2. **Edit the schema, then generate.** Change the Drizzle schema under `apps/web/src/server/db/schema/` (export new
   tables from `apps/web/src/server/db/schema/index.ts`), then run `npm run db:generate -w web`. Never hand-write the SQL file from scratch
   and never use `drizzle-kit push`.

3. **Review the generated SQL** in `apps/web/drizzle/`: no `DROP`, no `ALTER ... TYPE` that rewrites a big table,
   no `NOT NULL` without a default on an existing table. Check G-OPS-01 fails on any of these. The rare reviewed
   exception (a contract step in a later release, a `NOT NULL` on a table proven empty) carries the line
   `-- governance-allow: G-OPS-01 <reason>` right above the statement, with a reason a reviewer would accept, and the
   PR says why; never add it to get past the gate.

4. **Apply locally only:** `npm run db:up -w web`, then `npm run db:migrate -w web`. Never point these at a remote
   database. The boot guard only refuses non-local hosts when `APP_ENV` is not preview, staging or production, so
   it does not stop you; the rule does. Staging and production are migrated by the owner through
   `.github/workflows/migrate.yml` (the `migrator` role, a Neon snapshot first); nothing runs them on deploy.
   - **Order of release:** the PR with the migration merges and the owner runs it through
     `.github/workflows/migrate.yml` first; the code that reads or writes the new shape goes in a later PR, after the
     migration has run in that environment. Say so in the PR description. Code must keep working on the old shape
     until then.

5. **Keep the conventions:** UUIDv7 ids from `uuidv7()`, `ON DELETE CASCADE` for rows a user owns, check
   constraints mirrored by zod schemas (e.g. content keys), minimal PII, never card data.

6. **User-owned data** also goes into `exportUserData` and must be removed by `deleteAccount`
   (`apps/web/src/features/account/AGENTS.md`).

7. **Every new table goes into the registers in the same PR.** An entry in `governance/data-inventory.yaml` `tables`
   (purpose, personal data, retention, `onAccountDelete`; check G-PR-03 compares it with the newest drizzle snapshot),
   a rule in `apps/web/src/features/jobs/retention.ts` that enforces the promised retention, and the same period on
   the privacy page (`.claude/skills/change-legal-or-privacy/SKILL.md`). A new personal-data column updates the
   table's entry.

8. **Grants:** if the table needs a non-default grant, update `apps/web/src/server/db/sql/roles.sql` and tell the
   owner it must be re-run by hand; it is not a migration.

9. **Test against real Postgres:** extend `apps/web/src/server/db/schema.test.ts` (constraints) and the feature's
   DB tests; run `npm test` with Docker up (`REQUIRE_DB=1` makes skipped DB tests fail, as in CI), then
   `npm run check:governance`.
