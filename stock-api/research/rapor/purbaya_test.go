package main

import (
	"math"
	"testing"
	"time"

	"stock-api/analysis"
	"stock-api/models"
)

func synth(closes []float64) *series {
	d0 := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	var ps []models.StockPrice
	for i, c := range closes {
		ps = append(ps, models.StockPrice{Date: d0.AddDate(0, 0, i).Format("2006-01-02"), Open: c, High: c + 1, Low: c - 1, Close: c, Volume: 1000})
	}
	return newSeries("X", ps, nil, 0, nil, nil)
}

// strong fall, then a slow wobbling base: ADX decays below 25 while the close
// stays under the 20-bar mean for a while.
func exhausted() []float64 {
	var cl []float64
	for i := 0; i < 50; i++ {
		cl = append(cl, 200-float64(i)*2)
	}
	for i := 0; i < 50; i++ {
		cl = append(cl, 100+float64(i%6)-2.5)
	}
	for i := 0; i < 25; i++ { // second small leg down: ADX turns up again while still < 25
		cl = append(cl, 98-float64(i)*0.7+float64(i%3))
	}
	return cl
}

func bollMid(s *series) []float64 {
	return appPts(s, analysis.Bollinger(s.p, 20, 2), func(p analysis.BollingerPoint) string { return p.Date }, func(p analysis.BollingerPoint) float64 { return p.Middle })
}

// Trigger forced true on every bar so only the context gates decide.
func TestPurbayaGates(t *testing.T) {
	s := synth(exhausted())
	a, _, _ := adx(s)
	mid := bollMid(s)
	all := where(s.n, func(i int) bool { return true })
	got := purbaya(s, all)
	fired := -1
	for i := range got {
		ok := i > 0 && a[i] < a[i-1] && a[i] < 25 && s.c[i] < mid[i]
		if got[i] != ok {
			t.Fatalf("bar %d: got %v, conditions say %v", i, got[i], ok)
		}
		if got[i] && fired < 0 {
			fired = i
		}
	}
	if fired < 0 {
		t.Fatal("fixture never fires; adjust it")
	}
	// no trigger → never
	for i, v := range purbaya(s, where(s.n, func(int) bool { return false })) {
		if v {
			t.Fatalf("no trigger must be false at %d", i)
		}
	}
	// close at/above the Bollinger middle blocks (only the last bar changes, so the
	// middle band uses the changed close too — raise it well above)
	hi := *s
	hi.c = append([]float64(nil), s.c...)
	for i := range hi.c {
		hi.c[i] = 1e9
	}
	for i, v := range purbaya(&hi, all) {
		if v && !(hi.c[i] < mid[i]) {
			t.Fatalf("close above middle must block at %d", i)
		}
	}
	// ADX not falling blocks: an ADX series that rises on `fired` cannot be injected, so
	// assert the converse on real data: bars where ADX rose never fire.
	for i := 1; i < s.n; i++ {
		if !math.IsNaN(a[i]) && a[i] >= a[i-1] && got[i] {
			t.Fatalf("rising ADX fired at %d", i)
		}
		if !math.IsNaN(a[i]) && a[i] >= 25 && got[i] {
			t.Fatalf("ADX >= 25 fired at %d", i)
		}
	}
	// a stricter hand check: there is at least one bar blocked ONLY by each gate
	var blockedRise, blockedMid bool
	for i := 1; i < s.n; i++ {
		if math.IsNaN(a[i]) || math.IsNaN(a[i-1]) || math.IsNaN(mid[i]) {
			continue
		}
		if a[i] >= a[i-1] && a[i] < 25 && s.c[i] < mid[i] && !got[i] {
			blockedRise = true
		}
		if a[i] < a[i-1] && a[i] < 25 && s.c[i] >= mid[i] && !got[i] {
			blockedMid = true
		}
	}
	if !blockedRise || !blockedMid {
		t.Fatalf("fixture must show each gate blocking alone (rise=%v mid=%v)", blockedRise, blockedMid)
	}
}

// Cross definition (pre-registered 2026-12-01): yesterday <= level and today > level,
// the same crossUpK the existing "RSI naik lewat 30" signal uses.
func TestStochRSIAndRSITriggersCrossLevel(t *testing.T) {
	k := []float64{nan, 10, 15, 25, 30, 18, 19, 20, 20, 21}
	got := crossUpK(k, 20)
	want := []bool{false, false, false, true, false, false, false, false, false, true}
	// idx3: 15->25 fires; idx7: 19->exactly 20 does not; idx9: exactly 20->21 fires
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("bar %d: got %v want %v", i, got[i], want[i])
		}
	}
}

func TestPurbayaSignalsAreInCatalogue(t *testing.T) {
	s := synth(exhausted())
	n := 0
	for _, x := range catalogue {
		if x.Name == "Purbaya: Stoch RSI berbalik saat tren habis" || x.Name == "Purbaya: RSI berbalik saat tren habis" {
			n++
			if x.InApp || x.Cat != "momentum" || len(x.sig(s)) != s.n {
				t.Fatalf("%s: bad declaration", x.Name)
			}
		}
	}
	if n != 2 {
		t.Fatalf("want 2 Purbaya signals, found %d", n)
	}
}

func TestSMA5x20(t *testing.T) {
	var cl []float64
	for i := 0; i < 30; i++ {
		cl = append(cl, 100-float64(i))
	}
	for i := 0; i < 10; i++ {
		cl = append(cl, 70+float64(i)*5)
	}
	s := synth(cl)
	var ind indicator
	for _, x := range catalogue {
		if x.Name == "SMA 5 memotong SMA 20 naik" {
			ind = x
		}
	}
	if !ind.InApp || ind.Cat != "tren" {
		t.Fatal("SMA 5/20 must be InApp, tren")
	}
	n := 0
	for i, v := range ind.sig(s) {
		if v {
			n++
			if i < 30 {
				t.Fatalf("no cross while falling, fired at %d", i)
			}
		}
	}
	if n != 1 {
		t.Fatalf("want exactly one cross, got %d", n)
	}
}
