import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { companyTagBasis, isReportLinkList } from "./company-tags";
import { reportedViaProblem } from "./report-links";

const report = { title: "Acme interview write-up", url: "https://blog.acme.com/interviews" };

// Valid and invalid `reportedVia` values: the client-side check and the zod schema must agree on every one.
const CASES: [string, unknown, boolean][] = [
  ["one report", [report], true],
  ["two reports", [report, { title: "  Second  ", url: "https://news.example.org/a?b=1" }], true],
  ["empty list", [], false],
  ["not a list", "https://blog.acme.com/interviews", false],
  ["a single object", report, false],
  ["null", null, false],
  ["a null entry", [null], false],
  ["an array entry", [["Acme", "https://blog.acme.com"]], false],
  ["http URL", [{ title: "Blog", url: "http://blog.acme.com/a" }], false],
  ["host without a dot", [{ title: "Blog", url: "https://localhost/a" }], false],
  ["URL with whitespace", [{ title: "Blog", url: "https://blog.acme.com/a b" }], false],
  ["not a URL", [{ title: "Blog", url: "blog.acme.com" }], false],
  ["URL not a string", [{ title: "Blog", url: 42 }], false],
  ["blank title", [{ title: "   ", url: report.url }], false],
  ["missing title", [{ url: report.url }], false],
  ["missing url", [{ title: "Blog" }], false],
  ["extra key", [{ ...report, note: "x" }], false],
  ["one bad entry of two", [report, { title: "Blog", url: "http://blog.acme.com" }], false],
];

describe("company tag basis", () => {
  it.each(CASES)("%s: isReportLinkList and reportedViaProblem agree", (_name, value, valid) => {
    expect(isReportLinkList(value)).toBe(valid);
    expect(reportedViaProblem(value) === null).toBe(valid);
  });

  it("is reported only for the licensed source or valid report links", () => {
    expect(companyTagBasis({ source: "outcome-school" })).toBe("reported");
    expect(companyTagBasis({ reportedVia: [report] })).toBe("reported");
    expect(companyTagBasis({})).toBe("representative");
    expect(companyTagBasis({ source: "original" })).toBe("representative");
    for (const [, value, valid] of CASES) {
      if (!Array.isArray(value)) continue;
      expect(companyTagBasis({ reportedVia: value as never })).toBe(valid ? "reported" : "representative");
    }
  });

  it("names the problem with an invalid reportedVia", () => {
    expect(reportedViaProblem([{ title: "Blog", url: "http://blog.acme.com" }])).toMatch(
      /^reportedVia \(0\.url\): must be an https URL/
    );
    expect(reportedViaProblem([])).toMatch(/list at least one report/);
  });

  // Client components import company-tags.ts. zod there put ~10 kB on the companies page (over its size budget) and
  // its `new Function("")` eval probe raised a script-src violation under the enforced CSP (CI run 47157931947).
  it("company-tags.ts imports nothing at runtime, so no dependency reaches the browser through it", () => {
    const source = fs.readFileSync(path.join(__dirname, "company-tags.ts"), "utf8");
    const imports = [...source.matchAll(/^import\s+(?!type\b).*$/gm)].map((m) => m[0]);
    expect(imports).toEqual([]);
  });
});
