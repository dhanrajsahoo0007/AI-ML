// G-SEC-02: apps/web/public/.well-known/security.txt (RFC 9116) has an Expires line that matches
// business.SECURITY_TXT_EXPIRES_ISO8601 and is not in the past. It warns 60 days before the date.
import { daysBetween } from "../text";
import { finding, lineOf, type Check, type Finding } from "../types";

const WARN_DAYS = 60;
const BUSINESS = "apps/web/src/config/business.ts";

const check: Check = {
  id: "G-SEC-02",
  area: "security",
  title: "security.txt has a current Expires that matches business.ts",
  severity: "error",
  modes: ["pr", "release", "scheduled"],
  baseline: false,
  run(ctx) {
    const file = `${ctx.appDir}/public/.well-known/security.txt`;
    const text = ctx.read(file);
    const findings: Finding[] = [];
    if (text === null) {
      return [
        finding(check, {
          key: "missing",
          file,
          message: `${file} does not exist`,
          fix: "Restore security.txt with Contact and Expires lines (RFC 9116)",
        }),
      ];
    }
    const line = lineOf(text, /^Expires:/i);
    const expires = line
      ? text
          .split("\n")
          [line - 1].replace(/^Expires:\s*/i, "")
          .trim()
      : null;
    const wanted = ctx.business.SECURITY_TXT_EXPIRES_ISO8601;
    if (!expires || Number.isNaN(Date.parse(expires))) {
      findings.push(
        finding(check, {
          key: "no-expires",
          file,
          line,
          message: `${file} has no valid Expires line`,
          fix: `Add "Expires: ${wanted ?? "<ISO 8601 date at most a year ahead>"}"`,
        })
      );
      return findings;
    }
    if (wanted !== undefined && expires !== wanted) {
      findings.push(
        finding(check, {
          key: "mismatch",
          file,
          line,
          message: `Expires is ${expires}, but business.SECURITY_TXT_EXPIRES_ISO8601 is ${wanted}`,
          fix: `Make the two the same (${file} and ${BUSINESS})`,
        })
      );
    }
    const left = daysBetween(ctx.today, expires);
    if (left < 0 || left <= WARN_DAYS) {
      findings.push(
        finding(check, {
          key: left < 0 ? "expired" : "expiring",
          file,
          line,
          severity: left < 0 ? "error" : "warn",
          message:
            left < 0 ? `security.txt expired on ${expires}` : `security.txt expires on ${expires}, in ${left} days`,
          fix: `Set a new Expires at most a year ahead in ${file} and ${BUSINESS}, and move the security-txt item in governance/calendar.yaml`,
        })
      );
    }
    return findings;
  },
};

export default check;
