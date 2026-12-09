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
	_ = screenChecks(analysis.Decision{})
}

func TestScreenRowJSONShape(t *testing.T) {
	p := synthBars(260)
	d := analysis.Saran(p)
	b, _ := json.Marshal(screenRow{Symbol: "TEST", Signal: d.Signal, Trend: d.Trend, MA: computeScreenFacts(p).MA, Checks: screenChecks(d)})
	t.Log(string(b))
}
