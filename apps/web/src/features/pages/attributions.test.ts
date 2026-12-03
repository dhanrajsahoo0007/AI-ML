import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { licensesSchema } from "@/lib/asset-schema";
import { loadPageDoc } from "./page-doc";

// /legal/attributions is generated from assets/LICENSES.yaml at build time (governance T-032).
describe("the attributions page (real register)", () => {
  const licenses = licensesSchema.parse(yaml.load(fs.readFileSync(path.join("assets", "LICENSES.yaml"), "utf8")));

  it("compiles and lists every register entry, its attribution and every licence file", async () => {
    const html = renderToStaticMarkup((await loadPageDoc("legal/attributions")).body);
    for (const entry of Object.values(licenses)) {
      expect(html, entry.name).toContain(entry.url);
      if (entry.licenseFile) expect(fs.existsSync(entry.licenseFile), entry.licenseFile).toBe(true);
    }
    expect(html).not.toContain("full licence text is missing");
    expect(html).not.toContain("Plus Jakarta Sans");
  });

  it("records the fonts that ship, under their real licences", () => {
    expect(licenses.inter?.license).toBe("OFL-1.1");
    expect(licenses["jetbrains-mono"]?.license).toBe("OFL-1.1");
    expect(licenses.katex?.license).toBe("MIT");
  });
});
