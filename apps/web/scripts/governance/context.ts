// Builds the Context every check receives. Each source is read on first use and cached, and each one can be
// replaced (repo root, date, file reader, file list, git, business values), so a check can run against a fixture
// folder in a unit test.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import yaml from "js-yaml";
import { business, todoBusinessKeys } from "../../src/config/business";
import { parseRegistry } from "../../src/features/sections/registry";
import { featuresSchema, type SectionEntry } from "../../src/features/sections/schema";
import { loadRegister, REGISTER_NAMES, type RegisterName, type Registers, type RegisterStatus } from "./registers";
import type { Context, FeatureSwitches, Mode } from "./types";

const APP_DIR = "apps/web";
const GOVERNANCE_DIR = "governance";

/** The real repo: four folders up from apps/web/scripts/governance/. */
export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");

export interface ContextOptions {
  /** Default: the real repo. A fixture folder laid out like the repo works too. */
  repoRoot?: string;
  mode?: Mode;
  /** YYYY-MM-DD. Default: today (UTC). */
  today?: string;
  /** Ids of the registered checks. */
  checkIds?: readonly string[];
  /** Reads a file by absolute path; null when it does not exist. Default: the filesystem. */
  readFile?: (absolutePath: string) => string | null;
  /** Repo-relative paths. Default: `git ls-files`. */
  trackedFiles?: () => string[];
  /** Default: runs git in `repoRoot`. */
  git?: (args: string[]) => string;
  /** Replaces src/config/business.ts; its TODO keys are then worked out with the same rule. */
  business?: Record<string, string>;
}

function readFromDisk(absolutePath: string): string | null {
  try {
    return fs.readFileSync(absolutePath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT" || (error as NodeJS.ErrnoException).code === "EISDIR") {
      return null;
    }
    throw error;
  }
}

/** Every file under `root`, repo-relative with forward slashes: the file list for a fixture folder. */
export function filesOnDisk(root: string, dir = ""): string[] {
  return fs
    .readdirSync(path.join(root, dir), { withFileTypes: true })
    .flatMap((entry) => {
      const rel = dir ? `${dir}/${entry.name}` : entry.name;
      return entry.isDirectory() ? filesOnDisk(root, rel) : [rel];
    })
    .sort();
}

export function createContext(options: ContextOptions = {}): Context {
  const repoRoot = options.repoRoot ?? REPO_ROOT;
  const readFile = options.readFile ?? readFromDisk;
  const git =
    options.git ??
    ((args: string[]) => execFileSync("git", args, { cwd: repoRoot, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }));

  const files = new Map<string, string | null>();
  const read = (file: string) => {
    if (!files.has(file)) files.set(file, readFile(path.join(repoRoot, file)));
    return files.get(file)!;
  };
  const mustRead = (file: string) => {
    const source = read(file);
    if (source === null) throw new Error(`${file} does not exist`);
    return source;
  };

  const statuses = new Map<RegisterName, RegisterStatus>();
  const registerStatus = <N extends RegisterName>(name: N): RegisterStatus<N> => {
    if (!statuses.has(name)) statuses.set(name, loadRegister(name, read));
    return statuses.get(name) as RegisterStatus<N>;
  };
  const registers = {} as Registers;
  for (const name of REGISTER_NAMES) {
    Object.defineProperty(registers, name, { enumerable: true, get: () => registerStatus(name).data });
  }

  let tracked: string[] | undefined;
  let sections: SectionEntry[] | undefined;
  let features: FeatureSwitches | undefined;

  return {
    repoRoot,
    appDir: APP_DIR,
    governanceDir: GOVERNANCE_DIR,
    mode: options.mode ?? "pr",
    today: options.today ?? new Date().toISOString().slice(0, 10),
    checkIds: options.checkIds ?? [],
    trackedFiles() {
      tracked ??= options.trackedFiles
        ? options.trackedFiles()
        : git(["ls-files", "-z"])
            .split("\0")
            .filter((f) => f !== "");
      return tracked;
    },
    read,
    exists: (file) => read(file) !== null,
    registers,
    registerStatus,
    sections() {
      const file = `${APP_DIR}/content/sections.yaml`;
      sections ??= parseRegistry(mustRead(file), file);
      return sections;
    },
    features() {
      if (!features) {
        const file = `${APP_DIR}/content/features.yaml`;
        const result = featuresSchema.safeParse(yaml.load(mustRead(file)));
        if (!result.success) {
          const lines = result.error.issues.map((i) => `  ${file} [${i.path.join(".")}]: ${i.message}`);
          throw new Error(`Invalid feature switches:\n${lines.join("\n")}`);
        }
        features = result.data;
      }
      return features;
    },
    business: options.business ?? business,
    todoBusinessKeys: () =>
      options.business
        ? Object.keys(options.business).filter((key) => options.business![key].includes("TODO"))
        : todoBusinessKeys(),
    git,
  };
}
