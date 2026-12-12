package handlers

import (
	"fmt"
	"math"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/gorilla/mux"
	"stock-api/analysis"
	"stock-api/models"
)

// decimalDot matches a dot followed by exactly 1–2 digits (a %.1f/%.2f
// decimal). Three digits after a dot is an id-ID thousands separator.
var decimalDot = regexp.MustCompile(`(\d)\.(\d{1,2})(\D|$)`)

// idDecimal shows notes built with Go's %.1f ("0.9 ATR", "syarat 0–1.5")
// with the id-ID decimal comma. Display only — analysis notes are unchanged.
// Mirrors idDecimal in ui/src/utils.js.
func idDecimal(s string) string {
	return decimalDot.ReplaceAllString(s, "$1,$2$3")
}

// AIHandler handles analysis endpoints.
type AIHandler struct{}

func NewAI() *AIHandler { return &AIHandler{} }

// ── GET /api/analysis/{symbol}/ai ─────────────────────────────────────────────
//
// "Ulasan otomatis": a rule-based write-up in the same language as the Saran
// verdict (EMA trend set, the 4 checks, ATR plan, support/resistance from the
// decision). No indicator votes, no recommendation — the Saran rule is the
// only verdict and is still under forward test.

func (h *AIHandler) Analyze(w http.ResponseWriter, r *http.Request) {
	symbol := canonicalSymbol(mux.Vars(r)["symbol"])
	prices, ok := loadPrices(w, symbol)
	if !ok {
		return
	}

	if len(prices) < 30 {
		respond(w, 422, false, "butuh minimal 30 bar data untuk analisa", nil)
		return
	}

	latest := prices[len(prices)-1]
	dec := decide(symbol, prices)

	// Everything below uses final candles only, same as decide() (K-11).
	fp := finalPrices(symbol, prices, nowFn())
	if len(fp) == 0 {
		fp = prices
	}
	in := aiInput{
		Symbol:  symbol,
		Close:   fp[len(fp)-1].Close,
		EMA10:   lastPoint(analysis.EMA(fp, 10)),
		EMA20:   lastPoint(analysis.EMA(fp, 20)),
		EMA50:   lastPoint(analysis.EMA(fp, 50)),
		EMA200:  lastPoint(analysis.EMA(fp, 200)),
		RSI:     lastPoint(analysis.RSI(fp, 14)),
		Pct5d:   pctBack(fp, 5),
		Pct1m:   pctBack(fp, 22),
		Dec:     dec,
		Pattern: candleInfo(fp),
		Reports: GetReportsText(symbol),
	}
	if c, regime := currentCalibration(); c != nil {
		in.Regime = regime
		in.Calib = lookupCalibration(c, regime, symbol, dec.Signal, fp)
	}

	respond(w, 200, true, "", map[string]interface{}{
		"symbol":    symbol,
		"date":      latest.Date,
		"close":     latest.Close,
		"signal":    dec.Signal,
		"analysis":  generateLocalAnalysis(in),
		"generated": time.Now().Format("15:04 WIB"),
	})
}

// pctBack is the % change of the last close vs the close n bars earlier.
func pctBack(prices []models.StockPrice, n int) float64 {
	if len(prices) <= n {
		return 0
	}
	ref := prices[len(prices)-1-n].Close
	if ref <= 0 {
		return 0
	}
	return analysis.R2((prices[len(prices)-1].Close - ref) / ref * 100)
}

// ── Rule-based write-up ───────────────────────────────────────────────────────

// realisticDownPct is the one-position-per-stock result of Tren naik while IHSG
// is below MA50 (research saransens 2026-12-09); same figure as REALISTIC_DOWN
// in the UI.
const realisticDownPct = -1.65

type aiInput struct {
	Symbol                      string
	Close                       float64
	EMA10, EMA20, EMA50, EMA200 float64
	RSI                         float64
	Pct5d, Pct1m                float64
	Dec                         analysis.Decision
	Pattern                     candlePattern
	Regime                      string // up | down | unknown | ""
	Calib                       *calibrationFor
	Reports                     string
}

// idNum formats like the UI's fmt: id-ID, dot thousands, comma decimals.
func idNum(v float64, dec int) string {
	s := fmt.Sprintf("%.*f", dec, math.Abs(v))
	intPart, frac := s, ""
	if i := strings.IndexByte(s, '.'); i >= 0 {
		intPart, frac = s[:i], s[i+1:]
	}
	var b strings.Builder
	for i, c := range intPart {
		if i > 0 && (len(intPart)-i)%3 == 0 {
			b.WriteByte('.')
		}
		b.WriteRune(c)
	}
	out := b.String()
	if frac != "" {
		out += "," + frac
	}
	if v < 0 && strings.Trim(out, "0.,") != "" {
		out = "−" + out
	}
	return out
}

// idPct is a signed percentage, U+2212 minus like the UI.
func idPct(v float64, dec int) string {
	s := idNum(v, dec)
	if v > 0 && !strings.HasPrefix(s, "−") {
		s = "+" + s
	}
	return s + "%"
}

// saranLabel is the descriptive verdict name (BUY→Tren naik …), same as the UI.
func saranLabel(signal string) string {
	switch signal {
	case "BUY", "STRONG_BUY":
		return "Tren naik"
	case "SELL", "STRONG_SELL":
		return "Tren turun"
	}
	return "Tunggu"
}

var reportLabelRe = regexp.MustCompile(`--- Laporan: (.+?) ---`)

func generateLocalAnalysis(in aiInput) string {
	var sb strings.Builder
	dec := in.Dec
	p := func(v float64) string { return idNum(v, 0) }
	label := saranLabel(dec.Signal)

	// ── 1. Kondisi tren ───────────────────────────────────────────────
	sb.WriteString("**Kondisi tren**\n")
	sb.WriteString(fmt.Sprintf("%s ditutup di %s. Tren pendek (EMA10 %s vs EMA20 %s): %s. Tren menengah (EMA20 %s vs EMA50 %s): %s.",
		in.Symbol, p(in.Close), p(in.EMA10), p(in.EMA20), dec.Trend.Short, p(in.EMA20), p(in.EMA50), dec.Trend.Medium))
	if in.EMA200 > 0 {
		sb.WriteString(fmt.Sprintf(" Tren panjang (EMA50 %s vs EMA200 %s): %s.", p(in.EMA50), p(in.EMA200), dec.Trend.Long))
	} else {
		sb.WriteString(fmt.Sprintf(" Tren panjang (EMA20 vs EMA50, data belum cukup untuk EMA200): %s.", dec.Trend.Long))
	}
	sb.WriteString(fmt.Sprintf(" RSI14 %s; perubahan harga 5 hari %s, 1 bulan %s.", idNum(in.RSI, 1), idPct(in.Pct5d, 1), idPct(in.Pct1m, 1)))
	if n := in.Pattern.Name; n != "" && n != "-" && in.Pattern.Description != "Tanpa pola khusus" {
		sb.WriteString(fmt.Sprintf(" Konteks saja, tidak masuk aturan Saran: candle terakhir %s.", n))
	}

	// ── 2. Syarat Saran ───────────────────────────────────────────────
	sb.WriteString("\n\n**Syarat Saran**\n")
	asOf := ""
	if dec.AsOf != "" {
		asOf = " per close " + dec.AsOf
	}
	var unmet, lines []string
	for _, c := range dec.Components {
		mark := "terpenuhi"
		if c.Score < 100 {
			mark = "belum terpenuhi"
			unmet = append(unmet, strings.ToLower(c.Name))
		}
		lines = append(lines, fmt.Sprintf("%s — %s (%s)", c.Name, mark, idDecimal(c.Note)))
	}
	sb.WriteString(fmt.Sprintf("Status Saran%s: %s.\n", asOf, label))
	sb.WriteString(strings.Join(lines, "\n"))
	switch {
	case dec.Signal == "BUY":
		sb.WriteString("\nKeempat syarat terpenuhi.")
	case dec.Signal == "SELL":
		sb.WriteString("\nTren pendek dan menengah sama-sama turun; ini deskripsi kondisi, bukan ajakan jual.")
	case len(unmet) > 0:
		sb.WriteString("\nBelum terpenuhi: " + strings.Join(unmet, ", ") + ".")
	}

	// ── 3. Rencana ────────────────────────────────────────────────────
	sb.WriteString("\n\n**Rencana**\n")
	if dec.Signal == "BUY" {
		t1 := 0.0
		if len(dec.TakeProfit) > 0 {
			t1 = dec.TakeProfit[0].Price
		}
		sb.WriteString(fmt.Sprintf("Rencana ATR terpasang: acuan %s, stop %s (−1,5 ATR), target %s (+3 ATR), R:R ≈ 1:%s karena aturan, bukan peluang. Belum terbukti; uji maju masih berjalan.",
			p(in.Close), p(dec.StopLoss), p(t1), idNum(dec.RiskReward, 1)))
	} else {
		sb.WriteString(fmt.Sprintf("Tidak ada rencana — status %s.", label))
	}

	// ── 4. Regime dan bukti ───────────────────────────────────────────
	sb.WriteString("\n\n**Regime dan bukti**\n")
	switch in.Regime {
	case "up":
		sb.WriteString("IHSG di atas MA50.")
	case "down":
		sb.WriteString("IHSG di bawah MA50.")
	default:
		sb.WriteString("Regime IHSG belum diketahui.")
	}
	if c := in.Calib; c != nil && c.CalibLookup != nil && c.Samples > 0 {
		sb.WriteString(fmt.Sprintf(" Rekam jejak historis status %s pada regime ini: rata-rata %s per transaksi setelah biaya, win rate %s, n = %s, horizon %d bar.",
			label, idPct(c.AvgPnLPct, 2), idNum(c.WinRate, 1)+"%", idNum(float64(c.Samples), 0), c.Horizon))
		if !c.Reliable {
			sb.WriteString(" Sampel masih sedikit.")
		}
		sb.WriteString(" Hari-hari berurutan saling tumpang tindih, jadi angka ini tampak lebih baik daripada kenyataan.")
	} else {
		sb.WriteString(" Rekam jejak historis belum tersedia.")
	}
	if dec.Signal == "BUY" && in.Regime == "down" {
		sb.WriteString(fmt.Sprintf(" Hitungan realistis satu posisi per saham (riset saransens 2026-12-09) saat IHSG di bawah MA50: %s per transaksi.", idPct(realisticDownPct, 2)))
	}
	// dec.Note is the RegimeWarnNote — the regime and its evidence are already
	// stated above, and its "lihat rekam jejak di bawah" points outside this panel.

	// ── 5. Level ──────────────────────────────────────────────────────
	sb.WriteString("\n\n**Level**\n")
	lvl := func(vals []float64) string {
		var out []string
		for i, v := range vals {
			if i >= 2 {
				break
			}
			d := 0.0
			if in.Close > 0 {
				d = (v - in.Close) / in.Close * 100
			}
			out = append(out, fmt.Sprintf("%s (%s)", p(v), idPct(d, 1)))
		}
		if len(out) == 0 {
			return "tidak ada"
		}
		return strings.Join(out, ", ")
	}
	sb.WriteString(fmt.Sprintf("Support (swing fraktal): %s\nResistance (swing fraktal): %s", lvl(dec.Support), lvl(dec.Resistance)))

	// ── 6. Valuasi ────────────────────────────────────────────────────
	if v := dec.Valuation; v != nil {
		sb.WriteString("\n\n**Valuasi**\n")
		sb.WriteString(fmt.Sprintf("PBV %s× vs rata-rata 3 tahun %s× (%s SD, zona %s). Info saja, tidak mengubah status Saran.",
			idNum(v.PBV, 2), idNum(v.Mean, 2), idNum(v.Z, 1), v.Zone))
		var failed []string
		for _, c := range v.Checks {
			if !c.Pass {
				failed = append(failed, c.Name)
			}
		}
		if len(failed) == 0 {
			sb.WriteString(" Lolos semua saringan kualitas.")
		} else {
			sb.WriteString(" Saringan kualitas yang belum lolos: " + strings.Join(failed, ", ") + ".")
		}
	}

	// ── 7. Fundamental (jika ada PDF) ─────────────────────────────────
	if in.Reports != "" {
		sb.WriteString("\n\n**Fundamental**\n")
		var names []string
		for _, m := range reportLabelRe.FindAllStringSubmatch(in.Reports, -1) {
			names = append(names, m[1])
		}
		src := "laporan yang diunggah"
		if len(names) > 0 {
			src = strings.Join(names, ", ")
		}
		sb.WriteString("Laporan keuangan tersedia untuk saham ini (sumber: " + src + "). Teks laporan dibaca sebagai konteks; angka fundamentalnya perlu diperiksa langsung di berkas tersebut dan tidak mengubah status Saran.")
	}

	return sb.String()
}
