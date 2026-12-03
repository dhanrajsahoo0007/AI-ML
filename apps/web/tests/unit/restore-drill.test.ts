import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

// scripts/restore-drill.sh (governance card T-051): the argument and target-safety checks, which run before any
// tool, network or database is touched. The restore itself needs R2, age and Postgres; the owner runs it.

const SCRIPT = path.resolve(__dirname, "../../../../scripts/restore-drill.sh");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "restore-drill-"));
const key = path.join(tmp, "key.txt");
fs.writeFileSync(key, "AGE-SECRET-KEY-NOT-A-REAL-KEY\n");
// A PATH with only the text tools the script needs: no age, psql or pg_restore.
const bin = path.join(tmp, "bin");
fs.mkdirSync(bin);
for (const tool of ["sed", "grep", "head", "cut", "tr", "sort"]) {
  const found = ["/usr/bin", "/bin"].map((d) => path.join(d, tool)).find((p) => fs.existsSync(p));
  if (found) fs.symlinkSync(found, path.join(bin, tool));
}
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

function drill(args: string[], env: Record<string, string> = {}) {
  // Without age, psql and pg_restore on PATH: a check that reached `need age` would fail with "not installed",
  // which the refusals below must come before.
  const result = spawnSync("/bin/bash", [SCRIPT, ...args], {
    encoding: "utf8",
    env: { NODE_ENV: "test", PATH: bin, ...env },
  });
  return { status: result.status, stderr: result.stderr, stdout: result.stdout };
}

describe("restore-drill.sh", () => {
  it("prints its usage", () => {
    const r = drill(["--help"]);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("--target URL");
  });

  it("needs a key file and a target", () => {
    expect(drill([]).status).toBe(2);
    expect(drill(["--key", path.join(tmp, "missing")]).stderr).toContain("does not exist");
    expect(drill(["--key", key]).stderr).toContain("--target");
  });

  it("refuses a remote target unless its host is confirmed", () => {
    const target = "postgres://u:p@ep-cool-name.eu-central-1.aws.neon.tech/neondb?sslmode=require";
    const r = drill(["--key", key, "--target", target]);
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("--confirm-host ep-cool-name.eu-central-1.aws.neon.tech");
    expect(r.stderr).not.toContain(":p@");
    const wrong = drill(["--key", key, "--target", target, "--confirm-host", "ep-other.neon.tech"]);
    expect(wrong.status).toBe(2);
  });

  it("refuses the URL the app or the migrations use", () => {
    const target = "postgres://u:p@127.0.0.1:5432/prod";
    expect(drill(["--key", key, "--target", target], { DATABASE_URL: target }).stderr).toContain("same URL");
    expect(drill(["--key", key, "--target", target], { DATABASE_URL_DIRECT: target }).status).toBe(2);
  });

  it("rejects malformed options", () => {
    const local = ["--key", key, "--target", "postgres://u:p@localhost/scratch"];
    expect(drill([...local, "--object", "../etc/passwd"]).status).toBe(2);
    expect(drill([...local, "--min-rows", "user"]).status).toBe(2);
    expect(drill([...local, "--max-age-days", "two"]).status).toBe(2);
    expect(drill([...local, "--bogus"]).status).toBe(2);
  });

  it("passes the safety checks for a local target and only then looks for its tools", () => {
    const r = drill(["--key", key, "--target", "postgres://u:p@localhost:55432/scratch", "--min-rows", "user=1"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("age is not installed");
  });
});
