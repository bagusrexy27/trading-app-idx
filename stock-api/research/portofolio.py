"""Research CLI for the "murah + sehat" portfolio. Run from stock-api/:
  python research/portofolio.py fetch      # Yahoo fundamentals + dividends + USDIDR -> research/out/portofolio/fund/
  python research/portofolio.py backtest   # needs the rules approved in docs/DECISIONS.md first
  python research/portofolio.py freeze [--date D]   # forward test: freeze a signal date (from Jan 2027)
  python research/portofolio.py validate DATE       # score the quarter frozen at DATE once it has ended
  python research/portofolio.py picks [--date D]    # top 10 today -> research/portofolio/picks/<D>.json
"""
import argparse
import json
import sys
from datetime import datetime
from pathlib import Path

from porto import backtest as bt
from porto import data
from porto import forward
from porto import splits

DATA_DIR = Path("data")
OUT_DIR = Path("research/out/portofolio")
FROZEN_DIR = Path("research/frozen")
PICKS_DIR = Path("research/portofolio/picks")
VALIDATE_DIR = Path("research/portofolio/validate")
FOREVER = 36500  # backtest reads the cache only


def cmd_fetch(args):
    prices = data.load_prices(DATA_DIR)
    ok = 0
    for i, sym in enumerate(sorted(prices), 1):
        f = data.load_fund(sym, data.CACHE_DIR)
        if f and (f.get("annual") or {}).get("NetIncome"):
            ok += 1
        if i % 10 == 0:
            print(f"{i}/{len(prices)} ...", flush=True)
    fx = data.load_fx(data.CACHE_DIR)
    print(f"fundamental: {ok} dari {len(prices)} simbol punya laba bersih tahunan; USDIDR {len(fx)} hari")


def _load(ttl_days=FOREVER):
    prices = data.load_prices(DATA_DIR)
    funds = {}
    for sym in prices:
        f = data.load_fund(sym, data.CACHE_DIR, ttl_days=ttl_days)
        if f:
            funds[sym] = f
    fx = data.load_fx(data.CACHE_DIR, ttl_days=ttl_days)
    return prices, funds, fx


def _last_date(prices):
    days = forward.trading_days(prices)
    if not days:
        raise SystemExit("tidak ada data harga di data/")
    return days[-1]


def _fail(e):
    print(f"DITOLAK: {e}", file=sys.stderr)
    return 1


def run_date():
    """Today's date in WIB: names the backtest output and its frozen copies."""
    return datetime.now(data.WIB).strftime("%Y-%m-%d")


def cmd_backtest(args):
    prices, funds, fx = _load()
    # research side only: data/*.json is never written (controller ruling 2026-12-01)
    prices, repair = splits.repair(prices, splits.scan(prices), splits.CACHE_DIR)
    funds = splits.adjust_divs(funds, repair)
    print(splits.summary(repair))
    res = bt.run_backtest(prices, funds, fx, n_paths=args.paths)
    res["split_repair"] = bt._clean(repair)
    day = run_date()
    res["run_date"] = day
    text = json.dumps(res, allow_nan=False)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    out = OUT_DIR / f"backtest-{day}.json"
    out.write_text(text, encoding="utf-8")
    frozen = FROZEN_DIR / f"portofolio-backtest-{day}.json"
    FROZEN_DIR.mkdir(parents=True, exist_ok=True)
    try:
        with open(frozen, "x", encoding="utf-8") as fh:
            fh.write(text)
        print(f"hasil beku: {frozen}")
    except FileExistsError:
        print(f"hasil beku sudah ada, tidak ditimpa: {frozen}")
    snap = FROZEN_DIR / f"portofolio-fund-{day}.json"
    try:
        data.snapshot(data.CACHE_DIR, snap)
        print(f"snapshot fundamental: {snap}")
    except FileExistsError:
        print(f"snapshot sudah ada, tidak ditimpa: {snap}")
    print(bt.summary(res))
    print(f"hasil: {out}")


def cmd_freeze(args):
    prices = data.load_prices(DATA_DIR)
    d = args.date or _last_date(prices)
    try:  # cheap checks first: no Yahoo refresh for a date that will be refused anyway
        forward.check_freeze_date(d, forward.trading_days(prices))
        prices, funds, fx = _load(ttl_days=7)  # fundamentals at most a week old at a freeze
        out = forward.freeze(d, FROZEN_DIR, prices, funds, fx, data_dir=DATA_DIR)
    except (ValueError, FileExistsError) as e:
        return _fail(e)
    f = json.loads(out.read_text(encoding="utf-8"))
    st = f["state_before"]
    print(f"freeze {d}: universe {len(f['universe'])} saham, 10 besar: {' '.join(r['symbol'] for r in f['top10'])}")
    print(f"portofolio kertas sebelum rebalance: nilai {st['value']:.2f}, kas {st['cash']:.2f}, "
          f"pegang {' '.join(sorted(st['pos'])) or '-'}; rencana jual: {' '.join(f['planned']['sell']) or '-'}")
    print(forward.REPLAY_NOTE)
    print(f"ditulis: {out} (commit file ini sebagai bukti)")
    return 0


def cmd_validate(args):
    prices, funds, _ = _load()
    try:
        res = forward.validate(args.date, FROZEN_DIR, prices, funds, n_paths=args.paths)
    except ValueError as e:
        return _fail(e)
    VALIDATE_DIR.mkdir(parents=True, exist_ok=True)
    out = VALIDATE_DIR / f"{args.date}.json"
    out.write_text(json.dumps(res, allow_nan=False, indent=1), encoding="utf-8")
    q, p = res["quarter"], res["pooled"]
    print(f"kuartal {q['signal']}: strategi {bt._p(q['strategy'])}  pasar {bt._p(q['benchmark'])}  "
          f"excess {bt._p(q['excess'])}")
    print(f"gabungan {res['period']['start']} .. {res['period']['end']}: strategi {bt._p(p['strategy_total'])}  "
          f"pasar {bt._p(p['benchmark_total'])}  persentil acak {p['random_pct']:.0f} "
          f"(median {p['random_median']:.1f})  kuartal menang {p['quarters_won']} dari {p['quarters_done']}")
    for sig, syms in res["holdings_by_quarter"].items():
        print(f"pegang kuartal {sig}: {' '.join(syms) or '-'}")
    for x in res["stop_exits"]:
        print(f"stop-loss {x['symbol']}: beli {x['entry']:.0f} ({x['buy_date']}) jual {x['exit']:.0f} "
              f"({x['date']}) {x['pct'] * 100:+.1f}%")
    if not res["stop_exits"]:
        print("stop-loss: tidak ada")
    print(f"VONIS: {res['verdict']}")
    if res["rules_changed"]:
        print(res["rules_warning"])
    print(res["replay_note"])
    print(f"hasil: {out}")
    return 0


def _latest_validate():
    files = sorted(VALIDATE_DIR.glob("*.json"))
    return json.loads(files[-1].read_text(encoding="utf-8")) if files else None


def cmd_picks(args):
    prices, funds, fx = _load()
    d = args.date or _last_date(prices)
    out = forward.picks(d, PICKS_DIR, prices, funds, fx, backtest_summary=forward.backtest_summary(FROZEN_DIR),
                        latest_validate=_latest_validate())
    j = json.loads(out.read_text(encoding="utf-8"))
    for i, r in enumerate(j["top10"], 1):
        print(f"{i:>2}. {r['symbol']:<6} skor {r['score']}  murah {r['cheap']}  sehat {r['healthy']}  "
              f"PER {r['per']}  PBV {r['pbv']}  ROE {r['roe']}  FY{r['fy']}")
    print(f"status: {j['status']['forward']}; freeze pertama: {j['status']['first_freeze']}")
    print(f"ditulis: {out}")
    return 0


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("fetch").set_defaults(fn=cmd_fetch)
    b = sub.add_parser("backtest")
    b.add_argument("--paths", type=int, default=1000, help="jumlah portofolio acak")
    b.set_defaults(fn=cmd_backtest)
    f = sub.add_parser("freeze")
    f.add_argument("--date", help="tanggal sinyal (default: tanggal data terakhir)")
    f.set_defaults(fn=cmd_freeze)
    v = sub.add_parser("validate")
    v.add_argument("date", help="tanggal freeze yang dinilai")
    v.add_argument("--paths", type=int, default=1000, help="jumlah portofolio acak")
    v.set_defaults(fn=cmd_validate)
    p = sub.add_parser("picks")
    p.add_argument("--date", help="default: tanggal data terakhir")
    p.set_defaults(fn=cmd_picks)
    args = ap.parse_args(argv)
    return args.fn(args)


if __name__ == "__main__":
    sys.exit(main())
