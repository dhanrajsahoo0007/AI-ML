# One-shot results: payment-rule-engine

Run by Fable on 2026-11-29. Each model got a copy of `starter/` without `checks/` and without the README's
"Answers to the questions you should ask" table (an interviewer's brief does not carry answers), and one instruction:
complete the task in the README, work only in that folder, ask nothing. The result was then graded with
`tools/verify_repo.py --overlay` against all 63 tests (15 visible, 48 checks).

| Model | Result | Failing checks | What it did well | What it guessed |
| --- | --- | --- | --- | --- |
| Small model (Claude Haiku, `haiku` alias, Nov 2026) | 61 of 63 | `test_escaped_quote_inside_a_value`, `test_keywords_are_case_insensitive` | Found both planted bugs (default action, 0-based line numbers), precedence right, exact decimals, parsed once, wrote its own tests | Keywords lowercase only (`AND` became an unknown field); no escaped quotes |
| Large model (Claude Opus, `opus` alias, Nov 2026) | 63 of 63 | none | Everything the small model did, plus escaped quotes, keywords in any case, a nesting-depth guard, 26 tests of its own | Nothing the checks disagree with |
| Fable, by hand without AI (the cold solve) | 61 of 63 | the same two | | The same two guesses |

Reading: on a brief this well specified, a current model finishes all four parts in one prompt. Neither model made
the mistakes in `traps/` (precedence, splitting on keywords, float amounts, last match wins, re-parsing). Those traps
are documented by candidate reports from rounds with weaker platform models and by the studies cited in
`scenario.json`; the page must present them as things to verify, not as things today's assistants reliably get wrong.
What the one-shot runs did get wrong is what the brief never said. The round is won on the questions you ask, the
tests you can explain and the follow-ups, not on whether the AI can write a parser.
