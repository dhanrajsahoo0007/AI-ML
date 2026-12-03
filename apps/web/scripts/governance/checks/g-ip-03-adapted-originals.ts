// G-IP-03: an asset that says it is adapted or redrawn from someone else's figure is not recorded as our own.
// Fails when "adapted from", "redrawn from" or "Figure N of/in/from" appears in an asset's sidecar caption, or in
// the MDX tag that references the asset (its caption) or the line just before or after it, while the asset's
// sidecar says `source: original`. The fix is a LICENSES.yaml entry and `source: <key>`, or a figure of our own.
import { findRefs } from "../../build-assets.lib";
import { assetIdOf, assetTypeOf } from "../../../src/lib/asset-schema";
import { blankMarkdownCode, lineAt } from "../text";
import { finding, type Check, type Finding } from "../types";
import { readSidecar, SIDECAR_SUFFIX } from "./g-ip-01-logo-verdicts";

export const ADAPTED = /adapted from|redrawn from|figure \d+ (of|in|from)/i;

const check: Check = {
  id: "G-IP-03",
  area: "ip",
  title: "Adapted figures are not marked as original",
  severity: "error",
  modes: ["pr", "release", "scheduled"],
  baseline: false,
  run(ctx) {
    const assetsDir = `${ctx.appDir}/assets/`;
    const tracked = ctx.trackedFiles();

    // Asset id → its file and whether its sidecar says source: original.
    const assets = new Map<string, { file: string; original: boolean; caption?: string }>();
    for (const file of tracked) {
      if (!file.startsWith(assetsDir) || file.endsWith(SIDECAR_SUFFIX)) continue;
      const rel = file.slice(assetsDir.length);
      if (!rel.includes("/") || !assetTypeOf(rel)) continue;
      const meta = readSidecar(ctx, file);
      if (!meta) continue;
      assets.set(assetIdOf(rel), { file, original: meta.source === "original", caption: meta.caption });
    }

    const findings: Finding[] = [];
    const fix = (id: string) =>
      `Record the source in ${ctx.appDir}/assets/LICENSES.yaml and set \`source: <key>\` in the sidecar of ${id}, or replace the figure with one of our own and drop the wording`;

    for (const [id, asset] of assets) {
      if (!asset.original || !asset.caption || !ADAPTED.test(asset.caption)) continue;
      findings.push(
        finding(check, {
          key: `sidecar/${id}`,
          file: `${assetIdOf(asset.file)}${SIDECAR_SUFFIX}`,
          message: `${id}: its caption says it is adapted from another work, but its sidecar says source: original`,
          fix: fix(id),
        })
      );
    }

    for (const file of tracked) {
      if (!file.startsWith(`${ctx.appDir}/content/`) || !/\.mdx?$/.test(file)) continue;
      const source = ctx.read(file);
      if (!source || !ADAPTED.test(source)) continue;
      const text = blankMarkdownCode(source);
      const lines = text.split("\n");
      for (const ref of findRefs(text)) {
        const asset = assets.get(ref.id);
        if (!asset?.original) continue;
        const end = text.indexOf(">", ref.index);
        const first = lineAt(text, ref.index);
        const last = lineAt(text, end === -1 ? ref.index : end);
        const window = [
          text.slice(ref.index, end === -1 ? undefined : end + 1),
          lines[first - 2] ?? "",
          lines[last] ?? "",
        ];
        if (!window.some((part) => ADAPTED.test(part))) continue;
        findings.push(
          finding(check, {
            key: `${file.slice(ctx.appDir.length + 1)}/${ref.id}`,
            file,
            line: first,
            message: `${ref.id} is described here as adapted from another work, but its sidecar says source: original`,
            fix: fix(ref.id),
          })
        );
      }
    }
    return findings;
  },
};

export default check;
