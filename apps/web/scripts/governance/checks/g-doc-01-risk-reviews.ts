// G-DOC-01: an open or accepted risk in governance/risk-register.md whose review date has passed. A warning in
// pr and scheduled mode, an error in release mode: nothing ships on top of a risk nobody has looked at in time.
import { isIsoDate, type RiskRow } from "../registers";
import { finding, type Check } from "../types";

const REGISTER = "governance/risk-register.md";

const check: Check = {
  id: "G-DOC-01",
  area: "docs",
  title: "Risk reviews are not overdue",
  severity: "error",
  modes: ["pr", "release", "scheduled"],
  baseline: false,
  run(ctx) {
    const rows: RiskRow[] = ctx.registers.riskRegister ?? [];
    return rows
      .filter((row) => (row.status === "open" || row.status === "accepted") && isIsoDate(row.reviewBy))
      .filter((row) => row.reviewBy < ctx.today)
      .map((row) =>
        finding(check, {
          key: `risk/${row.id}`,
          severity: ctx.mode === "release" ? "error" : "warn",
          file: REGISTER,
          line: row.line,
          message: `${row.id} (${row.status}) was due for review by ${row.reviewBy}: ${row.risk}`,
          fix: `Review ${row.id} with its owner (${row.owner}); then set a new review date, or change its status`,
        })
      );
  },
};

export default check;
