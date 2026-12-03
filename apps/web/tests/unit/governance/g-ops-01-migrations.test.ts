import { describe, expect, it } from "vitest";
import check from "../../../scripts/governance/checks/g-ops-01-migrations";
import { run, virtualContext } from "./helpers";

const DIR = "apps/web/drizzle";
const old = `ALTER TABLE "user" DROP COLUMN "legacy";`;
/** git where origin/main has only 0000_init.sql. */
const git = (args: string[]) => {
  if (args[0] === "ls-tree") return `${DIR}/0000_init.sql\n`;
  throw new Error(`unexpected git ${args.join(" ")}`);
};

describe("G-OPS-01 additive migrations", () => {
  it("passes for additive new migrations and ignores those already on main", async () => {
    const ctx = virtualContext(
      {
        [`${DIR}/0000_init.sql`]: old,
        [`${DIR}/0001_add.sql`]: `CREATE TABLE "x" ("id" uuid PRIMARY KEY NOT NULL);
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "nick" text;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "plan" text DEFAULT 'free' NOT NULL;
-- governance-allow: G-OPS-01 column unused since release 12 (contract step)
ALTER TABLE "user" DROP COLUMN "old";`,
      },
      { git }
    );
    // The allowed statement is found here; the CLI drops it as suppressed (governance-allow on the line before).
    const findings = await run(check, ctx);
    expect(findings.map((f) => [f.key, f.line])).toEqual([["0001_add.sql:6:drops a column", 6]]);
  });

  it("fails for drops, type changes, SET NOT NULL and NOT NULL columns without a default", async () => {
    const ctx = virtualContext(
      {
        [`${DIR}/0000_init.sql`]: old,
        [`${DIR}/0001_break.sql`]: `DROP TABLE "audit";
ALTER TABLE "user" ALTER COLUMN "age" SET DATA TYPE integer;
ALTER TABLE "user" ALTER COLUMN "email" SET NOT NULL;
-- a note
ALTER TABLE "user"
  ADD COLUMN "tier" text NOT NULL;`,
      },
      { git }
    );
    const findings = await run(check, ctx);
    expect(findings.map((f) => [f.key.replace(/^0001_break\.sql:/, ""), f.line])).toEqual([
      ["1:drops a table", 1],
      ["2:changes a column's type", 2],
      ["3:sets NOT NULL on an existing column", 3],
      ["5:adds a NOT NULL column without a DEFAULT", 5],
    ]);
  });

  it("warns in pr mode and fails otherwise when origin/main is missing", async () => {
    const files = { [`${DIR}/0000_init.sql`]: old };
    expect((await run(check, virtualContext(files))).map((f) => f.severity)).toEqual(["warn"]);
    expect((await run(check, virtualContext(files, { mode: "release" }))).map((f) => f.severity)).toEqual(["error"]);
  });
});
