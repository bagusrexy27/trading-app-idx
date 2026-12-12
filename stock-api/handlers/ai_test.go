package handlers

import (
	"math"
	"strings"
	"testing"

	"stock-api/analysis"
	"stock-api/models"
)

func aiFixturePrices() []models.StockPrice {
	var ps []models.StockPrice
	for i := 0; i < 260; i++ {
		c := 1000 + float64(i)*2 + 40*math.Sin(float64(i)/5)
		ps = append(ps, models.StockPrice{
			Date: "2026-01-01", Open: c - 3, High: c + 8, Low: c - 8, Close: math.Round(c), Volume: 1_000_000,
		})
	}
	return ps
}

func aiInputFrom(prices []models.StockPrice) aiInput {
	dec := analysis.Saran(prices)
	dec.AsOf = "2026-12-11"
	return aiInput{
		Symbol: "TEST", Close: prices[len(prices)-1].Close,
		EMA10: lastPoint(analysis.EMA(prices, 10)), EMA20: lastPoint(analysis.EMA(prices, 20)),
		EMA50: lastPoint(analysis.EMA(prices, 50)), EMA200: lastPoint(analysis.EMA(prices, 200)),
		RSI:   lastPoint(analysis.RSI(prices, 14)),
		Pct5d: pctBack(prices, 5), Pct1m: pctBack(prices, 22),
		Dec: dec, Pattern: candleInfo(prices), Regime: "up",
	}
}

var aiBanned = []string{"SMA", "golden cross", "Outlook", "Rekomendasi", "Bollinger", "Stochastic", "MACD"}

func assertAIText(t *testing.T, text string) {
	t.Helper()
	for _, w := range aiBanned {
		if strings.Contains(text, w) {
			t.Errorf("teks memuat %q:\n%s", w, text)
		}
	}
	for _, w := range []string{"**Kondisi tren**", "**Syarat Saran**", "**Rencana**", "**Regime dan bukti**", "**Level**",
		"EMA10", "EMA20", "EMA50", "EMA200", "Tren pendek naik", "Tren menengah naik", "Belum terlalu jauh", "RSI wajar",
		"swing fraktal", "per close 2026-12-11"} {
		if !strings.Contains(text, w) {
			t.Errorf("teks tidak memuat %q:\n%s", w, text)
		}
	}
}

func TestAINarrativeWait(t *testing.T) {
	in := aiInputFrom(aiFixturePrices())
	in.Dec.Signal = "WAIT"
	in.Reports = "\n\n--- Laporan: lk-2026.pdf ---\nisi"
	text := generateLocalAnalysis(in)
	assertAIText(t, text)
	if !strings.Contains(text, "Tidak ada rencana — status Tunggu.") {
		t.Errorf("WAIT harus tanpa rencana:\n%s", text)
	}
	if !strings.Contains(text, "lk-2026.pdf") {
		t.Errorf("sumber laporan tidak disebut:\n%s", text)
	}
	t.Log("\n" + text)
}

func TestAINarrativeBuyDownRegime(t *testing.T) {
	in := aiInputFrom(aiFixturePrices())
	in.Dec.Signal = "BUY"
	in.Dec.StopLoss, in.Dec.TakeProfit, in.Dec.RiskReward = 1500, []analysis.TPLevel{{Price: 1800, Portion: "100%"}}, 2
	in.Regime = "down"
	in.Dec.Note = analysis.RegimeWarnNote
	in.Calib = &calibrationFor{CalibLookup: &analysis.CalibLookup{Regime: "down", Signal: "BUY", Horizon: 20, Samples: 1234, WinRate: 41.5, AvgPnLPct: -0.8, Reliable: true}}
	in.Dec.Valuation = &analysis.Valuation{PBV: 1.2, Z: -0.8, Zone: "di bawah rata-rata",
		ValuationBand: analysis.ValuationBand{Mean: 1.5},
		Checks:        []analysis.Check{{Name: "Dividen ≥5%", Pass: false}, {Name: "ROE rata-rata >12%", Pass: true}}}
	text := generateLocalAnalysis(in)
	assertAIText(t, text)
	for _, w := range []string{"Tren naik", "R:R ≈ 1:2,0 karena aturan, bukan peluang", "−1,65%", "n = 1.234", "tumpang tindih", "Dividen ≥5%", "**Valuasi**"} {
		if !strings.Contains(text, w) {
			t.Errorf("teks tidak memuat %q:\n%s", w, text)
		}
	}
	t.Log("\n" + text)
}

func TestIDDecimal(t *testing.T) {
	cases := map[string]string{
		"0.9 ATR di atas EMA20 (syarat 0–1.5)": "0,9 ATR di atas EMA20 (syarat 0–1,5)",
		"RSI 62 (syarat 50–65)":                "RSI 62 (syarat 50–65)",
		"3.7% (12 bulan terakhir)":             "3,7% (12 bulan terakhir)",
		"close 7.200, PBV 1.52":                "close 7.200, PBV 1,52",
	}
	for in, want := range cases {
		if got := idDecimal(in); got != want {
			t.Errorf("idDecimal(%q) = %q, want %q", in, got, want)
		}
	}
}
