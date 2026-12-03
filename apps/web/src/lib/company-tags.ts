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
// the functions below. Pure and dependency-free (no server-only, no zod), so client components and the governance
// gate use it too: zod in the browser bundle cost the companies page ~10 kB, and zod's `new Function("")` eval probe
// is a `script-src` violation under the enforced CSP. The zod schema for `reportedVia` and its error messages live in
// lib/report-links.ts (content validation and the governance check only); `isReportLinkList` here accepts exactly
// what that schema accepts (lib/company-tags.test.ts holds the two together).

export type CompanyTagBasis = "reported" | "representative";

export const COMPANY_TAG_BASES: readonly CompanyTagBasis[] = ["reported", "representative"];

/** A public report that a company asked the question. */
export interface ReportLink {
  title: string;
  url: string;
}

/** An https URL with a dotted host and no whitespace (what `reportedVia` links must be). */
export function isHttpsReportUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.includes(".") && !/\s/.test(value);
  } catch {
    return false;
  }
}

/** A valid `reportedVia`: a non-empty list of exactly { title, url }, a non-blank title and an https URL. */
export function isReportLinkList(value: unknown): value is readonly ReportLink[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((link: unknown) => {
      if (typeof link !== "object" || link === null || Array.isArray(link)) return false;
      const keys = Object.keys(link);
      if (keys.length !== 2 || !keys.includes("title") || !keys.includes("url")) return false;
      const { title, url } = link as { title: unknown; url: unknown };
      return typeof title === "string" && title.trim().length > 0 && isHttpsReportUrl(url);
    })
  );
}

/**
 * The one place a company tag's basis is decided: reported only with a basis in the data (the licensed Outcome
 * School source, or at least one valid `reportedVia` link). Anything else is representative.
 */
export function companyTagBasis(q: { source?: string; reportedVia?: readonly ReportLink[] }): CompanyTagBasis {
  if (q.source === "outcome-school") return "reported";
  return isReportLinkList(q.reportedVia) ? "reported" : "representative";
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
