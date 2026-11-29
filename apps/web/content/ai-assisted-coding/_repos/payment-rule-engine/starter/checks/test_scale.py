"""Medium-scale tier: a design that re-parses rules per transaction passes every correctness check and fails here."""
import random
import sys
import time
import unittest
from decimal import Decimal

import screening.lexer
from checks.support import engine, txn

COUNTRIES = ["NZ", "AU", "BR", "IN", "DE", "ZZ"]
CHANNELS = ["online", "in_store", "phone"]
BRANDS = ["kestrel", "paloma", "tern"]
MCCS = ["5411", "5812", "5942", "7995", "4722"]


def make_rules(rng: random.Random, n: int) -> list[str]:
    """Rules shaped like the risk team's: two or three comparisons, some grouped, most rarely matching."""
    rules = []
    for i in range(n):
        merchant = f'merchant == "Store {rng.randint(0, 5000)}"'
        cross = "country != issuer_country"
        amount = f"amount {rng.choice(['>', '>=', '<'])} {rng.randint(1, 9999)}.{rng.randint(0, 99):02d}"
        brand = f'card_brand == "{rng.choice(BRANDS)}"'
        mcc = f'mcc == "{rng.choice(MCCS)}"'
        shape = i % 3
        if shape == 0:
            cond = f"{merchant} and {amount}"
        elif shape == 1:
            cond = f"({brand} or {mcc}) and {merchant}"
        else:
            cond = f"{cross} and {merchant} or {amount} and {merchant}"
        rules.append(f"{rng.choice(['block', 'review', 'allow'])}: {cond}")
    return rules


def make_txns(rng: random.Random, n: int):
    return [
        txn(txn_id=f"t-{i}", merchant=f"Store {rng.randint(0, 5000)}", amount=Decimal(rng.randint(100, 999999)) / 100,
            country=rng.choice(COUNTRIES), issuer_country=rng.choice(COUNTRIES), channel=rng.choice(CHANNELS),
            card_brand=rng.choice(BRANDS), mcc=rng.choice(MCCS))
        for i in range(n)
    ]


class TestScale(unittest.TestCase):
    def test_rules_are_tokenized_once_not_per_transaction(self):
        rng = random.Random(7)
        rules, txns = make_rules(rng, 50), make_txns(rng, 400)
        original = screening.lexer.tokenize
        calls = []

        def counting(text):
            calls.append(text)
            return original(text)

        patched = [m for name, m in list(sys.modules.items())
                   if name.startswith("screening") and getattr(m, "tokenize", None) is original]
        for m in patched:
            m.tokenize = counting
        try:
            eng = engine(*rules)
            eng.screen_all(txns)
        finally:
            for m in patched:
                m.tokenize = original
        self.assertLessEqual(len(calls), len(rules), "rules were tokenized again while screening transactions")

    def test_20k_transactions_against_200_rules_within_budget(self):
        budget_seconds = 8.0
        rng = random.Random(42)
        rules, txns = make_rules(rng, 200), make_txns(rng, 20_000)
        start = time.perf_counter()
        eng = engine(*rules)
        counts = {"block": 0, "review": 0, "allow": 0}
        for i, t in enumerate(txns):
            counts[eng.screen(t).action.value] += 1
            if i % 500 == 0 and time.perf_counter() - start > budget_seconds:
                self.fail(f"over {budget_seconds}s after {i} of {len(txns)} transactions: "
                          "are rules being re-parsed for every transaction?")
        self.assertEqual(sum(counts.values()), len(txns))
        self.assertLessEqual(time.perf_counter() - start, budget_seconds)


if __name__ == "__main__":
    unittest.main()
