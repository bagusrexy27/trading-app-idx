package handlers

import (
	"encoding/json"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"stock-api/models"
	"stock-api/storage"
)

func rsDates(n int) []string {
	t0 := time.Date(2025, 1, 1, 0, 0, 0, 0, time.UTC)
	out := make([]string, n)
	for i := range out {
		out[i] = t0.AddDate(0, 0, i).Format("2006-01-02")
	}
	return out
}

// rsEnv points every evidence dir + storage at fresh temp dirs.
func rsEnv(t *testing.T) (frozen string) {
	t.Helper()
	oldD, oldF, oldW, oldV, oldR, oldS, oldU := storage.DataDir, frozenDir, forwardDir, portoValidateDir, raporDir, saranSchedule, ujiBStart
	storage.DataDir, frozenDir, forwardDir = t.TempDir(), t.TempDir(), t.TempDir()
	portoValidateDir, raporDir = t.TempDir(), t.TempDir()
	t.Cleanup(func() {
		storage.DataDir, frozenDir, forwardDir, portoValidateDir, raporDir, saranSchedule, ujiBStart = oldD, oldF, oldW, oldV, oldR, oldS, oldU
	})
	return frozenDir
}

func rsWrite(t *testing.T, path string, v any) {
	t.Helper()
	os.MkdirAll(filepath.Dir(path), 0o755)
	b, _ := json.Marshal(v)
	if err := os.WriteFile(path, b, 0o644); err != nil {
		t.Fatal(err)
	}
}

// flatStock saves 30 flat bars at 100; mod edits the bar after the cutoff (index 6).
func flatStock(t *testing.T, sym string, mod func(*models.StockPrice)) []string {
	t.Helper()
	ds := rsDates(30)
	p := make([]models.StockPrice, len(ds))
	for i, d := range ds {
		p[i] = models.StockPrice{Date: d, Open: 100, High: 100, Low: 100, Close: 100, Volume: 1}
	}
	if mod != nil {
		mod(&p[6])
	}
	if err := storage.Save(&models.StockData{Symbol: sym, Prices: p}); err != nil {
		t.Fatal(err)
	}
	return ds
}

func TestSaranScoring(t *testing.T) {
	fd := rsEnv(t)
	ds := flatStock(t, "WIN", func(b *models.StockPrice) { b.High = 111 })
	flatStock(t, "LOSS", func(b *models.StockPrice) { b.Low = 94 })
	flatStock(t, "GONE", nil)
	cut := ds[5]
	saranSchedule = []string{cut}
	row := func(sym string, close float64) map[string]any {
		return map[string]any{"symbol": sym, "close": close, "signal": "BUY", "stop": 95, "target": 110, "base_stop": 95, "base_target": 110}
	}
	rsWrite(t, filepath.Join(fd, cut+".json"), map[string]any{"cutoff": cut,
		"criteria": []string{"S1: x"}, "rows": []any{row("WIN", 100), row("LOSS", 100), row("GONE", 99)}})
	// old-engine file (criteria K1) must be ignored
	rsWrite(t, filepath.Join(fd, ds[4]+".json"), map[string]any{"cutoff": ds[4], "criteria": []string{"K1: x"}, "rows": []any{row("WIN", 100)}})

	jk := make([]models.StockPrice, 30)
	for i, d := range ds {
		jk[i].Date = d
	}
	s := saranStatus(jk)
	in := s["interim"].(rStatus)
	// WIN +10-0.4, LOSS -5-0.4 -> avg 2.1; mismatch excluded
	if in["n_buy_scored"] != 2 || in["avg_pnl_pct"] != 2.1 || in["base_avg_pnl_pct"] != 2.1 {
		t.Fatalf("interim = %v", in)
	}
	if n := s["notes"].([]string); len(n) < 1 || n[0] != "data berubah sejak freeze: GONE" {
		t.Fatalf("notes = %v", n)
	}
	if s["status"] != "diperpanjang" { // 2 BUY < 30, all plans finished
		t.Fatalf("status = %v", s["status"])
	}
	if fr := s["freezes"].([]rStatus); len(fr) != 1 || fr[0]["buys"] != 2 || fr[0]["bars_elapsed"] != 24 || fr[0]["done"] != true {
		t.Fatalf("freezes = %v", fr)
	}

	// 31 winning BUYs vs a losing baseline -> verdict lulus
	var rows []any
	for i := 0; i < 31; i++ {
		r := row("WIN", 100)
		r["base_stop"], r["base_target"] = 0, 0
		rows = append(rows, r)
	}
	rsWrite(t, filepath.Join(fd, cut+".json"), map[string]any{"cutoff": cut, "criteria": []string{"S1: x"}, "rows": append(rows, row("LOSS", 100))})
	if s = saranStatus(jk); s["status"] != "lulus" {
		t.Fatalf("status = %v, interim %v", s["status"], s["interim"])
	}
	// more freezes still planned -> berjalan, no verdict
	saranSchedule = []string{cut, "2099-01-01"}
	if s = saranStatus(jk); s["status"] != "berjalan" || s["verdict"] != nil {
		t.Fatalf("status = %v", s["status"])
	}
}

// A freeze file is named by the calendar -cutoff, but its rows are from the
// last trading day <= cutoff (K-27): 30 Jan 2027 is a Saturday, 31 Dec is
// usually an IDX holiday. Scoring must look up the bar of fz.Cutoff.
func TestSaranCutoffOnHoliday(t *testing.T) {
	fd := rsEnv(t)
	ds := flatStock(t, "WIN", func(b *models.StockPrice) { b.High = 111 })
	bar, cal := ds[5], ds[5][:8]+"99" // file named after a date with no bar
	saranSchedule = []string{cal}
	rsWrite(t, filepath.Join(fd, cal+".json"), map[string]any{"cutoff": bar, "criteria": []string{"S1: x"},
		"rows": []any{map[string]any{"symbol": "WIN", "close": 100, "signal": "BUY", "stop": 95, "target": 110}}})
	jk := make([]models.StockPrice, 30)
	for i, d := range ds {
		jk[i].Date = d
	}
	s := saranStatus(jk)
	if in := s["interim"].(rStatus); in["n_buy_scored"] != 1 {
		t.Fatalf("interim = %v, notes = %v", in, s["notes"])
	}
	if fr := s["freezes"].([]rStatus); fr[0]["date"] != cal || fr[0]["bars_elapsed"] != 24 {
		t.Fatalf("freezes = %v", fr)
	}
}

func TestSaranNoFreeze(t *testing.T) {
	rsEnv(t)
	if s := saranStatus(nil); s["status"] != "belum mulai" || s["interim"] != nil {
		t.Fatalf("%v", s)
	}
}

func TestBigLabel(t *testing.T) {
	n := 300
	ds := rsDates(n)
	jk := map[string]bool{}
	mk := func(last float64) []models.StockPrice {
		p := make([]models.StockPrice, n)
		c := 100.0
		for i, d := range ds {
			if i > 0 {
				if i%2 == 0 {
					c *= 1.01
				} else {
					c /= 1.01
				}
			}
			p[i] = models.StockPrice{Date: d, Close: c, Volume: 1}
			jk[d] = true
		}
		// bar t+20 (t = 259) moves by `last`
		p[279].Close = p[259].Close * last
		return p
	}
	// log returns are ±ln(1.01): sample std (ddof=1) ~= 0.00995 -> threshold ~8.9%
	if big, st := bigLabel(mk(1.20), jk, ds[259], 20); !big || st != "" {
		t.Fatalf("20%% move: big=%v st=%q", big, st)
	}
	if big, st := bigLabel(mk(1.05), jk, ds[259], 20); big || st != "" {
		t.Fatalf("5%% move: big=%v st=%q", big, st)
	}
	// threshold edge: |move| just under/over 2*std*sqrt(20) using ddof=1 std
	p := mk(1)
	var lr []float64
	for k := 10; k <= 259; k++ {
		lr = append(lr, math.Log(p[k].Close/p[k-1].Close))
	}
	m := 0.0
	for _, v := range lr {
		m += v
	}
	m /= float64(len(lr))
	ss := 0.0
	for _, v := range lr {
		ss += (v - m) * (v - m)
	}
	thr := 2 * math.Sqrt(ss/float64(len(lr)-1)) * math.Sqrt(20)
	p[279].Close = p[259].Close * (1 + thr*0.999)
	if big, _ := bigLabel(p, jk, ds[259], 20); big {
		t.Fatal("just under threshold must not be big")
	}
	p[279].Close = p[259].Close * (1 + thr*1.001)
	if big, _ := bigLabel(p, jk, ds[259], 20); !big {
		t.Fatal("just over threshold must be big")
	}
	if _, st := bigLabel(p, jk, ds[290], 20); st != "pending" {
		t.Fatalf("want pending, got %q", st)
	}
	if _, st := bigLabel(p, jk, ds[100], 20); st != "no-bar" { // 99 returns < 120
		t.Fatalf("want no-bar, got %q", st)
	}
	if _, st := bigLabel(p, jk, "1999-01-01", 20); st != "no-bar" {
		t.Fatalf("want no-bar, got %q", st)
	}
	delete(jk, ds[259]) // asof bar not on a ^JKSE date -> dropped from the series
	if _, st := bigLabel(p, jk, ds[259], 20); st != "no-bar" {
		t.Fatalf("want no-bar, got %q", st)
	}
}

func TestPortofolioNotStarted(t *testing.T) {
	fd := rsEnv(t)
	// backtest / fund files are not forward freezes
	for _, n := range []string{"portofolio-backtest-2026-11-30.json", "portofolio-fund-2026-12-01.json"} {
		rsWrite(t, filepath.Join(fd, n), map[string]any{})
	}
	s := portofolioStatus()
	if s["status"] != "belum mulai" || s["verdict_est"] != "freeze pertama: hari bursa pertama Jan 2027" {
		t.Fatalf("%v", s)
	}
	rsWrite(t, filepath.Join(fd, "portofolio-2027-01-04.json"), map[string]any{})
	if s = portofolioStatus(); s["status"] != "berjalan" {
		t.Fatalf("%v", s["status"])
	}
}

func TestRaporLog(t *testing.T) {
	rsEnv(t)
	// 20 Nov (Fri) written Mon after the open = filled in later; 23 Nov written same evening = on time
	rsWrite(t, filepath.Join(forwardDir, "2026-11-20.json"), map[string]any{"made_at": "2026-11-23T11:47:29+07:00"})
	rsWrite(t, filepath.Join(forwardDir, "2026-11-23.json"), map[string]any{"made_at": "2026-11-23T17:05:00+07:00"})
	rsWrite(t, filepath.Join(forwardDir, "sehat", "2026-11-20.json"), map[string]any{})
	ind := func(n int) map[string]any { return map[string]any{"forward": map[string]any{"n": n}} }
	rsWrite(t, filepath.Join(raporDir, "2026-11-23.json"), map[string]any{"indicators": []any{ind(30), ind(29), ind(100), map[string]any{}}})
	s := raporLogStatus()
	in := s["interim"].(rStatus)
	if s["status"] != "berjalan" || s["verdict_est"] != "2027-02-20" || in["indikator_n_ge_30"] != 2 || in["indikator_total"] != 4 {
		t.Fatalf("%v", s)
	}
	if a := in["semua"].(rStatus); a["days"] != 2 || a["first"] != "2026-11-20" || a["last"] != "2026-11-23" ||
		a["backfill"] != 1 || len(a["backfill_dates"].([]string)) != 1 || a["backfill_dates"].([]string)[0] != "2026-11-20" {
		t.Fatalf("%v", a)
	}
	if b := in["sehat"].(rStatus); b["days"] != 1 {
		t.Fatalf("%v", b)
	}
}

func TestBigmoveStopped(t *testing.T) {
	s := bigmoveStatus(nil)
	if s["status"] != "dihentikan" || s["verdict"] != nil || s["stopped"] == "" {
		t.Fatalf("status = %v, verdict %v", s["status"], s["verdict"])
	}
}

func TestBlockBootstrapCI(t *testing.T) {
	buy := [][]float64{{1, 2}, {3}, {5, 7}}
	base := [][]float64{{0}, {1}, {2}}
	a1, a2, d1, d2, ok := blockBootstrapCI(buy, base, 2000, 1)
	b1, b2, e1, e2, _ := blockBootstrapCI(buy, base, 2000, 1)
	if !ok || a1 != b1 || a2 != b2 || d1 != e1 || d2 != e2 {
		t.Fatal("not deterministic")
	}
	if m := avg([]float64{1, 2, 3, 5, 7}); a1 > m || a2 < m || a1 >= a2 {
		t.Errorf("CI [%v,%v] should contain pooled mean %v", a1, a2, m)
	}
	lo, hi, _, _, ok := blockBootstrapCI([][]float64{{2, 4}}, [][]float64{{1}}, 100, 1)
	if !ok || lo != 3 || hi != 3 {
		t.Errorf("single cohort: got %v..%v want 3", lo, hi)
	}
	if _, _, _, _, ok := blockBootstrapCI([][]float64{{}}, [][]float64{{}}, 100, 1); ok {
		t.Error("no buy trades should give ok=false")
	}
}

// One cohort has no spread to resample: no ci90, only the note. Two cohorts
// do get a range. Pooled per-regime numbers are always present.
func TestSaranDescriptiveCohorts(t *testing.T) {
	one := saranDescriptive([]string{"down"}, [][]float64{{-6, -7}}, [][]float64{{-5}})
	if _, has := one["ci90"]; has {
		t.Error("1 cohort must not report ci90")
	}
	if one["note"] != "rentang 90% muncul mulai 2 kohort" {
		t.Errorf("note = %v", one["note"])
	}
	if _, has := one["by_regime"].(rStatus)["down"]; !has {
		t.Error("by_regime.down missing")
	}
	two := saranDescriptive([]string{"down", "up"}, [][]float64{{-6}, {2}}, [][]float64{{-5}, {1}})
	if _, has := two["ci90"]; !has {
		t.Error("2 cohorts should report ci90")
	}
}

// ---- Uji B / B′ + Uji A cap ----

func ujiRow(sym, signal string, stop, target float64) map[string]any {
	return map[string]any{"symbol": sym, "close": 100, "signal": signal, "stop": stop, "target": target}
}

func ujiFreeze(t *testing.T, fd, file, cutoff, regime string, rows ...any) {
	t.Helper()
	rsWrite(t, filepath.Join(fd, file+".json"), map[string]any{"cutoff": cutoff, "regime": regime,
		"criteria": []string{"S1: x"}, "rows": rows})
}

func ujiJK(ds []string) []models.StockPrice {
	jk := make([]models.StockPrice, len(ds))
	for i, d := range ds {
		jk[i] = models.StockPrice{Date: d, Open: 100, Close: 100}
	}
	return jk
}

func near(a, b float64) bool { return math.Abs(a-b) < 0.011 }

func TestUjiBBeforeStartIgnored(t *testing.T) {
	fd := rsEnv(t)
	ds := flatStock(t, "WIN", func(b *models.StockPrice) { b.High = 111 })
	ujiBStart = "2026-06-01"
	ujiFreeze(t, fd, "2026-05-01", ds[5], "up", ujiRow("WIN", "BUY", 95, 110))
	b, bp := ujiBStatus(ujiJK(ds))
	if b["status"] != "belum mulai" || bp["status"] != "belum mulai" {
		t.Fatalf("%v %v", b["status"], bp["status"])
	}
}

func TestUjiBScoring(t *testing.T) {
	fd := rsEnv(t)
	ds := flatStock(t, "WIN", func(b *models.StockPrice) { b.High = 111 })
	flatStock(t, "LOSS", func(b *models.StockPrice) { b.Low = 94 })
	flatStock(t, "FLAT", nil)
	ujiBStart = "2026-06-01"
	// Uji A target of WIN is unreachable -> r_A = timeout -0.4, so d = 9.6 + 0.4 = 10
	ujiFreeze(t, fd, "2026-06-30", ds[5], "up",
		ujiRow("WIN", "BUY", 95, 130), ujiRow("LOSS", "BUY", 95, 110), ujiRow("FLAT", "WAIT", 95, 110))
	b, bp := ujiBStatus(ujiJK(ds))
	in := b["interim"].(rStatus)
	if in["n"] != 2 || !near(in["avg_pnl_pct"].(float64), 2.1) {
		t.Fatalf("interim = %v", in)
	}
	// d: WIN +10, LOSS 0 -> mean 5
	if p := in["paired"].(rStatus); p["n"] != 2 || !near(p["avg_diff_vs_uji_a"].(float64), 5) {
		t.Fatalf("paired = %v", p)
	}
	if in["longest_losing_streak"] != 1 {
		t.Fatalf("streak = %v", in["longest_losing_streak"])
	}
	// market mean = (9.6 - 5.4 - 0.4)/3; e = r - mkt
	mkt := (9.6 - 5.4 - 0.4) / 3
	if e := bp["interim"].(rStatus)["avg_e_pct"].(float64); !near(e, 2.1-mkt) {
		t.Fatalf("avg e = %v want %v", e, 2.1-mkt)
	}
	if b["status"] != "diperpanjang" || bp["status"] != "diperpanjang" {
		t.Fatalf("status %v %v", b["status"], bp["status"])
	}
	if g := b["gates"].(rStatus); g["g1"].(rStatus)["ok"] != nil || g["g6"].(rStatus)["ok"] != nil {
		t.Fatalf("gates = %v", g)
	}
	if b["role"] != "informasi — tidak mengubah app (K-25)" || b["verdict"] != nil {
		t.Fatalf("%v", b)
	}
}

func TestUjiBCapTwelveCohorts(t *testing.T) {
	fd := rsEnv(t)
	ds := flatStock(t, "WIN", func(b *models.StockPrice) { b.High = 111 })
	flatStock(t, "LOSS", func(b *models.StockPrice) { b.Low = 94 })
	flatStock(t, "FLAT", nil)
	ujiBStart = "2026-01-01"
	for m := 1; m <= 12; m++ {
		sym := "FLAT"
		if m == 1 {
			sym = "WIN"
		} else if m == 2 {
			sym = "LOSS"
		}
		ujiFreeze(t, fd, fmt.Sprintf("2026-%02d-01", m), ds[5], "up", ujiRow(sym, "BUY", 95, 110))
	}
	b, bp := ujiBStatus(ujiJK(ds))
	for _, s := range []rStatus{b, bp} {
		v, _ := s["verdict"].(rStatus)
		if s["status"] != "gagal" || v == nil || !strings.Contains(v["alasan"].(string), "tidak terbukti") {
			t.Fatalf("%v: status %v verdict %v gates %v", s["id"], s["status"], s["verdict"], s["gates"])
		}
	}
	if len(b["cohorts"].([]rStatus)) != 12 {
		t.Fatal("cohorts")
	}
}

func TestUjiBG5TwoLosingCohorts(t *testing.T) {
	fd := rsEnv(t)
	ds := flatStock(t, "LOSS", func(b *models.StockPrice) { b.Low = 94 })
	ujiBStart = "2026-06-01"
	ujiFreeze(t, fd, "2026-06-30", ds[5], "down", ujiRow("LOSS", "BUY", 95, 110))
	ujiFreeze(t, fd, "2026-07-31", ds[5], "down", ujiRow("LOSS", "BUY", 95, 110))
	b, _ := ujiBStatus(ujiJK(ds))
	if b["status"] != "gagal" || b["gates"].(rStatus)["g5"].(rStatus)["ok"] != false {
		t.Fatalf("%v %v", b["status"], b["gates"])
	}
}

func TestUjiBOpenTradeRunning(t *testing.T) {
	fd := rsEnv(t)
	ds := flatStock(t, "FLAT", nil)
	ujiBStart = "2026-06-01"
	ujiFreeze(t, fd, "2026-06-30", ds[20], "up", ujiRow("FLAT", "BUY", 95, 110)) // 20-bar window runs past the data
	b, bp := ujiBStatus(ujiJK(ds))
	if b["status"] != "berjalan" || bp["status"] != "berjalan" {
		t.Fatalf("%v %v", b["status"], bp["status"])
	}
	if c := b["cohorts"].([]rStatus)[0]; c["open"] != 1 || c["finished"] != 0 {
		t.Fatalf("%v", c)
	}
}

// Monthly freezes + a 20-bar horizon mean one cohort is nearly always open; an
// open cohort is listed but never counted and must not block a verdict.
func TestUjiBOpenCohortDoesNotBlockVerdict(t *testing.T) {
	fd := rsEnv(t)
	ds := flatStock(t, "LOSS", func(b *models.StockPrice) { b.Low = 94 })
	flatStock(t, "FLAT", nil)
	ujiBStart = "2026-06-01"
	ujiFreeze(t, fd, "2026-06-30", ds[5], "down", ujiRow("LOSS", "BUY", 95, 110))
	ujiFreeze(t, fd, "2026-07-31", ds[5], "down", ujiRow("LOSS", "BUY", 95, 110))
	ujiFreeze(t, fd, "2026-08-31", ds[20], "down", ujiRow("FLAT", "BUY", 95, 110)) // still open
	b, _ := ujiBStatus(ujiJK(ds))
	if b["status"] != "gagal" {
		t.Fatalf("status %v gates %v", b["status"], b["gates"])
	}
	cs := b["cohorts"].([]rStatus)
	if len(cs) != 3 || cs[2]["counted"] != false || cs[2]["open"] != 1 || b["interim"].(rStatus)["n"] != 2 {
		t.Fatalf("cohorts %v interim %v", cs, b["interim"])
	}
}

func TestSaranTwelveFreezeCap(t *testing.T) {
	fd := rsEnv(t)
	ds := flatStock(t, "WIN", func(b *models.StockPrice) { b.High = 111 })
	var sched []string
	for m := 1; m <= 12; m++ {
		d := fmt.Sprintf("2026-%02d-01", m)
		sched = append(sched, d)
		ujiFreeze(t, fd, d, ds[5], "up", ujiRow("WIN", "BUY", 95, 110))
	}
	saranSchedule = sched
	s := saranStatus(ujiJK(ds))
	if s["status"] != "gagal" {
		t.Fatalf("status = %v", s["status"])
	}
	if n := s["notes"].([]string); n[len(n)-1] != "batas 12 freeze (K-26) — tidak terbukti" {
		t.Fatalf("notes = %v", n)
	}
}

func TestUjiBBaselineDeterministic(t *testing.T) {
	fd := rsEnv(t)
	ds := flatStock(t, "WIN", func(b *models.StockPrice) { b.High = 111 })
	flatStock(t, "LOSS", func(b *models.StockPrice) { b.Low = 94 })
	flatStock(t, "FLAT", nil)
	ujiBStart = "2026-06-01"
	for _, f := range []string{"2026-06-30", "2026-07-31"} {
		ujiFreeze(t, fd, f, ds[5], "up", ujiRow("WIN", "BUY", 95, 110), ujiRow("LOSS", "WAIT", 95, 110), ujiRow("FLAT", "WAIT", 95, 110))
	}
	b1, _ := ujiBStatus(ujiJK(ds))
	b2, _ := ujiBStatus(ujiJK(ds))
	p1, p2 := b1["interim"].(rStatus)["baseline_b_p90_pct"], b2["interim"].(rStatus)["baseline_b_p90_pct"]
	if p1 == nil || p1 != p2 {
		t.Fatalf("p90 %v vs %v", p1, p2)
	}
	if a := b1["interim"].(rStatus)["baseline_a_pct"]; a == nil {
		t.Fatal("baseline A missing")
	}
}
