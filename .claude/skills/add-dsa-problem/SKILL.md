---
name: add-dsa-problem
description: Use when adding or editing a DSA coding problem, its test cases or a DSA topic under apps/web/content/dsa.
---

# Add a DSA problem

Background: `apps/web/src/features/dsa/AGENTS.md`; schemas in `apps/web/src/features/dsa/schema.ts`. Copy
`apps/web/content/dsa/problems/two-sum.mdx` as the model.

1. **The section is release-blocked.** `governance/release-blocks.yaml` forbids `dsa` in staging and production
   (`hidden` and `on`) until every statement, example and constraint is our own and the paid-problem items are
   decided. Don't change its `release` in `apps/web/content/sections.yaml`, and never remove the block in a content
   PR (`.claude/skills/release-section/SKILL.md`; check G-REL-01).

2. **Four files per problem**, same kebab-case slug:
   `apps/web/content/dsa/problems/<slug>.mdx`, `apps/web/content/dsa/tests/<slug>.public.json`,
   `apps/web/content/dsa/tests/<slug>.hidden.json` and the Python reference solution
   `apps/web/content/dsa/solutions/<slug>.py` (required whenever `languages` lists `python`).

3. **Frontmatter is strict:** `title`, `description` (one line, never the solution), `difficulty`
   (easy/medium/hard), `patterns` (slugs from `apps/web/content/dsa/patterns.yaml`), `topics` (files in
   `apps/web/content/dsa/topics/`), `companies` (slugs from `apps/web/content/companies/companies.yaml`),
   `languages` (`javascript`, `python`), `starter` and `entry` for **every** listed language, `tests`, `complexity`.
   Python-only problems are allowed: `languages: [python]`.
   - Good: `entry: { javascript: twoSum, python: two_sum }`
   - Bad: `languages: [javascript, python]` with only a JavaScript starter
   - `status: draft` keeps a problem (or topic) out of pages, the sitemap, search and the nav; it is still checked.

4. **Write the problem from scratch.** The statement, the examples, the constraints and the title are ours: never
   copied, translated or lightly reworded from LeetCode, HackerRank or any other online judge, and the examples use
   our own values. A link to a judge's version is a reference only (a citation after the statement), never the
   source of the text. The same goes for the editorial and the tests.
   - Good: a story and constraints you wrote, examples you chose, then "Also on: <judge link>"
   - Bad: a judge's statement and sample inputs pasted in with a few words changed

5. **Body:** the statement, then a line with only `<PremiumBreak/>`, then the editorial. Everything after the break
   is the editorial and is never compiled for a page the visitor can't read.

6. **Tests:** each case is `{ "name", "args", "expected" }`; class-mode problems (`mode: class`) use
   `args: [operations, argumentsPerOperation]`. Public cases are shown and run in the browser; hidden cases
   (at least 5) are for the future server judge.
   - Every hidden case is named `hidden/<slug>/NN <label>`, NN two digits from `01`:
     `"name": "hidden/two-sum/03 large magnitudes cancel"`. content-check rejects any other name.
   - Bad: copying a hidden case into the statement or the public file

7. **Hidden tests and reference solutions never ship.** Don't import `readHiddenTestsForValidation()`,
   `readReferenceSolutionForValidation()`, the hidden JSON or the solution files from any page or client code;
   `apps/web/src/features/dsa/leak.test.ts` will fail. They never appear in the statement, the editorial, a public
   file, a commit message or a PR description either.

8. **Access:** leave `access` unset unless the owner decided; easy problems and topics are free by registry rule.

9. **Add reference solutions.**
   - Python (`apps/web/content/dsa/solutions/<slug>.py`): defines the starter's `entry` at the top level (a
     function, or the class for `mode: class`), standard library only, and no `if __name__ == "__main__":` block
     (the starter neither).
     `apps/web/src/features/dsa/reference.test.ts` runs it in Pyodide against every public and hidden case and checks
     that the Python starter fails public case 1.
   - JavaScript, only if `languages` lists `javascript`: add one to the `REFERENCE` map in
     `apps/web/src/features/dsa/runner.test.ts`.

10. **Verify:** `npm run content-check -w web`, `npm run check:governance` and `npm test` (`apps/web/src/features/dsa/mdx.test.tsx` compiles
   the statement and the editorial), then `npm run dev` → `/dsa/problems/<slug>` → "Run tests" with the starter (fails) and a correct
   solution (passes). To read a premium editorial, switch the "Local view" control (bottom right) to Paid, or set
   `LOCAL_VIEW_AS=paid` in .env.local; only local builds honour it.
