# Cloudflare edge rules

The zone's WAF custom rules, rate-limit rules and bot settings, kept as code (governance T-062) so they are
reviewed, tested and can be rebuilt after an account loss. They sit in front of the Worker on the custom domain
only: `*.workers.dev` hosts and preview URLs never pass through zone rules.

| File                    | Cloudflare API                                                              |
| ----------------------- | --------------------------------------------------------------------------- |
| `waf-custom-rules.json` | `PUT /zones/{zone}/rulesets/phases/http_request_firewall_custom/entrypoint` |
| `rate-limit-rules.json` | `PUT /zones/{zone}/rulesets/phases/http_ratelimit/entrypoint`               |
| `bot-management.json`   | `PUT /zones/{zone}/bot_management`                                          |
| `apply.mjs`             | Prints those calls (dry run, the default) or makes them (`--apply`)         |

Keys starting with `x-` are documentation (the reason for each rule, the Worker limit it backs); `apply.mjs` strips
them. `apps/web/tests/unit/cloudflare-edge-rules.test.ts` keeps the files in step with the code: the AI crawler list,
the Worker rate limits, the API routes and the content types those routes accept.

## The rules

WAF custom rules, evaluated in this order:

1. **`tts-smoke-tests-skip`**: a request whose `x-smoke-key` header equals `SMOKE_KEY` skips the remaining custom
   rules, rate limiting and Super Bot Fight Mode, so the deploy smoke tests (`.github/workflows/deploy.yml`) also
   work against the custom domain. `apply.mjs` fills the value from your `SMOKE_KEY` environment variable and leaves
   the rule out without it. The value is visible to anyone who can read the zone's rules: use a key that is only the
   smoke key, and rotate both together. Bot Fight Mode (free plan) cannot be skipped by any rule, which is why the
   smoke tests normally use workers.dev.
2. **`tts-ai-crawlers-block`**: blocks Cloudflare-verified AI crawlers, AI search and AI assistants, and every user
   agent in `AI_CRAWLERS` (`apps/web/src/config/crawlers.ts`), except on `/robots.txt` so they can read the refusal.
   Runs before the search-bot skip, so an AI crawler is never let through.
3. **`tts-search-bots-skip`**: Cloudflare-verified search engine crawlers (Googlebot, Bingbot: `SEARCH_CRAWLERS`)
   skip rate limiting and Super Bot Fight Mode. Verification is by IP, so a spoofed user agent does not match.
4. **`tts-csp-report-guard`**: `/api/csp-report` accepts only `POST` with `application/csp-report`,
   `application/reports+json` or `application/json` and no query string; anything else is blocked at the edge.
5. **`tts-vitals-guard`**: `/api/vitals` accepts only `POST` with `text/plain` (sendBeacon) or `application/json`
   and no query string.

Rate-limit rules: hourly caps per IP (and Cloudflare location) on top of the per-minute Workers Rate Limiting
bindings (`apps/web/src/server/rate-limit.ts`), which cannot count longer than 60 seconds:

| Rule                    | Paths                                                                                    | Cap per hour | Worker limit     |
| ----------------------- | ---------------------------------------------------------------------------------------- | ------------ | ---------------- |
| `tts-signup-hourly`     | `POST /api/newsletter/subscribe`                                                         | 20           | `signup` 5/min   |
| `tts-checkout-hourly`   | `POST /api/billing/checkout`, `POST /api/billing/refund-request`                         | 30           | `checkout` 5/min |
| `tts-auth-hourly`       | `/api/auth/sign-in*`, `/api/auth/callback*`, `/api/auth/oauth2*`, `/api/account/consent` | 60           | `auth` 10/min    |
| `tts-csp-report-hourly` | `/api/csp-report`                                                                        | 300          | `csp` 30/min     |
| `tts-vitals-hourly`     | `/api/vitals`                                                                            | 600          | `vitals` 60/min  |

Bot settings: Bot Fight Mode on, Cloudflare's "Block AI bots" on, Cloudflare's managed robots.txt off (the site
serves its own), JavaScript detections off (see below).

## Plan limits

Rate limiting rules depend on the zone's plan: the number of rules and the longest counting period differ (at the
time of writing roughly: Free 1 rule and 10 s, Pro 2 rules and up to 1 minute, Business 5 rules and up to 10
minutes, Enterprise up to an hour; check the current Cloudflare documentation). If the API refuses a 3600-second
period, re-run with `--max-period <seconds>` (for example `--max-period 600`): each rule keeps the same hourly rate
over the shorter window (20 per hour becomes 4 per 10 minutes). If the plan allows fewer rules than this file has,
keep `tts-signup-hourly`, `tts-auth-hourly` and `tts-checkout-hourly` first and say which were dropped in the PR.
`cf.verified_bot_category` and the `http_request_sbfm` skip only do something where those features exist.

## Edge features that inject scripts

The HTML documents carry a nonce-based CSP (T-060; root `AGENTS.md`, Runbooks, "Enforce the CSP"). Cloudflare
features that add inline scripts to HTML after the Worker (JavaScript detections, Rocket Loader, automatic Web
Analytics injection) add scripts without that nonce, so the policy reports them, and blocks them once enforced.
Keep them off, or turn one on only on staging during the report-only period and check the `csp_violation` logs
first. Web Analytics is wired in the page instead (`NEXT_PUBLIC_CF_BEACON_TOKEN`).

## Applying (owner only)

Agents never run `--apply`; they change the JSON in a PR.

1. Create an API token (My Profile → API Tokens → Custom): Zone → WAF: Edit, Zone → Bot Management: Edit (or Zone
   Settings: Edit on plans without Bot Management), Zone → Zone: Read; zone resources: only this zone. Give it a short
   expiry.
2. From the repository root, with Node 22:

   ```sh
   export CLOUDFLARE_ZONE_ID=<zone id from the zone's overview page>
   export SMOKE_KEY=<the production SMOKE_KEY>        # optional, for tts-smoke-tests-skip
   node cloudflare/apply.mjs                           # dry run: read every call it prints
   CLOUDFLARE_API_TOKEN=<token> node cloudflare/apply.mjs --apply
   ```

   `--only waf|ratelimit|bots` applies one part. A rules PUT replaces the whole phase: the script first lists what is
   there and refuses to drop a rule it did not make (a ref not starting with `tts-`) unless you add
   `--replace-foreign`. Copy a dashboard rule you want to keep into the JSON first.

3. Check: `curl -s -A GPTBot -o /dev/null -w '%{http_code}' https://<domain>/` answers 403;
   `curl -s -X GET -o /dev/null -w '%{http_code}' https://<domain>/api/csp-report` answers 403; the site still loads;
   Security → Events shows the rule refs.
4. Delete the token, or let it expire.

**Rollback:** re-run with the previous version of the JSON (`git checkout <commit> -- cloudflare/`), or switch a rule
off in the dashboard (Security → WAF) and fix it here afterwards.
