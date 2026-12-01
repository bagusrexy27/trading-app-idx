package analysis

import (
	"fmt"
	"math"
	"testing"

	"stock-api/models"
)

// TestADXMatchesWilder checks ADX against a direct transcription of Wilder's
// definition on a short, choppy series (where a bad seed shows up clearly).
func TestADXMatchesWilder(t *testing.T) {
	var prices []models.StockPrice
	c := 1000.0
	for i := 0; i < 60; i++ {
		c += float64((i*37)%23) - 11 // deterministic chop
		prices = append(prices, models.StockPrice{Date: fmt.Sprintf("2024-%03d", i), High: c + float64(i%5) + 3, Low: c - float64(i%7) - 2, Close: c})
	}
	got := ADX(prices, 14)

	// reference: rma() seeded with SMA, exactly as TradingView's ta.rma
	rma := func(x []float64) []float64 {
		out := make([]float64, len(x))
		s := 0.0
		for i, v := range x {
			if i < 14 {
				s += v
				out[i] = math.NaN()
				if i == 13 {
					out[i] = s / 14
				}
				continue
			}
			out[i] = (out[i-1]*13 + v) / 14
		}
		return out
	}
	var trs, ps, ms []float64
	for i := 1; i < len(prices); i++ {
		up, dn := prices[i].High-prices[i-1].High, prices[i-1].Low-prices[i].Low
		p, m := 0.0, 0.0
		if up > dn && up > 0 {
			p = up
		}
		if dn > up && dn > 0 {
			m = dn
		}
		trs = append(trs, math.Max(prices[i].High-prices[i].Low, math.Max(math.Abs(prices[i].High-prices[i-1].Close), math.Abs(prices[i].Low-prices[i-1].Close))))
		ps, ms = append(ps, p), append(ms, m)
	}
	tr, p, m := rma(trs), rma(ps), rma(ms)
	var dx []float64
	for i := 13; i < len(tr); i++ {
		pd, md := 100*p[i]/tr[i], 100*m[i]/tr[i]
		dx = append(dx, 100*math.Abs(pd-md)/(pd+md))
	}
	want := rma(dx)
	if len(got) != len(dx)-13 {
		t.Fatalf("got %d points, want %d", len(got), len(dx)-13)
	}
	for j, g := range got {
		w := want[j+13]
		if g.ADX < 0 || g.ADX > 100 || math.Abs(g.ADX-w) > 0.01 {
			t.Fatalf("point %d (%s): ADX %.2f, want %.2f", j, g.Date, g.ADX, w)
		}
	}
}

func TestVWAPRollingWindow(t *testing.T) {
	// 2 bars at TP 100 (vol 1), then TP 200 (vol 3): 2-bar VWAP = (100+600)/4
	p := []models.StockPrice{
		{Date: "a", High: 100, Low: 100, Close: 100, Volume: 1},
		{Date: "b", High: 100, Low: 100, Close: 100, Volume: 1},
		{Date: "c", High: 200, Low: 200, Close: 200, Volume: 3},
	}
	got := VWAP(p, 2)
	if len(got) != 2 || got[0].Value != 100 || got[1].Value != 175 {
		t.Errorf("got %+v", got)
	}
}

func TestIchimokuIsDisplaced(t *testing.T) {
	var p []models.StockPrice
	for i := 0; i < 120; i++ {
		v := float64(1000 + i*10) // steady uptrend: midpoint of n bars ending at j = close[j] - 5(n-1)
		p = append(p, models.StockPrice{Date: fmt.Sprintf("2024-%03d", i), High: v, Low: v, Close: v})
	}
	pts := Ichimoku(p)
	first := pts[0] // date index 77, cloud computed at bar 51
	if first.Date != p[77].Date || first.SpanB != 1255 || *first.Chikou != p[103].Close {
		t.Errorf("first: %+v chikou=%v", first, *first.Chikou)
	}
	if pts[len(pts)-1].Chikou != nil {
		t.Error("chikou of the last bar is in the future")
	}
}

// TestSARReversalClamp pins the flip-day rule found by research/l1_check.py
// against TA-Lib (2026-11-20): on a reversal SAR jumps to the old extreme but
// never inside today's or yesterday's range — here the downtrend's lowest low
// (95) is above today's low (90), so the new long SAR is 90, not 95.
func TestSARReversalClamp(t *testing.T) {
	bar := func(d string, h, l, c float64) models.StockPrice {
		return models.StockPrice{Date: d, High: h, Low: l, Close: c}
	}
	p := []models.StockPrice{
		bar("d0", 120, 110, 112), bar("d1", 112, 104, 105), // starts bearish
		bar("d2", 106, 98, 99), bar("d3", 100, 95, 96),
		bar("d4", 130, 90, 128), // takes out the SAR: flip to long, low 90 < old extreme 95
	}
	got := SAR(p)
	if last := got[len(got)-1]; last.Value != 90 {
		t.Fatalf("flip-day SAR = %v, want 90 (min of old extreme 95, today's low 90, yesterday's low 95)", last.Value)
	}
}

func stochRSIPrices(closes []float64) []models.StockPrice {
	var ps []models.StockPrice
	for i, c := range closes {
		ps = append(ps, models.StockPrice{Date: fmt.Sprintf("2024-%03d", i), Close: c})
	}
	return ps
}

func TestStochRSILengthBoundsAlignment(t *testing.T) {
	c := 1000.0
	var closes []float64
	for i := 0; i < 80; i++ {
		c += float64((i*37)%23) - 11
		closes = append(closes, c)
	}
	ps := stochRSIPrices(closes)
	got := StochRSI(ps, 14, 14, 3, 3)
	// RSI starts at bar 14; stoch needs 14 RSI values; two SMA3 add 2+2.
	want := len(ps) - 14 - 13 - 2 - 2
	if len(got) != want {
		t.Fatalf("got %d points, want %d", len(got), want)
	}
	if got[len(got)-1].Date != ps[len(ps)-1].Date {
		t.Errorf("last date %s, want %s", got[len(got)-1].Date, ps[len(ps)-1].Date)
	}
	if first := 14 + 13 + 2 + 2; got[0].Date != ps[first].Date {
		t.Errorf("first date %s, want %s", got[0].Date, ps[first].Date)
	}
	for _, p := range got {
		if p.K < 0 || p.K > 100 || p.D < 0 || p.D > 100 {
			t.Fatalf("out of 0-100: %+v", p)
		}
	}
	if StochRSI(ps[:20], 14, 14, 3, 3) != nil {
		t.Error("short series should return nil")
	}
}

func TestStochRSIRisingSaturates(t *testing.T) {
	// strictly rising closes: RSI = 100 every bar (flat window) -> raw 0 by the
	// TA-Lib rule; a drop then a climb makes RSI rise to a new window max -> raw 100.
	var closes []float64
	for i := 0; i < 30; i++ {
		closes = append(closes, 200-float64(i)) // fall first so RSI starts low
	}
	for i := 0; i < 40; i++ {
		closes = append(closes, 170+float64(i+1)*2)
	}
	got := StochRSI(stochRSIPrices(closes), 14, 14, 3, 3)
	if len(got) == 0 {
		t.Fatal("no points")
	}
	last := got[len(got)-1]
	if last.K != 100 || last.D != 100 {
		t.Errorf("rising RSI should saturate at 100, got K=%v D=%v", last.K, last.D)
	}
}

func TestStochRSIFlatWindowIsZero(t *testing.T) {
	// constant prices: RSI constant over the window -> max == min -> raw 0 (TA-Lib STOCHF rule)
	var closes []float64
	for i := 0; i < 60; i++ {
		closes = append(closes, 500)
	}
	got := StochRSI(stochRSIPrices(closes), 14, 14, 3, 3)
	if len(got) == 0 {
		t.Fatal("no points")
	}
	for _, p := range got {
		if p.K != 0 || p.D != 0 {
			t.Fatalf("flat window should be 0, got %+v", p)
		}
	}
}
