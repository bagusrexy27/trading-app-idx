"""Research-side split repair for the "murah + sehat" backtest.

The app's incremental updater never re-adjusts bars stored before a split, so data/*.json can
hold impossible one-day moves. `scan` finds them; `repair` swaps a flagged symbol's frame for
Yahoo's full (split-adjusted) history, restricted to the stored dates, when Yahoo shows no
impossible move at the flagged dates, and otherwise back-adjusts the stored bars by the observed
ratio (`adjust_divs` does the same to dividends). Nothing here writes to data/ — the app data
stays as is.
"""
import time
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd

from porto import data

LOW, HIGH = 0.70, 1.40          # one-day close ratio outside this band is impossible on IDX
CACHE_DIR = Path("research/out/portofolio/prices")
TTL_DAYS = 7
COLS = ["open", "high", "low", "close", "volume"]


def _moves(sym, df):
    c = df["close"].astype(float)
    prev = c.shift(1)
    r = c / prev
    bad = (prev > 0) & ((r < LOW) | (r > HIGH))
    return [{"symbol": sym, "date": str(d), "prev_close": float(prev[d]), "close": float(c[d]),
             "ratio": float(r[d])} for d in c.index[bad.to_numpy()]]


def scan(prices):
    """Every one-day close move with close_t / close_{t-1} < 0.70 or > 1.40."""
    out = []
    for sym in sorted(prices):
        out += _moves(sym, prices[sym])
    return out


def parse_chart_ohlcv(raw):
    """Yahoo v8 chart JSON -> DataFrame indexed by WIB date (rows without a close dropped)."""
    r = data._chart_result(raw)
    q = r["indicators"]["quote"][0]
    rows = {}
    for i, ts in enumerate(r.get("timestamp") or []):
        c = q["close"][i]
        if c is None:
            continue
        def val(k, fb):
            v = (q.get(k) or [None] * (i + 1))[i]
            return float(v) if v is not None else fb
        rows[data._day(ts)] = {"open": val("open", c), "high": val("high", c), "low": val("low", c),
                               "close": float(c), "volume": val("volume", 0.0)}
    df = pd.DataFrame.from_dict(rows, orient="index", columns=COLS)
    return df.sort_index()


def _chart_url(sym):
    p1 = int(datetime(2020, 1, 1, tzinfo=timezone.utc).timestamp())
    return (f"https://query1.finance.yahoo.com/v8/finance/chart/{sym}.JK?period1={p1}"
            f"&period2={int(time.time())}&interval=1d")


def load_yahoo(sym, cache_dir=CACHE_DIR, ttl_days=TTL_DAYS):
    """Full daily OHLCV from Yahoo, cached 7 days; None when neither fetch nor cache works."""
    def fetch():
        df = parse_chart_ohlcv(data._get(_chart_url(sym)))
        return {"bars": {d: [float(x) for x in row] for d, row in zip(df.index, df[COLS].to_numpy())}}
    c = data._cached(Path(cache_dir) / f"{sym}.json", ttl_days, fetch)
    if not c or not c.get("bars"):
        return None
    df = pd.DataFrame.from_dict(c["bars"], orient="index", columns=COLS)
    return df.sort_index()


def _rel(a, b):
    m = (b > 0) & a.notna()
    return float(((a[m] / b[m]) - 1).abs().max()) if m.any() else None


def _align(stored, yahoo):
    """Yahoo bars on exactly the stored dates. A stored date Yahoo lacks keeps the stored bar,
    scaled by the Yahoo/stored close ratio of the nearest earlier common date (later if none)."""
    common = stored.index.intersection(yahoo.index)
    out = yahoo.loc[common, COLS].reindex(stored.index)
    missing = out.index[out["close"].isna()]
    if len(missing) and len(common):
        f = (yahoo.loc[common, "close"] / stored.loc[common, "close"]).replace([np.inf, -np.inf], np.nan)
        f = f.reindex(stored.index).ffill().bfill()
        for d in missing:
            k = float(f[d]) if pd.notna(f[d]) else 1.0
            row = stored.loc[d, COLS].astype(float).copy()
            row[["open", "high", "low", "close"]] *= k
            out.loc[d] = row
    return out.astype(float), len(missing)


def ratio_adjust(df, moves):
    """Back-adjust an unadjusted corporate action: every bar before an event date gets OHLC x ratio
    and volume / ratio (ratio = close_t / close_{t-1} of the event), so the event-day return is 0%.
    Several events compound (latest to earliest); the date set is unchanged."""
    out = df[COLS].astype(float).copy()
    for m in sorted(moves, key=lambda m: m["date"], reverse=True):
        before = out.index < m["date"]
        out.loc[before, ["open", "high", "low", "close"]] *= m["ratio"]
        out.loc[before, "volume"] /= m["ratio"]
    return out


def _div_factor(d, moves):
    f = 1.0
    for m in moves:
        if d < m["date"]:
            f *= m["ratio"]
    return f


def adjust_divs(funds, rep):
    """Dividends (per share, by ex date) of every "adjusted_by_ratio" symbol: an ex date before an
    event is multiplied by that event's ratio (compounded). Returns a new funds dict; the counts
    go into the report as `divs_adjusted`. Yahoo-repaired symbols are left as fetched."""
    out = dict(funds)
    for sym in rep.get("adjusted_by_ratio") or []:
        e = rep["symbols"][sym]
        f = funds.get(sym)
        n = 0
        if f and f.get("divs"):
            divs = []
            for r in f["divs"]:
                k = _div_factor(r["date"], e["moves"])
                n += k != 1.0
                divs.append(dict(r, value=float(r["value"]) * k))
            out[sym] = dict(f, divs=divs)
        e["divs_adjusted"] = n
    return out


def repair(prices, flagged, cache_dir=CACHE_DIR, fetch=None):
    """Return (prices_fixed, report). `fetch(sym) -> DataFrame | None` is injectable (tests);
    the default reads Yahoo through the 7-day cache in `cache_dir`. Unflagged symbols are passed
    through untouched. A flagged symbol gets Yahoo's series ("repaired") when that series, on
    the stored dates, has no impossible move at any flagged date; otherwise (Yahoo also jumps,
    or cannot be fetched) the stored bars are back-adjusted by the observed ratios
    ("adjusted_by_ratio"; controller ruling 2026-12-01: a move outside the IDX band is an
    unadjusted corporate action). `adjust_divs` then fixes the dividends of those symbols."""
    fetch = fetch or (lambda s: load_yahoo(s, cache_dir))
    by_sym = {}
    for m in flagged:
        by_sym.setdefault(m["symbol"], []).append(m)
    fixed = dict(prices)
    rep = {"band": [LOW, HIGH], "flagged_moves": len(flagged), "symbols": {},
           "repaired": [], "adjusted_by_ratio": [], "yahoo_unverified": [], "fetch_error": []}

    def by_ratio(sym, entry):
        entry["action"] = "adjusted_by_ratio"
        rep["adjusted_by_ratio"].append(sym)
        fixed[sym] = ratio_adjust(prices[sym], entry["moves"])

    for sym in sorted(by_sym):
        moves = by_sym[sym]
        entry = {"moves": moves}
        rep["symbols"][sym] = entry
        stored = prices.get(sym)
        if stored is None:
            entry.update(action="missing", yahoo="not_fetched")
            continue
        try:
            y = fetch(sym)
            err = None if y is not None and not y.empty else "no Yahoo data"
        except Exception as e:  # noqa: BLE001 — any fetch failure falls back to the ratio
            y, err = None, str(e)
        if err:
            entry.update(yahoo="fetch_error", error=err)
            rep["fetch_error"].append(sym)
            by_ratio(sym, entry)
            continue
        cand, filled = _align(stored, y)
        dates = {m["date"] for m in moves}
        still = [m for m in _moves(sym, cand) if m["date"] in dates]
        first, last_ev = min(dates), max(dates)
        before, after = stored.index < first, stored.index >= last_ev
        sc, yc = stored["close"].astype(float), cand["close"]
        entry.update({
            "max_rel_diff_before": _rel(yc[before], sc[before]),   # ~ the adjustment Yahoo applied
            "max_rel_diff_after": _rel(yc[after], sc[after]),      # should be ~0: same bars post-event
            "implied_factor": float((sc[before] / yc[before]).median()) if before.any() else None,
            "filled_missing": filled,
            "other_moves_in_yahoo": [m for m in _moves(sym, cand) if m["date"] not in dates],
        })
        if still:
            entry.update(yahoo="unverified", yahoo_moves=still)
            rep["yahoo_unverified"].append(sym)
            by_ratio(sym, entry)
            continue
        entry.update(action="repaired", yahoo="adjusted")
        rep["repaired"].append(sym)
        fixed[sym] = cand[COLS]
    return fixed, rep


def _pf(x):
    return "n/a" if x is None else f"{x * 100:.1f}%"


def summary(rep):
    L = [f"Perbaikan split (sisi riset): {rep['flagged_moves']} lonjakan mustahil "
         f"(rasio < {LOW:.2f} atau > {HIGH:.2f}) di {len(rep['symbols'])} saham; "
         f"diganti data Yahoo {len(rep['repaired'])}, disesuaikan dengan rasio {len(rep['adjusted_by_ratio'])} "
         f"(Yahoo tak tersesuaikan {len(rep['yahoo_unverified'])}, gagal ambil {len(rep['fetch_error'])}). "
         f"data/*.json tidak diubah."]
    for sym, e in rep["symbols"].items():
        mv = ", ".join(f"{m['date']} {m['prev_close']:g}->{m['close']:g} (x{m['ratio']:.4f})" for m in e["moves"])
        extra = f"; Yahoo {e.get('yahoo')}"
        if "divs_adjusted" in e:
            extra += f"; dividen disesuaikan {e['divs_adjusted']}"
        L.append(f"  {sym:<6} {e['action']:<17} {mv}{extra}")
    return "\n".join(L)
