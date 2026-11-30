# Tidewell Supply: match bank payments to invoices

## Context

Tidewell Supply sells cups, lids and napkins to cafés and bakeries on 14-day or 30-day terms. Customers pay by
bank transfer. Each customer pays into its own virtual account, so the bank file tells us who paid. It does not
tell us what they paid for.

Every morning finance takes the bank file and matches each payment to the invoices it pays. They do it by hand in a
spreadsheet and it takes two hours. They want a program to do it.

This repo already has the models, a loader for each input file, the money helpers, the memo parser and the report
writer. The matcher is partly written: a payment whose memo names one invoice and pays exactly what it owes is
applied. Nothing else works yet. Read the code before you change it.

## The task, in four parts

Do the parts in order. Each part must keep the earlier parts working.

1. **Invoice id in the memo.** Many customers write the invoice id in the payment memo. Match the payment to that
   invoice. Decide what happens when the id is not one of ours, when the invoice is already paid, and when the
   amount is not what the invoice says.
2. **Same amount.** Many customers write nothing useful in the memo. If the memo has no invoice id, match the
   payment to an open invoice of the same customer with exactly the same amount. If several invoices fit, take the
   one due first.
3. **Tolerance.** Banks take fees on the way, and some customers round. Finance sets a tolerance for each run, for
   example 5.00. A payment with no invoice id matches an open invoice of the same customer when the two amounts
   differ by no more than the tolerance, earliest due date first. An exact match must always win over a tolerance
   match.
4. **Several invoices, and what is left over.** One transfer may pay several invoices: the memo names them all,
   and the money may run out part way through the last one. Finance also needs an unmatched report: every payment
   with money we could not apply, and every invoice still open after the run.

## Running it

From this folder (Python 3.10 or newer, standard library only):

```
python3 -m unittest discover -s tests -t .
python3 -m armatch data/invoices.csv data/payments.jsonl --tolerance 5.00
```

The second command prints the matches, then the unmatched report, and a short summary on stderr. It needs all
four parts.

The tests in `tests/` are the ones we wrote for you. They are thin on purpose: write your own tests as you go, and
be ready to say what each one proves.

`checks/` is the grader suite. Run it only when you are done, the way a reviewer would:

```
python3 -m unittest discover -s checks -t .
```

## Rules of the round

- 60 minutes.
- You may use any AI assistant you like. You must be able to explain every line you submit, and why it is shaped
  the way it is.
- Keep the public names listed below.
- Talk through your plan before you write code. Ask questions if the brief is unclear.

## Layout

| File | What it is |
| --- | --- |
| `armatch/money.py` | Parsing and printing amounts. Done. |
| `armatch/models.py` | `Invoice`, `Payment`, `Allocation`, `PaymentOutcome`, `MatchResult`, rule and reason names. Done. |
| `armatch/memo.py` | Finds invoice ids in a payment memo. Done. |
| `armatch/loader.py` | Reads the invoice file (CSV, from billing) and the bank file (JSON lines, from the bank). Done. |
| `armatch/matcher.py` | `Matcher`. Part 1 is partly written; the rest is yours. |
| `armatch/report.py` | The matches report and the summary are done. The unmatched report is part 4. |
| `armatch/cli.py` | `python3 -m armatch <invoices> <payments> [--tolerance 5.00] [--out-dir DIR]`. Done. |
| `data/invoices.csv` | Open and recently paid invoices, in the order billing issued them. |
| `data/payments.jsonl` | One week of payments, in the order the bank received them. |
| `tests/` | The tests we wrote for you |
| `checks/` | The grader suite. Run it only at the end |

## Interface the grader relies on

`checks/` tests behaviour through these names only. Keep each one's name and meaning:

- `armatch.models`:
  - `Invoice(invoice_id, customer_id, issued, due, amount, balance)` and
    `Payment(payment_id, customer_id, received, amount, memo)`, built with these keyword arguments. Dates are
    `datetime.date`, amounts `Decimal`. An invoice's `balance` is what it still owed when billing exported the file.
  - `Allocation` with `payment_id`, `invoice_id`, `rule` and `amount` (the money applied, always more than
    0.00).
  - `PaymentOutcome` with `payment`, `allocations` (in the order applied), `unapplied` (a `Decimal`) and `reason`
    (`None` when any money was applied).
  - `MatchResult` with `outcomes` (one per payment, in bank-file order), `invoices` (in invoice-file order),
    `balances` (invoice id to what it still owes after the run, for every invoice) and `outcome(payment_id)`.
- Rule names: `memo`, `exact`, `tolerance`. Reasons: `unknown_invoice`, `customer_mismatch`, `already_paid`,
  `no_match`.
- `armatch.matcher.Matcher(invoices, tolerance=Decimal("0.00"))` with `match(payments) -> MatchResult`. The checks
  call `match` once per `Matcher`.
- `armatch.memo.find_invoice_ids(memo) -> list[str]`: the ids in the order the memo names them, each once.
- `armatch.loader`: `read_invoices(lines)`, `read_payments(lines)` (any iterable of text lines),
  `load_invoices(path)`, `load_payments(path)`, and `DataError`, which has the 1-based file line in `.line`. A row
  that cannot be read, and an invoice id or payment id seen twice, raise `DataError`. The bank writes amounts as
  JSON numbers; older exports wrote them as quoted text, and those still load.
- `armatch.report.write_matches(result, out)`: the header `payment_id,invoice_id,rule,applied`, then one row per
  allocation, payments in bank-file order, each payment's allocations in the order applied.
- `armatch.report.write_unmatched(result, out)`: the header `kind,id,customer_id,date,amount,reason`, then:
  - a `payment` row for every payment with money left unapplied, in bank-file order. `date` is the day received,
    `amount` is what is unapplied, `reason` is the payment's reason, or `unapplied` when part of it was applied;
  - then an `invoice` row for every invoice that still owes money after the run, earliest due first, two due the
    same day in invoice-file order. `date` is the due date, `amount` is what it still owes, `reason` is `open` when
    nothing has been paid on it yet and `part_paid` otherwise.
- Both reports print amounts with two decimals and dates as `YYYY-MM-DD`.
- `armatch.cli.main(argv, out=None, err=None) -> int`: prints the matches report, one blank line, then the
  unmatched report. It returns 0, or 2 for a bad input file, with `line N` in the message on stderr and no
  traceback.
- `armatch/` may import only the standard library and `armatch`.

Everything else is yours to change: every underscore name, how `Matcher` is built inside, the money helpers, and
the order of the code.

## Answers to the questions you should ask

In a live round you would ask the interviewer. Write your own questions down first, then read this table. The
grader suite assumes these answers.

| Question | Answer |
| --- | --- |
| What do invoice ids look like? | Whatever billing issued: see `data/invoices.csv`. Customers write them in many forms; `armatch/memo.py` lists the forms we accept. A bare number without the `INV` prefix is never an id: customers also write their own order numbers. |
| The memo names an invoice we do not have? | Apply nothing. Reason `unknown_invoice`. Do not fall back to matching by amount: a payment whose memo names an invoice is decided by the memo alone. |
| The memo names another customer's invoice? | Apply nothing. Reason `customer_mismatch`. Group companies sometimes pay for each other; finance confirms those by hand. |
| The invoice is already paid? | Apply nothing. Reason `already_paid`. That includes an invoice paid earlier in the same bank file: the customer paid twice. |
| The amount is not what the invoice still owes? | Apply what was paid, up to what the invoice owes. Less: the invoice stays open for the rest. More: the invoice is paid and the extra stays on the payment as unapplied. Nothing is ever written off: every cent of every payment ends up applied or unapplied. |
| Match against the invoice total or what is still owed? | What is still owed now: the file's `balance`, less anything applied earlier in this run. Some invoices in the file are part paid already. |
| Several invoices fit. Which one? | The one due first. Two due the same day: the one that comes first in the invoice file. Tolerance matches too: earliest due, not the closest amount. |
| Is the tolerance inclusive? What is the default? | Inclusive: a difference of exactly the tolerance matches. The default is 0.00, which turns tolerance matching off. |
| Does the tolerance apply when the memo names an invoice? | No. Those follow the memo rule: what was paid is applied. |
| What does a tolerance match apply? | What was paid, as for a memo: a short payment leaves the difference open on the invoice, an over-payment leaves the extra unapplied. Finance writes off small differences by hand. |
| Are payments matched strictly in the order they arrive? | No. Each rule runs over the whole bank file before the next one starts: first every payment whose memo names an invoice, then every exact amount match, then every tolerance match. Within one rule, payments take their turn in bank-file order. So an amount match never takes an invoice that a later payment names in its memo, and a tolerance match never takes an invoice that a later payment matches exactly. |
| Should the tolerance rule find the assignment that matches the most payments? | No. Payments take their turn in bank-file order and each takes the earliest-due invoice in range. Finance must be able to predict and explain every match. |
| A memo names several invoices? | Pay them earliest due first (the order in the memo does not matter), each up to what it owes, until the money runs out; the last one may be paid in part. Money left after all of them is unapplied. If any named invoice is unknown, another customer's or already paid, apply nothing at all; the reason is the one for the first such id in the order the memo names them. |
| What order is the bank file in? | The order the bank received the money. |
