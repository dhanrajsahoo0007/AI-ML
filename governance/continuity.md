# Continuity

What keeps TokensToScale running, and recoverable, if the owner loses access to an account or is unavailable
(governance T-063, finding A3, risk R-12). This file holds **no secrets, passwords, recovery codes or account
ids**: it says where they are kept, not what they are. Review it every six months and whenever an account is
added (with `governance/vendors.yaml`).

## 1. Accounts the business depends on

Every account is owned by the owner's Google identity (root `AGENTS.md`, rule 6), which makes that Google account
the first thing to protect: losing it can lock every other account through password resets and "Sign in with Google".

| Account                                                     | What it is for                                                                                             | If it is lost or locked                                                                                                                             |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Google account (owner identity)                             | Sign-in to most consoles; Google Cloud project with the OAuth client for "Sign in with Google"             | Google account recovery with the recovery phone, recovery email and backup codes; Inactive Account Manager names who is told and what is shared     |
| Password manager                                            | Every password, 2FA backup code and recovery key below                                                     | Its own emergency kit (printed, sealed) and emergency-access contact                                                                                |
| GitHub (repository, Actions, environment secrets, rulesets) | Source of truth for code and content; runs CI, deploys, backups, newsletter sends                          | 2FA recovery codes; GitHub account successor; the weekly mirror (`.github/workflows/mirror-weekly.yml`) holds every branch and tag on a second host |
| Second Git host (mirror)                                    | Off-GitHub copy of the repository                                                                          | Re-create and re-run the mirror; nothing lives only there                                                                                           |
| Domain registrar                                            | The domain (not bought yet, owner task O-2); auto-renew, registrar lock                                    | Registrar's account recovery; the domain's renewal date is `domain-renewal` in `governance/calendar.yaml`                                           |
| Cloudflare                                                  | DNS, Workers (staging, production, preview), R2 (cache, backups), Turnstile, Web Analytics, WAF and Access | 2FA recovery codes; a second Super Administrator member; the zone rules can be re-applied from `cloudflare/`                                        |
| Neon                                                        | Postgres for accounts, progress, billing and the newsletter                                                | 2FA recovery; a second organisation member; nightly encrypted dumps in R2 restore into a new database (runbook "Restore from backup")               |
| Dodo Payments                                               | Merchant of record: checkout, subscriptions, refunds, payouts                                              | Dodo support with the business's KYC documents; a second team member; existing Pro access keeps working because entitlements are in our database    |
| Business bank account                                       | Receives Dodo payouts                                                                                      | The bank's own process; the chartered accountant has the business records                                                                           |
| Resend                                                      | Transactional and newsletter email                                                                         | 2FA recovery; a second team member; the subscriber list is in our database, not only in Resend                                                      |
| Sentry, PostHog (optional)                                  | Errors and product analytics                                                                               | Nothing depends on them; re-create and set new keys                                                                                                 |
| Better Stack (planned)                                      | Uptime monitoring                                                                                          | Re-create the monitor on `/api/health`                                                                                                              |
| Mail for the domain (planned)                               | Role mailboxes (security@, support@, billing@, privacy@) once the domain exists                            | Provider's recovery; until then everything goes to the owner's address in `apps/web/src/config/business.ts`                                         |

Secrets these accounts issue (API tokens, webhook secrets, database URLs) are listed by name only in `.env.example`,
`apps/web/.env.example` and root `AGENTS.md`; values live only in GitHub environments, Worker secrets and the
password manager.

## 2. Where recovery material lives

- **Password manager**: every password, every 2FA backup code, the age private key for backups
  (`tts-backup.key`, runbook "Backups"), and a note of which phone holds which authenticator.
- **Sealed paper copy**, in a place a trusted person can reach: the password manager's emergency kit, the Google
  account's backup codes and the GitHub recovery codes. Re-seal and date it after every change.
- **Offline copy of the age key**: a second USB stick or paper copy kept apart from the laptop. Without it the
  backups cannot be decrypted.
- **Passkeys or hardware keys**: two registered per account where the vendor allows it, one kept off-site.
- Never in this repository, in an issue, in a chat with an AI assistant, or in plain email.

## 3. What a trusted person needs to take over

Name one trusted person (and record who, outside this repository). They need:

1. **Emergency access** to the password manager (the vendor's emergency-access feature, with a waiting period),
   or the sealed paper kit.
2. **To be a member** of the GitHub repository (admin), the Cloudflare account, the Neon organisation, the Dodo and
   Resend teams, where those vendors allow a second admin. Google's Inactive Account Manager should share access with
   them after a set period.
3. **This file, `AGENTS.md` (Runbooks) and `governance/incident-log.md`.**

What they do, in order:

- **Keep the site up**: nothing, it runs without the owner. Pages need no database; deploys happen only on merges.
- **Stop taking money** if nobody can support customers: `npx wrangler secret put FEATURES_KILL --env production`
  with `checkout` (runbook "Feature kill switch"). Existing subscriptions keep their access.
- **Answer users**: data requests within 30 days (Account → Data does exports and deletion), refund requests from
  the `refund_request` table, emails to the addresses on the contact page.
- **Keep it renewed**: the domain, the Cloudflare and Neon plans, `security.txt` (`governance/calendar.yaml`).
- **If the site must close**: tell subscribers, cancel subscriptions in Dodo, honour the refund policy, keep the
  backups for the retention the privacy page promises, then delete the data.

## 4. Owner checklist

Fill in dates and ticks only. Re-check every six months (put the next date in `governance/calendar.yaml` when the
first pass is done).

| Account               | 2FA type (passkey / hardware key / app) | Recovery codes stored (date) | Second admin or successor named | Billing alert | Last checked |
| --------------------- | --------------------------------------- | ---------------------------- | ------------------------------- | ------------- | ------------ |
| Google account        |                                         |                              |                                 | n/a           |              |
| Password manager      |                                         |                              |                                 | n/a           |              |
| GitHub                |                                         |                              |                                 |               |              |
| Second Git host       |                                         |                              |                                 | n/a           |              |
| Domain registrar      |                                         |                              |                                 |               |              |
| Cloudflare            |                                         |                              |                                 |               |              |
| Neon                  |                                         |                              |                                 |               |              |
| Dodo Payments         |                                         |                              |                                 | n/a           |              |
| Business bank account |                                         |                              |                                 | n/a           |              |
| Resend                |                                         |                              |                                 |               |              |
| Sentry                |                                         |                              |                                 |               |              |
| PostHog               |                                         |                              |                                 |               |              |
| Better Stack          |                                         |                              |                                 |               |              |

- [ ] A trusted person is named (outside this repository) and knows this file exists.
- [ ] Password manager emergency access is set up and tested.
- [ ] The sealed paper kit exists and its date is recorded here: \_\_\_\_
- [ ] Google Inactive Account Manager is set.
- [ ] The age backup key has an offline copy, and a restore drill has decrypted a dump with it.
- [ ] `twoFactor` and `billingAlert` in `governance/vendors.yaml` match this table.
- [ ] Risk R-12 updated in `governance/risk-register.md`.
