import json
import math
import os
import tempfile
import unittest
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path
from unittest import mock

import numpy as np
import pandas as pd

from porto import forward, sim
from porto.rules import N_RANDOM, rank
from porto.test_backtest import synthetic

@contextmanager
def core_hash(h):
    """Pretend the core code hashes to h and that h is the approved fingerprint."""
    with mock.patch.object(forward, "rules_core_sha256", return_value=h),             mock.patch.object(forward, "APPROVED_CORE_SHA256", h):
        yield


FX = pd.Series(dtype=float)
FIRST = "2023-04-03"          # synthetic signal dates: 2023-01-02, 04-03, 07-03, 10-02; data ends 2023-11-15
SIGS = ["2023-04-03", "2023-07-03", "2023-10-02"]


class Base(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.prices, cls.funds = synthetic()

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self._tmp.name)

    def tearDown(self):
        self._tmp.cleanup()

    def freeze(self, d, **kw):
        return forward.freeze(d, self.dir, self.prices, self.funds, FX, first_freeze=FIRST, sha="x" * 64, **kw)


class TestFreeze(Base):
    def test_freeze_refuses_overwrite(self):
        p = self.freeze(FIRST)
        before = p.read_bytes()
        with self.assertRaises(FileExistsError):
            self.freeze(FIRST)
        self.assertEqual(p.read_bytes(), before)

    def test_freeze_requires_previous(self):
        with self.assertRaises(ValueError) as cm:
            self.freeze(SIGS[1])
        self.assertIn(SIGS[0], str(cm.exception))
        self.assertFalse((self.dir / f"portofolio-{SIGS[1]}.json").exists())

    def test_freeze_not_signal_date(self):
        with self.assertRaises(ValueError) as cm:
            self.freeze("2023-04-04")
        self.assertIn("tanggal sinyal", str(cm.exception))
        self.assertEqual(list(self.dir.iterdir()), [])

    def test_freeze_before_first(self):
        with self.assertRaises(ValueError) as cm:
            self.freeze("2023-01-02")
        self.assertIn(FIRST, str(cm.exception))

    def test_freeze_refuses_partial_candle(self):
        from datetime import datetime
        from porto.data import WIB
        with self.assertRaises(ValueError) as cm:
            self.freeze(FIRST, now=datetime(2023, 4, 3, 10, 0, tzinfo=WIB))
        self.assertIn("belum final", str(cm.exception))
        self.assertEqual(list(self.dir.iterdir()), [])
        self.freeze(FIRST, now=datetime(2023, 4, 3, 16, 30, tzinfo=WIB))

    def test_freeze_shape(self):
        p = self.freeze(FIRST)
        self.assertEqual(p.name, f"portofolio-{FIRST}.json")
        f = json.loads(p.read_text(encoding="utf-8"))
        for k in ("date", "rules_sha256", "universe", "top10", "ranking", "eligible", "planned",
                  "state_before", "bias_note", "replay_note"):
            self.assertIn(k, f)
        self.assertEqual(f["date"], FIRST)
        self.assertEqual(f["state_before"]["cash"], 100.0)
        self.assertEqual(f["state_before"]["pos"], {})
        self.assertEqual(f["state_before"]["value"], 100.0)
        exp = [s for s in rank(self.prices, self.funds, FX, FIRST).index]
        self.assertEqual(f["ranking"], exp)
        self.assertEqual([r["symbol"] for r in f["top10"]], exp[:10])
        self.assertEqual(f["planned"]["sell"], [])
        self.assertEqual(f["planned"]["buy_candidates"], exp)
        self.assertIn("revisi data", f["replay_note"])

    def test_replay_matches_run(self):
        for d in SIGS:
            self.freeze(d)
        chain = forward.load_chain(self.dir, SIGS)
        days = [d for d in forward.trading_days(self.prices) if d >= FIRST]
        rankings = {f["date"]: f["ranking"] for f in chain}
        px = sim.Prices(self.prices)
        dv = forward.divs_of(self.funds)
        ref = sim.run(px, dv, rankings, days)
        got = forward.replay(chain, px, dv, days[-1])
        self.assertEqual(list(got["curve"]), list(ref["curve"]))
        for d in ref["curve"]:
            self.assertAlmostEqual(got["curve"][d], ref["curve"][d], places=9)
        self.assertEqual(got["orders"], ref["orders"])
        self.assertEqual(got["quarters"], ref["quarters"])
        self.assertTrue(ref["orders"])
        # state_before of each later freeze is the run state at its signal close
        for d in SIGS[1:]:
            f = json.loads((self.dir / f"portofolio-{d}.json").read_text(encoding="utf-8"))
            self.assertAlmostEqual(f["state_before"]["value"], ref["curve"][d], places=9)
        f3 = json.loads((self.dir / f"portofolio-{SIGS[2]}.json").read_text(encoding="utf-8"))
        st = forward.replay(chain[:2], px, dv, SIGS[2])["state"]
        self.assertEqual(sorted(f3["state_before"]["pos"]), sorted(st.pos))
        self.assertTrue(st.pos)


class TestValidate(Base):
    def test_validate_before_period_end(self):
        for d in SIGS:
            self.freeze(d)
        with self.assertRaises(ValueError) as cm:
            forward.validate(SIGS[2], self.dir, self.prices, self.funds, first_freeze=FIRST, n_paths=5)
        self.assertIn("periode belum selesai", str(cm.exception))

    def test_validate_result(self):
        for d in SIGS[:2]:
            self.freeze(d)
        r = forward.validate(SIGS[1], self.dir, self.prices, self.funds, first_freeze=FIRST, n_paths=5, seed=1)
        self.assertEqual(r["quarter"]["signal"], SIGS[1])
        self.assertEqual(r["period"], {"start": FIRST, "end": SIGS[2]})
        q = r["quarter"]
        self.assertAlmostEqual(q["excess"], q["strategy"] - q["benchmark"], places=12)
        p = r["pooled"]
        self.assertEqual(p["quarters_done"], 2)
        self.assertEqual(len(p["quarters"]), 2)
        self.assertEqual(p["quarters_won"], sum(1 for x in p["quarters"] if x["excess"] > 0))
        self.assertEqual(r["verdict"], "BELUM")
        self.assertIn("revisi data", r["replay_note"])
        json.dumps(r, allow_nan=False)
        # pooled strategy = the backtest engine on the frozen rankings over the same days
        chain = forward.load_chain(self.dir, SIGS[:2])
        days = [d for d in forward.trading_days(self.prices) if FIRST <= d <= SIGS[2]]
        ref = sim.run(sim.Prices(self.prices), forward.divs_of(self.funds),
                      {f["date"]: f["ranking"] for f in chain}, days)
        self.assertAlmostEqual(p["strategy_total"], ref["total"], places=12)

    def test_validate_needs_freeze(self):
        self.freeze(SIGS[0])
        with self.assertRaises(ValueError):
            forward.validate(SIGS[1], self.dir, self.prices, self.funds, first_freeze=FIRST, n_paths=5)


class TestVerdict(unittest.TestCase):
    def test_verdict_rules(self):
        v = forward.verdict
        # fewer than 4 quarters
        self.assertEqual(v(3, 0.5, 0.1, 150, 100, 3), "BELUM")
        # 4 quarters
        self.assertEqual(v(4, 0.2, 0.1, 120, 110, 2), "LULUS")
        self.assertEqual(v(4, 0.2, 0.1, 105, 110, 4), "PERPANJANG")   # below random median
        self.assertEqual(v(4, 0.2, 0.1, 120, 110, 1), "PERPANJANG")   # 1 of 4 won
        self.assertEqual(v(4, 0.1, 0.1, 120, 110, 4), "GAGAL")        # excess == 0
        self.assertEqual(v(4, 0.0, 0.1, 120, 110, 4), "GAGAL")        # excess < 0
        self.assertEqual(v(4, 0.2, 0.1, 110, 110, 2), "LULUS")        # tie with the random median passes
        # extension running
        for q in (5, 6, 7):
            self.assertEqual(v(q, 0.2, 0.1, 120, 110, q), "BELUM")
        # 8 quarters
        self.assertEqual(v(8, 0.2, 0.1, 120, 110, 4), "LULUS")
        self.assertEqual(v(8, 0.2, 0.1, 120, 110, 3), "GAGAL")        # 3 of 8 won
        self.assertEqual(v(8, 0.2, 0.1, 100, 110, 6), "GAGAL")        # below random median
        self.assertEqual(v(8, 0.0, 0.1, 120, 110, 6), "GAGAL")        # no excess


class TestPicks(Base):
    def test_picks_json_shape(self):
        funds = dict(self.funds)
        s0 = dict(funds["S0"])
        s0["annual"] = {k: v for k, v in s0["annual"].items() if k != "EBITDA"}   # -> ebitda_ev NaN
        funds["S0"] = s0
        d = "2023-11-15"
        bts = {"start": "2023-04-03", "end": "2026-11-30", "strategy_total": 0.6, "benchmark_total": 0.3,
               "random_pct": 80.0, "gate": "LANJUT", "quarters_won": 9}
        p = forward.picks(d, self.dir, self.prices, funds, FX, backtest_summary=bts, first_freeze=None)
        self.assertEqual(p, self.dir / f"{d}.json")
        text = p.read_text(encoding="utf-8")
        self.assertNotIn("NaN", text)
        j = json.loads(text)
        self.assertEqual(set(j), {"date", "top10", "hold_rule", "status", "bias_note"})
        self.assertEqual(j["date"], d)
        self.assertEqual(j["hold_rule"], "pegang ±3 bulan, stop-loss 12,5% dari harga beli")
        self.assertEqual(set(j["status"]), {"backtest", "forward", "first_freeze"})
        self.assertEqual(j["status"]["backtest"], bts)
        self.assertEqual(j["status"]["forward"], "Belum terbukti — uji maju mulai Jan 2027")
        self.assertEqual(j["status"]["first_freeze"], "Januari 2027 (hari bursa pertama)")
        self.assertEqual(len(j["top10"]), 6)
        for r in j["top10"]:
            self.assertEqual(set(r), {"symbol", "score", "cheap", "healthy", "per", "pbv", "ebitda_ev",
                                      "roe", "der", "fy"})
            self.assertEqual(r["fy"], 2022)
        row = {r["symbol"]: r for r in j["top10"]}["S0"]
        self.assertIsNone(row["ebitda_ev"])
        exp = rank(self.prices, funds, FX, d)
        self.assertEqual([r["symbol"] for r in j["top10"]], list(exp.index[:10]))
        self.assertAlmostEqual(row["per"], 1 / exp.loc["S0", "ey"], places=2)
        self.assertAlmostEqual(row["pbv"], 1 / exp.loc["S0", "by"], places=2)
        # a daily view: rewriting the same date is allowed
        forward.picks(d, self.dir, self.prices, funds, FX, backtest_summary=None, first_freeze=None)
        self.assertIsNone(json.loads(p.read_text(encoding="utf-8"))["status"]["backtest"])

    def test_backtest_summary(self):
        self.assertIsNone(forward.backtest_summary(self.dir))
        full = {"start": "2023-04-03", "end": "2026-11-30", "strategy": {"total": 0.64}, "benchmark": {"total": 0.3},
                "random_pct": 90.0, "gate": "LANJUT", "quarters_won": 9, "quarters_complete": 14}
        (self.dir / "portofolio-backtest-2026-11-30.json").write_text(json.dumps(full), encoding="utf-8")
        old = dict(full, end="2026-08-30", gate="GAGAL")
        (self.dir / "portofolio-backtest-2026-08-30.json").write_text(json.dumps(old), encoding="utf-8")
        self.assertEqual(forward.backtest_summary(self.dir),
                         {"start": "2023-04-03", "end": "2026-11-30", "strategy_total": 0.64,
                          "benchmark_total": 0.3, "random_pct": 90.0, "gate": "LANJUT", "quarters_won": 9,
                          "quarters_complete": 14})

    def test_first_freeze_from_data(self):
        days = ["2026-12-30", "2027-01-04", "2027-01-05", "2027-04-01"]
        self.assertEqual(forward.first_freeze(days), "2027-01-04")
        self.assertIsNone(forward.first_freeze(["2026-12-30"]))


def long_synthetic(n_syms=6, seed=5):
    """Like test_backtest.synthetic but 2022-06 .. 2024-12 with FY2021-2023 reports (8 signal dates)."""
    rng = np.random.default_rng(seed)
    days = [d.strftime("%Y-%m-%d") for d in pd.bdate_range("2022-06-01", "2024-12-31")]
    prices, funds = {}, {}
    for i in range(n_syms):
        close = 1000 * np.cumprod(1 + rng.normal(0.0003, 0.012, len(days)))
        prices[f"S{i}"] = pd.DataFrame({"open": close * 0.998, "high": close * 1.01, "low": close * 0.99,
                                        "close": close, "volume": 1e7}, index=days)

        def rows(v, i=i):
            return [{"date": f"{y}-12-31", "value": v * (0.9 + 0.05 * k) * (1 + 0.02 * ((i + k) % 3))}
                    for k, y in enumerate((2021, 2022, 2023))]
        funds[f"S{i}"] = {"currency": "IDR", "divs": [{"date": "2023-06-15", "value": 10.0}], "annual": {
            "NetIncome": rows(100.0 + 20 * i), "StockholdersEquity": rows(1000.0), "OrdinarySharesNumber": rows(100.0),
            "TotalAssets": rows(2000.0), "TotalDebt": rows(300.0 + 50 * i), "CurrentAssets": rows(800.0),
            "CurrentLiabilities": rows(400.0), "OperatingCashFlow": rows(120.0), "GrossProfit": rows(500.0),
            "TotalRevenue": rows(1500.0), "EBITDA": rows(200.0), "CashAndCashEquivalents": rows(100.0)}}
    return prices, funds


class TestRuleIdentity(Base):
    def _validate(self, d):
        return forward.validate(d, self.dir, self.prices, self.funds, first_freeze=FIRST, n_paths=5, seed=1)

    def test_core_hash_recorded(self):
        f = json.loads(self.freeze(FIRST).read_text(encoding="utf-8"))
        self.assertEqual(f["rules_core_sha256"], forward.rules_core_sha256())
        self.assertEqual(len(f["rules_core_sha256"]), 64)
        self.assertIn("frozen_at", f)
        self.assertEqual(f["rules_sha256"], "x" * 64)

    def test_core_hash_covers_only_core_files(self):
        self.assertEqual(sorted(forward.CORE_FILES), ["backtest.py", "data.py", "rules.py", "sim.py"])

    def test_rules_changed_between_freezes(self):
        with core_hash("a" * 64):
            self.freeze(SIGS[0])
        with core_hash("b" * 64):
            self.freeze(SIGS[1])
            r = self._validate(SIGS[1])
        self.assertTrue(r["rules_changed"])
        self.assertTrue(r["verdict"].startswith("TIDAK SAH — aturan berubah: "))
        self.assertTrue(r["verdict"].endswith("BELUM"))
        self.assertIn("tidak sah", r["rules_warning"])
        self.assertEqual(r["rules_core_sha256"]["freezes"], {SIGS[0]: "a" * 64, SIGS[1]: "b" * 64})

    def test_rules_changed_vs_current_code(self):
        with core_hash("a" * 64):
            for d in SIGS[:2]:
                self.freeze(d)
            same = self._validate(SIGS[1])
        self.assertFalse(same["rules_changed"])
        self.assertEqual(same["verdict"], "BELUM")
        self.assertIsNone(same["rules_warning"])
        changed = self._validate(SIGS[1])   # current code hash != "a" * 64
        self.assertTrue(changed["rules_changed"])
        self.assertEqual(changed["verdict"], "TIDAK SAH — aturan berubah: BELUM")

    def test_picks_shows_rules_warning(self):
        with core_hash("a" * 64):
            for d in SIGS[:2]:
                self.freeze(d)
        v = self._validate(SIGS[1])
        p = forward.picks("2023-11-15", self.dir / "picks", self.prices, self.funds, FX, first_freeze=FIRST,
                          latest_validate=v)
        status = json.loads(p.read_text(encoding="utf-8"))["status"]["forward"]
        self.assertIn("TIDAK SAH", status)
        self.assertIn(forward.RULES_WARNING, status)


class TestChainChecks(Base):
    def test_freeze_refuses_stale_data(self):
        data_dir = self.dir / "data"
        data_dir.mkdir()
        cutoff = datetime.fromisoformat(f"{FIRST}T16:15:00+07:00").timestamp()
        for sym in self.prices:
            f = data_dir / f"{sym}.json"
            f.write_text("{}", encoding="utf-8")
            os.utime(f, (cutoff + 60, cutoff + 60))
        os.utime(data_dir / "S3.json", (cutoff - 60, cutoff - 60))
        frozen = self.dir / "frozen"
        with self.assertRaises(ValueError) as cm:
            forward.freeze(FIRST, frozen, self.prices, self.funds, FX, first_freeze=FIRST, sha="x" * 64,
                           data_dir=data_dir)
        self.assertIn("S3", str(cm.exception))
        self.assertIn("belum final", str(cm.exception))
        self.assertFalse(frozen.exists() and any(frozen.iterdir()))
        os.utime(data_dir / "S3.json", (cutoff + 60, cutoff + 60))
        p = forward.freeze(FIRST, frozen, self.prices, self.funds, FX, first_freeze=FIRST, sha="x" * 64,
                           data_dir=data_dir)
        self.assertTrue(p.exists())

    def test_validate_refuses_non_signal_frozen_date(self):
        for d in SIGS[:2]:
            self.freeze(d)
        (self.dir / "portofolio-2023-05-05.json").write_text("{}", encoding="utf-8")
        with self.assertRaises(ValueError) as cm:
            forward.validate(SIGS[1], self.dir, self.prices, self.funds, first_freeze=FIRST, n_paths=5)
        self.assertIn("2023-05-05", str(cm.exception))
        self.assertIn("bukan lagi tanggal sinyal", str(cm.exception))

    def test_validate_refuses_gap(self):
        for d in SIGS[:2]:
            self.freeze(d)
        (self.dir / f"portofolio-{SIGS[0]}.json").unlink()
        with self.assertRaises(ValueError) as cm:
            forward.validate(SIGS[1], self.dir, self.prices, self.funds, first_freeze=FIRST, n_paths=5)
        self.assertIn(SIGS[0], str(cm.exception))
        self.assertIn("bolong", str(cm.exception))


def scaled(prices, sym, factor, frm=None):
    """Copy of prices with sym's OHLC x factor from date frm (None = all bars); volume untouched."""
    out = dict(prices)
    df = prices[sym].copy()
    m = df.index >= frm if frm else df.index == df.index
    df.loc[m, ["open", "high", "low", "close"]] *= factor
    out[sym] = df
    return out


class TestCorporateActions(Base):
    def _validate(self, prices, funds=None):
        return forward.validate(SIGS[1], self.dir, prices, funds or self.funds, first_freeze=FIRST, n_paths=5, seed=1)

    def test_freeze_refuses_spike_in_eligible_stock(self):
        bad = scaled(self.prices, "S3", 0.3, "2023-02-01")
        with self.assertRaises(ValueError) as cm:
            forward.freeze(FIRST, self.dir, bad, self.funds, FX, first_freeze=FIRST, sha="x" * 64)
        self.assertIn("S3 2023-02-01", str(cm.exception))
        self.assertEqual(list(self.dir.iterdir()), [])

    def test_validate_refuses_spike_in_held_stock(self):
        self.freeze(SIGS[0])
        self.freeze(SIGS[1])
        held = sorted(forward.load_chain(self.dir, SIGS[:1]) and
                      forward.replay(forward.load_chain(self.dir, SIGS[:1]), sim.Prices(self.prices),
                                     forward.divs_of(self.funds), SIGS[1])["state"].pos)[0]
        self._validate(self.prices)   # clean data passes
        bad = scaled(self.prices, held, 0.3, "2023-05-01")
        with self.assertRaises(ValueError) as cm:
            self._validate(bad)
        self.assertIn(f"{held} 2023-05-01", str(cm.exception))

    def test_freeze_refuses_changed_core_code(self):
        with mock.patch.object(forward, "rules_core_sha256", return_value="b" * 64):
            with self.assertRaises(ValueError) as cm:
                self.freeze(FIRST)
        self.assertIn("DECISIONS", str(cm.exception))
        self.assertEqual(list(self.dir.iterdir()), [])

    def test_current_tree_matches_approved_fingerprint(self):
        self.assertEqual(forward.rules_core_sha256(), forward.APPROVED_CORE_SHA256)

    def test_freeze_records_raw_closes(self):
        f = json.loads(self.freeze(FIRST).read_text(encoding="utf-8"))
        self.assertEqual(f["close_at_freeze"]["S0"], float(self.prices["S0"].loc[FIRST, "close"]))
        self.assertEqual(sorted(f["close_at_freeze"]), f["eligible"])

    def test_split_after_freeze_does_not_distort_return(self):
        """Validate replays entry AND exit from current data only (frozen files hold symbols, never prices
        it trades on), so back-adjusting pre-event bars after a freeze leaves returns unchanged."""
        self.freeze(SIGS[0])
        self.freeze(SIGS[1])
        held = sorted(forward.replay(forward.load_chain(self.dir, SIGS[:1]), sim.Prices(self.prices),
                                     forward.divs_of(self.funds), SIGS[1])["state"].pos)[0]
        ref = self._validate(self.prices)
        # 5:1 split on 2023-05-01 applied by the app: bars before it rescaled, so the whole series is /5
        adj = scaled(self.prices, held, 0.2)
        funds = dict(self.funds)
        funds[held] = dict(funds[held], divs=[{"date": x["date"], "value": x["value"] * 0.2} for x in funds[held]["divs"]])
        got = self._validate(adj, funds)
        self.assertAlmostEqual(got["pooled"]["strategy_total"], ref["pooled"]["strategy_total"], places=9)
        self.assertEqual(got["holdings_by_quarter"], ref["holdings_by_quarter"])
        # the same split left raw (post-event bars /5 only) is refused, not silently scored
        with self.assertRaises(ValueError):
            self._validate(scaled(self.prices, held, 0.2, "2023-05-01"))


class TestValidateReport(unittest.TestCase):
    def test_quarter_boundary(self):
        # bought on the next signal date -> belongs to that quarter only
        orders = [{"date": "2027-04-01", "side": "buy", "sym": "A", "price": 100.0}]
        got = forward.quarter_holdings(orders, ["2027-01-04", "2027-04-01"], "2027-06-30")
        self.assertEqual(got, {"2027-01-04": [], "2027-04-01": ["A"]})

    def test_holdings_and_stop_exits(self):
        prices, funds = long_synthetic()
        first = "2023-01-02"
        sigs = ["2023-01-02", "2023-04-03", "2023-07-03"]
        with tempfile.TemporaryDirectory() as tmp:
            for d in sigs:
                forward.freeze(d, Path(tmp), prices, funds, FX, first_freeze=first, sha="x" * 64)
            chain = forward.load_chain(Path(tmp), sigs)
            top = chain[0]["ranking"][0]
            # S-top falls 20% right after the first buy -> a stop-loss exit
            df = prices[top].copy()
            buy = [x for x in df.index if x > first][0]
            df.loc[df.index > buy, ["open", "high", "low", "close"]] *= 0.9
            df.loc[df.index > df.index[df.index.get_loc(buy) + 1], ["open", "high", "low", "close"]] *= 0.9
            bad = dict(prices)
            bad[top] = df
            # smooth the 10% steps under the 0.70 band (they are < 30%), so no spike refusal
            r = forward.validate(sigs[2], Path(tmp), bad, funds, first_freeze=first, n_paths=5, seed=1)
        self.assertEqual(list(r["holdings_by_quarter"]), sigs)
        self.assertTrue(all(isinstance(v, list) for v in r["holdings_by_quarter"].values()))
        self.assertIn(top, r["holdings_by_quarter"][sigs[0]])
        ex = [x for x in r["stop_exits"] if x["symbol"] == top]
        self.assertTrue(ex)
        self.assertLess(ex[0]["pct"], -0.125 + 0.02)
        self.assertAlmostEqual(ex[0]["pct"], ex[0]["exit"] / ex[0]["entry"] - 1)
        self.assertEqual(set(ex[0]), {"symbol", "buy_date", "date", "entry", "exit", "pct"})
        json.dumps(r, allow_nan=False)


def P(q, st, bt, sf, rm, won):
    return {"quarters_done": q, "strategy_total": st, "benchmark_total": bt, "strategy_final": sf,
            "random_median": rm, "quarters_won": won}


GOOD4, PERP4, BAD4 = P(4, 0.2, 0.1, 120, 110, 3), P(4, 0.2, 0.1, 100, 110, 3), P(4, 0.0, 0.1, 120, 110, 3)


class TestFinalVerdict(unittest.TestCase):
    def test_up_to_4_quarters(self):
        fv = forward.final_verdict
        self.assertEqual(fv(P(3, 0.2, 0.1, 120, 110, 3)), "BELUM")
        self.assertEqual(fv(GOOD4), "LULUS")
        self.assertEqual(fv(PERP4), "PERPANJANG")
        self.assertEqual(fv(BAD4), "GAGAL")

    def test_lulus_at_4_is_final(self):
        self.assertEqual(forward.final_verdict(P(6, -0.5, 0.1, 50, 110, 1), GOOD4), "FINAL: LULUS (kuartal 4)")

    def test_gagal_at_4_is_final(self):
        self.assertEqual(forward.final_verdict(P(8, 0.9, 0.1, 190, 110, 8), BAD4), "FINAL: GAGAL (kuartal 4)")

    def test_extension(self):
        fv = forward.final_verdict
        for q in (5, 6, 7):
            self.assertEqual(fv(P(q, 0.2, 0.1, 120, 110, q), PERP4), "BELUM (perpanjangan)")
        self.assertEqual(fv(P(8, 0.2, 0.1, 120, 110, 4), PERP4), "LULUS")
        self.assertEqual(fv(P(8, 0.2, 0.1, 120, 110, 3), PERP4), "GAGAL")
        self.assertEqual(fv(P(8, 0.2, 0.1, 100, 110, 6), PERP4), "GAGAL")

    def test_8_quarter_verdict_is_final(self):
        fv = forward.final_verdict
        good8, bad8 = P(8, 0.2, 0.1, 120, 110, 5), P(8, 0.2, 0.1, 120, 110, 3)
        self.assertEqual(fv(P(10, -0.5, 0.1, 50, 110, 3), PERP4, good8), "FINAL: LULUS (kuartal 8)")
        self.assertEqual(fv(P(10, 0.9, 0.1, 190, 110, 9), PERP4, bad8), "FINAL: GAGAL (kuartal 8)")


class TestValidateStages(unittest.TestCase):
    """6 frozen quarters on longer synthetic data: the 4-quarter decision is recomputed exactly."""

    def test_at_q4_matches_validate_at_4(self):
        prices, funds = long_synthetic()
        first, sigs = "2023-01-02", ["2023-01-02", "2023-04-03", "2023-07-03", "2023-10-02", "2024-01-01", "2024-04-01"]
        with tempfile.TemporaryDirectory() as tmp:
            for d in sigs:
                forward.freeze(d, Path(tmp), prices, funds, FX, first_freeze=first, sha="x" * 64)
            v4 = forward.validate(sigs[3], Path(tmp), prices, funds, first_freeze=first, n_paths=5, seed=1)
            v6 = forward.validate(sigs[5], Path(tmp), prices, funds, first_freeze=first, n_paths=5, seed=1)
        self.assertEqual(v4["pooled"]["quarters_done"], 4)
        self.assertIsNone(v4["at_q4"])
        self.assertEqual(v6["pooled"]["quarters_done"], 6)
        self.assertEqual(v6["at_q4"], v4["pooled"])
        self.assertIsNone(v6["at_q8"])
        exp = ("BELUM (perpanjangan)" if v4["verdict"] == "PERPANJANG" else f"FINAL: {v4['verdict']} (kuartal 4)")
        self.assertEqual(v6["verdict"], exp)
        self.assertFalse(v6["rules_changed"])


if __name__ == "__main__":
    unittest.main()
