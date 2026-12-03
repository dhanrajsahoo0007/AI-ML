import { describe, expect, it } from "vitest";
import check, { spdxAllowed } from "../../../scripts/governance/checks/g-ip-05-licences";
import { run, virtualContext } from "./helpers";

const allowlist = `allow: [MIT, ISC, Apache-2.0]
exceptions:
  - { package: "@img/sharp-*", license: LGPL-3.0-or-later, reason: "Build-time only" }
`;
const lock = (packages: Record<string, unknown>) =>
  JSON.stringify({ name: "root", lockfileVersion: 3, packages: { "": { name: "root" }, ...packages } }, null, 2);

describe("G-IP-05 dependency licences", () => {
  it("evaluates SPDX expressions", () => {
    const allowed = new Set(["MIT", "Apache-2.0"]);
    expect(spdxAllowed("MIT", allowed)).toBe(true);
    expect(spdxAllowed("(MIT OR GPL-3.0)", allowed)).toBe(true);
    expect(spdxAllowed("MIT AND GPL-3.0", allowed)).toBe(false);
    expect(spdxAllowed("(Apache-2.0 AND MIT) OR GPL-2.0", allowed)).toBe(true);
    expect(spdxAllowed("Apache-2.0 WITH LLVM-exception", allowed)).toBe(true);
    expect(spdxAllowed("UNKNOWN", allowed)).toBe(false);
  });

  it("passes when every package is allowed or an exception (workspaces are skipped)", async () => {
    const ctx = virtualContext({
      "governance/license-allowlist.yaml": allowlist,
      "package-lock.json": lock({
        "apps/web": { version: "0.1.0" },
        "node_modules/web": { resolved: "apps/web", link: true },
        "node_modules/a": { license: "MIT" },
        "node_modules/b": { license: "(MIT OR CC0-1.0)" },
        "node_modules/@img/sharp-libvips-x64": { license: "LGPL-3.0-or-later" },
      }),
    });
    expect(await run(check, ctx)).toEqual([]);
  });

  it("fails for a licence outside the allowlist, a missing licence and an exception whose licence changed", async () => {
    const ctx = virtualContext({
      "governance/license-allowlist.yaml": allowlist,
      "package-lock.json": lock({
        "node_modules/gpl-lib": { license: "GPL-3.0" },
        "node_modules/a/node_modules/no-licence": {},
        "node_modules/@img/sharp-x64": { license: "GPL-2.0" },
      }),
    });
    const findings = await run(check, ctx);
    expect(findings.map((f) => f.key)).toEqual(["@img/sharp-x64@GPL-2.0", "gpl-lib@GPL-3.0", "no-licence@UNKNOWN"]);
    expect(findings[0].message).toMatch(/exception .* is for LGPL-3.0-or-later/);
    expect(findings.every((f) => f.file === "package-lock.json" && typeof f.line === "number")).toBe(true);
  });
});
