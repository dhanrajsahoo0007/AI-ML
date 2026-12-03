import { describe, expect, it } from "vitest";
import check from "../../../scripts/governance/checks/g-ip-02-attributions";
import { run, virtualContext } from "./helpers";

const entry = (key: string, name: string, url: string, required: boolean) => `${key}:
  name: ${name}
  url: ${url}
  license: MIT
  licenseUrl: ${url}/license
  usedFor: [fixture]
  attributionRequired: ${required}
  attribution: ${name}, MIT.
`;
const licenses =
  entry("icons", "Acme Icons", "https://icons.acme.com", true) +
  entry("paper", "A Paper (Doe, 2020), Figure 1", "https://papers.org/1", true) +
  entry("free", "Free Pack", "https://free.org", false);
const PAGE = "apps/web/content/pages/legal/attributions.mdx";

describe("G-IP-02 attributions", () => {
  it("is baseline-able (T-032 replaces the hand-written page)", () => {
    expect(check.baseline).toBe(true);
  });

  it("passes when every required source is credited and every linked source is listed", async () => {
    const ctx = virtualContext({
      "apps/web/assets/LICENSES.yaml": licenses,
      [PAGE]:
        "- [Acme Icons](https://icons.acme.com/) ([MIT](https://icons.acme.com/license))\n- Figures redrawn from A Paper by Doe.\n- [Free](https://free.org)\n\n```\n[Old](https://old.example-pack.com)\n```\n",
    });
    expect(await run(check, ctx)).toEqual([]);
  });

  it("fails for a required source the page omits and for a credited source LICENSES.yaml no longer has", async () => {
    const ctx = virtualContext({
      "apps/web/assets/LICENSES.yaml": licenses,
      [PAGE]: "- [Acme Icons](https://icons.acme.com)\n- [Removed Pack](https://removed-pack.com)\n",
    });
    const findings = await run(check, ctx);
    expect(findings.map((f) => [f.key, f.file, f.line])).toEqual([
      ["missing/paper", "apps/web/assets/LICENSES.yaml", 9],
      ["unlisted/removed-pack.com", PAGE, 2],
    ]);
  });
});
