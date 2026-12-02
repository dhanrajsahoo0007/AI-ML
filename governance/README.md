# Governance

The rules about copyright, trademarks, claims, personal data, vendors, releases and risk live here as data, and a
gate checks the code against them on every PR and before every release:

```sh
npm run check:governance                     # pr mode (default)
npm run check:governance -- --mode release   # a PR into main or a push to main
npm run check:governance -- --only G-DOC-*   # a subset
```

The gate is `apps/web/scripts/governance/` (one file per check under `checks/`). The manual release review is
[CHECKLIST.md](CHECKLIST.md); the implementation log is [PROGRESS.md](PROGRESS.md). Plan:
`SYSTEM-DESIGN/plans/governance-plan.md` (outside this repo).

## Registers

Every register is validated by its zod schema in `apps/web/scripts/governance/registers.ts` (strict: unknown keys
fail). A missing or invalid register is reported by G-DOC-00; the checks that read it then skip it.

| File                                             | What it is                                                                                                                       |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `logo-verdicts.yaml`                             | One entry per brand: may its logo be shown (`ok`, `needs-permission`, `unclear`), on what basis and evidence. Created by T-002.  |
| [release-blocks.yaml](release-blocks.yaml)       | Sections, hubs and feature switches that must stay unreleased in named environments, with the exit conditions.                   |
| [data-inventory.yaml](data-inventory.yaml)       | Every cookie and browser-storage key, and every database table with its promised retention and what account deletion does to it. |
| [vendors.yaml](vendors.yaml)                     | Every third party that receives data or serves code: role, data, hosts, terms accepted, account security.                        |
| [claims.yaml](claims.yaml)                       | Wording banned on the pages that sell the site, and reviewed exceptions.                                                         |
| [license-allowlist.yaml](license-allowlist.yaml) | Licences an npm dependency may have, and reviewed exceptions.                                                                    |
| [legal-versions.yaml](legal-versions.yaml)       | Version and effective date of each legal page.                                                                                   |
| [calendar.yaml](calendar.yaml)                   | Dated and recurring duties (renewals, drills, reviews).                                                                          |
| [risk-register.md](risk-register.md)             | Open and accepted risks with an owner and a review date (a Markdown table).                                                      |
| [threat-model.md](threat-model.md)               | Assets, entry points, threats and controls (stub until T-063).                                                                   |
| [continuity.md](continuity.md)                   | What happens if the owner is unavailable; accounts and recovery (stub until T-063).                                              |
| [incident-log.md](incident-log.md)               | Incidents, newest first (stub until T-063).                                                                                      |
| `baselines/<check-id>.txt`                       | Findings that existed when a check was added; may only shrink. Only for checks with `baseline: true`.                            |

## Checks

One row per check in `CHECKS` (`apps/web/scripts/governance/checks/index.ts`); G-DOC-02 fails when this table and
`CHECKS` disagree. Modes: `pr` (default), `release` (a PR into main or a push to main), `scheduled` (weekly).

<!-- prettier-ignore-start -->
| ID | Area | Modes | Fails when | Data source |
| --- | --- | --- | --- | --- |
| G-ID-01 | identity | all (warn; error in release when the paywall or the newsletter is on in production) | `todoBusinessKeys()` is non-empty, or `business.DOMAIN` is still a `.example` placeholder | `src/config/business.ts`, `content/features.yaml`, `content/sections.yaml` |
| G-REL-01 | release | all | A target in `release-blocks.yaml` is in a state its block forbids, or the target does not exist | `release-blocks.yaml`, `content/sections.yaml`, `content/features.yaml` |
| G-DOC-00 | docs | all | A register is missing (warn for `logo-verdicts.yaml` until T-002 merges) or fails its schema | every register |
| G-DOC-01 | docs | all (warn; error in release) | An `open` or `accepted` risk has a review date in the past | `risk-register.md` |
| G-DOC-02 | docs | all | A check in `CHECKS` has no row in this table, or a row names no check | this file, `CHECKS` |
<!-- prettier-ignore-end -->

Planned (plan section 5.3, task cards T-013 to T-018): G-PR-01 to G-PR-04, G-IP-01 to G-IP-06, G-CL-01, G-SEC-01
to G-SEC-03, G-OPS-01, G-OPS-02, G-CAL-01. Add each one's row above in the PR that registers it.

## Output, exit codes, baselines and suppressions

- One line per finding: `G-DOC-01 error governance/risk-register.md:17  <what is wrong>  → <fix>`, then a table by
  area and a PASS/FAIL line. With `GITHUB_STEP_SUMMARY` set, the same goes to the job summary as Markdown.
  `--json <file>` writes the whole report (path relative to `apps/web` when run through npm).
- Exit 0 = no error; 1 = an error that is not baselined, a stale baseline entry, or a refused baseline update;
  2 = bad arguments. Warnings never fail the run.
- **Baselines** (`baselines/<check-id>.txt`, one finding key per line, `#` comments): a listed finding prints as
  `baselined` and does not fail. An entry whose finding is gone is an error. `--update-baseline` rewrites the files
  from the current findings and refuses (writing nothing) if that would add an entry, unless `--allow-grow` is
  also given. Only a check with `baseline: true` may have a file.
- **Inline suppression**: a comment `governance-allow: <check-id> <reason>` on the finding's line or the line
  before it. The reason is required; the finding is listed as `suppressed` with the reason. Use it rarely, and
  never for a check whose fix is to change the code.

## How to extend

- **New check**: add `apps/web/scripts/governance/checks/g-<area>-<nn>-<slug>.ts` exporting a `Check`; add it to
  `CHECKS`; add a test with a passing and a failing fixture; add a row to the table above (G-DOC-02 enforces this).
  Existing violations go into `governance/baselines/<id>.txt` only if `baseline: true`.
- **New logo**: add the brand to `logo-verdicts.yaml` with evidence first; then the file and the sidecar `brand:`.
- **New vendor / cookie / table**: add it to `vendors.yaml` / `data-inventory.yaml` in the same PR as the code; the
  privacy tables regenerate from them (T-046).
- **New risk or accepted exception**: add a row to `risk-register.md` with an owner and a review date.
- **Blocking a release**: add an entry to `release-blocks.yaml`; remove it only in a PR that shows the exit
  conditions met.

### Adding a check, step by step

1. Create `apps/web/scripts/governance/checks/g-<area>-<nn>-<slug>.ts`:

   ```ts
   import { finding, lineOf, type Check } from "../types";

   const check: Check = {
     id: "G-XX-01", // G-<AREA>-<NN>; area is one of AREAS in types.ts
     area: "privacy",
     title: "Short statement of the rule",
     severity: "error", // default severity of its findings
     modes: ["pr", "release", "scheduled"],
     baseline: false, // true only if existing violations may be listed in baselines/
     run(ctx) {
       const data = ctx.registers.vendors; // null when missing or invalid: G-DOC-00 reports it
       if (!data) return [];
       return [
         finding(check, {
           key: "stable/human-readable-key", // what a baseline file would list
           file: "apps/web/src/…", // repo-relative; with `line`, enables governance-allow
           line: lineOf(ctx.read("apps/web/src/…"), /pattern/),
           message: "what is wrong",
           fix: "exactly what to do",
         }),
       ];
     },
   };

   export default check;
   ```

   Read everything through `ctx` (`read`, `exists`, `trackedFiles`, `registers`, `sections`, `features`,
   `business`, `todoBusinessKeys`, `git`, `today`, `mode`); never `fs`, `process` or the clock. Reuse the app's own
   loaders rather than re-parsing formats.

2. Register it in `apps/web/scripts/governance/checks/index.ts`: one import line and one array line, in its area's
   block.
3. A new register: add its zod schema and an entry in `REGISTERS` in `registers.ts`, the file under
   `governance/`, and a row in the register table above.
4. Test it in `apps/web/tests/unit/governance/<check-file-name>.test.ts` with `fixtureContext(name, overrides)` from
   `helpers.ts`: one passing and one failing case. Fixture folders under `apps/web/tests/fixtures/governance/`
   are laid out like the repo (`governance/…`, `apps/web/content/…`).
5. Add its row to the check table above, and a line to [PROGRESS.md](PROGRESS.md).
6. Run `npm run check:governance` (and `-- --mode release`). If existing violations must be accepted for a
   `baseline: true` check, run `npm run check:governance -- --only <id> --update-baseline --allow-grow` once, and
   justify the baseline in `risk-register.md`.
