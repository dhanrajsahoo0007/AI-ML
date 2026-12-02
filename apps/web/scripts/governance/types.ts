// Core types of the governance gate (`npm run check:governance`). How to add a check: governance/README.md.
import type { AppEnv, SectionEntry } from "../../src/features/sections/schema";
import type { RegisterName, Registers, RegisterStatus } from "./registers";

export type Severity = "error" | "warn";

/** `release` = a PR into main or a push to main; `scheduled` = the weekly run. */
export type Mode = "pr" | "release" | "scheduled";
export const MODES: readonly Mode[] = ["pr", "release", "scheduled"];

export type Area = "identity" | "ip" | "claims" | "privacy" | "security" | "ops" | "release" | "docs";
/** Report order. */
export const AREAS: readonly Area[] = ["identity", "ip", "claims", "privacy", "security", "ops", "release", "docs"];

export interface Finding {
  /** The check's id, e.g. "G-IP-01". */
  check: string;
  /** Stable and human-readable; this is the line written to a baseline file, e.g. "logos/companies/openai". */
  key: string;
  severity: Severity;
  /** Repo-relative path. */
  file?: string;
  /** 1-based. Needed for an inline `governance-allow` comment to apply. */
  line?: number;
  /** What is wrong. */
  message: string;
  /** Exactly what to do. */
  fix: string;
}

export interface Check {
  /** `G-<AREA>-<NN>`; the file is `checks/g-<area>-<nn>-<slug>.ts`. */
  id: string;
  area: Area;
  title: string;
  /** Default severity of its findings; a check may set another one per finding (e.g. warn in `pr` mode). */
  severity: Severity;
  /** Modes in which it runs. */
  modes: Mode[];
  /** true = existing findings may be listed in governance/baselines/<id>.txt. */
  baseline: boolean;
  run(ctx: Context): Finding[] | Promise<Finding[]>;
}

/** content/features.yaml: every switch with its state per environment. */
export type FeatureSwitches = Record<string, Record<AppEnv, "on" | "off">>;

/**
 * What a check may read. Everything is lazy and cached, and everything can be replaced in a test
 * (`createContext` in ./context.ts), so a check never touches `process`, `fs` or the clock itself.
 */
export interface Context {
  /** Absolute path of the repo (or of a fixture folder laid out like the repo). */
  repoRoot: string;
  /** Repo-relative folder of the app: "apps/web". */
  appDir: string;
  /** Repo-relative folder of the registers: "governance". */
  governanceDir: string;
  mode: Mode;
  /** Today as YYYY-MM-DD. */
  today: string;
  /** Ids of every registered check (all modes), for meta checks. */
  checkIds: readonly string[];
  /** Repo-relative paths from `git ls-files`. */
  trackedFiles(): string[];
  /** A file's text by repo-relative path; null when it does not exist. */
  read(file: string): string | null;
  exists(file: string): boolean;
  /**
   * The parsed registers, e.g. `ctx.registers.releaseBlocks`. A register that is missing or fails its schema is
   * `null` here and is reported by G-DOC-00, so a check that gets `null` returns no findings.
   */
  registers: Registers;
  /** Why a register is `null` (missing, or the schema issues). */
  registerStatus<N extends RegisterName>(name: N): RegisterStatus<N>;
  /** content/sections.yaml through the app's own parser; `release` and `hubRelease` hold every environment. */
  sections(): SectionEntry[];
  /** content/features.yaml through the app's own schema. */
  features(): FeatureSwitches;
  /** src/config/business.ts `business`. */
  business: Readonly<Record<string, string>>;
  /** src/config/business.ts `todoBusinessKeys()`. */
  todoBusinessKeys(): string[];
  /** Runs git in the repo and returns stdout. */
  git(args: string[]): string;
}

/** Builds a finding for `check`, with the check's default severity unless one is given. */
export function finding(
  check: Pick<Check, "id" | "severity">,
  f: Omit<Finding, "check" | "severity"> & { severity?: Severity }
): Finding {
  return { ...f, check: check.id, severity: f.severity ?? check.severity };
}

/** 1-based line of the first line of `source` that matches `pattern`; undefined when none does (or no source). */
export function lineOf(source: string | null, pattern: RegExp): number | undefined {
  if (source === null) return undefined;
  const index = source.split("\n").findIndex((line) => pattern.test(line));
  return index === -1 ? undefined : index + 1;
}

/** `text` with the RegExp special characters escaped, to build a pattern for `lineOf`. */
export const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
