# Security policy

TokensToScale is a learning site with accounts, a paywall and paid subscriptions. If you find a vulnerability,
please tell us privately so we can fix it before anyone is harmed. This file summarises the public policy on the
site's `/security` page (source: `apps/web/content/pages/security.mdx`); if the two ever differ, the page wins.

## How to report

Email the address in the site's `/.well-known/security.txt` (generated from `apps/web/src/config/business.ts`,
`SECURITY_CONTACT_EMAIL`) with the subject "Security report". Include:

- what the issue is and where (URL, endpoint or feature);
- steps to reproduce it, and a proof of concept if you have one;
- the impact you think it has;
- your name or handle, if you would like to be credited.

Please do not open a public GitHub issue or pull request for a vulnerability. Write in English.

## What happens next

| Step                    | Target                                                            |
| ----------------------- | ----------------------------------------------------------------- |
| We confirm receipt      | within **2 business days**                                        |
| Updates while we work   | as the fix progresses, and when it is deployed                    |
| Fix for a serious issue | within **90 days**; please wait for the fix before telling others |

We are a small team and cannot pay bug bounties yet; with your permission we will thank you publicly.

## Scope

In scope:

- the website on our domain and the subdomains we run;
- sign-in, accounts, the paywall and access to Pro content;
- our checkout pages and billing webhooks (payment processing itself belongs to our merchant of record, Dodo
  Payments, which runs its own disclosure programme).

Out of scope:

- denial-of-service or load testing, spam, and social engineering of our team or users;
- physical attacks, and attacks on other people's accounts or devices;
- third-party services we use (Cloudflare, Google, Dodo Payments, Resend, Neon and others): report to them directly;
- reports from automated scanners with no shown impact, missing best-practice headers with no exploit, clickjacking
  on pages with no sensitive action, and self-XSS;
- getting around the copy deterrents in the browser (a deterrent, not a security boundary), unless it exposes Pro
  content to users who have not paid.

## Rules for testing and safe harbour

Test only against accounts you own or have permission to use; do not access, change or delete other people's data
(if you reach personal data by accident, stop, do not keep it, and tell us); keep automated testing slow and gentle.
If you act in good faith and follow these rules, we will not take legal action against you or ask the authorities
to; the full wording is on the `/security` page.

## For maintainers

The threat model is `governance/threat-model.md`; incidents are handled with the runbooks in `AGENTS.md`
("Incident / post-mortem") and logged in `governance/incident-log.md`. Keep this file, the `/security` page and
`security.txt` consistent: change the contact address only in `apps/web/src/config/business.ts`, then run
`npm run security-txt -w web`.
