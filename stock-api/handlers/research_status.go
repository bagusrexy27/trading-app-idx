package handlers

import (
	"encoding/json"
	"math"
	"math/rand/v2"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"

	"stock-api/analysis"
	"stock-api/models"
	"stock-api/storage"
)

// Evidence dirs behind GET /api/research/status. Every number is recomputed
// from these files + stored prices; nothing is written by hand.
var (
	frozenDir        = storage.EnvOr("FROZEN_DIR", filepath.Join("research", "frozen"))
	forwardDir       = storage.EnvOr("FORWARD_DIR", filepath.Join("research", "forward"))
	portoValidateDir = storage.EnvOr("PORTOFOLIO_VALIDATE_DIR", filepath.Join("research", "portofolio", "validate"))
	researchJKSE     = jkseBars // swapped in tests (no network)
)

const saranMaxFreezes = 12 // K-26: Uji A cap

const interimLabel = "sementara — belum vonis"

var (
	saranSchedule = []string{"2026-11-30", "2026-12-31", "2027-01-30"}
	dateRe        = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)
)

type rStatus map[string]any

// datedFiles returns the dates of dir/<prefix>YYYY-MM-DD.json, sorted.
func datedFiles(dir, prefix string) []string {
	files, _ := filepath.Glob(filepath.Join(dir, prefix+"*.json"))
	var out []string
	for _, f := range files {
		d := strings.TrimSuffix(strings.TrimPrefix(filepath.Base(f), prefix), ".json")
		if dateRe.MatchString(d) {
			out = append(out, d)
		}
	}
	sort.Strings(out)
	return out
}

func readJSON(path string, v any) error {
	b, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	return json.Unmarshal(b, v)
}

func loadPx(sym string) []models.StockPrice {
	d, err := storage.Load(sym)
	if err != nil || d == nil {
		return nil
	}
	return d.Prices
}

func notIn(planned, have []string) []string {
	set := map[string]bool{}
	for _, h := range have {
		set[h] = true
	}
	out := []string{}
	for _, p := range planned {
		if !set[p] {
			out = append(out, p)
		}
	}
	return out
}

func r2(x float64) float64 { return math.Round(x*100) / 100 }

func avg(x []float64) float64 {
	if len(x) == 0 {
		return 0
	}
	s := 0.0
	for _, v := range x {
		s += v
	}
	return s / float64(len(x))
}

// ---- 1. Saran blind test ----

type frozenRow struct {
	Symbol     string  `json:"symbol"`
	Close      float64 `json:"close"`
	Signal     string  `json:"signal"`
	Stop       float64 `json:"stop"`
	Target     float64 `json:"target"`
	BaseStop   float64 `json:"base_stop"`
	BaseTarget float64 `json:"base_target"`
}

type saranFrozen struct {
	Cutoff   string      `json:"cutoff"`
	Regime   string      `json:"regime"` // "up" | "down" (IHSG vs MA50 at freeze)
	Rows     []frozenRow `json:"rows"`
	Criteria []string    `json:"criteria"`
}

// blockBootstrapCI resamples whole cohorts (blocks) with replacement, pools the
// chosen cohorts' trades and returns the 5th/95th percentile of mean(buy) and
// mean(buy)-mean(base). Resamples without any buy trade are skipped; ok=false
// when none remain. Deterministic for a given seed. buy[i] and base[i] belong
// to cohort i (equal length).
func blockBootstrapCI(buy, base [][]float64, resamples int, seed uint64) (avgLo, avgHi, diffLo, diffHi float64, ok bool) {
	k := len(buy)
	if k == 0 || len(base) != k {
		return
	}
	rng := rand.New(rand.NewPCG(seed, 0))
	var avgs, diffs []float64
	for n := 0; n < resamples; n++ {
		var b, c []float64
		for j := 0; j < k; j++ {
			i := rng.IntN(k)
			b = append(b, buy[i]...)
			c = append(c, base[i]...)
		}
		if len(b) == 0 {
			continue
		}
		avgs = append(avgs, avg(b))
		diffs = append(diffs, avg(b)-avg(c))
	}
	if len(avgs) == 0 {
		return
	}
	sort.Float64s(avgs)
	sort.Float64s(diffs)
	q := func(s []float64, p float64) float64 { return s[int(p*float64(len(s)-1)+0.5)] }
	return q(avgs, 0.05), q(avgs, 0.95), q(diffs, 0.05), q(diffs, 0.95), true
}

// saranDescriptive is the pre-registered descriptive block (DECISIONS 2026-12-09):
// never feeds status/verdict.
func saranDescriptive(regimes []string, cohortBuy, cohortBase [][]float64) rStatus {
	d := rStatus{"label": "deskriptif — tidak mengubah vonis S1–S3"}
	byRegime := rStatus{}
	for _, reg := range []string{"up", "down"} {
		var b, c []float64
		seen := false
		for i, r := range regimes {
			if r == reg {
				seen = true
				b = append(b, cohortBuy[i]...)
				c = append(c, cohortBase[i]...)
			}
		}
		if seen {
			byRegime[reg] = rStatus{"n_buy": len(b), "avg_pnl_pct": r2(avg(b)), "n_base": len(c), "base_avg_pnl_pct": r2(avg(c))}
		}
	}
	d["by_regime"] = byRegime
	// One cohort = one block: no spread to resample, the "range" would collapse
	// to a point and read as certainty.
	if len(cohortBuy) < 2 {
		d["note"] = "rentang 90% muncul mulai 2 kohort"
	} else if aLo, aHi, dLo, dHi, ok := blockBootstrapCI(cohortBuy, cohortBase, 5000, 20261209); ok {
		d["ci90"] = rStatus{"avg_pnl_pct": []float64{r2(aLo), r2(aHi)}, "diff_vs_base_pct": []float64{r2(dLo), r2(dHi)},
			"cohorts": len(cohortBuy), "resamples": 5000, "method": "block bootstrap, blok = kohort freeze"}
		if len(cohortBuy) < 5 {
			d["note"] = "CI dari " + strconv.Itoa(len(cohortBuy)) + " kohort — sangat kasar"
		}
	}
	return d
}

func saranStatus(jk []models.StockPrice) rStatus {
	t := rStatus{"id": "saran", "name": "Uji buta Saran (Tren naik)",
		"rule":     "Tiap akhir bulan verdict Saran dibekukan; rencana Tren naik (entry open besok, stop -1,5 ATR, target +3 ATR, timeout 20 bar, biaya 0,4%) dinilai terhadap rencana yang sama pada semua saham likuid (entry acak).",
		"criteria": []string{}, "interim": nil, "verdict": nil, "verdict_est": "±akhir Feb 2027"}
	notes := []string{}
	var dates []string
	for _, d := range datedFiles(frozenDir, "") {
		var fz saranFrozen
		if readJSON(filepath.Join(frozenDir, d+".json"), &fz) == nil && len(fz.Criteria) > 0 && strings.HasPrefix(fz.Criteria[0], "S1") {
			dates = append(dates, d)
			t["criteria"] = fz.Criteria
		}
	}
	planned := notIn(saranSchedule, dates)
	t["planned"] = planned
	freezes := []rStatus{}
	var pnl, base []float64
	var regimes []string
	var cohortBuy, cohortBase [][]float64
	buysTotal, open, allDone := 0, 0, len(dates) > 0
	for _, d := range dates {
		var fz saranFrozen
		readJSON(filepath.Join(frozenDir, d+".json"), &fz)
		// The file is named by the calendar -cutoff; its rows are from the last
		// trading day <= cutoff (fz.Cutoff), e.g. 2027-01-30.json holds 29 Jan bars.
		bar := fz.Cutoff
		if bar == "" {
			bar = d
		}
		var cBuy, cBase []float64
		buys, fOpen := 0, 0
		for _, r := range fz.Rows {
			p := loadPx(r.Symbol)
			i := sort.Search(len(p), func(i int) bool { return p[i].Date > bar }) - 1
			if i < 0 || p[i].Date != bar || p[i].Close != r.Close {
				notes = append(notes, "data berubah sejak freeze: "+r.Symbol)
				continue
			}
			if r.BaseStop > 0 {
				if res, v, ok := analysis.PlanOutcome(p, i, r.BaseStop, r.BaseTarget); ok && res != "" {
					base = append(base, v)
					cBase = append(cBase, v)
				}
			}
			if r.Signal != "BUY" {
				continue
			}
			buys++
			res, v, ok := analysis.PlanOutcome(p, i, r.Stop, r.Target)
			if ok && res != "" {
				pnl = append(pnl, v)
				cBuy = append(cBuy, v)
			} else if res == "OPEN" {
				fOpen++
			}
		}
		regimes = append(regimes, fz.Regime)
		cohortBuy = append(cohortBuy, cBuy)
		cohortBase = append(cohortBase, cBase)
		open += fOpen
		buysTotal += buys
		allDone = allDone && fOpen == 0
		elapsed := 0
		for _, b := range jk {
			if b.Date > bar {
				elapsed++
			}
		}
		freezes = append(freezes, rStatus{"date": d, "buys": buys, "bars_elapsed": elapsed, "done": fOpen == 0})
	}
	t["freezes"] = freezes
	t["notes"] = notes
	if len(dates) == 0 {
		t["status"] = "belum mulai"
		return t
	}
	t["interim"] = rStatus{"label": interimLabel, "n_buy_scored": len(pnl), "n_buy_open": open,
		"avg_pnl_pct": r2(avg(pnl)), "base_avg_pnl_pct": r2(avg(base)), "n_base": len(base),
		"s1_buys_total": buysTotal, "s1_min": 30}
	t["descriptive"] = saranDescriptive(regimes, cohortBuy, cohortBase)
	switch {
	case len(planned) > 0:
		t["status"] = "berjalan"
	case !allDone:
		t["status"] = "menunggu vonis"
	case buysTotal < 30 && len(dates) >= saranMaxFreezes:
		t["status"] = "gagal"
		t["notes"] = append(notes, "batas 12 freeze (K-26) — tidak terbukti")
	case buysTotal < 30:
		t["status"] = "diperpanjang"
		t["notes"] = append(notes, "S1 belum terpenuhi (<30 saran Tren naik): diperpanjang per bulan, bukan diputuskan")
	default:
		s2, s3 := avg(pnl) > 0, avg(pnl) > avg(base)
		t["status"] = map[bool]string{true: "lulus", false: "gagal"}[s2 && s3]
		t["verdict"] = rStatus{"s1": true, "s2": s2, "s3": s3, "avg_pnl_pct": r2(avg(pnl)),
			"base_avg_pnl_pct": r2(avg(base)), "n_buy": len(pnl)}
		t["verdict_est"] = "selesai"
	}
	return t
}

// ---- 2. big-move ("rawan gerak besar") ----

type bigFrozen struct {
	Asof    string   `json:"asof"`
	Horizon int      `json:"horizon"`
	Flagged []string `json:"flagged"`
	Stocks  []struct {
		Symbol string `json:"symbol"`
	} `json:"stocks"`
	PassLift float64 `json:"pass_lift"`
}

// bigLabel mirrors research/ml.py: series = bars with volume > 0 on a ^JKSE date;
// vol250 = sample std of log returns over the last 250 rows ending at asof (>=120
// valid); big = |close[t+h]/close[t]-1| > 2*vol250*sqrt(h). state: "" ok,
// "no-bar" (no asof bar or too little history), "pending" (fewer than h bars after asof).
func bigLabel(p []models.StockPrice, jk map[string]bool, asof string, h int) (big bool, state string) {
	var c []float64
	t := -1
	for _, b := range p {
		if b.Volume > 0 && jk[b.Date] {
			c = append(c, b.Close)
			if b.Date == asof {
				t = len(c) - 1
			}
		}
	}
	if t < 0 {
		return false, "no-bar"
	}
	var lr []float64
	for k := max(1, t-249); k <= t; k++ { // window = 250 rows, row 0 has no return
		if c[k-1] > 0 && c[k] > 0 {
			lr = append(lr, math.Log(c[k]/c[k-1]))
		}
	}
	if len(lr) < 120 {
		return false, "no-bar"
	}
	m := avg(lr)
	ss := 0.0
	for _, v := range lr {
		ss += (v - m) * (v - m)
	}
	vol := math.Sqrt(ss / float64(len(lr)-1))
	if t+h >= len(c) {
		return false, "pending"
	}
	return math.Abs(c[t+h]/c[t]-1) > 2*vol*math.Sqrt(float64(h)), ""
}

func bigmoveStatus(jk []models.StockPrice) rStatus {
	t := rStatus{"id": "bigmove", "name": "Peringatan rawan gerak besar",
		"rule":     "Tiap akhir bulan daftar saham 'rawan gerak besar' dibekukan; setelah 20 bar dicek apakah gerak > 2 x vol250 x √20 lebih sering terjadi pada daftar dibanding semua saham.",
		"criteria": []string{"LULUS jika gabungan 3 freeze (Nov, Des, Jan): tingkat kena daftar >= 1,5x tingkat semua saham (label vol250)"},
		"interim":  nil, "verdict": nil, "verdict_est": "—",
		// Owner stopped it before the verdict (DECISIONS 2026-12-02): only 1 of 3 freezes scored, so not "gagal".
		"status": "dihentikan", "planned": []string{},
		"stopped": "Dihentikan pemilik 2 Des 2026 sebelum vonis (baru 1 dari 3 freeze dinilai), bukan gagal. Replay historis: daftar lulus 23% vs daftar acak 25%. Desain ulang hanya sebagai uji baru."}
	jkSet := map[string]bool{}
	for _, b := range jk {
		jkSet[b.Date] = true
	}
	dates := datedFiles(frozenDir, "bigmove-")
	notes := []string{}
	freezes := []rStatus{}
	passLift := 1.5
	var allN, allBig, flN, flBig, doneN int
	for _, d := range dates {
		var fz bigFrozen
		if readJSON(filepath.Join(frozenDir, "bigmove-"+d+".json"), &fz) != nil {
			continue
		}
		if fz.PassLift > 0 {
			passLift = fz.PassLift
		}
		h := fz.Horizon
		if h == 0 {
			h = 20
		}
		flagged := map[string]bool{}
		for _, s := range fz.Flagged {
			flagged[s] = true
		}
		n, b, fn, fb, pend := 0, 0, 0, 0, 0
		for _, s := range fz.Stocks {
			big, st := bigLabel(loadPx(s.Symbol), jkSet, d, h)
			if st == "pending" {
				pend++
			}
			if st != "" {
				continue
			}
			n++
			if big {
				b++
			}
			if flagged[s.Symbol] {
				fn++
				if big {
					fb++
				}
			}
		}
		done := pend == 0
		f := rStatus{"date": d, "flagged": fz.Flagged, "n_all": n, "n_flagged": fn, "belum_20_bar": pend, "done": done}
		if n > 0 {
			f["all_rate"] = r2(float64(b) / float64(n) * 100)
		}
		if fn > 0 {
			f["flagged_rate"] = r2(float64(fb) / float64(fn) * 100)
		}
		freezes = append(freezes, f)
		if pend > 0 {
			notes = append(notes, d+": "+strconv.Itoa(pend)+" saham belum 20 bar setelah freeze")
		}
		if done {
			doneN++
			allN, allBig, flN, flBig = allN+n, allBig+b, flN+fn, flBig+fb
		}
	}
	t["freezes"], t["notes"] = freezes, notes
	if doneN > 0 && allN > 0 && flN > 0 && allBig > 0 {
		lift := (float64(flBig) / float64(flN)) / (float64(allBig) / float64(allN))
		t["interim"] = rStatus{"label": "dihentikan — tanpa vonis", "freezes_done": doneN, "n_all": allN, "n_flagged": flN,
			"all_rate": r2(float64(allBig) / float64(allN) * 100), "flagged_rate": r2(float64(flBig) / float64(flN) * 100),
			"lift": r2(lift), "pass_lift": passLift}
	}
	return t
}

// ---- 3. portofolio murah + sehat ----

func portofolioStatus() rStatus {
	t := rStatus{"id": "portofolio", "name": "Portofolio murah + sehat",
		"rule":     "Tiap kuartal portofolio dibekukan; hasil strategi dibandingkan dengan pasar dan median portofolio acak.",
		"criteria": []string{"4 kuartal: selisih terhadap pasar > 0, >= median acak, menang >= 2 dari 4 kuartal -> LULUS; selisih > 0 tapi syarat lain gagal -> diperpanjang ke 8 kuartal (menang >= 4 dari 8)"},
		"planned":  []string{}, "interim": nil, "verdict": nil, "notes": []string{}}
	// portofolio-backtest-* / portofolio-fund-* never match the date pattern
	dates := datedFiles(frozenDir, "portofolio-")
	freezes := []rStatus{}
	for _, d := range dates {
		freezes = append(freezes, rStatus{"date": d})
	}
	t["freezes"] = freezes
	if len(dates) == 0 {
		t["status"], t["verdict_est"] = "belum mulai", "freeze pertama: hari bursa pertama Jan 2027"
		return t
	}
	t["status"], t["verdict_est"] = "berjalan", "setelah 4 kuartal (±Jan 2028)"
	vd := datedFiles(portoValidateDir, "")
	if len(vd) == 0 {
		t["notes"] = []string{"belum ada hasil validate (butuh tanggal sinyal berikutnya di data)"}
		return t
	}
	var v struct {
		Date    string `json:"date"`
		Verdict string `json:"verdict"`
		Pooled  struct {
			Done  int     `json:"quarters_done"`
			Won   int     `json:"quarters_won"`
			Strat float64 `json:"strategy_total"`
			Bench float64 `json:"benchmark_total"`
			RMed  float64 `json:"random_median"`
			RPct  float64 `json:"random_pct"`
		} `json:"pooled"`
	}
	if readJSON(filepath.Join(portoValidateDir, vd[len(vd)-1]+".json"), &v) != nil {
		return t
	}
	t["interim"] = rStatus{"label": interimLabel, "validate_date": v.Date, "quarters_done": v.Pooled.Done,
		"quarters_won": v.Pooled.Won, "strategy_total": v.Pooled.Strat, "benchmark_total": v.Pooled.Bench,
		"random_median": v.Pooled.RMed, "random_pct": v.Pooled.RPct, "verdict_text": v.Verdict}
	switch {
	case strings.Contains(v.Verdict, "TIDAK SAH"):
		t["notes"] = []string{"aturan berubah sejak freeze: hasil tidak sah"}
	case strings.Contains(v.Verdict, "LULUS"):
		t["status"], t["verdict"] = "lulus", rStatus{"text": v.Verdict}
	case strings.Contains(v.Verdict, "GAGAL"):
		t["status"], t["verdict"] = "gagal", rStatus{"text": v.Verdict}
	case strings.Contains(v.Verdict, "PERPANJANG") && v.Pooled.Done >= 4:
		t["status"] = "diperpanjang"
	}
	return t
}

// ---- 4. Rapor forward log ----

func raporLogStatus() rStatus {
	t := rStatus{"id": "rapor_log", "name": "Log uji maju Rapor Indikator",
		"rule":     "Sinyal indikator dicatat tiap hari bursa (log berantai hash). Indikator belum dipakai di app sebelum syarat terpenuhi.",
		"criteria": []string{"Log >= 3 bulan DAN >= 30 sinyal per indikator sebelum indikator dipakai di app"},
		"freezes":  []rStatus{}, "planned": []string{}, "verdict": nil,
		"notes": []string{"mengumpulkan log"}, "status": "berjalan"}
	span := func(dir string) rStatus {
		d := datedFiles(dir, "")
		if len(d) == 0 {
			return rStatus{"days": 0}
		}
		back := []string{}
		for _, day := range d {
			var l struct {
				MadeAt string `json:"made_at"`
			}
			if readJSON(filepath.Join(dir, day+".json"), &l) != nil || logBackfill(day, l.MadeAt) {
				back = append(back, day)
			}
		}
		return rStatus{"first": d[0], "last": d[len(d)-1], "days": len(d), "backfill": len(back), "backfill_dates": back}
	}
	all, sehat := span(forwardDir), span(filepath.Join(forwardDir, "sehat"))
	if all["days"].(int) == 0 {
		t["status"], t["verdict_est"], t["interim"] = "belum mulai", "—", nil
		return t
	}
	est := all["first"].(string)
	if tm, err := time.Parse("2006-01-02", est); err == nil {
		est = tm.AddDate(0, 3, 0).Format("2006-01-02")
	}
	t["verdict_est"] = est
	ready, total := 0, 0
	if files, _ := filepath.Glob(filepath.Join(raporDir, "*.json")); len(files) > 0 {
		sort.Strings(files)
		var r struct {
			Indicators []struct {
				Forward *struct {
					N int `json:"n"`
				} `json:"forward"`
			} `json:"indicators"`
		}
		if readJSON(files[len(files)-1], &r) == nil {
			total = len(r.Indicators)
			for _, ind := range r.Indicators {
				if ind.Forward != nil && ind.Forward.N >= 30 {
					ready++
				}
			}
		}
	}
	t["interim"] = rStatus{"label": interimLabel, "semua": all, "sehat": sehat,
		"indikator_n_ge_30": ready, "indikator_total": total}
	return t
}

// logBackfill mirrors research/rapor isBackfill (DECISIONS 2026-12-12): a
// forward log written at/after 09:00 WIB of the next weekday after its date,
// i.e. after the T+1 open, was filled in later rather than on its day.
func logBackfill(date, madeAt string) bool {
	wib := time.FixedZone("WIB", 7*3600)
	d, err1 := time.ParseInLocation("2006-01-02", date, wib)
	made, err2 := time.Parse(time.RFC3339, madeAt)
	if err1 != nil || err2 != nil {
		return true
	}
	next := d.AddDate(0, 0, 1)
	for next.Weekday() == time.Saturday || next.Weekday() == time.Sunday {
		next = next.AddDate(0, 0, 1)
	}
	return !made.Before(next.Add(9 * time.Hour))
}

// GetResearchStatus — GET /api/research/status: the four forward tests, recomputed from evidence files.
func GetResearchStatus(w http.ResponseWriter, r *http.Request) {
	jk, _, err := researchJKSE()
	if err != nil || len(jk) == 0 {
		respond(w, 502, false, "^JKSE tidak tersedia", nil)
		return
	}
	ujiB, ujiBPrime := ujiBStatus(jk)
	respond(w, 200, true, "", rStatus{"as_of": jk[len(jk)-1].Date,
		"tests": []rStatus{saranStatus(jk), ujiB, ujiBPrime, bigmoveStatus(jk), portofolioStatus(), raporLogStatus()}})
}
