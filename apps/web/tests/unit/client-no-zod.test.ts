import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// zod must never run in the browser. zod 4 calls `new Function("")` when an object schema is built, to probe
// whether eval is allowed; zod catches the error, but under the enforced document CSP the browser still reports
// a `script-src eval` violation (tests/e2e/csp-enforced.spec.ts). It is also ~20 kB of first-load JS.
//
// This walks the import graph from every client entry, the modules Next bundles for the browser:
// - files starting with "use client" (and so every module they import, eagerly or through `import()`, which
//   covers the widgets src/lib/mdx-lazy-widgets.tsx loads lazily),
// - `*.client.ts(x)` islands.
// It fails on any path from one of them to `zod`. Schemas live in server/build-only modules (MDX props are
// validated when the article compiles, request bodies in the API route); the browser side uses plain checks or
// types only (see src/lib/company-tags.ts and src/lib/report-links.ts).
//
// What it cannot see: npm packages that depend on zod themselves (it stops at bare specifiers), imports whose
// names are all types but are written without `type` (counted as runtime imports, which errs on the strict
// side), and modules Next adds to the client bundle by other means. scripts/check-client-zod.mjs, run by
// `npm run size -w web` after a build, searches the real browser chunks and covers those.

const WEB = path.resolve(__dirname, "../..");
const SRC = path.join(WEB, "src");
const EXTENSIONS = ["", ".ts", ".tsx", ".js", ".jsx", "/index.ts", "/index.tsx"];
const FORBIDDEN = /^zod(?:\/|$)/;

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === "generated" || e.name === "node_modules" ? [] : walk(full);
    return /\.(ts|tsx)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) && !e.name.endsWith(".d.ts") ? [full] : [];
  });
}

const isClientModule = (source: string) => /^\s*(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*["']use client["']/.test(source);

function resolveImport(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = path.join(SRC, spec.slice(2));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(from), spec);
  else return null;
  for (const ext of EXTENSIONS) {
    const candidate = base + ext;
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  return null;
}

/** Runtime import specifiers of a module: static imports, re-exports and `import()`; type-only ones skipped. */
function runtimeImports(source: string): string[] {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const specs: string[] = [];
  const statement = /(?:^|[;\n])\s*(import|export)\s+(type\s+)?([^"';]*?\sfrom\s+)?["']([^"']+)["']/g;
  for (const m of code.matchAll(statement)) {
    if (m[2]) continue;
    const clause = m[3] ?? "";
    const named = clause.match(/^\s*\{([^}]*)\}\s*from\s+$/);
    // `import { type A, type B } from "x"` is erased entirely.
    if (named) {
      const parts = named[1]
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean);
      if (parts.length > 0 && parts.every((p) => p.startsWith("type "))) continue;
    }
    // `export` without `from` (a local declaration) never matches: the regex needs a quoted specifier.
    if (m[1] === "export" && !clause) continue;
    specs.push(m[4]);
  }
  for (const m of code.matchAll(/\bimport\(\s*["']([^"']+)["']\s*\)/g)) specs.push(m[1]);
  return specs;
}

/** Every chain from a client entry to zod, as "entry -> ... -> zod". */
function clientPathsToZod(): string[] {
  const files = walk(SRC);
  const entries = files.filter((f) => /\.client\.tsx?$/.test(f) || isClientModule(fs.readFileSync(f, "utf8")));
  const parent = new Map<string, string | null>();
  const queue: string[] = [];
  for (const e of entries) {
    parent.set(e, null);
    queue.push(e);
  }
  const hits: string[] = [];
  const rel = (f: string) => path.relative(WEB, f);
  const chain = (f: string) => {
    const out: string[] = [];
    for (let cur: string | null | undefined = f; cur; cur = parent.get(cur)) out.unshift(rel(cur));
    return out.join(" -> ");
  };
  while (queue.length) {
    const file = queue.shift()!;
    for (const spec of runtimeImports(fs.readFileSync(file, "utf8"))) {
      if (FORBIDDEN.test(spec)) {
        hits.push(`${chain(file)} -> ${spec}`);
        continue;
      }
      const next = resolveImport(file, spec);
      if (!next || parent.has(next)) continue;
      parent.set(next, file);
      queue.push(next);
    }
  }
  return hits;
}

describe("zod stays out of the browser", () => {
  it("reads runtime imports, skipping type-only ones", () => {
    const src = [
      `"use client";`,
      `import { z } from "zod";`,
      `import type { Foo } from "./types";`,
      `import { type A, type B } from "./only-types";`,
      `import { type C, d } from "./mixed";`,
      `export { e } from "./reexport";`,
      `export type { F } from "./type-reexport";`,
      `import "./side-effect";`,
      `// import { g } from "./commented";`,
      `const W = dynamic(() => import("@/components/lazy").then((m) => m.W));`,
    ].join("\n");
    expect(runtimeImports(src)).toEqual(["zod", "./mixed", "./reexport", "./side-effect", "@/components/lazy"]);
  });

  it("no client entry reaches zod", () => {
    expect(clientPathsToZod()).toEqual([]);
  });
});
