// G-PR-03: every table in the newest drizzle snapshot (apps/web/drizzle/meta/<nnnn>_snapshot.json) is in
// governance/data-inventory.yaml with its retention and what account deletion does to it, and every table listed
// there still exists.
import { escapeRegExp, finding, lineOf, type Check, type Finding } from "../types";

const REGISTER = "governance/data-inventory.yaml";

const check: Check = {
  id: "G-PR-03",
  area: "privacy",
  title: "Database tables match the data inventory",
  severity: "error",
  modes: ["pr", "release", "scheduled"],
  baseline: false,
  run(ctx) {
    const inventory = ctx.registers.dataInventory;
    if (!inventory) return [];
    const snapshots = ctx
      .trackedFiles()
      .filter((f) => new RegExp(`^${escapeRegExp(ctx.appDir)}/drizzle/meta/\\d+_snapshot\\.json$`).test(f))
      .sort();
    const newest = snapshots.at(-1);
    if (!newest) return [];

    const snapshot = JSON.parse(ctx.read(newest) ?? "{}") as { tables?: Record<string, { name?: string }> };
    const tables = new Set(
      Object.entries(snapshot.tables ?? {}).map(([id, table]) => table.name ?? id.split(".").pop()!)
    );
    const listed = new Set(inventory.tables.map((t) => t.name));
    const registerText = ctx.read(REGISTER);
    const snapshotText = ctx.read(newest);

    const findings: Finding[] = [];
    for (const table of [...tables].sort()) {
      if (listed.has(table)) continue;
      findings.push(
        finding(check, {
          key: `snapshot/${table}`,
          file: newest,
          line: lineOf(snapshotText, new RegExp(`"name":\\s*"${escapeRegExp(table)}"`)),
          message: `table ${table} is in the schema but not in ${REGISTER}`,
          fix: `Add ${table} under tables in ${REGISTER}: purpose, personalData, retention (what the privacy page promises) and onAccountDelete`,
        })
      );
    }
    for (const table of inventory.tables) {
      if (tables.has(table.name)) continue;
      findings.push(
        finding(check, {
          key: `inventory/${table.name}`,
          file: REGISTER,
          line: lineOf(registerText, new RegExp(`name:\\s*["']?${escapeRegExp(table.name)}["']?\\s*$`)),
          message: `${REGISTER} lists table ${table.name}, which is not in ${newest}`,
          fix: `Remove the entry, or check that the migration that drops it is intended`,
        })
      );
    }
    return findings;
  },
};

export default check;
