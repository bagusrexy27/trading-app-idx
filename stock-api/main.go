package main

import (
	"bufio"
	"crypto/subtle"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/gorilla/mux"
	"stock-api/handlers"
	"stock-api/storage"
)

// ── Request logging middleware (Gin / Fiber style with ANSI colors) ──────────

const (
	cReset    = "\033[0m"
	cBold     = "\033[1m"
	cDim      = "\033[2m"
	cFgBlack  = "\033[30m"
	cFgWhite  = "\033[97m"
	cBgGreen  = "\033[42m"
	cBgYellow = "\033[43m"
	cBgRed    = "\033[41m"
	cBgCyan   = "\033[46m"
	cBgBlue   = "\033[44m"
	cBgMag    = "\033[45m"
	cFgGreen  = "\033[32m"
	cFgYellow = "\033[33m"
	cFgRed    = "\033[31m"
	cFgCyan   = "\033[36m"
	cFgBlue   = "\033[34m"
	cFgMag    = "\033[35m"
	cFgGray   = "\033[90m"
)

type statusRecorder struct {
	http.ResponseWriter
	status int
	bytes  int
}

func (r *statusRecorder) WriteHeader(status int) {
	r.status = status
	r.ResponseWriter.WriteHeader(status)
}

func (r *statusRecorder) Write(b []byte) (int, error) {
	n, err := r.ResponseWriter.Write(b)
	r.bytes += n
	return n, err
}

// statusColor — Gin-style background color per status range
func statusColor(s int) string {
	switch {
	case s >= 200 && s < 300:
		return cBgGreen + cFgBlack
	case s >= 300 && s < 400:
		return cBgCyan + cFgBlack
	case s >= 400 && s < 500:
		return cBgYellow + cFgBlack
	default:
		return cBgRed + cFgWhite
	}
}

// methodColor — color per HTTP verb
func methodColor(m string) string {
	switch m {
	case "GET":
		return cBgBlue + cFgWhite
	case "POST":
		return cBgCyan + cFgBlack
	case "PUT":
		return cBgYellow + cFgBlack
	case "DELETE":
		return cBgRed + cFgWhite
	case "PATCH":
		return cBgGreen + cFgBlack
	default:
		return cBgMag + cFgWhite
	}
}

// formatLatency — human-readable µs / ms / s
func formatLatency(d time.Duration) string {
	switch {
	case d < time.Microsecond:
		return fmt.Sprintf("%dns", d.Nanoseconds())
	case d < time.Millisecond:
		return fmt.Sprintf("%.1fµs", float64(d.Nanoseconds())/1000)
	case d < time.Second:
		return fmt.Sprintf("%.2fms", float64(d.Nanoseconds())/1e6)
	default:
		return fmt.Sprintf("%.2fs", d.Seconds())
	}
}

// clientIP — extract caller IP, prefer X-Forwarded-For / X-Real-IP
func clientIP(r *http.Request) string {
	if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
		if i := strings.Index(xff, ","); i > 0 {
			return strings.TrimSpace(xff[:i])
		}
		return strings.TrimSpace(xff)
	}
	if xr := r.Header.Get("X-Real-IP"); xr != "" {
		return xr
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

// logger logs every /api/* request in Gin/Fiber-style colored format.
// Static asset requests are skipped to keep terminal readable.
func logger(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		rec := &statusRecorder{ResponseWriter: w, status: 200}
		next.ServeHTTP(rec, r)

		if !strings.HasPrefix(r.URL.Path, "/api/") {
			return
		}

		dur := time.Since(start)
		ts := start.Format("15:04:05")
		ip := clientIP(r)
		path := r.URL.Path
		if r.URL.RawQuery != "" {
			path += "?" + r.URL.RawQuery
		}

		fmt.Fprintf(os.Stdout,
			"%s[API]%s %s%s%s %s %s %3d %s %s%9s%s %s│%s %s%-15s%s %s%-7s%s %s\n",
			cFgMag, cReset,
			cFgGray, ts, cReset,
			cFgGray+"│"+cReset,
			statusColor(rec.status), rec.status, cReset,
			cBold, formatLatency(dur), cReset,
			cFgGray, cReset,
			cFgCyan, ip, cReset,
			methodColor(r.Method), " "+r.Method+" ", cReset,
			path,
		)
	})
}

// loadEnv reads key=value pairs from a .env file into the process environment.
func loadEnv(path string) {
	f, err := os.Open(path)
	if err != nil {
		return // no .env file is fine
	}
	defer f.Close()
	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		parts := strings.SplitN(line, "=", 2)
		if len(parts) == 2 {
			key := strings.TrimSpace(parts[0])
			val := strings.TrimSpace(parts[1])
			if os.Getenv(key) == "" { // don't override real env vars
				os.Setenv(key, val)
			}
		}
	}
}

// ── Data seeding ────────────────────────────────────────────────────────────

// seedDataDir copies the snapshot baked into the image into DATA_DIR the first
// time a fresh Fly volume is mounted. No-op locally, where SEED_DIR is unset.
func seedDataDir() {
	src := os.Getenv("SEED_DIR")
	if src == "" {
		return
	}
	// Look for OHLCV, not for an empty directory: a freshly created Fly volume
	// is ext4, so it already holds lost+found and would never look "empty".
	existing, err := filepath.Glob(filepath.Join(storage.DataDir, "*.json"))
	if err != nil {
		log.Printf("seed: cannot scan %s: %v", storage.DataDir, err)
		return
	}
	if len(existing) > 0 {
		return // already populated
	}
	if err := os.CopyFS(storage.DataDir, os.DirFS(src)); err != nil {
		log.Printf("seed %s -> %s failed: %v", src, storage.DataDir, err)
		return
	}
	log.Printf("seeded %s from %s", storage.DataDir, src)
}

// limitBody caps request bodies; the largest legit one is a PDF report (32 MB form).
func limitBody(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		r.Body = http.MaxBytesReader(w, r.Body, 40<<20)
		next.ServeHTTP(w, r)
	})
}

// ── Basic auth ──────────────────────────────────────────────────────────────

// basicAuth guards everything when AUTH_USER and AUTH_PASS are both set.
// Unset (the local single-user default) leaves the server open as before —
// loudly, because an open server also exposes every DELETE and the PDF upload.
func basicAuth(next http.Handler) http.Handler {
	user, pass := os.Getenv("AUTH_USER"), os.Getenv("AUTH_PASS")
	if (user == "" || pass == "") && os.Getenv("FLY_APP_NAME") != "" {
		// Public hostname: a typo'd secret name must not ship an open server.
		log.Fatal("AUTH_USER/AUTH_PASS unset on Fly — refusing to start an open server (fly secrets set AUTH_USER=... AUTH_PASS=...)")
	}
	if user == "" || pass == "" {
		log.Printf("%s⚠ AUTH_USER/AUTH_PASS unset — every route is open, including DELETE and report upload%s", cFgYellow, cReset)
		return next
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		u, p, ok := r.BasicAuth()
		userOK := subtle.ConstantTimeCompare([]byte(u), []byte(user)) == 1
		passOK := subtle.ConstantTimeCompare([]byte(p), []byte(pass)) == 1
		if !ok || !userOK || !passOK {
			w.Header().Set("WWW-Authenticate", `Basic realm="IDX Analyzer"`)
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func main() {
	log.SetFlags(0) // ditch default 'YYYY/MM/DD HH:MM:SS' prefix — our middleware prints its own timestamp
	loadEnv(".env")
	seedDataDir()
	handlers.StartAutoUpdate()
	h := handlers.New()
	a := handlers.NewAnalysis()
	ai := handlers.NewAI()
	br := handlers.NewBroker()

	r := mux.NewRouter()
	api := r.PathPrefix("/api").Subrouter()
	api.Use(handlers.ValidateSymbol)

	// ── Stock data endpoints ──────────────────────────────────────────────────
	api.HandleFunc("/stocks", h.ListStocks).Methods("GET")
	api.HandleFunc("/stocks", h.AddStock).Methods("POST")
	api.HandleFunc("/stocks/update-all", h.UpdateAllStocks).Methods("POST")
	api.HandleFunc("/stocks/backfill", h.BackfillStocks).Methods("POST")
	api.HandleFunc("/stocks/{symbol}", h.GetStock).Methods("GET")
	api.HandleFunc("/stocks/{symbol}", h.DeleteStock).Methods("DELETE")
	api.HandleFunc("/logo/{symbol}", handlers.Logo).Methods("GET")
	api.HandleFunc("/stocks/{symbol}/latest", h.GetLatest).Methods("GET")
	api.HandleFunc("/stocks/{symbol}/update", h.UpdateStock).Methods("POST")
	api.HandleFunc("/stocks/{symbol}/export.csv", h.ExportCSV).Methods("GET")
	api.HandleFunc("/stocks/{symbol}/reports", handlers.ListReports).Methods("GET")
	api.HandleFunc("/stocks/{symbol}/reports", handlers.UploadReport).Methods("POST")
	api.HandleFunc("/stocks/{symbol}/reports/{id}", handlers.DeleteReport).Methods("DELETE")
	api.HandleFunc("/stocks/{symbol}/reports/{id}/analyze", handlers.AnalyzeReport).Methods("POST")
	api.HandleFunc("/stocks/{symbol}/fundamental", handlers.GetFundamental).Methods("GET")
	api.HandleFunc("/stocks/{symbol}/fundamental", handlers.SaveFundamental).Methods("POST")
	api.HandleFunc("/dividends", handlers.GetDividends).Methods("GET")
	api.HandleFunc("/dividends", handlers.SaveDividends).Methods("POST")
	api.HandleFunc("/research/rapor", handlers.GetRapor).Methods("GET")
	api.HandleFunc("/research/status", handlers.GetResearchStatus).Methods("GET")
	api.HandleFunc("/system-status", handlers.GetSystemStatus).Methods("GET")
	api.HandleFunc("/research/portofolio", handlers.GetPortofolio).Methods("GET")

	// ── Analysis endpoints ────────────────────────────────────────────────────
	api.HandleFunc("/analysis/{symbol}/summary", a.Summary).Methods("GET")
	api.HandleFunc("/analysis/{symbol}/indicators", a.Indicators).Methods("GET")
	api.HandleFunc("/analysis/{symbol}/sma", a.SMA).Methods("GET")
	api.HandleFunc("/analysis/{symbol}/ema", a.EMA).Methods("GET")
	api.HandleFunc("/analysis/{symbol}/rsi", a.RSI).Methods("GET")
	api.HandleFunc("/analysis/{symbol}/macd", a.MACD).Methods("GET")
	api.HandleFunc("/analysis/{symbol}/bollinger", a.Bollinger).Methods("GET")
	api.HandleFunc("/analysis/{symbol}/stochastic", a.Stochastic).Methods("GET")
	api.HandleFunc("/analysis/{symbol}/atr", a.ATR).Methods("GET")
	api.HandleFunc("/analysis/{symbol}/obv", a.OBV).Methods("GET")
	api.HandleFunc("/analysis/{symbol}/ai", ai.Analyze).Methods("GET")
	api.HandleFunc("/analysis/{symbol}/adx", a.ADX).Methods("GET")
	api.HandleFunc("/analysis/{symbol}/vwap", a.VWAP).Methods("GET")
	api.HandleFunc("/analysis/{symbol}/sar", a.SAR).Methods("GET")
	api.HandleFunc("/analysis/{symbol}/ichimoku", a.Ichimoku).Methods("GET")
	api.HandleFunc("/analysis/{symbol}/fibonacci", a.Fibonacci).Methods("GET")
	api.HandleFunc("/analysis/{symbol}/fvg", a.FVG).Methods("GET")
	api.HandleFunc("/analysis/{symbol}/avwap", a.AVWAP).Methods("GET")
	api.HandleFunc("/analysis/{symbol}/pivots", a.Pivots).Methods("GET")
	api.HandleFunc("/analysis/{symbol}/levels", a.KeyLevels).Methods("GET")
	api.HandleFunc("/analysis/{symbol}/amd", a.AMD).Methods("GET")
	api.HandleFunc("/analysis/{symbol}/adline", a.ADLine).Methods("GET")
	api.HandleFunc("/analysis/{symbol}/cmf", a.CMF).Methods("GET")
	api.HandleFunc("/analysis/{symbol}/mfi", a.MFI).Methods("GET")
	api.HandleFunc("/analysis/{symbol}/decision", a.Decision).Methods("GET")
	api.HandleFunc("/analysis/{symbol}/decision-backtest", a.DecisionBacktest).Methods("GET")
	api.HandleFunc("/overview", a.Overview).Methods("GET")
	api.HandleFunc("/advisor/screen", a.AdvisorScreen).Methods("GET")
	api.HandleFunc("/calibration", a.Calibration).Methods("GET")
	api.HandleFunc("/session", a.Session).Methods("GET")
	api.HandleFunc("/ihsg", h.IHSG).Methods("GET")

	// ── Broker / Bandar endpoints ─────────────────────────────────────────────
	api.HandleFunc("/broker/{symbol}", br.Get).Methods("GET")
	api.HandleFunc("/broker/{symbol}", br.Delete).Methods("DELETE")
	api.HandleFunc("/broker/{symbol}/summary", br.Summary).Methods("GET")
	api.HandleFunc("/broker/{symbol}/mock", br.Mock).Methods("POST")

	// ── Serve React UI from ./static (production build) ───────────────────────
	// Vite puts a content hash in every /assets/ file name, so those never change: cache them for a year.
	// Everything else (index.html) must revalidate, or a browser keeps an old index.html pointing at the
	// previous build's JS after `npm run build` (no Cache-Control = heuristic caching).
	static := http.FileServer(http.Dir("./static"))
	r.PathPrefix("/").Handler(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		if strings.HasPrefix(req.URL.Path, "/assets/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			w.Header().Set("Cache-Control", "no-cache")
		}
		static.ServeHTTP(w, req)
	}))

	fmt.Println()
	fmt.Println(cBold + cFgCyan + "  ╭──────────────────────────────────────────────────╮" + cReset)
	fmt.Println(cBold + cFgCyan + "  │ " + cFgMag + "IDX Stock Analyzer" + cReset + cBold + cFgCyan + " · API + UI server          │" + cReset)
	fmt.Println(cBold + cFgCyan + "  ╰──────────────────────────────────────────────────╯" + cReset)
	fmt.Println(cFgGray + "    server   " + cReset + "→ " + cFgGreen + "http://localhost:" + storage.EnvOr("PORT", "1111") + cReset)
	fmt.Println(cFgGray + "    data     " + cReset + "→ " + storage.DataDir + "/")
	fmt.Println(cFgGray + "    ui (dev) " + cReset + "→ " + cFgGreen + "http://localhost:5173" + cReset + cFgGray + "  (npm run dev inside ui/)" + cReset)
	fmt.Println(cFgGray + "    logging  " + cReset + "→ enabled for /api/* (Gin-style)")
	fmt.Println()
	srv := &http.Server{
		Addr:              ":" + storage.EnvOr("PORT", "1111"),
		Handler:           logger(basicAuth(limitBody(r))),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       2 * time.Minute, // PDF upload
		// ponytail: generous because update-all walks ~90 stocks sequentially; shrink if it goes async.
		WriteTimeout: 10 * time.Minute,
		IdleTimeout:  2 * time.Minute,
	}
	log.Fatal(srv.ListenAndServe())
}
