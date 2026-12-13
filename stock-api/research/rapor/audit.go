package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"math"
	"os"
	"path/filepath"
	"sort"
)

// Sensitivity is reported for every result. It never changes the grade: the
// grade rules were fixed before these checks were added.
type Sensitivity struct {
	EdgeCost08    float64 `json:"edge_cost_0_8_pct"`
	TestShift1Y   float64 `json:"test_shift_1y_net_pct"`
	IHSGAboveMA50 float64 `json:"ihsg_above_ma50_net_pct,omitempty"`
	IHSGBelowMA50 float64 `json:"ihsg_below_ma50_net_pct,omitempty"`
}

func sensitivity(r Result, aboveMA50 map[string]bool) Sensitivity {
	var all, shifted, above, below []float64
	for _, x := range r.netObs {
		v := x.v*r.dir - costPct
		all = append(all, x.v*r.dir-2*costPct)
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
	out := Sensitivity{EdgeCost08: r3(mean(all)), TestShift1Y: r3(mean(shifted))}
	if len(above) > 0 {
		out.IHSGAboveMA50 = r3(mean(above))
	}
	if len(below) > 0 {
		out.IHSGBelowMA50 = r3(mean(below))
	}
	return out
}

// inputFingerprint hashes every local price file plus the fetched index,
// macro and fundamental inputs actually used by this run. It does not freeze
// Yahoo's future revisions, but a changed input can no longer produce a
// report that looks identical in provenance.
func inputFingerprint(dataDir string, fetched any) (string, int, error) {
	files, err := filepath.Glob(filepath.Join(dataDir, "*.json"))
	if err != nil {
		return "", 0, err
	}
	sort.Strings(files)
	h := sha256.New()
	for _, file := range files {
		b, err := os.ReadFile(file)
		if err != nil {
			return "", 0, err
		}
		h.Write([]byte(filepath.Base(file)))
		h.Write([]byte{0})
		h.Write(b)
		h.Write([]byte{0})
	}
	b, err := json.Marshal(fetched)
	if err != nil {
		return "", 0, err
	}
	h.Write(b)
	return hex.EncodeToString(h.Sum(nil)), len(files), nil
}

// EventTrade is one resolved 20-bar signal observation, written to a sidecar
// file so any aggregate in the report can be traced to its trades.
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
	net := ((s.c[i+20]+dividend)/entry-1)*100 - costPct
	if math.IsNaN(net) {
		return EventTrade{}, false
	}
	return EventTrade{
		Indicator: indicator, Symbol: s.sym, SignalDate: s.date[i],
		EntryDate: s.date[j], EntryPrice: entry, ExitDate: s.date[i+20],
		ExitPrice: s.c[i+20], Dividend: dividend, NetPct: r3(net), ExcessPct: r3(excess),
	}, true
}
