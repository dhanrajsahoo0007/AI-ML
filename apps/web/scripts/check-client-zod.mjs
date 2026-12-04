// Fails when a browser chunk of the last build contains zod. Runs before size-limit in `npm run size -w web`.
//
// zod 4 calls `new Function("")` when an object schema is built, to probe whether eval is allowed; under the
// enforced document CSP that is a `script-src eval` violation (tests/e2e/csp-enforced.spec.ts). The fast guard is
// tests/unit/client-no-zod.test.ts, which walks our import graph from every client entry; this one looks at what
// the build really shipped, so it also sees zod arriving through an npm package or a module Next pulled in by other
// means. It only sees the profile that was built last (CI runs it on the production profile).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// zod's internal class names (`$ZodObject`, `$ZodType`, ...) survive minification as strings; so do its issue
// codes, which no other dependency of ours uses together.
/** @param {string} source */
export function looksLikeZod(source) {
  return /\$Zod[A-Z]/.test(source) || (source.includes("invalid_type") && source.includes("too_small"));
}

/** @param {string} dir @returns {string[]} */
function jsFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return jsFiles(full);
    return e.name.endsWith(".js") ? [full] : [];
  });
}

/** @param {string} staticDir @returns {string[]} */
export function zodChunks(staticDir) {
  return jsFiles(staticDir).filter((f) => looksLikeZod(fs.readFileSync(f, "utf8")));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const staticDir = path.join(web, ".next", "static");
  if (!fs.existsSync(staticDir)) {
    console.error(`check-client-zod: ${staticDir} not found. Run \`npm run build\` first.`);
    process.exit(1);
  }
  const hits = zodChunks(staticDir);
  if (hits.length > 0) {
    console.error("check-client-zod: zod is in browser chunks (it trips the enforced CSP; keep schemas server-side):");
    for (const f of hits) console.error(`  ${path.relative(web, f)}`);
    console.error("Find the importing client module with `npx vitest run tests/unit/client-no-zod.test.ts`.");
    process.exit(1);
  }
  console.log(`check-client-zod: no zod in ${jsFiles(staticDir).length} browser chunks`);
}
