package handlers

import (
	"encoding/json"
	"fmt"
	"math"
	"testing"

	"stock-api/analysis"
	"stock-api/models"
)

func synthBars(n int) []models.StockPrice {
	p := make([]models.StockPrice, n)
	for i := range p {
		c := 1000 + float64(i)*2
		p[i] = models.StockPrice{Date: fmt.Sprintf("2025-01-%03d", i), Open: c, High: c + 5, Low: c - 5, Close: c, Volume: 1000}
	}
	return p
}

func TestComputeScreenFacts(t *testing.T) {
	p := synthBars(260)
	last := &p[259]
	last.Close, last.High, last.Volume = 1600, 1610, 3000 // prev close 1000+258*2=1516
	f := computeScreenFacts(p)
	if math.Abs(f.ChangePct-(1600.0/1516-1)*100) > 1e-9 {
		t.Fatalf("change_pct %v", f.ChangePct)
	}
	if math.Abs(f.VolRatio-3) > 1e-9 {
		t.Fatalf("vol_ratio %v", f.VolRatio)
	}
	if f.High52Pct >= 0 || math.Abs(f.High52Pct-(1600.0/1610-1)*100) > 1e-9 {
		t.Fatalf("high52_pct %v", f.High52Pct)
	}
	if f.ExtATR <= 0 || f.RSI <= 50 || f.ATRPct <= 0 {
		t.Fatalf("facts %+v", f)
	}
	if len(f.Spark) != 60 || f.Spark[59] != 1600 || f.Spark[58] != 1516 || f.Spark[0] != 1000+200*2 {
		t.Fatalf("spark %v", f.Spark)
	}
	// last 250 bars = idx 10..259: lowest low is bar 10 (1020-5), highest high is the edited last bar
	if f.Low52 != 1015 || f.High52 != 1610 {
		t.Fatalf("low52/high52 %v %v", f.Low52, f.High52)
	}
	m := f.MA
	if !m.Above20 || !m.Above50 || !m.Has200 || !m.Above200 || m.Slope50 != "naik" {
		t.Fatalf("ma %+v", m)
	}
}

func TestComputeScreenFactsShortHistory(t *testing.T) {
	for _, n := range []int{0, 1, 5} {
		f := computeScreenFacts(synthBars(n))
		if f.MA.Has200 || f.MA.Above50 || f.VolRatio != 0 || f.MA.Slope50 != "datar" {
			t.Fatalf("n=%d %+v", n, f)
		}
	}
	if f := computeScreenFacts(synthBars(5)); len(f.Spark) != 5 || f.Spark[0] != 1000 || f.Low52 != 995 || f.High52 != 1013 {
		t.Fatalf("short %+v", f)
	}
	_ = screenChecks(analysis.Decision{})
}

func TestScreenRowJSONShape(t *testing.T) {
	p := synthBars(260)
	d := analysis.Saran(p)
	b, _ := json.Marshal(screenRow{Symbol: "TEST", Signal: d.Signal, Trend: d.Trend, MA: computeScreenFacts(p).MA, Checks: screenChecks(d)})
	t.Log(string(b))
}
