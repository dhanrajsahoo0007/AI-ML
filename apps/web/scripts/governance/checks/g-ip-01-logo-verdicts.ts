// G-IP-01: every brand logo file under apps/web/assets/logos (types logo, tech-icon, system-logo; in-house
// `glyph-mark` system marks excepted) names its brand with `brand:` in its sidecar, and that brand's verdict in
// governance/logo-verdicts.yaml is `ok` and was checked within the last 12 months.
import yaml from "js-yaml";
import { assetIdOf, assetTypeOf, sidecarSchema, type Sidecar } from "../../../src/lib/asset-schema";
import { addMonths } from "../text";
import { escapeRegExp, finding, lineOf, type Check, type Context, type Finding } from "../types";

const REGISTER = "governance/logo-verdicts.yaml";
const LOGO_TYPES = new Set(["logo", "tech-icon", "system-logo"]);
export const SIDECAR_SUFFIX = ".meta.yaml";

/** An asset's sidecar as the asset build reads it; defaults when there is none, null when it is invalid. */
export function readSidecar(ctx: Context, assetFile: string): Sidecar | null {
  const file = `${assetIdOf(assetFile)}${SIDECAR_SUFFIX}`;
  const text = ctx.read(file);
  if (text === null) return sidecarSchema.parse({});
  try {
    const parsed = sidecarSchema.safeParse(yaml.load(text) ?? {});
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

const check: Check = {
  id: "G-IP-01",
  area: "ip",
  title: "Every brand logo has an ok, current verdict",
  severity: "error",
  modes: ["pr", "release", "scheduled"],
  baseline: false,
  run(ctx) {
    const verdicts = ctx.registers.logoVerdicts;
    if (!verdicts) return [];
    const assetsDir = `${ctx.appDir}/assets/`;
    const registerText = ctx.read(REGISTER);
    const findings: Finding[] = [];

    for (const file of ctx.trackedFiles()) {
      if (!file.startsWith(`${assetsDir}logos/`) || file.endsWith(SIDECAR_SUFFIX)) continue;
      const rel = file.slice(assetsDir.length);
      const type = assetTypeOf(rel);
      if (!type || !LOGO_TYPES.has(type)) continue;
      const id = assetIdOf(rel);
      const meta = readSidecar(ctx, file);
      if (!meta) continue; // an invalid sidecar fails content-check and the asset build
      if (type === "system-logo" && meta.source === "original" && meta.tags.includes("glyph-mark")) continue;

      const add = (key: string, message: string, fix: string, at?: { file: string; line?: number }) =>
        findings.push(finding(check, { key: `${id}/${key}`, file: at?.file ?? file, line: at?.line, message, fix }));
      if (!meta.brand) {
        add(
          "no-brand",
          `${id} is a brand logo without \`brand:\` in its sidecar`,
          `Add \`brand: <key>\` (a key of ${REGISTER}) to ${assetIdOf(file)}${SIDECAR_SUFFIX}, or delete the logo`
        );
        continue;
      }
      const verdict = verdicts[meta.brand];
      const at = { file: REGISTER, line: lineOf(registerText, new RegExp(`^${escapeRegExp(meta.brand)}\\s*:`)) };
      if (!verdict) {
        add(
          "unknown-brand",
          `${id} names brand "${meta.brand}", which is not in ${REGISTER}`,
          `Add the brand to ${REGISTER} with its verdict and evidence, or fix the sidecar's brand key`
        );
      } else if (verdict.verdict !== "ok") {
        add(
          "not-ok",
          `${id}: the verdict for ${meta.brand} is ${verdict.verdict}, so its logo may not be shown`,
          `Delete the logo file and its sidecar (pages show the name instead), or record written permission in ${REGISTER}`,
          at
        );
      } else if (addMonths(verdict.checkedOn, 12) < ctx.today) {
        add(
          "stale",
          `${id}: the verdict for ${meta.brand} was checked on ${verdict.checkedOn}, more than 12 months ago`,
          `Re-check the brand's logo terms and update checkedOn (and evidence) in ${REGISTER}`,
          at
        );
      }
    }
    return findings;
  },
};

export default check;
