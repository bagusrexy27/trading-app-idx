import math
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import pandas as pd

from porto import rules


def rows(*vals):
    return [{"date": d, "value": v} for d, v in vals]


def fund(annual, currency="IDR"):
    return {"currency": currency, "annual": annual, "divs": []}


class TestAnnual(unittest.TestCase):
    def setUp(self):
        self.f = fund({"NetIncome": rows(("2022-12-31", 10.0), ("2023-12-31", 20.0))})

    def test_report_not_public_before_90_days(self):
        self.assertEqual(rules.annual(self.f, "NetIncome", "2024-03-29"), 10.0)
        self.assertEqual(rules.annual(self.f, "NetIncome", "2024-03-30"), 20.0)

    def test_back_one(self):
        self.assertEqual(rules.annual(self.f, "NetIncome", "2024-03-30", back=1), 10.0)
        self.assertTrue(math.isnan(rules.annual(self.f, "NetIncome", "2024-03-29", back=1)))

    def test_missing_is_nan(self):
        self.assertTrue(math.isnan(rules.annual(self.f, "Nope", "2024-06-01")))


class TestFx(unittest.TestCase):
    def test_fx_never_future(self):
        s = pd.Series({"2024-01-02": 15500.0, "2024-01-04": 15600.0})
        self.assertEqual(rules.fx_at(s, "2024-01-03"), 15500)
        self.assertTrue(math.isnan(rules.fx_at(s, "2024-01-01")))


class TestMetrics(unittest.TestCase):
    def test_usd_reporter_price_converted(self):
        f = fund({"NetIncome": rows(("2023-12-31", 100.0)),
                  "OrdinarySharesNumber": rows(("2023-12-31", 1000.0)),
                  "CurrentAssets": rows(("2023-12-31", 1.0))}, "USD")
        m = rules.metrics(f, 3000.0, 15000.0, "2024-06-01")
        self.assertAlmostEqual(m["ey"], 100 / 1000 / (3000 / 15000))

    def test_usd_nan_fx(self):
        f = fund({"NetIncome": rows(("2023-12-31", 100.0)),
                  "OrdinarySharesNumber": rows(("2023-12-31", 1000.0))}, "USD")
        m = rules.metrics(f, 3000.0, float("nan"), "2024-06-01")
        self.assertTrue(math.isnan(m["ey"]))

    def test_financial_detected(self):
        f = fund({"NetIncome": rows(("2023-12-31", 100.0)),
                  "OrdinarySharesNumber": rows(("2023-12-31", 1000.0)),
                  "EBITDA": rows(("2023-12-31", 50.0)),
                  "TotalDebt": rows(("2023-12-31", 10.0)),
                  "CashAndCashEquivalents": rows(("2023-12-31", 5.0))})
        m = rules.metrics(f, 100.0, float("nan"), "2024-06-01")
        self.assertIs(m["is_fin"], True)
        self.assertTrue(math.isnan(m["ebitda_ev"]))

    def test_nonfinancial_ebitda_ev(self):
        f = fund({"OrdinarySharesNumber": rows(("2023-12-31", 10.0)),
                  "CurrentAssets": rows(("2023-12-31", 1.0)),
                  "EBITDA": rows(("2023-12-31", 50.0)),
                  "TotalDebt": rows(("2023-12-31", 30.0)),
                  "CashAndCashEquivalents": rows(("2023-12-31", 10.0))})
        m = rules.metrics(f, 10.0, float("nan"), "2024-06-01")
        self.assertIs(m["is_fin"], False)
        self.assertAlmostEqual(m["ebitda_ev"], 50 / (100 + 30 - 10))

    def test_fscore_complete_and_incomplete(self):
        def two(a, b):
            return rows(("2022-12-31", a), ("2023-12-31", b))
        annual = {"NetIncome": two(5, 10), "TotalAssets": two(100, 100),
                  "OperatingCashFlow": two(5, 20), "CurrentAssets": two(10, 20),
                  "CurrentLiabilities": two(10, 10), "TotalDebt": two(50, 40),
                  "OrdinarySharesNumber": two(10, 10), "GrossProfit": two(10, 20),
                  "TotalRevenue": two(50, 80)}
        m = rules.metrics(fund(annual), 10.0, float("nan"), "2024-06-01")
        self.assertEqual(m["fscore"], 9.0)
        del annual["GrossProfit"]
        m = rules.metrics(fund(annual), 10.0, float("nan"), "2024-06-01")
        self.assertTrue(math.isnan(m["fscore"]))

    def test_never_raises_on_empty(self):
        m = rules.metrics(fund({}), 10.0, float("nan"), "2024-06-01")
        for k in ("ey", "by", "ebitda_ev", "roe", "roa", "fscore", "der", "ni", "eq"):
            self.assertTrue(math.isnan(m[k]), k)


def bars(n, close=1000.0, volume=1e7, end="2024-06-28"):
    idx = [d.strftime("%Y-%m-%d") for d in pd.bdate_range(end=end, periods=n)]
    return pd.DataFrame({"open": close, "high": close, "low": close, "close": close, "volume": volume}, index=idx)


class TestFxAt(unittest.TestCase):
    def test_fx_at_empty_series_is_nan(self):
        self.assertTrue(math.isnan(rules.fx_at(pd.Series(dtype=float), "2024-06-28")))


class TestSignalDates(unittest.TestCase):
    def test_signal_dates_first_trading_day(self):
        days = ["2025-01-02", "2025-01-03", "2025-02-03", "2025-04-02", "2025-04-08", "2025-04-09",
                "2025-05-02", "2025-07-01", "2025-10-01"]
        self.assertEqual(rules.signal_dates(days, "2025-01-01", "2025-12-31"),
                         ["2025-01-02", "2025-04-02", "2025-07-01", "2025-10-01"])
        days.remove("2025-04-02")
        self.assertIn("2025-04-08", rules.signal_dates(days, "2025-01-01", "2025-12-31"))
        self.assertEqual(rules.signal_dates(days, "2025-02-01", "2025-07-31"), ["2025-04-08", "2025-07-01"])


class TestLiquid(unittest.TestCase):
    def test_liquid_needs_120_bars_and_2e9(self):
        prices = {"OK": bars(120), "SHORT": bars(119), "THIN": bars(200, volume=1.9e6)}
        self.assertEqual(rules.liquid(prices, "2024-06-28"), ["OK"])

    def test_liquid_ignores_future_bars(self):
        prices = {"A": bars(130)}
        self.assertEqual(rules.liquid(prices, prices["A"].index[100]), [])


def ann(ni, eq, debt=0.0, fin=False, ebitda=None, assets=1000.0, shares=100.0):
    a = {
        "NetIncome": rows(("2023-12-31", ni)),
        "StockholdersEquity": rows(("2023-12-31", eq)),
        "OrdinarySharesNumber": rows(("2023-12-31", shares)),
        "TotalDebt": rows(("2023-12-31", debt)),
        "TotalAssets": rows(("2023-12-31", assets)),
    }
    if not fin:
        a["CurrentAssets"] = rows(("2023-12-31", 500.0))
        a["EBITDA"] = rows(("2023-12-31", ebitda if ebitda is not None else ni * 2))
    return fund(a)


D = "2024-06-28"
FX = pd.Series(dtype=float)


class TestRank(unittest.TestCase):
    def prices(self, *syms):
        return {s: bars(130) for s in syms}

    def test_rank_excludes_loss_and_high_der(self):
        funds = {
            "GOOD": ann(100.0, 1000.0, debt=1000.0),
            "LOSS": ann(-5.0, 1000.0),
            "HIDER": ann(100.0, 1000.0, debt=2100.0),
            "BANK": ann(100.0, 1000.0, debt=8000.0, fin=True),
            "NOFUND": None,
        }
        funds["NOPUB"] = fund({"NetIncome": rows(("2024-03-31", 1.0))})
        df = rules.rank(self.prices(*funds), funds, FX, D)
        self.assertEqual(sorted(df.index), ["BANK", "GOOD"])
        self.assertEqual(df.attrs["skipped"], {"no_fund": 2, "loss_or_neg_equity": 1, "der": 1})

    def test_rank_uses_available_ratios_only(self):
        funds = {"BANK": ann(100.0, 1000.0, fin=True), "CORP": ann(100.0, 1000.0, debt=500.0),
                 "CORP2": ann(50.0, 800.0, debt=500.0)}
        df = rules.rank(self.prices(*funds), funds, FX, D)
        self.assertTrue(math.isnan(df.loc["BANK", "ebitda_ev"]))
        self.assertFalse(math.isnan(df.loc["BANK", "cheap"]))
        ey = df["ey"].rank(pct=True)
        by = df["by"].rank(pct=True)
        self.assertAlmostEqual(df.loc["BANK", "cheap"], (ey["BANK"] + by["BANK"]) / 2)
        self.assertEqual(df["score"].isna().sum(), 0)

    def test_scores_sorted_descending(self):
        funds = {"A": ann(100.0, 1000.0, debt=100.0), "B": ann(10.0, 900.0, debt=100.0)}
        df = rules.rank(self.prices(*funds), funds, FX, D, w_cheap=0.0)
        self.assertEqual(len(df), 2)
        self.assertTrue(df["score"].is_monotonic_decreasing)

    def test_score_weights(self):
        funds = {"A": ann(100.0, 1000.0, debt=100.0), "B": ann(10.0, 900.0, debt=300.0),
                 "C": ann(60.0, 700.0, debt=200.0)}
        p = self.prices(*funds)
        df = rules.rank(p, funds, FX, D, w_cheap=1.0)
        self.assertTrue(((df["score"] - df["cheap"]).abs() < 1e-12).all())
        df = rules.rank(p, funds, FX, D, w_cheap=0.0)
        self.assertTrue(((df["score"] - df["healthy"]).abs() < 1e-12).all())
        df = rules.rank(p, funds, FX, D)
        self.assertTrue(((df["score"] - (0.5 * df["cheap"] + 0.5 * df["healthy"])).abs() < 1e-12).all())


class TestBacktestStart(unittest.TestCase):
    def test_first_date_with_80pct_coverage(self):
        prices = {s: bars(200, end="2023-06-30") for s in "ABCDE"}
        old = {"NetIncome": rows(("2021-12-31", 1.0))}
        new = {"NetIncome": rows(("2022-12-31", 1.0))}
        funds = {s: fund(new) for s in "ABCD"}
        funds["E"] = fund(old)
        # FY2022 public from 2023-03-31
        self.assertEqual(rules.backtest_start(prices, funds, ["2023-01-02", "2023-04-03"]), "2023-04-03")
        self.assertIsNone(rules.backtest_start(prices, funds, ["2023-01-02"]))
        funds["D"] = fund(old)
        self.assertIsNone(rules.backtest_start(prices, funds, ["2023-04-03"]))


class TestRulesSha(unittest.TestCase):
    def test_stable_and_excludes_tests(self):
        self.assertEqual(rules.rules_sha256(), rules.rules_sha256())
        self.assertEqual(len(rules.rules_sha256()), 64)
        names = [f.name for f in rules._hash_files()]
        self.assertIn("rules.py", names)
        self.assertIn("sim.py", names)
        self.assertFalse([n for n in names if n.startswith("test_")])

    def test_changes_with_content_and_ignores_crlf(self):
        with tempfile.TemporaryDirectory() as td:
            a = Path(td) / "a.py"
            a.write_bytes(b"x = 1\r\n")
            with mock.patch.object(rules, "_hash_files", lambda: [a]):
                h1 = rules.rules_sha256()
                a.write_bytes(b"x = 1\n")
                self.assertEqual(rules.rules_sha256(), h1)
                a.write_bytes(b"x = 2\n")
                self.assertNotEqual(rules.rules_sha256(), h1)


if __name__ == "__main__":
    unittest.main()
