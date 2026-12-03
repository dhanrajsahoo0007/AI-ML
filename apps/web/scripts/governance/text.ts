// Small text helpers shared by the governance checks: globs, dates, JSONC, Markdown code stripping, hosts.
// Pure functions only (no fs, no clock), so every check stays testable through the Context.

/** A repo-relative glob as a RegExp: `**` matches any number of folders, `*` anything but `/`. */
export function globToRegExp(glob: string): RegExp {
  let out = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*" && glob[i + 1] === "*") {
      // `**/` matches zero or more folders; a trailing `**` matches everything below.
      out += glob[i + 2] === "/" ? "(?:.*/)?" : ".*";
      i += glob[i + 2] === "/" ? 2 : 1;
    } else if (c === "*") out += "[^/]*";
    else if (c === "?") out += "[^/]";
    else out += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${out}$`);
}

const DAY = 24 * 60 * 60 * 1000;
const utc = (date: string) => Date.parse(`${date.slice(0, 10)}T00:00:00Z`);

/** Whole days from `from` to `to` (both YYYY-MM-DD, or ISO timestamps whose date part is used); negative if earlier. */
export const daysBetween = (from: string, to: string) => Math.round((utc(to) - utc(from)) / DAY);

/** `date` plus `months` calendar months, as YYYY-MM-DD (the day is clamped to the month's length). */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return first.toISOString().slice(0, 10);
}

/** JSON with comments (`//`, `/* *\/` outside strings) and trailing commas, as wrangler.jsonc is written. */
export function parseJsonc(source: string): unknown {
  let out = "";
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (c === '"') {
      let j = i + 1;
      while (j < source.length && source[j] !== '"') j += source[j] === "\\" ? 2 : 1;
      out += source.slice(i, j + 1);
      i = j;
    } else if (c === "/" && source[i + 1] === "/") {
      while (i < source.length && source[i] !== "\n") i++;
      out += "\n";
    } else if (c === "/" && source[i + 1] === "*") {
      const end = source.indexOf("*/", i + 2);
      out += source.slice(i, end === -1 ? source.length : end + 2).replace(/[^\n]/g, " ");
      i = end === -1 ? source.length : end + 1;
    } else out += c;
  }
  return JSON.parse(out.replace(/,(\s*[\]}])/g, "$1"));
}

/**
 * Markdown/MDX with fenced code blocks and inline code blanked out (same length, newlines kept), so line numbers
 * and offsets still match the source and examples inside code are not read as content.
 */
export function blankMarkdownCode(source: string): string {
  const blank = (text: string) => text.replace(/[^\n]/g, " ");
  return source
    .replace(/^([ \t]*)(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:\n[ \t]*\2[ \t]*(?=\n|$)|$)/gm, blank)
    .replace(/`+[^`\n]*`+/g, blank);
}

/** 1-based line of a character offset. */
export const lineAt = (source: string, index: number) => source.slice(0, index).split("\n").length;

/** Hosts reserved for examples and tests (RFC 2606, RFC 6761): never a real third party. */
export function isReservedHost(host: string): boolean {
  const h = host.toLowerCase();
  return (
    /(^|\.)(example|test|invalid|localhost)$/.test(h) ||
    /(^|\.)example\.(com|net|org)$/.test(h) ||
    h === "localhost" ||
    /^127\.\d+\.\d+\.\d+$/.test(h)
  );
}

/** Lines of TypeScript/JavaScript with `//` line comments and `/* *\/` block comments blanked out (rough, for greps). */
export function blankCodeComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/(^|[^:"'`\\])\/\/[^\n]*/g, (m, lead: string) => lead + " ".repeat(m.length - lead.length));
}

/** True for a repo-relative path of a test or test helper, which the code greps skip. */
export const isTestFile = (file: string) =>
  /\.(test|spec)\.[cm]?[jt]sx?$/.test(file) || /(^|\/)(tests?|__tests__|testing)(\/|\.[jt]s$)/.test(file);
