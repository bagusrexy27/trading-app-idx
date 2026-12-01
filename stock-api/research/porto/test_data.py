import json
import tempfile
import unittest
from pathlib import Path

from porto import data

TD = Path(__file__).parent / "testdata"


def load(name):
    return json.loads((TD / name).read_text())


class DataTest(unittest.TestCase):
    def test_parse_timeseries_types(self):
        r = data.parse_timeseries(load("timeseries.json"))
        self.assertEqual(r["currency"], "IDR")
        self.assertEqual(r["annual"]["NetIncome"],
                         [{"date": "2022-12-31", "value": 200.0}, {"date": "2023-12-31", "value": 300.0}])
        self.assertNotIn("CurrentAssets", r["annual"])

    def test_ocf_direct_fallback(self):
        r = data.parse_timeseries(load("timeseries_direct.json"))
        self.assertEqual(r["annual"]["OperatingCashFlow"], [{"date": "2023-12-31", "value": 50.0}])

    def test_divs_wib_date(self):
        divs = data.parse_chart_divs(load("chart.json"))
        # 2024-05-01T17:30Z is already 2024-05-02 in WIB; result sorted by date
        self.assertEqual(divs, [{"date": "2023-11-15", "value": 50.0}, {"date": "2024-05-02", "value": 100.0}])

    def test_chart_close(self):
        s = data.parse_chart_close(load("chart.json"))
        self.assertEqual(len(s), 2)
        self.assertEqual(s.iloc[0], 16000.0)

    def test_load_prices_skips_subdirs(self):
        with tempfile.TemporaryDirectory() as t:
            t = Path(t)
            (t / "dividends").mkdir()
            (t / "dividends" / "x.json").write_text("{}")
            (t / "AAA.json").write_text(json.dumps({"symbol": "AAA", "prices": [
                {"date": "2024-01-02", "open": 1, "high": 2, "low": 1, "close": 2, "volume": 10},
                {"date": "2024-01-03", "open": 2, "high": 3, "low": 2, "close": 3, "volume": 20}]}))
            p = data.load_prices(t)
            self.assertEqual(set(p), {"AAA"})
            self.assertEqual(len(p["AAA"]), 2)
            self.assertEqual(p["AAA"]["close"].iloc[1], 3.0)

    def test_snapshot_refuses_overwrite(self):
        with tempfile.TemporaryDirectory() as t:
            t = Path(t)
            (t / "fund").mkdir()
            (t / "fund" / "AAA.json").write_text(json.dumps({"fetched": "x"}))
            out = t / "sub" / "snap.json"
            data.snapshot(t / "fund", out)
            self.assertEqual(json.loads(out.read_text()), {"AAA": {"fetched": "x"}})
            with self.assertRaises(FileExistsError):
                data.snapshot(t / "fund", out)


if __name__ == "__main__":
    unittest.main()
