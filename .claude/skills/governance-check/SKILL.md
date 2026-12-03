---
name: governance-check
description: Use when about to merge into main or make a production release, or when asked for a governance, legal, licence or copyright check.
---

# Governance check

The procedure is `governance/CHECKLIST.md`; this skill only points at it. The rules themselves (registers, checks,
baselines) are explained in `governance/README.md`.

1. **Run the gate in release mode** from the repo root: `npm run check:governance -- --mode release`. Every
   `error` must be fixed before the merge. Never loosen a register, add a baseline entry or a `governance-allow`
   comment to make it pass; a reviewed exception goes into the register with its reason, and a baselined finding
   needs its row in `governance/risk-register.md`.
   - Good: a changed legal page gets a new version in `governance/legal-versions.yaml`
   - Bad: `npm run check:governance -- --update-baseline --allow-grow` to hide a new finding

2. **Follow `governance/CHECKLIST.md` step by step** (map the diff with `git diff --stat origin/main...HEAD`, then
   content originality, names and marks, claims, personal data, money and email, security-sensitive paths, legal
   text, release state). Say "n/a" for each area the diff does not touch.

3. **Check the release blocks** in `governance/release-blocks.yaml`: nothing listed there may be released where
   its block forbids it (G-REL-01 checks the registry; you check the PR does not remove a block without its exit
   conditions).

4. **Write the result block** from step 11 of the checklist into the PR description: date, commit, the gate's
   summary line, PASS/FAIL per area, open items with their task card or risk id, and the reviewer.

The owner merges into `main`; agents never push or merge there (`scripts/guard-release.sh` blocks it while the
gate fails).
