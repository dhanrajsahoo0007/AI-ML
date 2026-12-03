// G-SEC-01: the vulnerability-scan exceptions in osv-scanner.toml stay few, reasoned and short-lived. Each
// [[IgnoredVulns]] entry needs an id, a reason and an ignoreUntil date that is no more than 90 days away, and no
// more than 3 entries may share a date (so a lapse never blocks every deploy at once). An entry that expires within
// 7 days fails a PR or a release; the weekly run warns 30 days ahead (and fails once one has expired).
import { daysBetween } from "../text";
import { finding, type Check, type Finding } from "../types";

const FILE = "osv-scanner.toml";
const MAX_DAYS = 90;
const MAX_PER_DATE = 3;
const FAIL_DAYS = 7;
const WARN_DAYS = 30;

export interface OsvException {
  id?: string;
  ignoreUntil?: string;
  reason?: string;
  /** 1-based line of the `[[IgnoredVulns]]` header. */
  line: number;
}

/** The [[IgnoredVulns]] tables of an osv-scanner.toml (only the keys this check needs: strings and dates). */
export function parseOsvExceptions(toml: string): OsvException[] {
  const out: OsvException[] = [];
  let current: OsvException | null = null;
  toml.split("\n").forEach((raw, i) => {
    const line = raw.trim();
    if (line.startsWith("[")) {
      current = line === "[[IgnoredVulns]]" ? { line: i + 1 } : null;
      if (current) out.push(current);
      return;
    }
    const m = /^([A-Za-z]+)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|'([^']*)'|(\S+))/.exec(line);
    if (!current || !m) return;
    const value = (m[2] ?? m[3] ?? m[4] ?? "").trim();
    if (m[1] === "id" || m[1] === "ignoreUntil" || m[1] === "reason") current[m[1]] = value;
  });
  return out;
}

const check: Check = {
  id: "G-SEC-01",
  area: "security",
  title: "Vulnerability-scan exceptions are reasoned, staggered and short-lived",
  severity: "error",
  modes: ["pr", "release", "scheduled"],
  baseline: false,
  run(ctx) {
    const toml = ctx.read(FILE);
    if (toml === null) return [];
    const entries = parseOsvExceptions(toml);
    const findings: Finding[] = [];
    const add = (e: OsvException, key: string, message: string, fix: string, severity: "error" | "warn" = "error") =>
      findings.push(
        finding(check, { key: `${e.id ?? `line-${e.line}`}/${key}`, file: FILE, line: e.line, message, fix, severity })
      );

    const perDate = new Map<string, OsvException[]>();
    for (const e of entries) {
      const name = e.id ?? `the exception at line ${e.line}`;
      if (!e.id) add(e, "id", `${name} has no id`, "Add the advisory id (GHSA-… or CVE-…)");
      if (!e.reason) {
        add(
          e,
          "reason",
          `${name} has no reason`,
          "Say why the advisory cannot be reached here and when the fix arrives"
        );
      }
      const date = e.ignoreUntil?.slice(0, 10);
      if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        add(e, "expiry", `${name} has no ignoreUntil date`, `Add ignoreUntil, at most ${MAX_DAYS} days from today`);
        continue;
      }
      perDate.set(date, [...(perDate.get(date) ?? []), e]);
      const left = daysBetween(ctx.today, date);
      const renew = `Fix the advisory and delete the exception, or renew it in a reviewed PR (new ignoreUntil at most ${MAX_DAYS} days out, at most ${MAX_PER_DATE} per date)`;
      if (left > MAX_DAYS) {
        add(
          e,
          "too-far",
          `${name} is ignored until ${date}, more than ${MAX_DAYS} days away`,
          `Set ignoreUntil to ${MAX_DAYS} days or less`
        );
      } else if (left < 0) {
        add(e, "expired", `${name} expired on ${date}`, renew);
      } else if (ctx.mode !== "scheduled" && left <= FAIL_DAYS) {
        add(e, "expiring", `${name} expires on ${date}, in ${left} days`, renew);
      } else if (ctx.mode === "scheduled" && left <= WARN_DAYS) {
        add(e, "expiring", `${name} expires on ${date}, in ${left} days`, renew, "warn");
      }
    }
    for (const [date, group] of perDate) {
      if (group.length <= MAX_PER_DATE) continue;
      const e = group[MAX_PER_DATE];
      findings.push(
        finding(check, {
          key: `date/${date}`,
          file: FILE,
          line: e.line,
          message: `${group.length} exceptions expire on ${date} (${group.map((g) => g.id).join(", ")}); at most ${MAX_PER_DATE} may share a date`,
          fix: `Move some of them to another ignoreUntil date, so one lapse never blocks every deploy`,
        })
      );
    }
    return findings;
  },
};

export default check;
