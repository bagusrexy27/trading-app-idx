import json
import math
import unittest
from datetime import date

import numpy as np
import pandas as pd

from porto import sim
from porto.rules import BUY_COST, DIV_NET, SELL_COST
from porto.sim import Position, State


def frame(bars):
    """bars: {date: (open, high, low, close)} -> OHLCV frame indexed by date string."""
    rows = [{"date": d, "open": o, "high": h, "low": lo, "close": c, "volume": 1e6}
            for d, (o, h, lo, c) in bars.items()]
    return pd.DataFrame(rows).set_index("date").sort_index().astype(float)


def flat(days, px):
    return frame({d: (px, px * 1.05, px * 0.95, px) for d in days})


D1, D2, D3, D4, D5 = "2024-01-02", "2024-01-03", "2024-01-04", "2024-01-05", "2024-01-08"


class TestRebalance(unittest.TestCase):
    def test_buy_cost_and_weights(self):
        syms = ["A", "B", "C", "D", "E"]
        prices = {s: flat([D1], 10.0) for s in syms}
        st = State(cash=100.0, pos={}, pending_sell=set())
        orders = sim.rebalance(st, syms, prices, D1)
        self.assertEqual([o["sym"] for o in orders], syms)
        for s in syms:
            self.assertAlmostEqual(st.pos[s].shares * 10.0, 20 / (1 + BUY_COST), places=9)
            self.assertEqual(st.pos[s].entry, 10.0)
        self.assertAlmostEqual(st.costs, 0.15, places=2)
        self.assertAlmostEqual(st.costs, 100 * BUY_COST / (1 + BUY_COST), places=9)
        self.assertAlmostEqual(st.cash, 0.0, places=9)

    def test_buffer_keeps_rank_7(self):
        ranking = [f"S{i}" for i in range(1, 13)]
        ranking[6], ranking[10] = "X", "Y"  # X rank 7, Y rank 11
        prices = {s: flat([D1], 10.0) for s in ranking}
        st = State(cash=0.0, pos={"X": Position(1.0, 10.0), "Y": Position(1.0, 10.0)}, pending_sell=set())
        orders = sim.rebalance(st, ranking, prices, D1, n=2)
        self.assertIn("X", st.pos)
        self.assertEqual(st.pos["X"].shares, 1.0)
        self.assertNotIn("Y", st.pos)
        self.assertEqual(orders[0], {"date": D1, "sym": "Y", "side": "sell", "shares": 1.0, "price": 10.0})
        # one free slot: value 9.975 cash + 10 kept = 19.975, slot 9.9875 > cash 9.975 -> spend all cash
        self.assertEqual(orders[1]["sym"], "S1")
        spend = 10.0 * (1 - SELL_COST)
        self.assertAlmostEqual(st.costs, 10.0 * SELL_COST + spend * BUY_COST / (1 + BUY_COST), places=9)
        self.assertAlmostEqual(st.cash, 0.0, places=9)

    def test_missing_exec_bar_skips_to_next(self):
        ranking = ["A", "B", "C", "D", "E", "F", "G"]
        prices = {s: flat([D1], 10.0) for s in ranking}
        prices["A"] = flat([D2], 10.0)  # no bar on the exec day
        st = State(cash=100.0, pos={}, pending_sell=set())
        sim.rebalance(st, ranking, prices, D1)
        self.assertEqual(set(st.pos), {"B", "C", "D", "E", "F"})

    def test_ara_locked_buy_skips_to_next(self):
        ranking = ["A", "B", "C", "D", "E", "F"]
        prices = {s: flat([D1, D2], 10.0) for s in ranking}
        prices["A"] = frame({D1: (10, 10.5, 9.5, 10), D2: (12, 12, 12, 12)})  # locked up (ARA)
        st = State(cash=100.0, pos={}, pending_sell=set())
        sim.rebalance(st, ranking, prices, D2)
        self.assertEqual(set(st.pos), {"B", "C", "D", "E", "F"})
        r = sim.benchmark(prices, {}, {D1: ["A", "B"]}, [D1, D2])
        self.assertEqual({o["sym"] for o in r["orders"]}, {"B"})

    def test_rebalance_sell_locked_goes_pending(self):
        ranking = [f"S{i}" for i in range(1, 12)]
        prices = {s: flat([D1, D2], 10.0) for s in ranking}
        prices["Y"] = frame({D1: (10, 10, 9, 9), D2: (8, 8, 8, 8), D3: (7, 7.5, 6.5, 7)})
        st = State(cash=0.0, pos={"Y": Position(1.0, 10.0)}, pending_sell=set())
        orders = sim.rebalance(st, ranking, prices, D2, n=1)
        self.assertEqual(orders, [])
        self.assertIn("Y", st.pos)
        self.assertEqual(st.pending_sell, {"Y"})
        sim.daily(st, prices, {}, D3)
        self.assertNotIn("Y", st.pos)
        self.assertAlmostEqual(st.cash, 7 * (1 - SELL_COST), places=9)


class TestDaily(unittest.TestCase):
    def test_stop_close_then_next_open(self):
        prices = {"S": frame({D1: (100, 101, 87, 87.4), D2: (85, 90, 84, 88)})}
        st = State(cash=0.0, pos={"S": Position(1.0, 100.0)}, pending_sell=set())
        sim.daily(st, prices, {}, D1)
        self.assertIn("S", st.pos)  # not sold at the day-1 close
        self.assertEqual(st.pending_sell, {"S"})
        orders = []
        sim.daily(st, prices, {}, D2, orders=orders)
        self.assertNotIn("S", st.pos)
        self.assertEqual(st.pending_sell, set())
        self.assertAlmostEqual(st.cash, 85 * (1 - SELL_COST), places=9)
        self.assertEqual(orders, [{"date": D2, "sym": "S", "side": "sell", "shares": 1.0, "price": 85.0}])

        prices = {"S": frame({D1: (100, 101, 87, 87.6), D2: (85, 90, 84, 88)})}
        st = State(cash=0.0, pos={"S": Position(1.0, 100.0)}, pending_sell=set())
        sim.daily(st, prices, {}, D1)
        self.assertEqual(st.pending_sell, set())

    def test_stop_none_disables(self):
        prices = {"S": frame({D1: (100, 101, 50, 50)})}
        st = State(cash=0.0, pos={"S": Position(1.0, 100.0)}, pending_sell=set())
        sim.daily(st, prices, {}, D1, stop=None)
        self.assertEqual(st.pending_sell, set())

    def test_stop_arb_locked_retries(self):
        prices = {"S": frame({D1: (100, 101, 87, 87.4), D2: (80, 80, 80, 80), D3: (78, 79, 70, 72)})}
        st = State(cash=0.0, pos={"S": Position(1.0, 100.0)}, pending_sell=set())
        sim.daily(st, prices, {}, D1)
        sim.daily(st, prices, {}, D2)
        self.assertIn("S", st.pos)
        self.assertEqual(st.cash, 0.0)
        sim.daily(st, prices, {}, D3)
        self.assertNotIn("S", st.pos)
        self.assertAlmostEqual(st.cash, 78 * (1 - SELL_COST), places=9)

    def test_flat_up_day_not_locked(self):
        # high == low but close above the previous close (ARA): not an ARB lock, sell goes through
        prices = {"S": frame({D1: (100, 101, 87, 87.4), D2: (90, 90, 90, 90)})}
        st = State(cash=0.0, pos={"S": Position(1.0, 100.0)}, pending_sell=set())
        sim.daily(st, prices, {}, D1)
        sim.daily(st, prices, {}, D2)
        self.assertNotIn("S", st.pos)
        self.assertAlmostEqual(st.cash, 90 * (1 - SELL_COST), places=9)

    def test_no_bar_no_stop_no_sale(self):
        prices = {"S": frame({D1: (100, 101, 87, 87.4), D3: (86, 88, 85, 86)})}
        st = State(cash=0.0, pos={"S": Position(1.0, 100.0)}, pending_sell=set())
        sim.daily(st, prices, {}, D1)
        sim.daily(st, prices, {}, D2)  # no bar: stays pending
        self.assertIn("S", st.pos)
        self.assertEqual(sim.value(st, prices, D2), 87.4)
        sim.daily(st, prices, {}, D3)
        self.assertAlmostEqual(st.cash, 86 * (1 - SELL_COST), places=9)

    def test_dividend_net_and_only_when_held(self):
        prices = {"S": flat([D1, D2, D3], 100.0)}
        st = State(cash=0.0, pos={"S": Position(10.0, 100.0)}, pending_sell=set())
        sim.daily(st, prices, {"S": [{"date": D1, "value": 5.0}]}, D1)
        self.assertAlmostEqual(st.cash, 10 * 5 * DIV_NET, places=9)

        prices = {"S": frame({D1: (100, 101, 80, 85), D2: (84, 86, 83, 85), D3: (85, 86, 84, 85)})}
        divs = {"S": [{"date": D3, "value": 5.0}]}
        st = State(cash=0.0, pos={"S": Position(10.0, 100.0)}, pending_sell=set())
        for d in (D1, D2, D3):  # stop marked D1, sold D2 open, ex date D3
            sim.daily(st, prices, divs, d)
        self.assertNotIn("S", st.pos)
        self.assertAlmostEqual(st.cash, 10 * 84 * (1 - SELL_COST), places=9)

    def test_dividend_sold_on_ex_date_still_credited(self):
        # held at the previous close -> entitled, even though sold at the ex-date open
        prices = {"S": frame({D1: (100, 101, 80, 85), D2: (84, 86, 83, 85)})}
        divs = {"S": [{"date": D2, "value": 5.0}]}
        st = State(cash=0.0, pos={"S": Position(10.0, 100.0)}, pending_sell=set())
        sim.daily(st, prices, divs, D1)  # stop marked
        sim.daily(st, prices, divs, D2)  # ex date: dividend, then sold at the open
        self.assertNotIn("S", st.pos)
        self.assertAlmostEqual(st.cash, 10 * 84 * (1 - SELL_COST) + 10 * 5 * DIV_NET, places=9)

        # same via a rebalance sell on the exec day
        prices = {"A": flat([D1, D2, D3], 10.0), "B": flat([D1, D2, D3], 10.0)}
        r = sim.run(prices, {"A": [{"date": D3, "value": 1.0}]}, {D1: ["A"], D2: ["B"]}, [D1, D2, D3], n=1)
        a_shares = 100 / (10 * (1 + BUY_COST))
        cash = a_shares * 10 * (1 - SELL_COST) + a_shares * 1.0 * DIV_NET
        b_shares = cash / (10 * (1 + BUY_COST))
        self.assertAlmostEqual(r["curve"][D3], b_shares * 10, places=9)

    def test_dividend_bought_on_ex_date_not_credited(self):
        prices = {"A": flat([D1, D2], 10.0)}
        r = sim.run(prices, {"A": [{"date": D2, "value": 1.0}]}, {D1: ["A"]}, [D1, D2], n=1)
        self.assertAlmostEqual(r["curve"][D2], 100 / (1 + BUY_COST), places=9)

        # benchmark: bought at the ex-date open -> no dividend; held from before -> dividend
        b = sim.benchmark(prices, {"A": [{"date": D2, "value": 1.0}]}, {D1: ["A"]}, [D1, D2])
        self.assertAlmostEqual(b["curve"][D2], 100.0, places=9)
        prices = {"A": flat([D1, D2, D3], 10.0)}
        b = sim.benchmark(prices, {"A": [{"date": D3, "value": 1.0}]}, {D1: ["A"], D2: ["A"]}, [D1, D2, D3])
        self.assertAlmostEqual(b["curve"][D3], 100.0 + 10 * 1.0 * DIV_NET, places=9)

    def test_cash_waits_after_stop(self):
        syms = ["A", "B", "C", "D", "E"]
        prices = {s: flat([D1, D2, D3, D4], 10.0) for s in syms}
        prices["A"] = frame({D1: (10, 10.5, 8, 8.5), D2: (8, 9, 7.5, 8.2), D3: (8.2, 9, 8, 8.8),
                             D4: (9, 9.5, 8.8, 9)})
        pos = {s: Position(2.0, 10.0) for s in syms}
        st = State(cash=0.0, pos=pos, pending_sell=set())
        sim.daily(st, prices, {}, D1)
        sim.daily(st, prices, {}, D2)
        proceeds = 2 * 8 * (1 - SELL_COST)
        self.assertAlmostEqual(st.cash, proceeds, places=9)
        sim.daily(st, prices, {}, D3)
        self.assertAlmostEqual(st.cash, proceeds, places=9)
        self.assertEqual(len(st.pos), 4)
        sim.rebalance(st, syms, prices, D4)  # A ranked again -> re-bought with the waiting cash
        self.assertIn("A", st.pos)
        self.assertEqual(st.pos["A"].entry, 9.0)
        self.assertAlmostEqual(st.cash, 0.0, places=9)

    def test_state_json_roundtrip(self):
        st = State(cash=1.5, pos={"A": Position(2.0, 10.0)}, pending_sell={"A"}, costs=0.1)
        back = State.from_dict(json.loads(json.dumps(st.to_dict())))
        self.assertEqual(back, st)


class TestRun(unittest.TestCase):
    S1, E1, X, S2, E2, Y = "2024-01-02", "2024-01-03", "2024-02-01", "2024-04-01", "2024-04-02", "2025-01-02"

    def test_quarters_and_total(self):
        days = [self.S1, self.E1, self.X, self.S2, self.E2, self.Y]
        closes = [10, 11, 12, 12, 13, 11]
        opens = [10, 10, 11, 12, 12, 13]
        prices = {"A": frame({d: (o, max(o, c) + 1, min(o, c) - 1, c) for d, o, c in zip(days, opens, closes)})}
        r = sim.run(prices, {}, {self.S1: ["A"], self.S2: ["A"]}, days, n=1)
        shares = 100 / (10 * (1 + BUY_COST))
        self.assertAlmostEqual(r["curve"][self.S1], 100.0)
        self.assertAlmostEqual(r["curve"][self.E2], shares * 13, places=9)
        self.assertAlmostEqual(r["quarters"][self.S1], shares * 12 / 100 - 1, places=9)
        self.assertAlmostEqual(r["quarters"][self.S2], 11 / 12 - 1, places=9)
        self.assertAlmostEqual(r["total"], shares * 11 / 100 - 1, places=9)
        self.assertAlmostEqual(r["max_dd"], 1 - 11 / 13, places=9)
        yrs = (date.fromisoformat(self.Y) - date.fromisoformat(self.S1)).days / 365.25
        self.assertAlmostEqual(r["cagr"], (shares * 11 / 100) ** (1 / yrs) - 1, places=9)
        self.assertEqual(len(r["orders"]), 1)  # kept at the second rebalance, no trades
        self.assertAlmostEqual(r["costs"], 100 * BUY_COST / (1 + BUY_COST), places=9)
        mean = sum(r["curve"].values()) / len(days)
        self.assertAlmostEqual(r["turnover"], shares * 10 / mean, places=9)

    def test_exec_day_pending_sell_once_then_rebuy(self):
        days = [D1, D2, D3, D4]
        prices = {"A": frame({D1: (10, 10.5, 9.5, 10), D2: (10, 10.5, 8, 8.5), D3: (8, 9, 7.9, 8.5),
                              D4: (8.5, 9, 8, 8.5)})}
        r = sim.run(prices, {}, {D1: ["A"], D2: ["A"]}, days, n=1)
        sides = [(o["date"], o["side"]) for o in r["orders"]]
        # buy D2 open, stop at D2 close, exec day D3: pending sell once at the open, then re-bought
        self.assertEqual(sides, [(D2, "buy"), (D3, "sell"), (D3, "buy")])


    def test_run_equals_manual_chain(self):
        # stop at D2 close, exec day D3 carries a pending sell, a re-ranking and ex dates for
        # a sold-at-open stock (A) and a bought-at-open stock (C)
        days = [D1, D2, D3, D4, D5]
        prices = {"A": frame({D1: (10, 10.5, 9.5, 10), D2: (10, 10.5, 8, 8.5), D3: (8, 9, 7.9, 8.5),
                              D4: (8.5, 9, 8, 8.6), D5: (8.6, 9, 8.4, 8.8)}),
                  "B": flat(days, 20.0),
                  "C": frame({D1: (5, 5, 5, 5), D2: (5, 5.2, 4.9, 5), D3: (5, 5.5, 4.3, 4.3),
                              D4: (4.2, 4.5, 4.1, 4.4), D5: (4.4, 4.6, 4.3, 4.5)})}
        divs = {"A": [{"date": D3, "value": 0.5}], "C": [{"date": D3, "value": 0.2}],
                "B": [{"date": D4, "value": 1.0}]}
        rankings = {D1: ["A", "B"], D2: ["C", "B"]}
        r = sim.run(prices, divs, rankings, days, n=2)

        st, orders, curve = State(cash=100.0), [], {}
        execs = {D2: D1, D3: D2}
        for d in days:
            if d in execs:
                sim.exec_day(st, rankings[execs[d]], prices, divs, d, n=2, orders=orders)
            else:
                sim.daily(st, prices, divs, d, orders=orders)
            curve[d] = sim.value(st, prices, d)
        self.assertEqual(r["curve"], curve)
        self.assertEqual(r["orders"], orders)
        self.assertEqual(r["costs"], st.costs)
        # sanity: A sold at the D3 open still got its dividend, C bought at the D3 open did not,
        # and C bought at the D3 open is stopped at the D3 close (4.3 <= 5 x 0.875)
        self.assertEqual([(o["date"], o["sym"], o["side"]) for o in orders],
                         [(D2, "A", "buy"), (D2, "B", "buy"), (D3, "A", "sell"), (D3, "C", "buy"),
                          (D4, "C", "sell")])


class TestBenchmark(unittest.TestCase):
    def test_benchmark_equal_weight_no_cost(self):
        s1, e1, x = D1, D2, D3
        prices = {"A": frame({s1: (10, 10, 10, 10), e1: (10, 11, 9, 11), x: (11, 12, 11, 12)}),
                  "B": frame({s1: (20, 20, 20, 20), e1: (20, 21, 18, 18), x: (18, 18, 18, 18)}),
                  "C": frame({s1: (5, 5, 5, 5), x: (5, 5, 5, 5)})}  # no bar on the exec day
        divs = {"A": [{"date": x, "value": 1.0}]}
        r = sim.benchmark(prices, divs, {s1: ["A", "B", "C"]}, [s1, e1, x])
        self.assertEqual(r["costs"], 0.0)
        self.assertEqual({o["sym"]: o["shares"] for o in r["orders"]}, {"A": 5.0, "B": 2.5})
        self.assertAlmostEqual(r["curve"][e1], 5 * 11 + 2.5 * 18, places=9)
        self.assertAlmostEqual(r["curve"][x], 5 * 12 + 2.5 * 18 + 5 * 1.0 * DIV_NET, places=9)
        self.assertAlmostEqual(r["total"], 0.095, places=9)


class TestRandom(unittest.TestCase):
    def test_random_paths_reproducible(self):
        days = [f"2024-01-{i:02d}" for i in range(2, 22)]
        syms = [f"S{i}" for i in range(8)]
        prices = {s: frame({d: (10 + k * i * 0.1, 11 + k * i * 0.1, 9 + k * i * 0.1, 10 + k * (i + 1) * 0.1)
                            for k, d in enumerate(days)}) for i, s in enumerate(syms)}
        eligible = {days[0]: syms, days[10]: syms}
        a = sim.random_paths(prices, {}, eligible, days, n_paths=20, seed=1)
        b = sim.random_paths(prices, {}, eligible, days, n_paths=20, seed=1)
        c = sim.random_paths(prices, {}, eligible, days, n_paths=20, seed=2)
        self.assertEqual(a.shape, (20,))
        self.assertTrue(np.array_equal(a, b))
        self.assertFalse(np.array_equal(a, c))
        self.assertTrue(all(math.isfinite(v) for v in a))


class TestPassthrough(unittest.TestCase):
    def setUp(self):
        self.days = [f"2024-01-{i:02d}" for i in range(2, 22)]
        self.syms = [f"S{i}" for i in range(8)]
        self.prices = {s: flat(self.days, 10.0) for s in self.syms}

    def test_run_n_and_buffer(self):
        rk = {self.days[0]: self.syms}
        r2 = sim.run(self.prices, {}, rk, self.days, n=2)
        self.assertEqual(len([o for o in r2["orders"] if o["side"] == "buy"]), 2)
        r3 = sim.run(self.prices, {}, rk, self.days, n=3)
        self.assertEqual(len([o for o in r3["orders"] if o["side"] == "buy"]), 3)

    def test_run_buffer_default_is_2n(self):
        # second signal: holdings S0,S1 fall to rank 3,4 -> kept with buffer 4 (=2n), sold with buffer 2
        rk = {self.days[0]: ["S0", "S1", "S2", "S3"], self.days[10]: ["S2", "S3", "S0", "S1"]}
        keep = sim.run(self.prices, {}, rk, self.days, n=2)
        self.assertEqual([o for o in keep["orders"] if o["side"] == "sell"], [])
        sold = sim.run(self.prices, {}, rk, self.days, n=2, buffer=2)
        self.assertEqual(len([o for o in sold["orders"] if o["side"] == "sell"]), 2)

    def test_run_stop_none(self):
        bars = {d: (10, 10.5, 9.5, 10) for d in self.days}
        bars[self.days[3]] = (10, 10, 8, 8)
        bars[self.days[4]] = (8, 8.2, 7.8, 8)
        prices = {s: frame(bars) for s in self.syms}
        rk = {self.days[0]: self.syms}
        with_stop = sim.run(prices, {}, rk, self.days)
        no_stop = sim.run(prices, {}, rk, self.days, stop=None)
        self.assertTrue(any(o["side"] == "sell" for o in with_stop["orders"]))
        self.assertFalse(any(o["side"] == "sell" for o in no_stop["orders"]))

    def test_random_paths_n_stop_and_sorted(self):
        eligible = {self.days[0]: self.syms, self.days[10]: self.syms}
        prices = {s: frame({d: (10 + k * i * 0.1, 11 + k * i * 0.1, 9 + k * i * 0.1, 10 + k * (i + 1) * 0.1)
                            for k, d in enumerate(self.days)}) for i, s in enumerate(self.syms)}
        a = sim.random_paths(prices, {}, eligible, self.days, n_paths=20, seed=1)
        b = sim.random_paths(prices, {}, eligible, self.days, n_paths=20, seed=1, n=2, buffer=4, stop=None)
        self.assertFalse(np.array_equal(a, b))
        sets = {d: set(v) for d, v in eligible.items()}
        c = sim.random_paths(prices, {}, sets, self.days, n_paths=20, seed=1, n=2, buffer=4, stop=None)
        self.assertTrue(np.array_equal(b, c))
        d_ = sim.random_paths(prices, {}, eligible, self.days, n_paths=20, seed=1, n=2, stop=None)
        self.assertTrue(np.array_equal(b, d_))  # buffer None -> 2n


if __name__ == "__main__":
    unittest.main()
