# Pellmark Home Cover: one record per customer

## Context

Pellmark sells boiler and appliance cover in the UK. The same customer can sit in three systems that never shared
a key:

- the **CRM**, where sales staff log leads and renewals (`crm.csv`);
- **billing**, which runs the direct debits (`billing.csv`);
- the **support desk**, where customers book repairs through a web form (`support.jsonl`).

In January every customer gets a price letter. Finance wants one record per person, with a note of which system
each value came from, so nobody gets two letters. Two people merged into one is far worse than one person left as
two: one customer would get a letter about another customer's plan.

This repo already has the record model, the loaders, a union-find helper, the report writer and the wiring that runs
the stages in order. The normalisers are partly written. Scoring, grouping, merging and the metrics are stubs. Read
the code before you change it.

## The task, in four parts

Do the parts in order. Each part must keep the earlier parts working.

1. **Normalise.** One function per field in `recon/normalise.py`: email (case and spaces), phone (with and without
   the country code), name (case, order, titles) and address (abbreviations such as `Rd` and `Ave`). Each one must
   be testable on its own.
2. **Score pairs.** Given two records, decide `match`, `no_match` or `review` from how their fields agree. Use two
   thresholds with a review band between them. Choose the thresholds from the labelled sample,
   `data/sample/truth.csv`, and report precision and recall.
3. **Group.** Turn matches into one group of records per person with the union-find helper. Do not compare every
   pair: `data/medium` has TBD records, and next year's file is ten times that. A chain of weak links must not merge
   different people: A shares an office phone with B, B shares a family email with C, and A and C are strangers.
   Be ready to say which true pairs your blocking never compares.
4. **Merge.** One canonical record per group. For each field take the value from a trusted source first (billing
   and the CRM: our staff type those; customers type the support form), then the most recent, then the value most
   records agree on. Keep, for each field, which record it came from. List the pairs a person must review.

## Running it

From this folder (Python 3.10 or newer, standard library only):

```
python3 -m unittest discover -s tests -t .
python3 -m recon data/sample --truth data/sample/truth.csv --out out
python3 -m recon data/medium
```

The command prints a summary and, with `--out`, writes `out/canonical.csv` and `out/review.csv`. It needs all four
parts.

The tests in `tests/` are the ones we wrote for you. They are thin on purpose: write your own as you go, and be
ready to say what each one proves.

`checks/` is the grader suite. Run it only when you are done, the way a reviewer would:

```
python3 -m unittest discover -s checks -t .
```

## Rules of the round

- 60 minutes.
- You may use any AI assistant you like. You must be able to explain every line you submit, and say which parts
  the AI wrote and which you checked by hand.
- Keep the public names listed below.
- Talk through your plan before you write code. Ask questions if the brief is unclear.

## Layout

| File | What it is |
| --- | --- |
| `recon/models.py` | `PersonRecord`, `PairScore`, `ReviewItem`, `CanonicalRecord`, `Result`. Done. |
| `recon/loaders.py` | Reads the three exports and the truth file. Done. |
| `recon/normalise.py` | Part 1. Email is started; phone, name and address are yours. |
| `recon/scoring.py` | Part 2: `score_pair` and the two thresholds. |
| `recon/metrics.py` | Part 2: `pair_metrics`. |
| `recon/unionfind.py` | `UnionFind`. Done. |
| `recon/grouping.py` | Part 3: `candidate_pairs` (blocking) and `group_records`. |
| `recon/merge.py` | Part 4: `merge_group`. |
| `recon/pipeline.py` | `run(records)` calls the stages in order; `main` is the command line. Done. |
| `recon/report.py` | Writes the two CSV files and the summary. Done. |
| `data/sample/` | This month's exports, TBD records. `truth.csv` labels TBD of them, checked by hand. |
| `data/medium/` | A bigger snapshot, TBD records, no labels. For speed and group sizes. |
| `tests/` | The tests we wrote for you |
| `checks/` | The grader suite. Run it only at the end |

## Interface the grader relies on

`checks/` tests behaviour through these names only. Keep each one's name and meaning:

- `recon.models.PersonRecord(record_id, source, name, email, phone, address, updated)`. `record_id` is the source
  and that system's id, as in `crm:C-10042`. `source` is `crm`, `billing` or `support`. The text fields are `str`,
  `""` when missing. `updated` is a `datetime.date`.
- `recon.loaders`: `load_crm(path)`, `load_billing(path)`, `load_support(path)`, `load_sources(folder)` (all three
  files, in that order) and `load_truth(path)`, which returns `{record_id: person_label}`. Loaders keep each value
  as the file has it. The one exception is the CRM's spreadsheet guard: a phone cell written `="07700 900123"`
  loads as `07700 900123`.
- `recon.normalise`: `normalise_email(text)`, `normalise_phone(text)`, `normalise_name(text)`,
  `normalise_address(text)`. Each takes a `str` and returns a `str`, or `None` when there is nothing usable.
  - Email: trimmed and lowercase.
  - Phone: E.164, a `+` and digits only, as in `+447700900123`.
  - Name and address: any form you like, as long as two ways of writing the same name (or address) give the same
    string, and different names (or addresses) give different strings. The checks compare your outputs with each
    other, never with a fixed string.
- `recon.scoring`: the numbers `MATCH_THRESHOLD` and `REVIEW_THRESHOLD`, with `REVIEW_THRESHOLD < MATCH_THRESHOLD`,
  and `score_pair(a, b) -> PairScore`. `PairScore` has `a` and `b` (record ids), `score` (a number) and `decision`:
  `"match"` when `score >= MATCH_THRESHOLD`, `"review"` when `REVIEW_THRESHOLD <= score < MATCH_THRESHOLD`, and
  `"no_match"` below that.
- `recon.metrics.pair_metrics(groups, truth) -> dict` with the keys `precision`, `recall`, `true_positives`,
  `false_positives` and `false_negatives`. `groups` is any iterable of iterables of record ids.
- `recon.unionfind.UnionFind(items=())` with `add(item)`, `find(item)`, `union(a, b) -> bool` (`False` when `a` and
  `b` were already in one set) and `groups()` (a list of lists).
- `recon.grouping.candidate_pairs(records)`: an iterable of `(record, record)` pairs: each unordered pair at most
  once, never a record with itself.
- `recon.merge.merge_group(records) -> CanonicalRecord` with `record_ids`, `name`, `email`, `phone`, `address` and
  `provenance`, a dict from each of the four field names to the `record_id` its value came from (`None` when no
  record has that field).
- `recon.pipeline.run(records) -> Result` with `groups` (lists of record ids; every record in exactly one group,
  people with one record included), `canonical` (one `CanonicalRecord` per group), `review` (`ReviewItem`s, each
  with the record ids `a` and `b`) and `comparisons` (the number of pairs scored).
- `recon.pipeline.main(argv, out=None) -> int`. It prints `key=value` lines to `out`: `records`, `comparisons`,
  `groups` and `review`, and with `--truth`, `precision` and `recall`. With `--out <dir>` it writes `canonical.csv`
  and `review.csv`. It returns 0.
- `recon/` imports only the standard library and `recon`.

The numbers the checks hold you to:

| Where | What | Bound |
| --- | --- | --- |
| `data/sample` against `truth.csv` | Precision over pairs of labelled records | at least TBD |
| `data/sample` against `truth.csv` | Recall over pairs of labelled records | at least TBD |
| `data/sample` and `data/medium` | Pairs in the review queue | at least 1, at most 1 for every TBD records |
| `data/medium` | Pairs `candidate_pairs` proposes, and `comparisons` | at most TBD |
| `data/medium` | Time for `run` | under TBD seconds |
| `data/medium` | Records in the largest group | at most TBD |

Everything else is yours to change: every underscore name, `group_records`, how `run` passes data between stages,
the scoring weights and the thresholds' values.

## Answers to the questions you should ask

In a live round you would ask the interviewer. Write your own questions down first, then read this table. The
grader suite assumes these answers.

| Question | Answer |
| --- | --- |
| TBD | TBD |
