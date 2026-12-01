// Command purbaya runs the pre-registered paper-account simulation of the
// combined-indicator rule from "Melek Pasar bareng Purbaya Eps 7" (rules,
// periods, random baseline and VALID criterion: docs/DECISIONS.md, Decision
// log 2026-12-01 — locked before results). Run from stock-api/:
//
//	go run ./research/purbaya   → research/out/purbaya/<last data date>.json + Indonesian summary
package main

import (
	"flag"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"sync"

	"stock-api/storage"
)

type randomOut struct {
	Sets       int     `json:"sets"`
	Seed       int64   `json:"seed"`
	PoolDays   int     `json:"pool_liquid_stock_days"`
	Median     float64 `json:"median_mean_pnl_pct"`
	P95        float64 `json:"p95_mean_pnl_pct"`
	Percentile float64 `json:"strategy_percentile"`
}

type summary struct {
	Trades   int            `json:"trades"`
	Exits    map[string]int `json:"exits"`
	WinRate  float64        `json:"win_rate_pct"`
	Mean     float64        `json:"mean_pnl_pct"`
	Median   float64        `json:"median_pnl_pct"`
	Sum      float64        `json:"sum_pnl_pct"`
	Rupiah1J float64        `json:"rupiah_if_1jt_each"` // net P&L in Rp if every trade were Rp1,000,000
}

type periodOut struct {
	period
	summary
	counts
	Random  *randomOut `json:"random,omitempty"`
	Verdict string     `json:"verdict"`
}

type yearOut struct {
	Year string `json:"year"`
	summary
}

type report struct {
	AsOf     string      `json:"as_of"`
	Rules    string      `json:"rules"`
	Stocks   int         `json:"stocks"`
	Periods  []periodOut `json:"periods"`
	ByYear   []yearOut   `json:"by_year"`
	Recent   []trade     `json:"recent_trades"`
	AllTrade []trade     `json:"trades"`
}

func summarize(ts []trade) summary {
	s := summary{Trades: len(ts), Exits: map[string]int{exTarget: 0, exStop: 0, exWarn: 0, exTime: 0}}
	p := make([]float64, len(ts))
	win := 0
	for i, t := range ts {
		p[i] = t.PnL
		s.Exits[t.ExitType]++
		s.Sum += t.PnL
		if t.PnL > 0 {
			win++
		}
	}
	s.Mean, s.Median = mean(p), median(p)
	if len(ts) > 0 {
		s.WinRate = 100 * float64(win) / float64(len(ts))
	} else {
		s.WinRate = nan
	}
	s.Rupiah1J = s.Sum / 100 * 1e6
	return s
}

func fail(f string, a ...any) {
	fmt.Fprintf(os.Stderr, "purbaya: "+f+"\n", a...)
	os.Exit(1)
}

// maxStopPct > 0 caps the stop distance (-maxstop 6 → stop no further than
// −6% below entry). Chosen AFTER the official run was seen, so such runs are
// descriptive only: never a verdict, written to a separate file.
var maxStopPct float64

func main() {
	flag.Float64Var(&maxStopPct, "maxstop", 0, "descriptive variant: cap the stop at this % below entry (0 = official rule)")
	flag.Parse()
	syms, err := storage.List()
	if err != nil {
		fail("list stocks: %v", err)
	}
	stocks := make([]*stock, len(syms))
	var wg sync.WaitGroup
	jobs := make(chan int)
	for w := 0; w < runtime.NumCPU(); w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for k := range jobs {
				d, err := storage.Load(syms[k])
				if err != nil || d == nil || len(d.Prices) < minBars {
					continue
				}
				stocks[k] = newStock(syms[k], d.Prices)
			}
		}()
	}
	for k := range syms {
		jobs <- k
	}
	close(jobs)
	wg.Wait()
	var ss []*stock
	asOf := ""
	for _, s := range stocks {
		if s != nil {
			ss = append(ss, s)
			if d := s.date[s.n-1]; d > asOf {
				asOf = d
			}
		}
	}
	if len(ss) == 0 {
		fail("no stock data in %s", storage.DataDir)
	}

	periods := []period{{"UTAMA", "2022-01-01", "2025-12-31"}, {"CEK", "2026-01-01", asOf}}
	trades, cnt := runStrategy(ss, periods)

	rep := report{AsOf: asOf, Stocks: len(ss), AllTrade: trades,
		Rules: "docs/DECISIONS.md, Decision log 2026-12-01 (dikunci sebelum hasil)"}
	for _, p := range periods {
		var in []trade
		for _, t := range trades {
			if p.has(t.Signal) {
				in = append(in, t)
			}
		}
		po := periodOut{period: p, summary: summarize(in), counts: *cnt[p.Name]}
		pool := randomPool(ss, p)
		if ms := randomMeans(pool, len(in), randomSets, seed); ms != nil {
			po.Random = &randomOut{Sets: randomSets, Seed: seed, PoolDays: len(pool),
				Median: median(ms), P95: quantile(ms, 0.95), Percentile: percentileOf(ms, po.Mean)}
		}
		if maxStopPct > 0 {
			po.Verdict = fmt.Sprintf("deskriptif — varian stop maks %.0f%% dipilih setelah hasil, bukan bukti", maxStopPct)
		} else if p.Name == "UTAMA" {
			p95 := nan
			if po.Random != nil {
				p95 = po.Random.P95
			}
			po.Verdict = verdict(po.Trades, po.Mean, p95)
		} else {
			po.Verdict = "deskriptif (tidak mengubah vonis)"
		}
		rep.Periods = append(rep.Periods, po)
	}
	years := map[string][]trade{}
	for _, t := range trades {
		years[t.Signal[:4]] = append(years[t.Signal[:4]], t)
	}
	var ys []string
	for y := range years {
		ys = append(ys, y)
	}
	sort.Strings(ys)
	for _, y := range ys {
		rep.ByYear = append(rep.ByYear, yearOut{Year: y, summary: summarize(years[y])})
	}
	rec := append([]trade(nil), trades...)
	sort.SliceStable(rec, func(a, b int) bool { return rec[a].Signal > rec[b].Signal })
	if len(rec) > 10 {
		rec = rec[:10]
	}
	rep.Recent = rec

	name := asOf
	if maxStopPct > 0 {
		name += fmt.Sprintf("-maxstop%g", maxStopPct)
		rep.Rules += fmt.Sprintf("; VARIAN DESKRIPTIF: stop maks %g%% di bawah harga beli (bukan bukti)", maxStopPct)
	}
	out := filepath.Join("research", "out", "purbaya", name+".json")
	if err := os.MkdirAll(filepath.Dir(out), 0o755); err != nil {
		fail("mkdir: %v", err)
	}
	if err := storage.WriteJSON(out, sanitize(rep)); err != nil {
		fail("write %s: %v", out, err)
	}
	printReport(rep)
	fmt.Printf("\nDisimpan: %s\n", out)
}

// sanitize replaces NaN (not valid JSON) with zero-trade-safe values.
func sanitize(r report) report {
	r.Periods = append([]periodOut(nil), r.Periods...) // copy: printReport keeps the originals
	r.ByYear = append([]yearOut(nil), r.ByYear...)
	fix := func(x *float64) {
		if math.IsNaN(*x) || math.IsInf(*x, 0) {
			*x = 0
		}
	}
	fs := func(s *summary) { fix(&s.WinRate); fix(&s.Mean); fix(&s.Median) }
	for i := range r.Periods {
		fs(&r.Periods[i].summary)
	}
	for i := range r.ByYear {
		fs(&r.ByYear[i].summary)
	}
	return r
}

func rp(x float64) string {
	sign := ""
	if x < 0 {
		sign, x = "−", -x
	}
	s := fmt.Sprintf("%.0f", x)
	var b strings.Builder
	for i, ch := range s {
		if i > 0 && (len(s)-i)%3 == 0 {
			b.WriteByte('.')
		}
		b.WriteRune(ch)
	}
	return sign + "Rp" + b.String()
}

func printSummary(s summary) {
	fmt.Printf("  Trade: %d  (target %d · stop %d · peringatan %d · waktu %d)\n",
		s.Trades, s.Exits[exTarget], s.Exits[exStop], s.Exits[exWarn], s.Exits[exTime])
	if s.Trades == 0 {
		return
	}
	fmt.Printf("  Menang: %.1f%%   rata-rata P&L/trade: %+.2f%%   median: %+.2f%%   jumlah P&L: %+.1f%%\n",
		s.WinRate, s.Mean, s.Median, s.Sum)
	fmt.Printf("  Ilustrasi: kalau tiap trade Rp1 juta, total ≈ %s\n", rp(s.Rupiah1J))
}

func printReport(r report) {
	fmt.Printf("Simulasi akun kertas Purbaya Eps 7 — data sampai %s, %d saham\n", r.AsOf, r.Stocks)
	fmt.Printf("Aturan: %s. Semua P&L sudah dipotong biaya 0,4%%.\n", r.Rules)
	for _, p := range r.Periods {
		fmt.Printf("\n== %s (%s s.d. %s, menurut tanggal sinyal) ==\n", p.Name, p.From, p.To)
		printSummary(p.summary)
		if p.Random != nil {
			fmt.Printf("  Acak (%d set, seed %d): median rata-rata %+.2f%%, persentil 95 %+.2f%%; strategi di persentil %.1f\n",
				p.Random.Sets, p.Random.Seed, p.Random.Median, p.Random.P95, p.Random.Percentile)
		}
		fmt.Printf("  Dibuang (split): %d   belum selesai (data habis): %d   tak terselesaikan (ARB/ATR): %d   gagal masuk (ARA 5 hari): %d\n",
			p.Split, p.Unresolved, p.Stuck, p.NotFilled)
		fmt.Printf("  Vonis: %s\n", p.Verdict)
	}
	fmt.Println("\n== Per tahun (deskriptif, tanggal sinyal) ==")
	for _, y := range r.ByYear {
		s := y.summary
		fmt.Printf("  %s: %3d trade, menang %5.1f%%, rata-rata %+.2f%%, median %+.2f%%, jumlah %+.1f%%\n",
			y.Year, s.Trades, s.WinRate, s.Mean, s.Median, s.Sum)
	}
	fmt.Println("\n== 10 trade terakhir ==")
	for _, t := range r.Recent {
		fmt.Printf("  %-6s sinyal %s  masuk %s @%.0f  keluar %s (%s) @%.0f  %+.2f%%\n",
			t.Sym, t.Signal, t.Entry, t.EntryPx, t.Exit, t.ExitType, t.ExitPx, t.PnL)
	}
}
