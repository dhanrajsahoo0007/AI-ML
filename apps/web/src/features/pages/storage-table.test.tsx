import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { loadPageDoc } from "./page-doc";
import { readDataInventory, storageRows } from "./storage-table";

// T-046: the privacy page's cookie and storage table is the register, nothing more and nothing less.

interface RegisterEntry {
  key: string;
  kind: string;
  purpose: string;
  lifetime: string;
  essential: boolean;
  devOnly?: boolean;
}

const register = (
  yaml.load(fs.readFileSync(path.resolve(process.cwd(), "../../governance/data-inventory.yaml"), "utf8")) as {
    storage: RegisterEntry[];
  }
).storage;
const live = register.filter((s) => !s.devOnly);

const decode = (html: string) =>
  html
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .trim();

/** Cells of every body row of the first table marked data-testid="storage-table". */
function renderedRows(html: string): string[][] {
  const table = /<table data-testid="storage-table">([\s\S]*?)<\/table>/.exec(html)?.[1];
  if (!table) throw new Error("no storage table in the rendered page");
  const body = /<tbody>([\s\S]*?)<\/tbody>/.exec(table)![1];
  return [...body.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((row) =>
    [...row[1].matchAll(/<td>([\s\S]*?)<\/td>/g)].map((cell) => decode(cell[1]))
  );
}

describe("privacy page storage table", () => {
  it("has one row per register entry that the live site can set, in register order", () => {
    expect(live.length).toBeGreaterThan(5);
    expect(storageRows(readDataInventory())).toEqual(
      live.map((s) => ({
        name: s.key,
        type: { cookie: "Cookie", localStorage: "Local storage", sessionStorage: "Session storage" }[s.kind],
        purpose: s.purpose,
        lifetime: s.lifetime,
        necessary: s.essential ? "Yes" : "No",
      }))
    );
  });

  it("renders on /legal/privacy exactly as the register says", async () => {
    const doc = await loadPageDoc("legal/privacy");
    const rows = renderedRows(renderToStaticMarkup(doc.body));
    expect(rows).toEqual(
      live.map((s) => [
        s.key,
        { cookie: "Cookie", localStorage: "Local storage", sessionStorage: "Session storage" }[s.kind],
        s.purpose,
        s.lifetime,
        s.essential ? "Yes" : "No",
      ])
    );
  });

  it("is not hand-listed in the page source any more", () => {
    const source = fs.readFileSync(path.resolve(process.cwd(), "content/pages/legal/privacy.mdx"), "utf8");
    expect(source).toContain("<StorageTable />");
    for (const s of register) {
      // Keys like tts_region or tts.session_token anywhere; a plain word such as `theme` only as a code span.
      const listed = /[._]/.test(s.key) ? source.includes(s.key) : source.includes(`\`${s.key}\``);
      expect(listed, s.key).toBe(false);
    }
  });

  it("fails loudly on a register that doesn't parse", () => {
    expect(() => storageRows({ storage: [{ key: "x" }] })).toThrow();
  });
});
