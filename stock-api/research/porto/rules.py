"""Rules and point-in-time fundamentals for the "murah + sehat" portfolio research.

Ported from research/rapor/fundamentals.go: a report is public LAG_DAYS after
its period end; anything missing or undefined yields NaN, never an exception.
"""
import hashlib
import math
from datetime import date, timedelta
from pathlib import Path

import pandas as pd


NAN = float("nan")

LAG_DAYS = 90
N = 5
BUFFER = 10
MIN_TURNOVER = 2e9
MIN_BARS = 120
TURNOVER_BARS = 60
MAX_DER = 2.0
BUY_COST = 0.0015
SELL_COST = 0.0025
DIV_NET = 0.90
STOP = 0.125
W_CHEAP = 0.5
N_RANDOM = 1000
SEED = 20261130


def _isnan(x):
    return x is None or (isinstance(x, float) and math.isnan(x))


def ratio(a, b):
    if _isnan(a) or _isnan(b) or b == 0:
        return NAN
    return a / b


def annual(fund, typ, d, back=0):
    """Value of report `typ` public on date d (back=1: the one before); NaN if none."""
    rows = (fund.get("annual") or {}).get(typ) or []
    k = -1
    for j, r in enumerate(rows):
        try:
            pub = date.fromisoformat(r["date"]) + timedelta(days=LAG_DAYS)
        except (ValueError, KeyError, TypeError):
            continue
        if pub.isoformat() <= d:
            k = j
    k -= back
    if k < 0:
        return NAN
    return float(rows[k]["value"])


def fx_at(fx, d):
    """Latest USDIDR on or before d; NaN if none."""
    if len(fx) == 0:
        return NAN
    s = fx[fx.index <= d]
    if len(s) == 0:
        return NAN
    return float(s.iloc[-1])


def _fscore(g):
    def roa(b):
        return ratio(g("NetIncome", b), g("TotalAssets", b))

    def cr(b):
        return ratio(g("CurrentAssets", b), g("CurrentLiabilities", b))

    def lev(b):
        return ratio(g("TotalDebt", b), g("TotalAssets", b))

    def gm(b):
        return ratio(g("GrossProfit", b), g("TotalRevenue", b))

    def at(b):
        return ratio(g("TotalRevenue", b), g("TotalAssets", b))

    tests = [
        (roa(0), 0.0), (g("OperatingCashFlow", 0), 0.0), (roa(0), roa(1)),
        (g("OperatingCashFlow", 0), g("NetIncome", 0)),
        (lev(1), lev(0)), (cr(0), cr(1)),
        (g("OrdinarySharesNumber", 1) + 1, g("OrdinarySharesNumber", 0)),
        (gm(0), gm(1)), (at(0), at(1)),
    ]
    score = 0.0
    for a, b in tests:
        if _isnan(a) or _isnan(b):
            return NAN
        if a > b:
            score += 1
    return score


def metrics(fund, close, fx, d):
    g = lambda typ, back=0: annual(fund, typ, d, back)  # noqa: E731
    usd = fund.get("currency") == "USD"
    px = close / fx if usd and not _isnan(fx) and fx != 0 else (NAN if usd else close)
    shares = g("OrdinarySharesNumber")
    ni, eq = g("NetIncome"), g("StockholdersEquity")
    is_fin = not (fund.get("annual") or {}).get("CurrentAssets")

    ebitda_ev = NAN
    if not is_fin:
        mcap = px * shares
        ev = mcap + g("TotalDebt") - g("CashAndCashEquivalents")
        if not _isnan(ev) and ev > 0:
            ebitda_ev = ratio(g("EBITDA"), ev)

    return {
        "ey": ratio(ratio(ni, shares), px),
        "by": ratio(ratio(eq, shares), px),
        "ebitda_ev": ebitda_ev,
        "roe": ratio(ni, eq),
        "roa": ratio(ni, g("TotalAssets")),
        "fscore": _fscore(g),
        "der": ratio(g("TotalDebt"), eq),
        "is_fin": is_fin,
        "ni": ni,
        "eq": eq,
    }


CHEAP_COLS = ["ey", "by", "ebitda_ev"]
HEALTHY_COLS = ["roe", "roa", "fscore"]
METRIC_COLS = ["ey", "by", "ebitda_ev", "roe", "roa", "fscore", "der", "is_fin", "ni", "eq"]
SIGNAL_MONTHS = (1, 4, 7, 10)
BACKTEST_COVERAGE = 0.8
BACKTEST_MIN_FY = 2022


def signal_dates(trading_days, start, end):
    """First trading day of each Jan/Apr/Jul/Oct within [start, end]."""
    out, seen = [], set()
    for d in sorted(trading_days):
        if d < start or d > end:
            continue
        ym = (d[:4], d[5:7])
        if int(ym[1]) in SIGNAL_MONTHS and ym not in seen:
            seen.add(ym)
            out.append(d)
    return out


def liquid(prices, d):
    """Stocks with >= MIN_BARS bars up to d and median 60-bar turnover >= MIN_TURNOVER."""
    out = []
    for sym, df in prices.items():
        n = int(df.index.searchsorted(d, side="right"))
        if n < MIN_BARS:
            continue
        tail = df.iloc[max(0, n - TURNOVER_BARS):n]
        if float((tail["close"] * tail["volume"]).median()) >= MIN_TURNOVER:
            out.append(sym)
    return out


def _last_close(df, d):
    n = int(df.index.searchsorted(d, side="right"))
    return float(df["close"].iloc[n - 1])


def _pct_mean(df, cols):
    pct = pd.concat([df[c].rank(pct=True) for c in cols], axis=1)
    return pct.mean(axis=1, skipna=True)  # NaN only when every percentile is NaN


def rank(prices, funds, fx, d, w_cheap=W_CHEAP):
    """Universe steps 1-4 plus murah+sehat percentile score, sorted best first."""
    skipped = {"no_fund": 0, "loss_or_neg_equity": 0, "der": 0}
    fxd = fx_at(fx, d)
    rows_, syms = [], []
    for sym in liquid(prices, d):
        f = funds.get(sym)
        if f is None:
            skipped["no_fund"] += 1
            continue
        m = metrics(f, _last_close(prices[sym], d), fxd, d)
        if _isnan(m["ni"]) or _isnan(m["eq"]):
            skipped["no_fund"] += 1
            continue
        if m["ni"] <= 0 or m["eq"] <= 0:
            skipped["loss_or_neg_equity"] += 1
            continue
        if not m["is_fin"] and (_isnan(m["der"]) or m["der"] > MAX_DER):
            skipped["der"] += 1
            continue
        syms.append(sym)
        rows_.append(m)
    df = pd.DataFrame(rows_, index=syms, columns=METRIC_COLS)
    for c in CHEAP_COLS + HEALTHY_COLS:
        df[c] = df[c].astype(float)
    df["cheap"] = _pct_mean(df, CHEAP_COLS) if len(df) else pd.Series(dtype=float)
    df["healthy"] = _pct_mean(df, HEALTHY_COLS) if len(df) else pd.Series(dtype=float)
    both = w_cheap * df["cheap"] + (1 - w_cheap) * df["healthy"]
    df["score"] = both.where(df["cheap"].notna() & df["healthy"].notna(),
                             df["cheap"].where(df["cheap"].notna(), df["healthy"]))
    df = df.sort_values("score", ascending=False, na_position="last", kind="stable")
    df.attrs["skipped"] = skipped
    return df


def _public_fy(fund, d):
    """Period-end year of the latest NetIncome report public on d; None if none."""
    best = None
    for r in ((fund or {}).get("annual") or {}).get("NetIncome") or []:
        try:
            pe = date.fromisoformat(r["date"])
        except (ValueError, KeyError, TypeError):
            continue
        if (pe + timedelta(days=LAG_DAYS)).isoformat() <= d and (best is None or pe.year > best):
            best = pe.year
    return best


def backtest_start(prices, funds, d_list):
    """First d where >= 80% of liquid(d) have a public annual report of FY2022 or later."""
    for d in d_list:
        liq = liquid(prices, d)
        if not liq:
            continue
        ok = sum(1 for s in liq if (_public_fy(funds.get(s), d) or 0) >= BACKTEST_MIN_FY)
        if ok / len(liq) >= BACKTEST_COVERAGE:
            return d
    return None


def _hash_files():
    """Code that defines the rules: porto/*.py without tests, plus research/portofolio.py."""
    research = Path(__file__).resolve().parent.parent
    files = [f for f in (research / "porto").glob("*.py") if not f.name.startswith("test_")]
    cli = research / "portofolio.py"
    if cli.exists():
        files.append(cli)
    return files


def rules_sha256():
    """sha256 over the rule files (CRLF -> LF), concatenated in sorted path order (relative to stock-api/)."""
    base = Path(__file__).resolve().parent.parent.parent
    h = hashlib.sha256()
    def key(f):
        try:
            return f.relative_to(base).as_posix()
        except ValueError:
            return f.as_posix()

    for f in sorted(_hash_files(), key=key):
        h.update(f.read_bytes().replace(b"\r\n", b"\n"))
    return h.hexdigest()
