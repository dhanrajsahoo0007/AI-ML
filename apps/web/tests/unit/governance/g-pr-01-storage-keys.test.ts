import { describe, expect, it } from "vitest";
import check from "../../../scripts/governance/checks/g-pr-01-storage-keys";
import { run, virtualContext } from "./helpers";

const storage = (key: string, kind: string, extra = "") => `  - key: ${key}
    kind: ${kind}
    purpose: "Fixture"
    lifetime: 1 day
    essential: true
    setIn: apps/web/src/a.ts
${extra}`;
const inventory = (items: string[]) => `storage:
${items.join("")}extraKeys: [theme]
tables: []
`;

const code = {
  "apps/web/src/a.ts": 'document.cookie = "tts_pass=1";\nlocalStorage.setItem("theme", t);\n',
  "apps/web/src/b.tsx": "// tts_comment_only is only named in a comment: `tts_comment_only`\nconst k = 'tts_pass';\n",
  "apps/web/src/a.test.ts": 'const k = "tts_test_only";\n',
};

describe("G-PR-01 storage keys", () => {
  it("passes when every key in the code is listed and every listed key is in the code", async () => {
    const ctx = virtualContext({
      ...code,
      "governance/data-inventory.yaml": inventory([
        storage("tts_pass", "cookie"),
        storage("theme", "localStorage"),
        storage("tts.session_token", "cookie", "    managedBy: better-auth\n"),
      ]),
    });
    expect(await run(check, ctx)).toEqual([]);
  });

  it("fails for a key missing from the inventory and for a listed key the code no longer has", async () => {
    const ctx = virtualContext({
      ...code,
      "apps/web/src/c.ts": 'sessionStorage.setItem("tts_new_key", "1");\n',
      "governance/data-inventory.yaml": inventory([
        storage("tts_pass", "cookie"),
        storage("theme", "localStorage"),
        storage("tts_gone", "localStorage"),
      ]),
    });
    const findings = await run(check, ctx);
    expect(findings.map((f) => [f.key, f.file, f.line])).toEqual([
      ["code/tts_new_key", "apps/web/src/c.ts", 1],
      ["inventory/tts_gone", "governance/data-inventory.yaml", 14],
    ]);
  });
});
