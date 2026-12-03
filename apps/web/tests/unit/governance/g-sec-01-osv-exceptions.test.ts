import { describe, expect, it } from "vitest";
import check, { parseOsvExceptions } from "../../../scripts/governance/checks/g-sec-01-osv-exceptions";
import { run, virtualContext } from "./helpers";

// Today in the fixtures is 2026-12-03.
const entry = (id: string, until: string | null, reason: string | null = "Not reachable here") =>
  `[[IgnoredVulns]]\nid = "${id}"\n${until ? `ignoreUntil = ${until}\n` : ""}${reason ? `reason = "${reason}"\n` : ""}\n`;
const toml = (...entries: string[]) => `# header\n\n${entries.join("")}`;

describe("G-SEC-01 osv exceptions", () => {
  it("parses entries with their line", () => {
    expect(parseOsvExceptions(toml(entry("A", "2027-01-01")))).toEqual([
      { id: "A", ignoreUntil: "2027-01-01", reason: "Not reachable here", line: 3 },
    ]);
  });

  it("passes for reasoned, staggered exceptions between 8 and 90 days out", async () => {
    const file = toml(
      entry("A", "2026-12-11"),
      entry("B", "2027-03-03"),
      entry("C", "2027-01-10"),
      entry("D", "2027-01-10")
    );
    expect(await run(check, virtualContext({ "osv-scanner.toml": file }))).toEqual([]);
  });

  it("fails for no reason, no date, expiring, expired, too far out and more than 3 on one date", async () => {
    const file = toml(
      entry("NOREASON", "2027-01-20", null),
      entry("NODATE", null),
      entry("SOON", "2026-12-10"),
      entry("GONE", "2026-12-01"),
      entry("FAR", "2027-03-04"),
      entry("S1", "2027-02-01"),
      entry("S2", "2027-02-01"),
      entry("S3", "2027-02-01"),
      entry("S4", "2027-02-01")
    );
    const findings = await run(check, virtualContext({ "osv-scanner.toml": file }, { mode: "release" }));
    expect(findings.map((f) => [f.key, f.severity])).toEqual([
      ["NOREASON/reason", "error"],
      ["NODATE/expiry", "error"],
      ["SOON/expiring", "error"],
      ["GONE/expired", "error"],
      ["FAR/too-far", "error"],
      ["date/2027-02-01", "error"],
    ]);
  });

  it("only warns in the weekly run, 30 days ahead", async () => {
    const file = toml(entry("SOON", "2026-12-10"), entry("MONTH", "2027-01-02"), entry("LATER", "2027-01-03"));
    const findings = await run(check, virtualContext({ "osv-scanner.toml": file }, { mode: "scheduled" }));
    expect(findings.map((f) => [f.key, f.severity])).toEqual([
      ["SOON/expiring", "warn"],
      ["MONTH/expiring", "warn"],
    ]);
  });
});
