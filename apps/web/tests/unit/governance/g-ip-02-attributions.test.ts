import { describe, expect, it } from "vitest";
import check from "../../../scripts/governance/checks/g-ip-02-attributions";
import { attributionsMarkdown } from "../../../src/features/pages/attributions";
import { licensesSchema } from "../../../src/lib/asset-schema";
import yaml from "js-yaml";
import { run, virtualContext } from "./helpers";

const entry = (key: string, name: string, url: string, required: boolean, extra = "") => `${key}:
  name: ${name}
  url: ${url}
  license: MIT
  licenseUrl: ${url}/license
  usedFor: [fixture]
  attributionRequired: ${required}
  attribution: ${name}, MIT.
${extra}`;
const licenses =
  entry("icons", "Acme Icons", "https://icons.acme.com", true, "  trademarks: Acme is a trademark of Acme Inc.\n") +
  entry("font", "Sans Font", "https://font.org", true, "  licenseFile: licenses/sans.txt\n") +
  entry("free", "Free Pack", "https://free.org", false);
const PAGE = "apps/web/content/pages/legal/attributions.mdx";
const LOADER = "apps/web/src/features/pages/page-doc.tsx";
const GENERATING_LOADER = "const list = attributionsMarkdown(licenses, read);\n";

describe("G-IP-02 attributions", () => {
  it("has no baseline: the page is generated from LICENSES.yaml (T-032)", () => {
    expect(check.baseline).toBe(false);
  });

  it("passes when the loader appends the generated list, licence files exist and the intro links only listed sources", async () => {
    const ctx = virtualContext({
      "apps/web/assets/LICENSES.yaml": licenses,
      "apps/web/licenses/sans.txt": "SIL OPEN FONT LICENSE Version 1.1",
      [LOADER]: GENERATING_LOADER,
      [PAGE]: "Thanks to [Acme Icons](https://icons.acme.com/).\n\n```\n[Old](https://old.example-pack.com)\n```\n",
    });
    expect(await run(check, ctx)).toEqual([]);
  });

  it("fails when the list is not generated, a licence file is missing or the intro credits an unlisted source", async () => {
    const ctx = virtualContext({
      "apps/web/assets/LICENSES.yaml": licenses,
      [LOADER]: "export const loadPageDoc = () => null;\n",
      [PAGE]: "- [Acme Icons](https://icons.acme.com)\n- [Removed Pack](https://removed-pack.com)\n",
    });
    const findings = await run(check, ctx);
    expect(findings.map((f) => [f.key, f.file, f.line])).toEqual([
      ["page/not-generated", LOADER, undefined],
      ["license-file/font", "apps/web/assets/LICENSES.yaml", 10],
      ["unlisted/removed-pack.com", PAGE, 2],
    ]);
  });
});

describe("attributionsMarkdown", () => {
  const parsed = licensesSchema.parse(yaml.load(licenses));

  it("lists every entry with its link, licence, attribution, trademarks and licence text", () => {
    const md = attributionsMarkdown(parsed, (file) => (file === "licenses/sans.txt" ? "OFL text {x} <y>" : null));
    for (const name of ["Acme Icons", "Sans Font", "Free Pack"]) expect(md).toContain(`### ${name}`);
    expect(md).toContain("[icons.acme.com](https://icons.acme.com)");
    expect(md).toContain("[MIT](https://icons.acme.com/license)");
    expect(md).toContain("Acme Icons, MIT.");
    expect(md).toContain("**Trademarks.** Acme is a trademark of Acme Inc.");
    // Licence text goes in a code fence, where braces and angle brackets are literal.
    expect(md).toMatch(/<summary>Full licence text<\/summary>\n\n```text\nOFL text \{x\} <y>\n```/);
  });

  it("escapes MDX syntax in register text and says when a licence file is missing", () => {
    const odd = licensesSchema.parse({
      x: {
        name: "A <b> {c}",
        url: "https://x.org",
        license: "MIT",
        usedFor: ["u"],
        attributionRequired: true,
        attribution: "a*b",
        licenseFile: "nope.txt",
      },
    });
    const md = attributionsMarkdown(odd, () => null);
    expect(md).toContain("### A \\<b\\> \\{c\\}");
    expect(md).toContain("a\\*b");
    expect(md).toContain("The full licence text is missing (nope.txt).");
  });
});
