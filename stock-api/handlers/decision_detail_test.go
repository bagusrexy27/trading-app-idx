package handlers

import (
	"fmt"
	"math"
	"math/rand"
	"testing"
	"time"

	"stock-api/analysis"
	"stock-api/models"
)

// synthSeries: regime-switching random walk with realistic OHLC, tick-rounded.
func synthSeries(seed int64, n int) []models.StockPrice {
	r := rand.New(rand.NewSource(seed))
	drifts := []float64{0.008, -0.008, 0.0, 0.004, -0.004}
	p := 400 + r.Float64()*4000
	start := time.Date(2022, 1, 3, 0, 0, 0, 0, time.UTC)
	out := make([]models.StockPrice, 0, n)
	drift := 0.0
	for i := 0; i < n; i++ {
		if i%35 == 0 {
			drift = drifts[r.Intn(len(drifts))]
		}
		open := p
		cl := analysis.RoundTick(math.Max(60, p*(1+drift+r.NormFloat64()*0.015)))
		hi := analysis.RoundTick(math.Max(open, cl) * (1 + r.Float64()*0.01))
		lo := analysis.RoundTick(math.Min(open, cl) * (1 - r.Float64()*0.01))
		out = append(out, models.StockPrice{
			Date: start.AddDate(0, 0, i).Format("2006-01-02"),
			Open: open, High: hi, Low: lo, Close: cl,
			Volume: int64(1e5 + r.Float64()*9e5),
		})
		p = cl
	}
	return out
}

// passAfter runs the REAL Saran on prices + a next bar O=H=L=C=c.
func passAfter(p []models.StockPrice, c float64) [4]bool {
	n := len(p)
	ext := append(p[:n:n], models.StockPrice{Date: "next", Open: c, High: c, Low: c, Close: c})
	var v [4]bool
	for i, f := range analysis.Saran(ext).Components {
		v[i] = f.Score == 100
	}
	return v
}

// checkTriggers asserts the key property for every non-null trigger of the
// series and returns coverage keys "idx|cur|dir".
func checkTriggers(t *testing.T, p []models.StockPrice, nearest bool) (keys []string, nulls int) {
	t.Helper()
	det := BuildDecisionDetail(p)
	if len(det.ChecksDetail) != 4 {
		t.Fatalf("want 4 checks, got %d", len(det.ChecksDetail))
	}
	close := p[len(p)-1].Close
	today := analysis.Saran(p).Components
	for i, c := range det.ChecksDetail {
		if c.Pass != (today[i].Score == 100) || c.Name != today[i].Name {
			t.Fatalf("check %d mismatch with Saran: %+v vs %+v", i, c, today[i])
		}
		if c.TriggerPrice == nil {
			nulls++
			if c.TriggerDir != nil || c.TriggerPct != nil || c.Estimate {
				t.Fatalf("null trigger with dir/pct/estimate set: %+v", c)
			}
			continue
		}
		tp, dir := *c.TriggerPrice, *c.TriggerDir
		if !c.Estimate {
			t.Fatalf("non-null trigger without estimate=true")
		}
		d := 1.0
		if dir == "down" {
			d = -1
		}
		if analysis.RoundTick(tp) != tp {
			t.Fatalf("check %d trigger %v not on tick", i, tp)
		}
		if (tp > close) != (d > 0) {
			t.Fatalf("check %d dir %s but trigger %v vs close %v", i, dir, tp, close)
		}
		if math.Abs(*c.TriggerPct-(tp/close-1)*100) > 1e-9 {
			t.Fatalf("trigger_pct wrong")
		}
		inner := stepTick(tp, -d) // one tick closer to today's close
		outer := stepTick(tp, d)  // one tick further
		if passAfter(p, tp)[i] == c.Pass {
			t.Fatalf("check %d (pass=%v) did not flip at trigger %v (%s)", i, c.Pass, tp, dir)
		}
		if passAfter(p, inner)[i] != c.Pass {
			t.Fatalf("check %d (pass=%v) already flipped one tick before trigger: %v", i, c.Pass, inner)
		}
		_ = outer
		if nearest { // no flip on any tick strictly between close and the trigger
			for q := stepTick(close, d); q != tp && (q-tp)*d < 0; q = stepTick(q, d) {
				if passAfter(p, q)[i] != c.Pass {
					t.Fatalf("check %d flips at %v, before reported trigger %v", i, q, tp)
				}
			}
		}
		keys = append(keys, fmt.Sprintf("%d|%v|%s", i, c.Pass, dir))
	}
	return keys, nulls
}

func TestTriggersFlipWithRealSaran(t *testing.T) {
	cov := map[string]int{}
	cases, nulls, nearestChecked := 0, 0, 0
	for seed := int64(1); seed <= 14; seed++ {
		full := synthSeries(seed, 420)
		for end := 80; end <= len(full); end += 4 {
			p := full[:end]
			nearest := cases%5 == 0 && nearestChecked < 60
			keys, nn := checkTriggers(t, p, nearest)
			if nearest {
				nearestChecked++
			}
			nulls += nn
			for _, k := range keys {
				cov[k]++
			}
			cases++
		}
	}
	t.Logf("cases=%d null triggers=%d coverage=%v", cases, nulls, cov)
	need := []string{
		"2|true|up", "2|true|down", "2|false|up", "2|false|down", // ext: both edges, both directions
		"3|true|up", "3|true|down", "3|false|up", "3|false|down", // RSI
		"0|true|down", "0|false|up", "1|true|down", "1|false|up", // trends
	}
	for _, k := range need {
		if cov[k] == 0 {
			t.Errorf("no synthetic case covered %s", k)
		}
	}
}

func TestReplayedRSIMatchesAnalysis(t *testing.T) {
	for seed := int64(1); seed <= 5; seed++ {
		p := synthSeries(seed, 300)
		for _, end := range []int{20, 60, 150, 300} {
			q := p[:end]
			_, _, raw := rawRSIState(q, 14)
			want := analysis.RSI(q, 14)
			got := want[len(want)-1].Value
			if analysis.R2(raw) != got {
				t.Fatalf("seed %d end %d: replayed RSI %v (raw %v) != analysis.RSI %v", seed, end, analysis.R2(raw), raw, got)
			}
		}
	}
}

func TestReplayedStateMatchesAnalysis(t *testing.T) {
	p := synthSeries(3, 300)
	st := replayState(p)
	last := func(pts []analysis.Point) float64 { return pts[len(pts)-1].Value }
	for name, pair := range map[string][2]float64{
		"ema10": {st.ema10, last(analysis.EMA(p, 10))},
		"ema20": {st.ema20, last(analysis.EMA(p, 20))},
		"ema50": {st.ema50, last(analysis.EMA(p, 50))},
		"atr":   {st.atr, last(analysis.ATR(p, 14))},
	} {
		if analysis.R2(pair[0]) != pair[1] {
			t.Errorf("%s replay %v != analysis %v", name, pair[0], pair[1])
		}
	}
}

func TestTickMirror(t *testing.T) {
	for p := 50.0; p < 20000; p += 7.3 {
		if analysis.RoundTick(p) != math.Round(p/tickOf(p))*tickOf(p) {
			t.Fatalf("tick mirror differs at %v", p)
		}
	}
}

func TestADTV20(t *testing.T) {
	var p []models.StockPrice
	for i := 0; i < 25; i++ {
		p = append(p, models.StockPrice{Close: float64(100 + i), Volume: int64(10 * (i + 1))})
	}
	got, n := adtv20(p)
	want := 0.0
	for _, b := range p[5:] {
		want += b.Close * float64(b.Volume)
	}
	want /= 20
	if n != 20 || math.Abs(got-want) > 1e-6 {
		t.Fatalf("adtv20 = %v (%d), want %v (20)", got, n, want)
	}
	got, n = adtv20(p[:3])
	if n != 3 || math.Abs(got-(100*10+101*20+102*30)/3.0) > 1e-9 {
		t.Fatalf("short history adtv20 = %v (%d)", got, n)
	}
	if g, n := adtv20(nil); g != 0 || n != 0 {
		t.Fatal("empty adtv20")
	}
}

func TestFreshness(t *testing.T) {
	wibT := func(s string) time.Time {
		x, _ := time.ParseInLocation("2006-01-02 15:04", s, wib)
		return x
	}
	bars := []models.StockPrice{{Date: "2026-12-10"}, {Date: "2026-12-11"}}
	sessions := []string{"2026-12-09", "2026-12-10", "2026-12-11"}
	f := freshnessOf(bars, "2026-12-11", sessions, wibT("2026-12-12 10:00"))
	if f.AsOf != "2026-12-11" || !f.Final || f.Stale || !f.StaleChecked || f.LastBar != "2026-12-11" {
		t.Fatalf("fresh: %+v", f)
	}
	f = freshnessOf(bars[:1], "2026-12-10", sessions, wibT("2026-12-12 10:00"))
	if !f.Stale || f.AsOf != "2026-12-10" {
		t.Fatalf("stale: %+v", f)
	}
	// session 12-11 not yet closed at 15:00 => 12-10 is the last closed session
	f = freshnessOf(bars[:1], "2026-12-10", sessions, wibT("2026-12-11 15:00"))
	if f.Stale {
		t.Fatalf("before close should not be stale: %+v", f)
	}
	f = freshnessOf(bars, "2026-12-11", nil, wibT("2026-12-12 10:00"))
	if f.Stale || f.StaleChecked {
		t.Fatalf("no ^JKSE: %+v", f)
	}
}

// ── status_driver ────────────────────────────────────────────────────────────

func TestStatusDriverCases(t *testing.T) {
	got := map[string]int{}
	var examples = map[string]string{}
	for seed := int64(1); seed <= 40; seed++ {
		full := synthSeries(seed, 420)
		for end := 80; end <= len(full); end += 2 {
			p := full[:end]
			det := BuildDecisionDetail(p)
			sd := det.StatusDriver
			fail := 0
			for _, c := range det.ChecksDetail {
				if !c.Pass {
					fail++
				}
			}
			if sd.Failing != fail {
				t.Fatalf("failing %d != %d", sd.Failing, fail)
			}
			sig := analysis.Saran(p).Signal
			switch {
			case fail == 0:
				if sig != "BUY" {
					t.Fatalf("all pass but %s", sig)
				}
				if sd.Kind == "single" {
					best := -1.0
					for _, c := range det.ChecksDetail {
						if c.TriggerPct != nil && (best < 0 || math.Abs(*c.TriggerPct) < best) {
							best = math.Abs(*c.TriggerPct)
						}
					}
					if sd.Index == nil || math.Abs(*det.ChecksDetail[*sd.Index].TriggerPct) != best {
						t.Fatalf("BUY driver not the nearest trigger: %+v", sd)
					}
					got["BUY single"]++
				} else {
					got["BUY "+sd.Kind]++
				}
			case fail == 1:
				var fc int
				for i, c := range det.ChecksDetail {
					if !c.Pass {
						fc = i
					}
				}
				c := det.ChecksDetail[fc]
				if sd.Kind == "single" {
					if sd.Index == nil || *sd.Index != fc {
						t.Fatalf("driver index %+v want %d", sd, fc)
					}
					// the real Saran at that close must be BUY
					n := len(p)
					ext := append(p[:n:n], models.StockPrice{Date: "n", Open: *c.TriggerPrice, High: *c.TriggerPrice, Low: *c.TriggerPrice, Close: *c.TriggerPrice})
					if analysis.Saran(ext).Signal != "BUY" {
						t.Fatalf("single driver but Saran at trigger is not BUY")
					}
					got["WAIT 1 failing valid"]++
				} else {
					if sd.Kind != "none" || sd.Index != nil {
						t.Fatalf("1 failing, non-single: %+v", sd)
					}
					if c.TriggerPrice != nil {
						n := len(p)
						tp := *c.TriggerPrice
						ext := append(p[:n:n], models.StockPrice{Date: "n", Open: tp, High: tp, Low: tp, Close: tp})
						if analysis.Saran(ext).Signal == "BUY" {
							t.Fatalf("kind none although trigger yields BUY")
						}
						got["WAIT 1 failing breaks other"]++
						examples["breaks"] = fmt.Sprintf("seed %d end %d", seed, end)
					} else {
						got["WAIT 1 failing null trigger"]++
					}
				}
			default:
				if sd.Kind != "multiple_failing" || sd.Index != nil {
					t.Fatalf(">=2 failing: %+v", sd)
				}
				got["multiple_failing"]++
			}
		}
	}
	t.Logf("status_driver coverage: %v %v", got, examples)
	for _, k := range []string{"BUY single", "WAIT 1 failing valid", "WAIT 1 failing breaks other", "multiple_failing"} {
		if got[k] == 0 {
			t.Errorf("no synthetic case for %q", k)
		}
	}
}

func TestShortHistory(t *testing.T) {
	d := BuildDecisionDetail(synthSeries(1, 30))
	if len(d.ChecksDetail) != 0 || d.StatusDriver.Kind != "none" || d.ADTV20Bars != 20 {
		t.Fatalf("%+v", d)
	}
}
