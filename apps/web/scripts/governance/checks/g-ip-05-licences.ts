// G-IP-05: every npm package in package-lock.json has a licence from governance/license-allowlist.yaml `allow`,
// or is a reviewed exception there. SPDX expressions are evaluated: `A OR B` needs one allowed side, `A AND B` both.
// A package without a licence field is "UNKNOWN". The workspaces themselves (not under node_modules/) are skipped.
import { escapeRegExp, finding, lineOf, type Check, type Finding } from "../types";

const REGISTER = "governance/license-allowlist.yaml";
const LOCKFILE = "package-lock.json";
export const UNKNOWN = "UNKNOWN";

/** True when the SPDX expression is satisfied by the allowed ids. */
export function spdxAllowed(expression: string, allowed: ReadonlySet<string>): boolean {
  const tokens = expression.match(/\(|\)|[^\s()]+/g) ?? [];
  let i = 0;
  const primary = (): boolean => {
    const token = tokens[i++];
    if (token === "(") {
      const value = or();
      i++; // ")"
      return value;
    }
    // `X WITH exception` counts as X.
    if (tokens[i] === "WITH") i += 2;
    return token !== undefined && allowed.has(token.replace(/\+$/, ""));
  };
  const and = (): boolean => {
    let value = primary();
    while (tokens[i] === "AND") {
      i++;
      value = primary() && value;
    }
    return value;
  };
  const or = (): boolean => {
    let value = and();
    while (tokens[i] === "OR") {
      i++;
      value = and() || value;
    }
    return value;
  };
  return tokens.length > 0 && or() && i === tokens.length;
}

const globMatch = (pattern: string, name: string) =>
  pattern.endsWith("*") ? name.startsWith(pattern.slice(0, -1)) : name === pattern;

const check: Check = {
  id: "G-IP-05",
  area: "ip",
  title: "Dependency licences are on the allowlist",
  severity: "error",
  modes: ["pr", "release", "scheduled"],
  baseline: false,
  run(ctx) {
    const register = ctx.registers.licenseAllowlist;
    const lockText = ctx.read(LOCKFILE);
    if (!register || lockText === null) return [];
    const allowed = new Set(register.allow);
    const lock = JSON.parse(lockText) as { packages?: Record<string, { license?: unknown; link?: boolean }> };

    const bad = new Map<string, { license: string; paths: string[] }>();
    for (const [where, pkg] of Object.entries(lock.packages ?? {})) {
      if (!where.includes("node_modules/") || pkg.link) continue;
      const name = where.slice(where.lastIndexOf("node_modules/") + "node_modules/".length);
      const license = typeof pkg.license === "string" && pkg.license.trim() ? pkg.license.trim() : UNKNOWN;
      if (spdxAllowed(license, allowed)) continue;
      if (register.exceptions.some((e) => globMatch(e.package, name) && e.license === license)) continue;
      const key = `${name}@${license}`;
      const entry = bad.get(key) ?? { license, paths: [] };
      entry.paths.push(where);
      bad.set(key, entry);
    }

    const findings: Finding[] = [];
    for (const [key, { license, paths }] of [...bad].sort(([a], [b]) => a.localeCompare(b))) {
      const name = key.slice(0, key.lastIndexOf("@"));
      const exception = register.exceptions.find((e) => globMatch(e.package, name));
      findings.push(
        finding(check, {
          key,
          file: LOCKFILE,
          line: lineOf(lockText, new RegExp(`"${escapeRegExp(paths[0])}"\\s*:`)),
          message: exception
            ? `${name} is now licensed ${license}, but its exception in ${REGISTER} is for ${exception.license}`
            : `${name} is licensed ${license}, which is not in ${REGISTER} allow`,
          fix: `Replace the package, or (after checking the licence terms) add { package: ${name}, license: ${license}, reason } to exceptions in ${REGISTER}`,
        })
      );
    }
    return findings;
  },
};

export default check;
