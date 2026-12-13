package handlers

import (
	"math"
	"time"

	"stock-api/analysis"
	"stock-api/models"
)

// Display-only detail for GET /api/analysis/{symbol}/decision: ADTV20, data
// freshness and, per Saran check, raw numbers, margin to the rule's threshold
// and an ESTIMATED next-bar close that would flip the check. Nothing here
// changes the Saran verdict; analysis.Saran stays the only rule.
//
// A trigger is only reported when the real analysis.Saran, run on the stored
// series plus one synthetic next bar (O=H=L=C = trigger price, volume 0),
// shows the check flipped at the trigger and not flipped one IDX tick closer
// to today's close. Otherwise trigger_price is null with the reason in
// "assumption" — never a guessed number.

// Saran's thresholds (analysis/saran.go keeps them unexported). The flip
// oracle below runs the real Saran, so a drift here yields null triggers, not
// wrong ones; decision_detail_test.go cross-checks both.
const (
	detExtMax    = 1.5
	detRSILo     = 50.0
	detRSIHi     = 65.0
	detSearchPct = 0.5    // trigger must lie within ±50% of close
	detGridPct   = 0.0002 // scan step, fraction of close (below the 0.2% minimum tick step)
)

const (
	assumeCandle = "Asumsi candle besok tanpa rentang high–low (H = L = C)."
	assumeTrend  = "Asumsi hanya harga tutup besok yang berubah; EMA dihitung ulang satu candle."
)

type CheckDetail struct {
	Name         string             `json:"name"`
	Pass         bool               `json:"pass"`
	Values       map[string]float64 `json:"values"`
	Margin       float64            `json:"margin"`
	MarginUnit   string             `json:"margin_unit"` // pct | atr | rsi
	TriggerPrice *float64           `json:"trigger_price"`
	TriggerDir   *string            `json:"trigger_dir"`
	TriggerPct   *float64           `json:"trigger_pct"`
	Estimate     bool               `json:"estimate"` // true on every non-null trigger
	Assumption   string             `json:"assumption"`
}

type StatusDriver struct {
	Kind    string `json:"kind"` // single | multiple_failing | none
	Index   *int   `json:"index"`
	Failing int    `json:"failing"`
}

type DecisionDetail struct {
	ADTV20       float64       `json:"adtv20"`
	ADTV20Bars   int           `json:"adtv20_bars"`
	ChecksDetail []CheckDetail `json:"checks_detail"`
	StatusDriver StatusDriver  `json:"status_driver"`
}

type Freshness struct {
	AsOf         string `json:"as_of"`
	Final        bool   `json:"final"`
	LastBar      string `json:"last_bar"`
	Stale        bool   `json:"stale"`
	StaleChecked bool   `json:"stale_checked"`
}

// ── ADTV and freshness ───────────────────────────────────────────────────────

// adtv20 is the mean of close × volume over the last 20 bars (fewer if the
// history is shorter), in rupiah.
func adtv20(prices []models.StockPrice) (float64, int) {
	n := len(prices)
	if n == 0 {
		return 0, 0
	}
	from := n - 20
	if from < 0 {
		from = 0
	}
	sum := 0.0
	for _, p := range prices[from:] {
		sum += p.Close * float64(p.Volume)
	}
	return sum / float64(n-from), n - from
}

// freshnessOf: final = the as_of bar is a final candle (finalPrices already
// dropped a partial one, so any non-empty final series ends on one); stale =
// newest stored bar older than the last closed ^JKSE session (system_status.go
// rule, BRD R6). sessions = ^JKSE bar dates; none => stale_checked=false.
func freshnessOf(finalBars []models.StockPrice, storedLast string, sessions []string, now time.Time) Freshness {
	f := Freshness{LastBar: storedLast}
	if len(finalBars) > 0 {
		f.AsOf = finalBars[len(finalBars)-1].Date
		f.Final = true
	}
	if fs := finalSessionOf(sessions, now); fs != "" {
		f.StaleChecked = true
		f.Stale = storedLast < fs
	}
	return f
}

// ── Replayed indicator state (raw, unrounded; mirrors analysis recursions) ───

type saranState struct {
	close               float64
	ema10, ema20, ema50 float64
	atr                 float64
	avgGain, avgLoss    float64
}

// rawEMA replays analysis.EMA without the R2 display rounding.
func rawEMA(p []models.StockPrice, period int) float64 {
	mul := 2.0 / float64(period+1)
	sum := 0.0
	for i := 0; i < period; i++ {
		sum += p[i].Close
	}
	ema := sum / float64(period)
	for i := period; i < len(p); i++ {
		ema = p[i].Close*mul + ema*(1-mul)
	}
	return ema
}

// rawATR replays analysis.ATR (Wilder) without rounding.
func rawATR(p []models.StockPrice, period int) float64 {
	tr := func(i int) float64 {
		pc := p[i-1].Close
		return math.Max(p[i].High-p[i].Low, math.Max(math.Abs(p[i].High-pc), math.Abs(p[i].Low-pc)))
	}
	sum := 0.0
	for i := 1; i <= period; i++ {
		sum += tr(i)
	}
	atr := sum / float64(period)
	for i := period + 1; i < len(p); i++ {
		atr = (atr*float64(period-1) + tr(i)) / float64(period)
	}
	return atr
}

// rawRSIState replays analysis.rsiValues and returns Wilder's smoothed average
// gain/loss and the resulting unrounded RSI of the last bar.
func rawRSIState(p []models.StockPrice, period int) (avgGain, avgLoss, rsi float64) {
	for i := 1; i <= period; i++ {
		d := p[i].Close - p[i-1].Close
		if d > 0 {
			avgGain += d
		} else {
			avgLoss -= d
		}
	}
	avgGain /= float64(period)
	avgLoss /= float64(period)
	for i := period + 1; i < len(p); i++ {
		d := p[i].Close - p[i-1].Close
		gain, loss := 0.0, 0.0
		if d > 0 {
			gain = d
		} else {
			loss = -d
		}
		avgGain = (avgGain*float64(period-1) + gain) / float64(period)
		avgLoss = (avgLoss*float64(period-1) + loss) / float64(period)
	}
	return avgGain, avgLoss, rsiFrom(avgGain, avgLoss)
}

func rsiFrom(g, l float64) float64 {
	if l == 0 {
		return 100
	}
	return 100 - 100/(1+g/l)
}

func replayState(p []models.StockPrice) saranState {
	g, l, _ := rawRSIState(p, 14)
	return saranState{
		close: p[len(p)-1].Close,
		ema10: rawEMA(p, 10), ema20: rawEMA(p, 20), ema50: rawEMA(p, 50),
		atr: rawATR(p, 14), avgGain: g, avgLoss: l,
	}
}

// bullish mirrors analysis.trendFrom(close, fast, slow) == "Bullish".
func bullish(close, fast, slow float64) bool {
	if fast == 0 || slow == 0 {
		return false
	}
	return (fast-slow)/slow*100 > 0.5 && close > fast
}

// nextChecks evaluates the four Saran checks if tomorrow closes at c with
// H = L = C (so TR = |c − today's close|). Order = analysis.Saran components.
func (s saranState) nextChecks(c float64) [4]bool {
	k := func(n int) float64 { return 2.0 / float64(n+1) }
	e10 := c*k(10) + s.ema10*(1-k(10))
	e20 := c*k(20) + s.ema20*(1-k(20))
	e50 := c*k(50) + s.ema50*(1-k(50))
	atr := (s.atr*13 + math.Abs(c-s.close)) / 14
	gain, loss := 0.0, 0.0
	if d := c - s.close; d > 0 {
		gain = d
	} else {
		loss = -d
	}
	rsi := rsiFrom((s.avgGain*13+gain)/14, (s.avgLoss*13+loss)/14)
	ext := 0.0
	if atr > 0 {
		ext = (c - e20) / atr
	}
	return [4]bool{
		bullish(c, e10, e20),
		bullish(c, e20, e50),
		atr > 0 && ext >= 0 && ext <= detExtMax,
		rsi >= detRSILo && rsi <= detRSIHi,
	}
}

// ── IDX tick (mirror of analysis.tickSize; the test pins it to RoundTick) ────

func tickOf(p float64) float64 {
	switch {
	case p < 200:
		return 1
	case p < 500:
		return 2
	case p < 2000:
		return 5
	case p < 5000:
		return 10
	default:
		return 25
	}
}

// stepTick moves one tick from p: dir > 0 up, dir < 0 down.
func stepTick(p float64, dir float64) float64 {
	if dir > 0 {
		return p + tickOf(p)
	}
	return p - tickOf(p-1e-6)
}

// ── flip oracle: the real analysis.Saran on series + one synthetic bar ───────

type flipOracle struct {
	prices []models.StockPrice
	cache  map[float64][4]bool
}

func newOracle(p []models.StockPrice) *flipOracle {
	return &flipOracle{prices: p, cache: map[float64][4]bool{}}
}

// at returns which Saran components pass when the next bar is O=H=L=C=c.
func (o *flipOracle) at(c float64) ([4]bool, bool) {
	if v, ok := o.cache[c]; ok {
		return v, true
	}
	n := len(o.prices)
	ext := append(o.prices[:n:n], models.StockPrice{Date: "next", Open: c, High: c, Low: c, Close: c})
	comps := analysis.Saran(ext).Components
	if len(comps) != 4 {
		return [4]bool{}, false
	}
	var v [4]bool
	for i, f := range comps {
		v[i] = f.Score == 100
	}
	o.cache[c] = v
	return v, true
}

// ── trigger search ───────────────────────────────────────────────────────────

// boundary scans outward from close (dir ±1) for the first price where f
// differs from cur and bisects to the flip edge (the flipped side of it).
func boundary(f func(float64) bool, cur bool, close, dir float64) (float64, bool) {
	step := close * detGridPct
	prev := close
	for i := 1; ; i++ {
		c := close + dir*float64(i)*step
		if c <= 0 || math.Abs(c-close) > close*detSearchPct {
			return 0, false
		}
		if f(c) != cur {
			lo, hi := prev, c // lo keeps cur, hi flipped
			for k := 0; k < 60; k++ {
				mid := (lo + hi) / 2
				if f(mid) != cur {
					hi = mid
				} else {
					lo = mid
				}
			}
			return hi, true
		}
		prev = c
	}
}

type trigger struct {
	price float64
	dir   string
}

// verifyTick turns a raw boundary b into the first IDX tick price on the
// flipped side, confirmed by the real Saran (flipped at the price, not flipped
// one tick closer to today's close). The oracle has the last word: if it
// disagrees with the float math by a tick (R2 rounding inside analysis), the
// price is walked up to 3 ticks until it agrees; no agreement => not ok.
func verifyTick(o *flipOracle, idx int, cur bool, b, dir, close float64) (float64, string) {
	tick := tickOf(b)
	var t float64
	if dir > 0 {
		t = math.Ceil(b/tick-1e-9) * tick
	} else {
		t = math.Floor(b/tick+1e-9) * tick
	}
	flipped := func(p float64) (bool, bool) {
		v, ok := o.at(p)
		return v[idx] != cur, ok
	}
	for s := 0; s < 3; s++ {
		if f, ok := flipped(t); ok && f {
			break
		}
		t = stepTick(t, dir)
	}
	for s := 0; s < 3; s++ {
		inner := stepTick(t, -dir)
		if inner <= 0 {
			break
		}
		if f, ok := flipped(inner); ok && f {
			t = inner
		} else {
			break
		}
	}
	inner := stepTick(t, -dir)
	fT, ok1 := flipped(t)
	fI, ok2 := flipped(inner)
	switch {
	case t <= 0 || math.Abs(t/close-1) > detSearchPct:
		return 0, "range"
	case inner <= 0 || !ok1 || !ok2 || !fT || fI || analysis.RoundTick(t) != t:
		return 0, "oracle"
	}
	return t, ""
}

// solveTrigger returns the nearest verified flip price for check idx.
func solveTrigger(st saranState, o *flipOracle, idx int, cur bool, close float64) (*trigger, string) {
	f := func(c float64) bool { return st.nextChecks(c)[idx] }
	if f(close) != cur {
		return nil, "Status sudah berubah walau besok tutup di harga yang sama; tidak ada harga pemicu yang bermakna."
	}
	type cand struct {
		b, dir float64
	}
	var cands []cand
	if b, ok := boundary(f, cur, close, +1); ok {
		cands = append(cands, cand{b, +1})
	}
	if b, ok := boundary(f, cur, close, -1); ok {
		cands = append(cands, cand{b, -1})
	}
	if len(cands) == 0 {
		return nil, "Tidak ada harga dalam ±50% yang membalik status ini."
	}
	if len(cands) == 2 && math.Abs(cands[1].b-close) < math.Abs(cands[0].b-close) {
		cands[0], cands[1] = cands[1], cands[0]
	}
	why := "Harga pemicu di luar ±50% dari harga tutup; tidak ditampilkan."
	for _, c := range cands {
		t, bad := verifyTick(o, idx, cur, c.b, c.dir, close)
		if bad == "oracle" {
			why = "Harga pemicu tidak terverifikasi oleh uji balik Saran; tidak ditampilkan."
		}
		if bad == "" {
			d := "up"
			if c.dir < 0 {
				d = "down"
			}
			return &trigger{t, d}, ""
		}
	}
	return nil, why
}

// ── assembly ─────────────────────────────────────────────────────────────────

func lastDetPt(p []analysis.Point) float64 {
	if len(p) == 0 {
		return 0
	}
	return p[len(p)-1].Value
}

// BuildDecisionDetail computes the display-only extras from FINAL bars.
func BuildDecisionDetail(prices []models.StockPrice) DecisionDetail {
	out := DecisionDetail{ChecksDetail: []CheckDetail{}, StatusDriver: StatusDriver{Kind: "none"}}
	out.ADTV20, out.ADTV20Bars = adtv20(prices)
	if len(prices) < 60 {
		return out
	}
	d := analysis.Saran(prices)
	if len(d.Components) != 4 {
		return out
	}
	st := replayState(prices)
	o := newOracle(prices)
	close := prices[len(prices)-1].Close
	ema10, ema20, ema50 := lastDetPt(analysis.EMA(prices, 10)), lastDetPt(analysis.EMA(prices, 20)), lastDetPt(analysis.EMA(prices, 50))
	atr, rsi := lastDetPt(analysis.ATR(prices, 14)), lastDetPt(analysis.RSI(prices, 14))
	ext := 0.0
	if atr > 0 {
		ext = (close - ema20) / atr
	}
	gapPct := func(fast, slow float64) float64 {
		if slow == 0 {
			return 0
		}
		return (fast - slow) / slow * 100
	}
	trendMargin := func(fast, slow float64) float64 {
		if fast == 0 {
			return 0
		}
		return math.Min(gapPct(fast, slow)-0.5, (close-fast)/fast*100)
	}

	vals := []map[string]float64{
		{"ema10": ema10, "ema20": ema20, "close": close, "gap_pct": gapPct(ema10, ema20)},
		{"ema20": ema20, "ema50": ema50, "close": close, "gap_pct": gapPct(ema20, ema50)},
		{"ext_atr": ext, "ema20": ema20, "atr": atr, "close": close},
		{"rsi": rsi},
	}
	margins := []float64{trendMargin(ema10, ema20), trendMargin(ema20, ema50),
		math.Min(ext, detExtMax-ext), math.Min(rsi-detRSILo, detRSIHi-rsi)}
	units := []string{"pct", "pct", "atr", "rsi"}

	failing := 0
	for i, comp := range d.Components {
		pass := comp.Score == 100
		if !pass {
			failing++
		}
		cd := CheckDetail{Name: comp.Name, Pass: pass, Values: vals[i], Margin: margins[i], MarginUnit: units[i]}
		cd.Assumption = assumeTrend
		if i >= 2 {
			cd.Assumption = assumeCandle
		}
		t, why := solveTrigger(st, o, i, pass, close)
		if t != nil {
			pct := (t.price/close - 1) * 100
			dir := t.dir
			cd.TriggerPrice, cd.TriggerDir, cd.TriggerPct, cd.Estimate = &t.price, &dir, &pct, true
		} else {
			cd.Assumption += " " + why
		}
		out.ChecksDetail = append(out.ChecksDetail, cd)
	}

	out.StatusDriver = statusDriver(out.ChecksDetail, o, failing)
	return out
}

// statusDriver: which single check, if any, is the one thing between today's
// status and its flip. Several failing checks => no claim.
func statusDriver(checks []CheckDetail, o *flipOracle, failing int) StatusDriver {
	sd := StatusDriver{Kind: "none", Failing: failing}
	switch {
	case failing >= 2:
		sd.Kind = "multiple_failing"
	case failing == 0: // BUY: the passing check closest to flipping
		best := -1
		for i, c := range checks {
			if c.TriggerPct == nil {
				continue
			}
			if best < 0 || math.Abs(*c.TriggerPct) < math.Abs(*checks[best].TriggerPct) {
				best = i
			}
		}
		if best >= 0 {
			sd.Kind, sd.Index = "single", &best
		}
	default: // exactly one failing
		for i, c := range checks {
			if c.Pass || c.TriggerPrice == nil {
				continue
			}
			// Closing at its trigger must not break another check: all four pass there.
			if v, ok := o.at(*c.TriggerPrice); ok && v == [4]bool{true, true, true, true} {
				idx := i
				sd.Kind, sd.Index = "single", &idx
			}
		}
	}
	return sd
}
