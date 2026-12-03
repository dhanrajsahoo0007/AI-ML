import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { measureWorker, verdict, WORKER_GZIP_BUDGET_BYTES } from "../../scripts/worker-size";

// The Worker size gate (governance T-055): what it counts, and when it fails.

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "worker-size-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

fs.writeFileSync(path.join(dir, "worker.js"), "export default {};\n".repeat(1000));
fs.mkdirSync(path.join(dir, "chunks"));
fs.writeFileSync(path.join(dir, "chunks", "a.wasm"), crypto.randomBytes(4096));
fs.writeFileSync(path.join(dir, "worker.js.map"), "x".repeat(100_000));
fs.writeFileSync(path.join(dir, "README.md"), "not uploaded");

describe("worker size gate", () => {
  it("sums the gzip size of the uploaded modules, not source maps or other files", () => {
    const size = measureWorker(dir);
    expect(size.files.map((f) => f.file).sort()).toEqual([path.join("chunks", "a.wasm"), "worker.js"]);
    // Repetitive JS compresses well; random bytes don't.
    const js = size.files.find((f) => f.file === "worker.js")!;
    expect(js.gzipBytes).toBeLessThan(js.bytes / 10);
    expect(size.gzipBytes).toBe(size.files.reduce((n, f) => n + f.gzipBytes, 0));
  });

  it("fails over the budget and warns above 80 % of it", () => {
    expect(verdict(1_000, 10_000)).toBe("ok");
    expect(verdict(8_500, 10_000)).toBe("warn");
    expect(verdict(10_001, 10_000)).toBe("over");
    // Under Cloudflare's 10 MB compressed limit for paid Workers, with a margin.
    expect(WORKER_GZIP_BUDGET_BYTES).toBeLessThan(10_000_000);
  });

  it("the CLI passes a small bundle and refuses a missing directory", () => {
    const run = (arg: string) =>
      spawnSync(process.execPath, ["--import", "./scripts/ts-hooks.mjs", "scripts/worker-size.ts", arg], {
        cwd: path.resolve(__dirname, "../.."),
        encoding: "utf8",
        env: { ...process.env, GITHUB_STEP_SUMMARY: "" },
      });
    const ok = run(dir);
    expect(ok.status).toBe(0);
    expect(ok.stdout).toContain("gzipped (budget 9.00 MB");
    expect(run(path.join(dir, "missing")).status).toBe(2);
  });
});
