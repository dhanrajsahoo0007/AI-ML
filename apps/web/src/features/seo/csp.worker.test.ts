import { afterEach, describe, expect, it, vi } from "vitest";
import { THEME_SCRIPT } from "@/components/theme-script";
import { applyDocumentCsp, withDocumentCsp } from "./csp.worker";
import { contentSecurityPolicy } from "./security-headers";

const BASE = contentSecurityPolicy({ observability: { scriptSrc: [], connectSrc: [] }, turnstile: false });
const PAGE = `<!DOCTYPE html><html><head><script>${THEME_SCRIPT}</script></head><body><h1>Hi</h1><script>(self.__next_f=self.__next_f||[]).push([0])</script></body></html>`;

function html(body = PAGE, headers: Record<string, string> = {}) {
  return new Response(body, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-security-policy-report-only": BASE,
      "content-length": String(new TextEncoder().encode(body).byteLength),
      "x-app-version": "abc",
      ...headers,
    },
  });
}

const env = (CSP_MODE?: string) => ({ CSP_MODE }) as unknown as CloudflareEnv;
const nonceOf = (policy: string) => /'nonce-([^']+)'/.exec(policy)?.[1];

afterEach(() => vi.restoreAllMocks());

describe("withDocumentCsp (the Worker's document step)", () => {
  it("report-only by default: nonce on the trusted scripts, no 'unsafe-inline', other headers kept", async () => {
    const res = await withDocumentCsp(() => html())(new Request("https://x.example/"), env(), {});
    const policy = res.headers.get("content-security-policy-report-only")!;
    expect(res.headers.get("content-security-policy")).toBeNull();
    expect(policy).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+'(;|$)/);
    expect(policy).not.toContain("upgrade-insecure-requests");
    const body = await res.text();
    expect(body.split(`nonce="${nonceOf(policy)}"`)).toHaveLength(3);
    expect(res.headers.get("x-app-version")).toBe("abc");
    expect(res.headers.get("content-length")).toBeNull();
  });

  it("CSP_MODE=enforce sends the enforced header with upgrade-insecure-requests", async () => {
    const res = await withDocumentCsp(() => html())(new Request("https://x.example/"), env("enforce"), {});
    expect(res.headers.get("content-security-policy-report-only")).toBeNull();
    const policy = res.headers.get("content-security-policy")!;
    expect(policy).toContain("upgrade-insecure-requests");
    expect(policy).not.toContain("'unsafe-inline' 'nonce");
    expect(policy.split(";").find((d) => d.trim().startsWith("script-src"))).not.toContain("'unsafe-inline'");
    expect(policy).toContain("style-src 'self' 'unsafe-inline'");
  });

  it("CSP_MODE=off leaves the response untouched: same object, the page's own report-only header", async () => {
    const original = html();
    const res = await withDocumentCsp(() => original)(new Request("https://x.example/"), env("off"), {});
    expect(res).toBe(original);
    expect(res.headers.get("content-security-policy-report-only")).toBe(BASE);
  });

  it("fails open: when adding the nonces throws, the page is sent as it was and one error line is logged", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const body = await html().text();
    // The nonce comes from the platform's random source; make that fail.
    vi.spyOn(crypto, "getRandomValues").mockImplementation(() => {
      throw new Error("boom");
    });
    const res = await withDocumentCsp(() => html())(new Request("https://x.example/"), env(), {});
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(body);
    expect(res.headers.get("content-security-policy-report-only")).toBe(BASE);
    expect(error).toHaveBeenCalledTimes(1);
    expect(String(error.mock.calls[0]![0])).toContain("csp_rewrite_failed");
  });

  it("a fresh nonce per response", async () => {
    const handler = withDocumentCsp(() => html());
    const a = await handler(new Request("https://x.example/"), env("enforce"), {});
    const b = await handler(new Request("https://x.example/"), env("enforce"), {});
    expect(nonceOf(a.headers.get("content-security-policy")!)).not.toBe(
      nonceOf(b.headers.get("content-security-policy")!)
    );
  });

  it("keeps the status, and logs (without content) a document with an untrusted inline script", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await applyDocumentCsp(html(PAGE.replace("<h1>", "<script>alert(1)</script><h1>")), "enforce");
    expect(await res.text()).toContain("<script>alert(1)</script>");
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0]![0]).toContain("csp_untrusted_inline_script");
    expect(warn.mock.calls[0]![0]).not.toContain("alert");
    const notFound = await applyDocumentCsp(new Response(PAGE, { status: 404, headers: html().headers }), "enforce");
    expect(notFound.status).toBe(404);
    expect(notFound.headers.get("content-security-policy")).toContain("'nonce-");
  });

  it("passes through everything that is not an HTML document with a policy", async () => {
    const json = new Response("{}", {
      headers: { "content-type": "application/json", "content-security-policy-report-only": BASE },
    });
    expect(await applyDocumentCsp(json, "enforce")).toBe(json);
    const noPolicy = new Response(PAGE, { headers: { "content-type": "text/html" } });
    expect(await applyDocumentCsp(noPolicy, "enforce")).toBe(noPolicy);
    const gzipped = html(PAGE, { "content-encoding": "gzip" });
    expect(await applyDocumentCsp(gzipped, "enforce")).toBe(gzipped);
    const redirect = new Response(null, { status: 307, headers: { location: "/", "content-type": "text/html" } });
    expect(await applyDocumentCsp(redirect, "enforce")).toBe(redirect);
    const head = html();
    expect(await withDocumentCsp(() => head)(new Request("https://x.example/", { method: "HEAD" }), env(), {})).toBe(
      head
    );
  });
});
