import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import yaml from "js-yaml";
import { describe, expect, it } from "vitest";

// CI trust boundaries (security review M4, M5). actionlint checks syntax; this checks who gets which secret.

const dir = path.resolve(__dirname, "../../../../.github/workflows");
type Step = { uses?: string; run?: string; with?: Record<string, unknown>; env?: Record<string, string> };
type Job = { if?: string; environment?: unknown; permissions?: unknown; steps?: Step[]; env?: Record<string, string> };
type Workflow = { on: Record<string, unknown>; jobs: Record<string, Job> };
const load = (file: string) => yaml.load(fs.readFileSync(path.join(dir, file), "utf8")) as Workflow;
const raw = (file: string) => fs.readFileSync(path.join(dir, file), "utf8");

describe("preview: PR code never meets the deploy token (M4)", () => {
  it("builds on pull_request without secrets or an environment", () => {
    const wf = load("preview.yml");
    expect(Object.keys(wf.on)).toEqual(["pull_request"]);
    expect(raw("preview.yml")).not.toMatch(/secrets\./);
    for (const job of Object.values(wf.jobs)) expect(job.environment).toBeUndefined();
  });

  it("deploys from workflow_run with the default branch's code, never the PR head, and never for forks", () => {
    const wf = load("preview-deploy.yml");
    expect(Object.keys(wf.on)).toEqual(["workflow_run"]);
    const job = wf.jobs.deploy!;
    expect(job.if).toContain("head_repository.full_name == github.repository");
    const checkouts = job.steps!.filter((s) => s.uses?.startsWith("actions/checkout@"));
    expect(checkouts).toHaveLength(1);
    // No `ref:` means the default branch for workflow_run.
    expect(checkouts[0]!.with?.ref).toBeUndefined();
    expect(job.steps!.some((s) => s.run?.includes("npm ci --ignore-scripts"))).toBe(true);
    // The artifact's compiled config (PR code) is removed before populateCache would import it.
    const text = raw("preview-deploy.yml");
    expect(text.indexOf("open-next.config.edge.mjs")).toBeGreaterThan(-1);
    expect(text.indexOf("rm -f apps/web/.open-next/.build/open-next.config.edge.mjs")).toBeLessThan(
      text.indexOf("populateCache remote")
    );
  });
});

describe("newsletter-send runs only from main (M5)", () => {
  it("guards every job that gets production secrets", () => {
    const wf = load("newsletter-send.yml");
    for (const [name, job] of Object.entries(wf.jobs)) {
      if (job.environment === "production") expect(job.if, name).toContain("github.ref == 'refs/heads/main'");
    }
    expect(wf.jobs.refuse?.if).toBe("github.ref != 'refs/heads/main'");
    expect(wf.jobs.refuse?.environment).toBeUndefined();
  });
});

// Every workflow (T-050 to T-055): least privilege at the top, actions pinned by commit, and the production
// environment (and so its secrets) reachable only from main.
const workflowFiles = fs.readdirSync(dir).filter((f) => f.endsWith(".yml"));

describe("every workflow", () => {
  it.each(workflowFiles)("%s has top-level permissions and pins every action by commit SHA", (file) => {
    const wf = load(file) as Workflow & { permissions?: unknown };
    expect(wf.permissions, file).toBeDefined();
    for (const job of Object.values(wf.jobs)) {
      for (const step of job.steps ?? []) if (step.uses) expect(step.uses, file).toMatch(/@[0-9a-f]{40}$/);
    }
  });

  it.each(workflowFiles)("%s reaches the production environment only from main", (file) => {
    for (const [name, job] of Object.entries(load(file).jobs)) {
      const env = typeof job.environment === "object" ? (job.environment as { name?: string }).name : job.environment;
      if (typeof env !== "string" || !/production|inputs\./.test(env)) continue;
      // deploy.yml picks production only when the ref is main, by construction of the expression.
      if (env.includes("github.ref_name == 'main' && 'production'")) continue;
      expect(job.if, `${file} ${name}`).toContain("github.ref == 'refs/heads/main'");
    }
  });

  it("no workflow a pull request can trigger names a secret (ci.yml, preview.yml)", () => {
    const prTriggered = workflowFiles.filter((f) => {
      const on = load(f).on;
      return "pull_request" in on || "pull_request_target" in on;
    });
    expect(prTriggered).toEqual(expect.arrayContaining(["ci.yml", "preview.yml"]));
    for (const file of prTriggered) expect(raw(file), file).not.toMatch(/secrets\./);
  });
});

describe("migrate: manual, confirmed, production only from main (T-050)", () => {
  const file = "migrate.yml";
  type Inputs = Record<string, { type?: string; options?: string[] }>;

  it("runs only by hand with an environment choice and a typed confirmation", () => {
    const wf = load(file);
    expect(Object.keys(wf.on)).toEqual(["workflow_dispatch"]);
    const inputs = (wf.on.workflow_dispatch as { inputs: Inputs }).inputs;
    expect(inputs.environment?.options).toEqual(["staging", "production"]);
    expect(inputs.confirm?.type).toBe("string");
    expect(raw(file)).toMatch(/"\$CONFIRM" != "MIGRATE \$\{TARGET\}"/);
  });

  it("refuses production off main before any environment is requested, and uses the matching environment", () => {
    const wf = load(file);
    expect(wf.jobs.refuse?.environment).toBeUndefined();
    expect(wf.jobs.refuse?.if).toContain("inputs.environment == 'production' && github.ref != 'refs/heads/main'");
    const job = wf.jobs.migrate!;
    expect(job.environment).toBe("${{ inputs.environment }}");
    expect(job.if).toContain("inputs.environment == 'production' && github.ref == 'refs/heads/main'");
    expect((wf as Workflow & { permissions?: unknown }).permissions).toEqual({ contents: "read" });
  });

  it("prints pending migrations, snapshots when Neon is configured, then migrates", () => {
    const steps = load(file).jobs.migrate!.steps!;
    const at = (needle: string) => steps.findIndex((s) => s.run?.includes(needle));
    expect(at("db:status")).toBeGreaterThan(-1);
    expect(at("console.neon.tech/api/v2/projects")).toBeGreaterThan(at("db:status"));
    expect(at("npm run db:migrate -w web")).toBeGreaterThan(at("console.neon.tech/api/v2/projects"));
    expect(steps[at("console.neon.tech")]!.run).toContain('if [ -z "$NEON_API_KEY" ] || [ -z "$NEON_PROJECT_ID" ]');
    // The database URL comes from the environment's secret, only in the steps that need it.
    for (const step of steps.filter((s) => s.run?.includes("db:"))) {
      expect(step.env?.DATABASE_URL_DIRECT).toBe("${{ secrets.DATABASE_URL_DIRECT }}");
    }
  });
});

describe("backup-nightly: encrypted dump, main only, skips until configured (T-051)", () => {
  const file = "backup-nightly.yml";

  it("runs on its schedule or by hand, from main only, in an environment", () => {
    const wf = load(file) as Workflow & { permissions?: unknown };
    expect(Object.keys(wf.on).sort()).toEqual(["schedule", "workflow_dispatch"]);
    expect(wf.permissions).toEqual({ contents: "read" });
    expect(wf.jobs.refuse?.if).toBe("github.ref != 'refs/heads/main'");
    const job = wf.jobs.backup!;
    expect(job.if).toBe("github.ref == 'refs/heads/main'");
    expect(job.environment).toBe("${{ vars.BACKUP_ENVIRONMENT || 'production' }}");
    // Only the failure reporter may write, and only issues.
    expect(wf.jobs["report-failure"]?.permissions).toEqual({ issues: "write" });
    expect(wf.jobs["report-failure"]?.environment).toBeUndefined();
  });

  it("dumps with the digest-pinned Postgres 17 image, encrypts with age to a public key, then uploads", () => {
    const text = raw(file);
    expect(text).toMatch(/PG_IMAGE: postgres:17-alpine@sha256:[0-9a-f]{64}/);
    expect(text).toContain("pg_dump --format=custom");
    expect(text).toContain('age --encrypt --recipient "$BACKUP_AGE_PUBLIC_KEY"');
    expect(text).toContain("BACKUP_AGE_PUBLIC_KEY: ${{ vars.BACKUP_AGE_PUBLIC_KEY }}");
    expect(text).not.toMatch(/secrets\.BACKUP_AGE/);
    expect(text.indexOf("age --encrypt")).toBeLessThan(text.indexOf("s3 s3 cp"));
    // The database URL never appears on a docker command line.
    expect(text).toContain("docker run --rm -e BACKUP_DATABASE_URL ");
    expect(text).toMatch(/KEEP_DAILY: "30"/);
    // No monthly copies by default: the privacy page promises deleted data leaves backups within 30 days.
    expect(text).toMatch(/KEEP_MONTHLY: "0"/);
  });

  it("prunes by age as well as by count, only keys it writes (B8)", () => {
    const upload = load(file).jobs.backup!.steps!.find((st) => st.run?.includes("prune()"))!.run!;
    expect(upload).toContain('tail -n "+$((keep + 1))"');
    expect(upload).toContain('if [[ "$stamp" < "$cutoff" ]]; then echo "$key"; fi');
    expect(upload).toContain('"$KEEP_DAILY" "$(date -u -d "-${KEEP_DAILY} days" +%Y-%m-%d)"');
    expect(upload).toContain('"$KEEP_MONTHLY" "$(date -u -d "-${KEEP_MONTHLY} months" +%Y-%m)"');
    expect(upload).toContain("'^daily/[0-9]{4}-[0-9]{2}-[0-9]{2}\\.dump\\.age$'");
  });

  it("the age-and-count prune deletes exactly the old and the surplus copies", () => {
    if (spawnSync("bash", ["--version"]).status !== 0) return;
    const upload = load(file).jobs.backup!.steps!.find((st) => st.run?.includes("prune()"))!.run!;
    const fn = /prune\(\) \{[\s\S]*?\n\}\n/.exec(upload)![0];
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "prune-"));
    const keys = [
      "daily/2026-10-01.dump.age",
      "daily/2026-11-02.dump.age",
      "daily/2026-11-03.dump.age",
      "daily/2026-12-03.dump.age",
      "daily/readme.txt",
    ].join("\t");
    const script = `set -euo pipefail
RUNNER_TEMP=${tmp}; BACKUP_R2_BUCKET=b
s3() { if [ "$2" = "list-objects-v2" ]; then printf '${keys}\\n'; else :; fi; }
${fn}
prune daily/ '^daily/[0-9]{4}-[0-9]{2}-[0-9]{2}\\.dump\\.age$' "$1" "$2"`;
    const run = (keep: string, cutoff: string) =>
      spawnSync("bash", ["-c", script, "prune", keep, cutoff], { encoding: "utf8" });
    // By age: everything before the cut-off goes, however few copies there are.
    const byAge = run("30", "2026-11-03");
    expect(byAge.stderr).toBe("");
    expect(byAge.status).toBe(0);
    expect(byAge.stdout.match(/^Pruned .*/gm)).toEqual([
      "Pruned daily/2026-10-01.dump.age",
      "Pruned daily/2026-11-02.dump.age",
    ]);
    // By count: only the newest two stay. Keys it didn't write are never touched.
    const byCount = run("2", "2000-01-01");
    expect(byCount.stdout).not.toContain("readme.txt");
    expect(byCount.stdout.match(/^Pruned .*/gm)).toEqual([
      "Pruned daily/2026-10-01.dump.age",
      "Pruned daily/2026-11-02.dump.age",
    ]);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("skips with a notice when nothing is set and fails when only part is", () => {
    const check = load(file).jobs.backup!.steps![0]!.run!;
    expect(check).toContain("::notice title=Backup skipped::");
    expect(check).toContain("::error title=Backup misconfigured::");
    // B8: BACKUP_REQUIRED=true turns "not configured" into a failure, checked before the notice.
    expect(load(file).jobs.backup!.env?.BACKUP_REQUIRED).toBe("${{ vars.BACKUP_REQUIRED }}");
    expect(check).toMatch(
      /"\$\{BACKUP_REQUIRED:-\}" = "true"[\s\S]*::error title=Backup not configured::[\s\S]*exit 1/
    );
    expect(check.indexOf("Backup not configured")).toBeLessThan(check.indexOf("Backup skipped"));
    for (const step of load(file).jobs.backup!.steps!.slice(1)) {
      if (step.run?.includes("rm -rf")) continue;
      expect((step as Step & { if?: string }).if).toBe("steps.config.outputs.ready == 'true'");
    }
  });
});

describe("mirror-weekly pushes to a second remote only when configured (T-051)", () => {
  const file = "mirror-weekly.yml";

  it("reads code only, runs from main, and keeps the token out of URLs", () => {
    const wf = load(file) as Workflow & { permissions?: unknown };
    expect(Object.keys(wf.on).sort()).toEqual(["schedule", "workflow_dispatch"]);
    expect(wf.permissions).toEqual({ contents: "read" });
    expect(wf.jobs.mirror?.if).toBe("github.ref == 'refs/heads/main'");
    const text = raw(file);
    expect(text).toContain("::notice title=Mirror skipped::");
    expect(text).toContain("http.extraheader");
    expect(text).not.toMatch(/https:\/\/[^\s"']*\$\{?[A-Z_]*TOKEN/);
    expect(text).toContain("'refs/heads/*:refs/heads/*' 'refs/tags/*:refs/tags/*'");
  });
});

describe("governance-weekly writes one issue and nothing else", () => {
  const file = "governance-weekly.yml";
  const wf = () => load(file) as Workflow & { permissions?: unknown };

  it("runs only on its schedule or by hand", () => {
    expect(Object.keys(wf().on).sort()).toEqual(["schedule", "workflow_dispatch"]);
  });

  it("asks for read access to the code and write access to issues only, and uses no secrets", () => {
    expect(wf().permissions).toEqual({ contents: "read", issues: "write" });
    for (const job of Object.values(wf().jobs)) {
      expect(job.permissions).toBeUndefined();
      expect(job.environment).toBeUndefined();
    }
    // The only token is the run's own GITHUB_TOKEN, given to gh.
    expect(raw(file)).not.toMatch(/secrets\./);
    expect(raw(file)).toMatch(/GH_TOKEN: \$\{\{ github\.token \}\}/);
  });

  it("checks out without keeping credentials and pins every action by commit SHA", () => {
    const steps = Object.values(wf().jobs).flatMap((job) => job.steps ?? []);
    for (const step of steps.filter((s) => s.uses)) expect(step.uses).toMatch(/@[0-9a-f]{40}$/);
    const checkout = steps.find((s) => s.uses?.startsWith("actions/checkout@"))!;
    expect(checkout.with?.["persist-credentials"]).toBe(false);
  });

  it("runs the gate in scheduled mode with a JSON report and keeps one issue titled Governance weekly", () => {
    const text = raw(file);
    expect(text).toMatch(/npm run check:governance -- --mode scheduled --json /);
    expect(text).toMatch(/gh issue edit /);
    expect(text).toMatch(/gh issue create --title "Governance weekly"/);
  });
});

describe("deploy verifies with the whole CI suite", () => {
  it("calls ci.yml read-only and without secrets, and deploys only after it", () => {
    expect(Object.keys(load("ci.yml").on)).toContain("workflow_call");
    const wf = load("deploy.yml") as unknown as {
      jobs: Record<string, Job & { uses?: string; needs?: string | string[]; secrets?: unknown }>;
    };
    expect(wf.jobs.verify?.uses).toBe("./.github/workflows/ci.yml");
    expect(wf.jobs.verify?.permissions).toEqual({ contents: "read" });
    expect(wf.jobs.verify?.secrets).toBeUndefined();
    expect([wf.jobs.deploy?.needs].flat()).toContain("verify");
    // The fast gates are no longer repeated by hand.
    expect(raw("deploy.yml")).not.toMatch(/npm run typecheck/);
  });

  it("installs npm 11.6.2 before every npm ci (Node 22's npm 10 rejects the lockfile)", () => {
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".yml"))) {
      for (const line of raw(file)
        .split("\n")
        .filter((l) => /\bnpm ci\b/.test(l) && !l.trim().startsWith("#"))) {
        expect(line, file).toMatch(/npm install --global --ignore-scripts npm@11\.6\.2 && npm ci\b/);
      }
    }
  });
});

describe("deploy reports a rollback in an issue (T-052)", () => {
  type DeployJob = Job & { needs?: string | string[]; outputs?: Record<string, string> };
  const jobs = () => load("deploy.yml").jobs as Record<string, DeployJob>;

  it("keeps the deploy job read-only and gives only the notifier issues: write", () => {
    expect(jobs().deploy?.permissions).toBeUndefined();
    expect((load("deploy.yml") as Workflow & { permissions?: unknown }).permissions).toEqual({ contents: "read" });
    const notify = jobs()["notify-rollback"]!;
    expect(notify.permissions).toEqual({ issues: "write" });
    expect(notify.environment).toBeUndefined();
    expect([notify.needs].flat()).toEqual(["deploy"]);
    expect(notify.if).toContain("always()");
    expect(notify.if).toContain("needs.deploy.outputs.rollback == 'success'");
    expect(notify.if).toContain("needs.deploy.outputs.rollback == 'failure'");
  });

  it("exposes the rollback step's outcome and names the issue per environment", () => {
    expect(jobs().deploy?.outputs?.rollback).toBe("${{ steps.rollback.outcome }}");
    const rollback = jobs().deploy!.steps!.find((s) => s.run?.includes("wrangler rollback")) as Step & { id?: string };
    expect(rollback.id).toBe("rollback");
    const step = jobs()["notify-rollback"]!.steps![0]!;
    expect(step.env?.TITLE).toBe("${{ github.ref_name == 'main' && 'Production rollback' || 'Staging rollback' }}");
    expect(step.run).toContain('gh issue create --title "$TITLE"');
    expect(step.run).toContain("RUN_URL");
  });
});

// Runs a workflow step's shell script with the given environment (bash, like GitHub's runner). Returns the exit
// status and what the step wrote to GITHUB_OUTPUT.
function runStep(script: string, env: Record<string, string>) {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "wf-step-")), "output");
  fs.writeFileSync(out, "");
  const result = spawnSync("bash", ["-e", "-c", script], {
    encoding: "utf8",
    env: { NODE_ENV: "test", PATH: process.env.PATH, GITHUB_OUTPUT: out, ...env },
  });
  return { status: result.status, stdout: result.stdout, output: fs.readFileSync(out, "utf8") };
}

describe("hotfix: reduced verification only on a confirmed dispatch from main (T-053)", () => {
  type CiJob = Job & { needs?: string | string[] };
  const ci = () =>
    load("ci.yml") as unknown as { on: { workflow_call: { inputs: Record<string, unknown> } } } & {
      jobs: Record<string, CiJob>;
    };
  const gateStep = () => ci().jobs["ci-gate"]!.steps!.find((s) => s.run?.includes("all(.[]"))!;
  const skippable = () => gateStep().env!.HOTFIX_SKIPPABLE!.split(/\s+/).filter(Boolean).sort();
  const gate = (needs: Record<string, string>, hotfix: boolean) =>
    runStep(gateStep().run!, {
      NEEDS: JSON.stringify(Object.fromEntries(Object.entries(needs).map(([k, result]) => [k, { result }]))),
      HOTFIX: String(hotfix),
      HOTFIX_SKIPPABLE: gateStep().env!.HOTFIX_SKIPPABLE!,
    }).status;
  const allJobs = () => Object.keys(ci().jobs).filter((n) => n !== "ci-gate");

  it("ci.yml takes a boolean hotfix input that defaults to false", () => {
    expect(ci().on.workflow_call.inputs.hotfix).toEqual({ type: "boolean", default: false });
  });

  it("skips exactly the HOTFIX_SKIPPABLE jobs, and never the reduced set", () => {
    const conditional = Object.entries(ci().jobs)
      .filter(([, job]) => job.if?.includes("!inputs.hotfix"))
      .map(([name]) => name)
      .sort();
    expect(conditional).toEqual(skippable());
    const reduced = ["typecheck", "test", "build", "build-preview", "governance", "gitleaks", "semgrep", "osv"];
    for (const name of [...reduced, "lint", "format", "knip"]) {
      expect(ci().jobs[name], name).toBeDefined();
      expect(ci().jobs[name]!.if ?? "", name).not.toContain("hotfix");
      expect(skippable(), name).not.toContain(name);
    }
  });

  it("ci-gate: everything must succeed unless in hotfix mode, and then only the listed jobs may be skipped", () => {
    const success = Object.fromEntries(allJobs().map((n) => [n, "success"]));
    const heavySkipped = { ...success, ...Object.fromEntries(skippable().map((n) => [n, "skipped"])) };
    expect(gate(success, false)).toBe(0);
    expect(gate(heavySkipped, false)).not.toBe(0);
    expect(gate(heavySkipped, true)).toBe(0);
    expect(gate({ ...heavySkipped, typecheck: "skipped" }, true)).not.toBe(0);
    expect(gate({ ...heavySkipped, osv: "skipped" }, true)).not.toBe(0);
    expect(gate({ ...heavySkipped, visual: "failure" }, true)).not.toBe(0);
    expect(gate({ ...heavySkipped, lighthouse: "cancelled" }, true)).not.toBe(0);
  });

  it("deploy's guard refuses a hotfix off main or without HOTFIX, and verify passes its decision to ci.yml", () => {
    const wf = load("deploy.yml") as unknown as {
      on: { workflow_dispatch: { inputs: Record<string, { type: string }> } };
      jobs: Record<string, Job & { needs?: string | string[]; with?: Record<string, string> }>;
    };
    expect(wf.on.workflow_dispatch.inputs.hotfix?.type).toBe("boolean");
    expect(wf.on.workflow_dispatch.inputs.confirm?.type).toBe("string");
    expect([wf.jobs.verify?.needs].flat()).toEqual(["guard"]);
    expect(wf.jobs.verify?.with?.hotfix).toBe("${{ needs.guard.outputs.hotfix == 'true' }}");
    expect(wf.jobs.guard?.environment).toBeUndefined();
    const script = wf.jobs.guard!.steps![0]!.run!;
    const guard = (env: Record<string, string>) => runStep(script, env);
    expect(guard({ HOTFIX: "false", GITHUB_REF: "refs/heads/development" }).output).toContain("hotfix=false");
    expect(guard({ HOTFIX: "true", CONFIRM: "HOTFIX", GITHUB_REF: "refs/heads/development" }).status).toBe(1);
    expect(guard({ HOTFIX: "true", CONFIRM: "hotfix", GITHUB_REF: "refs/heads/main" }).status).toBe(1);
    const ok = guard({ HOTFIX: "true", CONFIRM: "HOTFIX", GITHUB_REF: "refs/heads/main" });
    expect(ok.status).toBe(0);
    expect(ok.output).toContain("hotfix=true");
  });

  it("opens a follow-up issue after a successful hotfix, with issues: write only", () => {
    const job = (load("deploy.yml").jobs as Record<string, Job & { needs?: string[] }>)["hotfix-follow-up"]!;
    expect(job.permissions).toEqual({ issues: "write" });
    expect(job.needs).toEqual(["guard", "deploy"]);
    expect(job.if).toBe("needs.guard.outputs.hotfix == 'true' && needs.deploy.result == 'success'");
    expect(job.steps![0]!.run).toContain("gh issue create");
  });
});

describe("deploy: missing Cloudflare credentials fail when DEPLOY_REQUIRED is true (T-053)", () => {
  const script = () => load("deploy.yml").jobs.deploy!.steps!.find((s) => s.run?.includes("DEPLOY_REQUIRED"))!.run!;
  const creds = (env: Record<string, string>) => runStep(script(), { WRANGLER_ENV: "production", ...env });

  it("is a notice by default, a failure when required, and ready when both secrets exist", () => {
    const skipped = creds({ CLOUDFLARE_API_TOKEN: "", CLOUDFLARE_ACCOUNT_ID: "" });
    expect(skipped.status).toBe(0);
    expect(skipped.output).toContain("ready=false");
    expect(skipped.stdout).toContain("::notice");
    const required = creds({ CLOUDFLARE_API_TOKEN: "t", CLOUDFLARE_ACCOUNT_ID: "", DEPLOY_REQUIRED: "true" });
    expect(required.status).toBe(1);
    expect(required.stdout).toContain("::error");
    const ready = creds({ CLOUDFLARE_API_TOKEN: "t", CLOUDFLARE_ACCOUNT_ID: "a", DEPLOY_REQUIRED: "true" });
    expect(ready.status).toBe(0);
    expect(ready.output).toContain("ready=true");
  });
});

describe("the Worker size gate runs right after every OpenNext build (T-055)", () => {
  it.each([
    ["deploy.yml", "deploy"],
    ["preview.yml", "build"],
  ])("%s", (file, jobName) => {
    const steps = load(file).jobs[jobName]!.steps!;
    const build = steps.findIndex((s) => s.run?.includes("npm run cf:build -w web"));
    const gate = steps.findIndex((s) => s.run?.includes("worker:size"));
    expect(build).toBeGreaterThan(-1);
    expect(gate).toBe(build + 1);
    expect(steps[gate]!.run).toMatch(/wrangler deploy --dry-run --env "?\$?\w+"? --outdir/);
    // A dry run needs no Cloudflare credentials.
    expect(steps[gate]!.env?.CLOUDFLARE_API_TOKEN).toBeUndefined();
  });
});

describe("ci-gate is the one required check", () => {
  const rulesets = path.resolve(dir, "../rulesets");
  type Ruleset = {
    conditions: { ref_name: { include: string[] } };
    bypass_actors: unknown[];
    rules: { type: string; parameters?: { required_status_checks?: { context: string }[] } }[];
  };
  const ruleset = (file: string) => JSON.parse(fs.readFileSync(path.join(rulesets, file), "utf8")) as Ruleset;

  it("needs every other job in ci.yml and fails unless all of them succeeded", () => {
    const jobs = load("ci.yml").jobs as Record<string, Job & { needs?: string | string[] }>;
    const gate = jobs["ci-gate"]!;
    const others = Object.keys(jobs).filter((name) => name !== "ci-gate");
    expect([...(gate.needs as string[])].sort()).toEqual(others.sort());
    expect(gate.if).toContain("always()");
    expect(gate.steps!.some((s) => s.run?.includes('all(.[]; .result == "success")'))).toBe(true);
  });

  it("is the only status check the main ruleset names, with pull requests required and no bypass", () => {
    const main = ruleset("main.json");
    expect(main.conditions.ref_name.include).toEqual(["refs/heads/main"]);
    expect(main.bypass_actors).toEqual([]);
    const types = main.rules.map((r) => r.type);
    expect(types).toEqual(expect.arrayContaining(["deletion", "non_fast_forward", "pull_request"]));
    const checks = main.rules.find((r) => r.type === "required_status_checks")!.parameters!.required_status_checks!;
    expect(checks).toEqual([{ context: "ci-gate" }]);
  });

  it("protects development from force-pushes and deletion", () => {
    const development = ruleset("development.json");
    expect(development.conditions.ref_name.include).toEqual(["refs/heads/development"]);
    expect(development.rules.map((r) => r.type)).toEqual(expect.arrayContaining(["deletion", "non_fast_forward"]));
  });
});

// T-061: when staging and previews sit behind Cloudflare Access, the smoke tests present a service token. Only the
// smoke steps get the two secrets, and the headers are sent only when both exist (nothing changes without them).
describe("smoke tests send a Cloudflare Access service token when it exists (T-061)", () => {
  type NamedStep = Step & { name?: string };
  const stepsOf = (file: string, job: string) => (load(file).jobs[job]!.steps ?? []) as NamedStep[];

  it.each([
    ["deploy.yml", "deploy"],
    ["preview-deploy.yml", "deploy"],
  ])("%s gives CF_ACCESS_CLIENT_ID / _SECRET to the smoke steps only", (file, job) => {
    const steps = stepsOf(file, job);
    const withAccess = steps.filter((s) => JSON.stringify(s).includes("CF_ACCESS_CLIENT"));
    expect(withAccess.length).toBeGreaterThan(0);
    for (const s of withAccess) {
      expect(s.name, file).toMatch(/^Smoke test|^Write the smoke test$/);
      if (s.env) {
        expect(s.env.CF_ACCESS_CLIENT_ID).toBe("${{ secrets.CF_ACCESS_CLIENT_ID }}");
        expect(s.env.CF_ACCESS_CLIENT_SECRET).toBe("${{ secrets.CF_ACCESS_CLIENT_SECRET }}");
      }
    }
    // Every smoke step of the job has them.
    for (const s of steps.filter((x) => x.name?.startsWith("Smoke test"))) {
      expect(s.env?.CF_ACCESS_CLIENT_ID, `${file}: ${s.name}`).toBeDefined();
    }
  });

  /** The lines of a smoke script that build curl's `args`, run with `env`; returns the args. */
  function curlArgs(script: string, env: Record<string, string>): string[] {
    const lines = script.split("\n").map((l) => l.trim());
    const start = lines.findIndex((l) => l.startsWith("args=("));
    const end = lines.findIndex((l, i) => i > start && l.includes("CF-Access-Client-Secret")) + 1;
    const block = lines.slice(start, end + 1).join("\n");
    expect(block).toContain("fi");
    const run = spawnSync("bash", ["-c", `set -euo pipefail\nua=UA\npin=""\n${block}\nprintf '%s\\n' "\${args[@]}"`], {
      env: { PATH: process.env.PATH ?? "", ...env } as unknown as NodeJS.ProcessEnv,
      encoding: "utf8",
    });
    expect(run.status, run.stderr).toBe(0);
    return run.stdout.trim().split("\n");
  }

  const scripts = {
    "deploy.yml": () => stepsOf("deploy.yml", "deploy").find((s) => s.name === "Write the smoke test")!.run!,
    "preview-deploy.yml": () =>
      stepsOf("preview-deploy.yml", "deploy").find((s) => s.name === "Smoke test the preview")!.run!,
  };

  it.each(Object.keys(scripts) as (keyof typeof scripts)[])(
    "%s adds both headers only when both secrets are set",
    (file) => {
      const script = scripts[file]();
      const both = curlArgs(script, { CF_ACCESS_CLIENT_ID: "id.access", CF_ACCESS_CLIENT_SECRET: "s3cret" });
      expect(both).toContain("CF-Access-Client-Id: id.access");
      expect(both).toContain("CF-Access-Client-Secret: s3cret");
      const partial: Record<string, string>[] = [
        {},
        { CF_ACCESS_CLIENT_ID: "id.access" },
        { CF_ACCESS_CLIENT_SECRET: "s3cret" },
      ];
      for (const env of partial) {
        expect(curlArgs(script, env).join(" "), JSON.stringify(env)).not.toContain("CF-Access");
      }
    }
  );
});

// T-063: addresses live in apps/web/src/config/business.ts (one value to swap for a role mailbox), never in a workflow.
describe("no email address is written into a workflow", () => {
  it.each(workflowFiles)("%s", (file) => {
    const addresses = raw(file).match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g) ?? [];
    // Git identities of GitHub's own bots are fine (they are not ours to change).
    expect(addresses.filter((a) => !/@users\.noreply\.github\.com$/.test(a))).toEqual([]);
  });
});
