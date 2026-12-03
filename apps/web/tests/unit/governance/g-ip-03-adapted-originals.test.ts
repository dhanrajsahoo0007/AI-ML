import { describe, expect, it } from "vitest";
import check from "../../../scripts/governance/checks/g-ip-03-adapted-originals";
import { run, virtualContext } from "./helpers";

const A = "apps/web/assets/diagrams/animated";
const assets = {
  [`${A}/own.ts`]: "export default {};\n",
  [`${A}/own.meta.yaml`]: "source: original\ncaption: How a queue works.\n",
  [`${A}/licensed.ts`]: "export default {};\n",
  [`${A}/licensed.meta.yaml`]: "source: some-paper\ncaption: Adapted from Doe (2020), Figure 1.\n",
};

describe("G-IP-03 adapted figures marked original", () => {
  it("has no baseline: adapted figures were redrawn as our own or credited (T-031)", () => {
    expect(check.baseline).toBe(false);
  });

  it("passes when only licensed figures say they are adapted", async () => {
    const ctx = virtualContext({
      ...assets,
      "apps/web/content/a.mdx":
        '<AnimatedDiagram name="licensed" caption="Adapted from Doe (2020), Figure 1." />\n\n<AnimatedDiagram name="own" caption="Ours." />\n\nThe paper\'s Figure 2 of the appendix is different.\n',
    });
    expect(await run(check, ctx)).toEqual([]);
  });

  it("fails for an original asset whose caption, MDX tag or neighbouring line says it is adapted", async () => {
    const ctx = virtualContext({
      ...assets,
      [`${A}/copied.ts`]: "export default {};\n",
      [`${A}/copied.meta.yaml`]: "source: original\ncaption: Redrawn from Roe (2019).\n",
      "apps/web/content/b.mdx":
        'Intro.\n\n<AnimatedDiagram\n  name="own"\n  caption="Queues. Figure 3 in Roe (2019)."\n/>\n\nSee also:\n\n<AnimatedDiagram name="own" />\nThis diagram is adapted from Roe (2019).\n',
    });
    const findings = await run(check, ctx);
    expect(findings.map((f) => [f.key, f.file, f.line])).toEqual([
      ["sidecar/diagrams/animated/copied", `${A}/copied.meta.yaml`, undefined],
      ["content/b.mdx/diagrams/animated/own", "apps/web/content/b.mdx", 3],
      ["content/b.mdx/diagrams/animated/own", "apps/web/content/b.mdx", 10],
    ]);
  });
});
