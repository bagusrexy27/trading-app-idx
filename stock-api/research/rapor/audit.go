package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"math"
)

// Sensitivity is reported for every result. It never changes the grade: the
// grade rules were fixed before these checks were added.
type Sensitivity struct {
	EdgeCost08    *float64 `json:"edge_cost_0_8_pct,omitempty"` // nil for timing: not a trade
	TestShift1Y   *float64 `json:"test_shift_1y_net_pct,omitempty"`
	TestShiftN    int      `json:"test_shift_1y_n"`
	IHSGAboveMA50 *float64 `json:"ihsg_above_ma50_net_pct,omitempty"`
	IHSGAboveN    int      `json:"ihsg_above_ma50_n"`
	IHSGBelowMA50 *float64 `json:"ihsg_below_ma50_net_pct,omitempty"`
	IHSGBelowN    int      `json:"ihsg_below_ma50_n"`
}

func sensitivity(r Result, aboveMA50 map[string]bool) Sensitivity {
	var all, shifted, above, below []float64
	for _, x := range r.netObs { // netObs is already direction-adjusted
		v := x.v - costPct
		all = append(all, x.v-2*costPct)
		if x.date >= "2024-12-01" { // TEST boundary moved one year earlier
			shifted = append(shifted, v)
		}
		if up, ok := aboveMA50[x.date]; ok {
			if up {
				above = append(above, v)
			} else {
				below = append(below, v)
			}
		}
	}
	out := Sensitivity{TestShiftN: len(shifted), IHSGAboveN: len(above), IHSGBelowN: len(below)}
	if r.Kind != "timing" && len(all) > 0 {
		v := r3(mean(all))
		out.EdgeCost08 = &v
	}
	if len(shifted) > 0 {
		v := r3(mean(shifted))
		out.TestShift1Y = &v
	}
	if len(above) > 0 {
		v := r3(mean(above))
		out.IHSGAboveMA50 = &v
	}
	if len(below) > 0 {
		v := r3(mean(below))
		out.IHSGBelowMA50 = &v
	}
	return out
}

// inputFingerprint hashes the loaded price series plus the fetched index,
// macro and fundamental inputs actually used by this run. It does not freeze
// Yahoo's future revisions, but a changed input can no longer produce a
// report that looks identical in provenance.
type extInput struct {
	Dates []string  `json:"dates"`
	Close []float64 `json:"close"`
}

func inputFingerprint(loaded any, ext map[string]dateSeries, fetched any) (string, error) {
	exported := make(map[string]extInput, len(ext))
	for sym, ds := range ext {
		exported[sym] = extInput{Dates: ds.dates, Close: ds.close}
	}
	b, err := json.Marshal(map[string]any{"loaded": loaded, "ext": exported, "fetched": fetched})
	if err != nil {
		return "", err
	}
	sum := sha256.Sum256(b)
	return hex.EncodeToString(sum[:]), nil
}

// EventTrade is one resolved 20-bar signal observation, written only with -trades to research/out/ so any aggregate in the report can be traced to its trades.
type EventTrade struct {
	Indicator  string  `json:"indicator"`
	Symbol     string  `json:"symbol"`
	SignalDate string  `json:"signal_date"`
	EntryDate  string  `json:"entry_date"`
	EntryPrice float64 `json:"entry_price"`
	ExitDate   string  `json:"exit_date"`
	ExitPrice  float64 `json:"exit_price"`
	Dividend   float64 `json:"dividend_per_share"`
	NetPct     float64 `json:"net_pct"`
	ExcessPct  float64 `json:"excess_pct"`
}

func (s *series) eventTrade(indicator string, i int, excess float64) (EventTrade, bool) {
	j, entry := s.entryAt(i)
	if j <= 0 || j >= i+20 || entry <= 0 || i+20 >= s.n {
		return EventTrade{}, false
	}
	dividend := 0.0
	for k := j + 1; k <= i+20; k++ {
		dividend += s.div[k]
	}
	net := s.fw[20][i] // same number the grade used; do not duplicate fw
	if math.IsNaN(net) {
		return EventTrade{}, false
	}
	return EventTrade{
		Indicator: indicator, Symbol: s.sym, SignalDate: s.date[i],
		EntryDate: s.date[j], EntryPrice: entry, ExitDate: s.date[i+20],
		ExitPrice: s.c[i+20], Dividend: dividend, NetPct: r3(net), ExcessPct: r3(excess),
	}, true
}
