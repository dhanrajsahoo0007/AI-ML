import { z } from "zod";
import { isHttpsReportUrl } from "./company-tags";

// Validation of `reportedVia` (public reports backing a company tag, lib/company-tags.ts) with readable errors, for
// content validation (lib/question-bank.ts, components/mdx/article-interview-qa.tsx) and the governance check
// G-IP-04. Server and build only: client components import lib/company-tags.ts, which stays free of zod (zod costs
// ~10 kB in the browser and its `new Function("")` eval probe violates the enforced CSP). It accepts exactly what
// `isReportLinkList` in lib/company-tags.ts accepts, so a value that fails here never renders as "reported".

/** `reportedVia` on a YAML question or follow-up, or the `reportedVia` prop of `<InterviewQuestion>`. */
const reportedViaSchema = z
  .array(
    z.strictObject({
      title: z.string().trim().min(1, "title is required"),
      url: z.string().refine(isHttpsReportUrl, "must be an https URL"),
    })
  )
  .min(1, "list at least one report, or leave reportedVia out");

/** Why a `reportedVia` value is invalid, or null when it is fine. */
export function reportedViaProblem(value: unknown): string | null {
  const parsed = reportedViaSchema.safeParse(value);
  if (parsed.success) return null;
  const issue = parsed.error.issues[0];
  const at = issue?.path.length ? ` (${issue.path.join(".")})` : "";
  return `reportedVia${at}: ${issue?.message ?? "invalid"}; expected a list of { title, url } with https URLs`;
}
