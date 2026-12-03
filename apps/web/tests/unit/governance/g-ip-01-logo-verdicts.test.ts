import { describe, expect, it } from "vitest";
import check from "../../../scripts/governance/checks/g-ip-01-logo-verdicts";
import { run, virtualContext } from "./helpers";

const brand = (key: string, verdict: string, checkedOn: string, ids: string[]) => `${key}:
  name: ${key}
  verdict: ${verdict}
${verdict === "ok" ? "  basis: vendor-terms\n" : ""}  evidence: null
  checkedOn: ${checkedOn}
  checkedBy: test
  assetIds: [${ids.join(", ")}]
`;
const svg = "<svg/>";
const LOGOS = "apps/web/assets/logos";

const base = {
  // In-house glyph marks need no brand.
  [`${LOGOS}/systems/queue.svg`]: svg,
  [`${LOGOS}/systems/queue.meta.yaml`]: "source: original\ntags: [system-logo, glyph-mark]\n",
  [`${LOGOS}/companies/acme.svg`]: svg,
  [`${LOGOS}/companies/acme.meta.yaml`]: "brand: acme\n",
  [`${LOGOS}/tech/oss/kafka.svg`]: svg,
  [`${LOGOS}/tech/oss/kafka.meta.yaml`]: "brand: kafka\n",
};

describe("G-IP-01 logo verdicts", () => {
  it("passes when every brand logo has an ok verdict checked within 12 months", async () => {
    const ctx = virtualContext({
      ...base,
      "governance/logo-verdicts.yaml":
        brand("acme", "ok", "2025-12-03", ["logos/companies/acme"]) +
        brand("kafka", "ok", "2026-11-01", ["logos/tech/oss/kafka"]),
    });
    expect(await run(check, ctx)).toEqual([]);
  });

  it("fails for a missing brand key, an unknown brand, a verdict that is not ok and a stale check", async () => {
    const ctx = virtualContext({
      ...base,
      [`${LOGOS}/companies/nobrand.svg`]: svg,
      [`${LOGOS}/tech/ai/ghost.svg`]: svg,
      [`${LOGOS}/tech/ai/ghost.meta.yaml`]: "brand: ghost\n",
      "governance/logo-verdicts.yaml":
        brand("acme", "ok", "2025-12-02", ["logos/companies/acme"]) +
        brand("kafka", "needs-permission", "2026-11-01", ["logos/tech/oss/kafka"]),
    });
    const findings = await run(check, ctx);
    expect(findings.map((f) => [f.key, f.file])).toEqual([
      ["logos/companies/acme/stale", "governance/logo-verdicts.yaml"],
      ["logos/companies/nobrand/no-brand", `${LOGOS}/companies/nobrand.svg`],
      ["logos/tech/ai/ghost/unknown-brand", `${LOGOS}/tech/ai/ghost.svg`],
      ["logos/tech/oss/kafka/not-ok", "governance/logo-verdicts.yaml"],
    ]);
    expect(findings[0].line).toBe(1);
  });
});
