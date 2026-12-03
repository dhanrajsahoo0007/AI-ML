// The per-response script policy for HTML documents (governance T-060). Applied by the Worker (csp.worker.ts) to
// every HTML response, after OpenNext, so pages stay prerendered and cacheable:
//
//   1. every inline <script> in the document is checked against what this site and Next.js actually emit
//      (trustedInlineScript below); data blocks (JSON-LD) are left alone, external scripts are covered by host;
//   2. each trusted inline script gets the response's fresh nonce; an untrusted one gets none, so the browser
//      blocks (or, in report-only mode, reports) it;
//   3. the CSP from next.config.ts (security-headers.ts) loses `'unsafe-inline'` in script-src and gains
//      `'nonce-…'`; with CSP_MODE=enforce it is sent as Content-Security-Policy (plus upgrade-insecure-requests),
//      otherwise as Content-Security-Policy-Report-Only.
//
// Why not Next's own nonce support: it reads the nonce from the request at render time, so every page would have
// to render per request (no static HTML, no edge cache). Why not hashes in the header: Next inlines the RSC payload
// as one script per chunk, up to ~1,500 on the largest pages, and their hashes would not fit a response header.
// Why the content check: a nonce added after rendering would otherwise bless a script injected into the markup.
// Only scripts that cannot run attacker-chosen code are trusted: Next's payload pushes (a JSON string literal and
// nothing else), the fixed bootstrap and runtime snippets of Next and React (exact text, by SHA-256), our theme
// script (exact text) and speculation rules (prefetch rules for same-site paths only).
//
// Worker-safe: no Node APIs, relative imports only (worker.mjs is bundled by wrangler, not Next).

import { THEME_SCRIPT } from "../../components/theme-script";

export type CspMode = "report-only" | "enforce";

/** `CSP_MODE` (wrangler.jsonc `vars`, per environment): only the exact word `enforce` enforces. */
export function cspMode(value: string | undefined): CspMode {
  return value?.trim() === "enforce" ? "enforce" : "report-only";
}

/** Next.js's first inline script (use-flight-response.js, writeInitialInstructions without form state). */
const NEXT_BOOTSTRAP = "(self.__next_f=self.__next_f||[]).push([0])";

/**
 * SHA-256 (base64) of the fixed inline snippets Next.js and React emit, by their exact text. React's streaming
 * runtime definitions are followed by one call ($RC/$RS/$RX with string arguments), which is checked separately.
 * Next.js and React versions change these strings: document-csp.test.ts renders them with the React that Next
 * bundles and fails, printing the new hashes, when one is missing here.
 */
export const KNOWN_RUNTIME_SHA256: ReadonlySet<string> = new Set([
  // React: requestAnimationFrame(function(){$RT=performance.now()}) (trailing semicolons are not hashed)
  "sFeOzRu2mEqTObGAym1AVluQ26Gfx1dxJGv2PwpOdns=",
  // React: $RB/$RV + $RC (complete a Suspense boundary)
  "tNBrhVhpwBw/l0vCWPK8EIr/51zkeQJGlBE46KH5wHM=",
  // React: $RS (complete a segment)
  "dW/dX4s22Wb/RKwjhTPlT6uBNIFHoTR535AjgMKaEws=",
  // React: $RX (switch a boundary to client rendering)
  "+uebLNjVkhtbEKAm/Jaio0Qn3JUAQgdGsfcmc1oYdNw=",
  // Next.js: moves streamed <link rel="icon"> into <head> (create-server-inserted-metadata.js)
  "LcsuUMiDkprrt6ZKeiLP4iYNhWo8NqaSbAgtoZxVK3s=",
]);

export interface ScriptTag {
  /** Index of `<script`. */
  start: number;
  /** Index just after the start tag's `>`. */
  openEnd: number;
  /** The attributes as written, between `<script` and `>`. */
  attrs: string;
  content: string;
}

// The start tag allows quoted attribute values that contain `>`. Script content ends at the first `</script`
// (HTML raw-text rules), which is exactly where the browser ends it too.
const SCRIPT = /<script\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/script\s*>/gi;

export function scriptTags(html: string): ScriptTag[] {
  const tags: ScriptTag[] = [];
  for (const m of html.matchAll(SCRIPT)) {
    const start = m.index;
    tags.push({ start, openEnd: start + "<script".length + m[1]!.length + 1, attrs: m[1]!, content: m[2]! });
  }
  return tags;
}

function attribute(attrs: string, name: string): string | undefined {
  const m = new RegExp(`(?:^|\\s)${name}(?:\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+)))?(?=\\s|$)`, "i").exec(attrs);
  if (!m) return undefined;
  return m[1] ?? m[2] ?? m[3] ?? "";
}

/** JavaScript MIME types (WHATWG), and module scripts: the `type`s a browser executes. */
const JS_TYPES =
  /^(?:|module|(?:application|text)\/(?:x-)?(?:java|ecma)script|text\/javascript1\.[0-5]|text\/(?:jscript|livescript))$/i;

export type ScriptKind = "external" | "data" | "inline" | "speculationrules";

export function scriptKind(tag: Pick<ScriptTag, "attrs">): ScriptKind {
  if (attribute(tag.attrs, "src") !== undefined) return "external";
  const type = (attribute(tag.attrs, "type") ?? "").trim();
  if (type.toLowerCase() === "speculationrules") return "speculationrules";
  return JS_TYPES.test(type) ? "inline" : "data";
}

/** Whether s[from, to) is exactly one JSON string literal with no `<` (Next escapes it), scanned without a regex. */
function isJsonString(s: string, from: number, to: number): boolean {
  if (to - from < 2 || s[from] !== '"' || s[to - 1] !== '"') return false;
  for (let i = from + 1; i < to - 1; i++) {
    const c = s.charCodeAt(i);
    if (c === 0x22 /* " */ || c === 0x3c /* < */ || c < 0x20) return false;
    if (c === 0x5c /* \ */) {
      const next = s[++i];
      if (next === "u") {
        if (!/^[0-9a-fA-F]{4}$/.test(s.slice(i + 1, i + 5))) return false;
        i += 4;
      } else if (next === undefined || !'"\\/bfnrt'.includes(next) || i >= to - 1) {
        return false;
      }
    }
  }
  return true;
}

/** `self.__next_f.push([1,"…"])` (RSC text chunk) or `[3,"…"]` (base64 binary chunk), nothing else. */
function isNextPayload(content: string): boolean {
  const head = "self.__next_f.push([";
  if (!content.startsWith(head) || !content.endsWith("])")) return false;
  const kind = content[head.length];
  if ((kind !== "1" && kind !== "3") || content[head.length + 1] !== ",") return false;
  return isJsonString(content, head.length + 2, content.length - 2);
}

// One React instruction call with string arguments only: $RC("B:1","S:1"), $RS("S:3","P:3"), $RX("B:2",…).
const REACT_CALL = /(?:^|;)(\$R[CSX]\("(?:[^"\\<\n]|\\.)*"(?:,"(?:[^"\\<\n]|\\.)*")*\))$/;

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  let binary = "";
  for (const byte of new Uint8Array(digest)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** The runtime part of a React instruction script (definitions), without its trailing call. "" if none. */
export function reactRuntimePrefix(content: string): string | null {
  const m = REACT_CALL.exec(content);
  if (!m) return null;
  return content.slice(0, content.length - m[1]!.length).replace(/;+$/, "");
}

/** Speculation rules we write (components/speculation-rules.tsx): prefetch only, same-site path patterns only. */
function isOwnSpeculationRules(content: string): boolean {
  let rules: unknown;
  try {
    rules = JSON.parse(content);
  } catch {
    return false;
  }
  if (!rules || typeof rules !== "object" || Array.isArray(rules)) return false;
  const keys = Object.keys(rules);
  if (keys.length !== 1 || keys[0] !== "prefetch") return false;
  let ok = true;
  JSON.stringify(rules, (key, value: unknown) => {
    if (key === "urls") ok = false;
    if (key === "href_matches" && (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//"))) {
      ok = false;
    }
    return value;
  });
  return ok;
}

/** Whether an inline script (kind `inline` or `speculationrules`) may run under the document's nonce. */
export async function trustedInlineScript(tag: Pick<ScriptTag, "attrs" | "content">): Promise<boolean> {
  const kind = scriptKind(tag);
  const { content } = tag;
  if (kind === "speculationrules") return isOwnSpeculationRules(content);
  if (kind !== "inline") return false;
  if (content === THEME_SCRIPT || content === NEXT_BOOTSTRAP || isNextPayload(content)) return true;
  if (KNOWN_RUNTIME_SHA256.has(await sha256(content.replace(/;+$/, "")))) return true;
  const prefix = reactRuntimePrefix(content);
  if (prefix === null) return false;
  return prefix === "" || KNOWN_RUNTIME_SHA256.has(await sha256(prefix));
}

/** A fresh nonce: 128 random bits, base64. */
export function newNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/**
 * The document policy: `policy` (the header next.config.ts set) with `'unsafe-inline'` removed from script-src and
 * the nonce added. Enforced policies also get upgrade-insecure-requests (browsers ignore it in report-only).
 */
export function documentPolicy(
  policy: string,
  nonce: string,
  { mode, upgradeInsecureRequests = mode === "enforce" }: { mode: CspMode; upgradeInsecureRequests?: boolean }
): string {
  const directives = policy
    .split(";")
    .map((d) => d.trim())
    .filter(Boolean)
    .map((d) => d.split(/\s+/));
  const script = directives.find((d) => d[0] === "script-src");
  if (script) {
    const sources = script.slice(1).filter((s) => s !== "'unsafe-inline'");
    script.splice(0, script.length, "script-src", ...sources, `'nonce-${nonce}'`);
  } else {
    directives.push(["script-src", "'self'", `'nonce-${nonce}'`]);
  }
  const withoutUpgrade = directives.filter((d) => d[0] !== "upgrade-insecure-requests");
  if (upgradeInsecureRequests) withoutUpgrade.push(["upgrade-insecure-requests"]);
  return withoutUpgrade.map((d) => d.join(" ")).join("; ");
}

export interface SecuredDocument {
  html: string;
  header: { key: "Content-Security-Policy" | "Content-Security-Policy-Report-Only"; value: string };
  /** Inline scripts that got the nonce, and those that did not (blocked or reported by the browser). */
  trusted: number;
  untrusted: ScriptTag[];
}

/**
 * Adds `nonce` to every trusted inline script of `html` (any nonce already in the markup is dropped first: it was
 * not made for this response) and returns the matching policy header.
 */
export async function secureDocument(
  html: string,
  policy: string,
  options: { mode: CspMode; nonce?: string; upgradeInsecureRequests?: boolean }
): Promise<SecuredDocument> {
  const nonce = options.nonce ?? newNonce();
  const parts: string[] = [];
  const untrusted: ScriptTag[] = [];
  let trusted = 0;
  let last = 0;
  for (const tag of scriptTags(html)) {
    const kind = scriptKind(tag);
    if (kind === "external" || kind === "data") continue;
    const ok = await trustedInlineScript(tag);
    const attrs = tag.attrs.replace(/\s+nonce(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?/gi, "");
    parts.push(html.slice(last, tag.start), `<script${attrs}${ok ? ` nonce="${nonce}"` : ""}>`);
    last = tag.openEnd;
    if (ok) trusted++;
    else untrusted.push(tag);
  }
  parts.push(html.slice(last));
  return {
    html: parts.join(""),
    header: {
      key: options.mode === "enforce" ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only",
      value: documentPolicy(policy, nonce, options),
    },
    trusted,
    untrusted,
  };
}
