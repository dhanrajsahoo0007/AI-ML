// G-PR-05: the legal page versions in code (apps/web/src/config/legal-versions.ts, which the consent text versions
// are built from) equal those in governance/legal-versions.yaml, so a consent row names the version of the page that
// was really published. Governance review B5.
import { escapeRegExp, finding, lineOf, type Check, type Finding } from "../types";

const REGISTER = "governance/legal-versions.yaml";

/** `key: "version",` lines of the LEGAL_VERSIONS object literal. */
function codeVersions(text: string): Map<string, string> | null {
  const body = /export const LEGAL_VERSIONS = \{([\s\S]*?)\}/.exec(text)?.[1];
  if (body === undefined) return null;
  const out = new Map<string, string>();
  for (const m of body.matchAll(/^\s*([A-Za-z0-9_]+)\s*:\s*"([^"]*)"\s*,?\s*$/gm)) out.set(m[1]!, m[2]!);
  return out;
}

const check: Check = {
  id: "G-PR-05",
  area: "privacy",
  title: "Legal page versions in code match the register",
  severity: "error",
  modes: ["pr", "release", "scheduled"],
  baseline: false,
  run(ctx) {
    const register = ctx.registers.legalVersions;
    if (!register) return [];
    const file = `${ctx.appDir}/src/config/legal-versions.ts`;
    const text = ctx.read(file);
    const code = text === null ? null : codeVersions(text);
    if (!code) {
      return [
        finding(check, {
          key: "missing",
          file,
          message: `${file} is missing or has no LEGAL_VERSIONS object`,
          fix: `Export LEGAL_VERSIONS from ${file} with one \`page: "version",\` line per entry of ${REGISTER}`,
        }),
      ];
    }
    const findings: Finding[] = [];
    for (const [key, entry] of Object.entries(register)) {
      const inCode = code.get(key);
      if (inCode === entry.version) continue;
      findings.push(
        finding(check, {
          key: `${key}/version`,
          file,
          line: inCode === undefined ? undefined : lineOf(text, new RegExp(`^\\s*${escapeRegExp(key)}\\s*:`)),
          message:
            inCode === undefined
              ? `${key} (version ${entry.version} in ${REGISTER}) is not in LEGAL_VERSIONS`
              : `${key} is ${inCode} in LEGAL_VERSIONS but ${entry.version} in ${REGISTER}`,
          fix: `Set ${key} to "${entry.version}" in ${file} (or bump both together)`,
        })
      );
    }
    for (const key of code.keys()) {
      if (key in register) continue;
      findings.push(
        finding(check, {
          key: `${key}/unlisted`,
          file: REGISTER,
          message: `${key} is in LEGAL_VERSIONS but not in ${REGISTER}`,
          fix: `Add ${key} to ${REGISTER} or remove it from ${file}`,
        })
      );
    }
    return findings;
  },
};

export default check;
