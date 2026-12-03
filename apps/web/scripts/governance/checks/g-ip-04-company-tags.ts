// G-IP-04: a question tagged with companies says where that report comes from. A question in
// apps/web/content/question-bank/<category>.yaml (or one of its follow-ups), or an <InterviewQuestion> in an
// article with `companies={[…]}`, fails unless it is `source: outcome-school` (the licensed source) or has a
// `reportedVia` (the public report it comes from). `reportedVia` is not in the question schema yet (T-030 adds
// it), so today every other company-tagged question is listed in the baseline, which T-030 burns down.
import yaml from "js-yaml";
import { extractInterviewQuestions } from "../../../src/lib/question-answer";
import { escapeRegExp, finding, lineOf, type Check, type Finding } from "../types";

/** question-bank files that hold data, not questions (as in src/lib/question-bank.ts). */
const DATA_FILES = new Set(["taxonomy.yaml", "articles.yaml", "signals.yaml"]);

interface RawQuestion {
  id?: unknown;
  q?: unknown;
  companies?: unknown;
  source?: unknown;
  reportedVia?: unknown;
  followUps?: unknown;
}

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
const hasCompanies = (value: unknown) => Array.isArray(value) && value.length > 0;
const hasReport = (value: unknown) => typeof value === "string" && value.trim() !== "";

const FIX =
  "Add `reportedVia` with the public report (URL) the company tag comes from, or remove the company tag; do not claim a company asks it without a source";

const check: Check = {
  id: "G-IP-04",
  area: "ip",
  title: "Company-tagged questions name their source",
  severity: "error",
  modes: ["pr", "release", "scheduled"],
  baseline: true,
  run(ctx) {
    const bank = `${ctx.appDir}/content/question-bank/`;
    const findings: Finding[] = [];
    const add = (key: string, file: string, line: number | undefined, message: string) =>
      findings.push(finding(check, { key, file, line, message, fix: FIX }));

    for (const file of ctx.trackedFiles()) {
      const name = file.slice(bank.length);
      if (!file.startsWith(bank) || name.includes("/") || !name.endsWith(".yaml") || DATA_FILES.has(name)) continue;
      const source = ctx.read(file) ?? "";
      const entries = yaml.load(source);
      if (!Array.isArray(entries)) continue; // content-check reports a malformed file
      for (const raw of entries as RawQuestion[]) {
        if (typeof raw?.id !== "string") continue;
        const line = lineOf(source, new RegExp(`id:\\s*["']?${escapeRegExp(raw.id)}["']?\\s*$`));
        if (hasCompanies(raw.companies) && raw.source !== "outcome-school" && !hasReport(raw.reportedVia)) {
          add(`${name}#${raw.id}`, file, line, `question ${raw.id} is tagged with companies but has no source`);
        }
        // A follow-up is never outcome-school: it needs its own report.
        for (const follow of Array.isArray(raw.followUps) ? (raw.followUps as RawQuestion[]) : []) {
          if (!hasCompanies(follow?.companies) || hasReport(follow.reportedVia)) continue;
          add(
            `${name}#${raw.id}--${slug(String(follow.q ?? ""))}`,
            file,
            line,
            `a follow-up of ${raw.id} is tagged with companies but has no source`
          );
        }
      }
    }

    for (const file of ctx.trackedFiles()) {
      if (!file.startsWith(`${ctx.appDir}/content/`) || !file.endsWith(".mdx")) continue;
      const source = ctx.read(file);
      if (!source?.includes("<InterviewQuestion")) continue;
      for (const q of extractInterviewQuestions(source)) {
        if (!q.companies?.length) continue;
        const rel = file.slice(`${ctx.appDir}/content/`.length).replace(/\.mdx$/, "");
        add(
          `${rel}#${slug(q.question)}`,
          file,
          lineOf(source, new RegExp(escapeRegExp(q.question.slice(0, 40)))),
          `article question "${q.question}" is tagged with companies but has no source`
        );
      }
    }
    return findings;
  },
};

export default check;
