import { describe, expect, it } from "vitest";
import check, { TAG_CLAIM } from "../../../scripts/governance/checks/g-ip-04-company-tags";
import { run, virtualContext } from "./helpers";

const BANK = "apps/web/content/question-bank";
const REPORT = "[{ title: Acme interview write-up, url: 'https://blog.acme.com/interviews' }]";

describe("G-IP-04 company tags claim only what their data supports", () => {
  it("has no baseline: every finding is fixed, not listed", () => {
    expect(check.baseline).toBe(false);
  });

  it("passes for licensed questions, valid reports, our own tagged questions and code that uses the labels", async () => {
    const ctx = virtualContext({
      [`${BANK}/rag.yaml`]: `- id: q1
  q: One?
  companies: [Acme]
  source: outcome-school
- id: q2
  q: Two?
  companies: [Acme]
  reportedVia: ${REPORT}
  followUps:
    - q: And then?
      companies: [Acme]
      reportedVia: ${REPORT}
- id: q3
  q: Three? (our own, representative)
  companies: [Acme]
  followUps:
    - q: Why?
      companies: [Acme]
`,
      // Data files are not questions.
      [`${BANK}/taxonomy.yaml`]: "- id: x\n  companies: [Acme]\n  reportedVia: nope\n",
      "apps/web/content/a.mdx":
        '<InterviewQuestion question="Why?" level="Mid" companies={["Acme"]} reportedVia={[{ title: "Acme blog", url: "https://blog.acme.com/a" }]}>\nBecause.\n</InterviewQuestion>\n\n<InterviewQuestion question="How?" companies={["Acme"]}>\nSo.\n</InterviewQuestion>\n',
      "apps/web/src/components/tags.tsx":
        '// Shows "Reported at" chips through the label module.\nexport const label = companyTagChipLabel(basis);\nconst credit = "compiled from publicly reported interviews";\n',
      "apps/web/src/lib/company-tags.ts": 'export const chip = "Reported at";\n',
      "apps/web/src/components/tags.test.tsx": 'expect(html).toContain("Reported at");\n',
    });
    expect(await run(check, ctx)).toEqual([]);
  });

  it("fails for invalid reports, reports without companies and hard-coded reported wording", async () => {
    const ctx = virtualContext({
      [`${BANK}/rag.yaml`]: `- id: q1
  q: One?
  companies: [Acme]
  reportedVia: https://blog.acme.com/interviews
  followUps:
    - q: What breaks first?
      companies: [Beta]
      reportedVia: [{ title: Blog, url: "http://blog.beta.com/a" }]
- id: q2
  q: Two?
  reportedVia: ${REPORT}
`,
      "apps/web/content/sd/scaling.mdx":
        'Intro\n\n<InterviewQuestion question="Scale it how?" level="Mid" companies={["Acme"]} reportedVia={REPORTS}>\nLike so.\n</InterviewQuestion>\n',
      "apps/web/src/app/companies/page.tsx":
        'const lead = "Questions publicly reported at top AI companies";\n<span>Reported at</span>\n',
    });
    const findings = await run(check, ctx);
    expect(findings.map((f) => [f.key, f.file, f.line])).toEqual([
      ["rag.yaml#q1", `${BANK}/rag.yaml`, 1],
      ["rag.yaml#q1--what-breaks-first", `${BANK}/rag.yaml`, 1],
      ["rag.yaml#q2", `${BANK}/rag.yaml`, 9],
      ["sd/scaling#scale-it-how", "apps/web/content/sd/scaling.mdx", 3],
      ["ui/app/companies/page.tsx:publicly reported at", "apps/web/src/app/companies/page.tsx", 1],
      ["ui/app/companies/page.tsx:reported at", "apps/web/src/app/companies/page.tsx", 2],
    ]);
    expect(findings[2].message).toMatch(/without company tags/);
    expect(findings[1].message).toMatch(/https/);
  });

  it("recognises the claim wording it bans, and not neutral uses of 'reported'", () => {
    for (const text of [
      "Reported at",
      "Publicly reported Meta questions",
      "tagged with the companies where they were publicly reported",
      "Reported in interviews",
      "the questions it is publicly reported to ask",
      "Asked in interviews",
    ]) {
      expect(text).toMatch(TAG_CLAIM);
    }
    for (const text of ["compiled from publicly reported interviews", "Practice for", "the loop, as reported"]) {
      expect(text).not.toMatch(TAG_CLAIM);
    }
  });
});
