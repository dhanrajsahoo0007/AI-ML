// G-CL-01: the pages that sell the site make no banned claim. Every line of every tracked file matched by a
// `scan` glob in governance/claims.yaml is tested against each `banned` pattern; a match passes only when the
// pattern's `allowNear` also matches that line, or the file and the matched phrase are in `allowed`.
import { compilePattern } from "../registers";
import { globToRegExp } from "../text";
import { finding, type Check, type Finding } from "../types";

const REGISTER = "governance/claims.yaml";

const check: Check = {
  id: "G-CL-01",
  area: "claims",
  title: "No banned marketing claims",
  severity: "error",
  modes: ["pr", "release", "scheduled"],
  baseline: true,
  run(ctx) {
    const claims = ctx.registers.claims;
    if (!claims) return [];
    const scan = claims.scan.map(globToRegExp);
    const banned = claims.banned.map((b) => ({
      ...b,
      re: compilePattern(b.pattern),
      near: b.allowNear ? compilePattern(b.allowNear) : null,
    }));
    const findings: Finding[] = [];

    for (const file of ctx.trackedFiles()) {
      if (!scan.some((re) => re.test(file))) continue;
      const lines = (ctx.read(file) ?? "").split("\n");
      lines.forEach((text, i) => {
        for (const rule of banned) {
          const m = rule.re.exec(text);
          if (!m || rule.near?.test(text)) continue;
          const phrase = m[0];
          const allowed = claims.allowed.some(
            (a) => a.file === file && (text.includes(a.phrase) || a.phrase.toLowerCase() === phrase.toLowerCase())
          );
          if (allowed) continue;
          findings.push(
            finding(check, {
              key: `${file}:${phrase.toLowerCase()}`,
              file,
              line: i + 1,
              message: `"${phrase}": ${rule.why}`,
              fix: `Reword it. If a reviewer agrees it is accurate (e.g. a disclaimer saying we are NOT endorsed), add { file, phrase, reason } to allowed in ${REGISTER}`,
            })
          );
        }
      });
    }
    // One finding per file and phrase (the key a baseline lists).
    const seen = new Set<string>();
    return findings.filter((f) => !seen.has(f.key) && seen.add(f.key));
  },
};

export default check;
