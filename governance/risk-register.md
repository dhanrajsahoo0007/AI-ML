# Risk register

Risks the owner has accepted, or that stay open until a task or an owner step closes them. G-DOC-01 parses the
table below: an `open` or `accepted` row whose **Review by** date (YYYY-MM-DD) has passed is a warning in `pr`
mode and an error in `release` mode. **Review by** may also name an event ("Before any DSA release") or `n/a`.

Columns: **ID** `R-NN` · **Owner** who reviews it · **Status** `open` | `accepted` | `mitigated` | `closed` ·
**Why** the decision or what closes it. Write a literal `|` inside a cell as `\|`.

To add a risk or an accepted exception: add a row with an owner and a review date (governance/README.md).

<!-- prettier-ignore-start -->
| ID | Risk | Owner | Status | Why | Review by |
| --- | --- | --- | --- | --- | --- |
| R-07 | Self-declared parental consent for under-18s (India DPDP, US COPPA) | dhanraj | accepted | Owner decision 2026-12-02; mitigations T-049, anonymous analytics, practice stories off | 2027-01-31 |
| R-08 | DSA content resembles LeetCode text | dhanraj | accepted | Parked and release-blocked (governance/release-blocks.yaml, target dsa) | Before any DSA release |
| R-09 | Copy protection may hinder assistive tools | dhanraj | accepted | Owner decision 2026-11-07; accessibility statement and contact in T-048 | Launch + 3 months |
| R-10 | Previously public repo content may be cached elsewhere | dhanraj | accepted | Cannot be undone once published | n/a |
| R-11 | Most text is AI-assisted, which may weaken copyright enforcement | dhanraj | accepted | Keep outlines and edit history as evidence of human authorship | Yearly |
| R-12 | Single owner of all accounts (no second admin, no continuity plan) | dhanraj | open | governance/continuity.md written (T-063); open until its owner checklist is filled in and second admins exist | 2027-01-31 |
| R-13 | Findings baselined when G-IP-02, G-IP-03 and G-IP-04 were added (governance/baselines/) | dhanraj | closed | All three baselines deleted on 2026-12-03 and the checks run with `baseline: false`: the attributions page is generated from LICENSES.yaml (T-032); the Transformer and BERT figures were redesigned as our own and the paper licence entry removed (T-031); company tags say "Reported at" only with a source and "Practice for" otherwise (T-030) | n/a |
| R-14 | The Transformer article exceeds the 150 ms total-blocking-time budget (about 218 ms on CI); it has its own 250 ms Lighthouse budget | dhanraj | accepted | Owner decision 2026-12-04. About 5,700 elements, mostly 15 diagrams below the fold; two technical fixes made it worse. Lower the budget in `apps/web/lighthouserc.cjs` again once the page is split or its diagram markup is trimmed | 2027-03-31 |
<!-- prettier-ignore-end -->
