import { z } from "zod";

// What a company tag on an interview question claims, and how the site words it (governance T-030).
//
// A tag has one of two bases:
// - "reported": a public source says the company asked it. Either the question is adapted from Outcome School's
//   list, which is compiled from publicly reported interviews (`source: outcome-school`), or it carries
//   `reportedVia`, https links to the public reports.
// - "representative": everything else. The question is our own, tagged because it fits that company's interview
//   loop. Nothing says the company asks it, so the UI never says "reported" or "asked" for it.
//
// The basis is never written in content: `companyTagBasis` derives it from the data, and every label comes from
// the functions below. Pure module (no server-only), so client components and the governance gate use it too.

export type CompanyTagBasis = "reported" | "representative";

export const COMPANY_TAG_BASES: readonly CompanyTagBasis[] = ["reported", "representative"];

/** A public report that a company asked the question. */
export interface ReportLink {
  title: string;
  url: string;
}

const httpsUrl = z.string().refine((value) => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.includes(".") && !/\s/.test(value);
  } catch {
    return false;
  }
}, "must be an https URL");

/** `reportedVia` on a YAML question or follow-up, or the `reportedVia` prop of `<InterviewQuestion>`. */
export const reportedViaSchema = z
  .array(z.strictObject({ title: z.string().trim().min(1, "title is required"), url: httpsUrl }))
  .min(1, "list at least one report, or leave reportedVia out");

/** Why a `reportedVia` value is invalid, or null when it is fine. */
export function reportedViaProblem(value: unknown): string | null {
  const parsed = reportedViaSchema.safeParse(value);
  if (parsed.success) return null;
  const issue = parsed.error.issues[0];
  const at = issue?.path.length ? ` (${issue.path.join(".")})` : "";
  return `reportedVia${at}: ${issue?.message ?? "invalid"}; expected a list of { title, url } with https URLs`;
}

/**
 * The one place a company tag's basis is decided: reported only with a basis in the data (the licensed Outcome
 * School source, or at least one valid `reportedVia` link). Anything else is representative.
 */
export function companyTagBasis(q: { source?: string; reportedVia?: readonly ReportLink[] }): CompanyTagBasis {
  if (q.source === "outcome-school") return "reported";
  return q.reportedVia && reportedViaProblem(q.reportedVia) === null ? "reported" : "representative";
}

/** The words before a question's company chips. */
export function companyTagChipLabel(basis: CompanyTagBasis): string {
  return basis === "reported" ? "Reported at" : "Practice for";
}

/** The label before a question's `reportedVia` links. */
export const REPORTED_VIA_LABEL = "Reported via:";

/** The heading of a company's question list for one basis; without a company, the heading of all tagged questions. */
export function companyQuestionsHeading(basis: CompanyTagBasis, companyName?: string): string {
  if (basis === "reported") return companyName ? `Reported at ${companyName}` : "Reported at a named company";
  return companyName ? `Selected for ${companyName} interviews` : "Selected for company interviews";
}

/** One line under that heading saying what the tags mean. */
export function companyQuestionsNote(basis: CompanyTagBasis): string {
  return basis === "reported"
    ? "A public source says the company asked these: each links its report, or comes from the Outcome School list credited below."
    : "Our own questions, picked to fit the company's interview loop: practice material, with no public source behind the tag.";
}
