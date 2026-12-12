package handlers

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gorilla/mux"
)

func TestAnalyzeReportUnknownID(t *testing.T) {
	oldBase, oldSpawn := reportsBase, spawnClaude
	reportsBase = t.TempDir()
	called := false
	spawnClaude = func(string, string) { called = true }
	defer func() { reportsBase, spawnClaude = oldBase, oldSpawn }()

	rt := mux.NewRouter()
	rt.HandleFunc("/stocks/{symbol}/reports/{id}/analyze", AnalyzeReport).Methods("POST")
	rec := httptest.NewRecorder()
	rt.ServeHTTP(rec, httptest.NewRequest("POST", "/stocks/BBCA/reports/nope.pdf/analyze", nil))
	if rec.Code != http.StatusNotFound {
		t.Fatalf("status %d, want 404", rec.Code)
	}
	if called {
		t.Fatal("spawn must not run")
	}
}

func TestSafeReportName(t *testing.T) {
	cases := map[string]string{
		`laporan 2025 & "x".pdf`: `laporan_2025____x_.pdf`,
		`LK_Q3-2026.pdf`:         `LK_Q3-2026.pdf`,
		`a|b^c%d.pdf`:            `a_b_c_d.pdf`,
	}
	for in, want := range cases {
		if got := safeReportName(in); got != want {
			t.Errorf("safeReportName(%q) = %q, want %q", in, got, want)
		}
	}
}
