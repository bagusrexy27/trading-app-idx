"""Forward test of the "murah + sehat" rules (spec §8): freeze, validate, picks.

A freeze happens at the signal-day close, so it stores the DECISION INPUTS (ranking, top 10,
universe with scores, the eligible set for the benchmark/random paths, the planned sells) and the
paper portfolio at that close. Fills and every later state are never stored as truth: `replay`
rebuilds them from the frozen rankings with the same `sim.exec_day`/`sim.daily` steps as
`sim.run`, so the forward test uses the backtest engine.
"""
import hashlib
import json
import math
import re
from datetime import datetime
from pathlib import Path

import numpy as np

from porto import sim, splits
from porto.backtest import BIAS_NOTE, _clean, _pct, _ranked
from porto.data import WIB
from porto.rules import (BUFFER, N, N_RANDOM, SEED, STOP, _public_fy, liquid, rank, rules_sha256,
                         signal_dates)

FORWARD_START = "2027-01-01"
START_VALUE = 100.0
REPLAY_NOTE = "Isi ulang dari harga Yahoo; revisi data dapat menggeser angka sedikit."
HOLD_RULE = "pegang ±3 bulan, stop-loss 12,5% dari harga beli"
FORWARD_NOT_STARTED = "Belum terbukti — uji maju mulai Jan 2027"
FIRST_FREEZE_UNKNOWN = "Januari 2027 (hari bursa pertama)"
CLOSE_FINAL = "16:15"
_FROZEN_RE = re.compile(r"^portofolio-(\d{4}-\d{2}-\d{2})\.json$")
CORE_FILES = ("backtest.py", "data.py", "rules.py", "sim.py")   # the code that decides scores and fills
APPROVED_CORE_SHA256 = "4c0a024c1b2605e8e71df5e239ea449921f220c4f18cd79f9704550604cf7fb7"   # DECISIONS 2026-12-01
RULES_CHANGED = "TIDAK SAH — aturan berubah: "
RULES_WARNING = ("Peringatan: kode aturan (rules.py, sim.py, data.py, backtest.py) berbeda antar-freeze "
                 "atau dengan kode sekarang; hasil uji maju ini tidak sah sebagai bukti.")


def rules_core_sha256():
    """sha256 over exactly porto/{backtest,data,rules,sim}.py (sorted, CRLF -> LF): the code that
    decides scores and fills. Unlike rules_sha256 it ignores forward.py and the CLI."""
    base = Path(__file__).resolve().parent
    h = hashlib.sha256()
    for name in sorted(CORE_FILES):
        h.update((base / name).read_bytes().replace(b"\r\n", b"\n"))
    return h.hexdigest()


def spikes(prices, syms, lo=None, hi=None):
    """Impossible one-day moves (splits.LOW/HIGH band) of `syms` with lo <= date <= hi, as 'SYM date'."""
    out = []
    for sym in sorted(syms):
        if sym in prices:
            out += [f"{m['symbol']} {m['date']}" for m in splits._moves(sym, prices[sym])
                    if (lo is None or m["date"] >= lo) and (hi is None or m["date"] <= hi)]
    return out


def _refuse_spikes(found, what):
    if found:
        raise ValueError(f"lonjakan harga mustahil (aksi korporasi belum disesuaikan) pada {what}: "
                         + ", ".join(found) + "; perbaiki data (update/backfill di app) lalu ulangi")


# ── calendar ─────────────────────────────────────────────────────────────────

def trading_days(prices):
    return sorted({str(d) for df in prices.values() for d in df.index})


def all_signals(days):
    return signal_dates(days, days[0], days[-1]) if days else []


def first_freeze(days):
    """FIRST_FREEZE: the first signal date >= 2027-01-01 in the data; None if the data is not there yet."""
    s = signal_dates(days, FORWARD_START, days[-1]) if days else []
    return s[0] if s else None


_first_freeze_of = first_freeze   # the freeze/validate/picks parameter shadows the name


def divs_of(funds):
    return sim.Divs({s: (f or {}).get("divs") or [] for s, f in funds.items()})


def frozen_path(frozen_dir, d):
    return Path(frozen_dir) / f"portofolio-{d}.json"


def frozen_dates(frozen_dir):
    out = []
    for f in Path(frozen_dir).glob("portofolio-*.json"):
        m = _FROZEN_RE.match(f.name)
        if m:
            out.append(m.group(1))
    return sorted(out)


def load_chain(frozen_dir, dates):
    """Frozen files for `dates` (in order); raises naming every missing date."""
    missing = [d for d in dates if not frozen_path(frozen_dir, d).exists()]
    if missing:
        raise ValueError("freeze sebelumnya tidak ada: " + ", ".join(missing) +
                         " (rantai uji maju harus lengkap)")
    return [json.loads(frozen_path(frozen_dir, d).read_text(encoding="utf-8")) for d in dates]


# ── replay ───────────────────────────────────────────────────────────────────

def replay(frozen, prices, divs, until):
    """Paper portfolio from START_VALUE at the first freeze's close up to `until` (inclusive):
    exec_day with each freeze's ranking on the trading day after it, daily otherwise — the
    same loop as sim.run. Returns {state, curve, orders, quarters} (quarters as in sim.run)."""
    px = prices if isinstance(prices, sim.Prices) else sim.Prices(prices)
    dv = divs if isinstance(divs, sim.Divs) else sim.Divs(divs)
    state = sim.State(cash=START_VALUE)
    if not frozen:
        return {"state": state, "curve": {}, "orders": [], "quarters": {}}
    rankings = {f["date"]: f["ranking"] for f in frozen}
    start = min(rankings)
    days = sorted({d for sym in px._dates for d in px._dates[sym] if start <= d <= until})
    exec_of = sim._exec_days(rankings, days)
    signal_on = {e: s for s, e in exec_of.items()}
    orders, curve = [], {}
    for day in days:
        s = signal_on.get(day)
        if s is not None:
            sim.exec_day(state, rankings[s], px, dv, day, orders=orders)
        else:
            sim.daily(state, px, dv, day, orders=orders)
        curve[day] = sim.value(state, px, day)
    summ = sim._summary(curve, orders, state.costs, exec_of.keys(), days, START_VALUE) if days else {"quarters": {}}
    return {"state": state, "curve": curve, "orders": orders, "quarters": summ["quarters"]}


# ── rows ─────────────────────────────────────────────────────────────────────

def _f(x, nd):
    if x is None:
        return None
    x = float(x)
    return round(x, nd) if math.isfinite(x) else None


def _inv(x):
    x = float(x)
    return 1 / x if math.isfinite(x) and x != 0 else float("nan")


def pick_row(sym, r, fund, d):
    """The row the app shows: per = 1/ey, pbv = 1/by; NaN -> None."""
    return {"symbol": sym, "score": _f(r["score"], 4), "cheap": _f(r["cheap"], 4), "healthy": _f(r["healthy"], 4),
            "per": _f(_inv(r["ey"]), 2), "pbv": _f(_inv(r["by"]), 2), "ebitda_ev": _f(r["ebitda_ev"], 4),
            "roe": _f(r["roe"], 4), "der": _f(r["der"], 4), "fy": _public_fy(fund, d)}


def _universe_row(sym, r, fund, d):
    row = pick_row(sym, r, fund, d)
    row.update({k: _f(r[k], 6) for k in ("ey", "by", "roa", "fscore")})
    row["is_fin"] = bool(r["is_fin"])
    return row


# ── freeze ───────────────────────────────────────────────────────────────────

def _check_final(d, now):
    now = now or datetime.now(WIB)
    today = now.strftime("%Y-%m-%d")
    if d > today or (d == today and now.strftime("%H:%M") < CLOSE_FINAL):
        raise ValueError(f"candle {d} belum final (freeze hanya setelah {CLOSE_FINAL} WIB)")


def _check_data_final(d, data_dir, syms):
    """Every price file used must have been written after the d close (16:15 WIB)."""
    cutoff = datetime.fromisoformat(f"{d}T{CLOSE_FINAL}:00+07:00").timestamp()
    stale = []
    for sym in sorted(syms):
        f = Path(data_dir) / f"{sym}.json"
        if not f.exists() or f.stat().st_mtime <= cutoff:
            stale.append(sym)
    if stale:
        more = f" (+{len(stale) - 5} lagi)" if len(stale) > 5 else ""
        raise ValueError(f"data {len(stale)} saham belum final untuk {d}: {', '.join(stale[:5])}{more} "
                         f"ditulis sebelum {CLOSE_FINAL} WIB; jalankan update-all setelah penutupan")


def check_freeze_date(d, days, first_freeze=None):
    """Raise unless d is a signal date on or after FIRST_FREEZE; returns FIRST_FREEZE."""
    if d not in all_signals(days):
        raise ValueError(f"{d} bukan tanggal sinyal (hari bursa pertama Jan/Apr/Jul/Okt di data)")
    ff = first_freeze or _first_freeze_of(days)
    if ff is None or d < ff:
        raise ValueError(f"{d} sebelum freeze pertama ({ff or FIRST_FREEZE_UNKNOWN}); uji maju mulai Jan 2027")
    return ff


def freeze(d, frozen_dir, prices, funds, fx, first_freeze=None, sha=None, now=None, data_dir=None):
    """Freeze the decision at signal date d; refuses a non-signal date, a date before FIRST_FREEZE,
    an existing file, a candle or price file that is not final yet (files checked when data_dir is
    given), or a missing earlier freeze. Returns the written path."""
    days = trading_days(prices)
    ff = check_freeze_date(d, days, first_freeze)
    if rules_core_sha256() != APPROVED_CORE_SHA256:
        raise ValueError("kode aturan berubah dari yang disetujui (rules_core_sha256 "
                         f"{rules_core_sha256()[:12]}… != {APPROVED_CORE_SHA256[:12]}…); aturan baru perlu "
                         "persetujuan baru yang dicatat di docs/DECISIONS.md sebelum freeze")
    out = frozen_path(frozen_dir, d)
    if out.exists():
        raise FileExistsError(f"{out} sudah ada; freeze tidak pernah ditimpa")
    _check_final(d, now)
    if data_dir is not None:
        _check_data_final(d, data_dir, prices)
    prev = [s for s in all_signals(days) if ff <= s < d]
    chain = load_chain(frozen_dir, prev)

    px, dv = sim.Prices(prices), divs_of(funds)
    state = replay(chain, px, dv, d)["state"] if chain else sim.State(cash=START_VALUE)
    elig = sorted(liquid(prices, d))
    _refuse_spikes(spikes({k: v.loc[:d] for k, v in prices.items() if k in set(elig) | set(state.pos)},
                          set(elig) | set(state.pos)), "saham terpegang/memenuhi syarat sampai " + d)
    before = state.to_dict()
    before["value"] = sim.value(state, px, d)

    df = rank(prices, funds, fx, d)
    ranking = _ranked(df)
    held = sorted(state.pos)
    keep = set(ranking[:BUFFER])
    sells = [s for s in held if s not in keep]
    doc = {
        "date": d,
        "rules_sha256": sha or rules_sha256(),
        "rules_core_sha256": rules_core_sha256(),
        "frozen_at": (now or datetime.now(WIB)).isoformat(timespec="seconds"),
        "universe": [_universe_row(str(s), r, funds.get(s), d) for s, r in df.iterrows()],
        "top10": [pick_row(s, df.loc[s], funds.get(s), d) for s in ranking[:10]],
        "ranking": ranking,
        "eligible": elig,
        # raw point-in-time closes on d (as stored when frozen); informational, validate never uses them
        "close_at_freeze": {str(s): float(prices[s].loc[d, "close"]) for s in elig if d in prices[s].index},
        "planned": {"sell": sells, "slots": N - (len(held) - len(sells)),
                    "buy_candidates": [s for s in ranking if s not in state.pos]},
        "state_before": before,
        "skipped": dict(df.attrs.get("skipped") or {}),
        "bias_note": BIAS_NOTE,
        "replay_note": REPLAY_NOTE,
    }
    text = json.dumps(_clean(doc), allow_nan=False, indent=1)
    out.parent.mkdir(parents=True, exist_ok=True)
    with open(out, "x", encoding="utf-8") as fh:   # "x": never overwrite, even in a race
        fh.write(text)
    return out


# ── validate ─────────────────────────────────────────────────────────────────

def verdict(quarters_done, strat_total, bench_total, strat_final, random_median, quarters_won):
    """Spec §8. 4 quarters: excess > 0, >= random median, >= 2 of 4 won -> LULUS; excess > 0 but
    another condition fails -> PERPANJANG; else GAGAL. 5-7: extension running. 8: >= 4 of 8 won."""
    c1 = strat_total - bench_total > 0
    c2 = strat_final >= random_median
    if quarters_done < 4:
        return "BELUM"
    if quarters_done == 4:
        if c1 and c2 and quarters_won >= 2:
            return "LULUS"
        return "PERPANJANG" if c1 else "GAGAL"
    if quarters_done < 8:
        return "BELUM"
    return "LULUS" if c1 and c2 and quarters_won >= 4 else "GAGAL"


def _vq(p):
    return verdict(p["quarters_done"], p["strategy_total"], p["benchmark_total"], p["strategy_final"],
                   p["random_median"], p["quarters_won"])


def final_verdict(now, at4=None, at8=None):
    """Spec §8 as a sequence: the 4-quarter decision is final unless it is PERPANJANG; then the
    8-quarter decision is final. now/at4/at8 are pooled results (keys of `verdict`) over all,
    the first 4 and the first 8 complete quarters."""
    q = now["quarters_done"]
    if q <= 4:
        return _vq(now)
    v4 = _vq(at4)
    if v4 != "PERPANJANG":
        return f"FINAL: {v4} (kuartal 4)"
    if q < 8:
        return "BELUM (perpanjangan)"
    if q == 8:
        return _vq(now)
    return f"FINAL: {_vq(at8)} (kuartal 8)"


def _pooled(chain, px, dv, days, end, n_paths, seed):
    """Strategy (replay) vs benchmark vs random paths over the chain, from its first date to `end`."""
    pdays = [x for x in days if chain[0]["date"] <= x <= end]
    strat = replay(chain, px, dv, end)
    eligible = {f["date"]: f["eligible"] for f in chain}
    bench = sim.benchmark(px, dv, eligible, pdays, start_value=START_VALUE)
    paths = sim.random_paths(px, dv, eligible, pdays, n_paths=n_paths, seed=seed)
    s_final, b_final = strat["curve"][pdays[-1]], bench["curve"][pdays[-1]]
    quarters = [{"signal": s, "strategy": strat["quarters"][s], "benchmark": bench["quarters"][s],
                 "excess": strat["quarters"][s] - bench["quarters"][s]} for s in sorted(strat["quarters"])]
    s_total, b_total = s_final / START_VALUE - 1, b_final / START_VALUE - 1
    return {"end": end, "strategy_total": s_total, "benchmark_total": b_total, "excess": s_total - b_total,
            "strategy_final": s_final, "random_median": float(np.median(paths)),
            "random_pct": _pct(paths, s_final), "quarters_done": len(quarters),
            "quarters_won": sum(1 for q in quarters if q["excess"] > 0), "quarters": quarters,
            "costs": strat["state"].costs, "holdings_end": sorted(strat["state"].pos)}


def quarter_holdings(orders, signals, end):
    """{signal: symbols held at any time in the quarter after it}, rebuilt from the replay orders."""
    spans, open_ = [], {}
    for o in sorted(orders, key=lambda o: o["date"]):
        if o["side"] == "buy":
            open_[o["sym"]] = o["date"]
        elif o["sym"] in open_:
            spans.append((o["sym"], open_.pop(o["sym"]), o["date"]))
    spans += [(s, b, None) for s, b in open_.items()]
    ends = list(signals[1:]) + [end]
    return {s: sorted({sym for sym, b, e in spans if b < nxt and (e is None or e > s)})
            for s, nxt in zip(signals, ends)}


def stop_exits(orders, px):
    """Sells after a close <= entry x (1 - STOP): symbol, buy date, sell date, entry, exit, % (negative = loss)."""
    out, open_ = [], {}
    for o in sorted(orders, key=lambda o: o["date"]):
        if o["side"] == "buy":
            open_[o["sym"]] = o
        elif o["sym"] in open_:
            b = open_.pop(o["sym"])
            lvl = b["price"] * (1 - STOP)
            if any((bar := px.bar(o["sym"], x)) is not None and bar[3] <= lvl
                   for x in px._dates[o["sym"]] if b["date"] <= x < o["date"]):
                out.append({"symbol": o["sym"], "buy_date": b["date"], "date": o["date"], "entry": b["price"],
                            "exit": o["price"], "pct": o["price"] / b["price"] - 1})
    return out


def validate(d, frozen_dir, prices, funds, first_freeze=None, n_paths=N_RANDOM, seed=SEED, now=None):
    """Score the quarter frozen at d and the pooled path since the first freeze, once the next
    signal date is in the data. The chain is the frozen files <= d (frozen_dates); it must start
    at FIRST_FREEZE, consist of signal dates of the current data and have no gap. The verdict is
    prefixed "TIDAK SAH" when the core rule code differs between freezes or from the current code."""
    days = trading_days(prices)
    sigs = all_signals(days)
    ff = first_freeze or _first_freeze_of(days)
    if ff is None or d < ff:
        raise ValueError(f"{d} sebelum freeze pertama ({ff or FIRST_FREEZE_UNKNOWN})")
    have = [x for x in frozen_dates(frozen_dir) if x <= d]
    if d not in have:
        raise ValueError(f"freeze {d} tidak ada (validate hanya untuk tanggal yang sudah dibekukan)")
    early = [x for x in have if x < ff]
    if early:
        raise ValueError("freeze sebelum freeze pertama ditemukan: " + ", ".join(early))
    not_sig = [x for x in have if x not in sigs]
    if not_sig:
        raise ValueError("tanggal freeze bukan lagi tanggal sinyal di data sekarang: " + ", ".join(not_sig))
    gap = [x for x in sigs if ff <= x <= d and x not in have]
    if gap:
        raise ValueError("rantai uji maju bolong, freeze tidak ada: " + ", ".join(gap))
    nxt = [s for s in sigs if s > d]
    if not nxt:
        raise ValueError(f"periode belum selesai: tanggal sinyal sesudah {d} belum ada di data")
    end = nxt[0]
    if end == days[-1]:
        _check_final(end, now)
    chain = load_chain(frozen_dir, have)

    px, dv = sim.Prices(prices), divs_of(funds)
    strat = replay(chain, px, dv, end)
    held = {o["sym"] for o in strat["orders"]} | set(strat["state"].pos)
    _refuse_spikes(spikes(prices, held, ff, end), f"saham terpegang {ff}..{end}")
    pooled = _pooled(chain, px, dv, days, end, n_paths, seed)
    at4 = _pooled(chain[:4], px, dv, days, chain[4]["date"], n_paths, seed) if len(chain) > 4 else None
    at8 = _pooled(chain[:8], px, dv, days, chain[8]["date"], n_paths, seed) if len(chain) > 8 else None
    holdings = pooled.pop("holdings_end")
    for x in (at4, at8):
        if x:
            x.pop("holdings_end")

    current = rules_core_sha256()
    cores = [f.get("rules_core_sha256") for f in chain]
    changed = any(c != current for c in cores)
    v = final_verdict(pooled, at4, at8)
    out = {
        "date": d,
        "period": {"start": ff, "end": end},
        "quarter": pooled["quarters"][-1],
        "pooled": pooled,
        "at_q4": at4,
        "at_q8": at8,
        "verdict": RULES_CHANGED + v if changed else v,
        "rules_changed": changed,
        "rules_warning": RULES_WARNING if changed else None,
        "rules_core_sha256": {"current": current, "freezes": dict(zip(have, cores))},
        "holdings_end": holdings,
        "holdings_by_quarter": quarter_holdings(strat["orders"], [f["date"] for f in chain], end),
        "stop_exits": stop_exits(strat["orders"], px),
        "n_paths": n_paths, "seed": seed, "rules_sha256": rules_sha256(),
        "bias_note": BIAS_NOTE, "replay_note": REPLAY_NOTE,
    }
    return _clean(out)


# ── picks ────────────────────────────────────────────────────────────────────

def backtest_summary(frozen_dir):
    """Short summary of the newest research/frozen/portofolio-backtest-*.json; None if none."""
    files = sorted(Path(frozen_dir).glob("portofolio-backtest-*.json"))
    if not files:
        return None
    b = json.loads(files[-1].read_text(encoding="utf-8"))
    return {"start": b.get("start"), "end": b.get("end"),
            "strategy_total": (b.get("strategy") or {}).get("total"),
            "benchmark_total": (b.get("benchmark") or {}).get("total"),
            "random_pct": b.get("random_pct"), "gate": b.get("gate"),
            "quarters_won": b.get("quarters_won"), "quarters_complete": b.get("quarters_complete")}


def forward_status(d, ff, latest_validate=None):
    if ff is None or d < ff:
        return FORWARD_NOT_STARTED
    if not latest_validate:
        return f"Uji maju berjalan sejak {ff}; belum ada kuartal yang selesai dinilai"
    p = latest_validate["pooled"]
    line = (f"Uji maju berjalan sejak {ff}; vonis terakhir ({latest_validate['date']}): "
            f"{latest_validate['verdict']}, {p['quarters_won']} dari {p['quarters_done']} kuartal menang")
    if latest_validate.get("rules_changed"):
        line += ". " + (latest_validate.get("rules_warning") or RULES_WARNING)
    return line


def picks(d, out_dir, prices, funds, fx, backtest_summary=None, first_freeze=None, latest_validate=None):
    """Write <out_dir>/<d>.json: top 10 murah+sehat on d plus the evidence status (a daily view,
    overwritten freely). first_freeze None -> computed from the data."""
    days = trading_days(prices)
    ff = first_freeze or _first_freeze_of(days)
    df = rank(prices, funds, fx, d)
    top = _ranked(df)[:10]
    doc = {
        "date": d,
        "top10": [pick_row(s, df.loc[s], funds.get(s), d) for s in top],
        "hold_rule": HOLD_RULE,
        "status": {"backtest": backtest_summary, "forward": forward_status(d, ff, latest_validate),
                   "first_freeze": ff or FIRST_FREEZE_UNKNOWN},
        "bias_note": BIAS_NOTE,
    }
    out = Path(out_dir) / f"{d}.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(_clean(doc), allow_nan=False, ensure_ascii=False, indent=1), encoding="utf-8")
    return out
