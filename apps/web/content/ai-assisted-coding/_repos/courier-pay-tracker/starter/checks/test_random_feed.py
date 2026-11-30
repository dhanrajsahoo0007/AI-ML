"""A long seeded feed, checked step by step against an exact model of the README's rules.

The model uses Fraction, so it is exact by construction, and it is written from the README alone. Every
figure the tracker returns must match the model's figure rounded half up to the cent.
"""
import random
import unittest
from datetime import timedelta
from fractions import Fraction

from checks.support import at, tracker

RATES = ["18.45", "19.90", "21.30", "17.85", "22.15", "16.95"]
COURIERS = ["amara", "bodhi", "cleo", "dario", "esi"]
START = at("00:00")  # Friday 27 March 2026, UTC
THREE_HOURS = 3 * 3600


def cents(x: Fraction) -> str:
    c = x * 100
    whole = c.numerator // c.denominator
    if c - whole >= Fraction(1, 2):
        whole += 1
    return f"{whole // 100}.{whole % 100:02d}"


class Model:
    def __init__(self):
        self.rates = {}  # courier -> list of (effective or None, call number, rate)
        self.seen, self.charges, self.unpaid, self.calls = set(), [], {}, 0

    def add_courier(self, c, rate):
        self.rates[c] = [(None, 0, Fraction(rate))]

    def set_rate(self, c, rate, effective):
        self.calls += 1
        self.rates[c].append((effective, self.calls, Fraction(rate)))

    def rate_at(self, c, when):
        live = [r for r in self.rates[c] if r[0] is None or r[0] <= when]
        return max(live, key=lambda r: (r[0] is not None, r[0] or when, r[1]))[2]

    def record(self, d, c, start, end):
        if d in self.seen:
            return False
        self.seen.add(d)
        seconds = int((end - start).total_seconds())
        if seconds <= THREE_HOURS:
            charge = (d, c, end, self.rate_at(c, start) * seconds / 3600)
            self.charges.append(charge)
            self.unpaid[d] = charge
        return True

    def pay(self, up_to):
        due = [ch for ch in self.unpaid.values() if ch[2] <= up_to]
        for ch in due:
            del self.unpaid[ch[0]]
        return cents(sum((ch[3] for ch in due), Fraction(0)))

    def total(self, c=None):
        return cents(sum((ch[3] for ch in self.charges if c in (None, ch[1])), Fraction(0)))

    def owed(self, c=None):
        return cents(sum((ch[3] for ch in self.unpaid.values() if c in (None, ch[1])), Fraction(0)))


class TestAgainstExactModel(unittest.TestCase):
    def test_seeded_feed_of_1500_steps(self):
        rng = random.Random(20261130)
        model, t = Model(), tracker()
        for c in COURIERS:
            rate = rng.choice(RATES)
            model.add_courier(c, rate)
            t.add_courier(c, rate)
        ids, last_payout, stats = [], START, dict(repeats=0, long=0, backdated=0, runs=0)
        for step in range(1500):
            roll = rng.random()
            where = f"step {step}"
            if roll < 0.75:
                if ids and rng.random() < 0.1:
                    d = rng.choice(ids)
                    stats["repeats"] += 1
                else:
                    d = f"LK-{step}"
                    ids.append(d)
                c = rng.choice(COURIERS)
                start = START + timedelta(minutes=rng.randrange(3 * 24 * 60))
                if rng.random() < 0.5:
                    seconds = 15 * 60 * rng.randint(0, 14)  # quarter hours, up to 3.5 hours
                else:
                    seconds = rng.choice([THREE_HOURS, THREE_HOURS + 1, rng.randrange(4 * 3600)])
                stats["long"] += seconds > THREE_HOURS
                end = start + timedelta(seconds=seconds)
                self.assertIs(t.record_delivery(d, c, start, end), model.record(d, c, start, end), where)
            elif roll < 0.85:
                c = rng.choice(COURIERS)
                rate = f"{rng.randint(1500, 2600) / 100:.2f}"
                effective = START + timedelta(minutes=15 * rng.randrange(3 * 24 * 4))
                stats["backdated"] += any(ch[1] == c and effective <= ch[2] for ch in model.charges)
                model.set_rate(c, rate, effective)
                t.set_rate(c, rate, effective)
            elif roll < 0.92:
                last_payout += timedelta(minutes=rng.randrange(10, 90))
                stats["runs"] += 1
                self.assertEqual(str(t.pay_up_to(last_payout)), model.pay(last_payout), where)
            else:
                c = rng.choice([None] + COURIERS)
                self.assertEqual(str(t.total_cost(c)), model.total(c), f"{where}: total_cost({c})")
                self.assertEqual(str(t.unpaid_cost(c)), model.owed(c), f"{where}: unpaid_cost({c})")
        for c in [None] + COURIERS:
            self.assertEqual(str(t.total_cost(c)), model.total(c), f"end: total_cost({c})")
            self.assertEqual(str(t.unpaid_cost(c)), model.owed(c), f"end: unpaid_cost({c})")
        # The feed must exercise every rule, or this check proves nothing.
        self.assertTrue(all(v >= 20 for v in stats.values()), stats)


if __name__ == "__main__":
    unittest.main()
