package models

// StockPrice holds OHLCV data for a single trading day.
type StockPrice struct {
	Date   string  `json:"date"`
	Open   float64 `json:"open"`
	High   float64 `json:"high"`
	Low    float64 `json:"low"`
	Close  float64 `json:"close"`
	Volume int64   `json:"volume"`
}

// StockData is the root structure stored per-stock JSON file.
type StockData struct {
	Symbol      string       `json:"symbol"`
	Exchange    string       `json:"exchange"`
	LastUpdated string       `json:"last_updated"`
	Prices      []StockPrice `json:"prices"`
	// Adjustments logs corporate-action repairs applied to stored bars (handlers/splits.go).
	Adjustments []Adjustment `json:"adjustments,omitempty"`
}

// Adjustment records one repaired corporate action: Method is "yahoo" (history
// replaced by Yahoo's adjusted bars) or "ratio" (stored bars scaled back).
type Adjustment struct {
	Date      string  `json:"date"`
	Ratio     float64 `json:"ratio"`
	Method    string  `json:"method"`
	AppliedAt string  `json:"applied_at"`
	PrevClose float64 `json:"prev_close,omitempty"` // raw stored close the day before Date (before repair)
	Close     float64 `json:"close,omitempty"`      // raw stored close on Date (before repair)
	Note      string  `json:"note,omitempty"`       // e.g. why Yahoo's history was not used
}
