package main

import (
	"math"
	"math/rand"
	"sort"

	"stock-api/analysis"
	"stock-api/models"
)

// Rules pre-registered in docs/DECISIONS.md (Decision log 2026-12-01).
const (
	costPct     = 0.4   // 0.15% buy + 0.25% sell, same constant as research/rapor
	minTurnover = 2e9   // Rp, 60-bar median of close × volume
	minBars     = 120   // bars of history needed for a day to count
	hold        = 20    // time exit at the close of signal bar + 20
	lockMove    = 0.069 // copied from research/rapor/series.go
	splitLo     = 0.70
	splitHi     = 1.40
	seed        = 20261201
	randomSets  = 1000
	accountFrom = "2022-01-01" // first signal date the paper account takes
)

var nan = math.NaN()

// Exit types (Indonesian, as printed).
const (
	exTarget = "target"
	exStop   = "stop"
	exWarn   = "peringatan"
	exTime   = "waktu"
)

// status of one simulated signal.
type status int

const (
	stOK         status = iota
	stUnresolved        // data ended before an exit
	stNotFilled         // ARA-locked for all 5 retry days
	stSplit             // one-day close ratio < 0.70 or > 1.40 between signal and exit
	stStuck             // data did not run out, but no exit: ARB-locked 11 bars in a row, or entry/ATR invalid
)

type stock struct {
	sym           string
	n             int
	date          []string
	o, h, l, c, v []float64
	sma5, sma20   []float64
	adx, pdi, mdi []float64
	k             []float64 // StochRSI(14,14,3,3) %K
	bbUp          []float64 // Bollinger(20,2) upper
	atr           []float64 // ATR14
	liquid        []bool
}

func newStock(sym string, p []models.StockPrice) *stock {
	n := len(p)
	s := &stock{sym: sym, n: n, date: make([]string, n),
		o: make([]float64, n), h: make([]float64, n), l: make([]float64, n), c: make([]float64, n), v: make([]float64, n)}
	for i, b := range p {
		s.date[i], s.o[i], s.h[i], s.l[i], s.c[i], s.v[i] = b.Date, b.Open, b.High, b.Low, b.Close, float64(b.Volume)
	}
	pt := func(xs []analysis.Point) []float64 {
		m := make(map[string]float64, len(xs))
		for _, x := range xs {
			m[x.Date] = x.Value
		}
		return s.align(m)
	}
	s.sma5, s.sma20, s.atr = pt(analysis.SMA(p, 5)), pt(analysis.SMA(p, 20)), pt(analysis.ATR(p, 14))
	adx, pdi, mdi := map[string]float64{}, map[string]float64{}, map[string]float64{}
	for _, x := range analysis.ADX(p, 14) {
		adx[x.Date], pdi[x.Date], mdi[x.Date] = x.ADX, x.PlusDI, x.MinusDI
	}
	s.adx, s.pdi, s.mdi = s.align(adx), s.align(pdi), s.align(mdi)
	k := map[string]float64{}
	for _, x := range analysis.StochRSI(p, 14, 14, 3, 3) {
		k[x.Date] = x.K
	}
	s.k = s.align(k)
	up := map[string]float64{}
	for _, x := range analysis.Bollinger(p, 20, 2) {
		up[x.Date] = x.Upper
	}
	s.bbUp = s.align(up)
	s.liquid = liquidity(s.c, s.v)
	return s
}

func (s *stock) align(m map[string]float64) []float64 {
	out := make([]float64, s.n)
	for i, d := range s.date {
		if x, ok := m[d]; ok {
			out[i] = x
		} else {
			out[i] = nan
		}
	}
	return out
}

// liquidity: at least minBars bars up to and including i, and the median of
// close × volume over the last 60 bars ≥ Rp2 bn.
func liquidity(c, v []float64) []bool {
	out := make([]bool, len(c))
	w := make([]float64, 60)
	for i := range c {
		if i+1 < minBars || i < 59 {
			continue
		}
		for j := 0; j < 60; j++ {
			w[j] = c[i-59+j] * v[i-59+j]
		}
		sort.Float64s(w)
		out[i] = (w[29]+w[30])/2 >= minTurnover
	}
	return out
}

func anyNaN(xs ...float64) bool {
	for _, x := range xs {
		if math.IsNaN(x) {
			return true
		}
	}
	return false
}

// warning (arah turun) at the close of bar i. NaN compares false → no warning.
func (s *stock) warning(i int) bool {
	if i < 1 {
		return false
	}
	return (s.mdi[i] > s.pdi[i] && s.adx[i] > s.adx[i-1] && s.adx[i] > 20) ||
		(s.c[i] < s.sma20[i] && s.sma5[i] < s.sma20[i])
}

// entry signal at the close of bar t.
func (s *stock) entry(t int) bool {
	if t < 1 || t >= s.n || !s.liquid[t] {
		return false
	}
	if anyNaN(s.adx[t], s.adx[t-1], s.pdi[t], s.mdi[t], s.sma5[t], s.sma20[t], s.k[t], s.k[t-1], s.bbUp[t], s.atr[t]) {
		return false
	}
	return !s.warning(t) && s.adx[t] < s.adx[t-1] && s.k[t-1] <= 20 && s.k[t] > 20 && s.c[t] < s.bbUp[t]
}

// lockedUp / lockedDown / entryAt: copied from research/rapor/series.go
// (same ARA/ARB lock heuristic and ARA-retry entry).
func (s *stock) lockedUp(j int) bool {
	if j < 1 || j >= s.n {
		return false
	}
	r := s.c[j]/s.c[j-1] - 1
	return (s.h[j] == s.l[j] && r > 0) || (s.o[j] == s.h[j] && s.c[j] == s.h[j] && r >= lockMove)
}

func (s *stock) lockedDown(j int) bool {
	if j < 1 || j >= s.n {
		return false
	}
	r := s.c[j]/s.c[j-1] - 1
	return (s.h[j] == s.l[j] && r < 0) || (s.c[j] == s.l[j] && r <= -lockMove)
}

func (s *stock) entryAt(i int) (j int, price float64) {
	for j = i + 1; j < s.n && j <= i+5; j++ {
		if s.lockedUp(j) {
			continue
		}
		if s.o[j] > 0 {
			return j, s.o[j]
		}
		return j, s.c[j]
	}
	return -1, 0
}

type trade struct {
	Sym      string  `json:"symbol"`
	Signal   string  `json:"signal_date"`
	Entry    string  `json:"entry_date"`
	EntryPx  float64 `json:"entry_price"`
	Target   float64 `json:"target"`
	Stop     float64 `json:"stop"`
	Exit     string  `json:"exit_date"`
	ExitPx   float64 `json:"exit_price"`
	ExitType string  `json:"exit_type"`
	PnL      float64 `json:"pnl_pct"` // after 0.4% round-trip cost
}

// simulate the pre-registered trade for a signal on bar t. exit is the bar
// the position is sold on (−1 when unresolved / not filled).
func (s *stock) simulate(t int) (tr trade, exit int, st status) {
	j0, e := s.entryAt(t)
	if j0 < 0 {
		if t+5 < s.n {
			return tr, -1, stNotFilled
		}
		return tr, -1, stUnresolved
	}
	a := s.atr[t]
	if e <= 0 || math.IsNaN(a) {
		return tr, j0, stStuck // last bar examined: the entry bar
	}
	stop, tp := e-1.5*a, e+3*a
	if maxStopPct > 0 { // descriptive variant only (-maxstop): cap the stop distance
		stop = math.Max(stop, e*(1-maxStopPct/100))
	}
	tr = trade{Sym: s.sym, Signal: s.date[t], Entry: s.date[j0], EntryPx: e, Target: tp, Stop: stop}
	done := func(px float64, k int, typ string) (trade, int, status) {
		tr.Exit, tr.ExitPx, tr.ExitType = s.date[k], px, typ
		tr.PnL = (px/e-1)*100 - costPct
		for m := t + 1; m <= k; m++ {
			if r := s.c[m] / s.c[m-1]; r < splitLo || r > splitHi {
				return tr, k, stSplit
			}
		}
		return tr, k, stOK
	}
	// sell at the open of the first bar from `from` that is not ARB-locked
	// (up to 10 more bars), as research/rapor tradeFull's sellNext.
	sellNext := func(from int, typ string) (trade, int, status) {
		for k := from; k < s.n && k <= from+10; k++ {
			if !s.lockedDown(k) {
				return done(s.o[k], k, typ)
			}
		}
		if from+10 >= s.n {
			return tr, -1, stUnresolved // the data ran out while locked
		}
		return tr, from + 10, stStuck // last bar examined
	}
	for j := j0; j <= t+hold && j < s.n; j++ {
		if s.l[j] <= stop {
			if s.lockedDown(j) {
				return sellNext(j+1, exStop)
			}
			return done(math.Min(stop, s.o[j]), j, exStop)
		}
		if s.h[j] >= tp {
			return done(math.Max(tp, s.o[j]), j, exTarget)
		}
		if j == t+hold {
			if s.lockedDown(j) {
				return sellNext(j+1, exTime)
			}
			return done(s.c[j], j, exTime)
		}
		if s.warning(j) {
			return sellNext(j+1, exWarn)
		}
	}
	return tr, -1, stUnresolved
}

// ── strategy ────────────────────────────────────────────────────────────────

type period struct {
	Name, From, To string
}

func (p period) has(d string) bool { return d >= p.From && d <= p.To }

type counts struct {
	Split      int `json:"dropped_split"`
	Unresolved int `json:"unresolved"`
	Stuck      int `json:"unresolved_arb_atr"` // no exit although data continued (ARB > 10 bars, bad entry/ATR)
	NotFilled  int `json:"not_filled_ara"`
}

// runStrategy walks every stock day by day from accountFrom with one open
// position per stock. Returned trades are resolved and not split-dropped;
// cnt is keyed by period name (signals outside every period are skipped).
func runStrategy(stocks []*stock, periods []period) (trades []trade, cnt map[string]*counts) {
	cnt = map[string]*counts{}
	for _, p := range periods {
		cnt[p.Name] = &counts{}
	}
	pname := func(d string) string {
		for _, p := range periods {
			if p.has(d) {
				return p.Name
			}
		}
		return ""
	}
	for _, s := range stocks {
		free := 0 // first bar a new signal may be taken on
		for t := 1; t < s.n; t++ {
			if t < free || s.date[t] < accountFrom || !s.entry(t) {
				continue
			}
			name := pname(s.date[t])
			if name == "" {
				continue
			}
			tr, exit, st := s.simulate(t)
			switch st {
			case stOK:
				trades = append(trades, tr)
				free = exit + 1
			case stSplit:
				cnt[name].Split++
				free = exit + 1
			case stUnresolved:
				cnt[name].Unresolved++
				free = s.n // position open until the data ends
			case stStuck:
				cnt[name].Stuck++
				free = exit + 1 // exit = last bar the trade examined
			case stNotFilled:
				cnt[name].NotFilled++ // no position was opened
			}
		}
	}
	sort.Slice(trades, func(a, b int) bool {
		if trades[a].Signal != trades[b].Signal {
			return trades[a].Signal < trades[b].Signal
		}
		return trades[a].Sym < trades[b].Sym
	})
	return trades, cnt
}

// ── random baseline ─────────────────────────────────────────────────────────

// randomPool returns the P&L of the same entry/exit machinery on every liquid
// stock-day whose date is in p (NaN when unresolved, not filled or split).
func randomPool(stocks []*stock, p period) []float64 {
	var pool []float64
	for _, s := range stocks {
		for t := 0; t < s.n; t++ {
			if !s.liquid[t] || !p.has(s.date[t]) {
				continue
			}
			tr, _, st := s.simulate(t)
			if st == stOK {
				pool = append(pool, tr.PnL)
			} else {
				pool = append(pool, nan)
			}
		}
	}
	return pool
}

// randomMeans draws `sets` sets of n trades uniformly from pool (redrawing
// stock-days that gave no resolved trade) and returns each set's mean P&L.
func randomMeans(pool []float64, n, sets int, sd int64) []float64 {
	ok := false
	for _, x := range pool {
		if !math.IsNaN(x) {
			ok = true
			break
		}
	}
	if n <= 0 || !ok {
		return nil
	}
	rng := rand.New(rand.NewSource(sd))
	out := make([]float64, sets)
	for k := range out {
		sum := 0.0
		for m := 0; m < n; m++ {
			x := pool[rng.Intn(len(pool))]
			for math.IsNaN(x) {
				x = pool[rng.Intn(len(pool))]
			}
			sum += x
		}
		out[k] = sum / float64(n)
	}
	return out
}

// ── stats + verdict ─────────────────────────────────────────────────────────

func mean(x []float64) float64 {
	if len(x) == 0 {
		return nan
	}
	s := 0.0
	for _, v := range x {
		s += v
	}
	return s / float64(len(x))
}

func median(x []float64) float64 {
	if len(x) == 0 {
		return nan
	}
	y := append([]float64(nil), x...)
	sort.Float64s(y)
	m := len(y) / 2
	if len(y)%2 == 1 {
		return y[m]
	}
	return (y[m-1] + y[m]) / 2
}

// quantile by nearest rank: the smallest value with at least q of the sample
// at or below it (1000 sets, q = 0.95 → the 950th smallest).
func quantile(x []float64, q float64) float64 {
	if len(x) == 0 {
		return nan
	}
	y := append([]float64(nil), x...)
	sort.Float64s(y)
	r := int(math.Ceil(q*float64(len(y)))) - 1
	if r < 0 {
		r = 0
	}
	return y[r]
}

// percentile of v in x: % of random set means strictly below v.
func percentileOf(x []float64, v float64) float64 {
	if len(x) == 0 {
		return nan
	}
	b := 0
	for _, y := range x {
		if y < v {
			b++
		}
	}
	return 100 * float64(b) / float64(len(x))
}

const (
	valid    = "VALID"
	notValid = "TIDAK VALID"
)

// verdict for the MAIN period (pre-registered).
func verdict(n int, meanPnL, randP95 float64) string {
	if n >= 30 && meanPnL > 0 && meanPnL > randP95 {
		return valid
	}
	return notValid // NaN comparisons are false
}
