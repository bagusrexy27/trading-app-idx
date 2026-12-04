package handlers

import (
	"fmt"
	"math"
	"sort"
	"time"

	"stock-api/fetcher"
	"stock-api/models"
)

// Yahoo split-adjusts its whole history after a split / reverse split / rights
// issue, but the incremental updater only re-fetches from the last stored date,
// so older stored bars stay unadjusted. A one-day close ratio outside
// [splitLow, splitHigh] is impossible on IDX (price limits) = unadjusted action.
// Mirrors research/porto/splits.py.
const (
	splitLow  = 0.70
	splitHigh = 1.40
)

type splitMove struct {
	Date      string
	PrevClose float64
	Close     float64
	Ratio     float64
}

// fetchFrom is the production fetcher for repairSplits.
func fetchFrom(sym string, from time.Time) ([]models.StockPrice, error) {
	ps, _, err := fetcher.Fetch(sym, from)
	return ps, err
}

func splitMoves(prices []models.StockPrice) []splitMove {
	var out []splitMove
	for i := 1; i < len(prices); i++ {
		prev, c := prices[i-1].Close, prices[i].Close
		if prev <= 0 {
			continue
		}
		if r := c / prev; r < splitLow || r > splitHigh {
			out = append(out, splitMove{prices[i].Date, prev, c, r})
		}
	}
	return out
}

// ratioAdjust back-adjusts in place: every bar before an event date gets OHLC x ratio
// and volume / ratio, so the event-day return is 0%. Events compound (latest to
// earliest); the date set is unchanged.
// Prices stay fractional like Yahoo's adjusted history: rounding a cheap stock's
// adjusted bars (60 x 0.1 = 6) can create a new out-of-band move, which would
// re-trigger the repair on every update and compound the ratio.
func ratioAdjust(prices []models.StockPrice, moves []splitMove) {
	ms := append([]splitMove(nil), moves...)
	sort.Slice(ms, func(i, j int) bool { return ms[i].Date > ms[j].Date })
	for _, m := range ms {
		for i := range prices {
			p := &prices[i]
			if p.Date >= m.Date {
				continue
			}
			p.Open *= m.Ratio
			p.High *= m.Ratio
			p.Low *= m.Ratio
			p.Close *= m.Ratio
			p.Volume = int64(math.Round(float64(p.Volume) / m.Ratio))
		}
	}
}

// alignYahoo returns Yahoo's bars on the stored dates plus any newer Yahoo bars.
// A stored date Yahoo lacks keeps the stored bar (volume as is), OHLC scaled by
// the Yahoo/stored close ratio of the nearest earlier common date (later if none).
func alignYahoo(stored, yahoo []models.StockPrice) []models.StockPrice {
	y := make(map[string]models.StockPrice, len(yahoo))
	for _, p := range yahoo {
		y[p.Date] = p
	}
	factor := make([]float64, len(stored)) // 0 = no common date yet
	last := 0.0
	for i, p := range stored {
		if yp, ok := y[p.Date]; ok && p.Close > 0 && yp.Close > 0 {
			last = yp.Close / p.Close
		}
		factor[i] = last
	}
	for i := len(stored) - 1; i >= 0; i-- { // bfill the leading gap
		if factor[i] == 0 {
			for j := i + 1; j < len(stored); j++ {
				if factor[j] != 0 {
					factor[i] = factor[j]
					break
				}
			}
		}
	}
	out := make([]models.StockPrice, 0, len(yahoo))
	for i, p := range stored {
		if yp, ok := y[p.Date]; ok {
			out = append(out, yp)
			continue
		}
		k := factor[i]
		if k == 0 {
			k = 1
		}
		p.Open, p.High, p.Low, p.Close = p.Open*k, p.High*k, p.Low*k, p.Close*k
		out = append(out, p)
	}
	lastDate := ""
	if n := len(stored); n > 0 {
		lastDate = stored[n-1].Date
	}
	for _, yp := range yahoo {
		if yp.Date > lastDate {
			out = append(out, yp)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Date < out[j].Date })
	return out
}

func recordAdjustment(d *models.StockData, m splitMove, method, note string) {
	for _, x := range d.Adjustments {
		if x.Date == m.Date && x.Method == method {
			return
		}
	}
	d.Adjustments = append(d.Adjustments, models.Adjustment{
		Date: m.Date, Ratio: m.Ratio, Method: method, AppliedAt: time.Now().Format("2006-01-02"),
		PrevClose: m.PrevClose, Close: m.Close, Note: note,
	})
}

// repairSplits fixes unadjusted corporate actions in d.Prices: Yahoo's adjusted
// history when it shows no jump at the flagged dates, else back-adjust by the
// observed ratio. A fetch error still ratio-adjusts and is returned wrapped.
func repairSplits(sym string, d *models.StockData, fetch func(string, time.Time) ([]models.StockPrice, error)) (changed bool, err error) {
	moves := splitMoves(d.Prices)
	if len(moves) == 0 {
		return false, nil
	}
	note := "riwayat Yahoo juga memuat lonjakan ini"
	yahoo, ferr := fetch(sym, historyStart)
	if ferr != nil {
		err = fmt.Errorf("split repair %s: fetch: %w", sym, ferr)
		note = "fetch Yahoo gagal: " + ferr.Error()
	} else {
		yahoo = dropHolidayFillers(yahoo)
		flagged := make(map[string]bool, len(moves))
		for _, m := range moves {
			flagged[m.Date] = true
		}
		cand := alignYahoo(d.Prices, yahoo)
		ok := len(yahoo) > 0 && len(cand) > 0
		for _, m := range splitMoves(cand) {
			if flagged[m.Date] {
				ok = false
			}
		}
		if ok {
			a, _ := time.Parse("2006-01-02", d.Prices[0].Date)
			b, _ := time.Parse("2006-01-02", yahoo[0].Date)
			ok = math.Abs(a.Sub(b).Hours()) <= 7*24
		}
		if ok {
			d.Prices = cand
			for _, m := range moves {
				recordAdjustment(d, m, "yahoo", "")
			}
			return true, nil
		}
	}
	ratioAdjust(d.Prices, moves)
	for _, m := range moves {
		recordAdjustment(d, m, "ratio", note)
	}
	return true, err
}
