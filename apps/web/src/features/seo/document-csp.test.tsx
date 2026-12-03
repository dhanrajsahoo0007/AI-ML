import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/system-design" }));
import { SpeculationRules } from "@/components/speculation-rules";
import { THEME_SCRIPT } from "@/components/theme-script";
import { Observability } from "../observability/observability";
import { observabilityCspHosts } from "../observability/csp-hosts";
import { TURNSTILE_SCRIPT } from "../newsletter/turnstile-config";
import {
  cspMode,
  documentPolicy,
  KNOWN_RUNTIME_SHA256,
  reactRuntimePrefix,
  scriptKind,
  scriptTags,
  secureDocument,
  trustedInlineScript,
} from "./document-csp";
import { JsonLd } from "./json-ld-script";
import { jsonLdGraph, organizationNode } from "./json-ld";
import { contentSecurityPolicy, securityHeaders, staticAssetHeadersFile } from "./security-headers";

// Governance T-060: every inline script the site emits runs under the document policy without 'unsafe-inline'.
// The browser-level proof on real Next.js pages (light and dark, static and dynamic) is
// tests/e2e/csp-enforced.spec.ts; these tests cover the pieces, the optional tools and the runtime snippets.

const require = createRequire(import.meta.url);
const NONCE = "dGVzdC1ub25jZS0xMjM0NQ==";

function directives(csp: string) {
  return new Map(
    csp.split(";").map((d) => {
      const [name, ...values] = d.trim().split(/\s+/);
      return [name!, values] as const;
    })
  );
}

async function sha256(text: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Buffer.from(digest).toString("base64");
}

/** Whether `script-src` of `policy` lets the browser load `src` (relative to `origin`). */
function allowsScriptSrc(policy: string, src: string, origin = "https://tokenstoscale.example") {
  const sources = directives(policy).get("script-src") ?? [];
  const url = new URL(src, origin);
  if (url.origin === origin) return sources.includes("'self'");
  return sources.includes(url.origin);
}

/** Every script of `html` is allowed by the policy `secureDocument` returns: inline by nonce, external by host. */
async function expectEveryScriptCovered(html: string, policy: string) {
  const secured = await secureDocument(html, policy, { mode: "enforce", nonce: NONCE });
  const finalPolicy = secured.header.value;
  expect(secured.untrusted.map((t) => t.content.slice(0, 80))).toEqual([]);
  const script = directives(finalPolicy).get("script-src")!;
  expect(script).not.toContain("'unsafe-inline'");
  expect(script).toContain(`'nonce-${NONCE}'`);
  for (const tag of scriptTags(secured.html)) {
    const kind = scriptKind(tag);
    if (kind === "data") continue;
    if (kind === "external") {
      const src = /\bsrc="([^"]*)"/.exec(tag.attrs)![1]!;
      expect(allowsScriptSrc(finalPolicy, src), src).toBe(true);
    } else {
      expect(tag.attrs, tag.content.slice(0, 60)).toContain(`nonce="${NONCE}"`);
    }
  }
  return secured;
}

describe("cspMode (CSP_MODE in wrangler.jsonc)", () => {
  it("enforces only on the exact word, report-only otherwise", () => {
    expect(cspMode("enforce")).toBe("enforce");
    expect(cspMode(" enforce ")).toBe("enforce");
    for (const v of [undefined, "", "report-only", "Enforce", "true", "1"]) expect(cspMode(v)).toBe("report-only");
  });
});

describe("documentPolicy", () => {
  const base = contentSecurityPolicy({ observability: observabilityCspHosts({}), turnstile: false });

  it("drops 'unsafe-inline' from script-src and adds the nonce, leaving every other directive alone", () => {
    const d = directives(documentPolicy(base, NONCE, { mode: "report-only" }));
    expect(d.get("script-src")).toEqual(["'self'", `'nonce-${NONCE}'`]);
    expect(d.get("style-src")).toEqual(["'self'", "'unsafe-inline'"]);
    const before = directives(base);
    for (const [name, values] of before) if (name !== "script-src") expect(d.get(name), name).toEqual(values);
    expect(d.has("upgrade-insecure-requests")).toBe(false);
  });

  it("adds upgrade-insecure-requests only when enforced", () => {
    expect(directives(documentPolicy(base, NONCE, { mode: "enforce" })).get("upgrade-insecure-requests")).toEqual([]);
    expect(
      directives(documentPolicy(base, NONCE, { mode: "enforce", upgradeInsecureRequests: false })).has(
        "upgrade-insecure-requests"
      )
    ).toBe(false);
  });

  it("never adds eval to a page policy", () => {
    const policy = documentPolicy(base, NONCE, { mode: "enforce" });
    expect(policy).not.toContain("unsafe-eval");
  });
});

describe("trustedInlineScript", () => {
  const inline = (content: string, attrs = "") => trustedInlineScript({ attrs, content });

  it("trusts our theme script and Next's bootstrap", async () => {
    expect(await inline(THEME_SCRIPT)).toBe(true);
    expect(await inline("(self.__next_f=self.__next_f||[]).push([0])")).toBe(true);
  });

  it("trusts Next's payload pushes exactly as Next writes them (use-flight-response.js)", async () => {
    const { htmlEscapeJsonString } = require("next/dist/shared/lib/htmlescape") as {
      htmlEscapeJsonString: (s: string) => string;
    };
    const chunks = [
      '0:{"P":null,"b":"x"}\n',
      'quotes " and \\ backslashes, </script><script>alert(1)</script>,     & > <',
      "",
    ];
    for (const chunk of chunks) {
      expect(await inline(`self.__next_f.push(${htmlEscapeJsonString(JSON.stringify([1, chunk]))})`)).toBe(true);
    }
    const binary = Buffer.from([0, 255, 10, 60]).toString("base64");
    expect(await inline(`self.__next_f.push(${htmlEscapeJsonString(JSON.stringify([3, binary]))})`)).toBe(true);
  });

  it("refuses anything that could run other code", async () => {
    const refused = [
      'self.__next_f.push([1,"x"]);alert(1)',
      'self.__next_f.push([1,"x"+alert(1)+""])',
      'self.__next_f.push([1,"x"],alert(1))',
      'self.__next_f.push([2,"x"])',
      'self.__next_f.push([1,"a\\\\"]);alert(1);//"])',
      'self.__next_f.push([1,"\\x41"])',
      "(self.__next_f=self.__next_f||[]).push([0]);alert(1)",
      `${THEME_SCRIPT}alert(1)`,
      'alert(1);$RC("B:0","S:0")',
      '$RC("B:0",alert(1))',
      '$RC("B:0","S:0");alert(1)',
      "alert(1)",
      "",
    ];
    for (const content of refused) expect(await inline(content), content).toBe(false);
  });

  it("checks speculation rules: prefetch only, same-site paths only", async () => {
    const html = renderToStaticMarkup(<SpeculationRules sectionHref="/system-design" />);
    const [tag] = scriptTags(html);
    expect(await trustedInlineScript(tag!)).toBe(true);
    const rules = (r: unknown) =>
      trustedInlineScript({ attrs: ' type="speculationrules"', content: JSON.stringify(r) });
    expect(await rules({ prerender: [{ source: "document", where: { href_matches: "/*" } }] })).toBe(false);
    expect(await rules({ prefetch: [{ source: "list", urls: ["https://evil.example/"] }] })).toBe(false);
    expect(await rules({ prefetch: [{ source: "document", where: { href_matches: "https://evil.example/*" } }] })).toBe(
      false
    );
    expect(await rules({ prefetch: [{ source: "document", where: { href_matches: "//evil.example/*" } }] })).toBe(
      false
    );
  });

  it("leaves data blocks and external scripts out (they are not inline code)", () => {
    expect(scriptKind({ attrs: ' type="application/ld+json"' })).toBe("data");
    expect(scriptKind({ attrs: ' type="application/json"' })).toBe("data");
    expect(scriptKind({ attrs: ' src="/_next/static/chunks/a.js" async=""' })).toBe("external");
    expect(scriptKind({ attrs: "" })).toBe("inline");
    expect(scriptKind({ attrs: ' type="module"' })).toBe("inline");
    expect(scriptKind({ attrs: ' type="text/javascript"' })).toBe("inline");
  });
});

// The streaming runtime React writes into dynamic pages (sign-in, account, checkout), rendered with the React that
// Next.js bundles and uses for pages (next/dist/compiled/react-dom), not the app's own copy.
describe("React and Next.js runtime snippets", () => {
  type ReactLike = { createElement: (...a: unknown[]) => unknown; Suspense: unknown };
  const React = require("next/dist/compiled/react") as ReactLike;
  const { renderToReadableStream } = require("next/dist/compiled/react-dom/server.edge") as {
    renderToReadableStream: (node: unknown, options?: object) => Promise<ReadableStream>;
  };

  function later(ms: number, fail = false) {
    let done = false;
    const promise = new Promise<void>((resolve) => setTimeout(() => ((done = true), resolve()), ms));
    return () => {
      if (!done) throw promise;
      if (fail) throw new Error("boom");
      return "ok";
    };
  }

  async function streamedScripts() {
    const h = React.createElement;
    const [a, b, c, e] = [later(5), later(10), later(15), later(8, true)];
    const Read = ({ r }: { r: () => string }) => h("p", null, r());
    const tree = h(
      "html",
      null,
      h("head"),
      h(
        "body",
        null,
        h(
          React.Suspense,
          { fallback: h("span", null, "…") },
          h(Read, { r: a }),
          h(React.Suspense, { fallback: "…" }, h(Read, { r: b }))
        ),
        h("div", null, h(React.Suspense, { fallback: "…" }, h(Read, { r: c }))),
        h(React.Suspense, { fallback: "…" }, h(Read, { r: e }))
      )
    );
    const html = await new Response(await renderToReadableStream(tree, { onError() {} })).text();
    return scriptTags(html);
  }

  it("trusts every instruction script React streams ($RC, $RS, $RX and the timing snippet)", async () => {
    const tags = await streamedScripts();
    const calls = new Set(tags.flatMap((t) => [...t.content.matchAll(/\$R[A-Z]\(/g)].map((m) => m[0])));
    expect([...calls].sort()).toEqual(expect.arrayContaining(["$RC(", "$RS(", "$RX("]));
    const missing: string[] = [];
    for (const tag of tags) {
      if (!(await trustedInlineScript(tag))) {
        const prefix = reactRuntimePrefix(tag.content) ?? tag.content.replace(/;+$/, "");
        missing.push(`${await sha256(prefix)}  ${prefix.slice(0, 60)}`);
      }
    }
    // A Next.js or React upgrade changed the runtime: add these hashes to KNOWN_RUNTIME_SHA256 after reviewing them.
    expect(missing).toEqual([]);
  });

  it("trusts Next's icon script (create-server-inserted-metadata.js)", async () => {
    const file = require.resolve("next/dist/server/app-render/metadata-insertion/create-server-inserted-metadata.js");
    const script = /REINSERT_ICON_SCRIPT = `\\\n([^`]*)`/.exec(fs.readFileSync(file, "utf8"))?.[1];
    expect(script).toBeTruthy();
    expect(await trustedInlineScript({ attrs: "", content: script! })).toBe(true);
  });

  it("lists no hash that no snippet produces", async () => {
    const tags = await streamedScripts();
    const seen = new Set<string>();
    for (const tag of tags) {
      seen.add(await sha256(tag.content.replace(/;+$/, "")));
      const prefix = reactRuntimePrefix(tag.content);
      if (prefix) seen.add(await sha256(prefix));
    }
    const file = require.resolve("next/dist/server/app-render/metadata-insertion/create-server-inserted-metadata.js");
    seen.add(await sha256(/REINSERT_ICON_SCRIPT = `\\\n([^`]*)`/.exec(fs.readFileSync(file, "utf8"))![1]!));
    for (const hash of KNOWN_RUNTIME_SHA256) expect(seen.has(hash), hash).toBe(true);
  });
});

// A document like the root layout renders it (app/layout.tsx: theme script in <head>, then the page's JSON-LD and
// speculation rules, the observability tools at the end), with Next's own scripts around it, for each optional tool.
describe("the layout's scripts under the document policy", () => {
  afterEach(() => vi.unstubAllEnvs());

  const TOOLS = {
    none: {},
    sentry: { NEXT_PUBLIC_SENTRY_DSN: "https://k@o1.ingest.us.sentry.io/2" },
    posthog: { NEXT_PUBLIC_POSTHOG_KEY: "phc_test" },
    cloudflareBeacon: { NEXT_PUBLIC_CF_BEACON_TOKEN: "cf-test" },
    turnstile: { NEXT_PUBLIC_TURNSTILE_SITE_KEY: "0x4AAAAAAA-test" },
    all: {
      NEXT_PUBLIC_SENTRY_DSN: "https://k@o1.ingest.us.sentry.io/2",
      NEXT_PUBLIC_POSTHOG_KEY: "phc_test",
      NEXT_PUBLIC_CF_BEACON_TOKEN: "cf-test",
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: "0x4AAAAAAA-test",
    },
  } satisfies Record<string, Record<string, string>>;

  function page(theme: "light" | "dark") {
    const { htmlEscapeJsonString } = require("next/dist/shared/lib/htmlescape") as {
      htmlEscapeJsonString: (s: string) => string;
    };
    const body = renderToStaticMarkup(
      <html lang="en" className={theme === "dark" ? "dark" : undefined}>
        {/* eslint-disable-next-line @next/next/no-head-element -- a whole document, rendered as app/layout.tsx renders it */}
        <head>
          <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        </head>
        <body>
          <main>
            <JsonLd data={jsonLdGraph(organizationNode())} />
            <SpeculationRules sectionHref="/system-design" />
          </main>
          <Observability />
        </body>
      </html>
    );
    const next = [
      '<script src="/_next/static/chunks/webpack-1.js" async=""></script>',
      "<script>(self.__next_f=self.__next_f||[]).push([0])</script>",
      `<script>self.__next_f.push(${htmlEscapeJsonString(JSON.stringify([1, `1:"$Sreact.fragment"\n</script>`]))})</script>`,
    ].join("");
    return body.replace("</body>", `${next}</body>`);
  }

  for (const [tool, env] of Object.entries(TOOLS)) {
    for (const theme of ["light", "dark"] as const) {
      it(`${tool}, ${theme}: every inline script gets the nonce, every external script is an allowed host`, async () => {
        for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
        const policy = contentSecurityPolicy({ observability: observabilityCspHosts(env as Record<string, string>) });
        const html = page(theme);
        const secured = await expectEveryScriptCovered(html, policy);
        expect(secured.trusted).toBe(4); // theme, speculation rules, Next bootstrap, one payload chunk
        if ("NEXT_PUBLIC_CF_BEACON_TOKEN" in env) expect(html).toContain("static.cloudflareinsights.com/beacon.min.js");
        // Scripts the browser adds later: the Turnstile widget is loaded on the first interaction with the form.
        if ("NEXT_PUBLIC_TURNSTILE_SITE_KEY" in env) {
          expect(allowsScriptSrc(secured.header.value, TURNSTILE_SCRIPT)).toBe(true);
          expect(directives(secured.header.value).get("frame-src")).toContain("https://challenges.cloudflare.com");
        } else {
          expect(secured.header.value).not.toContain("challenges.cloudflare.com");
        }
      });
    }
  }

  it("the DSA runner policy stays a worker policy: never applied to documents, eval only there", () => {
    const runner = securityHeaders({ dsaRunner: true }).find((h) => h.key.startsWith("Content-Security-Policy"))!;
    expect(runner.value).toContain("'unsafe-eval'");
    const page = documentPolicy(contentSecurityPolicy(), NONCE, { mode: "enforce" });
    expect(page).not.toMatch(/unsafe-eval|wasm-unsafe-eval|cdn\.jsdelivr\.net/);
    expect(staticAssetHeadersFile()).toMatch(/dsa-js-runner\.\*\n {2}! Content-Security-Policy-Report-Only/);
  });
});

describe("secureDocument", () => {
  const policy = contentSecurityPolicy({ observability: observabilityCspHosts({}), turnstile: false });

  it("gives an injected script no nonce, and replaces nonces already in the markup", async () => {
    const html = [
      `<html><head><script nonce="stale">${THEME_SCRIPT}</script></head><body>`,
      '<p>hi</p><script nonce="guessed">alert(1)</script>',
      '<script type="application/ld+json">{"@context":"https://schema.org"}</script>',
      '<script src="/_next/static/chunks/main.js" nonce="x"></script>',
      "</body></html>",
    ].join("");
    const out = await secureDocument(html, policy, { mode: "report-only", nonce: NONCE });
    expect(out.html).toContain(`<script nonce="${NONCE}">${THEME_SCRIPT}</script>`);
    expect(out.html).toContain("<script>alert(1)</script>");
    expect(out.html).toContain('<script type="application/ld+json">{"@context"');
    expect(out.html).toContain('<script src="/_next/static/chunks/main.js" nonce="x"></script>');
    expect(out.html).not.toContain("stale");
    expect(out.html).not.toContain("guessed");
    expect(out.trusted).toBe(1);
    expect(out.untrusted.map((t) => t.content)).toEqual(["alert(1)"]);
    expect(out.header.key).toBe("Content-Security-Policy-Report-Only");
  });

  it("leaves a document without scripts byte for byte the same", async () => {
    const html = "<!DOCTYPE html><html><body><p>é ✓ <b>x</b></p></body></html>";
    expect((await secureDocument(html, policy, { mode: "enforce" })).html).toBe(html);
  });

  it("makes a fresh nonce per document", async () => {
    const a = await secureDocument("<html></html>", policy, { mode: "enforce" });
    const b = await secureDocument("<html></html>", policy, { mode: "enforce" });
    expect(a.header.value).not.toBe(b.header.value);
    expect(/'nonce-([A-Za-z0-9+/=]{24})'/.exec(a.header.value)).not.toBeNull();
  });
});

// Every inline script in the source is one of the four above; a new one must be added to these tests first.
describe("inline scripts in the source", () => {
  const src = path.resolve(__dirname, "../..");
  const files = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) return e.name === "generated" ? [] : files(p);
      return /\.(tsx|ts)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [p] : [];
    });

  it("only the theme script, JSON-LD, speculation rules and the Cloudflare beacon render <script>", () => {
    const found = files(src)
      .filter((f) => /<script[\s>]/.test(fs.readFileSync(f, "utf8").replace(/^\s*(\/\/|\*).*$/gm, "")))
      .map((f) => path.relative(src, f))
      .sort();
    expect(found).toEqual([
      "app/layout.tsx",
      "components/speculation-rules.tsx",
      "features/analytics/cloudflare-beacon.tsx",
      "features/seo/json-ld-script.tsx",
    ]);
  });

  it("no next/script, and the only script added at run time is Turnstile's (an allowed host)", () => {
    const all = files(src).map((f) => [path.relative(src, f), fs.readFileSync(f, "utf8")] as const);
    expect(all.filter(([, s]) => /from ["']next\/script["']/.test(s)).map(([f]) => f)).toEqual([]);
    expect(all.filter(([, s]) => /createElement\(["']script["']\)/.test(s)).map(([f]) => f)).toEqual([
      "features/newsletter/turnstile.client.ts",
    ]);
  });
});
