// The governance gate: runs every check in apps/web/scripts/governance/checks/ against the repo and the registers
// in governance/. How to add a check: governance/README.md.
//
//   npm run check:governance [-- options]        (root alias of `npm run check:governance -w web`)
//
//   --mode pr|release|scheduled   which checks run and how strict they are (default pr; release = into main)
//   --only G-DOC-01,G-PR-*        run a subset (`*` matches anything)
//   --json <file>                 also write the report as JSON
//   --update-baseline             rewrite governance/baselines/ from the current findings; refuses to add an
//     [--allow-grow]              entry unless --allow-grow is given
//
// Exit code: 0 pass, 1 a non-baselined error (or a stale baseline entry, or a refused baseline update), 2 usage.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { applyBaselines, CRASH_KEY, updateBaselines } from "./baseline";
import { CHECKS } from "./checks";
import { createContext, type ContextOptions } from "./context";
import { buildReport, formatJson, formatMarkdown, formatText, type ReportedFinding } from "./report";
import { MODES, type Check, type Context, type Finding, type Mode } from "./types";

export interface CliArgs {
  mode: Mode;
  only: string[] | null;
  json: string | null;
  updateBaseline: boolean;
  allowGrow: boolean;
}

/** Parses the command line; a string is a usage error. */
export function parseArgs(argv: string[]): CliArgs | string {
  const args: CliArgs = { mode: "pr", only: null, json: null, updateBaseline: false, allowGrow: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const eq = arg.startsWith("--") ? arg.indexOf("=") : -1;
    const [name, inline] = eq === -1 ? [arg, undefined] : [arg.slice(0, eq), arg.slice(eq + 1)];
    const value = () => {
      const v = inline ?? argv[++i];
      if (v === undefined || v === "") throw new Error(`${name} needs a value`);
      return v;
    };
    try {
      switch (name) {
        case "--mode": {
          const mode = value();
          if (!(MODES as readonly string[]).includes(mode)) return `--mode must be one of ${MODES.join(", ")}`;
          args.mode = mode as Mode;
          break;
        }
        case "--only":
          args.only = value()
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
          break;
        case "--json":
          args.json = value();
          break;
        case "--update-baseline":
          args.updateBaseline = true;
          break;
        case "--allow-grow":
          args.allowGrow = true;
          break;
        default:
          return `unknown argument ${arg}`;
      }
    } catch (error) {
      return (error as Error).message;
    }
  }
  if (args.allowGrow && !args.updateBaseline) return "--allow-grow only works with --update-baseline";
  return args;
}

const globToRegExp = (glob: string) =>
  new RegExp(`^${glob.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`, "i");

/** The checks to run: those for `mode`, narrowed by `--only`. A string is a usage error. */
export function selectChecks(checks: Check[], mode: Mode, only: string[] | null): Check[] | string {
  const forMode = checks.filter((check) => check.modes.includes(mode));
  if (!only) return forMode;
  const patterns = only.map((glob) => ({ glob, re: globToRegExp(glob) }));
  const unmatched = patterns.filter(({ re }) => !checks.some((check) => re.test(check.id)));
  if (unmatched.length > 0) return `--only: no check matches ${unmatched.map((p) => p.glob).join(", ")}`;
  return forMode.filter((check) => patterns.some(({ re }) => re.test(check.id)));
}

/** Runs each check; a check that throws becomes one error finding, so one broken check cannot hide the others. */
export async function runChecks(ctx: Context, checks: Check[]): Promise<Finding[]> {
  const findings: Finding[] = [];
  for (const check of checks) {
    try {
      findings.push(...(await check.run(ctx)));
    } catch (error) {
      findings.push({
        check: check.id,
        key: CRASH_KEY,
        severity: "error",
        message: `the check crashed: ${error instanceof Error ? error.message : String(error)}`,
        fix: `Fix the data it reads or the check; reproduce with npm run check:governance -- --only ${check.id}`,
      });
    }
  }
  return findings;
}

const ALLOW = /governance-allow:\s*(G-[A-Z]+-\d+)\s+(.*)$/;

/**
 * Splits off findings allowed by a `governance-allow: <check-id> <reason>` comment on the finding's line or the
 * line before it. The finding needs a file and a line, the id must match, and the reason must not be empty.
 */
export function applySuppressions(
  ctx: Context,
  findings: Finding[]
): { kept: Finding[]; suppressed: ReportedFinding[] } {
  const kept: Finding[] = [];
  const suppressed: ReportedFinding[] = [];
  for (const f of findings) {
    const lines = f.file && f.line && f.key !== CRASH_KEY ? (ctx.read(f.file)?.split("\n") ?? []) : [];
    const reason = [lines[f.line! - 1], lines[f.line! - 2]]
      .map((line) => line?.match(ALLOW))
      .map((m) => (m && m[1] === f.check ? m[2].replace(/\s*(-->|\*\/|#}|%>)\s*$/, "").trim() : ""))
      .find((r) => r !== "");
    if (reason) suppressed.push({ ...f, status: "suppressed", reason });
    else kept.push(f);
  }
  return { kept, suppressed };
}

export interface CliDeps {
  /** Default: CHECKS. */
  checks?: Check[];
  /** Passed to createContext (mode and checkIds are filled in by the CLI). */
  context?: ContextOptions;
  /** Default: the process environment (for GITHUB_STEP_SUMMARY). */
  env?: Record<string, string | undefined>;
  out?: (line: string) => void;
  err?: (line: string) => void;
}

/** Runs the gate and returns the exit code. */
export async function runCli(argv: string[], deps: CliDeps = {}): Promise<number> {
  const out = deps.out ?? ((line: string) => console.log(line));
  const err = deps.err ?? ((line: string) => console.error(line));
  const all = deps.checks ?? CHECKS;
  const env = deps.env ?? process.env;

  const args = parseArgs(argv);
  if (typeof args === "string") {
    err(`check:governance: ${args}`);
    return 2;
  }
  const selected = selectChecks(all, args.mode, args.only);
  if (typeof selected === "string") {
    err(`check:governance: ${selected}`);
    return 2;
  }

  const ctx = createContext({ ...deps.context, mode: args.mode, checkIds: all.map((check) => check.id) });
  const { kept, suppressed } = applySuppressions(ctx, await runChecks(ctx, selected));

  if (args.updateBaseline) {
    const update = updateBaselines(ctx, selected, kept, args.allowGrow);
    if (update.refused) {
      err("check:governance: --update-baseline would add these entries, so nothing was written:");
      for (const entry of update.added) err(`  ${entry}`);
      err("Fix the findings instead. Only a new check may start with a baseline (--update-baseline --allow-grow).");
      return 1;
    }
    out(
      update.changed.length > 0 ? `Baselines updated: ${update.changed.join(", ")}` : "Baselines already up to date."
    );
  }

  const { baselined, remaining, problems } = applyBaselines(ctx, selected, kept);
  const findings: ReportedFinding[] = [
    ...[...remaining, ...problems].map((f) => ({ ...f, status: "new" as const })),
    ...baselined.map((f) => ({ ...f, status: "baselined" as const })),
    ...suppressed,
  ];
  const report = buildReport({ mode: args.mode, today: ctx.today, checks: selected, findings });

  for (const line of formatText(report)) out(line);
  if (args.json) fs.writeFileSync(path.resolve(args.json), formatJson(report));
  if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY, `${formatMarkdown(report)}\n`);
  return report.passed ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  runCli(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (error: unknown) => {
      console.error(error);
      process.exit(1);
    }
  );
}
