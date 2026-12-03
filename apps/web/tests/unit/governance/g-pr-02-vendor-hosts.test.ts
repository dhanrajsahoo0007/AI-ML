import { describe, expect, it } from "vitest";
import realCheck, { allPolicies, cspHosts, makeCheck } from "../../../scripts/governance/checks/g-pr-02-vendor-hosts";
import { run, vendorYaml, virtualContext } from "./helpers";

const policy = () => [
  "default-src 'self'; script-src 'self' https://cdn.vendor.com; connect-src 'self' https://o1.ingest.vendor.io; img-src 'self' data:",
];
const check = makeCheck(policy);
const vendors = vendorYaml("vendor", ["cdn.vendor.com", "*.ingest.vendor.io", "api.mail.com"]);
const sender = 'const API = "https://api.mail.com";\nexport const send = () => fetch(`${API}/emails`);\n';

describe("G-PR-02 vendor hosts", () => {
  it("reads hosts from CSP source lists", () => {
    expect(cspHosts("img-src 'self' data: https://a.b.com; connect-src wss://*.c.io")).toEqual(["*.c.io", "a.b.com"]);
    // The real policies name only hosts in governance/vendors.yaml (checked against the repo by the gate itself).
    expect(allPolicies().join(" ")).toContain("https://lh3.googleusercontent.com");
    expect(realCheck.id).toBe("G-PR-02");
  });

  it("passes when every CSP host and fetch() target is a vendor host", async () => {
    const ctx = virtualContext({
      "governance/vendors.yaml": vendors,
      "apps/web/src/send.ts": sender,
      // Not a fetch() file: a link in UI text is not a data flow.
      "apps/web/src/link.tsx": 'export const docs = "https://docs.elsewhere.com";\n',
      "apps/web/src/send.test.ts": 'fetch("https://test-only.com");\n',
    });
    expect(await run(check, ctx)).toEqual([]);
  });

  it("fails for an unlisted CSP host and an unlisted fetch() target", async () => {
    const ctx = virtualContext({
      "governance/vendors.yaml": vendorYaml("vendor", ["api.mail.com"]),
      "apps/web/src/send.ts": sender,
      "apps/web/src/track.ts": '// https://in-a-comment.com\nfetch("https://tracker.net/collect");\n',
    });
    const findings = await run(check, ctx);
    expect(findings.map((f) => [f.key, f.file, f.line])).toEqual([
      ["cdn.vendor.com", "apps/web/src/features/seo/security-headers.ts", undefined],
      ["o1.ingest.vendor.io", "apps/web/src/features/seo/security-headers.ts", undefined],
      ["tracker.net", "apps/web/src/track.ts", 2],
    ]);
  });
});
