# Desain: Gabungan Murah+sehat × Tren naik × Peringatan arah turun

Tanggal: 2026-12-01 · Status: rancangan disetujui sebagian, BELUM dikerjakan (user menunda; akan dilanjutkan di laptop lain).

## Keputusan user (2026-12-01)
- Syarat valid ketat (di bawah) DIKUNCI.
- Tanpa uji maju untuk sekarang: hanya backtest. (Catatan: hasil backtest di data yang sudah dilihat = 'lolos uji awal', bukan bukti.)
- Filter IHSG ≥ SMA50 hanya info, bukan syarat masuk.
- Eksekusi menunggu aba-aba user; model per bagian dipilih manual oleh user.

Dirancang lewat workflow: 3 rancangan (minimal, risk-first, evidence-first) → 3 juri → sintesis.

## Nama
Gabungan: Murah+sehat (pilih saham) x Tren naik (pilih hari) x Peringatan arah turun (pilih keluar), paper account, baselines stratified by quarter

## Universe
No new parameters. The universe on signal date t is the top10 of the latest quarterly list q with q.signal <= t < next q.signal (a list's own signal date counts; the day before the next list does not). The lists are read ONLY from the committed frozen file stock-api/research/frozen/portofolio-backtest-2026-12-01.json (file sha256 6199d71bf5d42f51a54bb5d6bd2a8696ed375e2ba3568c5b22482c74b052c268, rules_sha256 7e9ad8a6...). It has 14 quarters, 2023-04-03 to 2026-07-01, 29 distinct names (ADRO/ITMG/UNTR each in 12 of 14). The lists are point-in-time with a 90-day report lag, under the murah+sehat rules locked in DECISIONS 2026-11-30. Nothing is recomputed in Go or Python, so there is one source of truth. The last list (2026-07-01) is valid through 2026-09-30, and no signal from 2026-10-01 onward is taken in the backtest (that quarter has no frozen top10). The stock must also be liquid[t] under the existing purbaya liquidity() (>= 120 bars, 60-bar median close x volume >= Rp2 bn). Only the 127 tracked stocks are used, and every output prints the survivorship note (35 added by today's liquidity in aad054c).

## Masuk
Signal at the close of bar t when all of these hold: (a) the stock is in the universe on t; (b) liquid[t]; (c) analysis.Saran(prices[:t+1]).Signal == "BUY", the app's own code called directly with no copy, so the thresholds are untouched: EMA10/20 and EMA20/50 Bullish, close 0 to 1.5 ATR14 above EMA20, RSI14 50-65; (d) date[t] >= 2023-04-03. There is no IHSG regime filter and no extra no-warning guard (both would be added in-sample filters). Entry is the next open through purbaya entryAt, which retries ARA-locked bars up to 5 days and otherwise counts the trade as not filled. One position per stock, using the runStrategy 'free' logic: a signal is ignored until the day after the previous exit bar.

## Keluar
purbaya stock.simulate(t) is reused unchanged. Target = entry + 3 x ATR14[t] and stop = entry - 1.5 x ATR14[t], both fixed before buying (the same as SaranPlan). Bars are scanned from the entry bar. Stop is checked first and fills at min(stop, open) on a gap down. Target fills at max(target, open) on a gap up. A PERINGATAN 'arah turun' at any close, meaning (DI- > DI+ AND ADX rising AND ADX > 20) OR (close < SMA20 AND SMA5 < SMA20), sells at the next open. Otherwise the trade exits on time at the close of bar t+20. An ARB-locked sell moves to the next unlocked open (max 10 bars). Cost is 0.4% round trip (0.15 buy + 0.25 sell). A trade with a daily close ratio < 0.70 or > 1.40 between t+1 and the exit is dropped as a split and counted per symbol. Unresolved, not-filled and stuck trades are counted and not scored. Leaving the top10 at a rebalance does NOT force an exit.

## Pembanding
Seed 20261202, 1,000 sets per baseline, run through the same simulate(), costs and drops. Unresolved, not-filled and split draws are redrawn. Draws ignore the one-position rule, the same as purbaya randomMeans. STRATIFIED BY CALENDAR QUARTER of the signal date: for each quarter Q, draw n_Q stock-days from that quarter's pool, where n_Q = the strategy's resolved trades signalled in Q. (A) 'Fundamental saja': the pool is the stock-days in Q that are liquid AND in the universe. This measures what the Saran timing adds on top of murah+sehat. (B) 'Teknikal saja': the pool is the stock-days in Q that are liquid AND Saran BUY on any of the 127 stocks, with no fundamental filter. This measures what murah+sehat adds on top of Tren naik. Statistic = mean P&L per set; the output reports the median, the p95 (nearest rank, the 950th of 1,000) and the strategy's percentile. Per-year medians come from the same sets, split by signal year. DESCRIPTIVE ONLY, never part of the verdict: a source ladder of (L0) random over all liquid stock-days, stratified the same way; (L1) the plain mean of all pool-B trades; (L2) the plain mean of all pool-A trades; (S) the strategy. Also descriptive: the IHSG >= / < SMA50 split of S, the result excluding coal/energy, original-92 vs added-35, and the share of trades from ADRO+ITMG+UNTR.

## Syarat lulus
Locked in docs/DECISIONS.md, committed BEFORE the first run on real data. After that, rules can only become stricter. The verdict comes from UTAMA only.
VALID (LANJUT ke uji maju) requires ALL of:
(1) n >= 40 resolved trades.
(2) Mean P&L per trade after costs > 0.
(3) Mean > p95 of stratified A.
(4) Mean > p95 of stratified B.
(5) Per-year consistency: the strategy mean beats the per-year median of A in at least 2 of the 3 years 2023 (Apr-Dec), 2024 and 2025. A year with fewer than 5 trades counts as NOT beaten.
If n < 40: BELUM CUKUP. There is no verdict, the design is parked, and only a forward test could decide it. The rule is not widened (no top-N other than 10, no other trigger).
Any other failure: TIDAK VALID. The idea is parked and recorded in DECISIONS, with no re-tuning (no other ATR multiples, hold, warning, regime filter or Purbaya entry swap). Any variant runs only into a separate file, labelled descriptive, like -maxstop.
Printed with the verdict (not part of the gate):
- A power statement: per-trade SD, SE = SD/sqrt(n), and the minimum detectable edge ~ 2 x SE over each baseline median, so a failure reads 'cannot detect', not 'no edge'.
- The number of distinct signal months (effective n).
- Target-hit count and %; exit mix (target/stop/peringatan/waktu); warning-exit share against the stated expectation (< 50%; if above, note that the result mostly measures the warning rule).
- Win %, mean, median, sum, and the Rp1 jt-per-trade illustration.
- Per year and per stock; coal share; split drops per symbol, explicitly including ADRO around the Oct 2024 AADI distribution.
- A Rp10 jt illustration with whole lots of 100 shares and at most 3 concurrent positions.
Whatever the outcome, 2023-2025 has been seen (Saran thresholds come from the 2020-Nov 2026 panel and the top10 lists from a backtest already looked at). VALID only earns a forward test; it is not evidence and changes nothing in the app.

## Periode
By signal date. UTAMA (verdict) = 2023-04-03 to 2025-12-31, using 11 frozen lists from 2023-04-03 to 2025-10-01. Its per-year blocks are 2023 Apr-Dec, 2024 and 2025. CEK (descriptive only, never changes the verdict) = 2026-01-02 to 2026-09-30, using the lists of 2026-01-02, 2026-04-01 and 2026-07-01. Trades may exit after their period ends. Nothing before 2023-04-03 is used: Yahoo has annual fundamentals only from FY2022, and they are public from +90 days. Nothing from 2026-10-01 onward is used, because there is no frozen top10 for that quarter.

## Uji maju (DITUNDA atas keputusan user)
Runs only if UTAMA = VALID; with BELUM CUKUP it may also run, but only if the user decides so explicitly in DECISIONS before Jan 2027. It starts with the first murah+sehat forward freeze, research/frozen/portofolio-<first trading day Jan 2027>.json. Its top10 is the universe for that quarter, and each later quarterly freeze replaces it; the porto rules_core_sha256 of each freeze is recorded.
Monthly, on the blindtest schedule (last trading day of the month, final candles only: after 16:15 WIB and data saved after the close), `go run ./research/purbaya -mode gabungan freeze -cutoff <date>` writes research/frozen/gabungan-<cutoff>.json. The file holds every signal dated after the previous cutoff and up to this cutoff (symbol, signal date, ATR14[t], entry/target/stop once filled, source top10 file + sha256), plus the rules sha256 (sim.go + gabungan.go + main.go, CRLF->LF). The command refuses to overwrite, and each file is committed.
`validate` scores the frozen signals with the same simulate() once 20 bars plus the 10-bar ARB allowance have passed. Baselines A and B are rebuilt from the forward quarters' pools, stratified by quarter, with seed 20261202.
The verdict is taken ONCE, at the first quarter-end with >= 40 resolved forward trades. LULUS = mean > 0 AND mean > p95 of A AND mean > p95 of B AND target exits >= stop exits. Anything else is GAGAL. There is no extension. If 40 trades are not reached by 2028-12-31, the result is 'sinyal terlalu jarang' and the idea is parked.
LULUS only opens a discussion of app integration, for example an Indonesian badge 'Murah+sehat & Tren naik' on the Jangka panjang list. It never changes Saran, porto or the Rapor logs, and it is reported next to the Saran S1-S3 and murah+sehat forward tests.

## Kenapa sumber berbeda
Each leg comes from a different kind of information, and each is already defined and locked elsewhere, so zero thresholds are new or fitted here. (1) WHICH stock: annual financial statements (earnings yield, book yield, EBITDA/EV, ROE, ROA, F-score) via the frozen murah+sehat top10. This is the only family with grade A/B evidence; it sees price only through the liquidity gate. (2) WHEN to buy: price trend structure, Saran Tren naik (EMA10/20/50, ATR distance, RSI band), the app's own verdict under forward test. It aims to avoid buying a cheap stock that is still falling. (3) WHEN to get out: a different technical lens, directional strength (DMI/ADX) plus short MA structure, together with a volatility-scaled ATR target and stop. Purbaya stacked four indicators from ONE source and got D/TIDAK VALID. Here the question is whether sources that do not share inputs add up, and baselines A and B test that inside the verdict: the combination must beat 'fundamental saja' and 'teknikal saja' separately. Quarter stratification stops a good period (2023 and 2025 coal moves) from being credited to the combination. Market regime is kept as a descriptive split only, not a fourth gate, so a failure can be traced to the two tested legs.

## Risiko
- In-sample: Saran's thresholds came from 2020-Nov 2026 research, and the top10 lists come from a backtest already viewed. VALID only grants a forward test; only the 2027+ forward result counts.
- Low power and small effective n: 10 names per quarter, 29 distinct over 14 quarters, ADRO/ITMG/UNTR in 12 of 14, one position per stock. UTAMA may come in under 40 trades (BELUM CUKUP), and requiring p95 of both A and B plus 2 of 3 years makes a false TIDAK VALID likely when the true edge is small. This is accepted on purpose; the power statement makes it visible and nothing is loosened afterwards.
- Correlated trades: signals cluster in rally weeks and in one commodity cycle. The random sets draw independently, so p95 understates uncertainty; quarter stratification fixes the period effect only, not within-quarter clustering. Distinct signal months are reported.
- Price-basis mismatch: the top10 lists were ranked on split-repaired prices (research/porto/splits.py), while the sim uses raw data/*.json and drops split trades. The ADRO 2024 AADI distribution and the 6 known split stocks (BNBR, FORU, INET, MINA, PACK, SINI) can silently remove trades, so drops are printed per symbol.
- The warning exit fired on 51% of Purbaya trades. If it dominates here too, the +3 ATR target rarely fills and the result mostly measures the warning. This is a diagnostic only, with no rule change.
- Survivorship (no delisted stocks) and the 35 stocks added for 2026 liquidity: printed in every output, plus the original-92 vs added-35 split.
- Low-ATR value stocks (banks, UNTR) put the 1.5/3 ATR levels close to entry, so the 0.4% cost weighs relatively more.
- Refactor drift: generalising runStrategy/randomPool could change the uncommitted Purbaya result. This needs a committed golden test and a JSON diff against research/out/purbaya/2026-12-01.json before the gabungan run.
- Rule-input drift in the forward test: if the porto or Saran rules change later, the combination's inputs change. Every forward file pins its own rules hash, the porto rules_core_sha256 and the Saran file hash (analysis/saran.go).
- Compute: analysis.Saran on every prefix is O(n^2) per stock. Compute it in the parallel loader only for t >= 59; it must stay a direct call so it cannot drift from the app.

## Batas yang jujur
This backtest cannot prove that the combination works. Every bar from 2020 to 2026 has already been looked at. Saran's thresholds were chosen on a panel that covers the whole UTAMA window, and the murah+sehat top10 lists come from a backtest that has already been inspected (percentile 50, gate passed narrowly). A VALID result therefore only means the idea survived a cheap kill test and earns a forward test from Jan 2027. TIDAK VALID or BELUM CUKUP does not prove there is no edge. With about 10 names per quarter, 29 distinct names dominated by ADRO, ITMG and UNTR, and one position per stock, n will likely be a few dozen correlated trades. The minimum detectable edge is about 2 x SE, roughly +1.5 to 2 percentage points per trade at n = 40 with SD ~6%, and the output prints the exact figure. Fundamentals exist only from FY2022 and are public from about Apr 2023, so the verdict window is about 2.75 years (one commodity cycle) and there is nothing before 2023 to cross-check. The data has survivorship bias (no delisted stocks, 35 names added by 2026 liquidity). The top10 lists were ranked on split-repaired prices while trades use raw Yahoo bars, so some trades on corporate-action names are dropped. The random baselines treat trades as independent: quarter stratification removes period effects but not within-quarter clustering, so the p95 thresholds are somewhat too lenient in reality. Only the forward test, with lists frozen before the outcome and monthly signal freezes, can give real evidence. Even that will be slow: plausibly 40 trades take 1 to 2 years, with a hard stop at 2028-12-31. Note also that research/purbaya is currently uncommitted; step 0 commits it so the parity check has a fixed reference.

## Rencana kerja (bagian, token, model/effort usulan — user boleh ganti model)
- 0-1. Commit existing purbaya + write and commit the DECISIONS pre-registration (Indonesian, all numbers, file sha256) — 10k-20k — sonnet/medium
- 2. Predicate refactor of runStrategy/randomPool + golden parity test + JSON diff vs 2026-12-01 Purbaya output — 25k-45k — sonnet/medium
- 3. gabungan.go: loadTop10 with hash check, inUniverse, parallel saranBuy via analysis.Saran, entry/pool predicates — 30k-50k — sonnet/medium
- 4. Quarter-stratified random baselines (incl. per-year medians) + verdictGabungan — 30k-50k — opus/high
- 5. main.go -mode gabungan: JSON output, Indonesian summary, ladder, power statement, diagnostics (regime split, ex-coal, 92/35, split drops, lot illustration) — 35k-60k — sonnet/medium
- 6. Unit tests (boundaries, stratified n_Q, verdict table, hash refusal) — 20k-35k — sonnet/medium
- 7. Single official run + review of output against the pre-registration + DECISIONS progress entry — 15k-30k — opus/high
- 8. (Conditional) forward freeze/validate subcommands + monthly routine + calendar entry — 35k-60k — sonnet/medium

Bagian 8 (uji maju) tidak dikerjakan kecuali user minta.

## Pertanyaan yang sudah dijawab user
- Gate ketat: dikunci.
- BELUM CUKUP: tidak ada uji maju; dicatat saja.
- IHSG: info saja.
