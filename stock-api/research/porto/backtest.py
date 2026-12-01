"""Backtest of the "murah + sehat" rules (pre-registered in docs/DECISIONS.md, 2026-11-30).

`run_backtest` is pure (no I/O); the CLI in research/portofolio.py loads data and writes files.
The gate looks only at the official rules; sensitivities are descriptive and never feed it.
"""
import math

import numpy as np

from porto import sim
from porto.rules import N, N_RANDOM, SEED, backtest_start, liquid, rank, rules_sha256, signal_dates

BIAS_NOTE = ("Bias: tanpa saham delisting (survivorship) dan 35 saham ditambahkan berdasarkan "
             "likuiditas hari ini (DECISIONS 2026-11-20). Backtest = pemeriksaan awal, bukan bukti.")


def gate(strategy_total, benchmark_total, strategy_final, random_median):
    """GAGAL iff excess vs the equal-weight market < 0 AND the strategy is below the random median."""
    if strategy_total - benchmark_total < 0 and strategy_final < random_median:
        return "GAGAL"
    return "LANJUT"


def _clean(x):
    """JSON-safe: NaN/inf -> None, numpy scalars -> python."""
    if isinstance(x, dict):
        return {str(k): _clean(v) for k, v in x.items()}
    if isinstance(x, (list, tuple)):
        return [_clean(v) for v in x]
    if isinstance(x, (np.floating, np.integer)):
        x = x.item()
    if isinstance(x, float) and not math.isfinite(x):
        return None
    return x


def _ranked(df):
    return [str(s) for s in df.index[df["score"].notna()]]


def _stats(r):
    return {"final": list(r["curve"].values())[-1], "total": r["total"], "cagr": r["cagr"],
            "max_dd": r["max_dd"], "costs": r["costs"], "turnover": r["turnover"]}


def _pct(finals, v):
    """Share (0-100) of random paths whose final value is <= the strategy's."""
    return float((np.asarray(finals) <= v).mean() * 100)


def _sens(name, px, dv, rankings, eligible, days, n_paths, seed, **kw):
    r = sim.run(px, dv, rankings, days, **kw)
    paths = sim.random_paths(px, dv, {d: eligible[d] for d in rankings}, days, n_paths=n_paths, seed=seed, **kw)
    st = _stats(r)
    st.update({"name": name, "random_pct": _pct(paths, st["final"]), "random_median": float(np.median(paths))})
    return st


def _window(prices, funds):
    """Official window: first signal with FY2022 coverage .. the last signal date <= the last data
    date (`end`). Only completed quarters lie inside it; bars after `end` form the partial quarter."""
    all_days = sorted({str(d) for df in prices.values() for d in df.index})
    if not all_days:
        raise ValueError("no price data")
    last = all_days[-1]
    cand = signal_dates(all_days, all_days[0], last)
    start = backtest_start(prices, funds, cand)
    if start is None:
        raise ValueError("no signal date has >= 80% FY2022 coverage")
    signals = [d for d in cand if d >= start]
    end = signals[-1]
    if end == start:
        raise ValueError("no completed quarter after the first signal")
    return all_days, last, start, end, signals


def _partial(px, dv, rk, eligible, all_days, start, end, last):
    """Descriptive return of the running quarter end -> last data date (never feeds the gate).
    The sim is causal, so this full-data run equals the official one on days <= end."""
    if last <= end:
        return None
    days = [d for d in all_days if d >= start]
    s = sim.run(px, dv, rk, days)["curve"]
    b = sim.benchmark(px, dv, eligible, days)["curve"]
    sq, bq = s[last] / s[end] - 1, b[last] / b[end] - 1
    return {"from": end, "to": last, "strategy": sq, "benchmark": bq, "excess": sq - bq}


def run_backtest(prices, funds, fx, n_paths=N_RANDOM, seed=SEED, sha=None):
    all_days, last, start, end, signals = _window(prices, funds)
    official = [d for d in signals if d < end]          # signals whose quarter ends by `end`
    days = [d for d in all_days if start <= d <= end]
    px = sim.Prices(prices)
    dv = sim.Divs({s: (f or {}).get("divs") or [] for s, f in funds.items()})

    rk, rk_cheap, rk_healthy, eligible, skipped = {}, {}, {}, {}, {}
    for d in signals:
        df = rank(prices, funds, fx, d)
        rk[d] = _ranked(df)
        eligible[d] = liquid(prices, d)
        if d == end:  # only the descriptive partial quarter trades on this signal
            continue
        skipped[d] = dict(df.attrs.get("skipped") or {})
        rk_cheap[d] = _ranked(rank(prices, funds, fx, d, w_cheap=1.0))
        rk_healthy[d] = _ranked(rank(prices, funds, fx, d, w_cheap=0.0))
    partial = _partial(px, dv, rk, eligible, all_days, start, end, last)
    rk = {d: rk[d] for d in official}
    eligible = {d: eligible[d] for d in official}

    strat = sim.run(px, dv, rk, days)
    bench = sim.benchmark(px, dv, eligible, days)
    paths = sim.random_paths(px, dv, eligible, days, n_paths=n_paths, seed=seed)
    s_stats, b_stats = _stats(strat), _stats(bench)
    r_median = float(np.median(paths))
    verdict = gate(strat["total"], bench["total"], s_stats["final"], r_median)

    sigs = sorted(strat["quarters"])
    exec_of = sim._exec_days(sigs, days)
    quarters = []
    for s in sigs:
        sq, bq = strat["quarters"][s], bench["quarters"][s]
        e = exec_of.get(s)
        quarters.append({
            "signal": s, "strategy": sq, "benchmark": bq, "excess": sq - bq,
            "bought": sorted(o["sym"] for o in strat["orders"] if o["date"] == e and o["side"] == "buy"),
            "sold": sorted(o["sym"] for o in strat["orders"] if o["date"] == e and o["side"] == "sell"),
            "top10": rk[s][:10],
        })
    wins = sum(1 for q in quarters if q["excess"] > 0)

    sens_rk = {d: v for d, v in rk.items() if d[5:7] == "04"}
    sens = [
        _sens("N=3", px, dv, rk, eligible, days, n_paths, seed, n=3),
        _sens("N=8", px, dv, rk, eligible, days, n_paths, seed, n=8),
        _sens("tanpa stop-loss", px, dv, rk, eligible, days, n_paths, seed, stop=None),
        _sens("hanya rebalance April", px, dv, sens_rk, eligible, days, n_paths, seed),
        _sens("hanya skor murah", px, dv, rk_cheap, eligible, days, n_paths, seed),
        _sens("hanya skor sehat", px, dv, rk_healthy, eligible, days, n_paths, seed),
    ]

    strategy = dict(s_stats, curve=strat["curve"], n=N)
    benchmark = dict(b_stats, curve=bench["curve"])
    total_skipped = {k: sum(v.get(k, 0) for v in skipped.values()) for k in ("no_fund", "loss_or_neg_equity", "der")}
    out = {
        "rules_sha256": sha or rules_sha256(), "start": start, "end": end, "data_end": last,
        "strategy": strategy, "benchmark": benchmark,
        "random_pct": _pct(paths, s_stats["final"]), "random_median": r_median,
        "quarters": quarters, "quarters_won": wins, "quarters_complete": len(quarters),
        "partial_quarter": partial,
        "gate": verdict, "sensitivity": sens,
        "skipped": {"total": total_skipped, "per_signal": skipped},
        "n_paths": n_paths, "seed": seed, "bias_note": BIAS_NOTE,
    }
    return _clean(out)


def _p(x, d=1):
    return "n/a" if x is None else f"{x * 100:+.{d}f}%"


def summary(res):
    s, b = res["strategy"], res["benchmark"]
    L = [f"Backtest murah+sehat {res['start']} .. {res['end']} (kuartal selesai; data s.d. {res['data_end']})  "
         f"(sha256 aturan {res['rules_sha256'][:12]})",
         f"Strategi : total {_p(s['total'])}  CAGR {_p(s['cagr'])}  drawdown maks {_p(s['max_dd'])}  "
         f"biaya {s['costs']:.2f}  turnover {s['turnover']:.2f}x",
         f"Pasar rata-rata: total {_p(b['total'])}  CAGR {_p(b['cagr'])}  drawdown maks {_p(b['max_dd'])}",
         f"Portofolio acak ({res['n_paths']} jalur): median akhir {res['random_median']:.1f}, "
         f"strategi di persentil {res['random_pct']:.0f}",
         f"Kuartal menang vs pasar rata-rata: {res['quarters_won']} dari {res['quarters_complete']} (hanya kuartal selesai)",
         "Per kuartal:"]
    for q in res["quarters"]:
        L.append(f"  {q['signal']}  strategi {_p(q['strategy'])}  pasar {_p(q['benchmark'])}  "
                 f"excess {_p(q['excess'])}")
    pq = res.get("partial_quarter")
    if pq:
        L.append(f"  {pq['from']} .. {pq['to']}  strategi {_p(pq['strategy'])}  pasar {_p(pq['benchmark'])}  "
                 f"excess {_p(pq['excess'])}  (parsial, deskriptif — tidak masuk gerbang)")
    L.append("Sensitivitas (deskriptif, tidak mengubah aturan resmi):")
    for x in res["sensitivity"]:
        L.append(f"  {x['name']:<22} total {_p(x['total'])}  CAGR {_p(x['cagr'])}  "
                 f"persentil acak {x['random_pct']:.0f}")
    sk = res["skipped"]["total"]
    L.append(f"Dilewati (jumlah saham-tanggal): tanpa data fundamental {sk['no_fund']}, "
             f"rugi/ekuitas negatif {sk['loss_or_neg_equity']}, DER > 2 {sk['der']}")
    L.append(f"GERBANG: {res['gate']}")
    L.append(res["bias_note"])
    return "\n".join(L)
