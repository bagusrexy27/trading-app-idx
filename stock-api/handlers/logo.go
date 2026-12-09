package handlers

import (
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/mux"

	"stock-api/storage"
)

// logoURL is the upstream template; %s is replaced by the bare ticker. Var so tests can redirect it.
var logoURL = "https://financialmodelingprep.com/image-stock/%s.JK.png"

const (
	logoMaxBytes = 512 << 10
	logoNoneTTL  = 30 * 24 * time.Hour
)

// ponytail: one global mutex serialises logo fetches (10 s worst case each); per-symbol locks if cold-cache bursts matter.
var logoMu sync.Mutex

// Logo — GET /api/logo/{symbol}: cached emiten logo PNG; 404 when upstream has none.
func Logo(w http.ResponseWriter, r *http.Request) {
	sym := strings.ToUpper(strings.TrimSuffix(strings.ToUpper(mux.Vars(r)["symbol"]), ".JK"))
	if !reSymbol.MatchString(sym) { // ValidateSymbol already guards the route; keep the file path safe on its own
		respond(w, 400, false, "kode saham tidak valid", nil)
		return
	}
	dir := filepath.Join(storage.DataDir, "logos")
	png, none := filepath.Join(dir, sym+".png"), filepath.Join(dir, sym+".none")

	serve := func() bool {
		b, err := os.ReadFile(png)
		if err != nil {
			return false
		}
		w.Header().Set("Content-Type", "image/png")
		w.Header().Set("Cache-Control", "public, max-age=604800")
		w.Write(b)
		return true
	}
	missing := func() bool {
		st, err := os.Stat(none)
		return err == nil && time.Since(st.ModTime()) < logoNoneTTL
	}
	if serve() {
		return
	}
	if missing() {
		respond(w, 404, false, "logo tidak ada", nil)
		return
	}

	logoMu.Lock()
	// re-check: another request may have filled the cache while we waited
	if serve() {
		logoMu.Unlock()
		return
	}
	if missing() {
		logoMu.Unlock()
		respond(w, 404, false, "logo tidak ada", nil)
		return
	}
	body, gone := fetchLogo(strings.Replace(logoURL, "%s", sym, 1))
	os.MkdirAll(dir, 0755)
	if body == nil {
		if gone { // only a definite "no logo" is remembered; timeouts/5xx retry next request
			os.WriteFile(none, nil, 0644)
		}
		logoMu.Unlock()
		respond(w, 404, false, "logo tidak ada", nil)
		return
	}
	tmp := png + ".tmp"
	ok := os.WriteFile(tmp, body, 0644) == nil && os.Rename(tmp, png) == nil
	logoMu.Unlock()
	if !ok {
		respond(w, 500, false, "gagal menyimpan logo", nil)
		return
	}
	w.Header().Set("Content-Type", "image/png")
	w.Header().Set("Cache-Control", "public, max-age=604800")
	w.Write(body)
}

// fetchLogo returns the image bytes, or nil. gone = upstream answered and has no usable logo
// (404, non-image, empty/oversize); false for network errors and other statuses (transient).
func fetchLogo(url string) (body []byte, gone bool) {
	req, err := http.NewRequest("GET", url, nil)
	if err != nil {
		return nil, false
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (compatible; stock-api)")
	resp, err := (&http.Client{Timeout: 10 * time.Second}).Do(req)
	if err != nil {
		return nil, false
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return nil, true
	}
	if resp.StatusCode != 200 {
		return nil, false
	}
	if !strings.HasPrefix(resp.Header.Get("Content-Type"), "image/") {
		return nil, true
	}
	b, err := io.ReadAll(io.LimitReader(resp.Body, logoMaxBytes+1))
	if err != nil {
		return nil, false
	}
	if len(b) == 0 || len(b) > logoMaxBytes {
		return nil, true
	}
	return b, false
}
