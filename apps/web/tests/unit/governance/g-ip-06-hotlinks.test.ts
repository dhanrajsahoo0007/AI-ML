import { describe, expect, it } from "vitest";
import check from "../../../scripts/governance/checks/g-ip-06-hotlinks";
import { run, vendorYaml, virtualContext } from "./helpers";

const vendors = vendorYaml("cdn", ["cdn.vendor.com"]);

describe("G-IP-06 hotlinks", () => {
  it("passes for vendor hosts, the site's domain, example hosts and URLs inside code or plain links", async () => {
    const ctx = virtualContext({
      "governance/vendors.yaml": vendors,
      "apps/web/content/a.mdx":
        '![logo](https://cdn.vendor.com/x.png)\n\n![own](https://www.fixture.test/a.png)\n\nRead [the post](https://blog.other.com/post.png).\n\n```html\n<img src="https://evil.org/x.png">\n```\n\nInline `<script src="https://evil.org/x.js"></script>`.\n',
      "apps/web/src/a.ts":
        'const photo = "https://files.brightpost.example/a.jpg";\nconst api = "https://api.other.com/v1";\n',
      "apps/web/src/a.test.ts": 'const x = "https://evil.org/x.js";\n',
    });
    expect(await run(check, ctx)).toEqual([]);
  });

  it("fails for images, scripts, styles and fonts loaded from other hosts", async () => {
    const ctx = virtualContext({
      "governance/vendors.yaml": vendors,
      "apps/web/content/a.mdx":
        'Text\n\n![chart](https://images.other.com/c.png)\n\n<img src="https://pics.other.net/p.jpg" alt="" />\n',
      "apps/web/src/b.tsx":
        'export const s = <script src="https://js.other.io/t.js" />;\nconst f = "https://fonts.other.dev/i.woff2";\n',
      "apps/web/src/c.css": "@font-face { src: url(https://fonts.other.dev/j.woff2); }\n",
    });
    const findings = await run(check, ctx);
    expect(findings.map((f) => [f.key, f.line])).toEqual([
      ["apps/web/content/a.mdx:images.other.com", 3],
      ["apps/web/content/a.mdx:pics.other.net", 5],
      ["apps/web/src/b.tsx:js.other.io", 1],
      ["apps/web/src/b.tsx:fonts.other.dev", 2],
      ["apps/web/src/c.css:fonts.other.dev", 1],
    ]);
  });
});
