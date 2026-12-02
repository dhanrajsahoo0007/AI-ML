# Branch rulesets

The rules GitHub should enforce on `main` and `development`, kept here so they are reviewed like code. GitHub does
not read these files; the owner applies them (an owner-only task, see the root `AGENTS.md`).

| File               | Branch        | Rules                                                                                                                         |
| ------------------ | ------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `main.json`        | `main`        | pull request required (no approval count, there is one maintainer), the `ci-gate` check must pass, no force-push, no deletion |
| `development.json` | `development` | no force-push, no deletion (direct merges stay possible; staging deploys run the whole CI suite first)                        |

`ci-gate` is the last job of `.github/workflows/ci.yml`. It is the only check a ruleset names.

## Apply (owner)

```bash
gh api -X POST repos/{owner}/{repo}/rulesets --input .github/rulesets/main.json
```

```bash
gh api -X POST repos/{owner}/{repo}/rulesets --input .github/rulesets/development.json
```

To change a ruleset later, edit the file in a PR, then `gh api -X PUT repos/{owner}/{repo}/rulesets/<id> --input <file>`
(list ids with `gh api repos/{owner}/{repo}/rulesets`).

Also create the `production` environment (Settings → Environments) and restrict its deployment branches to `main`;
`deploy.yml` deploys production through it.

Rulesets on a private repository need a paid GitHub plan. Check the plan before making the repository private,
or the rules stop applying.
