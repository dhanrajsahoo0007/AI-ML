// G-IP-02: the attributions page matches apps/web/assets/LICENSES.yaml. The page is the hand-written intro in
// apps/web/content/pages/legal/attributions.mdx followed by the list src/features/pages/attributions.ts generates
// from the register at build time (T-032). Fails when the page loader no longer appends the generated list, a source
// the register says needs attribution is not credited (a link to its `url`, or its name, and its attribution text),
// a `licenseFile` is missing, or the page links a source that is not a `url`/`licenseUrl` in the register (a
// hand-written credit for something we no longer use).
import yaml from "js-yaml";
import { licensesSchema } from "../../../src/lib/asset-schema";
import { attributionsMarkdown } from "../../../src/features/pages/attributions";
import { blankMarkdownCode, lineAt } from "../text";
import { escapeRegExp, finding, lineOf, type Check, type Finding } from "../types";

const LINK = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;

/** A URL without scheme, `www.`, query, fragment or trailing slash, for comparing links. */
const norm = (url: string) =>
  url
    .toLowerCase()
    .replace(/^https?:\/\/(www\.)?/, "")
    .replace(/[?#].*$/, "")
    .replace(/\/+$/, "");

const check: Check = {
  id: "G-IP-02",
  area: "ip",
  title: "The attributions page matches LICENSES.yaml",
  severity: "error",
  modes: ["pr", "release", "scheduled"],
  baseline: false,
  run(ctx) {
    const page = `${ctx.appDir}/content/pages/legal/attributions.mdx`;
    const licensesFile = `${ctx.appDir}/assets/LICENSES.yaml`;
    const source = ctx.read(page);
    const licensesText = ctx.read(licensesFile);
    if (licensesText === null) return []; // content-check reports a missing LICENSES.yaml
    const parsed = licensesSchema.safeParse(yaml.load(licensesText) ?? {});
    if (!parsed.success) return []; // and an invalid one
    const licenses = parsed.data;
    if (source === null) {
      return [
        finding(check, {
          key: "page/missing",
          file: page,
          message: `${page} does not exist`,
          fix: `Restore the attributions page; it must credit every attributionRequired entry of ${licensesFile}`,
        }),
      ];
    }

    const findings: Finding[] = [];
    // The page loader must append the generated list, or the register and the page drift apart again.
    const loaderFile = `${ctx.appDir}/src/features/pages/page-doc.tsx`;
    if (!/attributionsMarkdown\(/.test(ctx.read(loaderFile) ?? "")) {
      findings.push(
        finding(check, {
          key: "page/not-generated",
          file: loaderFile,
          message: `${loaderFile} does not append the list generated from ${licensesFile}`,
          fix: "Call attributionsMarkdown (src/features/pages/attributions.ts) for the attributions page in loadPageDoc",
        })
      );
    }
    for (const [key, entry] of Object.entries(licenses)) {
      if (!entry.licenseFile || ctx.exists(`${ctx.appDir}/${entry.licenseFile}`)) continue;
      findings.push(
        finding(check, {
          key: `license-file/${key}`,
          file: licensesFile,
          line: lineOf(licensesText, new RegExp(`^${escapeRegExp(key)}\\s*:`)),
          message: `${licensesFile} names licenseFile ${entry.licenseFile} for "${entry.name}", but the file does not exist`,
          fix: `Add the full licence text at ${ctx.appDir}/${entry.licenseFile}`,
        })
      );
    }
    const generated = attributionsMarkdown(licenses, (file) => ctx.read(`${ctx.appDir}/${file}`));
    const text = `${blankMarkdownCode(source)}\n\n${blankMarkdownCode(generated)}`;
    const flat = text.replace(/\\(.)/g, "$1").replace(/\s+/g, " ").toLowerCase();
    const links = [...text.matchAll(LINK)].map((m) => ({ label: m[1], url: m[2], line: lineAt(text, m.index!) }));
    const linked = new Set(links.map((l) => norm(l.url)));

    for (const [key, entry] of Object.entries(licenses)) {
      if (!entry.attributionRequired) continue;
      // The name up to any parenthesis or comma, e.g. "Attention Is All You Need".
      const shortName = entry.name.split(/[(,]/)[0].trim();
      const credited = linked.has(norm(entry.url)) || flat.includes(shortName.toLowerCase());
      if (credited && flat.includes(entry.attribution.replace(/\s+/g, " ").trim().toLowerCase())) continue;
      findings.push(
        finding(check, {
          key: `missing/${key}`,
          file: licensesFile,
          line: lineOf(licensesText, new RegExp(`^${escapeRegExp(key)}\\s*:`)),
          message: `${licensesFile} says "${entry.name}" needs attribution, but /legal/attributions does not credit it with its attribution text`,
          fix: `Credit it on the attributions page with its attribution text and a link to ${entry.url}`,
        })
      );
    }

    const known = new Set(
      Object.values(licenses).flatMap((e) => [norm(e.url), ...(e.licenseUrl ? [norm(e.licenseUrl)] : [])])
    );
    const reported = new Set<string>();
    for (const link of links) {
      const url = norm(link.url);
      if (known.has(url) || reported.has(url)) continue;
      reported.add(url);
      findings.push(
        finding(check, {
          key: `unlisted/${url}`,
          file: page,
          line: link.line,
          message: `${page} credits "${link.label}" (${link.url}), which is not a source in ${licensesFile}`,
          fix: `Add the source to ${licensesFile} (licence, usedFor, attribution), or remove it from the page if it is no longer used`,
        })
      );
    }
    return findings;
  },
};

export default check;
