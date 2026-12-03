// G-OPS-01: new migrations are additive (expand/contract). A migration SQL file in apps/web/drizzle/ that is not on
// origin/main fails when a statement drops a table or column, changes a column's type, sets NOT NULL, or adds a
// NOT NULL column without a DEFAULT. A deliberate contract step is allowed with a comment
// `-- governance-allow: G-OPS-01 <reason>` on the statement's line or the line before it.
import { lineAt } from "../text";
import { finding, type Check, type Finding } from "../types";

const BASE = "origin/main";

const RULES: { re: RegExp; what: string }[] = [
  { re: /\bDROP\s+TABLE\b/i, what: "drops a table" },
  { re: /\bDROP\s+COLUMN\b/i, what: "drops a column" },
  { re: /\bALTER\s+COLUMN\s+("[^"]+"|\S+)\s+(SET\s+DATA\s+)?TYPE\b/i, what: "changes a column's type" },
  { re: /\bSET\s+NOT\s+NULL\b/i, what: "sets NOT NULL on an existing column" },
];
const ADD_COLUMN = /\bADD\s+COLUMN\b/i;

/** Statements of a SQL file (split on `;` and drizzle's `--> statement-breakpoint`) with their first line. */
function statements(sql: string): { text: string; line: number }[] {
  const out: { text: string; line: number }[] = [];
  let start = 0;
  const re = /;|-->\s*statement-breakpoint/g;
  for (let m = re.exec(sql); ; m = re.exec(sql)) {
    const end = m ? m.index : sql.length;
    const raw = sql.slice(start, end);
    // The first character that is neither blank nor inside a leading `--` comment.
    const lead = /^(?:\s|--[^\n]*)*/.exec(raw)![0].length;
    // Comments stay out of the match but keep their lines, so the reported line is the statement's.
    const text = raw.replace(/--[^\n]*/g, "").trim();
    if (text) out.push({ text, line: lineAt(sql, start + lead) });
    if (!m) break;
    start = end + m[0].length;
  }
  return out;
}

const check: Check = {
  id: "G-OPS-01",
  area: "ops",
  title: "New migrations are additive",
  severity: "error",
  modes: ["pr", "release", "scheduled"],
  baseline: false,
  run(ctx) {
    const dir = `${ctx.appDir}/drizzle/`;
    const migrations = ctx
      .trackedFiles()
      .filter((f) => f.startsWith(dir) && f.endsWith(".sql") && !f.slice(dir.length).includes("/"));
    if (migrations.length === 0) return [];

    let onMain: Set<string>;
    try {
      onMain = new Set(ctx.git(["ls-tree", "-r", "--name-only", BASE, "--", dir]).split("\n").filter(Boolean));
    } catch (error) {
      return [
        finding(check, {
          key: "no-base",
          severity: ctx.mode === "pr" ? "warn" : "error",
          message: `cannot list the migrations on ${BASE}: ${(error as Error).message.split("\n")[0]}`,
          fix: "Fetch main first (git fetch origin main; in CI check out with fetch-depth: 0)",
        }),
      ];
    }

    const findings: Finding[] = [];
    for (const file of migrations.filter((f) => !onMain.has(f))) {
      const sql = ctx.read(file) ?? "";
      for (const statement of statements(sql)) {
        const flat = statement.text.replace(/\s+/g, " ");
        const problems = RULES.filter((r) => r.re.test(flat)).map((r) => r.what);
        if (ADD_COLUMN.test(flat) && /\bNOT\s+NULL\b/i.test(flat) && !/\bDEFAULT\b/i.test(flat)) {
          problems.push("adds a NOT NULL column without a DEFAULT");
        }
        for (const what of problems) {
          findings.push(
            finding(check, {
              key: `${file.slice(dir.length)}:${statement.line}:${what}`,
              file,
              line: statement.line,
              message: `${flat.slice(0, 80)}${flat.length > 80 ? "…" : ""}: ${what}, which breaks the code still running during a deploy`,
              fix: "Make it additive (expand now, contract in a later release once no code uses the old shape), or, for a reviewed contract step, add `-- governance-allow: G-OPS-01 <reason>` on the line before it",
            })
          );
        }
      }
    }
    return findings;
  },
};

export default check;
