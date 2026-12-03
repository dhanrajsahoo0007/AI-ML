// G-IP-04: a company tag claims only what its data supports (T-030). A tag is "reported" (a public source says the
// company asked the question) only when the question is `source: outcome-school` (the licensed list compiled from
// public interview reports) or has `reportedVia` links; every other tag is "representative" (our own question,
// picked to fit the company's loop) and must never be worded as reported or asked. The basis is derived by one
// function, companyTagBasis in src/lib/company-tags.ts, and every label comes from the same module. This check fails
// when:
//   - a `reportedVia` (YAML question, follow-up, or <InterviewQuestion reportedVia={[…]}> in an article) is not a
//     non-empty list of { title, url } with https URLs, or backs no company tag;
//   - the basis function would mark a question as reported without a basis, or the labels word the representative
//     basis as reported or asked (or the reported basis as anything else);
//   - code under src/ words a company tag as reported outside src/lib/company-tags.ts (a hard-coded "Reported at",
//     "publicly reported at …", "where they were reported", "reported to ask" or "asked at/in interviews").
import yaml from "js-yaml";
import {
  COMPANY_TAG_BASES,
  companyQuestionsHeading,
  companyQuestionsNote,
  companyTagBasis,
  companyTagChipLabel,
} from "../../../src/lib/company-tags";
import { reportedViaProblem } from "../../../src/lib/report-links";
import { extractInterviewQuestions } from "../../../src/lib/question-answer";
import { escapeRegExp, finding, lineOf, type Check, type Finding } from "../types";

/** question-bank files that hold data, not questions (as in src/lib/question-bank.ts). */
const DATA_FILES = new Set(["taxonomy.yaml", "articles.yaml", "signals.yaml"]);

/** The module that owns the wording; the only file under src/ allowed to say "Reported at". */
const LABELS_FILE = "src/lib/company-tags.ts";

/** Wording that claims a company asked a question. Only company-tags.ts may produce it, and only for "reported". */
export const TAG_CLAIM =
  /\breported at\b|\breported in interviews\b|\bpublicly reported (at|\w+ questions)\b|\bwhere they were (publicly )?reported\b|\breported to ask\b|\basked (at|in) interviews\b/i;

/** What a representative label may never say. */
const CLAIM_WORDS = /\breport|\basked?\b/i;

interface RawQuestion {
  id?: unknown;
  q?: unknown;
  companies?: unknown;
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

const REPORT_FIX =
  "Give `reportedVia` as a list of { title, url } with https links to public reports that the company asked it, or remove `reportedVia` (the tag then shows as a practice pick)";

/** The problem with a question's reportedVia, or null. */
function reportProblem(reportedVia: unknown, companies: unknown): string | null {
  if (reportedVia === undefined) return null;
  return reportedViaProblem(reportedVia) ?? (hasCompanies(companies) ? null : "reportedVia without company tags");
}

const check: Check = {
  id: "G-IP-04",
  area: "ip",
  title: "Company tags say reported only with a source",
  severity: "error",
  modes: ["pr", "release", "scheduled"],
  baseline: false,
  run(ctx) {
    const bank = `${ctx.appDir}/content/question-bank/`;
    const findings: Finding[] = [];
    const add = (key: string, file: string, line: number | undefined, message: string, fix = REPORT_FIX) =>
      findings.push(finding(check, { key, file, line, message, fix }));

    // 1. reportedVia in the question bank and in articles.
    for (const file of ctx.trackedFiles()) {
      const name = file.slice(bank.length);
      if (!file.startsWith(bank) || name.includes("/") || !name.endsWith(".yaml") || DATA_FILES.has(name)) continue;
      const source = ctx.read(file) ?? "";
      const entries = yaml.load(source);
      if (!Array.isArray(entries)) continue; // content-check reports a malformed file
      for (const raw of entries as RawQuestion[]) {
        if (typeof raw?.id !== "string") continue;
        const line = lineOf(source, new RegExp(`id:\\s*["']?${escapeRegExp(raw.id)}["']?\\s*$`));
        const own = reportProblem(raw.reportedVia, raw.companies);
        if (own) add(`${name}#${raw.id}`, file, line, `question ${raw.id}: ${own}`);
        for (const follow of Array.isArray(raw.followUps) ? (raw.followUps as RawQuestion[]) : []) {
          const problem = reportProblem(follow?.reportedVia, follow?.companies);
          if (!problem) continue;
          add(`${name}#${raw.id}--${slug(String(follow.q ?? ""))}`, file, line, `a follow-up of ${raw.id}: ${problem}`);
        }
      }
    }

    for (const file of ctx.trackedFiles()) {
      if (!file.startsWith(`${ctx.appDir}/content/`) || !file.endsWith(".mdx")) continue;
      const source = ctx.read(file);
      if (!source?.includes("reportedVia")) continue;
      for (const q of extractInterviewQuestions(source)) {
        const problem = reportProblem(q.reportedVia, q.companies);
        if (!problem) continue;
        const rel = file.slice(`${ctx.appDir}/content/`.length).replace(/\.mdx$/, "");
        add(
          `${rel}#${slug(q.question)}`,
          file,
          lineOf(source, new RegExp(escapeRegExp(q.question.slice(0, 40)))),
          `article question "${q.question}": ${problem}`
        );
      }
    }

    // 2. The basis function and the labels, as the UI calls them.
    const labelsFile = `${ctx.appDir}/${LABELS_FILE}`;
    const labelFix = `Fix the wording in ${labelsFile}: "reported" only for the reported basis; the representative basis says what it is (a practice pick), never "reported" or "asked"`;
    const unbacked = [
      {},
      { source: "original" },
      { reportedVia: [] },
      { reportedVia: [{ title: "Blog", url: "http://example.com/a" }] },
    ];
    for (const [i, q] of unbacked.entries()) {
      if (companyTagBasis(q) !== "representative") {
        add(
          `basis/unbacked-${i}`,
          labelsFile,
          undefined,
          `companyTagBasis marks ${JSON.stringify(q)} as reported without a basis`,
          labelFix
        );
      }
    }
    for (const basis of COMPANY_TAG_BASES) {
      const labels = {
        chip: companyTagChipLabel(basis),
        heading: companyQuestionsHeading(basis),
        "company-heading": companyQuestionsHeading(basis, "Acme"),
        note: companyQuestionsNote(basis),
      };
      for (const [where, text] of Object.entries(labels)) {
        const wrong = basis === "reported" ? where !== "note" && !/^Reported\b/.test(text) : CLAIM_WORDS.test(text);
        if (!wrong) continue;
        add(`labels/${basis}/${where}`, labelsFile, undefined, `the ${basis} ${where} label reads "${text}"`, labelFix);
      }
    }

    // 3. No other code under src/ words a company tag as reported.
    const src = `${ctx.appDir}/src/`;
    for (const file of ctx.trackedFiles()) {
      if (!file.startsWith(src) || !/\.tsx?$/.test(file) || file === labelsFile) continue;
      if (/\.test\.tsx?$/.test(file) || file.startsWith(`${src}generated/`)) continue;
      const source = ctx.read(file);
      if (!source || !TAG_CLAIM.test(source)) continue;
      source.split("\n").forEach((text, i) => {
        const match = TAG_CLAIM.exec(text);
        // Comments may name the wording ("…show as Reported at chips"); only code and UI strings count.
        if (!match || /^\s*(\/\/|\*|\/\*)/.test(text)) return;
        add(
          `ui/${file.slice(src.length)}:${match[0].toLowerCase()}`,
          file,
          i + 1,
          `"${match[0]}" words a company tag as reported outside ${LABELS_FILE}`,
          `Use companyTagChipLabel / companyQuestionsHeading (${labelsFile}) with the question's companyTagBasis, so a representative tag reads as a practice pick`
        );
      });
    }
    return findings;
  },
};

export default check;
