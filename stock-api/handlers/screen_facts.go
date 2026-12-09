package handlers

import (
	"math"
	"stock-api/analysis"
	"stock-api/models"
)

// screenMA is the moving-average context of a row (SMA of close).
type screenMA struct {
	Above20  bool   `json:"above20"`
	Above50  bool   `json:"above50"`
	Has200   bool   `json:"has200"`
	Above200 bool   `json:"above200"`
	Slope50  string `json:"slope50"` // naik | turun | datar (SMA50 now vs 10 bars ago, ±0.5%)
}

// screenCheck is one Saran condition as analysis.Saran reports it.
type screenCheck struct {
	Name   string `json:"name"`
	Pass   bool   `json:"pass"`
	Detail string `json:"detail"`
}

// screenFacts are descriptive setup facts for a card; they never change the verdict.
type screenFacts struct {
	ChangePct float64
	RSI       float64
	ExtATR    float64
	VolRatio  float64
	ATRPct    float64
	High52Pct float64
	MA        screenMA
	Spark     []float64 // last 60 closes, oldest first, rounded to whole rupiah
	Low52     float64   // min low of last 250 bars
	High52    float64   // max high of last 250 bars
}

func lastPt(p []analysis.Point) (float64, bool) {
	if len(p) == 0 {
		return 0, false
	}
	return p[len(p)-1].Value, true
}

// computeScreenFacts works on the final-candle slice; short history leaves zeros/false.
func computeScreenFacts(p []models.StockPrice) screenFacts {
	var f screenFacts
	n := len(p)
	f.MA.Slope50 = "datar"
	for _, b := range p[max(0, n-60):] {
		f.Spark = append(f.Spark, math.Round(b.Close))
	}
	if n > 0 {
		f.Low52 = p[max(0, n-250)].Low
		for _, b := range p[max(0, n-250):] {
			f.Low52 = math.Min(f.Low52, b.Low)
			f.High52 = math.Max(f.High52, b.High)
		}
	}
	if n < 2 {
		return f
	}
	c := p[n-1].Close
	if p[n-2].Close > 0 {
		f.ChangePct = (c/p[n-2].Close - 1) * 100
	}
	if v, ok := lastPt(analysis.RSI(p, 14)); ok {
		f.RSI = v
	}
	if atr, ok := lastPt(analysis.ATR(p, 14)); ok && atr > 0 {
		if e, ok := lastPt(analysis.EMA(p, 20)); ok {
			f.ExtATR = (c - e) / atr
		}
		if c > 0 {
			f.ATRPct = atr / c * 100
		}
	}
	if n >= 21 {
		sum := 0.0
		for _, b := range p[n-21 : n-1] {
			sum += float64(b.Volume)
		}
		if sum > 0 {
			f.VolRatio = float64(p[n-1].Volume) / (sum / 20)
		}
	}
	hi := 0.0
	start := n - 250
	if start < 0 {
		start = 0
	}
	for _, b := range p[start:] {
		if b.High > hi {
			hi = b.High
		}
	}
	if hi > 0 {
		f.High52Pct = (c/hi - 1) * 100
	}
	if v, ok := lastPt(analysis.SMA(p, 20)); ok {
		f.MA.Above20 = c > v
	}
	if s50 := analysis.SMA(p, 50); len(s50) > 0 {
		now := s50[len(s50)-1].Value
		f.MA.Above50 = c > now
		if len(s50) > 10 && s50[len(s50)-11].Value > 0 {
			ch := now/s50[len(s50)-11].Value - 1
			switch {
			case ch >= 0.005:
				f.MA.Slope50 = "naik"
			case ch <= -0.005:
				f.MA.Slope50 = "turun"
			}
		}
	}
	if v, ok := lastPt(analysis.SMA(p, 200)); ok {
		f.MA.Has200, f.MA.Above200 = true, c > v
	}
	return f
}

// screenChecks copies the Saran Components (score 100 = pass).
func screenChecks(d analysis.Decision) []screenCheck {
	out := make([]screenCheck, 0, len(d.Components))
	for _, c := range d.Components {
		out = append(out, screenCheck{Name: c.Name, Pass: c.Score == 100, Detail: c.Note})
	}
	return out
}
