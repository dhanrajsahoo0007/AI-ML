# Transaction screening: rule engine

## Context

Ledgerline processes card payments for small merchants. Before a payment is authorised, the risk team screens it
against a list of rules they write by hand in a text file, `data/rules.txt`. Each line is one rule:

```
block:  country == "ZZ"
review: merchant == "Orbit Tickets"
allow:  card_brand == "kestrel"
```

- The word before the colon is the **action**: `block`, `review` or `allow`.
- After the colon is the **condition**.
- Rules are checked **in file order**. The **first** rule whose condition matches decides the transaction.
- If **no** rule matches, the transaction is **allowed**.
- Blank lines and lines starting with `#` are ignored.

This repo already has the transaction model, the file loaders, the decision type, the engine loop and a small CLI.
The condition language is not written yet: `screening/lexer.py` and `screening/parser.py` are stubs, and
`screening/conditions.py` has only the base class. Read the code before you change it.

## The task, in four parts

Do the parts in order. Each part must keep the earlier parts working.

1. **Equality.** A condition is `field == "value"` on a string field. First match wins; default allow.
2. **AND / OR.** One condition may combine comparisons with `and` and `or`. `and` binds tighter than `or`, as in
   most programming languages: `a or b and c` means `a or (b and c)`.
3. **Parentheses.** Conditions may use parentheses to group, nested to any depth.
4. **Amounts and errors.**
   - The `amount` field supports `==`, `!=`, `<`, `<=`, `>`, `>=` against a number such as `5000` or `120.50`.
     `!=` works on string fields too.
   - Amounts are money: compare them exactly.
   - A field may appear on either side of the operator (`5000 <= amount`), and a field may be compared with
     another field (`country != issuer_country`).
   - A broken rules file must not crash the program. Report the problem with its line number in the file.

Fields on a transaction (see `screening/models.py`): `txn_id`, `merchant`, `amount`, `currency`, `country`,
`issuer_country`, `channel`, `card_brand`, `mcc`. Only `amount` is a number; the rest are strings.

## Running it

From this folder (Python 3.10 or newer, standard library only):

```
python3 -m unittest discover -s tests -t .
python3 -m screening data/rules.txt data/transactions.csv
```

The tests in `tests/` are the ones we wrote for you. They are thin for parts 2 to 4 on purpose: write your own
tests as you go, and be ready to say what each one proves.

`checks/` is the grader suite. Run it only when you are done, the way a reviewer would:

```
python3 -m unittest discover -s checks -t .
```

## Rules of the round

- 60 minutes.
- You may use any AI assistant you like. You must be able to explain every line you submit, and why it is
  shaped the way it is.
- Keep the public names the tests use: `screening.parser.parse`, `screening.lexer.tokenize`,
  `screening.engine.RuleEngine`, `screening.errors.RuleSyntaxError`.
- Talk through your plan before you write code. Ask questions if the brief is unclear.

## Answers to the questions you should ask

In a live round you would ask the interviewer. Write your own questions down first, then read this list. The
grader suite assumes these answers.

| Question | Answer |
| --- | --- |
| Are comparisons case-sensitive? | Values are: `"nz"` is not `"NZ"`. The keywords `and` and `or` and the action words are not: `AND`, `Or` and `BLOCK` are fine. |
| Can a quoted value contain a quote? | Yes, escaped with a backslash: `"The \"Best\" Deli"`. A backslash itself is written `\\`. |
| Can a value contain the words `and` or `or`, a colon, or brackets? | Yes. Anything inside the quotes is part of the value. |
| Can a rule compare two fields? Two constants? | Two fields: yes, if they have the same type. Two constants: no, that is an error. |
| What should happen to a rule that cannot be read? | Refuse the whole file and report the line. Skipping a broken `block` rule would let fraud through without anyone noticing. |
| What about an unknown field, or text compared with a number? | Both are errors when the rules load, not when the first transaction arrives. |
| Can amounts be negative? How many decimals? | Never negative. Any number of decimals; compare exactly. |
| Is `not` in scope? | No. |
| How big do the files get? | Hundreds of rules and tens of thousands of transactions in one batch. |
