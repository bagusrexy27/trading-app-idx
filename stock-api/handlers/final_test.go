package handlers

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"stock-api/models"
	"stock-api/storage"
)

func TestFinalPrices(t *testing.T) {
	old := storage.DataDir
	storage.DataDir = t.TempDir()
	defer func() { storage.DataDir = old }()
	if err := storage.Save(&models.StockData{Symbol: "TEST", Prices: []models.StockPrice{{Date: "2026-12-02"}}}); err != nil {
		t.Fatal(err)
	}
	file := filepath.Join(storage.DataDir, "TEST.json")
	at := func(h, m int) time.Time { return time.Date(2026, 12, 3, h, m, 0, 0, wib) }
	bars := func(last string) []models.StockPrice {
		return []models.StockPrice{{Date: "2026-12-01"}, {Date: last}}
	}
	cases := []struct {
		name  string
		last  string
		now   time.Time
		mtime time.Time
		keep  bool
	}{
		{"yesterday kept", "2026-12-02", at(10, 0), at(9, 0), true},
		{"today before close dropped", "2026-12-03", at(10, 0), at(10, 0), false},
		{"today after close, stale file dropped", "2026-12-03", at(17, 0), at(15, 30), false},
		{"today after close, fresh file kept", "2026-12-03", at(17, 0), at(16, 30), true},
	}
	for _, c := range cases {
		if err := os.Chtimes(file, c.mtime, c.mtime); err != nil {
			t.Fatal(err)
		}
		got := finalPrices("TEST", bars(c.last), c.now)
		if (len(got) == 2) != c.keep {
			t.Errorf("%s: kept=%v want %v", c.name, len(got) == 2, c.keep)
		}
	}
}
