"""Local OHLCV loading and Yahoo fundamentals/dividends/USDIDR fetch + cache."""
import json
import sys
import time
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pandas as pd

FUND_TYPES = ["NetIncome", "TotalRevenue", "StockholdersEquity", "OrdinarySharesNumber", "TotalDebt",
              "TotalAssets", "CurrentAssets", "CurrentLiabilities", "OperatingCashFlow", "GrossProfit",
              "EBITDA", "EBIT", "RetainedEarnings", "TotalLiabilitiesNetMinorityInterest",
              "CashAndCashEquivalents", "CashFlowsfromusedinOperatingActivitiesDirect"]
DIRECT = "CashFlowsfromusedinOperatingActivitiesDirect"
UA = "Mozilla/5.0 (compatible; idx-stock-api/1.0)"
WIB = timezone(timedelta(hours=7))
CACHE_DIR = Path("research/out/portofolio/fund")
PAUSE = 1.0


def load_prices(data_dir):
    out = {}
    for f in sorted(Path(data_dir).glob("*.json")):
        raw = json.loads(f.read_text(encoding="utf-8"))
        rows = raw.get("prices") or []
        if not rows:
            continue
        df = pd.DataFrame(rows)
        df = df.set_index("date").sort_index()[["open", "high", "low", "close", "volume"]].astype(float)
        out[raw.get("symbol") or f.stem] = df
    return out


def parse_timeseries(raw):
    currency, annual = "", {}
    for res in raw.get("timeseries", {}).get("result") or []:
        for t in FUND_TYPES:
            rows = res.get("annual" + t)
            if not rows:
                continue
            pts = []
            for r in rows:
                if not r:
                    continue
                pts.append({"date": r["asOfDate"], "value": float(r["reportedValue"]["raw"])})
                if not currency:
                    currency = r.get("currencyCode") or ""
            annual[t] = sorted(pts, key=lambda p: p["date"])
    if not annual.get("OperatingCashFlow") and annual.get(DIRECT):
        annual["OperatingCashFlow"] = annual[DIRECT]
    return {"currency": currency, "annual": annual}


def _day(ts):
    return datetime.fromtimestamp(ts, WIB).strftime("%Y-%m-%d")


def _chart_result(raw):
    res = (raw.get("chart") or {}).get("result") or []
    if not res:
        raise ValueError("no chart data")
    return res[0]


def parse_chart_divs(raw):
    ev = (_chart_result(raw).get("events") or {}).get("dividends") or {}
    return sorted(({"date": _day(d["date"]), "value": float(d["amount"])} for d in ev.values()),
                  key=lambda d: d["date"])


def parse_chart_close(raw):
    r = _chart_result(raw)
    closes = r["indicators"]["quote"][0]["close"]
    pts = {_day(ts): c for ts, c in zip(r.get("timestamp") or [], closes) if c is not None}
    return pd.Series(pts, dtype=float).sort_index()


def _get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.load(resp)


def _chart_url(ysym, events=""):
    return f"https://query1.finance.yahoo.com/v8/finance/chart/{ysym}?range=8y&interval=1d" + events


def _fresh(path, ttl_days):
    try:
        c = json.loads(path.read_text(encoding="utf-8"))
        age = datetime.now(timezone.utc) - datetime.fromisoformat(c["fetched"])
        return c, age < timedelta(days=ttl_days)
    except (OSError, ValueError, KeyError):
        return None, False


def _cached(path, ttl_days, fetch):
    cache, fresh = _fresh(path, ttl_days)
    if fresh:
        return cache
    time.sleep(PAUSE)
    try:
        out = fetch()
    except Exception as e:  # network/parse failure: fall back to the stale cache
        print(f"fetch failed for {path.stem}: {e}", file=sys.stderr)
        return cache
    out["fetched"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(out), encoding="utf-8")
    return out


def load_fund(sym, cache_dir, ttl_days=7):
    def fetch():
        types = ",".join("annual" + t for t in FUND_TYPES)
        p1 = int(datetime(2015, 1, 1, tzinfo=timezone.utc).timestamp())
        url = ("https://query2.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/"
               f"{sym}.JK?type={types}&period1={p1}&period2={int(time.time())}")
        f = parse_timeseries(_get(url))
        time.sleep(PAUSE)
        f["divs"] = parse_chart_divs(_get(_chart_url(sym + ".JK", "&events=div")))
        return f
    return _cached(Path(cache_dir) / f"{sym}.json", ttl_days, fetch)


def load_fx(cache_dir, ttl_days=7):
    def fetch():
        return {"close": {d: v for d, v in parse_chart_close(_get(_chart_url("USDIDR=X"))).items()}}
    c = _cached(Path(cache_dir) / "USDIDR.json", ttl_days, fetch)
    if c is None:
        return pd.Series(dtype=float)
    return pd.Series(c["close"], dtype=float).sort_index()


def snapshot(cache_dir, out):
    out = Path(out)
    if out.exists():
        raise FileExistsError(out)
    snap = {f.stem: json.loads(f.read_text(encoding="utf-8")) for f in sorted(Path(cache_dir).glob("*.json"))}
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(snap), encoding="utf-8")
