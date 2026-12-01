import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import pandas as pd

import portofolio
from porto import splits


class TestCmdBacktest(unittest.TestCase):
    """CLI wiring only: split repair before run_backtest, files named by the WIB run date."""

    def test_naming_and_no_overwrite(self):
        days = [d.strftime("%Y-%m-%d") for d in pd.bdate_range("2026-01-05", periods=4)]
        df = pd.DataFrame({"open": [1000, 1000, 100, 100], "high": [1000, 1000, 100, 100],
                           "low": [1000, 1000, 100, 100], "close": [1000, 1000, 100, 100],
                           "volume": 1e6}, index=days, dtype=float)
        funds = {"X": {"divs": [{"date": days[0], "value": 20.0}]}}
        seen = {}

        def fake_bt(prices, funds_, fx, n_paths):
            seen["close"] = prices["X"]["close"].tolist()
            seen["div"] = funds_["X"]["divs"][0]["value"]
            return {"start": "s", "end": "e", "data_end": days[-1]}

        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            (tmp / "fund").mkdir()
            with mock.patch.object(portofolio, "_load", return_value=({"X": df}, funds, pd.Series(dtype=float))), \
                    mock.patch.object(splits, "load_yahoo", return_value=None), \
                    mock.patch.object(portofolio.bt, "run_backtest", side_effect=fake_bt), \
                    mock.patch.object(portofolio.bt, "summary", return_value=""), \
                    mock.patch.object(portofolio, "run_date", return_value="2026-12-01"), \
                    mock.patch.object(portofolio, "OUT_DIR", tmp / "out"), \
                    mock.patch.object(portofolio, "FROZEN_DIR", tmp / "frozen"), \
                    mock.patch.object(portofolio.data, "CACHE_DIR", tmp / "fund"), \
                    mock.patch("builtins.print"):
                portofolio.main(["backtest", "--paths", "1"])
                frozen = tmp / "frozen" / "portofolio-backtest-2026-12-01.json"
                frozen.write_text('{"keep": 1}', encoding="utf-8")
                portofolio.main(["backtest", "--paths", "1"])
            self.assertEqual(seen["close"], [100.0, 100.0, 100.0, 100.0])   # ratio back-adjusted
            self.assertAlmostEqual(seen["div"], 2.0)
            res = json.loads((tmp / "out" / "backtest-2026-12-01.json").read_text(encoding="utf-8"))
            self.assertEqual(res["run_date"], "2026-12-01")
            self.assertEqual((res["end"], res["data_end"]), ("e", days[-1]))
            self.assertEqual(res["split_repair"]["adjusted_by_ratio"], ["X"])
            self.assertEqual(json.loads(frozen.read_text(encoding="utf-8")), {"keep": 1})   # not overwritten
            self.assertTrue((tmp / "frozen" / "portofolio-fund-2026-12-01.json").exists())

    def test_run_date_is_wib(self):
        self.assertRegex(portofolio.run_date(), r"^\d{4}-\d{2}-\d{2}$")


if __name__ == "__main__":
    unittest.main()
