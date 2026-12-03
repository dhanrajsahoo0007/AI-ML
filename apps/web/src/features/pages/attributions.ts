// The generated part of /legal/attributions (governance T-032): one entry per source in apps/web/assets/LICENSES.yaml,
// with its name, link, licence, copyright line, required attribution text, trademark notice, changes and the full
// text of its `licenseFile`. Pure (no fs, no server-only): page-doc.tsx calls it at build time with the parsed
// register and a file reader, and check G-IP-02 calls it with the same data to compare.
import type { LicenseEntry } from "../../lib/asset-schema";

/** The page whose MDX intro is followed by the generated list. */
export const ATTRIBUTIONS_SLUG = "legal/attributions";

/** Text as MDX prose: braces, angle brackets and Markdown emphasis characters cannot start syntax. */
function text(value: string): string {
  return value
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[\\{}<>*_[\]`|]/g, (c) => `\\${c}`);
}

/** A link whose label is the URL without its scheme. */
function link(url: string, label?: string): string {
  return `[${text(label ?? url.replace(/^https?:\/\//, "").replace(/\/$/, ""))}](${url})`;
}

/**
 * The Markdown for every entry, in register order. `readLicenseFile` returns the text of a `licenseFile` (relative to
 * apps/web), or null when it is missing; a missing file is listed as missing rather than silently dropped.
 */
export function attributionsMarkdown(
  licenses: Record<string, LicenseEntry>,
  readLicenseFile: (file: string) => string | null
): string {
  const out = ["## Sources and licences", ""];
  out.push(`${Object.keys(licenses).length} sources, generated from our licence register when the site was built.`, "");
  for (const entry of Object.values(licenses)) {
    out.push(`### ${text(entry.name)}`, "");
    const facts = [
      `**Source:** ${link(entry.url)}${entry.package ? ` (package \`${entry.package.replace(/`/g, "")}\`${entry.version ? ` ${text(entry.version)}` : ""})` : ""}`,
      `**Licence:** ${entry.licenseUrl ? link(entry.licenseUrl, entry.license) : text(entry.license)}`,
      ...(entry.copyright ? [`**Copyright:** ${text(entry.copyright)}`] : []),
      `**Used for:** ${entry.usedFor.map(text).join("; ")}`,
    ];
    out.push(...facts.map((f) => `- ${f}`), "");
    out.push(text(entry.attribution), "");
    if (entry.trademarks) out.push(`**Trademarks.** ${text(entry.trademarks)}`, "");
    if (entry.changes) out.push(`**Changes we made.** ${text(entry.changes)}`, "");
    if (entry.licenseFile) {
      const body = readLicenseFile(entry.licenseFile);
      if (body === null) {
        out.push(`The full licence text is missing (${text(entry.licenseFile)}).`, "");
      } else {
        // A fence longer than any run of backticks in the text, so the licence can never close it.
        const fence = "`".repeat(Math.max(3, ...[...body.matchAll(/`+/g)].map((m) => m[0].length + 1)));
        out.push(
          "<details>",
          "<summary>Full licence text</summary>",
          "",
          `${fence}text`,
          body.replace(/\r\n/g, "\n").trimEnd(),
          fence,
          "",
          "</details>",
          ""
        );
      }
    }
  }
  return out.join("\n");
}
