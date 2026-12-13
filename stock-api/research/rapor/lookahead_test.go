package main

import (
	"math"
	"testing"
	"time"

	"stock-api/models"
)

// TestIndicatorsNoLookahead truncates the same synthetic history at several
// checkpoints. An indicator value/signal at a checkpoint must be identical
// whether later bars exist or not. The one documented exception is the
// pre-ex-dividend signal: it deliberately assumes the ex-date was announced.
// Not covered: breadth gating across stocks, timing conditions, and the
// forward-return/liquidity construction itself.
func TestIndicatorsNoLookahead(t *testing.T) {
	prices, idx, fx, fund := syntheticHistory(520)
	full := newSeries("TEST", prices, idx, 0, fund, fx)
	indicators := append(append(append([]indicator{}, catalogue...), components()...), fundamentals()...)
	for _, v := range variants() {
		indicators = append(indicators, indicator{Name: "varian: " + v.label, sig: v.sig})
	}
	fired := 0
	checkpoints := []int{260, 390, 519}

	for _, ind := range indicators {
		if ind.Name == "10 hari bursa sebelum ex-dividen" {
			continue
		}
		var fullSig []bool
		var fullVal []float64
		if ind.sig != nil {
			fullSig = ind.sig(full)
			for _, on := range fullSig {
				if on {
					fired++
					break
				}
			}
		} else {
			fullVal = ind.val(full)
		}
		for _, cp := range checkpoints {
			prefix := newSeries("TEST", prices[:cp+1], idx, 0, fund, fx)
			if ind.sig != nil {
				got := ind.sig(prefix)
				if len(got) != cp+1 {
					t.Fatalf("%s at bar %d: prefix length %d", ind.Name, cp, len(got))
				}
				for i := range got {
					if got[i] != fullSig[i] {
						t.Errorf("%s at bar %d (prefix %d): signal %v, full-history signal %v", ind.Name, i, cp, got[i], fullSig[i])
						break
					}
				}
				continue
			}
			got := ind.val(prefix)
			if len(got) != cp+1 {
				t.Fatalf("%s at bar %d: prefix length %d", ind.Name, cp, len(got))
			}
			for i := range got {
				if !sameNumber(got[i], fullVal[i]) {
					t.Errorf("%s at bar %d (prefix %d): value %v, full-history value %v", ind.Name, i, cp, got[i], fullVal[i])
					break
				}
			}
		}
	}
	if fired < 30 {
		t.Fatalf("only %d signals ever fired on synthetic history; test is too weak", fired)
	}
}

func sameNumber(a, b float64) bool {
	if math.IsNaN(a) && math.IsNaN(b) {
		return true
	}
	return math.Abs(a-b) <= 1e-9*math.Max(1, math.Max(math.Abs(a), math.Abs(b)))
}

func syntheticHistory(n int) ([]models.StockPrice, map[string]float64, map[string]float64, *fundData) {
	prices := make([]models.StockPrice, 0, n)
	idx := map[string]float64{}
	fx := map[string]float64{}
	day := time.Date(2023, 1, 2, 0, 0, 0, 0, time.UTC)
	price, index := 1000.0, 7000.0
	for len(prices) < n {
		if day.Weekday() != time.Saturday && day.Weekday() != time.Sunday {
			i := len(prices)
			move := 0.004*math.Sin(float64(i)/9) + 0.002*math.Cos(float64(i)/23)
			if i%97 == 50 {
				move -= 0.035
			}
			if i%89 == 40 {
				move += 0.03
			}
			open := price
			price *= 1 + move
			index *= 1 + move*0.45 + 0.0004*math.Sin(float64(i)/31)
			high := math.Max(open, price) * 1.012
			low := math.Min(open, price) * 0.988
			date := day.Format("2006-01-02")
			prices = append(prices, models.StockPrice{
				Date: date, Open: open, High: high, Low: low, Close: price,
				Volume: int64(2_000_000 + 700_000*math.Abs(math.Sin(float64(i)/7))),
			})
			idx[date] = index
			fx[date] = 15500 + 250*math.Sin(float64(i)/41)
		}
		day = day.AddDate(0, 0, 1)
	}

	types := []string{
		"OrdinarySharesNumber", "TotalDebt", "CashAndCashEquivalents", "EBITDA",
		"NetIncome", "StockholdersEquity", "TotalAssets", "TotalRevenue",
		"CurrentAssets", "CurrentLiabilities", "OperatingCashFlow", "GrossProfit",
		"EBIT", "RetainedEarnings", "TotalLiabilitiesNetMinorityInterest",
	}
	fund := &fundData{Currency: "IDR", Annual: map[string][]fpt{}}
	for ti, typ := range types {
		for y := 0; y < 4; y++ {
			fund.Annual[typ] = append(fund.Annual[typ], fpt{
				Date:  time.Date(2021+y, 12, 31, 0, 0, 0, 0, time.UTC).Format("2006-01-02"),
				Value: float64(100+ti*17+y*11) * 1e9,
			})
		}
	}
	if n > 470 {
		fund.Divs = []fpt{{Date: prices[300].Date, Value: 25}, {Date: prices[470].Date, Value: 30}}
	}
	return prices, idx, fx, fund
}
