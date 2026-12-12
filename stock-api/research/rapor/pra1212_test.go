package main

import (
	"testing"
	"time"

	"stock-api/models"
)

// uptrend of n bars with slope, then OHLC set per bar by caller.
func upBars(n int) []models.StockPrice {
	d0 := time.Date(2025, 1, 1, 0, 0, 0, 0, time.UTC)
	var ps []models.StockPrice
	for i := 0; i < n; i++ {
		c := 100 + float64(i)
		ps = append(ps, models.StockPrice{Date: d0.AddDate(0, 0, i).Format("2006-01-02"), Open: c, High: c + 1, Low: c - 1, Close: c, Volume: 1000})
	}
	return ps
}

func mk(ps []models.StockPrice) *series { return newSeries("X", ps, nil, 0, nil, nil) }

// Last bar of a steady uptrend modified so that each P1 clause can be broken alone.
func TestPullbackEMA20Clauses(t *testing.T) {
	const n = 260
	last := n - 1
	good := func() []models.StockPrice { // dip low to EMA20 area, close back up above prior high
		ps := upBars(n)
		ps[last-1].High = ps[last-1].Close + 1 // 357+1
		ps[last].Low = ps[last].Close - 30     // far below EMA20+0.5ATR? EMA20 ~ close-10
		ps[last].Close = ps[last-1].High + 2
		ps[last].High = ps[last].Close + 1
		return ps
	}
	if !pullbackEMA20(mk(good()))[last] {
		t.Fatal("base fixture must trigger")
	}
	cases := map[string]func(ps []models.StockPrice){
		"low not near EMA20": func(ps []models.StockPrice) { ps[last].Low = ps[last].Close - 1 },
		"close <= EMA20":     func(ps []models.StockPrice) { ps[last].Close = 100 },
		"close <= prev high": func(ps []models.StockPrice) { ps[last].Close = ps[last-1].High },
		"close <= EMA50":     func(ps []models.StockPrice) { ps[last].Close = 300; ps[last].High = 301 },
	}
	for name, f := range cases {
		ps := good()
		f(ps)
		if pullbackEMA20(mk(ps))[last] {
			t.Fatalf("%s must block", name)
		}
	}
	// EMA50 <= EMA200: a falling series
	var down []models.StockPrice
	for i, b := range upBars(n) {
		b.Close, b.Open, b.High, b.Low = 500-float64(i), 500-float64(i), 501-float64(i), 499-float64(i)
		down = append(down, b)
	}
	for i, v := range pullbackEMA20(mk(down)) {
		if v {
			t.Fatalf("downtrend fired at %d", i)
		}
	}
	// warm-up: EMA200 missing → never
	for i, v := range pullbackEMA20(mk(upBars(150))) {
		if v {
			t.Fatalf("no EMA200 yet, fired at %d", i)
		}
	}
}

// 10 stocks, 130 bars (liquid from bar 120): 4 end above their SMA50 on the last
// date, 6 below → 40%.
func TestBreadthSMA50(t *testing.T) {
	var res []stockOut
	for k := 0; k < 10; k++ {
		ps := upBars(130)
		if k >= 4 { // fall on the last bars below the SMA50
			ps[129].Close, ps[129].Low = 50, 49
		}
		s := mk(ps)
		for i := range s.to20 {
			s.to20[i] = 5 // ADTV20 Rp5 bn: liquid under the locked Rp2 bn rule
		}
		res = append(res, stockOut{s: s})
	}
	b := breadthSMA50(res)
	last := res[0].s.date[129]
	if got := b[last]; got != 40 {
		t.Fatalf("breadth = %v, want 40", got)
	}
	if got := b[res[0].s.date[128]]; got != 100 {
		t.Fatalf("breadth day before = %v, want 100", got)
	}
	// before warm-up nothing is liquid → no entry
	if _, ok := b[res[0].s.date[100]]; ok {
		t.Fatal("date before liquidity must be absent")
	}
	if breadth50Cond(b).on(last) || !breadth50Cond(b).on(res[0].s.date[128]) {
		t.Fatal("P2 condition must be false at 40% and true at 100%")
	}
	// exactly 50% counts (>=)
	b2 := map[string]float64{"d": 50, "e": 49.9}
	if !breadth50Cond(b2).on("d") || breadth50Cond(b2).on("e") || breadth50Cond(b2).on("missing") {
		t.Fatal("threshold is >= 50, missing date false")
	}
	// universe being run: a stock below ADTV20 Rp2 bn is not counted
	res[0].s.to20[129] = 1.9
	if _, ok := breadthSMA50(res)[last]; ok { // 9 liquid stocks < minICCross
		t.Fatal("illiquid stock counted / thin date kept")
	}
}

func TestSaranGateAndCatalogue(t *testing.T) {
	s := mk(upBars(130))
	var cat []indicator
	cat = append(cat, indicator{Name: "plain", sig: func(*series) []bool { return nil }},
		indicator{Name: "gated", gated: true, sig: func(*series) []bool { return nil }})
	raw := func() []bool { x := make([]bool, s.n); x[125], x[126], x[127] = true, true, true; return x }
	o := stockOut{s: s, sigs: [][]bool{raw(), raw()}}
	b := map[string]float64{s.date[125]: 80, s.date[126]: 49.9, s.date[127]: 50}
	applyBreadthGate([]stockOut{o}, cat, b)
	if !(o.sigs[0][125] && o.sigs[0][126] && o.sigs[0][127]) {
		t.Fatal("ungated indicator must be untouched")
	}
	if !o.sigs[1][125] || o.sigs[1][126] || !o.sigs[1][127] {
		t.Fatalf("gate wrong: %v %v %v", o.sigs[1][125], o.sigs[1][126], o.sigs[1][127])
	}
	o2 := stockOut{s: s, sigs: [][]bool{raw(), raw()}}
	applyBreadthGate([]stockOut{o2}, cat, map[string]float64{}) // date without breadth → blocked
	if o2.sigs[1][125] {
		t.Fatal("missing breadth date must block")
	}
	n := 0
	for _, x := range catalogue {
		switch x.Name {
		case namePullback, nameSaranBuy, nameSaranGate:
			n++
			if len(x.sig(s)) != s.n {
				t.Fatalf("%s: bad length", x.Name)
			}
			if x.Name != nameSaranBuy && x.InApp {
				t.Fatalf("%s must be InApp=false", x.Name)
			}
			if _, ok := addedOn[x.Name]; !ok {
				t.Fatalf("%s missing from addedOn", x.Name)
			}
			if x.Name == nameSaranGate && !x.gated {
				t.Fatal("P3 must be gated")
			}
		}
	}
	if n != 3 {
		t.Fatalf("want 3 catalogue entries, got %d", n)
	}
	if _, ok := addedOn[nameBreadth50]; !ok {
		t.Fatal("P2 missing from addedOn")
	}
}
