// Baselines: governance/baselines/<check-id>.txt lists the keys of findings that already existed when a check
// was added (one per line, `#` comments allowed). A baselined finding does not fail the run. The list may only
// shrink: an entry whose finding is gone is itself an error, and `--update-baseline` refuses to add entries
// unless `--allow-grow` is given. Only checks with `baseline: true` may have a file.
import fs from "node:fs";
import path from "node:path";
import type { Check, Context, Finding } from "./types";

export const BASELINE_DIR = "governance/baselines";
export const baselineFile = (checkId: string) => `${BASELINE_DIR}/${checkId}.txt`;

/** Key of the finding the runner reports when a check throws. Never baselined. */
export const CRASH_KEY = "check-crashed";

export interface BaselineEntry {
  key: string;
  line: number;
}

export function parseBaseline(text: string): BaselineEntry[] {
  return text
    .split("\n")
    .map((raw, i) => ({ key: raw.trim(), line: i + 1 }))
    .filter((entry) => entry.key !== "" && !entry.key.startsWith("#"));
}

/** Baselines are read straight from disk (never through the Context's cache): `--update-baseline` rewrites them. */
function readBaseline(repoRoot: string, checkId: string): BaselineEntry[] {
  try {
    return parseBaseline(fs.readFileSync(path.join(repoRoot, baselineFile(checkId)), "utf8"));
  } catch {
    return [];
  }
}

/** Check ids that have a baseline file on disk. */
function baselineFilesOnDisk(repoRoot: string): string[] {
  try {
    return fs
      .readdirSync(path.join(repoRoot, BASELINE_DIR))
      .filter((name) => name.endsWith(".txt"))
      .map((name) => name.slice(0, -".txt".length))
      .sort();
  } catch {
    return []; // no baselines folder
  }
}

export interface BaselineOutcome {
  /** Findings that are in their check's baseline. */
  baselined: Finding[];
  /** Everything else. */
  remaining: Finding[];
  /** Errors about the baseline files themselves: stale entries, a file for a check that may not have one. */
  problems: Finding[];
}

/**
 * Splits `findings` by the baseline files on disk. Stale entries are reported only for `ran` (the checks that
 * ran this time): a check that was filtered out has no findings to compare with.
 */
export function applyBaselines(ctx: Context, ran: Check[], findings: Finding[]): BaselineOutcome {
  const outcome: BaselineOutcome = { baselined: [], remaining: [], problems: [] };
  const entriesOf = new Map<string, BaselineEntry[]>();
  const ranById = new Map(ran.map((check) => [check.id, check]));

  for (const id of baselineFilesOnDisk(ctx.repoRoot)) {
    const file = baselineFile(id);
    const check = ranById.get(id);
    if (!check) {
      if (!ctx.checkIds.includes(id)) {
        outcome.problems.push({
          check: id,
          key: `unknown-baseline:${id}`,
          severity: "error",
          file,
          message: `baseline file for ${id}, which is not a registered check`,
          fix: `Delete ${file}`,
        });
      }
      continue;
    }
    if (!check.baseline) {
      outcome.problems.push({
        check: id,
        key: `baseline-not-allowed:${id}`,
        severity: "error",
        file,
        message: `${id} does not allow a baseline (its findings must be fixed, not listed)`,
        fix: `Delete ${file} and fix the findings`,
      });
      continue;
    }
    entriesOf.set(id, readBaseline(ctx.repoRoot, id));
  }

  const matched = new Set<string>();
  for (const f of findings) {
    const listed = f.key !== CRASH_KEY && entriesOf.get(f.check)?.some((entry) => entry.key === f.key);
    if (listed) {
      matched.add(`${f.check}\n${f.key}`);
      outcome.baselined.push(f);
    } else {
      outcome.remaining.push(f);
    }
  }

  for (const [id, entries] of entriesOf) {
    for (const entry of entries) {
      if (matched.has(`${id}\n${entry.key}`)) continue;
      outcome.problems.push({
        check: id,
        key: `stale-baseline:${entry.key}`,
        severity: "error",
        file: baselineFile(id),
        line: entry.line,
        message: `stale baseline entry "${entry.key}": that finding no longer exists`,
        fix: `Remove the line from ${baselineFile(id)} (npm run check:governance -- --update-baseline does it)`,
      });
    }
  }
  return outcome;
}

export interface BaselineUpdate {
  /** Entries the update would add, as "<check-id> <key>". Non-empty without `allowGrow` means nothing was written. */
  added: string[];
  /** Files written or deleted. */
  changed: string[];
  refused: boolean;
}

/**
 * Rewrites the baseline of every check in `ran` that allows one, from its current findings. Refuses (and writes
 * nothing at all) when that would add an entry and `allowGrow` is false. An empty baseline deletes its file.
 */
export function updateBaselines(ctx: Context, ran: Check[], findings: Finding[], allowGrow: boolean): BaselineUpdate {
  const plans = ran
    .filter((check) => check.baseline)
    .map((check) => {
      const file = baselineFile(check.id);
      const before = readBaseline(ctx.repoRoot, check.id).map((entry) => entry.key);
      const after = [
        ...new Set(findings.filter((f) => f.check === check.id && f.key !== CRASH_KEY).map((f) => f.key)),
      ].sort();
      return { check, file, before, after, added: after.filter((key) => !before.includes(key)) };
    });

  const added = plans.flatMap((plan) => plan.added.map((key) => `${plan.check.id} ${key}`));
  if (added.length > 0 && !allowGrow) return { added, changed: [], refused: true };

  const changed: string[] = [];
  for (const { check, file, before, after } of plans) {
    if (before.length === after.length && before.every((key) => after.includes(key))) continue;
    const absolute = path.join(ctx.repoRoot, file);
    if (after.length === 0) {
      fs.rmSync(absolute, { force: true });
    } else {
      fs.mkdirSync(path.dirname(absolute), { recursive: true });
      const header = [
        `# ${check.id} (${check.title}): findings that existed when the check was added.`,
        "# This list may only shrink. Fix a finding, then remove its line.",
      ];
      fs.writeFileSync(absolute, `${[...header, ...after].join("\n")}\n`);
    }
    changed.push(file);
  }
  return { added, changed, refused: false };
}
