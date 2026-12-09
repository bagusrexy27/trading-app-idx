package handlers

import (
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"stock-api/analysis"
	"stock-api/storage"
)

// screenFilters holds query params for /api/advisor/screen.
type screenFilters struct {
	Mode        string
	MinTurnover float64
	SyariahOnly bool
	Index       string // "" | "idx30" | "lq45"
	Undervalue  bool   // only quality stocks below their 3-year mean PBV
	Q           string  // symbol contains (upper case)
	MaxPrice    float64 // 0 = any
	Trend       string  // "" | Bullish | Bearish | Sideways (overall trend contains)
	Sort        string  // turnover (default) | proj = Bullish% − Bearish% at horizon H
	H           int     // projection horizon for sort=proj
	Offset      int
	Limit       int // 0 = everything (LongTermList quotes)
}

func parseScreenFilters(r *http.Request) screenFilters {
	q := r.URL.Query()
	mode := q.Get("mode")
	if mode == "" {
		mode = "buy"
	}
	f := screenFilters{Mode: mode, MinTurnover: 2.0}
	if n, err := strconv.ParseFloat(q.Get("min_turnover"), 64); err == nil {
		f.MinTurnover = n
	}
	f.SyariahOnly = q.Get("syariah") == "true"
	f.Index = strings.ToLower(q.Get("index"))
	f.Undervalue = q.Get("undervalue") == "true"
	f.Q = strings.ToUpper(strings.TrimSpace(q.Get("q")))
	f.MaxPrice, _ = strconv.ParseFloat(q.Get("max_price"), 64)
	f.Trend = q.Get("trend")
	f.Sort = q.Get("sort")
	f.H, _ = strconv.Atoi(q.Get("h"))
	if f.H == 0 {
		f.H = 20
	}
	f.Offset, _ = strconv.Atoi(q.Get("offset"))
	f.Limit, _ = strconv.Atoi(q.Get("limit"))
	if f.Offset < 0 {
		f.Offset = 0
	}
	return f
}

// screenRow is one screener result.
type screenRow struct {
	Symbol      string              `json:"symbol"`
	Close       float64             `json:"close"`
	AsOf        string              `json:"as_of,omitempty"` // close date the verdict is from
	Signal      string              `json:"signal"` // BUY | WAIT | SELL (analysis.Saran)
	Trend       analysis.TrendSet   `json:"trend"`
	EntryIdeal  float64             `json:"entry_ideal"`
	Stop        float64             `json:"stop"`
	Target      float64             `json:"target"`
	RiskReward  float64             `json:"risk_reward"`
	TurnoverBn  float64             `json:"turnover_bn"`
	Syariah     bool                `json:"syariah"`
	IDX30       bool                `json:"idx30"`
	LQ45        bool                `json:"lq45"`
	Note        string              `json:"note,omitempty"`
	Calibration *calibrationFor     `json:"calibration,omitempty"` // measured history for this verdict + regime
	Valuation   *analysis.Valuation `json:"valuation,omitempty"`   // 3-year PBV band + quality screen
	ChangePct   float64             `json:"change_pct"`
	RSI         float64             `json:"rsi"`
	ExtATR      float64             `json:"ext_atr"`
	VolRatio    float64             `json:"vol_ratio"`
	ATRPct      float64             `json:"atr_pct"`
	High52Pct   float64             `json:"high52_pct"`
	MA          screenMA            `json:"ma"`
	Spark       []float64           `json:"spark"`
	Low52       float64             `json:"low52"`
	High52      float64             `json:"high52"`
	Checks      []screenCheck       `json:"checks"`
}

// filterScreenRows applies the fact filters. mode=buy keeps Tren naik only.
func filterScreenRows(rows []screenRow, f screenFilters) []screenRow {
	out := make([]screenRow, 0, len(rows))
	for _, row := range rows {
		if f.Mode == "buy" && row.Signal != "BUY" {
			continue
		}
		if f.Undervalue && (row.Valuation == nil || !row.Valuation.Undervalue) {
			continue
		}
		if f.SyariahOnly && !row.Syariah {
			continue
		}
		if (f.Index == "idx30" && !row.IDX30) || (f.Index == "lq45" && !row.LQ45) {
			continue
		}
		if f.Q != "" && !strings.Contains(row.Symbol, f.Q) {
			continue
		}
		if f.MaxPrice > 0 && row.Close > f.MaxPrice {
			continue
		}
		if f.Trend != "" && !strings.Contains(row.Trend.Overall, f.Trend) {
			continue
		}
		out = append(out, row)
	}
	return out
}

// AdvisorScreen — GET /api/advisor/screen?mode=buy&min_turnover=2
//
// Runs Saran across every tracked stock and returns the rows sorted by
// turnover: fact filters, no "best stock" ranking (the old score had no
// edge). `mode=buy` (default) keeps Tren naik only; `mode=all` returns every
// stock. `min_turnover` (billion IDR/day) filters out illiquid names (default 2).
func (h *AnalysisHandler) AdvisorScreen(w http.ResponseWriter, r *http.Request) {
	f := parseScreenFilters(r)
	if !validIndex(f.Index) {
		respond(w, 400, false, "index harus idx30 atau lq45", nil)
		return
	}

	symbols, err := storage.List()
	if err != nil {
		respond(w, 500, false, err.Error(), nil)
		return
	}

	calib, regime := currentCalibration()
	entries := screenEntries(symbols, calib, regime, nowFn())
	rows := make([]screenRow, 0, len(entries))
	scanned := 0
	for _, e := range entries {
		if !e.ok {
			continue
		}
		scanned++
		if e.turnover >= f.MinTurnover {
			rows = append(rows, e.row)
		}
	}

	// ponytail: breadth covers stocks passing min_turnover (decide() is skipped for illiquid ones), before mode/syariah/index/undervalue filters.
	breadth := map[string]int{"total": len(rows), "uptrend": 0, "above50": 0}
	for _, r := range rows {
		if r.Trend.Medium == "Bullish" {
			breadth["uptrend"]++
		}
		if r.MA.Above50 {
			breadth["above50"]++
		}
	}

	sort.Slice(rows, func(i, j int) bool { return rows[i].TurnoverBn > rows[j].TurnoverBn })
	out := filterScreenRows(rows, f)
	if f.Sort == "proj" {
		sort.SliceStable(out, func(i, j int) bool { return projEdge(out[i], f.H) > projEdge(out[j], f.H) })
	}
	// Rekam jejak per vonis = the first filtered row of each verdict, computed before paging so it covers every stock
	summary := map[string]*calibrationFor{}
	for _, r := range out {
		if _, seen := summary[r.Signal]; !seen && r.Calibration != nil {
			summary[r.Signal] = r.Calibration
		}
	}
	page := out
	if f.Limit > 0 {
		lo := min(f.Offset, len(out))
		page = out[lo:min(lo+f.Limit, len(out))]
	}

	respond(w, 200, true, "", map[string]interface{}{
		"mode":          f.Mode,
		"min_turnover":  f.MinTurnover,
		"syariah":       f.SyariahOnly,
		"index":         f.Index,
		"index_stale":   indexStale(time.Now()), // daftar IDX30/LQ45 lewat periode
		"index_until":   indexValidUntil,
		"syariah_stale": syariahStale(time.Now()), // DES OJK lewat periode
		"syariah_until": syariahValidUntil,
		"undervalue":    f.Undervalue,
		"regime":        regime, // IHSG vs SMA50: up | down | unknown
		"breadth":       breadth,
		"scanned":       scanned,
		"matched":       len(out), // after every filter, before paging
		"summary":       summary,
		"offset":        f.Offset,
		"results":       page,
	})
}

// projEdge = Bullish% − Bearish% at horizon h; -999 without a projection (mirrors ui projEdge).
func projEdge(r screenRow, h int) float64 {
	if r.Calibration != nil {
		for _, p := range r.Calibration.Projection {
			if p.Horizon == h {
				return p.Bullish - p.Bearish
			}
		}
	}
	return -999
}

type screenEntry struct {
	key      string
	ok       bool // enough history to judge
	turnover float64
	row      screenRow
}

// screenCache keeps one computed row per stock. Key = file mtime + regime + calibration build + 15-minute bucket,
// so a new candle, a new IHSG regime or calibration rebuild recomputes the stock, and the bucket picks up the
// 16:15 final-candle switch and weekly valuation refresh without tracking them one by one.
// ponytail: one global mutex, the map is touched only for get/put; the compute runs outside the lock.
var screenCache = struct {
	sync.Mutex
	m map[string]screenEntry
}{m: map[string]screenEntry{}}

// screenEntries returns every stock's row, from the cache or computed in parallel (cold: ~0.2 s instead of ~0.7 s).
func screenEntries(symbols []string, calib *analysis.Calibration, regime string, now time.Time) []screenEntry {
	out := make([]screenEntry, len(symbols))
	var wg sync.WaitGroup
	sem := make(chan struct{}, runtime.NumCPU())
	for i, sym := range symbols {
		fi, err := os.Stat(filepath.Join(storage.DataDir, sym+".json"))
		if err != nil {
			continue
		}
		key := fmt.Sprintf("%d|%s|%p|%d", fi.ModTime().UnixNano(), regime, calib, now.Unix()/900)
		screenCache.Lock()
		e, hit := screenCache.m[sym]
		screenCache.Unlock()
		if hit && e.key == key {
			out[i] = e
			continue
		}
		wg.Add(1)
		sem <- struct{}{}
		go func(i int, sym, key string) {
			defer func() { <-sem; wg.Done() }()
			e := computeScreenEntry(sym, calib, regime, now)
			e.key = key
			screenCache.Lock()
			screenCache.m[sym] = e
			screenCache.Unlock()
			out[i] = e
		}(i, sym, key)
	}
	wg.Wait()
	return out
}

func computeScreenEntry(sym string, calib *analysis.Calibration, regime string, now time.Time) screenEntry {
	d, err := storage.Load(sym)
	if err != nil || d == nil || len(d.Prices) < 60 {
		return screenEntry{}
	}
	n := len(d.Prices)
	dec := decide(sym, d.Prices)
	target := 0.0 // Tren turun carries no plan
	if len(dec.TakeProfit) > 0 {
		target = dec.TakeProfit[0].Price
	}
	turnover := avgTurnoverBn(d.Prices, 20)
	row := screenRow{
		Symbol: sym, Close: d.Prices[n-1].Close,
		AsOf: dec.AsOf, Signal: dec.Signal, Trend: dec.Trend,
		EntryIdeal: dec.EntryZone.Ideal, Stop: dec.StopLoss, Target: target, RiskReward: dec.RiskReward,
		TurnoverBn: analysis.R2(turnover),
		Syariah:    isSyariah(sym), IDX30: isIDX30(sym), LQ45: isLQ45(sym), Note: dec.Note,
		Calibration: lookupCalibration(calib, regime, sym, dec.Signal, d.Prices),
		Valuation:   dec.Valuation,
	}
	fa := computeScreenFacts(finalPrices(sym, d.Prices, now))
	row.ChangePct, row.RSI, row.ExtATR = analysis.R2(fa.ChangePct), analysis.R2(fa.RSI), analysis.R2(fa.ExtATR)
	row.VolRatio, row.ATRPct, row.High52Pct = analysis.R2(fa.VolRatio), analysis.R2(fa.ATRPct), analysis.R2(fa.High52Pct)
	row.MA, row.Checks = fa.MA, screenChecks(dec)
	row.Spark, row.Low52, row.High52 = fa.Spark, fa.Low52, fa.High52
	if n >= 2 && d.Prices[n-2].Close > 0 { // change matches the shown (live) close, like the sidebar; other facts stay on final candles
		row.ChangePct = analysis.R2((d.Prices[n-1].Close/d.Prices[n-2].Close - 1) * 100)
	}
	return screenEntry{ok: true, turnover: turnover, row: row}
}
