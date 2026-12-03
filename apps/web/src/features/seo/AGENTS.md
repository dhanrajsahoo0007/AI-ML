# features/seo: metadata, JSON-LD, OG images and security headers

Per-page `<head>` metadata (title, description, canonical, Open Graph, Twitter, robots), schema.org JSON-LD
(including Google's paywalled-content markup), Open Graph cards, and the browser security headers for every
response.

## Public API

`index.ts` (server side: `docsSectionSeo()`, `docPageSeo()`, `homeSeo()`, `listingPageSeo()`, `<JsonLd>`,
`ogImage()`) and `public.ts` (client-safe, no JSX: the site constants, `pageMetadata()`, the JSON-LD builders, the
CSP report parser). The index carries JSX, so modules that server-only tests reach use `public.ts`, and
`apps/web/src/features/newsletter/seo.ts` imports `pages.ts` by path; `security-headers.ts` is imported by
`apps/web/next.config.ts`.

- `metadata.ts`: `pageMetadata(input)` (every page uses it), `pageRobots()`, `OG_WIDTH`/`OG_HEIGHT`, and the helper
  that keeps the nearest `opengraph-image` when a page sets its own `openGraph`.
- `docs.ts`: `docsSectionSeo()`, `docPageSeo()` for the shared docs routes. `pages.ts`: `homeSeo()`,
  `listingPageSeo()` for route-folder sections. (DSA and newsletter have their own seo modules built on these.)
- `json-ld.ts`: `organizationNode()`, `websiteNode()`, `breadcrumbNode()`, `articleNode()`;
  `json-ld-script.tsx`: `<JsonLd data>`.
- `og-image.tsx`: `ogImage({ title, subtitle })` used by every opengraph-image route.
- `security-headers.ts`: `securityHeaders()`, `contentSecurityPolicy()`, loaded by `apps/web/next.config.ts`.
- `document-csp.ts` + `csp.worker.ts`: the per-response document CSP (nonce on trusted inline scripts, no
  `'unsafe-inline'` in script-src), applied by `apps/web/worker.mjs` to every HTML response (governance T-060).
- `site.ts`: `SITE_NAME`, `absoluteUrl()`, `PAYWALL_CONTAINER_CLASS`.

`apps/web/src/app/sitemap.ts` (on sections only, URLs only) and `apps/web/src/app/robots.ts` (AI crawlers blocked
from `apps/web/src/config/crawlers.ts`, search engines allowed) live in the app folder.

## Invariants and gotchas

- **Headers come from `next.config.ts`, not middleware.** `securityHeaders()` is applied to `/:path*`; a second rule
  relaxes the CSP only for the DSA runner chunks (`dsaRunner: true`: `'unsafe-eval'`, `'wasm-unsafe-eval'`,
  Pyodide CDN). Never relax the page CSP to fix a runner problem.
- **On Cloudflare, static files never reach `next.config.ts`**: the assets binding serves `/_next/static/*` and
  public files. `npm run cf:build -w web` therefore writes `.open-next/assets/_headers` from
  `staticAssetHeadersFile()` (`apps/web/scripts/static-headers.ts`): the baseline headers on `/*`, and for each runner
  chunk the page CSP detached (`!`) and the runner policy instead.
- **Document CSP (T-060).** On Cloudflare the Worker reads every HTML response whole, gives each inline script it
  trusts a fresh per-response nonce, drops `'unsafe-inline'` from script-src and sends the policy report-only or
  enforced by `CSP_MODE` (`vars` per environment in `apps/web/wrangler.jsonc`; enforced adds
  `upgrade-insecure-requests`). Trusted means: Next's payload pushes (one JSON string literal), Next's bootstrap,
  our theme script, our speculation rules (prefetch, same-site paths) and the React/Next runtime snippets listed by
  hash in `KNOWN_RUNTIME_SHA256`. Anything else gets no nonce and is blocked (or reported). Pages stay prerendered:
  Next's own nonce support would force per-request rendering, and per-script hashes would not fit a header.
  `next start` and static files keep the next.config baseline (`'unsafe-inline'`, report-only).
- **Adding an inline script:** add it to `trustedInlineScript()` and its tests (`document-csp.test.tsx` fails on any
  new `<script>` in `src/`); never re-add `'unsafe-inline'`. A Next.js or React upgrade that changes a runtime
  snippet fails `document-csp.test.tsx` with the new hash: review the snippet, then update the list.
- Violations go to `CSP_REPORT_ENDPOINT` (`/api/csp-report`, which logs a `csp_violation` line per report, URLs
  without query strings; `csp-report.ts`); the Worker also logs `csp_untrusted_inline_script` per document.
- Third-party hosts are added in `CSP_HOSTS` or come from `apps/web/src/features/observability/csp-hosts.ts` only
  when that tool's variable is set. The Dodo checkout origin is still empty (stream L).
- Importing `security-headers.ts` runs `pinPublicObservabilityEnv()` (see `apps/web/src/features/observability/AGENTS.md`).
  Relative imports only: `next.config.ts` loads this file with plain Node.
- Outside production builds `X-Robots-Tag` is `noindex, nofollow, noai, noimageai`; production sends
  `noai, noimageai`.
  `hidden` sections get `noindex` and are never in the sitemap.
- **Paywall markup:** premium articles emit `isAccessibleForFree: false` with `hasPart.cssSelector` pointing at
  the `oa-paywalled` class. The Phase 5 `<Paywall/>` container must use exactly `PAYWALL_CONTAINER_CLASS`, or Google may treat
  the gated part as cloaking.
- `<JsonLd>` is the only `dangerouslySetInnerHTML` in this feature; its input is build-time data escaped by
  `serializeJsonLd`.
- OG images are static (rendered once at build) and must never include premium text.
- Nothing here reads the request: metadata is computed at build from frontmatter and the registry.

## Extend it

New page: call `pageMetadata()` from its `generateMetadata` with its own path and pass `parent` so OG images are
kept. New third-party host: add it to `CSP_HOSTS` and a test in `security-headers.test.ts`.

## Tests

`metadata.test.ts`, `json-ld.test.ts`, `docs.test.ts`, `security-headers.test.ts`, `document-csp.test.tsx`,
`csp.worker.test.ts`; E2E `apps/web/tests/e2e/seo.spec.ts` and `apps/web/tests/e2e/csp-enforced.spec.ts` (real
pages under the enforced document policy, light and dark).
