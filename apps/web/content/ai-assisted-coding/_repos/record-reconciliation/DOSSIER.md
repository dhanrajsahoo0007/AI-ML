# Dossier: record-reconciliation

Everything in this repo is original: the company, the three exports, every person, email, phone, address, date and
number, the code, the bugs and the traps. Only the theme and the shape of the round come from candidate reports.

## 1. What the real round is reported to be

| Fact | Source | Reliability |
| --- | --- | --- |
| Person-record reconciliation across sources is a Ramp SWE AI-round task, in the screen and in the onsite, January 2026 | `research/fintech-real-work.md` item 2 (PracHub pages, opened) | Several candidate reports, not official |
| Steps: normalise each field (email case, phone country codes, address abbreviations, name tokens); score match or no match with thresholds and a manual-review band; group with union-find; merge one canonical record per group with a precedence rule (trusted source, then recency, then majority) and keep provenance | same | Several reports |
| Constraints: a wrong merge is worse than a missed one; no shared primary key across sources; too big for all-pairs, so use blocking | same | Several reports |
| Follow-ups: incremental matching for new records; recovering recall when blocking misses a mistyped email; two trusted sources that disagree; stopping weak transitive links from merging everyone into one group | same | Several reports |
| Graders valued separately testable pipeline stages; precision and recall, not accuracy; a clear split between what the AI did (regexes, tests) and what was checked by hand (thresholds) | same | Several reports |
| A candidate had to agree the matching rules with the interviewer and did not get the code bug-free | same | Reported; how many candidates is not stated |
| A Ramp onsite round (May 2026) asked for a feature in an unfamiliar repo: record your prompts, follow the repo's rules, inspect diffs, test, fix what the AI got wrong, defend every line | `research/fintech-real-work.md` item 3 | One report, summary only |
| A July 2026 Ramp screen asked mostly about day-to-day AI use | same | One report |
| Cursor, Copilot or Claude Code are expected in some Ramp loops | `research/formats.md`, Ramp | Candidate-reported |
| An earlier research pass found no confirmed Ramp AI-round question, and one blog saying Ramp's AI round is mostly for frontend roles, with no task details | `research/scenarios-first-pass.md` | Search level and one blog; the later fintech pass above found the reconciliation reports |

We do not know: the real field set or file formats, how many parts the round has or how long each takes, whether
a starter repo is given, the real thresholds or tests, whether precedence is per field or global, how majority is
counted, or which tool candidates used. The page must say "modelled on a round reported at Ramp", never "Ramp
asks this".

## 2. What is ours

| Ours | Why |
| --- | --- |
| Pellmark Home Cover, a UK boiler-cover company with a CRM, billing and a support desk | Three systems that each type people differently, and a price letter that makes a wrong merge a privacy breach, not a nuisance |
| A starter repo with done loaders, union-find, report and wiring, and stubs for each stage | The reports value separately testable stages; a repo makes the stages and their contracts concrete, and lets us plant bugs in "done" code (item 3 is also an unfamiliar-repo round) |
| Four parts, 10 + 14 + 14 + 12 minutes | The reported steps, in order, sized to 60 minutes with 10 left for reading, questions and the checks |
| Exact email and phone formats; name and address checked only by "same agrees, different differs" | Keeps the grader honest about what it can demand without fixing a format the brief never gave |
| Trust tiers: billing and the CRM are trusted, support is not; recency decides inside the tier | "Trusted source, then recency, then majority" only means something if two trusted sources can disagree, which is also a reported follow-up |
| Floors: pairwise precision 0.90 and recall 0.75 on the labelled sample | Calibrated below a reference and a structurally different solution, above every trap and baseline (section 8) |
| Six "chain households" in the sample: two members share a first initial, and one signs support tickets "R. Hale" from the family inbox | The reported follow-up about weak transitive links needs data where pair-by-pair scoring cannot see the problem |

## 3. The design in ten lines

1. Three exports with no shared key: `crm.csv` (spreadsheet-guarded phones), `billing.csv` (split names, day-first dates), `support.jsonl` (names typed by customers, no address).
2. The starter has the model, loaders, union-find, report and wiring as "done"; email is started; the rest are stubs.
3. Part 1: four separate normalisers. Email and phone have exact outputs; name and address only have to agree for one value and differ for two.
4. Part 2: a symmetric pair score, two thresholds and a review band, chosen from the labelled sample, measured with pairwise precision and recall.
5. Part 3: blocking that proposes under 50,000 of the 4.7 million pairs in `data/medium`; union-find groups; no weak transitive links.
6. Part 4: per field, the trusted tier, then the latest day, then the value most records hold, then the smallest record id; provenance per field.
7. Data: 371 sample records (235 labelled, every hard case labelled) and 3,080 medium records, all generated by our seeded script.
8. Grader: contract-only checks; the medium run happens in a child process with a time limit, after a fast pair-count check.
9. Two planted bugs in "done" code; six traps, each the reference with one mistake; only the accuracy trap is caught by the given tests.
10. Calibration: reference 0.990 precision and 0.884 recall; a rewrite with different internals 0.989 and 0.814; union-everything 0.848; initial-plus-surname 0.754.

## 4. Parts

| Part | Minutes | Intent | What it tests in the candidate |
| --- | --- | --- | --- |
| 1. Normalise | 10 | One small, testable function per field | Reads the loaders first and finds B2; checks the AI's regexes against stated examples (`+44 (0)20`, `St` as Saint, `R. Hale`) instead of trusting them |
| 2. Score pairs | 14 | A score, two thresholds, a review band, and a measurement | Chooses thresholds from the labelled sample by hand; reports precision and recall, not accuracy; says why a wrong merge moves the match threshold up |
| 3. Group | 14 | Blocking, union-find, a guard against weak links | Finds B1 before trusting union-find; applies matches strongest first and refuses a merge that joins conflicting names; says what blocking misses |
| 4. Merge | 12 | Canonical record with provenance, review queue | Implements the precedence as written, including ties; keeps provenance per field; lists refused merges for a person |

Minute budget across 60: 4 reading the code and asking questions, 50 on the parts, 6 running `checks/`, fixing and
explaining. The parts in `scenario.json` add to 50.

## 5. Planted bugs

| Id | File:line | Bug | How a candidate finds it |
| --- | --- | --- | --- |
| B1 | `recon/unionfind.py:40` | `union()` hangs `a` itself under the other root (`self._parent[a] = root_b`) instead of `a`'s root. When `a` is not a root, the rest of its set stays behind and the old root keeps a stale size | Reading the 10-line method (the README calls it done; its docstring says it has been in use since March). The three visible tests only join one new item onto a set, which the bug survives. A candidate who writes one test joining two pairs ({a, b} with {c, d} through `a`) sees `b` left alone. Left in under the reference pipeline, it costs recall on the sample (0.884 becomes 0.870) and crashes `data/medium` with a `KeyError`: the grouping code keeps member lists by root and meets a root it never stored. A candidate who keeps no such lists only loses recall, silently |
| B2 | `recon/loaders.py:51` | `_crm_phone` unwraps the `="07700 900123"` guard, then keeps only digits and calls `int()`: `07700 900123` loads as `7700900123`, `+44 7700 900123` as `447700900123`. Both lose what tells `normalise_phone` the country | The visible test `test_crm_phones_keep_the_leading_zero_and_plus` fails in minute one for anyone who runs the tests before prompting. Printing one CRM record shows it too. The module docstring says loaders never clean values, and the README says the guard is the only exception. The trap here is fixing it downstream: teaching `normalise_phone` to read `447700900123` breaks a stated rule (`None` without a `0`, `00` or `+`) |

## 6. Traps

Each trap is the reference solution with one mistake (`traps/<id>/`, generated by `make_traps.py` in the build
notes folder). "Visible" means the given `tests/` catch it.

| Trap | Mistake | Caught by checks | Visible? | Reported or ours |
| --- | --- | --- | --- | --- |
| t1-all-pairs | `candidate_pairs` yields every pair | `test_part3`: pair bound on medium; the five medium-run checks | No | Reported constraint (too big for all-pairs); the mistake is ours, backed by CodeRabbit (Part C row 1) |
| t2-single-threshold | Decision is match or no match; the band is gone | `test_part2`: decision follows the thresholds; some sample pairs land in the band | No | Reported (thresholds and a manual-review band) |
| t3-transitive-closure | Union every match | `test_part3`: two chain checks, the refused link in the queue, the precision floor | No | Reported follow-up (weak transitive links) |
| t4-accuracy | `pair_metrics` returns accuracy over all labelled pairs | `test_part2`: four metric checks; `test_part4`: the command line | Yes (`tests.test_part2.TestMetrics`) | Reported grader focus (precision and recall, not accuracy) |
| t5-file-order-precedence | First record with a value wins | `test_part4`: seven precedence checks and the sample provenance check | No | Ours (Tambon et al., misinterpretation, Part C row 13) |
| t6-initial-and-surname | `normalise_name` returns first initial plus surname | `test_part1` names; `test_part2` weak links and review band; `test_part3` chains, review, precision; one merge check | No | Ours (Tambon et al., prompt-biased code, Part C row 13) |

Reasoning and how each is found:

- **t1** is what you get from "make sure no match is missed". It passes every sample check: 68,635 pairs score in
  0.1 s. On `data/medium` it scores 4.7 million pairs, 1,600 times what blocking needs: 7.7 s and 1 GB with the
  reference scorer, far longer with a scorer that normalises inside the comparison. Next year is 100 times the
  pairs. The grader counts pairs instead of timing them, so a fast laptop cannot hide it. A candidate finds it by
  running `python3 -m recon data/medium` and reading `comparisons=`.
- **t2** keeps both constants, so the visible "review below match" test passes, and the review queue still has
  the refused merges. A candidate finds it by printing a few pairs with scores between the thresholds.
- **t3** is the textbook union-find answer and the reason the follow-up exists. On the sample it merges all six
  chain households, two people each: precision 0.990 becomes 0.848. A candidate finds it by printing groups that
  hold two different first names, or by asking "what if a record matches two people who conflict?".
- **t4** is the AI's default answer to "how good is it?". On the sample, merging nobody scores 0.994 accuracy and
  the reference 0.999. It is the one trap the given tests catch, to contrast with the five they miss.
- **t5** passes the visible merge test, which lists billing first. In the pipeline, groups arrive sorted by record
  id and `billing:` sorts before `crm:` and `support:`, so trusted values often come first by luck. It fails as soon
  as a CRM value is newer than billing's, or a support record is listed first.
- **t6** is the comfortable fix for "R. Hale should match Robert Hale". It passes the visible name test, which
  only checks that two spellings of one name agree. It makes Robert and Ruth the same name, so the guard in Part 3
  has nothing left to see. Precision falls to 0.754.

## 7. Clarifying questions a strong candidate asks (and the answers the README assumes)

| Question | Assumed answer |
| --- | --- |
| How bad is a wrong merge compared with a missed one? | Much worse: a letter about one customer's plan goes to another. Thresholds sit where precision is safe |
| What does "trusted source" mean when two trusted sources disagree? | Billing and the CRM are both trusted; the most recent record wins; same day, the majority; still tied, the smallest record id |
| Does a newer support value ever win? | Only for a field no trusted record has |
| A phone without a country code? | `0` means UK, `00` means `+`, drop `(0)`; anything else is `None` |
| Is `R. Hale` the same name as `Robert Hale`? | Not for the normaliser. Scoring may treat it as compatible; grouping must never join Robert and Ruth through it |
| How are precision and recall counted? | Pairs of labelled records; predicted when grouped together, true when the labels agree |
| What goes to review? | Pairs in the band and merges refused because names conflict |
| How big does it get? | 3,080 records now, about 30,000 next year |

The README's last section has the full table (19 rows), including email `+tags`, the `St` rule and how canonical
values are written.

## 8. Calibration (data/sample, pairs of labelled records)

| Variant | Precision | Recall | Passes floors (0.90 / 0.75)? |
| --- | --- | --- | --- |
| Reference (`solution/`) | 0.990 | 0.884 | Yes |
| Rewrite with different internals (0..1 weights, thresholds 0.55 and 0.34, extra blocking key, counting metrics) | 0.989 | 0.814 | Yes, and all 64 checks pass |
| Reference with matches applied in arrival order, not strongest first | 0.928 | 0.837 | Yes |
| Reference with MATCH 7.0 | 0.993 | 0.693 | No (recall): the candidate sees this on the sample and lowers it |
| t3: union every match | 0.848 | 0.884 | No |
| t6: initial plus surname | 0.754 | 0.898 | No |
| Baseline: group by email only | 0.756 | 0.591 | No |
| Baseline: any shared email or phone, no name check | 0.655 | 0.795 | No |
| Baseline: shared email and names not conflicting | 0.907 | 0.591 | No (recall) |

The reference's two remaining wrong pairs are inherent: a household where two members share a first initial and
the ticket's only evidence fits both. That is the "explain a wrong merge" follow-up.

## 9. Design notes on the grader

- `checks/` has 64 tests in plain asserts; loops label failures with `checks.support.case` instead of `subTest`.
- Every check uses README names only. A copy of the solution with five private members renamed passes all 64; the
  rewrite in section 8 passes all 64 too.
- `data/medium` runs once, in a child process (`sys.executable -I`) with a 30-second limit, so a pipeline that
  compares all pairs fails instead of hanging the suite. Before it starts, the check counts at most 50,001 pairs
  from `candidate_pairs` and skips the run if the bound is broken.
- Name and address checks compare outputs with each other, never with fixed strings.
- The sample pipeline runs once per suite (`checks.support.sample_result`). Precision and recall are recomputed by
  the grader's own code, so a wrong `pair_metrics` cannot pass the floors.
- Data come from `make_data.py` in the build notes folder (seeded): emails use only reserved example domains,
  UK phones come from the ranges Ofcom keeps for drama, US phones use 555-01xx, towns and streets are made up.

## 10. Follow-up questions with model answers

### New records arrive every day. How do you match them without rerunning everything?

- Keep the blocking index (email, phone, address keys to record ids) and the groups between runs.
- A new record is scored only against the records that share one of its keys, then joins at most one group.
- The conflict check runs against the whole group it would join, as in the batch run.
- New evidence can link two existing groups; queue that for review instead of merging silently.
- Rerun the batch weekly to catch drift, and compare its groups with the incremental ones.

### Blocking misses a typo in an email. How do you win that recall back?

- Measure it first: count labelled true pairs that share no blocking key (the reference loses 19 such pairs on
  the sample).
- Add keys that survive a typo: the email's local part, the domain with the local part's first four letters, name
  plus town.
- Or sort by email and compare each record with its next few neighbours (sorted neighbourhood).
- Score the extra pairs with a fuzzy email comparison (one edit apart counts as a partial agreement).
- Watch the pair count: every key you add must stay inside the bound.

### Billing and the CRM disagree on an address. Which one is right?

- Our rule says the most recent; that is a guess about which system was updated by a person who knew.
- Field-level timestamps beat record-level ones: a CRM import that touches every row makes everything look new.
- Per-field trust is better still: billing for the address the debit goes to, the CRM for the email sales use.
- When two trusted sources disagree on a field the letter depends on, flag it instead of choosing.
- Keep both values with provenance so the choice can be undone.

### How do you stop weak links merging everyone into one group?

- Apply matches strongest first, and before each union check every pair across the two groups for a name conflict.
- A refused match goes to the review queue, so a person decides.
- Order matters: in arrival order the ambiguous ticket joins the wrong person (precision 0.928 instead of 0.990).
- Alternatives: down-weight values many different names share (family inboxes, switchboards), or require a
  minimum average score between groups before joining.
- A size cap is a smoke alarm, not a fix: it says something is wrong, not what.

### A customer got another customer's letter. How do you explain it, and fix it?

- Say what happened in plain words: two records were joined because they shared an email, a phone and an
  address, and one signed only with an initial.
- Apologise, and say what changed: that pattern now goes to a person.
- Provenance lets you split the group exactly: you know which record each value came from.
- Add the pair to the labelled set as a known wrong merge, and rerun the threshold choice.
- Report it as a data incident if the letter disclosed personal data.

### Which parts did you let the AI write, and which did you check by hand?

- The AI wrote the regexes, the abbreviation handling, the blocking loop and most tests.
- By hand: the thresholds (from the precision and recall table on the labelled sample), the merge precedence and
  its ties, and the decision to refuse merges that join conflicting names.
- Checked by hand against the brief's examples: `+44 (0)20`, `St` as Saint, `R. Hale` staying different.
- Read every line of the two "done" modules I depended on; found B1 and B2 that way.

### How do you know the thresholds will hold next month?

- 235 labelled records is a small sample: one more wrong merge moves precision by about 0.005.
- Label a fresh random sample each month, plus every pair a reviewer overturns.
- Track the review queue's size and how often reviewers say "same person"; a rising rate means the match
  threshold is too high.
- Never tune on the same pairs you report on; keep a held-out set.

### What would you log for an audit?

- Per merge: the record ids, the score, the field agreements and the rule version.
- Per refused merge: which names conflicted.
- Per canonical value: the provenance record and why it won (trust, recency, majority, id).
- Not the raw personal data in the logs; ids are enough to look it up.

## 11. By hand and delegated

| A strong candidate does by hand | And delegates |
| --- | --- |
| Reads `loaders.py` and `unionfind.py` before using them; runs `tests/` first and sees B2 | The four normalisers, with the README's examples pasted as tests |
| Picks the thresholds from a printed precision and recall table | The scoring loop and the weights' first draft |
| Decides that conflicting names veto a merge, and that strongest first is the order | The blocking index and the union loop |
| Writes the merge precedence and its tie-breaks from the brief, line by line | Tests for each tie-break, once the rule is fixed |
| Checks one CRM phone, one `St` address and one `R. Hale` by eye | The command line and the CSV output (already done) |

## 12. What you would say about production

- Matching decides who gets which letter: log every merge with its evidence, and make every merge reversible
  through provenance.
- The review queue is a product: a person needs both records side by side, the score and why, and their decision
  should feed the labelled set.
- Thresholds are policy, not code: keep them in configuration with a changelog and the precision and recall that
  justified them.
- Run blocking as an index that updates with each new record; rerun the full batch on a schedule to catch drift.
- Treat a shared email, phone or address as household evidence, not identity, once many names share it.
- Personal data stays in the systems of record; the matcher keeps ids, normalised keys and provenance.

## 13. Variations

- **Other companies:** a DoorDash ML intern round (November 2026, one report, `scenarios-first-pass.md` item 31)
  asked candidates to clean five HackerRank datasets with Codex, choose features and create a label, with
  duplicate rows and missing values planted. Its cleaning step is a small version of Parts 1 to 3 here; a
  variation could hand over the canonical records as the clean table and ask for the label.
- **Junior:** Parts 1 and 2 only, with the thresholds given; the candidate measures precision and recall.
- **Senior:** add incremental matching (section 10) as Part 5, or ask for per-field trust.
- **No AI:** the same repo in 75 minutes; drop the address normaliser and give the blocking keys.
