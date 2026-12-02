// G-REL-01: nothing listed in governance/release-blocks.yaml is released where its block forbids it. A target is a
// section, one hub of a docs section, or a feature switch (`feature:<name>`). A target that does not exist is an
// error too, so a renamed section cannot slip out of its block.
import { APP_ENVS, type AppEnv } from "../../../src/features/sections/schema";
import { FEATURE_TARGET_PREFIX, type ReleaseBlock } from "../registers";
import { escapeRegExp, finding, lineOf, type Check, type Context, type Finding } from "../types";

const REGISTER = "governance/release-blocks.yaml";

/** The state of `target` in every environment, or an error message when it does not exist. */
function statesOf(
  ctx: Context,
  target: string
): { file: string; line?: number; states: Record<AppEnv, string> } | string {
  if (target.startsWith(FEATURE_TARGET_PREFIX)) {
    const name = target.slice(FEATURE_TARGET_PREFIX.length);
    const file = `${ctx.appDir}/content/features.yaml`;
    const states = ctx.features()[name];
    if (!states) return `feature switch "${name}" is not in ${file}`;
    return { file, line: lineOf(ctx.read(file), new RegExp(`^${escapeRegExp(name)}\\s*:`)), states };
  }

  const [key, hub] = target.split("/");
  const file = `${ctx.appDir}/content/sections.yaml`;
  const section = ctx.sections().find((s) => s.key === key);
  if (!section) return `section "${key}" is not in ${file}`;
  const line = lineOf(ctx.read(file), new RegExp(`^-\\s+key:\\s*${escapeRegExp(key)}\\s*$`));
  if (hub === undefined) return { file, line, states: section.release };

  if (section.kind !== "docs") return `section "${key}" is not a docs section, so it has no hubs`;
  const folder = `${ctx.appDir}/content/${key}/${hub}`;
  if (!ctx.trackedFiles().some((f) => f.startsWith(`${folder}/`) || f === `${folder}.mdx`)) {
    return `hub "${hub}" does not exist (no ${folder}/ or ${folder}.mdx)`;
  }
  // A hub follows its section unless its own hubRelease turns it off.
  const own = section.hubRelease?.[hub];
  const states = Object.fromEntries(
    APP_ENVS.map((env) => [env, own?.[env] === "off" ? "off" : section.release[env]])
  ) as Record<AppEnv, string>;
  return { file, line, states };
}

const check: Check = {
  id: "G-REL-01",
  area: "release",
  title: "Release-blocked sections, hubs and features stay unreleased",
  severity: "error",
  modes: ["pr", "release", "scheduled"],
  baseline: false,
  run(ctx) {
    const blocks: ReleaseBlock[] = ctx.registers.releaseBlocks ?? [];
    const registerText = ctx.read(REGISTER);
    const findings: Finding[] = [];
    for (const block of blocks) {
      const where = statesOf(ctx, block.target);
      if (typeof where === "string") {
        findings.push(
          finding(check, {
            key: `${block.target}/unknown`,
            file: REGISTER,
            line: lineOf(registerText, new RegExp(`target:\\s*["']?${escapeRegExp(block.target)}["']?\\s*$`)),
            message: `release block for ${block.target}: ${where}`,
            fix: `Point the block at the target's current name, or remove the block in a PR that shows its exit conditions met`,
          })
        );
        continue;
      }
      for (const env of APP_ENVS) {
        const state = where.states[env];
        const forbidden: readonly string[] = block.forbid[env] ?? [];
        if (!forbidden.includes(state)) continue;
        findings.push(
          finding(check, {
            key: `${block.target}/${env}`,
            file: where.file,
            line: where.line,
            message: `${block.target} is ${state} in ${env}, which ${REGISTER} forbids: ${block.reason}`,
            fix: `Set it back to off in ${env}, or remove the block once these are met: ${block.exit.join("; ")}`,
          })
        );
      }
    }
    return findings;
  },
};

export default check;
