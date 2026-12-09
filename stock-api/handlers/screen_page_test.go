package handlers

import (
	"testing"

	"stock-api/analysis"
)

func TestScreenServerFiltersAndProjEdge(t *testing.T) {
	rows := []screenRow{
		{Symbol: "BBCA", Close: 5900, Signal: "WAIT", Trend: analysis.TrendSet{Overall: "Bullish"}},
		{Symbol: "BBRI", Close: 3000, Signal: "BUY", Trend: analysis.TrendSet{Overall: "Bearish"}},
		{Symbol: "TLKM", Close: 2100, Signal: "BUY", Trend: analysis.TrendSet{Overall: "Weak Bullish"}},
	}
	got := filterScreenRows(rows, screenFilters{Mode: "all", Q: "BB"})
	if len(got) != 2 {
		t.Fatalf("q=BB: want 2, got %d", len(got))
	}
	if got := filterScreenRows(rows, screenFilters{Mode: "all", MaxPrice: 3000}); len(got) != 2 {
		t.Fatalf("max_price=3000: want BBRI+TLKM, got %d", len(got))
	}
	if got := filterScreenRows(rows, screenFilters{Mode: "all", Trend: "Bullish"}); len(got) != 2 {
		t.Fatalf("trend=Bullish (contains): want BBCA+TLKM, got %d", len(got))
	}
	r := screenRow{Calibration: &calibrationFor{Projection: []analysis.ProjView{{Horizon: 20, Bullish: 30, Bearish: 10}}}}
	if e := projEdge(r, 20); e != 20 {
		t.Fatalf("projEdge h=20: want 20, got %v", e)
	}
	if e := projEdge(r, 5); e != -999 {
		t.Fatalf("projEdge without horizon: want -999, got %v", e)
	}
}
