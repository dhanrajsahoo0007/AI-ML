// G-PR-02: every third-party host the browser or the server talks to is a vendor in governance/vendors.yaml.
// Two sources: the Content-Security-Policy (from src/features/seo/security-headers.ts, built with every optional
// tool switched on and with the DSA runner policy too, so no host hides behind an unset variable), and the
// `https://` literals in source files that call fetch() (apps/web/src, tests excluded).
import { contentSecurityPolicy } from "../../../src/features/seo/security-headers";
import { observabilityCspHosts } from "../../../src/features/observability/csp-hosts";
import { hostMatches } from "../registers";
import { blankCodeComments, isReservedHost, isTestFile } from "../text";
import { finding, type Check, type Context, type Finding } from "../types";

const REGISTER = "governance/vendors.yaml";
const POLICY_FILE = "apps/web/src/features/seo/security-headers.ts";

/** Every CSP this site can send: pages and the DSA runner, with every observability tool on. */
export function allPolicies(): string[] {
  const observability = observabilityCspHosts({
    NEXT_PUBLIC_SENTRY_DSN: "https://key@o0.ingest.us.sentry.io/0",
    NEXT_PUBLIC_POSTHOG_KEY: "governance-check",
    NEXT_PUBLIC_CF_BEACON_TOKEN: "governance-check",
  });
  return [false, true].map((dsaRunner) =>
    contentSecurityPolicy({ observability, dsaRunner, turnstile: true, reportEndpoint: null })
  );
}

/** Hosts named in CSP source lists (`https://host`, `wss://host`, `*.host`). */
export function cspHosts(policy: string): string[] {
  const hosts = new Set<string>();
  for (const directive of policy.split(";")) {
    for (const source of directive.trim().split(/\s+/).slice(1)) {
      const m = /^(?:[a-z][a-z0-9+.-]*:\/\/)?(\*\.)?([a-z0-9-]+(?:\.[a-z0-9-]+)+)(?::\d+)?(?:\/.*)?$/i.exec(source);
      if (m && !source.startsWith("'")) hosts.add(`${m[1] ?? ""}${m[2].toLowerCase()}`);
    }
  }
  return [...hosts].sort();
}

const URL_LITERAL = /["'`]https:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)/gi;

export function makeCheck(policies: () => string[]): Check {
  const check: Check = {
    id: "G-PR-02",
    area: "privacy",
    title: "Third-party hosts in the CSP and in fetch() calls are listed vendors",
    severity: "error",
    modes: ["pr", "release", "scheduled"],
    baseline: false,
    run(ctx: Context) {
      const vendors = ctx.registers.vendors;
      if (!vendors) return [];
      const patterns = vendors.flatMap((v) => v.hosts);
      const own = ctx.business.DOMAIN?.toLowerCase();
      const known = (host: string) =>
        isReservedHost(host.replace(/^\*\./, "")) ||
        (own !== undefined && (host === own || host.endsWith(`.${own}`))) ||
        patterns.some((p) => (host.startsWith("*.") ? p === host : hostMatches(p, host)));

      const findings: Finding[] = [];
      const seen = new Set<string>();
      const report = (host: string, file: string, line: number | undefined, where: string) => {
        if (known(host) || seen.has(host)) return;
        seen.add(host);
        findings.push(
          finding(check, {
            key: host,
            file,
            line,
            message: `${host} (${where}) is not a host of any vendor in ${REGISTER}`,
            fix: `Add the host to the vendor's hosts in ${REGISTER} (or add the vendor, with its role and data) and name it on the privacy page`,
          })
        );
      };

      for (const policy of policies()) for (const host of cspHosts(policy)) report(host, POLICY_FILE, undefined, "CSP");

      const files = ctx
        .trackedFiles()
        .filter((f) => f.startsWith(`${ctx.appDir}/src/`) && /\.(ts|tsx|js|mjs)$/.test(f) && !isTestFile(f));
      for (const file of files) {
        const source = ctx.read(file);
        if (!source || !/\bfetch\(/.test(source)) continue;
        const code = blankCodeComments(source);
        code.split("\n").forEach((text, i) => {
          for (const m of text.matchAll(URL_LITERAL)) report(m[1].toLowerCase(), file, i + 1, "fetch() target");
        });
      }
      return findings;
    },
  };
  return check;
}

export default makeCheck(allPolicies);
