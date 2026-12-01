"""Portfolio simulation for the "murah + sehat" research: strategy, benchmark, random portfolios.

Day order (rulings of 2026-11-30, dividend fix):
  exec day (trading day after a signal date): (c) dividends on the shares held at the
  previous close, (a) pending sells at the open, (b) rebalance at the open, (d) stop check
  at the close — that is `exec_day`; any other day: (c), (a), (d) — that is `daily`.
A buy at the ex-date open gets no dividend; a sale at the ex-date open still gets it.
Fills are at the open; fractional shares; a stop sells at the next open; an ARB-locked
day (high == low and close <= previous close) keeps a sell pending; an ARA-locked day
(high == low and close > previous close) blocks a buy; a stock without a
bar today is not stopped, not sold and valued at its last close.
`prices` may be the raw {sym: DataFrame} dict or a prepared `Prices` (faster in loops).
"""
import bisect
from dataclasses import asdict, dataclass, field
from datetime import date

import numpy as np

from porto.rules import BUFFER, BUY_COST, DIV_NET, N, N_RANDOM, SEED, SELL_COST, STOP


@dataclass
class Position:
    shares: float
    entry: float


@dataclass
class State:
    cash: float
    pos: dict = field(default_factory=dict)            # sym -> Position
    pending_sell: set = field(default_factory=set)
    costs: float = 0.0

    def to_dict(self):
        return {"cash": self.cash, "pos": {s: asdict(p) for s, p in self.pos.items()},
                "pending_sell": sorted(self.pending_sell), "costs": self.costs}

    @classmethod
    def from_dict(cls, d):
        return cls(cash=float(d["cash"]), pos={s: Position(**p) for s, p in d["pos"].items()},
                   pending_sell=set(d.get("pending_sell") or []), costs=float(d.get("costs", 0.0)))


class Prices:
    """Bar lookups: bar(sym, d) -> (open, high, low, close, prev_close) or None; last_close(sym, d)."""

    def __init__(self, frames):
        self._bars, self._dates, self._closes = {}, {}, {}
        for sym, df in frames.items():
            dates = [str(d) for d in df.index]
            o, h, lo, c = (df[k].astype(float).tolist() for k in ("open", "high", "low", "close"))
            prev = [None] + c[:-1]
            self._bars[sym] = {d: t for d, t in zip(dates, zip(o, h, lo, c, prev))}
            self._dates[sym], self._closes[sym] = dates, c

    def bar(self, sym, d):
        b = self._bars.get(sym)
        return b.get(d) if b is not None else None

    def last_close(self, sym, d):
        dates = self._dates.get(sym)
        if not dates:
            return None
        k = bisect.bisect_right(dates, d)
        return self._closes[sym][k - 1] if k else None


class Divs:
    """sym -> {ex date: total amount per share}."""

    def __init__(self, divs):
        self._m = {}
        for sym, rows in (divs or {}).items():
            m = self._m.setdefault(sym, {})
            for r in rows or []:
                m[r["date"]] = m.get(r["date"], 0.0) + float(r["value"])

    def on(self, sym, d):
        m = self._m.get(sym)
        return m.get(d, 0.0) if m else 0.0


def _px(prices):
    return prices if isinstance(prices, Prices) else Prices(prices)


def _dv(divs):
    return divs if isinstance(divs, Divs) else Divs(divs)


def _locked(b):
    """ARB lock: no buyers, a sell cannot fill."""
    o, h, lo, c, prev = b
    return h == lo and prev is not None and c <= prev


def _locked_up(b):
    """ARA lock: no sellers, a buy cannot fill."""
    o, h, lo, c, prev = b
    return h == lo and prev is not None and c > prev


def _sell(state, sym, price, day, orders):
    p = state.pos.pop(sym)
    gross = p.shares * price
    state.cash += gross * (1 - SELL_COST)
    state.costs += gross * SELL_COST
    state.pending_sell.discard(sym)
    orders.append({"date": day, "sym": sym, "side": "sell", "shares": p.shares, "price": price})


def _sell_pending(state, px, day, orders):
    """(a) Execute pending sells at today's open unless there is no bar or the day is ARB-locked."""
    for sym in sorted(state.pending_sell):
        if sym not in state.pos:
            state.pending_sell.discard(sym)
            continue
        b = px.bar(sym, day)
        if b is None or _locked(b):
            continue
        _sell(state, sym, b[0], day, orders)


def _credit_divs(state, dv, day):
    """(c) Dividends for shares held at the previous close (call before today's trades), net of tax."""
    for sym, p in state.pos.items():
        amt = dv.on(sym, day)
        if amt:
            state.cash += amt * p.shares * DIV_NET


def _check_stops(state, px, day, stop):
    """(d) Close <= entry x (1 - stop) -> sell at the next tradable open."""
    if stop is None:
        return
    for sym, p in state.pos.items():
        if sym in state.pending_sell:
            continue
        b = px.bar(sym, day)
        if b is not None and b[3] <= p.entry * (1 - stop):
            state.pending_sell.add(sym)


def _mark(px, sym, d, fallback):
    b = px.bar(sym, d)
    if b is not None:
        return b[0]
    c = px.last_close(sym, d)
    return c if c is not None else fallback


def value(state, prices, d):
    """Cash + each position at its last close <= d (entry price if it has none yet)."""
    px = _px(prices)
    v = state.cash
    for sym, p in state.pos.items():
        c = px.last_close(sym, d)
        v += p.shares * (c if c is not None else p.entry)
    return v


def rebalance(state, ranking, prices, exec_day, n=N, buffer=BUFFER):
    """Sell holdings outside ranking[:buffer], then fill empty slots top-down at the exec-day open."""
    px = _px(prices)
    orders = []
    keep = set(ranking[:buffer])
    for sym in sorted(state.pos):
        if sym in keep:
            continue
        b = px.bar(sym, exec_day)
        if b is None or _locked(b):
            state.pending_sell.add(sym)
        else:
            _sell(state, sym, b[0], exec_day, orders)

    slots = n - len(state.pos)
    if slots <= 0:
        return orders
    size = state.cash + sum(p.shares * _mark(px, s, exec_day, p.entry) for s, p in state.pos.items())
    target = size / n
    for sym in ranking:
        if slots <= 0 or state.cash <= 0:
            break
        if sym in state.pos:
            continue
        b = px.bar(sym, exec_day)
        if b is None or b[0] <= 0 or _locked_up(b):
            continue
        price = b[0]
        spend = min(target, state.cash)
        shares = spend / (price * (1 + BUY_COST))
        state.cash -= spend
        state.costs += spend - shares * price
        state.pos[sym] = Position(shares, price)
        orders.append({"date": exec_day, "sym": sym, "side": "buy", "shares": shares, "price": price})
        slots -= 1
    return orders


def daily(state, prices, divs, day, stop=STOP, orders=None):
    """A day without a rebalance: (c) dividends on the previous-close holdings, (a) pending sells
    at the open, (d) stop check. Executed sells are appended to `orders` when a list is given."""
    px, dv = _px(prices), _dv(divs)
    _credit_divs(state, dv, day)
    _sell_pending(state, px, day, orders if orders is not None else [])
    _check_stops(state, px, day, stop)


def exec_day(state, ranking, prices, divs, day, n=N, buffer=BUFFER, stop=STOP, orders=None):
    """The trading day after a signal date: (c) dividends on the previous-close holdings,
    (a) pending sells at the open, (b) rebalance at the open, (d) stop check at the close.
    `run` and the forward test both use this, so they apply the same rules. Executed orders
    are appended to `orders` when a list is given."""
    px, dv = _px(prices), _dv(divs)
    out = orders if orders is not None else []
    _credit_divs(state, dv, day)
    _sell_pending(state, px, day, out)
    out += rebalance(state, ranking, px, day, n=n, buffer=buffer)
    _check_stops(state, px, day, stop)


def _exec_days(signals, days):
    """signal date -> first trading day after it; signals with no later day are dropped."""
    out = {}
    for s in sorted(signals):
        k = bisect.bisect_right(days, s)
        if k < len(days):
            out[s] = days[k]
    return out


def _summary(curve, orders, costs, signals, days, start_value):
    vals = list(curve.values())
    final = vals[-1] if vals else start_value

    def at(d):
        k = bisect.bisect_right(days, d)
        return curve[days[k - 1]] if k else start_value

    sig = sorted(signals)
    quarters = {}
    for i, s in enumerate(sig):
        v0 = start_value if i == 0 else at(s)
        v1 = at(sig[i + 1]) if i + 1 < len(sig) else final
        quarters[s] = v1 / v0 - 1
    yrs = (date.fromisoformat(days[-1]) - date.fromisoformat(days[0])).days / 365.25 if days else 0
    cagr = (final / start_value) ** (1 / yrs) - 1 if yrs > 0 and final > 0 else float("nan")
    peak, max_dd = -np.inf, 0.0
    for v in vals:
        peak = max(peak, v)
        if peak > 0:
            max_dd = max(max_dd, (peak - v) / peak)
    traded = sum(abs(o["shares"] * o["price"]) for o in orders)
    mean = sum(vals) / len(vals) if vals else 0.0
    return {"curve": curve, "orders": orders, "costs": costs, "quarters": quarters,
            "total": final / start_value - 1, "cagr": cagr, "max_dd": max_dd,
            "turnover": traded / mean if mean else float("nan")}


def run(prices, divs, rankings, days, start_value=100.0, n=N, buffer=None, stop=STOP):
    """Strategy over `days` (sorted trading days); rankings: signal date -> ranked symbols.
    buffer None -> 2 x n."""
    buffer = 2 * n if buffer is None else buffer
    px, dv = _px(prices), _dv(divs)
    days = list(days)
    exec_of = _exec_days(rankings, days)
    signal_on = {e: s for s, e in exec_of.items()}
    state = State(cash=start_value)
    orders, curve = [], {}
    for day in days:
        s = signal_on.get(day)
        if s is not None:
            exec_day(state, rankings[s], px, dv, day, n=n, buffer=buffer, stop=stop, orders=orders)
        else:
            daily(state, px, dv, day, stop=stop, orders=orders)
        curve[day] = value(state, px, day)
    return _summary(curve, orders, state.costs, exec_of.keys(), days, start_value)


def benchmark(prices, divs, universes, days, start_value=100.0):
    """Equal weight over universes[signal] members with a tradable bar on the exec day (not
    ARA-locked), at the open; no costs, no stop, dividends x DIV_NET on previous-close holdings."""
    px, dv = _px(prices), _dv(divs)
    days = list(days)
    exec_of = _exec_days(universes, days)
    signal_on = {e: s for s, e in exec_of.items()}
    cash, held = start_value, {}
    orders, curve = [], {}
    for day in days:
        for sym, sh in held.items():
            amt = dv.on(sym, day)
            if amt:
                cash += amt * sh * DIV_NET
        s = signal_on.get(day)
        if s is not None:
            total = cash + sum(sh * _mark(px, sym, day, 0.0) for sym, sh in held.items())
            members = []
            for sym in dict.fromkeys(universes[s]):
                b = px.bar(sym, day)
                if b is not None and b[0] > 0 and not _locked_up(b):
                    members.append((sym, b[0]))
            target = {sym: total / len(members) / o for sym, o in members} if members else {}
            for sym in sorted(set(held) | set(target)):
                delta = target.get(sym, 0.0) - held.get(sym, 0.0)
                if delta:
                    orders.append({"date": day, "sym": sym, "side": "buy" if delta > 0 else "sell",
                                   "shares": abs(delta), "price": _mark(px, sym, day, 0.0)})
            held = target
            cash = 0.0 if members else total
        curve[day] = cash + sum(sh * (px.last_close(sym, day) or 0.0) for sym, sh in held.items())
    return _summary(curve, orders, 0.0, exec_of.keys(), days, start_value)


def random_paths(prices, divs, eligible, days, n_paths=N_RANDOM, seed=SEED, n=N, buffer=None, stop=STOP):
    """Final values of n_paths random portfolios: each path draws a fresh shuffle of eligible[d]
    per signal date (one rng, path-major, signals in date order) and runs the strategy rules
    with the same n / buffer (None -> 2n) / stop."""
    px, dv = _px(prices), _dv(divs)
    rng = np.random.default_rng(seed)
    sig = sorted(eligible)
    out = np.empty(n_paths)
    for i in range(n_paths):
        rankings = {d: [str(x) for x in rng.permutation(sorted(eligible[d]))] for d in sig}
        out[i] = list(run(px, dv, rankings, days, n=n, buffer=buffer, stop=stop)["curve"].values())[-1]
    return out
