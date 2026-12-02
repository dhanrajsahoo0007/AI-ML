// G-DOC-02: the check table in governance/README.md lists exactly the registered checks. The table is the one whose
// first column is "ID"; its rows start with a check id such as G-IP-01.
import { markdownTables } from "../registers";
import { finding, lineOf, type Check, type Finding } from "../types";

const README = "governance/README.md";
const CHECK_ID = /^G-[A-Z]+-\d{2,}$/;

const check: Check = {
  id: "G-DOC-02",
  area: "docs",
  title: "README check table matches the registered checks",
  severity: "error",
  modes: ["pr", "release", "scheduled"],
  baseline: false,
  run(ctx) {
    const source = ctx.read(README);
    if (source === null) {
      return [
        finding(check, {
          key: "readme/missing",
          file: README,
          message: `${README} does not exist`,
          fix: `Create ${README} with a table whose first column is ID and one row per check`,
        }),
      ];
    }

    const listed = new Map<string, number>();
    for (const table of markdownTables(source).filter((t) => t.header[0] === "ID")) {
      for (const row of table.rows) {
        const id = row.cells[0]?.replace(/`/g, "");
        if (id && CHECK_ID.test(id) && !listed.has(id)) listed.set(id, row.line);
      }
    }

    const findings: Finding[] = [];
    for (const id of ctx.checkIds) {
      if (listed.has(id)) continue;
      findings.push(
        finding(check, {
          key: `readme/missing/${id}`,
          file: README,
          line: lineOf(source, /^\|\s*ID\s*\|/),
          message: `${id} is a registered check but has no row in the ${README} check table`,
          fix: `Add a row for ${id} (modes, what fails, data source) to the check table`,
        })
      );
    }
    for (const [id, line] of listed) {
      if (ctx.checkIds.includes(id)) continue;
      findings.push(
        finding(check, {
          key: `readme/unknown/${id}`,
          file: README,
          line,
          message: `${README} lists ${id}, which is not in CHECKS (apps/web/scripts/governance/checks/index.ts)`,
          fix: `Remove the row, or register the check in checks/index.ts`,
        })
      );
    }
    return findings;
  },
};

export default check;
