import { describe, expect, it } from "vitest";
import check from "../../../scripts/governance/checks/g-cal-01-calendar";
import { run, virtualContext } from "./helpers";

// Today in the fixtures is 2026-12-03.
const calendar = (items: string[]) => items.map((i) => `- ${i}\n`).join("");

describe("G-CAL-01 calendar", () => {
  it("runs in the weekly run only", () => {
    expect(check.modes).toEqual(["scheduled"]);
  });

  it("passes when nothing is due within its warning window", async () => {
    const ctx = virtualContext(
      {
        "governance/calendar.yaml": calendar([
          "{ id: renewal, due: 2027-03-01, warnDays: 60, what: Renew }",
          "{ id: drill, every: quarter, lastDone: 2026-11-01, warnDays: 14, what: Drill }",
        ]),
      },
      { mode: "scheduled" }
    );
    expect(await run(check, ctx)).toEqual([]);
  });

  it("warns for items due soon, never done or without a date, and fails for overdue ones", async () => {
    const ctx = virtualContext(
      {
        "governance/calendar.yaml": calendar([
          "{ id: soon, due: 2027-01-01, warnDays: 60, what: Soon }",
          "{ id: late, due: 2026-12-01, warnDays: 10, what: Late }",
          "{ id: drill, every: quarter, lastDone: 2026-09-10, warnDays: 14, what: Drill }",
          "{ id: never, every: year, lastDone: null, warnDays: 30, what: Never }",
          '{ id: domain, due: "TODO(owner)", warnDays: 60, what: Domain }',
        ]),
      },
      { mode: "scheduled" }
    );
    const findings = await run(check, ctx);
    expect(findings.map((f) => [f.key, f.severity, f.line])).toEqual([
      ["soon/due", "warn", 1],
      ["late/overdue", "error", 2],
      ["drill/due", "warn", 3],
      ["never/never-done", "warn", 4],
      ["domain/no-date", "warn", 5],
    ]);
  });
});
