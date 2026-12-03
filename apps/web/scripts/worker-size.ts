import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";

// Worker bundle size gate (governance T-055, finding A10). Run after `opennextjs-cloudflare build` on the output of
// `wrangler deploy --dry-run --outdir <dir>` (what wrangler would upload), in deploy.yml and preview.yml:
//
//   npm run worker:size -w web -- <dir>
//
// Cloudflare refuses a Worker larger than 10 MB after compression (paid plan; 3 MB on free). The upload is
// measured as the sum of each module's gzip size (source maps excluded: they don't count towards the limit), which
// slightly overstates what Cloudflare measures. Fails above WORKER_GZIP_BUDGET_BYTES, warns above 80 % of it.
//
// The budget: no OpenNext build was available when this gate was written, so it is the paid limit minus a 10 %
// margin, not "today's size + 20 %" as the plan asks. TODO(owner): after the first CI run prints the real size,
// lower the budget to about 1.2 × that size so growth is caught long before the hard limit.

export const WORKER_GZIP_BUDGET_BYTES = 9_000_000;

/** Files wrangler uploads as Worker modules; everything else in the dry-run directory is ignored. */
const MODULE = /\.(?:m?js|cjs|wasm|bin|txt|html|json)$/;

export interface WorkerSize {
  files: { file: string; bytes: number; gzipBytes: number }[];
  bytes: number;
  gzipBytes: number;
}

export function measureWorker(dir: string): WorkerSize {
  const files: WorkerSize["files"] = [];
  const walk = (d: string) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (MODULE.test(entry.name) && !entry.name.endsWith(".map")) {
        const content = fs.readFileSync(full);
        files.push({ file: path.relative(dir, full), bytes: content.length, gzipBytes: gzipSync(content).length });
      }
    }
  };
  walk(dir);
  files.sort((a, b) => b.gzipBytes - a.gzipBytes);
  return {
    files,
    bytes: files.reduce((n, f) => n + f.bytes, 0),
    gzipBytes: files.reduce((n, f) => n + f.gzipBytes, 0),
  };
}

export type Verdict = "ok" | "warn" | "over";

export function verdict(gzipBytes: number, budget: number = WORKER_GZIP_BUDGET_BYTES): Verdict {
  if (gzipBytes > budget) return "over";
  return gzipBytes > budget * 0.8 ? "warn" : "ok";
}

const mb = (n: number) => `${(n / 1_000_000).toFixed(2)} MB`;

export function report(size: WorkerSize, budget: number = WORKER_GZIP_BUDGET_BYTES): string[] {
  const lines = [
    `Worker upload: ${mb(size.bytes)} raw, ${mb(size.gzipBytes)} gzipped (budget ${mb(budget)}, ${Math.round(
      (100 * size.gzipBytes) / budget
    )} %) in ${size.files.length} module(s)`,
  ];
  for (const f of size.files.slice(0, 5)) lines.push(`  ${mb(f.gzipBytes)} gzipped  ${f.file}`);
  return lines;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2];
  if (!dir || !fs.existsSync(dir)) {
    console.error("worker:size: pass the directory of `wrangler deploy --dry-run --outdir <dir>`");
    process.exit(2);
  }
  const size = measureWorker(dir);
  if (size.files.length === 0) {
    console.error(`worker:size: no Worker modules in ${dir}`);
    process.exit(2);
  }
  const lines = report(size);
  for (const line of lines) console.log(line);
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Worker size\n\n${lines[0]}\n`);
  }
  switch (verdict(size.gzipBytes)) {
    case "over":
      console.log(
        `::error title=Worker too large::${mb(size.gzipBytes)} gzipped is over the ${mb(WORKER_GZIP_BUDGET_BYTES)} budget (scripts/worker-size.ts); Cloudflare refuses Workers over 10 MB compressed.`
      );
      process.exit(1);
      break;
    case "warn":
      console.log(`::warning title=Worker size::${mb(size.gzipBytes)} gzipped is over 80 % of the budget.`);
      break;
    case "ok":
      break;
  }
}
