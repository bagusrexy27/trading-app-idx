package handlers

import (
	"errors"
	"math"
	"testing"
	"time"

	"stock-api/models"
)

func bars(closes ...float64) []models.StockPrice {
	out := make([]models.StockPrice, len(closes))
	for i, c := range closes {
		out[i] = models.StockPrice{Date: time.Date(2026, 1, 1+i, 0, 0, 0, 0, time.UTC).Format("2006-01-02"),
			Open: c, High: c, Low: c, Close: c, Volume: 1000}
	}
	return out
}

func noFetch(t *testing.T) func(string, time.Time) ([]models.StockPrice, error) {
	return func(string, time.Time) ([]models.StockPrice, error) {
		t.Fatal("fetch must not be called")
		return nil, nil
	}
}

func TestRepairSplitsClean(t *testing.T) {
	d := &models.StockData{Prices: bars(100, 105, 110)}
	if ch, err := repairSplits("X", d, noFetch(t)); ch || err != nil {
		t.Fatal(ch, err)
	}
}

func TestRepairSplitsYahoo(t *testing.T) {
	d := &models.StockData{Prices: bars(1000, 1000, 100, 101)} // 10:1 split, unadjusted
	adj := bars(100, 100, 100, 101)
	adj = append(adj, bars(0, 0, 0, 0, 102)[4]) // a newer Yahoo bar
	ch, err := repairSplits("X", d, func(string, time.Time) ([]models.StockPrice, error) { return adj, nil })
	if !ch || err != nil || len(splitMoves(d.Prices)) != 0 || len(d.Prices) != 5 {
		t.Fatal(ch, err, d.Prices)
	}
	if d.Prices[0].Close != 100 || len(d.Adjustments) != 1 || d.Adjustments[0].Method != "yahoo" {
		t.Fatal(d.Prices[0], d.Adjustments)
	}
}

func TestRepairSplitsYahooLacksDate(t *testing.T) {
	d := &models.StockData{Prices: bars(1000, 1000, 100, 101)}
	y := bars(100, 100, 100, 101)
	y = append(y[:1], y[2:]...) // Yahoo lacks stored date 2
	if _, err := repairSplits("X", d, func(string, time.Time) ([]models.StockPrice, error) { return y, nil }); err != nil {
		t.Fatal(err)
	}
	if len(d.Prices) != 4 || d.Prices[1].Close != 100 || d.Prices[1].Volume != 1000 {
		t.Fatal(d.Prices)
	}
}

func TestRepairSplitsRatio(t *testing.T) {
	d := &models.StockData{Prices: bars(1000, 1000, 100, 101)}
	still := bars(1000, 1000, 100, 101) // Yahoo shows the same jump
	ch, err := repairSplits("X", d, func(string, time.Time) ([]models.StockPrice, error) { return still, nil })
	if !ch || err != nil || len(splitMoves(d.Prices)) != 0 || len(d.Prices) != 4 {
		t.Fatal(ch, err, d.Prices)
	}
	if d.Prices[0].Close != 100 || d.Prices[0].Volume != 10000 || d.Prices[2].Close != 100 || d.Adjustments[0].Method != "ratio" {
		t.Fatal(d.Prices, d.Adjustments)
	}
}

// Rounding 75 and 55 scaled by 2/55 gives 3 and 2 (ratio 0.67) — a new out-of-band
// move that would re-trigger the repair on every update. Prices must stay fractional.
func TestRepairSplitsRatioNoRounding(t *testing.T) {
	d := &models.StockData{Prices: bars(75, 55, 2, 2)}
	still := bars(75, 55, 2, 2)
	if _, err := repairSplits("X", d, func(string, time.Time) ([]models.StockPrice, error) { return still, nil }); err != nil {
		t.Fatal(err)
	}
	if m := splitMoves(d.Prices); len(m) != 0 {
		t.Fatal("new move after repair:", m)
	}
	if got, want := d.Prices[0].Close, 75*2.0/55; math.Abs(got-want) > 1e-9 {
		t.Fatalf("close[0] = %v, want %v (unrounded)", got, want)
	}
}

func TestRepairSplitsFetchError(t *testing.T) {
	d := &models.StockData{Prices: bars(1000, 100)}
	boom := errors.New("boom")
	ch, err := repairSplits("X", d, func(string, time.Time) ([]models.StockPrice, error) { return nil, boom })
	if !ch || !errors.Is(err, boom) || d.Prices[0].Close != 100 {
		t.Fatal(ch, err, d.Prices)
	}
}

func TestRepairSplitsIdempotent(t *testing.T) {
	d := &models.StockData{Prices: bars(1000, 100)}
	f := func(string, time.Time) ([]models.StockPrice, error) { return nil, errors.New("x") }
	repairSplits("X", d, f)
	repairSplits("X", d, f)
	if len(d.Adjustments) != 1 {
		t.Fatal(d.Adjustments)
	}
	if a := d.Adjustments[0]; a.PrevClose != 1000 || a.Close != 100 || a.Note == "" {
		t.Fatal("raw closes / note not recorded:", a)
	}
	recordAdjustment(d, splitMove{Date: d.Adjustments[0].Date}, "ratio", "")
	if len(d.Adjustments) != 1 {
		t.Fatal("duplicate")
	}
}

func TestSplitMovesBandEdges(t *testing.T) {
	if m := splitMoves(bars(100, 70, 98)); len(m) != 0 {
		t.Fatal(m)
	}
	if m := splitMoves(bars(100, 140, 196)); len(m) != 0 {
		t.Fatal(m)
	}
	if m := splitMoves(bars(100, 69)); len(m) != 1 {
		t.Fatal(m)
	}
}
