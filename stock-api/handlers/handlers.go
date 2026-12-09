package handlers

import (
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/mux"
	"stock-api/fetcher"
	"stock-api/models"
	"stock-api/storage"
)

// Handler groups all HTTP handler methods.
type Handler struct{}

func New() *Handler { return &Handler{} }

// APIResponse is the standard JSON envelope returned by every endpoint.
type APIResponse struct {
	Success bool        `json:"success"`
	Message string      `json:"message,omitempty"`
	Data    interface{} `json:"data,omitempty"`
}

// ─── helpers ────────────────────────────────────────────────────────────────

func writeJSON(w http.ResponseWriter, status int, v interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(v); err != nil {
		log.Printf("writeJSON error: %v", err)
	}
}

func respond(w http.ResponseWriter, status int, success bool, msg string, data interface{}) {
	writeJSON(w, status, APIResponse{Success: success, Message: msg, Data: data})
}

// canonicalSymbol uppercases the symbol and strips any .JK suffix so that
// storage always uses the bare ticker (e.g. "BBCA", not "BBCA.JK").
func canonicalSymbol(s string) string {
	return strings.ToUpper(strings.TrimSuffix(strings.TrimSuffix(s, ".jk"), ".JK"))
}

// ─── GET /api/stocks ─────────────────────────────────────────────────────────

func (h *Handler) ListStocks(w http.ResponseWriter, r *http.Request) {
	symbols, err := storage.List()
	if err != nil {
		respond(w, 500, false, err.Error(), nil)
		return
	}
	sort.Strings(symbols)

	type Summary struct {
		Symbol      string    `json:"symbol"`
		Exchange    string    `json:"exchange"`
		LastUpdated string    `json:"last_updated"`
		DataPoints  int       `json:"data_points"`
		OldestDate  string    `json:"oldest_date,omitempty"`
		NewestDate  string    `json:"newest_date,omitempty"`
		LastClose   float64   `json:"last_close,omitempty"`
		ChangePct   *float64  `json:"change_pct,omitempty"` // nil = no previous close; 0 = flat (must still be sent)
		Sparkline   []float64 `json:"sparkline,omitempty"`
		Syariah     bool      `json:"syariah"`
		IDX30       bool      `json:"idx30"`
		LQ45        bool      `json:"lq45"`
	}

	list := make([]Summary, 0, len(symbols))
	for _, sym := range symbols {
		d, err := storage.Load(sym)
		if err != nil || d == nil {
			continue
		}
		s := Summary{
			Symbol:      d.Symbol,
			Exchange:    d.Exchange,
			LastUpdated: d.LastUpdated,
			DataPoints:  len(d.Prices),
			Syariah:     isSyariah(sym),
			IDX30:       isIDX30(sym),
			LQ45:        isLQ45(sym),
		}
		if len(d.Prices) > 0 {
			s.OldestDate = d.Prices[0].Date
			s.NewestDate = d.Prices[len(d.Prices)-1].Date
			s.LastClose = d.Prices[len(d.Prices)-1].Close
		}
		if len(d.Prices) >= 2 {
			prev := d.Prices[len(d.Prices)-2].Close
			if prev > 0 {
				chg := (s.LastClose - prev) / prev * 100
				s.ChangePct = &chg
			}
			n := 20
			if len(d.Prices) < n {
				n = len(d.Prices)
			}
			spark := make([]float64, n)
			for i, p := range d.Prices[len(d.Prices)-n:] {
				spark[i] = p.Close
			}
			s.Sparkline = spark
		}
		list = append(list, s)
	}

	respond(w, 200, true, "", list)
}

// ─── POST /api/stocks ────────────────────────────────────────────────────────

type addRequest struct {
	Symbol string `json:"symbol"`
	From   string `json:"from"` // optional YYYY-MM-DD; default = 1 year ago
}

func (h *Handler) AddStock(w http.ResponseWriter, r *http.Request) {
	var req addRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respond(w, 400, false, "invalid JSON body", nil)
		return
	}

	symbol := canonicalSymbol(req.Symbol)
	if symbol == "" {
		respond(w, 400, false, "symbol is required", nil)
		return
	}
	if !reSymbol.MatchString(symbol) {
		respond(w, 400, false, "kode saham tidak valid", nil)
		return
	}

	existing, err := storage.Load(symbol)
	if err != nil {
		respond(w, 500, false, err.Error(), nil)
		return
	}
	if existing != nil {
		respond(w, 409, false,
			fmt.Sprintf("%s is already tracked — use POST /api/stocks/%s/update to fetch new data", symbol, symbol),
			nil)
		return
	}

	from := historyStart // default: same depth as every other stock
	if req.From != "" {
		from, err = time.Parse("2006-01-02", req.From)
		if err != nil {
			respond(w, 400, false, "invalid from date — use YYYY-MM-DD", nil)
			return
		}
	}

	prices, exchange, err := fetcher.Fetch(symbol, from)
	prices = dropHolidayFillers(prices)
	if err != nil {
		respond(w, 500, false, "fetch error: "+err.Error(), nil)
		return
	}

	data := &models.StockData{
		Symbol:      symbol,
		Exchange:    exchange,
		LastUpdated: time.Now().Format("2006-01-02"),
		Prices:      prices,
	}

	if err := storage.Save(data); err != nil {
		respond(w, 500, false, err.Error(), nil)
		return
	}

	respond(w, 201, true,
		fmt.Sprintf("now tracking %s: saved %d data points", symbol, len(prices)),
		data)
}

// ─── GET /api/stocks/{symbol} ────────────────────────────────────────────────

func (h *Handler) GetStock(w http.ResponseWriter, r *http.Request) {
	symbol := canonicalSymbol(mux.Vars(r)["symbol"])

	data, err := storage.Load(symbol)
	if err != nil {
		respond(w, 500, false, err.Error(), nil)
		return
	}
	if data == nil {
		respond(w, 404, false,
			fmt.Sprintf("stock %s not found — add it first with POST /api/stocks", symbol), nil)
		return
	}

	prices := data.Prices
	q := r.URL.Query()

	if from := q.Get("from"); from != "" {
		filtered := prices[:0]
		for _, p := range prices {
			if p.Date >= from {
				filtered = append(filtered, p)
			}
		}
		prices = filtered
	}
	if to := q.Get("to"); to != "" {
		filtered := prices[:0]
		for _, p := range prices {
			if p.Date <= to {
				filtered = append(filtered, p)
			}
		}
		prices = filtered
	}
	if limitStr := q.Get("limit"); limitStr != "" {
		if n, err := strconv.Atoi(limitStr); err == nil && n > 0 && n < len(prices) {
			prices = prices[len(prices)-n:] // last N trading days
		}
	}

	respond(w, 200, true, "", map[string]interface{}{
		"symbol":       data.Symbol,
		"exchange":     data.Exchange,
		"last_updated": data.LastUpdated,
		"count":        len(prices),
		"prices":       prices,
		"adjustments":  data.Adjustments, // corporate actions repaired in stored bars (always the full list)
	})
}

// ─── GET /api/stocks/{symbol}/latest ─────────────────────────────────────────

func (h *Handler) GetLatest(w http.ResponseWriter, r *http.Request) {
	symbol := canonicalSymbol(mux.Vars(r)["symbol"])

	data, err := storage.Load(symbol)
	if err != nil {
		respond(w, 500, false, err.Error(), nil)
		return
	}
	if data == nil {
		respond(w, 404, false, fmt.Sprintf("stock %s not found", symbol), nil)
		return
	}
	if len(data.Prices) == 0 {
		respond(w, 404, false, "no price data available yet", nil)
		return
	}

	respond(w, 200, true, "", map[string]interface{}{
		"symbol": data.Symbol,
		"price":  data.Prices[len(data.Prices)-1],
	})
}

// ─── POST /api/stocks/{symbol}/update ────────────────────────────────────────

func (h *Handler) UpdateStock(w http.ResponseWriter, r *http.Request) {
	symbol := canonicalSymbol(mux.Vars(r)["symbol"])

	added, data, msg, err := doUpdate(symbol)
	if err != nil {
		status := 500
		if data == nil {
			status = 404
		}
		respond(w, status, false, err.Error(), nil)
		return
	}

	newestDate := ""
	if len(data.Prices) > 0 {
		newestDate = data.Prices[len(data.Prices)-1].Date
	}

	respond(w, 200, true, msg, map[string]interface{}{
		"symbol":      data.Symbol,
		"added":       added,
		"total":       len(data.Prices),
		"newest_date": newestDate,
	})
}

// ─── POST /api/stocks/update-all ─────────────────────────────────────────────

func (h *Handler) UpdateAllStocks(w http.ResponseWriter, r *http.Request) {
	symbols, err := storage.List()
	if err != nil {
		respond(w, 500, false, err.Error(), nil)
		return
	}
	updateMu.Lock()
	results := updateAll(symbols)
	updateMu.Unlock()
	respond(w, 200, true, fmt.Sprintf("updated %d stocks", len(results)), results)
}

type updateResult struct {
	Symbol string `json:"symbol"`
	Added  int    `json:"added"`
	Total  int    `json:"total"`
	Status string `json:"status"`
}

// updateMu serialises full refreshes: the endpoint waits its turn, the
// auto-updater skips a tick instead of racing it (doUpdate is load→fetch→save).
var updateMu sync.Mutex

// updateAll runs doUpdate for every symbol; shared by the endpoint and the auto-updater.
// Callers must hold updateMu.
func updateAll(symbols []string) []updateResult {
	sort.Strings(symbols)
	results := make([]updateResult, 0, len(symbols))
	for _, sym := range symbols {
		added, data, msg, err := doUpdate(sym)
		res := updateResult{Symbol: sym}
		if err != nil {
			res.Status = "error: " + err.Error()
		} else {
			res.Added = added
			res.Total = len(data.Prices)
			res.Status = msg
		}
		results = append(results, res)
	}
	return results
}

// ─── DELETE /api/stocks/{symbol} ─────────────────────────────────────────────

func (h *Handler) DeleteStock(w http.ResponseWriter, r *http.Request) {
	symbol := canonicalSymbol(mux.Vars(r)["symbol"])

	existing, err := storage.Load(symbol)
	if err != nil {
		respond(w, 500, false, err.Error(), nil)
		return
	}
	if existing == nil {
		respond(w, 404, false, fmt.Sprintf("stock %s not found", symbol), nil)
		return
	}

	if err := storage.Delete(symbol); err != nil {
		respond(w, 500, false, err.Error(), nil)
		return
	}

	respond(w, 200, true, fmt.Sprintf("stopped tracking %s", symbol), nil)
}

// ─── shared update logic ─────────────────────────────────────────────────────

// historyStart is how far back stock history goes: new stocks are fetched
// from here and POST /api/stocks/backfill extends older files to it.
var historyStart = time.Date(2020, 1, 1, 0, 0, 0, 0, time.UTC)

// mergePrices folds fetched bars into d: a known date is overwritten (refreshes
// a partial intraday candle), a new one appended; result stays date-sorted.
func mergePrices(d *models.StockData, fetched []models.StockPrice) (added int) {
	known := make(map[string]int, len(d.Prices))
	for i, p := range d.Prices {
		known[p.Date] = i
	}
	for _, p := range fetched {
		if i, ok := known[p.Date]; ok {
			d.Prices[i] = p
		} else {
			d.Prices = append(d.Prices, p)
			added++
		}
	}
	sort.Slice(d.Prices, func(i, j int) bool { return d.Prices[i].Date < d.Prices[j].Date })
	return added
}

// dropHolidayFillers removes the flat, zero-volume bars Yahoo inserts on IDX
// holidays (e.g. 14–15 & 27–28 May 2026): any such bar on a date ^JKSE did
// not trade. A real no-trade day of an illiquid stock is kept — the index
// traded that day. If ^JKSE can't be fetched nothing is dropped.
func dropHolidayFillers(ps []models.StockPrice) []models.StockPrice {
	idx, _, err := jkseBars()
	if err != nil || len(idx) == 0 {
		return ps
	}
	traded := make(map[string]bool, len(idx))
	for _, b := range idx {
		traded[b.Date] = true
	}
	first, last := idx[0].Date, idx[len(idx)-1].Date
	out := ps[:0:0]
	for _, p := range ps {
		filler := p.Volume == 0 && p.Open == p.Close && p.High == p.Close && p.Low == p.Close
		if filler && p.Date >= first && p.Date <= last && !traded[p.Date] {
			continue
		}
		out = append(out, p)
	}
	return out
}

// BackfillStocks — POST /api/stocks/backfill
//
// Extends every stock whose history starts after historyStart back to it (one
// Yahoo call per stock, sequential) and strips Yahoo's holiday filler bars
// from every stored file. Stocks listed later just keep their IPO start.
// Safe to repeat.
func (h *Handler) BackfillStocks(w http.ResponseWriter, r *http.Request) {
	symbols, err := storage.List()
	if err != nil {
		respond(w, 500, false, err.Error(), nil)
		return
	}
	updateMu.Lock()
	defer updateMu.Unlock()
	// a week of slack: the first trading day of the year is rarely Jan 1
	from := historyStart.AddDate(0, 0, 7).Format("2006-01-02")
	results := make([]updateResult, 0, len(symbols))
	for _, sym := range symbols {
		res := updateResult{Symbol: sym}
		d, err := storage.Load(sym)
		if err != nil || d == nil {
			res.Status = "error: not found"
			results = append(results, res)
			continue
		}
		before := len(d.Prices)
		d.Prices = dropHolidayFillers(d.Prices) // also cleans bars stored before the filter existed
		removed := before - len(d.Prices)
		res.Status = fmt.Sprintf("removed %d holiday bars", removed)
		if len(d.Prices) == 0 || d.Prices[0].Date > from {
			prices, _, err := fetcher.Fetch(sym, historyStart)
			if err != nil {
				res.Status = "error: " + err.Error()
				results = append(results, res)
				continue
			}
			res.Added = mergePrices(d, dropHolidayFillers(prices))
		}
		fixed, repErr := repairSplits(sym, d, fetchFrom)
		if fixed {
			res.Status += fmt.Sprintf(", fixed %d split(s) (%s)", len(d.Adjustments), d.Adjustments[len(d.Adjustments)-1].Method)
		}
		if repErr != nil {
			res.Status += ", split repair: " + repErr.Error()
		}
		if res.Added > 0 || removed > 0 || fixed {
			if err := storage.Save(d); err != nil {
				res.Status = "error: " + err.Error()
			}
		}
		if len(d.Prices) > 0 {
			res.Status += ", from " + d.Prices[0].Date
		}
		if d != nil {
			res.Total = len(d.Prices)
		}
		results = append(results, res)
	}
	respond(w, 200, true, fmt.Sprintf("backfilled %d stocks", len(results)), results)
}

// doUpdate fetches new prices for a symbol and appends them to the saved file.
// Returns the number of rows added, the updated StockData, a status message, and any error.
func doUpdate(symbol string) (added int, data *models.StockData, msg string, err error) {
	existing, err := storage.Load(symbol)
	if err != nil {
		return
	}
	if existing == nil {
		err = fmt.Errorf("stock %s not found — add it first with POST /api/stocks", symbol)
		return
	}

	// Determine the start date for the incremental fetch.
	// Re-fetch from the last stored date (not +1) so a partial intraday candle
	// saved earlier gets refreshed with final values.
	var from time.Time
	if len(existing.Prices) > 0 {
		lastDate, _ := time.Parse("2006-01-02", existing.Prices[len(existing.Prices)-1].Date)
		from = lastDate
	} else {
		from = time.Now().AddDate(-1, 0, 0)
	}

	today := time.Now().Truncate(24 * time.Hour)
	if from.After(today) {
		msg = "already up to date"
		data = existing
		return
	}

	newPrices, _, fetchErr := fetcher.Fetch(symbol, from)
	if fetchErr != nil {
		err = fmt.Errorf("fetch error: %w", fetchErr)
		data = existing
		return
	}
	newPrices = dropHolidayFillers(newPrices)

	added = mergePrices(existing, newPrices)

	// Unadjusted split in stored bars? (no-op, no fetch, when no impossible move exists)
	_, repErr := repairSplits(symbol, existing, fetchFrom)

	existing.LastUpdated = time.Now().Format("2006-01-02")

	if err = storage.Save(existing); err != nil {
		data = existing
		return
	}

	data = existing
	msg = fmt.Sprintf("added %d new data points", added)
	if repErr != nil {
		msg += "; split repair: " + repErr.Error()
	}
	return
}

// ─── GET /api/stocks/{symbol}/export.csv ─────────────────────────────────────

func (h *Handler) ExportCSV(w http.ResponseWriter, r *http.Request) {
	symbol := canonicalSymbol(mux.Vars(r)["symbol"])
	data, err := storage.Load(symbol)
	if err != nil {
		http.Error(w, err.Error(), 500)
		return
	}
	if data == nil {
		http.Error(w, "stock not found", 404)
		return
	}

	w.Header().Set("Content-Type", "text/csv")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s.csv"`, symbol))

	fmt.Fprintf(w, "Date,Open,High,Low,Close,Volume\n")
	for _, p := range data.Prices {
		fmt.Fprintf(w, "%s,%.0f,%.0f,%.0f,%.0f,%d\n",
			p.Date, p.Open, p.High, p.Low, p.Close, p.Volume)
	}
}

var reSymbol = regexp.MustCompile(`^[A-Za-z0-9]{1,12}(\.[Jj][Kk])?$`)

// ValidateSymbol rejects a {symbol} path var that isn't a plain ticker, so it
// can never smuggle path separators into filepath.Join(dataDir, symbol+".json").
func ValidateSymbol(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if s, ok := mux.Vars(r)["symbol"]; ok && !reSymbol.MatchString(s) {
			respond(w, 400, false, "kode saham tidak valid", nil)
			return
		}
		next.ServeHTTP(w, r)
	})
}
