import json
import unittest

import numpy as np
import pandas as pd

from porto import backtest


class TestGate(unittest.TestCase):
    def test_all_four_combinations(self):
        self.assertEqual(backtest.gate(-0.1, 0.0, 90.0, 100.0), "GAGAL")   # worse than market and random
        self.assertEqual(backtest.gate(-0.1, 0.0, 110.0, 100.0), "LANJUT")  # worse than market only
        self.assertEqual(backtest.gate(0.1, 0.0, 90.0, 100.0), "LANJUT")    # worse than random only
        self.assertEqual(backtest.gate(0.1, 0.0, 110.0, 100.0), "LANJUT")   # better on both
        self.assertEqual(backtest.gate(0.0, 0.0, 100.0, 100.0), "LANJUT")   # ties do not fail


def synthetic(n_syms=6, seed=3):
    rng = np.random.default_rng(seed)
    days = [d.strftime("%Y-%m-%d") for d in pd.bdate_range("2022-06-01", "2023-11-15")]
    prices, funds = {}, {}
    for i in range(n_syms):
        close = 1000 * np.cumprod(1 + rng.normal(0.0003, 0.012, len(days)))
        df = pd.DataFrame({"open": close * 0.998, "high": close * 1.01, "low": close * 0.99,
                           "close": close, "volume": 1e7}, index=days)
        sym = f"S{i}"
        prices[sym] = df

        def rows(v):
            return [{"date": "2021-12-31", "value": v * 0.9}, {"date": "2022-12-31", "value": v}]
        funds[sym] = {"currency": "IDR", "divs": [{"date": "2023-06-15", "value": 10.0}], "annual": {
            "NetIncome": rows(100.0 + 20 * i), "StockholdersEquity": rows(1000.0), "OrdinarySharesNumber": rows(100.0),
            "TotalAssets": rows(2000.0), "TotalDebt": rows(300.0 + 50 * i), "CurrentAssets": rows(800.0),
            "CurrentLiabilities": rows(400.0), "OperatingCashFlow": rows(120.0), "GrossProfit": rows(500.0),
            "TotalRevenue": rows(1500.0), "EBITDA": rows(200.0), "CashAndCashEquivalents": rows(100.0)}}
    return prices, funds


class TestPipeline(unittest.TestCase):
    def test_smoke(self):
        prices, funds = synthetic()
        res = backtest.run_backtest(prices, funds, pd.Series(dtype=float), n_paths=10, seed=1, sha="x" * 64)
        for k in ("rules_sha256", "start", "end", "strategy", "benchmark", "random_pct", "random_median",
                  "quarters", "gate", "sensitivity", "skipped", "bias_note"):
            self.assertIn(k, res)
        self.assertIn(res["gate"], ("GAGAL", "LANJUT"))
        self.assertEqual(res["start"], "2023-04-03")
        self.assertEqual(res["end"], "2023-10-02")          # last signal date <= last data date
        self.assertEqual(res["data_end"], "2023-11-15")
        self.assertEqual([q["signal"] for q in res["quarters"]], ["2023-04-03", "2023-07-03"])
        self.assertEqual(res["quarters_complete"], 2)
        self.assertEqual(list(res["strategy"]["curve"])[-1], "2023-10-02")
        self.assertEqual(list(res["benchmark"]["curve"])[-1], "2023-10-02")
        pq = res["partial_quarter"]
        self.assertEqual((pq["from"], pq["to"]), ("2023-10-02", "2023-11-15"))
        self.assertAlmostEqual(pq["excess"], pq["strategy"] - pq["benchmark"])
        self.assertEqual(len(res["sensitivity"]), 6)
        self.assertIn("Bias:", res["bias_note"])
        json.dumps(res, allow_nan=False)
        text = backtest.summary(res)
        self.assertIn("parsial, deskriptif", text)
        self.assertIn("tidak masuk gerbang", text)
        self.assertIn("GERBANG", text)
        # CAGR must not count idle time before the first signal
        self.assertEqual(list(res["strategy"]["curve"])[0], "2023-04-03")

    def test_partial_quarter_never_feeds_official_numbers(self):
        prices, funds = synthetic()
        cut = {s: df[df.index <= "2023-10-02"].copy() for s, df in prices.items()}
        wild = {}
        for i, (s, df) in enumerate(prices.items()):
            df = df.copy()
            after = df.index > "2023-10-02"
            f = 3.0 if i % 2 else 0.4   # a wild final partial quarter
            df.loc[after, ["open", "high", "low", "close"]] *= f
            wild[s] = df
        kw = dict(n_paths=10, seed=1, sha="x" * 64)
        a = backtest.run_backtest(cut, funds, pd.Series(dtype=float), **kw)
        b = backtest.run_backtest(wild, funds, pd.Series(dtype=float), **kw)
        self.assertIsNone(a["partial_quarter"])
        self.assertIsNotNone(b["partial_quarter"])
        self.assertGreater(abs(b["partial_quarter"]["benchmark"]), 0.2)
        for k in ("start", "end", "strategy", "benchmark", "random_pct", "random_median", "quarters",
                  "quarters_won", "quarters_complete", "gate", "sensitivity", "skipped"):
            self.assertEqual(a[k], b[k], k)
        self.assertNotIn("(parsial", backtest.summary(a))


if __name__ == "__main__":
    unittest.main()
