import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Governance T-063: every variable the code and the workflows read is named (never valued) in an .env.example and
// in the root AGENTS.md, so the owner can set up an environment from the documents alone.

const root = path.resolve(__dirname, "../../../..");
const web = path.join(root, "apps/web");
const read = (p: string) => fs.readFileSync(p, "utf8");

function files(dir: string, test: RegExp): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === "generated" || e.name === "node_modules" ? [] : files(p, test);
    return test.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [p] : [];
  });
}

/** Names in an .env.example: `NAME=` lines. */
const exampleNames = (file: string) => new Set([...read(file).matchAll(/^([A-Z][A-Z0-9_]+)=$/gm)].map((m) => m[1]!));

/** Values are never filled in. */
const filledLines = (file: string) =>
  read(file)
    .split("\n")
    .filter((l) => /^[A-Z][A-Z0-9_]+=.+/.test(l));

// Set by next.config.ts at build for the app itself, by tools, or Cloudflare bindings (not variables).
const NOT_SETTINGS = new Set([
  "NODE_ENV",
  "NEXT_RUNTIME",
  "CI",
  "VITEST",
  "INIT_CWD",
  "GITHUB_STEP_SUMMARY",
  "NEXT_PUBLIC_X",
  "FEATURES_YAML",
  "SECTIONS_YAML",
  "SECTION_NAV",
  "HEADER_NAV",
  "SEARCH_INDEX",
  "PRACTICE_IDS",
  "PAYWALL",
  "SECTIONS_PREBUILD_DONE",
  "DEV_RUNTIME_DATA_DONE",
  "HYPERDRIVE",
  "ANALYTICS",
  "EMAIL_QUEUE",
  "ASSETS",
  "NEXT_INC_CACHE_R2_BUCKET",
  "MEDIA_PUBLIC",
  "MEDIA_PRIVATE",
]);

function namesReadByApp(): Set<string> {
  const sources = [
    ...files(path.join(web, "src"), /\.(ts|tsx|mjs)$/),
    ...files(path.join(web, "scripts"), /\.(ts|mjs)$/),
    path.join(web, "next.config.ts"),
    path.join(web, "worker.mjs"),
  ];
  const names = new Set<string>();
  for (const file of sources) {
    const text = read(file);
    for (const m of text.matchAll(/\b(?:process\.)?env\??\.([A-Z][A-Z0-9_]{2,})\b/g)) names.add(m[1]!);
    for (const m of text.matchAll(/\benv\[["']([A-Z][A-Z0-9_]{2,})["']\]/g)) names.add(m[1]!);
  }
  // Keys of the zod env schemas (read from an env object passed in).
  for (const file of ["src/features/auth/config.ts", "src/server/env.ts", "src/server/edge/env.ts"]) {
    for (const m of read(path.join(web, file)).matchAll(/^\s+([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+):/gm)) names.add(m[1]!);
  }
  for (const n of [...names]) if (NOT_SETTINGS.has(n) || /^RL_/.test(n)) names.delete(n);
  return names;
}

function namesReadByWorkflows(): Set<string> {
  const names = new Set<string>();
  for (const file of files(path.join(root, ".github/workflows"), /\.yml$/)) {
    for (const m of read(file).matchAll(/\b(?:secrets|vars)\.([A-Z][A-Z0-9_]+)/g)) names.add(m[1]!);
  }
  return names;
}

describe(".env.example files (names only)", () => {
  const appExample = path.join(web, ".env.example");
  const rootExample = path.join(root, ".env.example");

  it("never hold a value", () => {
    expect(filledLines(appExample)).toEqual([]);
    expect(filledLines(rootExample)).toEqual([]);
  });

  it("apps/web/.env.example names every variable the app reads", () => {
    const listed = exampleNames(appExample);
    expect([...namesReadByApp()].filter((n) => !listed.has(n)).sort()).toEqual([]);
  });

  it("the root .env.example names every secret and variable the workflows read", () => {
    const listed = exampleNames(rootExample);
    expect([...namesReadByWorkflows()].filter((n) => !listed.has(n)).sort()).toEqual([]);
  });

  it("the root AGENTS.md names every one of them", () => {
    const agents = read(path.join(root, "AGENTS.md"));
    const all = [...exampleNames(appExample), ...exampleNames(rootExample)].filter((n) => !n.startsWith("GUARD_"));
    expect(all.filter((n) => !new RegExp(`\\b${n}\\b`).test(agents)).sort()).toEqual([]);
  });
});
