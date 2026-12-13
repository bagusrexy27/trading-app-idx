package handlers

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"sort"

	"stock-api/storage"
)

// portofolioDir holds the murah+sehat picks written by `python research/portofolio.py picks`
// (one JSON per data date, named YYYY-MM-DD). The newest one is served.
var portofolioDir = storage.EnvOr("PORTOFOLIO_DIR", filepath.Join("research", "portofolio", "picks"))

// GetPortofolio — GET /api/research/portofolio: the latest picks file, as-is.
func GetPortofolio(w http.ResponseWriter, r *http.Request) {
	files, _ := filepath.Glob(filepath.Join(portofolioDir, "*.json"))
	if len(files) == 0 {
		respond(w, 404, false, "Daftar kandidat jangka panjang belum dibuat — jalankan `python research/portofolio.py picks` dari stock-api/", nil)
		return
	}
	sort.Strings(files) // YYYY-MM-DD names: last = newest
	b, err := os.ReadFile(files[len(files)-1])
	if err != nil {
		respond(w, 500, false, err.Error(), nil)
		return
	}
	respond(w, 200, true, "", json.RawMessage(b))
}
