// G-PR-01: every cookie and browser-storage key the code sets is in governance/data-inventory.yaml, and every key
// listed there still exists in the code. A key is a quoted `tts_…` literal in apps/web/src (tests excluded), or a
// name listed under `extraKeys`. Keys a library names (`managedBy`, e.g. better-auth's session cookies) are not
// string literals in our code, so only the first direction applies to them.
import { isTestFile } from "../text";
import { escapeRegExp, finding, lineOf, type Check, type Finding } from "../types";

const REGISTER = "governance/data-inventory.yaml";
const KEY_LITERAL = /["'`](tts_[a-z0-9_]+)["'`]/g;
const CODE = /\.(ts|tsx|js|mjs)$/;

const check: Check = {
  id: "G-PR-01",
  area: "privacy",
  title: "Cookie and storage keys in code match the data inventory",
  severity: "error",
  modes: ["pr", "release", "scheduled"],
  baseline: false,
  run(ctx) {
    const inventory = ctx.registers.dataInventory;
    if (!inventory) return [];
    const extra = inventory.extraKeys ?? [];
    const literal = new RegExp(
      [KEY_LITERAL.source, ...extra.map((k) => `["'\`](${escapeRegExp(k)})["'\`]`)].join("|"),
      "g"
    );

    // First place each key appears in the code.
    const inCode = new Map<string, { file: string; line: number }>();
    const files = ctx
      .trackedFiles()
      .filter((f) => f.startsWith(`${ctx.appDir}/src/`) && CODE.test(f) && !isTestFile(f));
    for (const file of files) {
      const lines = (ctx.read(file) ?? "").split("\n");
      lines.forEach((text, i) => {
        if (/^\s*(\/\/|\*|\/\*)/.test(text)) return; // comments name keys too; only code counts
        for (const m of text.matchAll(literal)) {
          const key = m.slice(1).find((g) => g !== undefined)!;
          if (!inCode.has(key)) inCode.set(key, { file, line: i + 1 });
        }
      });
    }

    const listed = new Set(inventory.storage.map((s) => s.key));
    const registerText = ctx.read(REGISTER);
    const findings: Finding[] = [];
    for (const [key, where] of [...inCode].sort(([a], [b]) => a.localeCompare(b))) {
      if (listed.has(key)) continue;
      findings.push(
        finding(check, {
          key: `code/${key}`,
          file: where.file,
          line: where.line,
          message: `storage key "${key}" is used in the code but is not in ${REGISTER}`,
          fix: `Add "${key}" under storage in ${REGISTER} (kind, purpose, lifetime, essential, setIn) and to the privacy page's cookie table`,
        })
      );
    }
    for (const item of inventory.storage) {
      if (item.managedBy || inCode.has(item.key)) continue;
      if (!item.key.startsWith("tts_") && !extra.includes(item.key)) continue; // not a key this check can see
      findings.push(
        finding(check, {
          key: `inventory/${item.key}`,
          file: REGISTER,
          line: lineOf(registerText, new RegExp(`key:\\s*["']?${escapeRegExp(item.key)}["']?\\s*$`)),
          message: `${REGISTER} lists "${item.key}", but no code in ${ctx.appDir}/src sets or reads it any more`,
          fix: `Remove the entry (and its row on the privacy page), or set managedBy if a library names it`,
        })
      );
    }
    return findings;
  },
};

export default check;
