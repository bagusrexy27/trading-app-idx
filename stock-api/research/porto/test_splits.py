import unittest

import pandas as pd

from porto import splits


def frame(closes, start="2026-01-05", vol=1e6):
    days = [d.strftime("%Y-%m-%d") for d in pd.bdate_range(start, periods=len(closes))]
    c = pd.Series(closes, index=days, dtype=float)
    return pd.DataFrame({"open": c, "high": c * 1.01, "low": c * 0.99, "close": c, "volume": vol})


SPLIT = [3280, 3300, 3290, 272, 275, 270, 280]           # 1:12 split, unadjusted before day 3


class TestScan(unittest.TestCase):
    def test_detects_jump_ignores_band_moves(self):
        prices = {"PACK": frame(SPLIT),
                  "UP": frame([100, 135, 130, 140]),             # +35% ARA-sized move
                  "DOWN": frame([135, 100, 101, 102]),           # 1/1.35 = -26%
                  "EDGE": frame([1000, 710, 994])}               # 0.71 and 1.40 exactly: inside the band
        moves = splits.scan(prices)
        self.assertEqual(len(moves), 1)
        m = moves[0]
        self.assertEqual((m["symbol"], m["date"], m["prev_close"], m["close"]),
                         ("PACK", prices["PACK"].index[3], 3290.0, 272.0))
        self.assertAlmostEqual(m["ratio"], 272 / 3290)

    def test_detects_reverse_split_up(self):
        self.assertEqual(len(splits.scan({"X": frame([50, 51, 520, 515])})), 1)


class TestRepair(unittest.TestCase):
    def setUp(self):
        self.stored = frame(SPLIT)
        self.other = frame([500, 505, 510, 515, 520, 525, 530])
        self.prices = {"PACK": self.stored, "BBCA": self.other}
        self.flagged = splits.scan(self.prices)

    def yahoo(self, closes, extra_days=True):
        y = frame(closes, vol=2e6)
        if extra_days:  # Yahoo has a bar the stored file dropped (holiday filler) -> must not appear
            y.loc["2026-01-03"] = y.iloc[0]
            y = y.sort_index()
        return y

    def test_adjusted_yahoo_replaces_frame_on_stored_dates(self):
        adj = [round(c / 12, 2) if i < 3 else c for i, c in enumerate(SPLIT)]
        calls = []

        def fake(sym):
            calls.append(sym)
            return self.yahoo(adj)
        fixed, rep = splits.repair(self.prices, self.flagged, cache_dir=None, fetch=fake)
        self.assertEqual(calls, ["PACK"])
        self.assertEqual(rep["repaired"], ["PACK"])
        self.assertEqual(rep["symbols"]["PACK"]["action"], "repaired")
        self.assertEqual(list(fixed["PACK"].index), list(self.stored.index))
        self.assertEqual(list(fixed["PACK"]["close"]), adj)
        self.assertTrue((fixed["PACK"]["volume"] == 2e6).all())
        self.assertEqual(splits.scan(fixed), [])
        self.assertIs(fixed["BBCA"], self.other)
        self.assertIs(self.prices["PACK"], self.stored)               # input untouched
        e = rep["symbols"]["PACK"]
        self.assertAlmostEqual(e["max_rel_diff_after"], 0.0)
        self.assertAlmostEqual(e["implied_factor"], 12.0, places=2)
        self.assertGreater(e["max_rel_diff_before"], 0.9)

    def test_yahoo_also_jumps_falls_back_to_ratio(self):
        fixed, rep = splits.repair(self.prices, self.flagged, cache_dir=None, fetch=lambda s: self.yahoo(SPLIT))
        self.assertEqual(rep["yahoo_unverified"], ["PACK"])
        self.assertEqual(rep["adjusted_by_ratio"], ["PACK"])
        self.assertEqual(rep["repaired"], [])
        e = rep["symbols"]["PACK"]
        self.assertEqual((e["action"], e["yahoo"]), ("adjusted_by_ratio", "unverified"))
        self.assertEqual(splits.scan(fixed), [])
        self.assertEqual(list(fixed["PACK"]["close"])[3:], SPLIT[3:])     # bars from the event on unchanged
        self.assertIs(self.prices["PACK"], self.stored)

    def test_fetch_error_falls_back_to_ratio(self):
        def boom(sym):
            raise OSError("offline")
        for f in (boom, lambda s: None):
            fixed, rep = splits.repair(self.prices, self.flagged, cache_dir=None, fetch=f)
            self.assertEqual(rep["fetch_error"], ["PACK"])
            self.assertEqual(rep["symbols"]["PACK"]["action"], "adjusted_by_ratio")
            self.assertEqual(splits.scan(fixed), [])

    def test_ratio_back_adjustment(self):
        closes = [1000, 1010, 1020, 102, 103, 104]                        # jump of exactly 0.1 on day 3
        df = frame(closes)
        ev = df.index[3]
        flagged = splits.scan({"X": df})
        self.assertAlmostEqual(flagged[0]["ratio"], 0.1)
        funds = {"X": {"currency": "IDR", "divs": [{"date": df.index[1], "value": 50.0},
                                                   {"date": df.index[4], "value": 5.0}]},
                 "Y": {"divs": [{"date": df.index[1], "value": 7.0}]}}
        fixed, rep = splits.repair({"X": df}, flagged, cache_dir=None, fetch=lambda s: frame(closes))
        a = fixed["X"]
        self.assertEqual(list(a.index), list(df.index))                    # date set unchanged
        for k in ("open", "high", "low", "close"):
            self.assertTrue(((a[k].iloc[:3] - df[k].iloc[:3] * 0.1).abs() < 1e-9).all(), k)
            self.assertTrue((a[k].iloc[3:] == df[k].iloc[3:]).all(), k)
        self.assertAlmostEqual(a["close"].iloc[3] / a["close"].iloc[2] - 1, 0.0)   # event-day return 0%
        self.assertTrue(((a["volume"].iloc[:3] - 1e7).abs() < 1e-3).all())  # 1e6 / 0.1
        self.assertTrue((a["volume"].iloc[3:] == 1e6).all())
        f2 = splits.adjust_divs(funds, rep)
        self.assertAlmostEqual(f2["X"]["divs"][0]["value"], 5.0)            # ex date before the event x 0.1
        self.assertAlmostEqual(f2["X"]["divs"][1]["value"], 5.0)            # after: unchanged
        self.assertEqual(f2["X"]["currency"], "IDR")
        self.assertIs(f2["Y"], funds["Y"])                                   # unflagged symbol untouched
        self.assertEqual(funds["X"]["divs"][0]["value"], 50.0)               # input untouched
        self.assertEqual(rep["symbols"]["X"]["divs_adjusted"], 1)
        self.assertIn("dividen disesuaikan 1", splits.summary(rep))

    def test_ratio_multiple_events_compound(self):
        df = frame([1000, 100, 101, 505, 500])                               # x0.1 then x5
        a, _ = splits.repair({"X": df}, splits.scan({"X": df}), cache_dir=None, fetch=lambda s: None)
        c = a["X"]["close"].tolist()
        self.assertAlmostEqual(c[0], 1000 * 0.1 * 5)
        self.assertAlmostEqual(c[1], 500.0)
        self.assertEqual(c[3:], [505.0, 500.0])
        self.assertEqual(splits.scan(a), [])

    def test_missing_yahoo_date_keeps_date_set(self):
        adj = [round(c / 12, 2) if i < 3 else c for i, c in enumerate(SPLIT)]
        y = self.yahoo(adj, extra_days=False).drop(self.stored.index[1])
        fixed, rep = splits.repair(self.prices, self.flagged, cache_dir=None, fetch=lambda s: y)
        self.assertEqual(rep["repaired"], ["PACK"])
        self.assertEqual(list(fixed["PACK"].index), list(self.stored.index))
        self.assertEqual(rep["symbols"]["PACK"]["filled_missing"], 1)
        self.assertAlmostEqual(fixed["PACK"]["close"].iloc[1], 3300 * (adj[0] / 3280))
        self.assertIn("Perbaikan split (sisi riset)", splits.summary(rep))

    def test_parse_chart_ohlcv(self):
        ts = int(pd.Timestamp("2026-01-05 02:00", tz="UTC").timestamp())
        raw = {"chart": {"result": [{"timestamp": [ts, ts + 86400], "indicators": {"quote": [{
            "open": [10, None], "high": [11, None], "low": [9, None], "close": [10.5, None],
            "volume": [100, None]}]}}]}}
        df = splits.parse_chart_ohlcv(raw)
        self.assertEqual(list(df.index), ["2026-01-05"])
        self.assertEqual(df.iloc[0].tolist(), [10.0, 11.0, 9.0, 10.5, 100.0])


if __name__ == "__main__":
    unittest.main()
