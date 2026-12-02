// The registers under governance/: one zod schema per file (all strict) and the loader the Context uses.
// A register that is missing or fails its schema is reported by G-DOC-00; checks see it as `null`.
import yaml from "js-yaml";
import { z } from "zod";
import type { AppEnv } from "../../src/features/sections/schema";

/** The value of a fact only the owner can supply. */
export const TODO_OWNER = "TODO(owner)";

const text = z.string().trim().min(1);
const kebab = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "must be lowercase kebab-case");
const httpsUrl = z.string().regex(/^https:\/\/\S+$/, "must be an https URL");
const todoOwner = z.literal(TODO_OWNER);

/** True for a real calendar date written as YYYY-MM-DD. */
export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
const isoDate = z.string().refine(isIsoDate, "must be a date as YYYY-MM-DD");

function unique<T>(items: T[], keyOf: (item: T) => string, ctx: z.RefinementCtx, field: string) {
  const seen = new Set<string>();
  items.forEach((item, i) => {
    const key = keyOf(item);
    if (seen.has(key)) ctx.addIssue({ code: "custom", path: [i, field], message: `duplicate ${field} ${key}` });
    seen.add(key);
  });
}

// ── logo-verdicts.yaml: one entry per brand; a logo file points at it with `brand: <key>` in its sidecar ──
const logoVerdictsSchema = z.record(
  kebab,
  z
    .object({
      name: text,
      verdict: z.enum(["ok", "needs-permission", "unclear"]),
      /** Required when the verdict is `ok`. */
      basis: z.enum(["vendor-terms", "licence", "written-permission", "owner-decision"]).optional(),
      evidence: httpsUrl.nullable(),
      decidingText: text.optional(),
      conditions: text.optional(),
      checkedOn: isoDate,
      checkedBy: text,
      /** Asset ids such as `logos/tech/oss/kafka`. */
      assetIds: z.array(text).min(1),
    })
    .strict()
    .superRefine((entry, ctx) => {
      if (entry.verdict === "ok" && !entry.basis) {
        ctx.addIssue({ code: "custom", path: ["basis"], message: "basis is required when the verdict is ok" });
      }
    })
);

// ── release-blocks.yaml ──
const blockedStates = z
  .array(z.enum(["on", "hidden"]))
  .min(1)
  .optional();
const forbidShape = {
  local: blockedStates,
  preview: blockedStates,
  staging: blockedStates,
  production: blockedStates,
} satisfies Record<AppEnv, typeof blockedStates>;
/** `feature:<name>` targets a switch in content/features.yaml (states `on` / `off` only). */
export const FEATURE_TARGET_PREFIX = "feature:";
const releaseBlocksSchema = z
  .array(
    z
      .object({
        /** A section key, `<section>/<hub>` for one hub of a docs section, or `feature:<name>` for a feature switch. */
        target: z
          .string()
          .regex(
            /^([a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)?|feature:[a-zA-Z][a-zA-Z0-9]*)$/,
            "must be <section>, <section>/<hub> or feature:<name>"
          ),
        /** Per environment, the release states the target must not be in. */
        forbid: z
          .object(forbidShape)
          .strict()
          .refine((forbid) => Object.keys(forbid).length > 0, "name at least one environment"),
        reason: text,
        /** What must be true before the block may be removed. */
        exit: z.array(text).min(1),
        owner: text,
        since: isoDate,
      })
      .strict()
      .superRefine((block, ctx) => {
        if (!block.target.startsWith(FEATURE_TARGET_PREFIX)) return;
        for (const [env, states] of Object.entries(block.forbid)) {
          if (states?.includes("hidden")) {
            ctx.addIssue({ code: "custom", path: ["forbid", env], message: "a feature switch is only on or off" });
          }
        }
      })
  )
  .superRefine((blocks, ctx) => unique(blocks, (b) => b.target, ctx, "target"));

// ── data-inventory.yaml ──
const dataInventorySchema = z
  .object({
    storage: z
      .array(
        z
          .object({
            key: text,
            kind: z.enum(["cookie", "localStorage", "sessionStorage"]),
            purpose: text,
            lifetime: text,
            /** Strictly necessary for the service (no consent needed). */
            essential: z.boolean(),
            httpOnly: z.boolean().optional(),
            /** Repo-relative file that sets it. */
            setIn: text,
            /** A library that builds the name, so the key is not a string literal in our code (e.g. better-auth). */
            managedBy: text.optional(),
            /** Only ever set on a developer's machine. */
            devOnly: z.boolean().optional(),
          })
          .strict()
      )
      .superRefine((items, ctx) => unique(items, (s) => `${s.kind}:${s.key}`, ctx, "key")),
    /** Storage keys that do not start with `tts_`; G-PR-01 looks for these literals in the code as well. */
    extraKeys: z.array(text).optional(),
    tables: z
      .array(
        z
          .object({
            name: z.string().regex(/^[a-z][a-z0-9_]*$/, "must be the table's SQL name"),
            purpose: text,
            /** Plain-language kinds of personal data in the table; empty when there is none. */
            personalData: z.array(text),
            /** What the privacy page promises. */
            retention: text,
            /** What the code does to the rows when the account is deleted. */
            onAccountDelete: z.enum(["delete", "anonymise", "keep"]),
            /** Where the code and the policy disagree, or anything a reviewer must know. */
            notes: text.optional(),
          })
          .strict()
      )
      .superRefine((items, ctx) => unique(items, (t) => t.name, ctx, "name")),
  })
  .strict();

// ── vendors.yaml ──
const hostPattern = z
  .string()
  .regex(
    /^(\*\.)?[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/,
    "must be a host such as api.example.com, or *.example.com for every subdomain"
  );
const vendorsSchema = z
  .array(
    z
      .object({
        key: kebab,
        name: text,
        role: z.enum(["processor", "merchant-of-record", "infrastructure", "cdn", "identity-provider"]),
        purpose: text,
        /** Kinds of personal data the vendor receives; empty when it receives none. */
        data: z.array(text),
        region: text,
        /** Hosts our pages or server contact. `*.example.com` covers every subdomain. */
        hosts: z.array(hostPattern),
        dpa: z.object({ url: z.union([httpsUrl, todoOwner]).nullable(), acceptedOn: isoDate.nullable() }).strict(),
        aup: z.object({ url: z.union([httpsUrl, todoOwner]).nullable(), reviewedOn: isoDate.nullable() }).strict(),
        accountOwner: text.nullable(),
        twoFactor: z.boolean().nullable(),
        billingAlert: z.boolean().nullable(),
        notes: text.optional(),
      })
      .strict()
  )
  .superRefine((vendors, ctx) => unique(vendors, (v) => v.key, ctx, "key"));

/** True when `host` is covered by a vendors.yaml host entry (`*.example.com` matches any subdomain). */
export function hostMatches(pattern: string, host: string): boolean {
  const h = host.toLowerCase();
  return pattern.startsWith("*.") ? h.endsWith(pattern.slice(1)) : h === pattern;
}

// ── claims.yaml ──
/**
 * Compiles a `banned` pattern. The register writes case-insensitive patterns with a leading `(?i)`, which
 * JavaScript does not accept inline, so it becomes the `i` flag here.
 */
export function compilePattern(source: string): RegExp {
  const insensitive = source.startsWith("(?i)");
  return new RegExp(insensitive ? source.slice(4) : source, insensitive ? "i" : "");
}
const pattern = text.refine((source) => {
  try {
    compilePattern(source);
    return true;
  } catch {
    return false;
  }
}, "must be a valid regular expression (a leading (?i) makes it case-insensitive)");
const claimsSchema = z
  .object({
    /** Repo-relative globs of the files that make claims to visitors. */
    scan: z.array(text).min(1),
    banned: z.array(
      z
        .object({
          pattern,
          why: text,
          /** The match is fine when this pattern also matches the same line. */
          allowNear: pattern.optional(),
        })
        .strict()
    ),
    allowed: z.array(z.object({ file: text, phrase: text, reason: text }).strict()),
  })
  .strict();

// ── license-allowlist.yaml ──
const licenseAllowlistSchema = z
  .object({
    /** SPDX ids any dependency may have. */
    allow: z.array(text).min(1),
    /** `package` may end in `*`. */
    exceptions: z.array(z.object({ package: text, license: text, reason: text }).strict()),
  })
  .strict();

// ── legal-versions.yaml: one entry per file in apps/web/content/pages/legal/ ──
const legalVersionsSchema = z.record(
  kebab,
  z
    .object({
      file: z.string().regex(/^apps\/web\/content\/pages\/legal\/[a-z0-9-]+\.mdx$/, "must be a legal page's path"),
      version: text,
      /** null until the owner publishes the page with a date. */
      effectiveDate: isoDate.nullable(),
    })
    .strict()
);

// ── calendar.yaml ──
const calendarSchema = z
  .array(
    z
      .object({
        id: kebab,
        what: text,
        /** A fixed date. */
        due: z.union([isoDate, todoOwner]).optional(),
        /** Or a recurring duty, counted from `lastDone`. */
        every: z.enum(["month", "quarter", "year"]).optional(),
        lastDone: isoDate.nullable().optional(),
        /** How many days before it is due the weekly run starts to warn. */
        warnDays: z.number().int().positive(),
      })
      .strict()
      .refine((item) => (item.due === undefined) !== (item.every === undefined), "give exactly one of due and every")
  )
  .superRefine((items, ctx) => unique(items, (i) => i.id, ctx, "id"));

// ── risk-register.md: a Markdown table ──
export const RISK_COLUMNS = ["ID", "Risk", "Owner", "Status", "Why", "Review by"] as const;
const riskRegisterSchema = z
  .array(
    z
      .object({
        id: z.string().regex(/^R-\d{2,}$/, "must look like R-07"),
        risk: text,
        owner: text,
        status: z.enum(["open", "accepted", "mitigated", "closed"]),
        why: text,
        /** A date as YYYY-MM-DD (checked by G-DOC-01), or words for a review tied to an event ("Before any DSA release"). */
        reviewBy: text.refine(
          (value) => !/^\d/.test(value) || isIsoDate(value),
          "a review date must be written as YYYY-MM-DD"
        ),
        /** Line of the row in the file. */
        line: z.number().int().positive(),
      })
      .strict()
  )
  .superRefine((rows, ctx) => unique(rows, (r) => r.id, ctx, "id"));

// ── Markdown tables ──
export interface MarkdownTable {
  header: string[];
  /** 1-based line of the header row. */
  line: number;
  rows: { line: number; cells: string[] }[];
}

const splitRow = (line: string) =>
  line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replace(/\\\|/g, "|"));

/** Every pipe table in a Markdown text (tables inside code fences are skipped). */
export function markdownTables(markdown: string): MarkdownTable[] {
  const lines = markdown.split("\n");
  const tables: MarkdownTable[] = [];
  let inFence = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) inFence = !inFence;
    if (inFence || !lines[i].trim().startsWith("|")) continue;
    const separator = lines[i + 1]?.trim() ?? "";
    if (!/^\|?\s*:?-{3,}/.test(separator)) continue;
    const table: MarkdownTable = { header: splitRow(lines[i]), line: i + 1, rows: [] };
    let j = i + 2;
    for (; j < lines.length && lines[j].trim().startsWith("|"); j++) {
      table.rows.push({ line: j + 1, cells: splitRow(lines[j]) });
    }
    tables.push(table);
    i = j - 1;
  }
  return tables;
}

function riskRows(markdown: string): unknown {
  const table = markdownTables(markdown).find((t) => RISK_COLUMNS.every((name, i) => t.header[i] === name));
  if (!table || table.header.length !== RISK_COLUMNS.length) {
    throw new Error(`no table with the columns ${RISK_COLUMNS.join(" | ")}`);
  }
  return table.rows.map(({ line, cells }) => {
    const [id, risk, owner, status, why, reviewBy, ...extra] = cells;
    // An extra cell (an unescaped "|" in the text) lands in a key the strict schema rejects.
    return { id, risk, owner, status, why, reviewBy, line, ...(extra.length > 0 ? { extraCells: extra } : {}) };
  });
}

// ── The register table ──
interface RegisterDef<S extends z.ZodType> {
  /** Repo-relative path. */
  file: string;
  format: "yaml" | "risk-table";
  schema: S;
  /** A missing file is a warning, not an error. Only for a register another task card creates. */
  optional?: boolean;
}
const def = <S extends z.ZodType>(d: RegisterDef<S>) => d;

export const REGISTERS = {
  // TODO(T-002): created with the logo clean-up on another branch; drop `optional` once that has merged.
  logoVerdicts: def({
    file: "governance/logo-verdicts.yaml",
    format: "yaml",
    schema: logoVerdictsSchema,
    optional: true,
  }),
  releaseBlocks: def({ file: "governance/release-blocks.yaml", format: "yaml", schema: releaseBlocksSchema }),
  dataInventory: def({ file: "governance/data-inventory.yaml", format: "yaml", schema: dataInventorySchema }),
  vendors: def({ file: "governance/vendors.yaml", format: "yaml", schema: vendorsSchema }),
  claims: def({ file: "governance/claims.yaml", format: "yaml", schema: claimsSchema }),
  licenseAllowlist: def({ file: "governance/license-allowlist.yaml", format: "yaml", schema: licenseAllowlistSchema }),
  legalVersions: def({ file: "governance/legal-versions.yaml", format: "yaml", schema: legalVersionsSchema }),
  calendar: def({ file: "governance/calendar.yaml", format: "yaml", schema: calendarSchema }),
  riskRegister: def({ file: "governance/risk-register.md", format: "risk-table", schema: riskRegisterSchema }),
};

export type RegisterName = keyof typeof REGISTERS;
export const REGISTER_NAMES = Object.keys(REGISTERS) as RegisterName[];
export type RegisterData<N extends RegisterName> = z.infer<(typeof REGISTERS)[N]["schema"]>;
export type Registers = { [N in RegisterName]: RegisterData<N> | null };

export type RiskRow = RegisterData<"riskRegister">[number];
export type ReleaseBlock = RegisterData<"releaseBlocks">[number];

export interface RegisterIssue {
  /** Where in the register, e.g. "0.forbid.production"; empty for the whole file. */
  path: string;
  message: string;
  line?: number;
}

export interface RegisterStatus<N extends RegisterName = RegisterName> {
  name: N;
  file: string;
  optional: boolean;
  state: "ok" | "missing" | "invalid";
  /** The parsed register; null unless `state` is "ok". */
  data: RegisterData<N> | null;
  issues: RegisterIssue[];
}

/** Reads and validates one register. `read` returns the file's text, or null when it does not exist. */
export function loadRegister<N extends RegisterName>(
  name: N,
  read: (file: string) => string | null
): RegisterStatus<N> {
  const { file, format, schema, optional = false }: RegisterDef<z.ZodType> = REGISTERS[name];
  const base = { name, file, optional, data: null };
  const source = read(file);
  if (source === null) return { ...base, state: "missing", issues: [] };

  let raw: unknown;
  try {
    // CORE_SCHEMA keeps `2026-12-02` a string (the default schema would turn it into a Date).
    raw = format === "yaml" ? yaml.load(source, { schema: yaml.CORE_SCHEMA }) : riskRows(source);
  } catch (error) {
    const line = error instanceof yaml.YAMLException && error.mark ? error.mark.line + 1 : undefined;
    const message = error instanceof yaml.YAMLException ? error.reason : (error as Error).message;
    return { ...base, state: "invalid", issues: [{ path: "", message, line }] };
  }

  const result = schema.safeParse(raw);
  if (result.success) return { ...base, state: "ok", data: result.data as RegisterData<N>, issues: [] };
  const lineOf = (path: PropertyKey[]) => {
    // Risk rows carry their own line; YAML positions are not tracked.
    const row = format === "risk-table" && Array.isArray(raw) ? raw[Number(path[0])] : undefined;
    return typeof row?.line === "number" ? (row.line as number) : undefined;
  };
  return {
    ...base,
    state: "invalid",
    issues: result.error.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
      line: lineOf(issue.path),
    })),
  };
}
