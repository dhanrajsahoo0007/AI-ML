# Dossier: payment-rule-engine

Everything in this repo is original: the rule syntax, field names, merchants, amounts and code. Only the theme
and the shape of the round come from candidate reports.

## 1. What the real round is reported to be

| Fact | Source | Reliability |
| --- | --- | --- |
| A transaction rule engine is the dominant Stripe AI-assisted round | PracHub Stripe guide and question pages, 13 reports, April to October 2026, new grad to staff | Several candidate reports, not official |
| Phases in order: string equality, then AND/OR, then parentheses, then "many more" parts | Same | Several reports |
| First match wins; if nothing matches, accept | Same | Several reports |
| Reported traps: AND vs OR precedence; values containing the words "and" or "or"; the field on either side of the equals sign | Same | Several reports |
| Feeding the README straight to the AI was judged as showing nothing; interviewers wanted a modular design the candidate owned | Same | Several reports |
| Some rounds required candidates to write their own tests; a senior variant was a string-rule validator where the candidate writes the tests | Same; fintech-real-work.md "Stripe AI round variants" | Several reports (tests); one report (senior validator) |
| A staff phone-screen variant used access-control rules with numeric comparisons such as amount above a threshold | fintech-real-work.md | One report, page opened |
| Variants: access-control rules, fraud rules | PracHub | Several reports |
| Runs on HackerRank with company-chosen models | fintech-real-work.md | One report, page opened |

We do not know the real rule syntax, the real fields, the real tests, or how "many more" parts are worded.
The page must say "modelled on a round reported at Stripe", never "Stripe asks this".

## 2. What we changed and why

| Ours | Why |
| --- | --- |
| Learner's own editor and own AI, not a platform assistant | The section teaches the habits, not one vendor's UI |
| Four parts, the fourth bundling numbers, either-side fields, field-vs-field and error reporting | Reports say "many more" after part 3; we picked the reported themes that fit 12 minutes |
| Our syntax: `action: condition`, `==`/`!=`/`<`/`<=`/`>`/`>=`, double-quoted strings with `\"` and `\\` escapes, case-insensitive `and`/`or` | Unknown real syntax; ours is close to what a risk team would write and makes every reported trap reachable |
| Three actions (block, review, allow) instead of accept/reject | A review queue is how card screening works and makes the planted default bug plausible |
| Type checks at load time (ordering only on numbers, no string-vs-number, no constant-vs-constant) | Makes "report errors, do not crash" concrete and gives a strong follow-up about validating rules before they go live |
| A starter codebase with two planted bugs | Rewards reading before prompting, the skill the reports say is graded |
| A scale tier (20,000 transactions, 200 rules) | Not reported. It catches the re-parse design that every correctness test misses |

## 3. Rule grammar (EBNF)

```
rule_file  = { line } ;
line       = blank | comment | rule ;
comment    = "#" { any character } ;
rule       = action ":" condition ;
action     = "block" | "review" | "allow" ;              (* case-insensitive *)
condition  = or_expr ;
or_expr    = and_expr { "or" and_expr } ;                 (* keywords case-insensitive *)
and_expr   = primary { "and" primary } ;
primary    = "(" or_expr ")" | comparison ;
comparison = operand op operand ;
op         = "==" | "!=" | "<" | "<=" | ">" | ">=" ;
operand    = field | string | number ;
field      = "txn_id" | "merchant" | "amount" | "currency" | "country"
           | "issuer_country" | "channel" | "card_brand" | "mcc" ;
string     = '"' { character other than '"' or '\' | '\"' | '\\' } '"' ;
number     = digit { digit } [ "." digit { digit } ] ;
```

Static rules the parser enforces:

- At least one side of a comparison is a field.
- Both sides have the same type. Only `amount` and number literals are numbers.
- `<`, `<=`, `>`, `>=` need numbers.
- Every error carries the 1-based file line and, where known, the column.

## 4. Each part's intent

| Part | Minutes | Intent | What it tests in the candidate |
| --- | --- | --- | --- |
| 1. Equality | 12 | Get a tokenizer and a one-comparison parser in place, wired to the existing engine | Reads the engine and loader first; finds B1 and B2; designs the lexer so later parts slot in |
| 2. AND / OR | 13 | Precedence | Knows `a or b and c` means `a or (b and c)`; writes the test the given tests lack |
| 3. Parentheses | 13 | Recursion | Recursive descent falls out of part 2 if part 2 was a grammar, not a split |
| 4. Amounts and errors | 12 | Types, money, robustness | Decimal, compile-time type checks, errors with line numbers, a CLI that exits 2 instead of a traceback |

Minute budget across 60: 3 reading the starter and asking questions, 12 + 13 + 13 + 12 on the parts, 7 for
running `checks/`, fixing, and talking through the design. The parts in `scenario.json` add to 50.

## 5. Planted bugs

| Id | File:line | Bug | Why a reader catches it and a paster does not |
| --- | --- | --- | --- |
| B1 | `screening/engine.py:42` | No match returns REVIEW, with a confident "fail safe" comment | The README says no match means allow. An AI handed only the README writes a parser and never opens `engine.py`; the comment even sounds right. `tests/test_part1.py::test_no_rules_means_allow` fails before any parser exists, which a candidate who runs the tests first sees in minute 2 |
| B2 | `screening/loader.py:38` | `enumerate(lines)` counts from 0, so every rule line and every error is off by one | The docstring two lines above promises editor line numbers. Part 4 error reporting looks correct with the bug in place unless you check one number by hand |

## 6. Traps

Each trap is the reference solution with one mistake (`traps/<id>/`). "Visible" means `tests/` catches it.

| Trap | Mistake | Caught by checks | Visible? | Reported or ours |
| --- | --- | --- | --- | --- |
| t1-left-to-right | One loop folds and/or left to right | `test_part2`: precedence, four-term chain, truth table | No | Reported (precedence) |
| t2-split-on-keywords | Split raw text on `\s+(and\|or)\s+` before reading strings | `test_part2`: values with "and", "or"; CLI sample file | No | Reported (values containing and/or) |
| t3-amount-as-text | Compare `str()` of both sides | `test_part4`: text vs number, trailing zeros, boundaries, either side; CLI sample | No | Ours, Tambon et al. "wrong input type" |
| t4-last-match-wins | Loop keeps going; last match decides | `test_part1`: first match, later rule; CLI sample | Yes (`tests.test_part1.test_first_match_wins`) | Ours, Tambon et al. "misinterpretation" |
| t5-reparse-per-transaction | Parse at load to validate, then re-parse per transaction | `test_scale`: tokenize-count and 20k x 200 budget | No | Ours, CodeRabbit "excessive I/O about 8x" |

Reasoning:

- t1 is the most common way an assistant writes "support AND and OR" when asked for one feature at a time: a loop
  that consumes `(op, operand)` pairs. The given test `a and b` passes.
- t2 is what you get when the README is pasted and the AI reaches for `re.split`. It works on every given value.
- t3 shows up when a model keeps transaction fields as the CSV's strings or defends against type errors with
  `str()`. It passes the given threshold test by luck of the digits chosen.
- t4 is visible on purpose: one trap the given tests do catch, so the page can contrast it with the four they miss.
- t5 passes every correctness test. The tokenize-count check is deterministic; the timing check (8 s budget,
  reference about 1.1 s on a 2026 laptop) bails out early so the trap run stays near 8 s.

## 7. Design notes on the grader

- `checks/` has 48 tests, all in plain asserts. We avoid `unittest.subTest`: a subtest failure is reported
  through `addSubTest`, which some runners (including the repo checker) do not count. `checks.support.case`
  labels a loop iteration instead.
- `test_random_garbage_only_raises_rule_syntax_error` feeds 400 seeded random conditions and fails on any
  exception other than `RuleSyntaxError`. It catches `IndexError` crashes from a parser that peeks past the end.
- The timing test is the only wall-clock test. It is a budget, not an exact number, and it fails only at about 7x slower than
  the reference, so a slow laptop does not flip it.
- The sample-file CLI check is the integration test: one rule file using every part, 16 transactions, every
  expected decision and rule line written out by hand.

## 8. Clarifying questions a strong candidate asks (and the answers the README assumes)

Fable's cold solve (2026-11-29) passed 61 of 63 checks; the two misses were keyword case and escaped quotes, which
the README did not state. The README now ends with these answers so a learner without an interviewer can check them.

| Question | Assumed answer |
| --- | --- |
| Are string comparisons case-sensitive? | Values yes; keywords and actions no |
| Can a rule compare two fields, or two constants? | Two fields yes (`country != issuer_country`); two constants is an error |
| What happens to a bad rule: skip it, or refuse the whole file? | Refuse the whole file with the line number. A skipped block rule silently allows fraud |
| Are amounts ever negative, or in minor units? | Non-negative, major units with up to any number of decimals; compare exactly |
| Can a quoted value contain a quote? | Yes, escaped with a backslash (`\\"`); a backslash is written `\\\\` |
| Is `not` in scope? | No. It is a good follow-up |
| How big do rule files and batches get? | Hundreds of rules, tens of thousands of transactions per batch; compile once |

## 9. Follow-up questions with model answers

### A million transactions against ten thousand rules

- Rules are already compiled once; the cost is now evaluation, up to 10,000 trees per transaction.
- Index rules by a required equality: a rule that needs `country == "ZZ"` only runs when the country is ZZ. Keep a
  per-value bucket plus an "always check" list, then merge by line number to keep first-match order.
- Short-circuit is already in `And`/`Or`; order the parts of an AND by selectivity at compile time.
- Batches are independent per transaction, so shard across processes; the compiled rule set is read-only.
- Measure first: log how many rules each transaction evaluates before matching.

### Add a new operator, for example `in ["NZ", "AU"]` or `not`

- Lexer: one token kind (`[`, `]`, `,` or the word `in`/`not`).
- Parser: `in` is a new branch in `comparison`; `not` is a new level between `and_expr` and `primary`.
- Conditions: one new node class with `matches`. Engine and loader do not change.
- Type check: `in` needs a list of the field's type.
- The change is local because each layer has one job; that is the argument for the shape.

### Who may edit rules, and how do you validate them before they go live?

- Rules are code that moves money. They need review (two people), version history and a rollback.
- Validate on save with the same parser the engine uses: syntax, types, unknown fields.
- Lint for rules that can never fire because an earlier rule always matches first (shadowing).
- Replay the last day of traffic against old and new rule sets and show the diff in decisions before approval.
- Ship to a shadow mode first: the new rule logs what it would do without acting.

### Explain precedence to the risk team

- "and is checked before or, the way times is done before plus."
- Show the tree: `country == "ZZ" or amount > 9000 and channel == "phone"` means "any ZZ payment, or a big phone
  payment". `str()` on the parsed tree prints the brackets the engine used.
- Recommend brackets whenever a rule mixes and with or; a linter can warn when they are missing.

### Why not use `eval` or Python's `ast` module?

- `eval` runs arbitrary code from a file analysts edit: a security hole.
- Python's grammar is not ours (`==` chains, `and` returns values, no money type), and errors would not point at
  the rules file line.
- A 100-line recursive-descent parser gives exact error messages and full control.

### How do you know your tests are good enough?

- Write the truth table for `a or b and c`: 8 cases, the only way to prove precedence.
- Boundary values for each operator (equal, one cent either side).
- Inputs that break naive designs: values with "and", "(", ":", `\"`.
- Mutation thinking: for each trap in this dossier, which of my tests fails?

### What breaks with deeply nested parentheses?

- Recursive descent uses the Python stack: about 1,000 levels hits `RecursionError`.
- Cap nesting depth in the parser (for example 50) and report it as a rule error with the line.

### What would you log when a transaction is blocked?

- Transaction id, rule line, the rule text and the rule-set version, so an analyst can explain the decision.
- Not the card number or other sensitive fields.
- A counter per rule: rules that never fire, and rules that fire on a large share of traffic, both deserve a look.
