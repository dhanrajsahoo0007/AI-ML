import { describe, expect, it } from "vitest";
import { cycloneDx } from "../../../scripts/governance/sbom";

describe("SBOM (CycloneDX from package-lock.json)", () => {
  it("lists every installed package once with its licence, purl and hash; skips workspaces", () => {
    const bom = cycloneDx(
      {
        name: "root",
        version: "1.0.0",
        packages: {
          "": { name: "root" },
          "apps/web": { version: "0.1.0" },
          "node_modules/web": { link: true },
          "node_modules/@scope/a": { version: "1.2.3", license: "MIT", integrity: "sha512-AAEC" },
          "node_modules/x/node_modules/@scope/a": { version: "1.2.3", license: "MIT" },
          "node_modules/b": { version: "2.0.0", license: "(MIT OR Apache-2.0)", dev: true },
          "node_modules/c": { version: "3.0.0" },
        },
      },
      { timestamp: "2026-12-03T00:00:00.000Z", serial: "00000000-0000-4000-8000-000000000000" }
    );
    expect(bom).toMatchObject({ bomFormat: "CycloneDX", specVersion: "1.5", version: 1 });
    expect(bom.metadata.component).toEqual({ type: "application", name: "root", version: "1.0.0" });
    expect(bom.components).toEqual([
      {
        type: "library",
        "bom-ref": "pkg:npm/%40scope/a@1.2.3",
        name: "@scope/a",
        version: "1.2.3",
        purl: "pkg:npm/%40scope/a@1.2.3",
        scope: "required",
        licenses: [{ license: { id: "MIT" } }],
        hashes: [{ alg: "SHA-512", content: "000102" }],
      },
      expect.objectContaining({ name: "b", scope: "optional", licenses: [{ expression: "(MIT OR Apache-2.0)" }] }),
      expect.not.objectContaining({ licenses: expect.anything() }),
    ]);
  });
});
