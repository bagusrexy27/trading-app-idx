# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

**IDX Stock Analyzer** — Full-stack technical analysis platform for Indonesian (IDX) stocks. Go backend (Gorilla Mux) fetches Yahoo Finance data and runs 15+ technical indicators, the Saran rule (the single source of verdicts), and a local AI write-up; React + Vite frontend renders a decision-board landing page, charts, decision verdicts, market screener, portfolio, and a candle-prediction practice game.

All code lives in `stock-api/`. Run all commands from that directory unless noted.

## Commands

### Backend (Go) — run from `stock-api/`
```bash
go build -o stock-api.exe .   # Build binary
./stock-api.exe               # Run server on :1111 (also serves UI from ./static)
go build ./...                # Compile-check all packages
go vet ./...                  # Vet code
go test ./...                 # All tests (analysis/ + handlers/)
go test ./analysis/ -run TestDecision   # Single test by name (analysis tests read frozen OHLCV from analysis/testdata/, never ./data)
```

### Research — engine report card, run from `stock-api/`
```bash
go run ./research/rapor                                   # indicator report card (120 indicators, A–F) → research/rapor/<date>.json + forward-test log research/forward/<date>.json (~1.5 min); report carries `input_sha256` + descriptive `sensitivity` (cost 0.8%, TEST shifted 1y, IHSG vs MA50; never changes grade); `-trades` writes the large per-trade trace to gitignored `research/out/` only
go run ./research/rapor -universe sehat                   # same on "saham sehat" (top 40 turnover/day with price ≥ Rp500, calmer half by ATR%; ~20 stocks) → research/rapor/sehat/ + research/forward/sehat/; -sehatn 30|50 = size sensitivity (scratch, no log)
go run ./research/saransens                               # Saran robustness (descriptive, DECISIONS 2026-12-09): cost 0.4/0.6/0.8%, params ±30% (RSI ±5), one position per stock, ADTV20 ≥ Rp2 M, by regime/year/TRAIN-VALID-TEST → research/out/saransens/<date>.json (~20 s; aborts if baseline ≠ analysis.Saran)
go run ./research/l1 BBCA TLKM ADRO > research/out/l1_app.json && python research/l1_check.py research/out/l1_app.json   # L1: app indicator math vs TA-Lib (needs pip ta-lib)
go run ./research/blindtest analyze  -cutoff 2026-11-30   # freeze verdicts from bars <= cutoff → research/frozen/<cutoff>.json (refuses to overwrite)
go run ./research/blindtest validate -cutoff 2025-11-28   # score a frozen file against what happened (K1–K6 criteria inside the file)
go run ./research/blindtest export                        # engine on every bar since 2020 → research/out/export.csv (~1.5 min)
python research/panel.py && python research/research.py all   # pandas pattern research, TRAIN 2020–23 / VALID 2024–Nov25 / TEST Dec25+
python research/ml.py probe|freeze|validate <date>             # numpy ridge walk-forward; freeze = "rawan gerak besar" list → research/frozen/bigmove-<date>.json
python research/portofolio.py fetch|backtest|freeze|validate|picks   # murah+sehat portfolio research (rules locked in DECISIONS 2026-11-30): fetch fundamentals, backtest, freeze quarterly picks, validate forward test, write picks JSON
python -m unittest discover -s research/porto -t research          # Python tests for research/porto/
```

`main.go` calls `loadEnv(".env")` on startup (best-effort, never overrides real env). Env vars are listed under Deployment below — note `DATA_DIR` must be a real env var (`storage.DataDir` initialises before `.env` loads).

### Frontend (React + Vite) — run from `stock-api/ui/`
```bash
npm install
npm run dev                      # :5173, proxies /api/* to :1111
npm run build                    # outputs to ../static/ (served by Go)
npm test                         # Vitest: money.test.js (RiskCalc/Portfolio math, MoneyInput), practiceScore.test.js, detailHeader.test.js
npm run build && node node_modules/@playwright/test/cli.js test   # e2e (ui/e2e/*.e2e.js) at 1440/768/390 px against an isolated server on :1113 (e2e/start-server.mjs copies data/ to %TEMP%/idx-e2e); needs installed Chrome (specs: detail-saham, hari-ini; start-server.mjs also points FROZEN/FORWARD/RAPOR/PORTOFOLIO_DIR at the repo read-only)
SHOTS=1 node node_modules/@playwright/test/cli.js test e2e/screenshot-hari-ini.e2e.js --project=desktop --project=hp   # retake docs/panduan-hari-ini/img (skipped without SHOTS=1)
```

### Development workflow
- Terminal 1: `./stock-api.exe` (API + static files on :1111)
- Terminal 2: `cd ui && npm run dev` (hot-reload UI on :5173)
- Production: build UI first, then run the binary (single server)

### UI testing and guide screenshots
`docs/playwright-chrome-mcp.md` (2026-12-13): Playwright for anything repeated (regression tests, guide screenshots, narrow-screen audits), Chrome MCP only for one eye-check before commit. Never click "Analisa dengan Claude" or "Hapus" in automated tests, never let tests touch `stock-api/data/` (separate `DATA_DIR`/port, see `.claude/skills/verify`). Its "Catatan penyesuaian" section lists where the guide differs from the code (no per-stock URL yet, no frozen fixture yet). The user-facing guides are `docs/panduan-detail-saham/` and `docs/panduan-hari-ini/` (README + PDF, section L of the latter = review record of what may read as a buy signal): regenerate them from committed code and commit them separately.

## Architecture

### Backend (Go)

Request flow: `main.go` (Gorilla Mux) → `handlers/` → `analysis/` + `storage/` + `fetcher/`.

| Package / file | Responsibility |
|---|---|
| `models/` | `StockPrice` (OHLCV + date) and `StockData` (symbol + prices) |
| `fetcher/` | Yahoo Finance v8 chart API; appends `.JK` automatically |
| `storage/` | `./data/{SYMBOL}.json`; thread-safe via `sync.RWMutex` |
| `analysis/analysis.go` | Pure indicator math: SMA, EMA, RSI, MACD, Bollinger, Stochastic, ATR, OBV, ADX, VWAP (rolling 20), SAR, Ichimoku (spans displaced +26, chikou −26), Fibonacci, Pivots. Verified against a textbook/Pine reference (2026-10-22) — `indicators_test.go` pins ADX (Wilder), VWAP, Ichimoku |
| `analysis/amd.go` | Accumulation–Manipulation–Distribution (Wyckoff-style) phase detector |
| `analysis/adline.go`, `mfi.go`, `cmf.go` | Volume-flow indicators: A/D Line, Money Flow Index, Chaikin Money Flow |
| `analysis/bandar.go` | Bandarmology (broker accumulation/distribution) analysis over broker-summary data |
| `analysis/helpers.go` | Shared price-action helpers incl. `CandlePattern` — the one candle detector (engine, `/ai`, `/session` via `candleInfo`) |
| `analysis/saran.go` | **Saran** — the app's only verdict (since 2026-11-23, via `decide()`): BUY "Tren naik" = short (EMA10/20) & medium (EMA20/50) trend Bullish, close 0–1.5 ATR above EMA20, RSI14 50–65; SELL "Tren turun" = short & medium Bearish (description only, no plan); else WAIT. `Components` = the 4 checks (score 100/0), no score/confidence. Plan = close, stop −1.5 ATR, target +3 ATR (`SaranPlan`). `WarnRegime`: IHSG < SMA50 → `RegimeWarnNote` on a BUY, nothing hidden. Thresholds are the researched values — don't re-tune without a research run; under forward test (pass criteria in `docs/DECISIONS.md` and `docs/registry-sinyal.md`) |
| `analysis/decision.go` | **Old weighted engine — RESEARCH ONLY.** Not used by the app; kept unchanged because `research/rapor` and the frozen forward-test log (rules fixed 2026-11-20) score it. Shares `trendSet`/`srLevels`/`fractalSwings` with Saran |
| `analysis/decision_backtest.go` | Backtests Saran BUY calls per stock; exits via `planOutcome` (shared with calibration — same entry/stop/target/20-bar timeout rules). `planOutcome` charges `RoundTripCostPct` (0.4% = 0.15 buy + 0.25 sell), so every P&L/win figure in the app is after costs |
| `analysis/calibration.go` | Replays Saran over all stocks (no look-ahead) and records the ATR plan's real outcome for **every** verdict (so Tunggu/Tren turun show what entering anyway did) per verdict (BUY/WAIT/SELL) × IHSG regime (close vs SMA50; `^JKSE` fetched since 2020 so every bar has a regime). Replay runs in parallel over all CPUs; `handlers/calibration.go` serves the stale table while rebuilding in the background, and boot warms it: plan = entry next open, WIN if target before stop within 20 bars. Also the **projection**: per regime × 5/10/20-bar horizon × verdict, % of cases ending Bullish/Sideways/Bearish (move beyond 0.5 × ATR% × √h) + p10–p90 range — the only bull/side/bear odds in the app (`Projection.jsx`) |
| `analysis/fvg.go` | Fair Value Gap detection (also feeds decision engine confluence) |
| `analysis/levels.go` | **Key Levels** (chart button "S/R Auto") — auto support/resistance named R1..Rn / S1..Sn: trigger (close ≥2× in 15 bars above price), consolidation (4–8 bars, close range ≤0.8 ATR), unfilled gap (remaining part only), recent low (+double-bottom note), base (longest stay below price, P25–P75 of closes), 52-week low, swing fillers (max 2). Merged when <0.35 ATR apart, dropped when >30% or <0.25 ATR from close, snapped to IDX tick. Pinned against a frozen HRTA fixture in `levels_test.go`. Not used by the decision engine |
| `analysis/valuation.go` | 3-year PBV band (mean ±1/±2 SD of price ÷ book value per share; USD reporters converted via `USDIDR=X`) + quality screen from the Astronacci "5 Undervalued Stock" report: listing >10y, dividend yield ≥5%, avg ROE >12%, net income always positive (Yahoo has ~4 annual reports). `undervalue` = passes all four AND PBV below its mean. Info + screener filter only — does not change the Saran verdict (`scoreValuation` still feeds the research-only engine) |
| `main.go` static | `./static` served with `Cache-Control: no-cache` for index.html and `immutable` (1 year) for hashed `/assets/*`, so a new `npm run build` is picked up without Ctrl+F5 |
| `handlers/handlers.go` | Stock CRUD, update-all, latest, CSV export; helpers `canonicalSymbol`, `respond`, `loadPrices`, `doUpdate`, `updateAll` (guarded by `updateMu`) |
| `handlers/autoupdate.go` | `StartAutoUpdate` (called from `main`): boot refresh of stale stocks only + 15-min refresh in market hours |
| `handlers/analysis.go` | All `/api/analysis/*` endpoints (calls `analysis.*`) |
| `handlers/advisor.go` | `/decision` and `/decision-backtest` for one symbol (file name is historical) |
| `handlers/decision_detail.go` | Display-only extras on `/decision`: ADTV20, data freshness, per Saran check raw numbers + margin + estimated trigger close (verified by re-running the real `analysis.Saran` on one synthetic next bar; else `null` + reason). Never changes the verdict |
| `handlers/advisor_screen.go` | `GET /api/advisor/screen` — runs `decide()` (Saran) across all stocks; fact filters, sorted by turnover, no score ranking (`?mode=buy` = Tren naik only, `&min_turnover=&syariah=true&index=&undervalue=true`); each row carries `valuation`. Each row also carries card facts from `screen_facts.go` (final candles, so they match `as_of`; `change_pct` follows the live close): `rsi`, `ext_atr`, `vol_ratio`, `atr_pct`, `high52_pct`, `ma{above20,above50,has200,above200,slope50}`, `checks` (the 4 Saran Components), `spark` (last 60 final closes), `low52`/`high52`; response adds `breadth{total,uptrend,above50}` (rows passing `min_turnover`, before other filters). Server-side filter/sort/paging for the Hari ini infinite scroll: `&q=&max_price=&trend=&sort=proj&h=5|10|20&offset=&limit=` (no `limit` = every row, used by LongTermList); `matched` = count after all filters, `summary{BUY,WAIT,SELL}` = calibration of the first filtered row per verdict (before paging). Rows come from `screenCache` (`screenEntries`): one row per stock keyed by file mtime + regime + calibration build + 15-min bucket, cold misses computed in parallel |
| `handlers/calibration.go` | In-memory calibration cache (rebuilt when newest stored bar or stock count changes; `^JKSE` via `jkseBars` for regime). Attached as `calibration` (lookup by verdict + regime) to `/decision` and every screen row; screen also returns `regime`. Fast path: `statStamp()` (newest data-file mtime + count, stat only) unchanged since the key was last confirmed → cached table without parsing all files |
| `handlers/logo.go` | `GET /api/logo/{symbol}` — company logo proxied from FMP (`{SYM}.JK.png`, no key), cached in `DATA_DIR/logos/` (7-day browser cache). A `.none` marker (30-day TTL) only on a definite miss (404 / non-image / oversize); network errors and other statuses retry next time |
| `handlers/syariah.go` | Syariah set = OJK DES Periode II 2026 Lampiran I (KEP-31/PM.01/2026, 639 stocks, `isSyariah`); `syariahValidUntil` drives `syariah_stale` in the screen response + UI warning. Replace from the next DES PDF (±1 Dec / ±1 Jun) |
| `handlers/indices.go` | IDX30/LQ45 sets + `indexValidUntil` (BEI re-evaluates quarterly, announced ~late Jan/Apr/Jul/Oct) |
| `handlers/indices.go` | Hardcoded IDX30/LQ45 constituent sets (`isIDX30`/`isLQ45`) → `idx30`/`lq45` on stock list + screen rows; screen filter `?index=idx30\|lq45`. BEI re-evaluates quarterly (Feb/May/Aug/Nov) — edit manually |
| `handlers/ai.go` | `GET /api/analysis/{symbol}/ai` — **rule-based local** "Ulasan otomatis" (no external LLM): EMA trend language, the 4 Saran checks (lists unmet ones), plan only on BUY, regime + calibration evidence with overlap note, swing-fraktal levels, valuation info, uploaded report sources; no indicator vote |
| `handlers/ihsg.go` | `GET /api/ihsg` — Jakarta Composite Index; owns `jkseBars()`, the single `^JKSE` fetch (2y, cached 60s) shared with calibration regime + auto-update holiday check |
| `handlers/broker.go` | Broker-summary data CRUD under `./data/broker/{SYMBOL}.json`; includes `/mock` generator for test data. Mock files carry `"source": "mock"` and `LoadBrokerDays` ignores them, so synthetic flows never reach the decision engine |
| `handlers/reports.go` | PDF research reports — list/upload/delete under `./data/reports/{SYMBOL}/`; uses `github.com/ledongthuc/pdf` for text extraction (consumed by AI handler). **Gotcha:** upload no longer spawns anything; `POST …/reports/{id}/analyze` (manual button per report, `resolveReport` id lookup shared with DELETE) opens a Claude Code terminal (`openClaudeTerminal`, hardened prompt: PDF = untrusted data, sourced figures only) that writes `./data/fundamentals/{SYMBOL}.json`; non-Windows → 501. Stored names go through `safeReportName` (`[A-Za-z0-9._-]` only) because the path lands in a `cmd` command line; analyze refuses older names with other characters |
| `handlers/valuation.go` | Valuation cache `data/valuation/{SYMBOL}.json`, refreshed weekly in the auto-update goroutine (`FetchLongHistory` 3y + `FetchFundamentals`). Also owns **`decide(sym, prices)`** — the one call every handler uses for a verdict. **Final candles only (K-11):** `finalPrices` (autoupdate.go) drops today's bar before 16:15 WIB or while the file was written before 16:15, and `Decision.AsOf` = the close date used (UI: "Saran per close …"); price/change fields stay live. Then (`analysis.Saran` + PBV band as info, then `analysis.WarnRegime` with the `^JKSE` regime on the stock's last bar; `^JKSE` unavailable → no warning): `/decision`, screen, `/ai`, overview, session |
| `research/` | **Engine report card** (not part of the server). `blindtest/` (Go, own `main`): `analyze` freezes the Saran verdicts on a cutoff (calibration rebuilt from bars ≤ cutoff; each row also stores the ATR `base_stop/base_target` = random-entry baseline), `validate` scores them later (S1–S3 for Saran freezes, K1–K6 kept in old files), `export` replays the old engine on every bar. `frozen/` is committed evidence (2025-11-28 = first blind test); `out/` is gitignored scratch. `panel.py` + `research.py` (pandas) = pattern research. Findings 2026-11-02: score rank IC ≈ 0 for picking stocks; only the regime gate and the projection bands held out-of-sample. `ml.py` (2026-11-03): direction unpredictable, vol/drawdown = ATR14 alone, only "big move" (|20d ret| > 2σ) beats ATR — under forward test |
| `research/rapor/` | **Rapor Indikator** (`docs/rapor-indikator-plan.md`, own `main`): 48 buy signals + 46 value indicators (rank IC; incl. Yahoo FY2022+ fundamentals, cache `research/out/fund/`) + 24 market/macro/calendar timing conditions, using the app's own `analysis.*` code. Market-neutral excess (vs all liquid stocks same date), total return, T+1 open, 0.4% cost, ARB/ARA locks, 20-bar dedupe, month-block bootstrap + Benjamini-Hochberg q, random entry p95, 10-slot portfolio vs IHSG, ±30% parameter neighbours, sector/liquidity/regime breakdown → grade A–F. Each run also appends the **forward-test log** `research/forward/<date>.json` (hash-chained, final candles only: after 16:15 WIB and data saved after the close) and scores it; `forward.n` counts ON-TIME logs only (confirmation); logs written after the next session's open (`isBackfill`) go to `n_backfill`/`excess_backfill`, reported never counted (DECISIONS 2026-12-12). `pra1212.go` = pre-registered P1 pullback EMA20, P2 breadth ≥ 50% (ADTV20 ≥ Rp2 M, `breadthMinTO`), P3 Saran + breadth, plus a plain Saran comparator — all grade D, logged from 2026-12-12 only (`addedOn`). 2026-11-20 (after review fixes: 20k bootstrap, direction picked without TEST): all-stocks 1 of 120 significant (VIX > 25, timing), no buy signal beats IHSG as a portfolio |
| `research/forward_daily.cmd` | Windows Task Scheduler job "IDX Rapor uji maju" (Mon–Fri 17:00): starts the backend if down, update-all, both Rapor runs → appends the forward-test logs (from `forwardStart` 2026-11-20). Python = `C:\Python313` (the PATH default 3.15 lacks numpy). A failed step → `msg *` popup + `finished with failures:` instead of `done`. Closing its console window kills the run (exit 0xC000013A). Logs still need a manual commit |
| `research/saransens/` | Saran robustness study (own `main`, descriptive only — never re-tunes): replays `analysis.Saran` per bar, exits via `analysis.PlanOutcomeExit` (non-overlapping, like `BacktestDecision`), tick via `analysis.RoundTick`. 2026-12-09: −0.52%/trade one-position-per-stock (≈0 when IHSG ≥ MA50); the app's calibration looks better only because it counts overlapping trades |
| `research/l1/` + `research/l1_check.py` | Layer 1: dumps app indicators, compares with TA-Lib (60/60 within 2-decimal rounding after the SAR flip-day fix) |
| `handlers/research_status.go` | `GET /api/research/status` — the forward tests (saran = Uji A with 12-freeze cap `saranMaxFreezes` (K-26) and bars looked up by the file's `cutoff` field, not its calendar name (K-27); uji_b / uji_b_prime from `research_uji_b.go`; bigmove = `dihentikan` 2026-12-02 → UI "Arsip Uji" with `gagal`, portofolio, rapor_log) computed only from evidence files + stored prices: Saran freezes in `research/frozen/YYYY-MM-DD.json` (criteria S1…) scored with `analysis.PlanOutcome` (cost incl.) vs the frozen random baseline, plus a `descriptive` block (per IHSG regime + CI 90% via `blockBootstrapCI`, blocks = freeze cohorts, shown from 2 cohorts; never changes the S1–S3 verdict — reuse for Uji B/B′ scoring); big-move vol250 label re-implemented from `research/ml.py` (cross-checked: freeze 2026-11-02 = 1.19% of 84 vs 0/8 flagged, same as Python); portfolio from `research/frozen/portofolio-<date>.json` + `research/portofolio/validate/`; Rapor log from `research/forward/` (+ `backfill` count/dates per universe via `logBackfill`, mirror of rapor `isBackfill`). Interim numbers carry "sementara — belum vonis". Dirs: `FROZEN_DIR`, `FORWARD_DIR`, `PORTOFOLIO_VALIDATE_DIR`; Dockerfile copies them. ~1.5 s per call (reads every frozen stock's file) |
| `handlers/research_uji_b.go` | **Uji B** (informational) + **Uji B′** (decides the +10%/−5% exit in the app, K-25) scoring, one pass over Saran freezes ≥ `ujiBStart` (2026-12-31): exit close × 0.95 / × 1.10 via `analysis.PlanOutcomeExit`; gates judge **completed cohorts only** (a cohort with an open trade is listed `counted:false`); Uji B G1–G6 (paired d vs Uji A, Baseline A = IHSG + 2.5%/yr, Baseline B = 1000 random draws p90, G5, G6 always pending until R1–R7, K-28); Uji B′ G1′–G3′ on e = trade − cohort market mean; 12-cohort cap; seeds fixed (rules + interpretations in DECISIONS 2026-12-02/09/12) |
| `handlers/system_status.go` | `GET /api/system-status` (K-17) → `SystemBanner.jsx` in App: `job_failed` = last 5 ^JKSE sessions without a `done` line in `research/out/forward_daily.log` (`FORWARD_LOG`; parses US-locale `%date%`; today skipped before 18:00 WIB; log missing → `job_checked:false`), `stale` = stocks whose newest bar is older than the last closed session (BRD R6). Anomaly banner not built (needs R1–R7) |
| `handlers/rapor.go` | `GET /api/research/rapor[?universe=sehat]` — serves the newest `research/rapor/*.json` (or `sehat/`); `RAPOR_DIR` overrides; Dockerfile copies the JSON. 2026-11-23 sehat run ("tenang relatif"): EBITDA÷EV grade A, PBV/PER low + VIX > 25 grade B, technical signals still D — candidates until the forward test confirms |
| `handlers/portofolio.go` | `GET /api/research/portofolio` — serves the newest `research/portofolio/picks/*.json` (murah+sehat top 10 + evidence status); `PORTOFOLIO_DIR` overrides; 404 with the command to run when none |
| `research/porto/` + `research/portofolio.py` | Murah+sehat portfolio research (rules locked in DECISIONS 2026-11-30; quarterly rebalance, 3-month hold, stop 12.5%); backtest gate passed, forward test from Jan 2027. `forward.py` guards: freeze refuses when `rules_core_sha256()` ≠ `APPROVED_CORE_SHA256` (new rules need a new approval in DECISIONS); freeze/validate refuse impossible moves in held/eligible stocks; validate re-uses frozen rankings with entry+exit from current data and reports `holdings_by_quarter` + `stop_exits` |
| `handlers/fundamental.go` | Read/write arbitrary JSON to `./data/fundamentals/{SYMBOL}.json` |
| `handlers/dividends.go` | Dividend calendar: Yahoo dividend history for all tracked stocks (`fetcher.FetchDividends`, cached 24h in `data/dividends/yahoo.json`) → `riwayat` rows + `perkiraan` (last 12 months projected +1y, specials >3× median skipped). Manual official announcements in `data/dividends/calendar.json` suppress nearby projections |

**Routes** (registered in `main.go`):

- Stocks: `GET/POST /api/stocks`, `POST /api/stocks/update-all`, `POST /api/stocks/backfill` (extend history back to `historyStart` = 2020-01-01; new stocks start there too), `GET/DELETE /api/stocks/{symbol}`, `GET /api/stocks/{symbol}/latest`, `POST /api/stocks/{symbol}/update`, `GET /api/stocks/{symbol}/export.csv`
- Reports: `GET/POST /api/stocks/{symbol}/reports`, `DELETE /api/stocks/{symbol}/reports/{id}`, `POST /api/stocks/{symbol}/reports/{id}/analyze` (manual Claude terminal, Windows only)
- Fundamental: `GET/POST /api/stocks/{symbol}/fundamental`
- Analysis (`/api/analysis/{symbol}/*`): `summary`, `indicators`, `sma`, `ema`, `rsi`, `macd`, `bollinger`, `stochastic`, `atr`, `obv`, `adx`, `vwap`, `sar`, `ichimoku`, `fibonacci`, `fvg`, `levels`, `avwap`, `pivots`, `amd`, `adline`, `cmf`, `mfi`, `decision`, `decision-backtest`, `ai`
- Dividends: `GET /api/dividends` (`?refresh=1` re-fetches Yahoo), `POST /api/dividends` (replaces manual entries)
- Market: `GET /api/overview`, `GET /api/advisor/screen`, `GET /api/logo/{symbol}`, `GET /api/calibration`, `GET /api/session`, `GET /api/ihsg`
- System: `GET /api/system-status` (K-17 banner: job harian gagal = sesi tanpa `done` di `research/out/forward_daily.log` dalam 5 sesi terakhir; saham basi tanpa candle final)
- Research: `GET /api/research/rapor`, `GET /api/research/portofolio`, `GET /api/research/status`
- Broker: `GET/DELETE /api/broker/{symbol}`, `GET /api/broker/{symbol}/summary`, `POST /api/broker/{symbol}/mock`

**Incremental fetching** (`doUpdate`): reads last saved date, re-requests from it (refreshes a partial intraday candle), merges via `mergePrices` (dedupe by date, re-sort). History depth = `historyStart` (2020-01-01). Every ingest path runs `dropHolidayFillers`: Yahoo pads IDX holidays with flat zero-volume bars (e.g. 14–15 & 27–28 May 2026); bars like that on a date `^JKSE` did not trade are dropped (illiquid no-trade days are kept). `POST /api/stocks/backfill` also cleans stored files. **Split repair** (`handlers/splits.go`, run in `doUpdate` + backfill): a one-day close ratio outside 0.70–1.40 is impossible on IDX = a corporate action Yahoo adjusted only in its full history → refetch from `historyStart` and take Yahoo's bars if the jump is gone, else back-adjust earlier bars by the ratio (prices stay fractional — rounding re-creates jumps). Each event is logged in the file's `adjustments` (date, ratio, method yahoo|ratio). Mirrors `research/porto/splits.py`.

**Symbols** stored without `.JK` (e.g. `BBCA`). `canonicalSymbol()` strips `.JK` from user input; fetcher re-adds it internally. `ValidateSymbol` middleware (on `/api`) and `AddStock` reject anything but `[A-Za-z0-9]{1,12}(.JK)?`, so `{symbol}` can never carry path separators into `filepath.Join`. Persisted JSON goes through `storage.WriteJSON` (temp file + rename).

**Server limits** — `http.Server` timeouts (WriteTimeout 10 min because update-all is sequential) and a 40 MB body cap (`limitBody`).

**API envelope** — every endpoint returns `{ "success": bool, "message": "...", "data": {...} }`. Helper `respond(w, status, ok, msg, data)`.

### Frontend (React)

Views (in `App.jsx`): `today` (AdvisorScreen, default) | `stock` (StockPanel) | `overview` (Pasar) | `portfolio` | `dividends` | `practice` | `kamus` | `rapor` (Rapor.jsx — indicator report card, helpers in `rapor.js`/`rapor.test.js`; third tab "Status uji maju" = `UjiMaju.jsx` + `ujiMaju.js`/`ujiMaju.test.js`). All views except StockPanel are code-split via `React.lazy` + `Suspense`; ChartTab is also lazy. View is mirrored into `history.state`; `migrateView` maps legacy names `watchlist`/`advisor` → `today`, `session` → `overview`, `home` → `stock`.

**Look (unslop 2026-12-09)** — graphite `tv-*` ramp + one cobalt accent (`tv-accent`, `tv-blue`), `tv-sub` secondary / `tv-muted` meta text; green/red only for price up/down and pass/fail. No emoji (line icons from `components/icons.jsx`, 16px, stroke 1.5, `size` prop), no glows/gradients/looping motion, sentence case, weights 400/500 (600 for one key figure), `tabular-nums`. Signature: quiet mono stamp `per close 8 Des` / `n = …` next to decision numbers. UI copy fully Indonesian.
Surfaces (2026-12-09 card pass): every view sits on `.page-gradient` (index.css, on App's scroll area: graphite + cobalt fields); one card look everywhere = the Hari ini card: no fill (the gradient shows through), `border-tv-border`, `rounded-2xl`, `shadow-[0_8px_24px_rgba(0,0,0,0.35)]`; only modals keep the opaque `bg-tv-card` (#19191b). The user tried a grey #26272B card and preferred this (2026-12-09). StockCard: Inter, white text, no meter bars; the only colour is up/down percentages (change %, dari puncak 52m) + the sparkline. Floating bar/filter panel: `bg-black/30` + blur (not grey). Sidebar/header stay dark `glass`. `fin-*` tokens (Fira via `font-finsans`/`font-finmono`) remain for the floating bar controls, sidebar active states (`fin-accent` solid + check = picked) and LongTermList. `body` (not `*`) sets Inter so containers can switch font; `:root { color-scheme: dark }` keeps native selects/inputs dark.

```
App.jsx                       ← global state (stocks[], selected, view, toast); mounts useAlertChecker + IHSGBadge
├── Sidebar.jsx               ← slim nav hub: stock list + search + "Perbarui semua" + rail (Hari ini, Pasar, Portofolio, Dividen, Latihan, Rapor, Kamus, Alarm, Tambah); change shows 0,0% grey when flat (`change_pct` is a pointer in the stock summary)
├── AdvisorScreen.jsx         ← (view=today, DEFAULT) "Hari ini" (copy reviewed 2026-12-13 batch 3: no "terbaik"/"rekomendasi", pinned by `e2e/hari-ini.e2e.js`): one live Uji maju line (`UjiStatus`, no hardcoded banner), regime banner once, per-verdict summary once titled "Hasil andaian bila tetap masuk…" in neutral colour (overlapping trades + projection, from the response `summary`), "Saham yang sedang naik" breadth line, a sentence under "N saham diperiksa" saying what the order is (turnover, or "Selisih perkiraan tertinggi" = Bullish% − Bearish%), "Kartu per baris" picker (1–4, localStorage `hari-ini-cols`, Jangka pendek only; grid 2 columns from 1024 px, 4 from 1440 px), infinite scroll (24 rows per page, next page fetched while the end is ~2400px below the fold; module-level `screenMem` restores the first page on return). Filters live in a floating bar at the bottom (sticky only once the `summary-end` marker has scrolled above the icon slot, inline at page end before that, so it never covers the summary): a round icon that morphs into the bar with GSAP Flip (`gsap` dep, only here; Esc/outside click/× collapse) + a filter popover; all filters/sort are sent to the server. "Jangka pendek | Jangka panjang" switcher — panjang = LongTermList.jsx ("Kandidat murah dan sehat", top 10 by score from `api.portofolio()`, price + sparkline from the screen)
│   └── StockCard.jsx         ← memoised Hari ini card: logo tile (`/api/logo`), price + change, sparkline (`sparkline.js`, tested), verdict badge + 4 Saran checks, PBV chip via `zoneLabel` ("di bawah/di atas rata-rata 3 tahun", never "murah"; "Lolos saringan nilai" = undervalue), "rata-rata transaksi Rp… per hari", meters (dari harga tertinggi 52 minggu, RSI zone 50–65, volume ×), MA20/50/200 as text via `maText` + slope, plan Acuan/Stop/Target/R:R + per-close stamp for BUY only (`showPlan`; Tunggu/Tren turun show `noPlanText` "Belum ada rencana karena statusnya …", DECISIONS 2026-12-13); every BUY plan carries `regimeLabel`: down → "baru untuk dicoba tanpa uang asli — historis −1,65%/trade", otherwise "belum terbukti, sedang diuji dengan data baru" (`REALISTIC_DOWN` in `utils.js` = saransens one-position-per-stock, not calibration; `regimeDetail` tooltip shows both)
├── StockPanel.jsx            ← (view=stock) header (verdict, Acuan/Stop/Target/R:R + per-close stamp, regime warning once = `regimeLabel` on BUY, `UjiStatus` line on BUY) + chart + tabs Saran/Risiko/Laporan
│   ├── ChartTab.jsx          ← lightweight-charts candlestick + EMA10/20/50 (the Saran checklist EMAs, not SMA) + volume, S/R Auto (nearest R/S by default, toggle for all), Proyeksi; TradingView-style: fullscreen (F/Esc), shortcuts (←/→, +/−, Alt+R, D/W/M, "?" popover), magnet crosshair, drawings (horizontal + trend line, select/Delete, saved per symbol in localStorage `chart-drawings:<SYM>`, delete-all has 8 s undo, via `chart/drawings.js` + `TrendLinePrimitive.js`; trend lines daily-only); "Harga disesuaikan" badge + daily markers from the stock's `adjustments` (`describeAdjustment` in `ujiMaju.js`)
│   ├── Advisor.jsx           ← "Saran" tab: verdict + checklist + evidence (calibration, backtest); plan figures live in the header; on BUY: `UjiStatus` + `regimeLabel`/`regimeDetail`
│   ├── UjiStatus.jsx         ← one quiet line "Uji maju: Uji A … · Uji B′ …" (`ujiLine`), `api.researchStatus()` fetched once per page load (module-level promise); also once in AdvisorScreen
│   ├── RiskCalc.jsx          ← "Risiko": position sizing / stop-loss helper
│   └── ReportUpload.jsx      ← "Laporan" tab: PDF upload/list/delete; renders FundamentalAnalysis.jsx
├── Pasar.jsx                 ← (view=overview) "Pasar": stat row (candles from `api.session`, verdict counts from `api.overview`) + tabs Sesi terakhir | Peta (MarketHeatmap) | Rekap mingguan (WeeklyRecap)
├── Portfolio.jsx             ← (view=portfolio) holdings tracker; input form matches IDX broker reporting format
├── Dividends.jsx             ← (view=dividends) dividend calendar by month; star + est. payout for Portfolio holdings (reads its localStorage)
├── Practice.jsx              ← (view=practice) "Latihan" trading-plan practice (plain stats, no badges)
├── AlertsPanel.jsx           ← modal; exports useAlertChecker (5-min poll, mounted in App)
├── IHSGBadge.jsx             ← header badge; polls /api/ihsg every 60s (backend caches 60s)
└── AddStockModal.jsx         ← POST /api/stocks (symbol + optional from-date)
```

**`api.js`** — fetch wrapper; throws on `success: false`; namespaces: `api.stocks.*`, `api.analysis.*`, `api.dividends.*`, plus top-level `api.overview()`, `api.advisorScreen()` (filters + `offset`/`limit`), `api.session()`, `api.ihsg()`, `api.calibration()`. Only endpoints the UI calls have wrappers.

**`money.js`** — pure money math (`positionSize` (rounds stop/targets to the IDX tick via `roundTick`, mirrors analysis `roundTick`, nearest tick), `averagePrice`, `positionPnL`, `portfolioTotals`) used by RiskCalc + Portfolio; tested in `money.test.js`.

**`utils.js`** — `fmt` is the one number format (id-ID, tested in `utils.test.js`): `price` `5.925`, `pct` `−9,20%` (U+2212 minus), `num`, `mult` `0,95×`, `rr` `1:2,0`, `vol` shares `rb/jt/M`, `idr` rupiah `Rp…jt/M/T` ("M" = miliar everywhere). Also `colorOf`/`signalStyle`, `LW_BASE` shared lightweight-charts options (Practice). `signalLabel` is the one display mapping for verdicts — descriptive, not imperative (BUY→"Tren naik", WAIT→"Tunggu", SELL→"Tren turun"; STRONG_* only in legacy payloads). `calibShort` leads with avg P&L/trade, win rate second. `zoneLabel` maps backend PBV zones (murah/sangat murah/…) to display text relative to the stock's own 3-year mean (ValuationCard + StockCard); `maText` = MA20/50/200 position as words.

**Charting libs** — `lightweight-charts` v5 only: ChartTab (TradingView-style: OHLC legend top-left, D/W/M timeframe resampled client-side in `chart/bars.js` (+ SMA/RSI/MACD, tested in `bars.test.js`), RSI/MACD as lower panes, log scale; Projection is daily-only; Fib/AVWAP/FVG overlays and the Indicators tab were removed 2026-12-09 — all grade D in Rapor), Practice (time axis hidden). The trend-line tool reads clicks from the DOM (`pointerdown` + `click` on the chart container, drag > 5 px ignored, lower panes ignored), not `subscribeClick`: lightweight-charts 5.2 drops a 2nd click within 500 ms that lands > 5 px away (neither click nor dblclick fires). Backend notes built with `%.1f` ("0.9 ATR") are shown through `idDecimal` (utils.js; same helper in handlers/ai.go) — display only, analysis strings unchanged.

### Data & storage

| Path | Content |
|---|---|
| `./data/{SYMBOL}.json` | OHLCV time series — `StockData` struct, `prices` always sorted by date string (lex-sort is correct for `YYYY-MM-DD`) |
| `./data/valuation/` | Weekly PBV-band cache per stock (gitignored; rebuilt in the background on a fresh volume) |
| `./data/logos/` | Logo cache for `/api/logo` (`{SYM}.png` or `{SYM}.none`); gitignored + dockerignored |
| `./data/dividends/` | `yahoo.json` (auto cache) + `calendar.json` (manual announcements). Subdir on purpose: `storage.List` treats every `data/*.json` as a stock |
| `./data/fundamentals/{SYMBOL}.json` | Fundamental analysis JSON — written by the Claude Code terminal spawned on PDF upload; Laporan tab only reads it |
| `./data/reports/{SYMBOL}/{timestamp}_{filename}.pdf` | Uploaded PDF research reports; AI handler reads text from these |
| `./data/broker/{SYMBOL}.json` | Broker-summary (bandarmology) data; `/mock` endpoint can generate test data |

No database. Concurrent writes to OHLCV files are protected by `sync.RWMutex` in `storage/storage.go`. Other dirs (`fundamentals/`, `reports/`, `broker/`) are written without an in-process lock — handlers assume single-user usage.

### Tailwind custom colors

Defined in `ui/tailwind.config.js`. `tv` namespace (app-wide): `tv-bg` (#141415), `tv-deep`, `tv-card` (#19191b, modals/inputs; cards have no fill), `tv-hover` (#232325), `tv-border` (white 8%), `tv-text`, `tv-sub`, `tv-muted`, `tv-green`/`tv-red`/`tv-yellow` (the only up/down/warn colours; `fin-up`/`fin-down`/`fin-warn` alias them), `tv-blue`, `tv-accent`, `tv-input`. `fin` namespace (Hari ini cards, floating bar, sidebar states): `fin-grey` (#26272B, sidebar active row), `fin-float` (#3A3B41 bar/panel), `fin-accent` (#3B82F6 picked state), `fin-text`/`fin-sub`/`fin-label`, `fin-raised`, `fin-border`.

## Deployment (Fly.io)

Single container: the Go binary serves both `/api/*` and the built UI from `./static`.

```bash
fly launch --no-deploy   # first time only; fly.toml is already committed
fly volumes create idx_data --region sin --size 1
fly secrets set AUTH_USER=... AUTH_PASS=...
fly deploy
```

| File | Role |
|---|---|
| `stock-api/Dockerfile` | 3 stages: node builds UI → `go build` → alpine runtime |
| `stock-api/fly.toml` | app config; volume `idx_data` mounted at `/data`, port 8080 |
| `stock-api/.dockerignore` | keeps `data/reports/` PDFs and `node_modules` out of the image |

**Env vars** (real env only — `.env` is read in `main()`, after `storage` has already initialised):

| Var | Default | Notes |
|---|---|---|
| `DATA_DIR` | `./data` | root for OHLCV, `broker/`, `fundamentals/`, `reports/` |
| `SEED_DIR` | *(unset)* | when set and `DATA_DIR` is empty, `seedDataDir()` copies the image snapshot in — first boot on a fresh volume |
| `PORT` | `1111` | Fly sets 8080 |
| `AUTH_USER` / `AUTH_PASS` | *(unset)* | both set ⇒ HTTP basic auth on every route; unset ⇒ open locally, but **refuses to start on Fly** (`FLY_APP_NAME` set) |

**Deployment-specific behaviour:**
- `data/` is committed to git (~19 MB OHLCV, daily bars since 2020) so the image ships a snapshot. `data/reports/` stays gitignored.
- `openClaudeTerminal` (PDF upload → Claude CLI) is gated to `runtime.GOOS == "windows"`; on the server it's a no-op, since an upload-triggered `exec` is remote code execution.
- In-process auto-update (`handlers/autoupdate.go`): at boot refreshes only stale stocks (outside market hours a stock is fresh when its newest bar is the latest `^JKSE` session and the file was written after that day's 16:15 close), then every 15 min on IDX trading days 09:00–16:15 WIB (holiday = `^JKSE` has no bar today). Shares `updateMu` with `POST /api/stocks/update-all` (endpoint waits, auto tick skips). On Fly it only runs while the machine is awake, and a cold start outside market hours only pulls stocks missing the latest final candle.
## Key constraints

- **IDX only** — Yahoo Finance `.JK` suffix; prices are integers (Indonesian Rupiah, no decimals). IHSG uses `^JKSE`.
- **No database** — file-based persistence only. OHLCV is `RWMutex`-protected; `fundamentals/`, `reports/`, `broker/` assume single-user.
- **PDF dependency** — `github.com/ledongthuc/pdf` (text extraction for uploaded research reports).
- **AI endpoint is local, upload flow is not** — `/api/analysis/{symbol}/ai` is rule-based (no external LLM call). PDF upload is inert; only the manual "Analisa dengan Claude" button (`POST …/reports/{id}/analyze`) spawns a Claude Code terminal via `os/exec` (`reports.go`): requires `claude` CLI installed, Windows-only (`wt`/`cmd start`), and assumes localhost single-user — do not expose the server to a network.
- **UI text is Indonesian** — user-facing labels/messages in Bahasa Indonesia (e.g. tabs "Saran", "Laporan"; view "Latihan").
- The `ui/` Vite build outputs to `../static/` (i.e. `stock-api/static/`), which Go's `http.FileServer` serves at the root.
