import { describe, expect, it } from "vitest";
import check from "../../../scripts/governance/checks/g-ip-04-company-tags";
import { run, virtualContext } from "./helpers";

const BANK = "apps/web/content/question-bank";

describe("G-IP-04 company-tagged questions", () => {
  it("is baseline-able (T-030 adds reportedVia and burns the baseline down)", () => {
    expect(check.baseline).toBe(true);
  });

  it("passes for licensed questions, questions with a report and questions without company tags", async () => {
    const ctx = virtualContext({
      [`${BANK}/rag.yaml`]: `- id: q1
  q: One?
  companies: [Acme]
  source: outcome-school
- id: q2
  q: Two?
  companies: [Acme]
  reportedVia: https://blog.acme.com/interviews
  followUps:
    - q: And then?
      companies: [Acme]
      reportedVia: https://blog.acme.com/interviews
- id: q3
  q: Three?
`,
      // Data files are not questions.
      [`${BANK}/taxonomy.yaml`]: "- id: x\n  companies: [Acme]\n",
      "apps/web/content/a.mdx": '<InterviewQuestion question="Why?" level="Mid">\nBecause.\n</InterviewQuestion>\n',
    });
    expect(await run(check, ctx)).toEqual([]);
  });

  it("fails for company-tagged questions, follow-ups and article questions without a source", async () => {
    const ctx = virtualContext({
      [`${BANK}/rag.yaml`]: `- id: q1
  q: One?
  companies: [Acme]
  followUps:
    - q: What breaks first?
      companies: [Beta]
- id: q2
  q: Two?
  companies: [Acme]
  source: outcome-school
  followUps:
    - q: And then?
      companies: [Acme]
`,
      "apps/web/content/sd/scaling.mdx":
        'Intro\n\n<InterviewQuestion question="Scale it how?" level="Mid" companies={["Acme"]}>\nLike so.\n</InterviewQuestion>\n',
    });
    const findings = await run(check, ctx);
    expect(findings.map((f) => [f.key, f.file, f.line])).toEqual([
      ["rag.yaml#q1", `${BANK}/rag.yaml`, 1],
      ["rag.yaml#q1--what-breaks-first", `${BANK}/rag.yaml`, 1],
      ["rag.yaml#q2--and-then", `${BANK}/rag.yaml`, 7],
      ["sd/scaling#scale-it-how", "apps/web/content/sd/scaling.mdx", 3],
    ]);
  });
});
