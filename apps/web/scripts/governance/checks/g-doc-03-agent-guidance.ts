// G-DOC-03: the agent guidance keeps pointing at the gate (governance hardening B5). Every skill under
// .claude/skills/ that creates or changes content, assets, routes, migrations, sections or legal text tells the agent
// to run `npm run check:governance`, and .claude/settings.json still runs scripts/guard-release.sh before shell
// commands. Every skill folder must be classified below, so a new skill can't skip the question.
import { finding, lineOf, type Check, type Finding } from "../types";

const SKILLS_DIR = ".claude/skills";
const SETTINGS = ".claude/settings.json";
const GUARD = "scripts/guard-release.sh";
const GATE = "check:governance";

/** Skills that create or change content, assets, routes, migrations, sections, releases or legal text. */
export const COVERED_SKILLS = [
  "add-api-route",
  "add-article",
  "add-asset",
  "add-dsa-problem",
  "add-migration",
  "add-section",
  "change-legal-or-privacy",
  "governance-check",
  "release-section",
  "review-before-merge",
  "write-newsletter-issue",
] as const;

/** Skills that change none of those (each with its reason). Empty today. */
export const EXEMPT_SKILLS: Readonly<Record<string, string>> = {};

const SKILL_FILE = /^\.claude\/skills\/([^/]+)\/SKILL\.md$/;

interface HookEntry {
  matcher?: unknown;
  hooks?: unknown;
}

/** Whether settings.json wires `GUARD` as a PreToolUse command hook for Bash. */
function wiresGuard(settings: unknown): boolean {
  const pre = (settings as { hooks?: { PreToolUse?: unknown } } | null)?.hooks?.PreToolUse;
  if (!Array.isArray(pre)) return false;
  return pre.some((entry: HookEntry) => {
    const matcher = typeof entry?.matcher === "string" ? entry.matcher : "";
    let forBash = matcher === "" || matcher === "*";
    try {
      forBash ||= new RegExp(`^(?:${matcher})$`).test("Bash");
    } catch {
      // an invalid pattern matches nothing
    }
    return (
      forBash &&
      Array.isArray(entry.hooks) &&
      entry.hooks.some(
        (h: { type?: unknown; command?: unknown }) =>
          h?.type === "command" && typeof h.command === "string" && h.command.includes(GUARD)
      )
    );
  });
}

const check: Check = {
  id: "G-DOC-03",
  area: "docs",
  title: "Skills name the governance gate; the release guard stays wired",
  severity: "error",
  modes: ["pr", "release", "scheduled"],
  baseline: false,
  run(ctx) {
    const findings: Finding[] = [];
    const skills = ctx
      .trackedFiles()
      .map((f) => SKILL_FILE.exec(f)?.[1])
      .filter((s): s is string => Boolean(s));
    const covered = new Set<string>(COVERED_SKILLS);

    for (const skill of skills) {
      const file = `${SKILLS_DIR}/${skill}/SKILL.md`;
      if (covered.has(skill)) {
        const source = ctx.read(file) ?? "";
        if (!source.includes(GATE)) {
          findings.push(
            finding(check, {
              key: `skill/no-gate/${skill}`,
              file,
              message: `${file} changes what the gate checks but never tells the agent to run \`npm run ${GATE}\``,
              fix: `Add \`npm run ${GATE}\` to the skill's verify step (and the governance rule that belongs at that point in its flow)`,
            })
          );
        }
      } else if (!(skill in EXEMPT_SKILLS)) {
        findings.push(
          finding(check, {
            key: `skill/unclassified/${skill}`,
            file,
            message: `${file} is a new skill that G-DOC-03 does not know`,
            fix: `Add "${skill}" to COVERED_SKILLS (and name \`npm run ${GATE}\` in it) or, if it changes no content, assets, routes, migrations, sections or legal text, to EXEMPT_SKILLS with the reason, in apps/web/scripts/governance/checks/g-doc-03-agent-guidance.ts`,
          })
        );
      }
    }
    for (const skill of covered) {
      if (skills.includes(skill)) continue;
      findings.push(
        finding(check, {
          key: `skill/missing/${skill}`,
          file: `${SKILLS_DIR}/${skill}/SKILL.md`,
          message: `COVERED_SKILLS lists ${skill}, but ${SKILLS_DIR}/${skill}/SKILL.md does not exist`,
          fix: "Restore the skill, or update COVERED_SKILLS if it was renamed or merged into another",
        })
      );
    }

    const source = ctx.read(SETTINGS);
    let settings: unknown = null;
    try {
      settings = source === null ? null : JSON.parse(source);
    } catch {
      settings = null;
    }
    if (!wiresGuard(settings)) {
      findings.push(
        finding(check, {
          key: "settings/guard-not-wired",
          file: SETTINGS,
          line: lineOf(source, /PreToolUse/),
          message: `${SETTINGS} ${source === null ? "does not exist" : "no longer runs " + GUARD + " as a PreToolUse hook on Bash"}`,
          fix: `Restore the PreToolUse hook on Bash whose command runs ${GUARD} (see governance/README.md, Local enforcement)`,
        })
      );
    }
    return findings;
  },
};

export default check;
