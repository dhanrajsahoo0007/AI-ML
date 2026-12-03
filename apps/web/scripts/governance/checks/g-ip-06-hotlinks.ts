// G-IP-06: no image, script or font is loaded from a host that is not a listed vendor (hotlinking someone else's
// file both copies it and leaks readers' IP addresses to them). Looks at content (Markdown images, <img>,
// <script>, <source>, <link>, CSS url() and @import outside code blocks) and at apps/web/src (string literals of
// https URLs to an image, script or font file). Allowed: hosts in governance/vendors.yaml, the site's own domain
// and reserved example hosts.
import { hostMatches } from "../registers";
import { blankCodeComments, blankMarkdownCode, isReservedHost, isTestFile, lineAt } from "../text";
import { finding, type Check, type Finding } from "../types";

const HOST = String.raw`https?:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)`;
/** Embeds in Markdown, MDX and CSS. */
const CONTENT_EMBEDS = [
  new RegExp(String.raw`!\[[^\]]*\]\(\s*<?${HOST}`, "gi"),
  new RegExp(String.raw`<(?:img|script|source|video|audio|iframe|embed)\b[^>]*?\ssrc=\{?["'\`]${HOST}`, "gi"),
  new RegExp(String.raw`<link\b[^>]*?\shref=\{?["'\`]${HOST}`, "gi"),
  new RegExp(String.raw`url\(\s*["']?${HOST}`, "gi"),
  new RegExp(String.raw`@import\s+["']${HOST}`, "gi"),
];
/** In code: a quoted https URL that ends in an image, script or font file, or a src= attribute. */
const CODE_EMBEDS = [
  new RegExp(
    String.raw`["'\`]${HOST}[^"'\`\s]*\.(?:png|jpe?g|gif|webp|avif|svg|ico|js|mjs|css|woff2?|ttf|otf)(?:[?#][^"'\`\s]*)?["'\`]`,
    "gi"
  ),
  ...CONTENT_EMBEDS.slice(1),
];

const check: Check = {
  id: "G-IP-06",
  area: "ip",
  title: "No hotlinked images, scripts or fonts",
  severity: "error",
  modes: ["pr", "release", "scheduled"],
  baseline: false,
  run(ctx) {
    const vendors = ctx.registers.vendors;
    if (!vendors) return [];
    const patterns = vendors.flatMap((v) => v.hosts);
    const own = ctx.business.DOMAIN?.toLowerCase();
    const allowed = (host: string) =>
      isReservedHost(host) ||
      (own !== undefined && (host === own || host.endsWith(`.${own}`))) ||
      patterns.some((p) => hostMatches(p, host));

    const findings: Finding[] = [];
    const scan = (file: string, text: string, embeds: RegExp[]) => {
      for (const re of embeds) {
        for (const m of text.matchAll(re)) {
          const host = m[1].toLowerCase();
          if (allowed(host)) continue;
          const line = lineAt(text, m.index!);
          findings.push(
            finding(check, {
              key: `${file}:${host}`,
              file,
              line,
              message: `loads a file from ${host}, which is not a vendor in governance/vendors.yaml`,
              fix: `Copy the file into apps/web/assets/ (with its licence in LICENSES.yaml) and reference it by id, or add the host's vendor to governance/vendors.yaml and the privacy page`,
            })
          );
        }
      }
    };

    for (const file of ctx.trackedFiles()) {
      const inContent = file.startsWith(`${ctx.appDir}/content/`) && /\.(mdx?|css)$/.test(file);
      const inSrc = file.startsWith(`${ctx.appDir}/src/`) && /\.(tsx?|jsx?|mjs|css)$/.test(file) && !isTestFile(file);
      if (!inContent && !inSrc) continue;
      const source = ctx.read(file);
      if (!source || !/https?:\/\//.test(source)) continue;
      if (inContent) scan(file, file.endsWith(".css") ? source : blankMarkdownCode(source), CONTENT_EMBEDS);
      else scan(file, file.endsWith(".css") ? source : blankCodeComments(source), CODE_EMBEDS);
    }
    // One finding per file and host.
    const seen = new Set<string>();
    return findings.filter((f) => !seen.has(f.key) && seen.add(f.key));
  },
};

export default check;
