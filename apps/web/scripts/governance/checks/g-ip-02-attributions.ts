// G-IP-02: the attributions page (apps/web/content/pages/legal/attributions.mdx) credits every source in
// apps/web/assets/LICENSES.yaml whose `attributionRequired` is true (by a link to its `url`, or its name), and
// every source the page links to is still an entry of LICENSES.yaml (its `url` or `licenseUrl`). T-032 will
// generate the page from LICENSES.yaml; until then, the hand-written page's extra credits are baselined.
import yaml from "js-yaml";
import { licensesSchema } from "../../../src/lib/asset-schema";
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
  baseline: true,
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

    const text = blankMarkdownCode(source);
    const links = [...text.matchAll(LINK)].map((m) => ({ label: m[1], url: m[2], line: lineAt(text, m.index!) }));
    const linked = new Set(links.map((l) => norm(l.url)));
    const findings: Finding[] = [];

    for (const [key, entry] of Object.entries(licenses)) {
      if (!entry.attributionRequired) continue;
      // The name up to any parenthesis or comma, e.g. "Attention Is All You Need".
      const shortName = entry.name.split(/[(,]/)[0].trim();
      if (linked.has(norm(entry.url)) || text.toLowerCase().includes(shortName.toLowerCase())) continue;
      findings.push(
        finding(check, {
          key: `missing/${key}`,
          file: licensesFile,
          line: lineOf(licensesText, new RegExp(`^${escapeRegExp(key)}\\s*:`)),
          message: `${licensesFile} says "${entry.name}" needs attribution, but ${page} does not credit it`,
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
