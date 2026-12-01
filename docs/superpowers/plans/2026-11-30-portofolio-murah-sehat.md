# Portofolio "Murah + Sehat" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Python research tool that ranks IDX stocks by "cheap + healthy" fundamentals, backtests a 5-stock quarterly portfolio against the equal-weight market and random portfolios, freezes quarterly picks for a forward test, and, if the backtest gate passes, shows "Jangka panjang" next to "Jangka pendek" in the app's screener.

**Architecture:** A Python package `stock-api/research/porto/` with four modules (data, rules, sim, forward) behind the CLI `stock-api/research/portofolio.py`. `picks` writes JSON to `stock-api/research/portofolio/picks/`. The Go backend serves the newest file the same way `handlers/rapor.go` does, and `AdvisorScreen.jsx` gets a category switcher.

**Tech Stack:** Python 3.13 + numpy + pandas, `unittest`. Go 1.x (Gorilla Mux), React + Vite + Vitest.

**Spec:** `docs/superpowers/specs/2026-11-30-portofolio-murah-sehat-design.md`

## Global Constraints

- Run every Python command from `stock-api/`. Tests: `python -m unittest discover -s research/porto -t research`.
- Only data ≤ signal date `d` may be used for any decision on `d`. An annual report is public from `period_end + 90 days`.
- Signal = close of the **first trading day of Jan/Apr/Jul/Oct**. Execution = **open of the next trading day**.
- Universe: ≥ 120 bars before d; 60-bar median of close×volume ≥ `2e9`; latest public NetIncome > 0 and StockholdersEquity > 0; non-financial DER (TotalDebt ÷ equity) ≤ 2. Financial = no `CurrentAssets` series at Yahoo.
- Score = 0.5 × cheap + 0.5 × healthy.
  - cheap = mean of the available percentile ranks of earnings yield, book yield, and EBITDA÷EV (EV only for non-financials);
  - healthy = mean of the available percentile ranks of ROE, ROA, and F-score (only when all 9 tests are complete).
- Portfolio: N = 5, equal weight, fractional shares, start index 100, keep a holding while it is in the top 10 (2N) and still in the universe, no reweighting of kept positions.
- Costs: buy 0.0015, sell 0.0025. Dividends: cash on the ex date × 0.90.
- Stop-loss: close ≤ entry × 0.875 → sell at the next open. On an ARB-locked day (high == low) retry the next day. The cash waits for the next rebalance.
- Benchmark: equal weight over universe steps 1–2, same dates, no costs, dividends × 0.90.
- Random portfolios: 1,000 paths, fixed seed 20261130, a new random ranking each quarter, and the same rules as the strategy.
- Every output carries the bias note: survivorship + 35 stocks added using today's liquidity (DECISIONS 2026-11-20).
- UI text in Bahasa Indonesia, descriptive and not imperative.
- **Commits need the user's explicit OK** (project rule). Ask before the first commit and follow the answer.
- **STOP points:** before the first `backtest` run (Task 5), the user must approve the DECISIONS entry. If the backtest gate returns GAGAL, stop: do not run Tasks 7–8, report to the user, and record the park.

## Review Focus

1. **Incomplete Yahoo fundamentals** (a bank without EBITDA, a missing year): the stock is ranked on the ratios it does have, is excluded only when the universe rules require it, and is never ranked high because of NaN. The count of skipped stocks appears in the output. Test: Task 3.
2. **No bar on the signal or execution day** (suspension): no buy, the next candidate is taken. A held stock with no bar is kept and valued at its last close. Test: Task 4.
3. **USD reporter whose FX is missing on a date**: use the latest USDIDR ≤ that date, never a later one. Test: Task 1.
4. **Dividend ex date after a stock was sold** (stop or rebalance): not credited. Test: Task 4.
5. **`freeze` run twice for the same date, or with a gap in the chain**: refused with a clear message, and nothing is written. Test: Task 6.

---

### Task 1: Package skeleton + point-in-time fundamentals

**Files:**
- Create: `stock-api/research/porto/__init__.py` (empty), `stock-api/research/porto/rules.py`
- Test: `stock-api/research/porto/test_rules.py`

**Interfaces:**
- Produces:
  - `rules.LAG_DAYS = 90`, plus the other Global Constraints values as module constants: `N=5, BUFFER=10, MIN_TURNOVER=2e9, MIN_BARS=120, TURNOVER_BARS=60, MAX_DER=2.0, BUY_COST=0.0015, SELL_COST=0.0025, DIV_NET=0.90, STOP=0.125, W_CHEAP=0.5, N_RANDOM=1000, SEED=20261130`.
  - `rules.annual(fund: dict, typ: str, d: str, back: int = 0) -> float`: the value of the report that was public on date `d` (`back=1` = the one before); NaN if none. `fund` has the same shape as Rapor's cache: `{"currency": str, "annual": {typ: [{"date": str, "value": float}]}, "divs": [...]}`.
  - `rules.fx_at(fx: pd.Series, d: str) -> float`: the latest USDIDR ≤ d; NaN if none.
  - `rules.metrics(fund: dict, close: float, fx: float, d: str) -> dict`: keys `ey, by, ebitda_ev, roe, roa, fscore, der, is_fin, ni, eq`. The price is converted to USD when `currency == "USD"`. The `fscore` logic is ported from `research/rapor/fundamentals.go:276-298`, and NaN unless all 9 tests are complete.

- [ ] **Step 1: Install pandas.** Run `python -m pip install pandas`. Expected: `python -c "import pandas"` exits 0.
- [ ] **Step 2: Write the failing tests** in `test_rules.py`:
  - `test_report_not_public_before_90_days`: FY ending 2023-12-31 → `annual(f,"NetIncome","2024-03-29")` is the FY2022 value; on `"2024-03-30"` it is the FY2023 value.
  - `test_back_one`: `back=1` returns the previous public report; NaN when only one is public.
  - `test_fx_never_future`: fx series {2024-01-02: 15500, 2024-01-04: 15600} → `fx_at(s,"2024-01-03") == 15500`; `fx_at(s,"2024-01-01")` is NaN.
  - `test_usd_reporter_price_converted`: currency USD, close 3000, fx 15000, NetIncome 100, shares 1000 → `ey == 100/1000/(3000/15000)`.
  - `test_financial_detected`: no `CurrentAssets` key → `is_fin is True`, `ebitda_ev` is NaN.
  - `test_fscore_incomplete_is_nan`: a missing `GrossProfit` → `fscore` is NaN.
- [ ] **Step 3: Run** `python -m unittest discover -s research/porto -t research`. Expected: FAIL (ImportError).
- [ ] **Step 4: Implement** the `rules.py` constants, `annual`, `fx_at` and `metrics` as specified. Market cap = price × `OrdinarySharesNumber`; EV = mcap + TotalDebt − CashAndCashEquivalents (NaN if ≤ 0).
- [ ] **Step 5: Run the tests.** Expected: all PASS.
- [ ] **Step 6: Commit** (if the user allowed it): `feat(research): point-in-time fundamentals for murah+sehat`.

### Task 2: Data loading + Yahoo fetch/cache

**Files:**
- Create: `stock-api/research/porto/data.py`
- Test: `stock-api/research/porto/test_data.py` with fixtures `stock-api/research/porto/testdata/timeseries.json`, `chart.json` (small hand-made Yahoo responses)

**Interfaces:**
- Produces:
  - `data.load_prices(data_dir: Path) -> dict[str, pd.DataFrame]`: reads `data/*.json` (`prices` → index date, columns open, high, low, close, volume, float). Files in subfolders are not stocks.
  - `data.parse_timeseries(raw: dict) -> dict`: Yahoo `fundamentals-timeseries` → `{"currency", "annual"}`. Same 16 types as `research/rapor/fundamentals.go:28-31`, including the direct-method `OperatingCashFlow` fallback.
  - `data.parse_chart_divs(raw: dict) -> list[dict]`: chart `events.dividends` → `[{"date","value"}]` with dates in WIB (UTC+7), sorted.
  - `data.parse_chart_close(raw: dict) -> pd.Series`.
  - `data.load_fund(sym: str, cache_dir: Path, ttl_days: int = 7) -> dict | None`: cache first, otherwise fetch (timeseries URL as in `fundamentals.go:74`, chart `range=8y&interval=1d&events=div`), 1 s pause between symbols. A failed refresh falls back to the stale cache.
  - `data.load_fx(cache_dir: Path) -> pd.Series`: `USDIDR=X`, same cache rule.
  - `data.snapshot(cache_dir: Path, out: Path) -> None`: writes all cached fundamentals into one JSON and refuses to overwrite an existing file.
  - Cache dir: `research/out/portofolio/fund/`.

- [ ] **Step 1: Write the failing tests:**
  - `test_parse_timeseries_types`: the fixture gives sorted `annual["NetIncome"]` and `currency == "IDR"`.
  - `test_ocf_direct_fallback`: only `CashFlowsfromusedinOperatingActivitiesDirect` present → `annual["OperatingCashFlow"]` equals it.
  - `test_divs_wib_date`: dividend timestamp 2024-05-01T17:30Z → date `"2024-05-02"`.
  - `test_load_prices_skips_subdirs`: a temp dir with `AAA.json` plus `dividends/x.json` → keys `{"AAA"}`.
  - `test_snapshot_refuses_overwrite`: the second call raises `FileExistsError`.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement** `data.py` (stdlib `urllib.request`, User-Agent `"Mozilla/5.0 (compatible; idx-stock-api/1.0)"` like `fundamentals.go:131`, timeout 30 s).
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Smoke test:** `python -c "import sys; sys.path.insert(0,'research'); from porto import data; from pathlib import Path; print(data.load_fund('BBCA', Path('research/out/portofolio/fund'))['annual'].keys())"`. Expected: the keys include `NetIncome` and do not include `CurrentAssets`.
- [ ] **Step 6: Commit** (if allowed).

### Task 3: Signal dates, universe, scores

**Files:**
- Modify: `stock-api/research/porto/rules.py`
- Test: `stock-api/research/porto/test_rules.py`

**Interfaces:**
- Consumes: `annual`, `fx_at`, `metrics` (Task 1); the outputs of `load_prices` and `load_fund` (Task 2).
- Produces:
  - `rules.signal_dates(trading_days: list[str], start: str, end: str) -> list[str]`: the first trading day of each Jan/Apr/Jul/Oct in the range.
  - `rules.liquid(prices: dict[str, pd.DataFrame], d: str) -> list[str]`: universe steps 1–2 (also the benchmark set).
  - `rules.rank(prices, funds: dict[str, dict], fx: pd.Series, d: str, w_cheap: float = W_CHEAP) -> pd.DataFrame`: one row per stock that passes all universe steps. Columns: the `metrics` keys, `cheap, healthy, score`, sorted by score descending. `w_cheap=1.0` / `0.0` serve the "cheap only" / "healthy only" sensitivities. Attribute `df.attrs["skipped"] = {"no_fund": int, "loss_or_neg_equity": int, "der": int}`.
  - `rules.backtest_start(prices, funds, d_list) -> str`: the first d where ≥ 80% of `liquid(d)` have a public FY2022 report.

- [ ] **Step 1: Write the failing tests:**
  - `test_signal_dates_first_trading_day`: days include 2025-04-01 (absent) and 2025-04-08 → April signal is `"2025-04-08"`.
  - `test_liquid_needs_120_bars_and_2e9`: a stock with 119 bars is out; one with 60-bar median close×volume of 1.9e9 is out.
  - `test_rank_excludes_loss_and_high_der`: NI ≤ 0 is out (counted in `loss_or_neg_equity`); a non-financial with DER 2.1 is out; a financial with DER 8 stays.
  - `test_rank_uses_available_ratios_only`: a bank without EBITDA gets cheap = mean of the ey and by percentiles, not NaN, and not ranked first by default.
  - `test_score_weights`: `w_cheap=1.0` → `score == cheap`.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.** Percentile = `Series.rank(pct=True)` over stocks with a non-NaN value; the mean skips NaN.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** (if allowed).

### Task 4: Portfolio simulation engine

**Files:**
- Create: `stock-api/research/porto/sim.py`
- Test: `stock-api/research/porto/test_sim.py`

**Interfaces:**
- Consumes: the constants from `rules`.
- Produces:
  - `@dataclass Position(shares: float, entry: float)`; `@dataclass State(cash: float, pos: dict[str, Position], pending_sell: set[str], costs: float = 0.0)`.
  - `sim.value(state, prices, d) -> float`: each position is valued at its last close ≤ d.
  - `sim.rebalance(state, ranking: list[str], prices, exec_day: str, n=N, buffer=BUFFER) -> list[dict]`:
    - sell holdings not in `ranking[:buffer]` at the exec-day open, cost SELL_COST;
    - fill the empty slots with the top-ranked stocks not held, each with weight `value/n`, bought at the exec-day open, cost BUY_COST;
    - a stock without a bar on the exec day is skipped and the next candidate taken;
    - returns the order list `[{"sym","side","shares","price"}]`.
  - `sim.daily(state, prices, divs: dict[str, list[dict]], day: str, stop: float | None = STOP) -> None`, in this order:
    1. execute `pending_sell` at today's open (if `high == low`, keep it pending);
    2. credit dividends whose ex date == day × shares × DIV_NET;
    3. mark a stop when close ≤ entry × (1 − stop) → add to `pending_sell`. `stop=None` disables it (sensitivity).
  - `sim.run(prices, divs, rankings: dict[str, list[str]], days: list[str], start_value=100.0, n=N, stop=STOP) -> dict` with keys:
    - `curve` (date → value), `orders`, `costs`;
    - `quarters` (signal date → return to the next signal date);
    - `total, cagr, max_dd, turnover`.
  - `sim.benchmark(prices, divs, universes: dict[str, list[str]], days) -> dict`: same keys; equal weight, no costs.
  - `sim.random_paths(prices, divs, eligible: dict[str, list[str]], days, n_paths=N_RANDOM, seed=SEED) -> np.ndarray`: final values; a new shuffle of `eligible[d]` per signal date, fed through `run`.

- [ ] **Step 1: Write the failing tests** (small synthetic price frames):
  - `test_buy_cost_and_weights`: 100 cash, 5 stocks at open 10 → each position worth 20/(1+0.0015) at entry; `costs` ≈ 0.15.
  - `test_buffer_keeps_rank_7`: holding stock ranked 7 → no sell; holding stock ranked 11 → sold, cost 0.25%.
  - `test_stop_close_then_next_open`: entry 100, close 87.4 on day 1 → sold at the day-2 open, not at the day-1 close; close 87.6 → no stop.
  - `test_stop_arb_locked_retries`: day 2 high == low → still held; sold at the day-3 open.
  - `test_dividend_net_and_only_when_held`: ex date while held → cash += shares × amount × 0.9; ex date after the stop sale → no credit.
  - `test_missing_exec_bar_skips_to_next`: the top pick has no bar on the exec day → the 6th-ranked is bought instead.
  - `test_cash_waits_after_stop`: after a stop sale the cash stays until the next `rebalance`.
  - `test_random_paths_reproducible`: two calls with the same seed → identical arrays.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement** `sim.py`. `run` loops over trading days: on each signal date's next day it calls `rebalance`, then `daily`.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** (if allowed).

### Task 5: Pre-registration + `backtest` command

**Files:**
- Create: `stock-api/research/portofolio.py` (argparse CLI: `fetch`, `backtest`, `freeze`, `validate`, `picks`; this task wires `fetch` and `backtest`)
- Modify: `docs/DECISIONS.md`

**Interfaces:**
- Consumes: Tasks 1–4.
- Produces:
  - `portofolio.py fetch`: fills the cache for all `data/*.json` symbols plus FX.
  - `portofolio.py backtest`:
    - writes `research/out/portofolio/backtest-<lastdate>.json` with keys `rules_sha256, start, end, strategy, benchmark, random_pct, random_median, quarters, gate, sensitivity, skipped, bias_note`;
    - writes `research/frozen/portofolio-fund-<lastdate>.json` via `data.snapshot`;
    - prints a summary in Indonesian.
  - `gate`:
    - `"GAGAL"` if `strategy_total − benchmark_total < 0` and `strategy_final < random_median`;
    - otherwise `"LANJUT"`.
  - `sensitivity`: N = 3, N = 8, no stop, April only, `w_cheap` 1.0, `w_cheap` 0.0. These are descriptive and never change `gate`.

- [ ] **Step 1: Write the DECISIONS entry** dated 2026-11-30. It covers the rules of spec §5–8 verbatim (stop 12.5%, N 5, buffer 10, costs, dividend 0.9, schedule, universe, score, benchmark, random, gate, forward pass criteria incl. the 8-quarter rule). It also parks day trade and scalping (no intraday data) and the IDX manual download (site only has 2022+).
- [ ] **Step 2: STOP and get the user's approval** of the DECISIONS entry. Do not run `backtest` before that.
- [ ] **Step 3: Implement** the `fetch` and `backtest` subcommands. `rules_sha256` = sha256 of `research/porto/*.py` + `portofolio.py`, concatenated in sorted path order with LF line endings.
- [ ] **Step 4: Run** `python research/portofolio.py fetch`, then `python research/portofolio.py backtest`. Expected: the JSON is written; the summary shows start ≈ 2023-04, about 14 quarters, the gate verdict and the skip counts.
- [ ] **Step 5: Report the result to the user.** If GAGAL: add the park entry to DECISIONS and stop the plan here. If LANJUT: continue.
- [ ] **Step 6: Commit** (if allowed): code, DECISIONS, `research/frozen/portofolio-fund-*.json`.

### Task 6: `freeze`, `validate`, `picks` (forward test)

**Files:**
- Create: `stock-api/research/porto/forward.py`
- Modify: `stock-api/research/portofolio.py`
- Test: `stock-api/research/porto/test_forward.py`

**Interfaces:**
- Consumes: `rank`, `liquid`, `signal_dates` (Task 3); `State`, `rebalance`, `daily`, `value`, `benchmark`, `random_paths` (Task 4).
- Produces:
  - `forward.freeze(d: str, frozen_dir: Path, ...) -> Path`:
    - `d` must be a signal date;
    - refuses if the file exists or if the previous signal date's freeze is missing (except for the first, `FIRST_FREEZE` = the first signal date ≥ 2027-01-01);
    - replays `daily` from the previous freeze's state to `d`, then `rebalance`;
    - writes `research/frozen/portofolio-<d>.json` with keys `date, rules_sha256, universe (rows with scores), top10, state_before, orders, state_after, bias_note`.
  - `forward.validate(d: str, frozen_dir: Path, ...) -> dict`:
    - requires the next signal date to have passed;
    - returns the quarter result and the pooled-since-first result: strategy vs benchmark vs random median/percentile, quarters won;
    - the verdict uses spec §8 (4 quarters: 3 conditions; positive but mixed → `"PERPANJANG"`; 8 quarters: ≥ 4 of 8; otherwise `"GAGAL"`/`"LULUS"`).
  - `forward.picks(d: str, out_dir: Path, backtest_summary: dict | None) -> Path`: writes `research/portofolio/picks/<d>.json`:
    - `{"date", "top10": [{"symbol","score","cheap","healthy","per","pbv","ebitda_ev","roe","der","fy"}], "hold_rule": "pegang ±3 bulan, stop-loss 12,5% dari harga beli", "status": {"backtest": {...} | null, "forward": "Belum terbukti — uji maju mulai Jan 2027", "first_freeze": str}, "bias_note"}`;
    - `per = 1/ey`, `pbv = 1/by` (NaN → null).

- [ ] **Step 1: Write the failing tests:**
  - `test_freeze_refuses_overwrite`: the second freeze on the same d raises; the file is unchanged.
  - `test_freeze_requires_previous`: a freeze on the 2nd signal date without the 1st raises with a message naming the missing date.
  - `test_freeze_not_signal_date`: a non-signal date raises.
  - `test_validate_before_period_end`: raises "periode belum selesai".
  - `test_verdict_rules`: synthetic pooled results → LULUS / PERPANJANG / GAGAL for each branch of spec §8, including 8 quarters with 3 of 8 won → GAGAL.
  - `test_picks_json_shape`: keys as listed; NaN written as `null`.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement** `forward.py` and wire the `freeze`, `validate` and `picks` subcommands (`picks` default d = last date in data).
- [ ] **Step 4: Run the tests.** Expected: PASS. Then run `python research/portofolio.py picks` and expect `research/portofolio/picks/<lastdate>.json` with 10 rows.
- [ ] **Step 5: Commit** (if allowed).

### Task 7: Backend endpoint + deploy + daily job (only if the gate is LANJUT)

**Files:**
- Create: `stock-api/handlers/portofolio.go`, `stock-api/handlers/portofolio_test.go`
- Modify: `stock-api/main.go` (route next to `/research/rapor`, line ~276), `stock-api/Dockerfile` (after line 26), `stock-api/research/forward_daily.cmd` (after the update-all line)

**Interfaces:**
- Produces:
  - `GET /api/research/portofolio` → the newest `*.json` in `PORTOFOLIO_DIR` (default `research/portofolio/picks`), served raw in the standard envelope;
  - with no file: 404 "Rekomendasi jangka panjang belum dibuat — jalankan `python research/portofolio.py picks` dari stock-api/".

- [ ] **Step 1: Write the failing Go tests:**
  - `TestGetPortofolioNewest`: a temp dir with `2026-11-27.json` and `2026-11-30.json` → `data.date == "2026-11-30"`;
  - `TestGetPortofolioMissing`: an empty dir → 404 and `success == false`.
- [ ] **Step 2: Run** `go test ./handlers/ -run Portofolio`. Expected: FAIL.
- [ ] **Step 3: Implement** `GetPortofolio`, mirroring `handlers/rapor.go` (`storage.EnvOr`). Register the route. Dockerfile: `COPY research/portofolio/picks/ ./research/portofolio/picks/` (directory form, so an empty folder does not break the build; keep a `.gitkeep`). `forward_daily.cmd`: `python research\portofolio.py picks >> %LOG% 2>&1`.
- [ ] **Step 4: Run** `go test ./handlers/ -run Portofolio`, then `go vet ./...`. Expected: PASS, clean.
- [ ] **Step 5: Commit** (if allowed).

### Task 8: UI categories + docs (only if the gate is LANJUT)

**Files:**
- Create: `stock-api/ui/src/components/LongTermList.jsx`, `stock-api/ui/src/portofolio.js`, `stock-api/ui/src/portofolio.test.js`
- Modify: `stock-api/ui/src/api.js` (next to `rapor`, line 72), `stock-api/ui/src/components/AdvisorScreen.jsx`, `CLAUDE.md`

**Interfaces:**
- Consumes: the JSON from Task 6 `picks` via the Task 7 endpoint.
- Produces:
  - `api.portofolio()`;
  - `portofolio.js`: `statusLines(picks) -> {headline: string, detail: string}` and `fmtRatio(x) -> string` ("—" for null).

- [ ] **Step 1: Write the failing Vitest tests:**
  - `statusLines` with `status.backtest == null` → headline `"Belum terbukti"`;
  - with a backtest → detail mentions "Backtest 2023–2026 bukan bukti";
  - `fmtRatio(null) === "—"`.
- [ ] **Step 2: Run** `npm test` from `ui/`. Expected: FAIL.
- [ ] **Step 3: Implement:**
  - In `AdvisorScreen.jsx`, add a top switcher `Jangka pendek | Jangka panjang` (state `category`, default `'pendek'`). The current content is unchanged under `pendek`, plus a banner: "Uji maju berjalan, vonis setelah freeze 30 Nov, 31 Des 2026, 30 Jan 2027."
  - `LongTermList` renders `statusLines` as a yellow banner, the table of top 10 (Kode, Skor, Murah, Sehat, PER, PBV, EBITDA÷EV, ROE, DER, Laporan FY), the hold rule line, and the footnote "Day trade/scalping tidak tersedia: data hanya harian."
  - A 404 shows the backend message.
- [ ] **Step 4: Run** `npm test`, then `npm run build`. Expected: PASS, the build writes `../static/`.
- [ ] **Step 5: Verify end-to-end** with the `verify` skill: open the Advisor view, switch to "Jangka panjang", and see 10 rows and the banner, with no console errors.
- [ ] **Step 6: Update `CLAUDE.md`:**
  - Research commands: `python research/portofolio.py fetch|backtest|freeze|validate|picks` and the unittest command;
  - route `GET /api/research/portofolio`;
  - the `handlers/portofolio.go` row;
  - the AdvisorScreen categories.
- [ ] **Step 7: Commit** (if allowed).
