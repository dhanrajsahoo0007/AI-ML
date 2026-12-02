// G-DOC-00: every register under governance/ exists and passes its zod schema (registers.ts). A check that reads a
// broken register gets `null` and stays silent, so this check is what makes a broken register fail the run.
import { REGISTER_NAMES } from "../registers";
import { finding, type Check, type Finding } from "../types";

const check: Check = {
  id: "G-DOC-00",
  area: "docs",
  title: "Registers exist and match their schema",
  severity: "error",
  modes: ["pr", "release", "scheduled"],
  baseline: false,
  run(ctx) {
    const findings: Finding[] = [];
    for (const name of REGISTER_NAMES) {
      const status = ctx.registerStatus(name);
      if (status.state === "missing") {
        findings.push(
          finding(check, {
            key: `${status.file}#missing`,
            severity: status.optional ? "warn" : "error",
            file: status.file,
            message: status.optional
              ? `${status.file} does not exist yet (it is created by another task card); its checks are skipped`
              : `register ${status.file} does not exist`,
            fix: `Create ${status.file} in the format described in governance/README.md`,
          })
        );
      }
      for (const issue of status.issues) {
        findings.push(
          finding(check, {
            key: `${status.file}#${issue.path || "file"}`,
            file: status.file,
            line: issue.line,
            message: `${status.file}${issue.path ? ` [${issue.path}]` : ""}: ${issue.message}`,
            fix: `Correct ${status.file} so it matches its schema (apps/web/scripts/governance/registers.ts)`,
          })
        );
      }
    }
    return findings;
  },
};

export default check;
