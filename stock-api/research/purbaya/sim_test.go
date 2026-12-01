package main

import (
	"math"
	"testing"
	"time"

	"stock-api/models"
)

// flat builds n calm bars (o=c=100, h=101, l=99) from 2022-01-03 with
// indicator values that give no warning and no entry: +DI > −DI, ADX flat 15,
// SMA5 > SMA20 < close, %K 50, Bollinger upper 110, ATR 2, liquid.
func flat(n int) *stock {
	s := &stock{sym: "X", n: n}
	d0 := time.Date(2022, 1, 3, 0, 0, 0, 0, time.UTC)
	fill := func(v float64) []float64 {
		x := make([]float64, n)
		for i := range x {
			x[i] = v
		}
		return x
	}
	s.date = make([]string, n)
	for i := range s.date {
		s.date[i] = d0.AddDate(0, 0, i).Format("2006-01-02")
	}
	s.o, s.h, s.l, s.c, s.v = fill(100), fill(101), fill(99), fill(100), fill(1e8)
	s.sma5, s.sma20 = fill(100), fill(95)
	s.adx, s.pdi, s.mdi = fill(15), fill(30), fill(10)
	s.k, s.bbUp, s.atr = fill(50), fill(110), fill(2)
	s.liquid = make([]bool, n)
	for i := range s.liquid {
		s.liquid[i] = true
	}
	return s
}

// signal makes bar t a valid entry: ADX falls, %K crosses up through 20.
func signal(s *stock, t int) {
	s.adx[t-1], s.adx[t] = 16, 15
	s.k[t-1], s.k[t] = 15, 25
}

func bar(s *stock, i int, o, h, l, c float64) { s.o[i], s.h[i], s.l[i], s.c[i] = o, h, l, c }

func TestEntryAllConditions(t *testing.T) {
	s := flat(40)
	if s.entry(10) {
		t.Fatal("entry without a signal")
	}
	signal(s, 10)
	if !s.entry(10) {
		t.Fatal("entry should fire when every condition holds")
	}
	blocks := map[string]func(s *stock){
		"not liquid":        func(s *stock) { s.liquid[10] = false },
		"warning (SMA)":     func(s *stock) { s.c[10], s.sma5[10], s.sma20[10] = 100, 101, 102 },
		"ADX not falling":   func(s *stock) { s.adx[10] = 16 },
		"K already > 20":    func(s *stock) { s.k[9] = 21 },
		"K not above 20":    func(s *stock) { s.k[10] = 20 },
		"close at BB upper": func(s *stock) { s.bbUp[10] = 100 },
		"NaN ATR":           func(s *stock) { s.atr[10] = math.NaN() },
		"NaN SMA20":         func(s *stock) { s.sma20[10] = math.NaN() },
		"NaN K yesterday":   func(s *stock) { s.k[9] = math.NaN() },
	}
	for name, f := range blocks {
		s := flat(40)
		signal(s, 10)
		f(s)
		if s.entry(10) {
			t.Errorf("%s: entry should be blocked", name)
		}
	}
}

func TestWarningBranches(t *testing.T) {
	s := flat(20)
	if s.warning(5) {
		t.Fatal("no warning on calm bars")
	}
	s.mdi[5], s.pdi[5], s.adx[4], s.adx[5] = 30, 10, 21, 22 // DI− > DI+, ADX rising, > 20
	if !s.warning(5) {
		t.Fatal("DI branch should warn")
	}
	s.adx[5] = 20.5
	s.adx[4] = 20.4
	if !s.warning(5) {
		t.Fatal("ADX 20.5 > 20 rising should warn")
	}
	s.adx[4], s.adx[5] = 19, 20 // not > 20
	if s.warning(5) {
		t.Fatal("ADX = 20 must not warn")
	}
	s = flat(20)
	s.c[6], s.sma5[6], s.sma20[6] = 100, 101, 102
	if !s.warning(6) {
		t.Fatal("SMA branch should warn")
	}
}

// signal on bar 10, entry bar 11 open 100, ATR 2 → stop 97, target 106.
func TestTarget(t *testing.T) {
	s := flat(40)
	bar(s, 12, 100, 106.5, 99, 104)
	tr, exit, st := s.simulate(10)
	if st != stOK || exit != 12 || tr.ExitType != exTarget || tr.ExitPx != 106 {
		t.Fatalf("got %v %d %+v", st, exit, tr)
	}
	if math.Abs(tr.PnL-(6-costPct)) > 1e-9 {
		t.Fatalf("pnl %v", tr.PnL)
	}
	s = flat(40)
	bar(s, 12, 108, 109, 107, 108) // gap above target fills at the open
	if tr, _, _ := s.simulate(10); tr.ExitPx != 108 || tr.ExitType != exTarget {
		t.Fatalf("gap target: %+v", tr)
	}
}

func TestStopBeforeTargetSameBar(t *testing.T) {
	s := flat(40)
	bar(s, 12, 100, 107, 96, 100)
	tr, exit, st := s.simulate(10)
	if st != stOK || exit != 12 || tr.ExitType != exStop || tr.ExitPx != 97 {
		t.Fatalf("got %v %d %+v", st, exit, tr)
	}
}

func TestGapThroughStop(t *testing.T) {
	s := flat(40)
	bar(s, 12, 95, 96, 94, 95.5)
	tr, _, _ := s.simulate(10)
	if tr.ExitType != exStop || tr.ExitPx != 95 {
		t.Fatalf("got %+v", tr)
	}
}

func TestWarningExitNextOpen(t *testing.T) {
	s := flat(40)
	s.sma5[13], s.sma20[13] = 104, 105 // close 100 < SMA20, SMA5 < SMA20
	s.o[14] = 99
	tr, exit, st := s.simulate(10)
	if st != stOK || exit != 14 || tr.ExitType != exWarn || tr.ExitPx != 99 {
		t.Fatalf("got %v %d %+v", st, exit, tr)
	}
	// a warning on the time-exit bar itself: time exit at that close wins
	s = flat(40)
	s.sma5[30], s.sma20[30] = 104, 105
	s.c[30] = 101
	if tr, exit, _ := s.simulate(10); tr.ExitType != exTime || exit != 30 || tr.ExitPx != 101 {
		t.Fatalf("t+20 warning: %d %+v", exit, tr)
	}
}

func TestTimeExit(t *testing.T) {
	s := flat(40)
	s.c[30] = 102
	tr, exit, st := s.simulate(10)
	if st != stOK || exit != 30 || tr.ExitType != exTime || tr.ExitPx != 102 {
		t.Fatalf("got %v %d %+v", st, exit, tr)
	}
	s = flat(30) // bar 30 does not exist yet
	if _, _, st := s.simulate(10); st != stUnresolved {
		t.Fatalf("want unresolved, got %v", st)
	}
}

func TestARBLockedExitRetries(t *testing.T) {
	s := flat(40)
	bar(s, 12, 90, 90, 90, 90) // one-price day, down: locked
	bar(s, 13, 85, 85, 85, 85) // locked again
	bar(s, 14, 84, 86, 83, 85)
	tr, exit, st := s.simulate(10)
	if st != stOK || exit != 14 || tr.ExitType != exStop || tr.ExitPx != 84 {
		t.Fatalf("got %v %d %+v", st, exit, tr)
	}
	s = flat(40) // locked on the time-exit bar → next open
	bar(s, 30, 98, 98, 98, 98)
	s.o[31] = 92
	if tr, exit, _ := s.simulate(10); tr.ExitType != exTime || exit != 31 || tr.ExitPx != 92 {
		t.Fatalf("locked time exit: %d %+v", exit, tr)
	}
}

func TestARAEntryRetry(t *testing.T) {
	s := flat(40)
	bar(s, 11, 107, 107, 107, 107) // one-price up day: buy doesn't fill
	s.o[12], s.h[12], s.l[12], s.c[12] = 107, 108, 106, 107
	tr, _, _ := s.simulate(10)
	if tr.Entry != s.date[12] || tr.EntryPx != 107 {
		t.Fatalf("got %+v", tr)
	}
}

func TestOnePositionPerStock(t *testing.T) {
	s := flat(60)
	signal(s, 10) // time exit on bar 30
	signal(s, 15) // ignored: holding
	signal(s, 30) // ignored: exit bar itself
	signal(s, 31) // taken: day after the exit bar
	all := []period{{"ALL", "2000-01-01", "2099-12-31"}}
	trades, _ := runStrategy([]*stock{s}, all)
	if len(trades) != 2 || trades[0].Signal != s.date[10] || trades[1].Signal != s.date[31] {
		t.Fatalf("got %+v", trades)
	}
}

func TestSplitDrop(t *testing.T) {
	s := flat(60)
	signal(s, 10)
	bar(s, 12, 150, 151, 149, 150) // close ratio 1.5
	signal(s, 13)                  // taken: day after the dropped trade's exit bar 12
	signal(s, 20)                  // blocked: the bar-13 trade is held
	all := []period{{"ALL", "2000-01-01", "2099-12-31"}}
	if _, _, st := s.simulate(10); st != stSplit {
		t.Fatalf("want split, got %v", st)
	}
	trades, cnt := runStrategy([]*stock{s}, all)
	if cnt["ALL"].Split != 1 {
		t.Fatalf("split count %d", cnt["ALL"].Split)
	}
	if len(trades) != 1 || trades[0].Signal != s.date[13] {
		t.Fatalf("got %+v", trades)
	}
}

func TestRandomBaselineReproducible(t *testing.T) {
	pool := []float64{1, -2, math.NaN(), 3, 0.5, math.NaN(), -1}
	a := randomMeans(pool, 5, 100, seed)
	b := randomMeans(pool, 5, 100, seed)
	if len(a) != 100 {
		t.Fatalf("len %d", len(a))
	}
	for i := range a {
		if a[i] != b[i] || math.IsNaN(a[i]) {
			t.Fatalf("set %d: %v vs %v", i, a[i], b[i])
		}
	}
	c := randomMeans(pool, 5, 100, seed+1)
	same := true
	for i := range a {
		same = same && a[i] == c[i]
	}
	if same {
		t.Fatal("different seed gave identical sets")
	}
	if randomMeans([]float64{math.NaN()}, 5, 10, seed) != nil || randomMeans(pool, 0, 10, seed) != nil {
		t.Fatal("no resolved pool or zero trades → nil")
	}
}

func TestVerdict(t *testing.T) {
	cases := []struct {
		n      int
		m, p95 float64
		want   string
	}{
		{30, 1, 0.5, valid},
		{29, 1, 0.5, notValid},     // too few trades
		{30, -0.1, -0.5, notValid}, // mean not > 0
		{30, 0, -0.5, notValid},
		{30, 0.5, 0.5, notValid}, // not above random p95
		{30, 0.5, math.NaN(), notValid},
	}
	for _, c := range cases {
		if got := verdict(c.n, c.m, c.p95); got != c.want {
			t.Errorf("verdict(%d,%v,%v) = %s, want %s", c.n, c.m, c.p95, got, c.want)
		}
	}
}

func TestQuantileAndPercentile(t *testing.T) {
	x := make([]float64, 1000)
	for i := range x {
		x[i] = float64(i + 1)
	}
	if q := quantile(x, 0.95); q != 950 {
		t.Fatalf("p95 %v", q)
	}
	if p := percentileOf(x, 950.5); p != 95 {
		t.Fatalf("percentile %v", p)
	}
}

// newStock on synthetic bars: liquidity needs 120 bars and Rp2 bn median turnover.
func TestNewStockLiquidity(t *testing.T) {
	d0 := time.Date(2022, 1, 3, 0, 0, 0, 0, time.UTC)
	var ps []models.StockPrice
	for i := 0; i < 200; i++ {
		c := 1000 + 10*math.Sin(float64(i)/5)
		vol := int64(3_000_000) // Rp3 bn/day
		if i >= 150 {
			vol = 1_000_000 // Rp1 bn/day
		}
		ps = append(ps, models.StockPrice{Date: d0.AddDate(0, 0, i).Format("2006-01-02"), Open: c, High: c + 5, Low: c - 5, Close: c, Volume: vol})
	}
	s := newStock("X", ps)
	if s.liquid[118] || !s.liquid[119] || !s.liquid[150] || s.liquid[199] {
		t.Fatalf("liquid 118=%v 119=%v 150=%v 199=%v", s.liquid[118], s.liquid[119], s.liquid[150], s.liquid[199])
	}
	if math.IsNaN(s.adx[100]) || math.IsNaN(s.k[100]) || math.IsNaN(s.bbUp[100]) || math.IsNaN(s.atr[100]) || math.IsNaN(s.sma5[100]) {
		t.Fatal("indicators should be aligned by date")
	}
}

// ARB-locked for 11 bars while data continues: not "data ended" — counted
// separately and the stock is free again after the last bar examined.
func TestStuckARBDoesNotBlockForever(t *testing.T) {
	s := flat(80)
	signal(s, 10)
	for i := 12; i <= 23; i++ { // stop on locked bar 12, sellNext(13) tries 13..23: all locked
		p := 90 - float64(i-12)
		bar(s, i, p, p, p, p)
	}
	signal(s, 25)
	all := []period{{"ALL", "2000-01-01", "2099-12-31"}}
	if _, exit, st := s.simulate(10); st != stStuck || exit != 23 {
		t.Fatalf("want stuck at 23, got %v %d", st, exit)
	}
	trades, cnt := runStrategy([]*stock{s}, all)
	if cnt["ALL"].Stuck != 1 || cnt["ALL"].Unresolved != 0 || len(trades) != 1 || trades[0].Signal != s.date[25] {
		t.Fatalf("cnt %+v trades %+v", *cnt["ALL"], trades)
	}
}

// invalid entry price (zero open and close): stuck at the entry bar, later signals still taken.
func TestStuckBadEntry(t *testing.T) {
	s := flat(60)
	signal(s, 10)
	bar(s, 11, 0, 0, 0, 0)
	signal(s, 12)
	all := []period{{"ALL", "2000-01-01", "2099-12-31"}}
	trades, cnt := runStrategy([]*stock{s}, all)
	if cnt["ALL"].Stuck != 1 || len(trades) != 1 || trades[0].Signal != s.date[12] {
		t.Fatalf("cnt %+v trades %+v", *cnt["ALL"], trades)
	}
}

// data runs out while the exit is ARB-locked: genuinely unresolved, blocks to the end.
func TestUnresolvedLockedAtDataEnd(t *testing.T) {
	s := flat(20)
	signal(s, 10)
	for i := 12; i < 20; i++ {
		p := 90 - float64(i-12)
		bar(s, i, p, p, p, p)
	}
	all := []period{{"ALL", "2000-01-01", "2099-12-31"}}
	if _, _, st := s.simulate(10); st != stUnresolved {
		t.Fatalf("want unresolved, got %v", st)
	}
	_, cnt := runStrategy([]*stock{s}, all)
	if cnt["ALL"].Unresolved != 1 || cnt["ALL"].Stuck != 0 {
		t.Fatalf("cnt %+v", *cnt["ALL"])
	}
}
