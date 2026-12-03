import { cspMode, type CspMode, secureDocument } from "./document-csp";

// The document CSP on Cloudflare (governance T-060), applied by the Worker entry (apps/web/worker.mjs) to every
// response of OpenNext's fetch handler. HTML documents get a fresh nonce on their trusted inline scripts and a
// script-src without 'unsafe-inline' (document-csp.ts); everything else passes through untouched.
//
// The policy is sent report-only or enforced per environment by one setting: `CSP_MODE` in the environment's
// `vars` in apps/web/wrangler.jsonc (`off`, `report-only` or `enforce`; anything else is report-only). `off` means
// this wrapper does not touch the response at all: the page keeps the report-only header from next.config.ts.
// Production starts `off`, because rewriting every HTML response is new code on the request path and has to be
// proven on staging first. Rollout and rollback: AGENTS.md, Runbooks, "Enforce the CSP".
//
// It fails open: if adding the nonces throws, the page is sent as it was and one error line is logged. A broken
// rewriter must never take the site down; a missing nonce only matters once the policy is enforced.
//
// The document is read whole before it is sent (the nonce goes into the start tags, and a script is trusted only
// once its full text is known). Prerendered pages come from the cache in one piece anyway; dynamic pages (account,
// checkout, sign-in) lose streaming, which they barely use.

type FetchHandler = (request: Request, env: CloudflareEnv, ctx: unknown) => Response | Promise<Response>;

/** `CSP_MODE=off`: leave every response untouched. */
export const cspOff = (value: string | undefined) => value?.trim() === "off";

/** `fetch` with the document CSP applied to its HTML responses. */
export function withDocumentCsp(fetch: FetchHandler): FetchHandler {
  return async (request, env, ctx) => {
    const response = await fetch(request, env, ctx);
    if (request.method === "HEAD" || cspOff(env?.CSP_MODE)) return response;
    return applyDocumentCsp(response, cspMode(env?.CSP_MODE));
  };
}

export async function applyDocumentCsp(response: Response, mode: CspMode): Promise<Response> {
  if (!/^text\/html\b/i.test(response.headers.get("content-type") ?? "") || !response.body) return response;
  const encoding = response.headers.get("content-encoding");
  if (encoding && encoding.toLowerCase() !== "identity") return response;
  const policy =
    response.headers.get("content-security-policy-report-only") ?? response.headers.get("content-security-policy");
  if (!policy) return response;

  const html = await response.text();
  let secured: Awaited<ReturnType<typeof secureDocument>>;
  try {
    secured = await secureDocument(html, policy, { mode });
  } catch (err) {
    console.error(
      JSON.stringify({
        level: "error",
        msg: "csp_rewrite_failed",
        error: err instanceof Error ? err.name : "unknown",
        mode,
        status: response.status,
      })
    );
    const original = new Headers(response.headers);
    original.delete("content-length");
    return new Response(html, { status: response.status, statusText: response.statusText, headers: original });
  }
  const headers = new Headers(response.headers);
  headers.delete("content-security-policy");
  headers.delete("content-security-policy-report-only");
  headers.delete("content-length");
  headers.set(secured.header.key, secured.header.value);
  if (secured.untrusted.length > 0) {
    // The browser reports each one to /api/csp-report too; this line names the page once, without the content.
    console.warn(
      JSON.stringify({
        level: "warn",
        msg: "csp_untrusted_inline_script",
        count: secured.untrusted.length,
        mode,
        status: response.status,
      })
    );
  }
  return new Response(secured.html, { status: response.status, statusText: response.statusText, headers });
}
