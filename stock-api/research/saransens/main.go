// Command saransens is a descriptive robustness study of the Saran rule:
// each parameter nudged +-30% one at a time, split by period / IHSG regime /
// year, with a month-block bootstrap CI. Pre-registered in docs/DECISIONS.md
// (2026-12-09). Reading material only: it never changes the Saran rule.
//
//	go run ./research/saransens      (from stock-api/)
package main

import (
	"encoding/json"
	"fmt"
	"math"
	"math/rand"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"sync"
	"time"

	"stock-api/analysis"
	"stock-api/fetcher"
	"stock-api/models"
)

type variant struct {
	Label, Family                            string
	Cost, Stop, Target, ExtMax, RSILo, RSIHi float64
}

type trade struct {
	Date, Regime string
	Pnl          float64
}

type stat struct {
	N      int     `json:"n"`
	Mean   float64 `json:"mean"`
	Median float64 `json:"median"`
	Win    float64 `json:"win_pct"`
	CILo   float64 `json:"ci90_lo,omitempty"`
	CIHi   float64 `json:"ci90_hi,omitempty"`
}

var base = variant{Label: "baseline", Cost: 0.4, Stop: 1.5, Target: 3, ExtMax: 1.5, RSILo: 50, RSIHi: 65}

func variants() []variant {
	vs := []variant{base}
	add := func(fam string, vals []float64, set func(v *variant, x float64)) {
		for _, x := range vals {
			v := base
			set(&v, x)
			v.Family = fam
			v.Label = fmt.Sprintf("%s=%g", fam, x)
			vs = append(vs, v)
		}
	}
	add("cost", []float64{0.4, 0.6, 0.8}, func(v *variant, x float64) { v.Cost = x })
	add("stop", []float64{1.05, 1.5, 1.95}, func(v *variant, x float64) { v.Stop = x })
	add("target", []float64{2.1, 3, 3.9}, func(v *variant, x float64) { v.Target = x })
	add("extMax", []float64{1.05, 1.5, 1.95}, func(v *variant, x float64) { v.ExtMax = x })
	add("rsiLo", []float64{45, 50, 55}, func(v *variant, x float64) { v.RSILo = x })
	add("rsiHi", []float64{60, 65, 70}, func(v *variant, x float64) { v.RSIHi = x })
	// drop the duplicate baseline rows (value equal to baseline) but keep the family sets for plateau
	return vs
}

func main() {
	t0 := time.Now()
	stocks := loadAll()
	jk := jkse()
	regime := analysis.IndexRegime(jk)
	vs := variants()
	// unique variants to run: baseline + non-baseline values
	var run []variant
	for _, v := range vs {
		if v.Family == "" || !sameAsBase(v) {
			run = append(run, v)
		}
	}

	trades := make([][]trade, len(run))
	var mu sync.Mutex
	var mism []string
	last := ""
	syms := make([]string, 0, len(stocks))
	for s, p := range stocks {
		syms = append(syms, s)
		if d := p[len(p)-1].Date; d > last {
			last = d
		}
	}
	sort.Strings(syms)
	jobs := make(chan string)
	var wg sync.WaitGroup
	for w := 0; w < runtime.NumCPU(); w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for s := range jobs {
				tr, bad := scanStock(stocks[s], run, regime)
				mu.Lock()
				for k := range tr {
					for _, t := range tr[k] {
						trades[k] = append(trades[k], t)
					}
				}
				for _, b := range bad {
					mism = append(mism, s+" "+b)
				}
				mu.Unlock()
			}
		}()
	}
	for _, s := range syms {
		jobs <- s
	}
	close(jobs)
	wg.Wait()
	if len(mism) > 0 {
		sort.Strings(mism)
		fmt.Fprintf(os.Stderr, "ASSERT FAIL: %d baseline/Saran mismatches, first:\n%s\n", len(mism), strings.Join(mism[:min(5, len(mism))], "\n"))
		os.Exit(1)
	}
	fmt.Println("assertion OK: baseline BUY set == analysis.Saran BUY set for every (stock, bar)")

	byLabel := map[string][]trade{}
	for k, v := range run {
		byLabel[v.Label] = trades[k]
	}
	periods := map[string]func(string) bool{
		"all":   func(string) bool { return true },
		"up":    nil, // by regime, handled below
		"TRAIN": func(d string) bool { return d <= "2023-12-31" },
		"VALID": func(d string) bool { return d >= "2024-01-01" && d <= "2025-11-30" },
		"TEST":  func(d string) bool { return d >= "2025-12-01" },
	}
	bucket := func(ts []trade, name string) []float64 {
		var x []float64
		for _, t := range ts {
			switch name {
			case "up", "down":
				if t.Regime == name {
					x = append(x, t.Pnl)
				}
			default:
				if periods[name](t.Date) {
					x = append(x, t.Pnl)
				}
			}
		}
		return x
	}

	type row struct {
		Label   string          `json:"variant"`
		Family  string          `json:"family,omitempty"`
		Buckets map[string]stat `json:"buckets"`
	}
	var rows []row
	rng := rand.New(rand.NewSource(20261209))
	for _, v := range run {
		ts := byLabel[v.Label]
		r := row{Label: v.Label, Family: v.Family, Buckets: map[string]stat{}}
		for _, b := range []string{"all", "up", "down", "TRAIN", "VALID", "TEST"} {
			r.Buckets[b] = mkStat(bucket(ts, b))
		}
		for y := 2020; y <= 2026; y++ {
			var x []float64
			for _, t := range ts {
				if strings.HasPrefix(t.Date, fmt.Sprint(y)) {
					x = append(x, t.Pnl)
				}
			}
			r.Buckets[fmt.Sprint(y)] = mkStat(x)
		}
		a := r.Buckets["all"]
		a.CILo, a.CIHi = bootCI(ts, rng)
		r.Buckets["all"] = a
		rows = append(rows, r)
	}

	// stdout tables
	fmt.Printf("\n%-14s %6s %8s %8s %8s %8s %8s %8s  %s\n", "variant", "n", "all", "up", "down", "TRAIN", "VALID", "TEST", "CI90 all")
	for _, r := range rows {
		b := r.Buckets
		fmt.Printf("%-14s %6d %8.2f %8.2f %8.2f %8.2f %8.2f %8.2f  [%.2f, %.2f]\n", r.Label, b["all"].N,
			b["all"].Mean, b["up"].Mean, b["down"].Mean, b["TRAIN"].Mean, b["VALID"].Mean, b["TEST"].Mean, b["all"].CILo, b["all"].CIHi)
	}
	fmt.Printf("\nbaseline per year (n, mean %%, median %%, win %%)\n")
	for y := 2020; y <= 2026; y++ {
		s := rows[0].Buckets[fmt.Sprint(y)]
		fmt.Printf("%d  n=%-5d mean=%6.2f median=%6.2f win=%5.1f\n", y, s.N, s.Mean, s.Median, s.Win)
	}

	// plateau: stable = every neighbour same sign as baseline and |mean| >= 0.5*|baseline|
	verdicts := map[string]map[string]string{}
	fmt.Printf("\nplateau verdict (stable = neighbours same sign and >= 0.5x |baseline mean|)\n%-8s %-12s %-12s %-12s\n", "family", "all", "up", "down")
	for _, fam := range []string{"stop", "target", "extMax", "rsiLo", "rsiHi", "cost"} {
		verdicts[fam] = map[string]string{}
		for _, b := range []string{"all", "up", "down"} {
			bm := rows[0].Buckets[b].Mean
			verdict := "stable"
			if math.Abs(bm) < 0.05 {
				verdict = "baseline≈0"
			} else {
				for _, r := range rows {
					if r.Family != fam {
						continue
					}
					m := r.Buckets[b].Mean
					if m*bm <= 0 || math.Abs(m) < 0.5*math.Abs(bm) {
						verdict = "not stable"
					}
				}
			}
			verdicts[fam][b] = verdict
		}
		fmt.Printf("%-8s %-12s %-12s %-12s\n", fam, verdicts[fam]["all"], verdicts[fam]["up"], verdicts[fam]["down"])
	}

	out := map[string]any{
		"made_at": time.Now().Format(time.RFC3339), "last_data_date": last, "stocks": len(stocks),
		"notes": []string{
			"deskriptif — tidak mengubah aturan Saran (DECISIONS 2026-12-09)",
			"bias survivorship: tanpa saham delisting",
			"TEST Des 2025+ sudah terbakar",
		},
		"rows": rows, "plateau": verdicts,
	}
	dir := filepath.Join("research", "out", "saransens")
	os.MkdirAll(dir, 0o755)
	b, _ := json.MarshalIndent(out, "", " ")
	path := filepath.Join(dir, last+".json")
	if err := os.WriteFile(path, b, 0o644); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	fmt.Printf("\nwrote %s (%s)\n", path, time.Since(t0).Round(time.Second))
}

func sameAsBase(v variant) bool {
	w := v
	w.Label, w.Family = base.Label, ""
	return w == base
}

// scanStock replays every variant on one stock and checks the baseline BUY
// set against analysis.Saran bar by bar.
func scanStock(p []models.StockPrice, run []variant, regime analysis.RegimeFunc) ([][]trade, []string) {
	n := len(p)
	out := make([][]trade, len(run))
	if n < 61 {
		return out, nil
	}
	ema := pmap(analysis.EMA(p, 20))
	rsi := pmap(analysis.RSI(p, 14))
	atrm := pmap(analysis.ATR(p, 14))
	short := make([]bool, n)
	med := make([]bool, n)
	var bad []string
	for i := 59; i < n-1; i++ {
		d := analysis.Saran(p[:i+1])
		short[i], med[i] = d.Trend.Short == "Bullish", d.Trend.Medium == "Bullish"
		if got := match(p[i], short[i], med[i], ema, rsi, atrm, base); got != (d.Signal == "BUY") {
			bad = append(bad, fmt.Sprintf("%s saran=%s baseline=%v", p[i].Date, d.Signal, got))
		}
	}
	adtv := make([]float64, n)
	var s float64
	for i := 0; i < n; i++ {
		s += p[i].Close * float64(p[i].Volume)
		if i >= 20 {
			s -= p[i-20].Close * float64(p[i-20].Volume)
		}
		adtv[i] = s / 20
	}
	for k, v := range run {
		for i := 59; i < n-1; i++ {
			if adtv[i] < 2e9 || !match(p[i], short[i], med[i], ema, rsi, atrm, v) {
				continue
			}
			atr := atrm[p[i].Date]
			if p[i].Close-v.Stop*atr <= 0 {
				continue
			}
			stop := analysis.RoundTick(p[i].Close - v.Stop*atr)
			tp := analysis.RoundTick(p[i].Close + v.Target*atr)
			res, pnl, exit, ok := analysis.PlanOutcomeExit(p, i, stop, tp)
			if !ok || (res != "WIN" && res != "LOSS" && res != "TIMEOUT") {
				continue
			}
			out[k] = append(out[k], trade{p[i].Date, regime(p[i].Date), pnl - (v.Cost - analysis.RoundTripCostPct)})
			i = exit
		}
	}
	return out, bad
}

func match(b models.StockPrice, short, med bool, ema, rsi, atrm map[string]float64, v variant) bool {
	atr := atrm[b.Date]
	e, ok1 := ema[b.Date]
	r, ok2 := rsi[b.Date]
	if !short || !med || !ok1 || !ok2 || atr <= 0 {
		return false
	}
	ext := (b.Close - e) / atr
	return ext >= 0 && ext <= v.ExtMax && r >= v.RSILo && r <= v.RSIHi
}

func pmap(ps []analysis.Point) map[string]float64 {
	m := make(map[string]float64, len(ps))
	for _, p := range ps {
		m[p.Date] = p.Value
	}
	return m
}

func mkStat(x []float64) stat {
	if len(x) == 0 {
		return stat{}
	}
	s := append([]float64(nil), x...)
	sort.Float64s(s)
	var sum float64
	w := 0
	for _, v := range x {
		sum += v
		if v > 0 {
			w++
		}
	}
	med := s[len(s)/2]
	if len(s)%2 == 0 {
		med = (s[len(s)/2-1] + s[len(s)/2]) / 2
	}
	return stat{N: len(x), Mean: sum / float64(len(x)), Median: med, Win: 100 * float64(w) / float64(len(x))}
}

// bootCI: 90% CI of the mean, resampling signal months as blocks.
func bootCI(ts []trade, rng *rand.Rand) (float64, float64) {
	type blk struct {
		sum float64
		n   int
	}
	m := map[string]*blk{}
	for _, t := range ts {
		b := m[t.Date[:7]]
		if b == nil {
			b = &blk{}
			m[t.Date[:7]] = b
		}
		b.sum += t.Pnl
		b.n++
	}
	if len(m) == 0 {
		return 0, 0
	}
	bl := make([]blk, 0, len(m))
	for _, b := range m {
		bl = append(bl, *b)
	}
	sort.Slice(bl, func(i, j int) bool { return bl[i].n < bl[j].n || (bl[i].n == bl[j].n && bl[i].sum < bl[j].sum) })
	means := make([]float64, 5000)
	for r := range means {
		var s float64
		var n int
		for range bl {
			b := bl[rng.Intn(len(bl))]
			s += b.sum
			n += b.n
		}
		means[r] = s / float64(n)
	}
	sort.Float64s(means)
	return means[250], means[4749]
}

func loadAll() map[string][]models.StockPrice {
	out := map[string][]models.StockPrice{}
	files, _ := filepath.Glob(filepath.Join("data", "*.json"))
	for _, f := range files {
		b, err := os.ReadFile(f)
		if err != nil {
			continue
		}
		var d models.StockData
		if json.Unmarshal(b, &d) != nil || len(d.Prices) == 0 {
			continue
		}
		out[strings.TrimSuffix(filepath.Base(f), ".json")] = d.Prices
	}
	return out
}

func jkse() []models.StockPrice {
	var p []models.StockPrice
	if b, err := os.ReadFile(filepath.Join("research", "out", "jkse.json")); err == nil && json.Unmarshal(b, &p) == nil && len(p) > 0 {
		return p
	}
	p, _, err := fetcher.Fetch("^JKSE", time.Date(2020, 1, 1, 0, 0, 0, 0, time.UTC))
	if err != nil || len(p) == 0 {
		fmt.Fprintf(os.Stderr, "fetch ^JKSE: %v\n", err)
		os.Exit(1)
	}
	return p
}
