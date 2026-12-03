import { describe, expect, it } from "vitest";
import check from "../../../scripts/governance/checks/g-pr-03-tables";
import { run, virtualContext } from "./helpers";

const table = (name: string) => `  - name: ${name}
    purpose: "Fixture"
    personalData: []
    retention: "Forever"
    onAccountDelete: keep
`;
const inventory = (names: string[]) => `storage: []\ntables:\n${names.map(table).join("")}`;
const snapshot = (names: string[]) =>
  JSON.stringify({ tables: Object.fromEntries(names.map((n) => [`public.${n}`, { name: n }])) }, null, 2);

describe("G-PR-03 tables", () => {
  it("passes when the newest snapshot and the inventory list the same tables", async () => {
    const ctx = virtualContext({
      "apps/web/drizzle/meta/0000_snapshot.json": snapshot(["user"]),
      "apps/web/drizzle/meta/0001_snapshot.json": snapshot(["user", "session"]),
      "governance/data-inventory.yaml": inventory(["user", "session"]),
    });
    expect(await run(check, ctx)).toEqual([]);
  });

  it("fails for a table missing from the inventory and an inventory table that is gone", async () => {
    const ctx = virtualContext({
      "apps/web/drizzle/meta/0000_snapshot.json": snapshot(["user", "legacy"]),
      "apps/web/drizzle/meta/0001_snapshot.json": snapshot(["user", "payment"]),
      "governance/data-inventory.yaml": inventory(["user", "legacy"]),
    });
    const findings = await run(check, ctx);
    expect(findings.map((f) => [f.key, f.file])).toEqual([
      ["snapshot/payment", "apps/web/drizzle/meta/0001_snapshot.json"],
      ["inventory/legacy", "governance/data-inventory.yaml"],
    ]);
    expect(findings[0].line).toBeGreaterThan(1);
  });
});
