package main

import (
	"stock-api/analysis"
)

// Pre-registered 2026-12-12 (docs/DECISIONS.md, "Tiga sinyal Rapor baru"):
// P1 pullback to EMA20 in an uptrend, P2 market breadth >= 50% above SMA50,
// P3 Saran "Tren naik" only while P2 holds. Definitions are locked — never tune.

const (
	namePullback  = "Pullback EMA20 dalam tren naik"
	nameBreadth50 = "Lebar pasar ≥ 50% (saham di atas SMA50)"
	nameSaranBuy  = "Saran: Tren naik (pembanding P3)"
	nameSaranGate = "Saran Tren naik saat lebar pasar ≥ 50%"
	breadthMinPct = 50.0
	breadthMinTO  = 2.0 // Rp bn ADTV20: liquid set for P2 as locked in DECISIONS 2026-12-12 (not Rapor's -minto)
)

// pullbackEMA20 is P1: close > EMA50 > EMA200, the low dips to within
// EMA20 + 0.5 ATR14, the close is back above EMA20 and above yesterday's high.
// Any missing value (NaN) makes the comparison false → no signal.
func pullbackEMA20(s *series) []bool {
	e20, e50, e200 := s.align(analysis.EMA(s.p, 20)), s.align(analysis.EMA(s.p, 50)), s.align(analysis.EMA(s.p, 200))
	return where(s.n, func(i int) bool {
		return i > 0 && s.c[i] > e50[i] && e50[i] > e200[i] &&
			s.l[i] <= e20[i]+0.5*s.atr[i] && s.c[i] > e20[i] && s.c[i] > s.h[i-1]
	})
}

// saranBuy replays the app's own analysis.Saran on every prefix (no look-ahead);
// the rules are never re-implemented here.
func saranBuy(s *series) []bool {
	return perBar(s, warmup, func(i int) bool { return analysis.Saran(s.p[:i+1]).Signal == "BUY" })
}

// breadthSMA50 is P2's number: per date, % of liquid stocks (in the universe
// being run) with an SMA50 whose close is above it. Dates with fewer than
// minICCross such stocks are left out (same guard as the existing breadth).
func breadthSMA50(res []stockOut) map[string]float64 {
	above, tot := map[string]float64{}, map[string]float64{}
	for _, o := range res {
		s := o.s
		if s == nil {
			continue
		}
		sma := s.align(analysis.SMA(s.p, 50))
		for i := 0; i < s.n; i++ {
			if i >= warmup && s.to20[i] >= breadthMinTO && sma[i] == sma[i] {
				tot[s.date[i]]++
				if s.c[i] > sma[i] {
					above[s.date[i]]++
				}
			}
		}
	}
	out := map[string]float64{}
	for d, n := range tot {
		if n >= minICCross {
			out[d] = above[d] / n * 100
		}
	}
	return out
}

func breadth50Cond(b map[string]float64) timingCond {
	return timingCond{Name: nameBreadth50, Cat: "pasar",
		Explain: "Minimal 50% saham likuid berada di atas SMA50-nya (pra-registrasi 2026-12-12, angka dari usulan apa adanya).",
		on:      func(d string) bool { v, ok := b[d]; return ok && v >= breadthMinPct }}
}

// applyBreadthGate turns the raw Saran BUY series of every `gated` indicator
// into "BUY and P2 true that date".
func applyBreadthGate(res []stockOut, cat []indicator, b map[string]float64) {
	for j, ind := range cat {
		if !ind.gated {
			continue
		}
		for _, o := range res {
			if o.s == nil {
				continue
			}
			for i := range o.sigs[j] {
				v, ok := b[o.s.date[i]]
				o.sigs[j][i] = o.sigs[j][i] && ok && v >= breadthMinPct
			}
		}
	}
}
