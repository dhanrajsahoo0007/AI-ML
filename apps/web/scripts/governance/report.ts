// Turns the findings of a run into the three outputs: terminal lines, the GitHub step summary (Markdown) and
// the `--json` file.
import { AREAS, type Area, type Check, type Finding, type Mode } from "./types";

/** `new` counts towards the result; `baselined` and `suppressed` are listed and counted, but never fail the run. */
export type FindingStatus = "new" | "baselined" | "suppressed";

export interface ReportedFinding extends Finding {
  status: FindingStatus;
  /** The reason given in the `governance-allow` comment, for a suppressed finding. */
  reason?: string;
}

interface Counts {
  errors: number;
  warnings: number;
  baselined: number;
  suppressed: number;
}

export interface Report {
  mode: Mode;
  today: string;
  checks: { id: string; area: Area; title: string }[];
  findings: ReportedFinding[];
  /** One row per area that had a check in this run. */
  areas: ({ area: Area; checks: number } & Counts)[];
  totals: Counts;
  passed: boolean;
}

export function buildReport(input: {
  mode: Mode;
  today: string;
  checks: Check[];
  findings: ReportedFinding[];
}): Report {
  const areaOf = new Map(input.checks.map((check) => [check.id, check.area]));
  const count = (findings: ReportedFinding[]): Counts => ({
    errors: findings.filter((f) => f.status === "new" && f.severity === "error").length,
    warnings: findings.filter((f) => f.status === "new" && f.severity === "warn").length,
    baselined: findings.filter((f) => f.status === "baselined").length,
    suppressed: findings.filter((f) => f.status === "suppressed").length,
  });
  const areas = AREAS.filter((area) => input.checks.some((check) => check.area === area)).map((area) => ({
    area,
    checks: input.checks.filter((check) => check.area === area).length,
    ...count(input.findings.filter((f) => areaOf.get(f.check) === area)),
  }));
  const totals = count(input.findings);
  return {
    mode: input.mode,
    today: input.today,
    checks: input.checks.map(({ id, area, title }) => ({ id, area, title })),
    findings: input.findings,
    areas,
    totals,
    passed: totals.errors === 0,
  };
}

const label = (f: ReportedFinding) => (f.status === "new" ? f.severity : f.status);
const location = (f: Finding) => (f.file ? `${f.file}${f.line ? `:${f.line}` : ""}` : f.key);

/** `G-IP-01 error apps/web/assets/logos/companies/openai.svg  <message>  → <fix>` */
export function formatFinding(f: ReportedFinding): string {
  const tail = f.status === "suppressed" ? `allowed: ${f.reason}` : f.fix;
  return `${f.check} ${label(f)} ${location(f)}  ${f.message}  → ${tail}`;
}

const ORDER: Record<string, number> = { error: 0, warn: 1, baselined: 2, suppressed: 3 };
const sorted = (findings: ReportedFinding[]) =>
  [...findings].sort(
    (a, b) => ORDER[label(a)] - ORDER[label(b)] || a.check.localeCompare(b.check) || a.key.localeCompare(b.key)
  );

const verdict = (report: Report) => (report.passed ? "PASS" : "FAIL");
const totalsLine = (report: Report) =>
  `${report.checks.length} check(s), ${report.totals.errors} error(s), ${report.totals.warnings} warning(s), ` +
  `${report.totals.baselined} baselined, ${report.totals.suppressed} suppressed`;

const COLUMNS = ["Area", "Checks", "Errors", "Warnings", "Baselined", "Suppressed"];
const areaRows = (report: Report) =>
  report.areas.map((a) => [a.area, a.checks, a.errors, a.warnings, a.baselined, a.suppressed].map(String));

/** The terminal output: one line per finding, then the summary table by area and the verdict. */
export function formatText(report: Report): string[] {
  const rows = [COLUMNS, ...areaRows(report)];
  const widths = COLUMNS.map((_, i) => Math.max(...rows.map((row) => row[i].length)));
  const table = rows.map((row) =>
    row
      .map((cell, i) => (i === 0 ? cell.padEnd(widths[i]) : cell.padStart(widths[i])))
      .join("  ")
      .trimEnd()
  );
  const findings = sorted(report.findings).map(formatFinding);
  return [
    ...findings,
    ...(findings.length > 0 ? [""] : []),
    ...table,
    "",
    `check:governance (${report.mode} mode, ${report.today}): ${totalsLine(report)}: ${verdict(report)}`,
  ];
}

const cell = (value: string) => value.replace(/\|/g, "\\|").replace(/\n/g, " ");

/** Appended to the file named by GITHUB_STEP_SUMMARY. */
export function formatMarkdown(report: Report): string {
  const table = (header: string[], rows: string[][]) => [
    `| ${header.join(" | ")} |`,
    `| ${header.map(() => "---").join(" | ")} |`,
    ...rows.map((row) => `| ${row.map(cell).join(" | ")} |`),
  ];
  const findings = sorted(report.findings);
  return [
    `### Governance (${report.mode} mode): ${verdict(report)}`,
    "",
    `${totalsLine(report)}.`,
    "",
    ...table(COLUMNS, areaRows(report)),
    "",
    ...(findings.length > 0
      ? [
          ...table(
            ["Check", "Result", "Where", "What is wrong", "Fix"],
            findings.map((f) => [
              f.check,
              label(f),
              location(f),
              f.message,
              f.status === "suppressed" ? `allowed: ${f.reason}` : f.fix,
            ])
          ),
          "",
        ]
      : []),
  ].join("\n");
}

export function formatJson(report: Report): string {
  return `${JSON.stringify(report, null, 2)}\n`;
}
