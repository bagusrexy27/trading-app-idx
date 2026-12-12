package handlers

import (
	"math/rand/v2"
	"path/filepath"
	"sort"
	"strings"

	"stock-api/analysis"
	"stock-api/models"
)

// Uji B / B′ (pre-registered, locked): the Tren naik plan with a fixed % exit
// (stop -5%, target +10% of the freeze close) scored on Saran freezes from
// ujiBStart on. Uji B is informational; Uji B′ decides whether the app adopts it (K-25).

var ujiBStart = "2026-12-31" // first freeze file date that belongs to Uji B/B′ (tests override)

const (
	ujiBMaxCohorts = 12
	ujiBMinN       = 30
	ujiBResamples  = 5000
	ujiBSeed       = 20261231
	ujiBDraws      = 1000
	ujiG6Note      = "belum bisa dinilai — sanity check R1–R7 belum dibangun (K-28)"
)

type ujiTrade struct {
	r, rA            float64 // exit-B result; Uji A result
	hasA             bool
	held, exit       int
	entryDate, exitD string
}

type ujiCohort struct {
	date, regime string
	buys, open   int
	trades       []ujiTrade // finished BUY trades, exit-B
	all          []float64  // exit-B results of every finished row (any signal)
}

func ujiCohorts(notes *[]string) []ujiCohort {
	cache := map[string][]models.StockPrice{}
	seen := map[string]bool{}
	var out []ujiCohort
	for _, d := range datedFiles(frozenDir, "") {
		if d < ujiBStart {
			continue
		}
		var fz saranFrozen
		if readJSON(filepath.Join(frozenDir, d+".json"), &fz) != nil || len(fz.Criteria) == 0 || !strings.HasPrefix(fz.Criteria[0], "S1") {
			continue
		}
		bar := fz.Cutoff
		if bar == "" {
			bar = d
		}
		c := ujiCohort{date: d, regime: fz.Regime}
		for _, r := range fz.Rows {
			p, ok := cache[r.Symbol]
			if !ok {
				p = loadPx(r.Symbol)
				cache[r.Symbol] = p
			}
			i := sort.Search(len(p), func(i int) bool { return p[i].Date > bar }) - 1
			if i < 0 || p[i].Date != bar || p[i].Close != r.Close {
				if m := "data berubah sejak freeze: " + r.Symbol; !seen[m] {
					seen[m] = true
					*notes = append(*notes, m)
				}
				continue
			}
			buy := r.Signal == "BUY"
			if buy {
				c.buys++
			}
			res, v, exit, fin := analysis.PlanOutcomeExit(p, i, r.Close*0.95, r.Close*1.10)
			if fin && res != "" {
				c.all = append(c.all, v)
				if buy {
					tr := ujiTrade{r: v, held: exit - i, exit: exit, entryDate: p[i+1].Date, exitD: p[exit].Date}
					if ra, va, okA := analysis.PlanOutcome(p, i, r.Stop, r.Target); okA && ra != "" {
						tr.rA, tr.hasA = va, true
					}
					c.trades = append(c.trades, tr)
				}
			} else if res == "OPEN" && buy {
				c.open++
			}
		}
		sort.SliceStable(c.trades, func(a, b int) bool { return c.trades[a].exit < c.trades[b].exit })
		out = append(out, c)
	}
	return out
}

// ujiCI: 90% block-bootstrap range of the pooled mean, block = cohort. Needs >= 2 cohorts.
func ujiCI(series [][]float64) (lo, hi float64, ok bool) {
	if len(series) < 2 {
		return
	}
	lo, hi, _, _, ok = blockBootstrapCI(series, series, ujiBResamples, ujiBSeed)
	return
}

func ujiFlatten(x [][]float64) []float64 {
	var o []float64
	for _, s := range x {
		o = append(o, s...)
	}
	return o
}

func ujiCIPair(series [][]float64) any {
	if lo, hi, ok := ujiCI(series); ok {
		return []float64{r2(lo), r2(hi)}
	}
	return nil
}

// ujiBaselineA: IHSG total return over each finished trade's own window, averaged.
func ujiBaselineA(cs []ujiCohort, jk []models.StockPrice) (float64, bool) {
	op, cl := map[string]float64{}, map[string]float64{}
	for _, b := range jk {
		op[b.Date], cl[b.Date] = b.Open, b.Close
	}
	var v []float64
	for _, c := range cs {
		for _, t := range c.trades {
			o, e := op[t.entryDate], cl[t.exitD]
			if o <= 0 || e <= 0 {
				continue
			}
			v = append(v, (e/o-1)*100+2.5*float64(t.held)/250)
		}
	}
	if len(v) == 0 {
		return 0, false
	}
	return avg(v), true
}

// ujiBaselineB: random entry. Per cohort draw n_k of its rows (without
// replacement), pool, mean; repeat; p90. Fixed seed -> deterministic.
func ujiBaselineB(cs []ujiCohort) (float64, bool) {
	rng := rand.New(rand.NewPCG(ujiBSeed, 1))
	var means []float64
	total := 0
	for _, c := range cs {
		total += len(c.trades)
	}
	if total == 0 {
		return 0, false
	}
	for n := 0; n < ujiBDraws; n++ {
		var pool []float64
		for _, c := range cs {
			k := min(len(c.trades), len(c.all))
			for _, j := range rng.Perm(len(c.all))[:k] {
				pool = append(pool, c.all[j])
			}
		}
		means = append(means, avg(pool))
	}
	sort.Float64s(means)
	return means[int(0.9*float64(len(means)-1)+0.5)], true
}

// ujiG2: "met" | "gagal" | "pending" for the pooled mean + block CI.
func ujiG2(series [][]float64) string {
	all := ujiFlatten(series)
	if len(all) == 0 {
		return "pending"
	}
	if avg(all) <= 0 {
		if len(all) >= ujiBMinN {
			return "gagal"
		}
		return "pending"
	}
	if lo, _, ok := ujiCI(series); ok && lo > 0 {
		return "met"
	}
	return "pending"
}

func ujiOK(s string) any {
	switch s {
	case "met":
		return true
	case "gagal":
		return false
	}
	return nil
}

// ujiDecide judges the completed cohorts only (nCoh of them). A cohort with an
// open trade never counts (Lampiran A #3: unfinished trades are neither counted
// nor force-closed); with monthly freezes and a 20-bar horizon one cohort is
// almost always open, so open trades must not block the verdict. open > 0 only
// turns "diperpanjang" into "berjalan".
func ujiDecide(nCoh, open, n int, g2 string, g5fail bool, g3 any, g3reason string) (status, reason string) {
	if g5fail {
		return "gagal", "G5: lebih dari 1 kohort dengan rata-rata < -1%"
	}
	if g2 == "gagal" {
		return "gagal", "G2: rata-rata ≤ 0 dengan N ≥ 30"
	}
	if n < ujiBMinN || g2 != "met" || g3 == nil {
		if nCoh >= ujiBMaxCohorts {
			return "gagal", "tidak terbukti (batas 12 kohort)"
		}
		if open > 0 {
			return "berjalan", ""
		}
		return "diperpanjang", ""
	}
	if g3 == false {
		return "gagal", g3reason
	}
	return "lulus", ""
}

// ujiBStatus scores Uji B and Uji B′ in one pass over the cohorts.
func ujiBStatus(jk []models.StockPrice) (rStatus, rStatus) {
	b := rStatus{"id": "uji_b", "name": "Uji B — Tren naik (exit %)", "role": "informasi — tidak mengubah app (K-25)",
		"rule": "Sinyal Tren naik dari freeze Saran (≥ " + ujiBStart + "); stop −5% dan target +10% dari close freeze, entry open besok, timeout 20 bar, biaya 0,4%. Hanya trade selesai yang dihitung. Informasi saja."}
	bp := rStatus{"id": "uji_b_prime", "name": "Uji B′ — Tren naik (exit %, vs pasar)", "role": "menentukan exit +10%/−5% di app (K-25)",
		"rule": "Kohort, sinyal dan exit sama dengan Uji B; hasil tiap trade dikurangi rata-rata exit yang sama pada semua saham likuid kohortnya (pasar). LULUS = N ≥ 30, CI 90% selisih > 0, rata-rata hasil > 0; maks 12 kohort."}
	notes := []string{}
	all := ujiCohorts(&notes)
	for _, t := range []rStatus{b, bp} {
		t["cohorts"], t["interim"], t["gates"], t["verdict"] = []rStatus{}, nil, rStatus{}, nil
		t["verdict_est"] = "N ≥ 30 trade selesai; maks 12 kohort"
	}
	if len(all) == 0 {
		b["notes"], bp["notes"] = notes, notes
		b["status"], bp["status"] = "belum mulai", "belum mulai"
		return b, bp
	}

	// Every statistic and gate uses completed cohorts only (see ujiDecide).
	var cs []ujiCohort
	cohorts := []rStatus{}
	open := 0
	for _, c := range all {
		if c.open > 0 {
			open += c.open
			cohorts = append(cohorts, rStatus{"date": c.date, "buys": c.buys, "finished": len(c.trades), "open": c.open,
				"counted": false, "note": "berjalan — belum dihitung sampai semua trade selesai"})
			continue
		}
		cs = append(cs, c)
	}

	type grp struct{ r, e []float64 }
	reg := map[string]*grp{}
	var rs, es, ds [][]float64
	n, dn, streak, run, lossCohorts := 0, 0, 0, 0, 0
	for _, c := range cs {
		mkt := avg(c.all)
		var r, e, d []float64
		for _, t := range c.trades {
			r, e = append(r, t.r), append(e, t.r-mkt)
			if t.hasA {
				d = append(d, t.r-t.rA)
			}
			if t.r < 0 {
				if run++; run > streak {
					streak = run
				}
			} else {
				run = 0
			}
			g := reg[c.regime]
			if g == nil {
				g = &grp{}
				reg[c.regime] = g
			}
			g.r, g.e = append(g.r, t.r), append(g.e, t.r-mkt)
		}
		if len(r) > 0 && avg(r) < -1 {
			lossCohorts++
		}
		rs, es, ds = append(rs, r), append(es, e), append(ds, d)
		n += len(r)
		dn += len(d)
		cohorts = append(cohorts, rStatus{"date": c.date, "buys": c.buys, "finished": len(r), "open": 0, "counted": true, "avg_pnl_pct": r2(avg(r))})
	}
	sort.SliceStable(cohorts, func(i, j int) bool { return cohorts[i]["date"].(string) < cohorts[j]["date"].(string) })
	meanR, meanE := avg(ujiFlatten(rs)), avg(ujiFlatten(es))
	byReg := func(pick func(*grp) []float64) rStatus {
		o := rStatus{}
		for k, g := range reg {
			o[k] = rStatus{"n": len(pick(g)), "avg_pct": r2(avg(pick(g)))}
		}
		return o
	}
	baseA, okA := ujiBaselineA(cs, jk)
	baseB, okB := ujiBaselineB(cs)
	var bA, bB any
	if okA {
		bA = r2(baseA)
	}
	if okB {
		bB = r2(baseB)
	}
	nC := len(cs)
	g1 := func() rStatus {
		if n >= ujiBMinN {
			return rStatus{"ok": true, "value": n, "note": "N ≥ 30 trade selesai"}
		}
		return rStatus{"ok": nil, "value": n, "note": "belum cukup (N < 30) — diperpanjang per kohort"}
	}
	g2note := func(s string) string {
		switch s {
		case "met":
			return "batas bawah CI 90% > 0"
		case "gagal":
			return "rata-rata ≤ 0 dengan N ≥ 30"
		}
		if nC < 2 {
			return "CI 90% muncul mulai 2 kohort"
		}
		return "belum terbukti (batas bawah CI 90% ≤ 0)"
	}

	// Uji B
	s2 := ujiG2(rs)
	var g3 any
	g3note := "pembanding belum bisa dihitung"
	if okA && okB {
		g3 = meanR > baseA && meanR > baseB
		g3note = "rata-rata hasil > pembanding A (IHSG + 2,5%/th kas) dan > p90 pembanding B (entry acak)"
	}
	g5fail := lossCohorts > 1
	st, why := ujiDecide(nC, open, n, s2, g5fail, g3, "G3: tidak melampaui pembanding A dan p90 pembanding B")
	b["interim"] = rStatus{"label": interimLabel, "n": n, "avg_pnl_pct": r2(meanR), "ci90": ujiCIPair(rs),
		"paired": rStatus{"n": dn, "avg_diff_vs_uji_a": r2(avg(ujiFlatten(ds))), "ci90": ujiCIPair(ds)},
		"baseline_a_pct": bA, "baseline_b_p90_pct": bB, "longest_losing_streak": streak,
		"by_regime": byReg(func(g *grp) []float64 { return g.r })}
	b["gates"] = rStatus{"g1": g1(),
		"g2": rStatus{"ok": ujiOK(s2), "value": r2(meanR), "note": g2note(s2)},
		"g3": rStatus{"ok": g3, "value": rStatus{"avg": r2(meanR), "baseline_a": bA, "baseline_b_p90": bB}, "note": g3note},
		"g4": rStatus{"ok": nil, "value": streak, "note": "hanya tampilan — MDD jadi gerbang setelah simulasi portofolio ada"},
		"g5": rStatus{"ok": !g5fail, "value": lossCohorts, "note": "maks 1 kohort dengan rata-rata < -1%"},
		"g6": rStatus{"ok": nil, "note": ujiG6Note}}
	b["cohorts"], b["status"] = cohorts, st
	b["notes"] = append(append([]string{}, notes...), "informasi saja — tidak mengubah app (K-25)", "G6: "+ujiG6Note)
	if st == "lulus" || st == "gagal" {
		b["verdict"] = rStatus{"status": st, "alasan": why, "n": n, "avg_pnl_pct": r2(meanR), "catatan": "G6 " + ujiG6Note}
	}

	// Uji B′
	p2 := ujiG2(es)
	g3p := meanR > 0
	stp, whyp := ujiDecide(nC, open, n, p2, false, g3p, "G3′: rata-rata hasil exit % ≤ 0")
	bp["interim"] = rStatus{"label": interimLabel, "n": n, "avg_pnl_pct": r2(meanR), "avg_e_pct": r2(meanE), "ci90_e": ujiCIPair(es),
		"by_regime": byReg(func(g *grp) []float64 { return g.e }), "by_regime_label": "deskriptif"}
	bp["gates"] = rStatus{"g1": g1(),
		"g2": rStatus{"ok": ujiOK(p2), "value": r2(meanE), "note": g2note(p2)},
		"g3": rStatus{"ok": g3p, "value": r2(meanR), "note": "rata-rata hasil exit % > 0 (titik)"}}
	bp["cohorts"], bp["status"], bp["notes"] = cohorts, stp, notes
	if stp == "lulus" || stp == "gagal" {
		bp["verdict"] = rStatus{"status": stp, "alasan": whyp, "n": n, "avg_e_pct": r2(meanE), "avg_pnl_pct": r2(meanR)}
	}
	return b, bp
}
