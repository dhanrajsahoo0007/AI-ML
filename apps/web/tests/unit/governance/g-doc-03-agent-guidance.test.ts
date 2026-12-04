import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import check, { COVERED_SKILLS } from "../../../scripts/governance/checks/g-doc-03-agent-guidance";
import { run, virtualContext } from "./helpers";

// G-DOC-03 (governance hardening B5): every covered skill names the gate, every skill is classified, and
// .claude/settings.json still wires the release guard.

const SETTINGS = JSON.stringify({
  hooks: {
    PreToolUse: [
      {
        matcher: "Bash",
        hooks: [{ type: "command", command: 'sh -c \'f="$CLAUDE_PROJECT_DIR/scripts/guard-release.sh"; exec "$f"\'' }],
      },
    ],
  },
});

/** A repo with every covered skill naming the gate and the guard wired; `over` replaces or removes files. */
function repo(over: Record<string, string | null> = {}) {
  const files: Record<string, string> = { ".claude/settings.json": SETTINGS };
  for (const skill of COVERED_SKILLS) {
    files[`.claude/skills/${skill}/SKILL.md`] = `# ${skill}\n\n9. **Verify:** \`npm run check:governance\`.\n`;
  }
  for (const [file, text] of Object.entries(over)) {
    if (text === null) delete files[file];
    else files[file] = text;
  }
  return virtualContext(files);
}

describe("G-DOC-03 agent guidance", () => {
  it("passes when every covered skill names the gate and the guard is wired", async () => {
    expect(await run(check, repo())).toEqual([]);
  });

  it("fails for a covered skill that does not name the gate", async () => {
    const findings = await run(
      check,
      repo({ ".claude/skills/add-article/SKILL.md": "# add-article\n\nVerify: content-check.\n" })
    );
    expect(findings.map((f) => f.key)).toEqual(["skill/no-gate/add-article"]);
    expect(findings[0].file).toBe(".claude/skills/add-article/SKILL.md");
  });

  it("fails for a new skill nobody classified, and for a covered skill that disappeared", async () => {
    const findings = await run(
      check,
      repo({ ".claude/skills/add-podcast/SKILL.md": "# add-podcast\n", ".claude/skills/add-asset/SKILL.md": null })
    );
    expect(findings.map((f) => f.key).sort()).toEqual(["skill/missing/add-asset", "skill/unclassified/add-podcast"]);
  });

  it("fails when settings.json no longer runs the guard for Bash", async () => {
    const unwired = [
      null,
      "{ not json",
      JSON.stringify({ hooks: {} }),
      JSON.stringify({
        hooks: { PreToolUse: [{ matcher: "Edit", hooks: [{ type: "command", command: "scripts/guard-release.sh" }] }] },
      }),
      JSON.stringify({
        hooks: { PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "echo ok" }] }] },
      }),
    ];
    for (const settings of unwired) {
      const findings = await run(check, repo({ ".claude/settings.json": settings }));
      expect(
        findings.map((f) => f.key),
        String(settings)
      ).toEqual(["settings/guard-not-wired"]);
    }
    const anyTool = JSON.stringify({
      hooks: {
        PreToolUse: [{ matcher: "Bash|Write", hooks: [{ type: "command", command: "scripts/guard-release.sh" }] }],
      },
    });
    expect(await run(check, repo({ ".claude/settings.json": anyTool }))).toEqual([]);
  });

  it("the real repository: every skill folder is classified", () => {
    const dir = path.resolve(__dirname, "../../../../../.claude/skills");
    const folders = fs.readdirSync(dir).filter((f) => fs.existsSync(path.join(dir, f, "SKILL.md")));
    expect([...folders].sort()).toEqual([...COVERED_SKILLS].sort());
  });
});
