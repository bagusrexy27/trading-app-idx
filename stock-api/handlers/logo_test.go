package handlers

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"

	"github.com/gorilla/mux"

	"stock-api/storage"
)

func logoReq(sym string) *httptest.ResponseRecorder {
	r := mux.NewRouter()
	api := r.PathPrefix("/api").Subrouter()
	api.Use(ValidateSymbol)
	api.HandleFunc("/logo/{symbol}", Logo).Methods("GET")
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest("GET", "/api/logo/"+sym, nil))
	return w
}

func TestLogo(t *testing.T) {
	oldDir, oldURL := storage.DataDir, logoURL
	defer func() { storage.DataDir, logoURL = oldDir, oldURL }()
	storage.DataDir = t.TempDir()
	dir := filepath.Join(storage.DataDir, "logos")
	os.MkdirAll(dir, 0755)

	var hits int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&hits, 1)
		if r.URL.Path == "/BUSY.JK.png" {
			http.Error(w, "busy", http.StatusServiceUnavailable)
			return
		}
		if r.URL.Path == "/GOTO.JK.png" {
			w.Header().Set("Content-Type", "image/png")
			w.Write([]byte("PNGDATA"))
			return
		}
		http.NotFound(w, r)
	}))
	defer srv.Close()
	logoURL = srv.URL + "/%s.JK.png"

	// cache hit: no network
	os.WriteFile(filepath.Join(dir, "BBCA.png"), []byte("cached"), 0644)
	if w := logoReq("bbca"); w.Code != 200 || w.Body.String() != "cached" ||
		w.Header().Get("Content-Type") != "image/png" || w.Header().Get("Cache-Control") != "public, max-age=604800" {
		t.Fatalf("hit: %d %q %v", w.Code, w.Body.String(), w.Header())
	}
	// negative marker: no network
	os.WriteFile(filepath.Join(dir, "CDIA.none"), nil, 0644)
	if w := logoReq("CDIA"); w.Code != 404 {
		t.Fatalf("none: %d", w.Code)
	}
	if hits != 0 {
		t.Fatalf("network used on hit/none: %d", hits)
	}
	// invalid symbol
	if w := logoReq("BAD-SYM"); w.Code != 400 {
		t.Fatalf("invalid: %d", w.Code)
	}
	// miss -> fetch -> cache (second call must not hit upstream)
	if w := logoReq("GOTO"); w.Code != 200 || w.Body.String() != "PNGDATA" {
		t.Fatalf("miss: %d %q", w.Code, w.Body.String())
	}
	if b, _ := os.ReadFile(filepath.Join(dir, "GOTO.png")); string(b) != "PNGDATA" {
		t.Fatal("not cached")
	}
	logoReq("GOTO")
	if hits != 1 {
		t.Fatalf("hits %d", hits)
	}
	// upstream 404 -> marker, then no refetch
	if w := logoReq("ZZZZ"); w.Code != 404 {
		t.Fatalf("404: %d", w.Code)
	}
	if _, err := os.Stat(filepath.Join(dir, "ZZZZ.none")); err != nil {
		t.Fatal("no marker")
	}
	logoReq("ZZZZ")
	if hits != 2 {
		t.Fatalf("hits %d", hits)
	}
	// upstream 503 (transient) -> 404 but no marker, so the next request retries
	if w := logoReq("BUSY"); w.Code != 404 {
		t.Fatalf("503: %d", w.Code)
	}
	if _, err := os.Stat(filepath.Join(dir, "BUSY.none")); err == nil {
		t.Fatal("transient error wrote a marker")
	}
	logoReq("BUSY")
	if hits != 4 {
		t.Fatalf("transient not retried, hits %d", hits)
	}
}
