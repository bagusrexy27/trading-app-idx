package handlers

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func withPortofolioDir(t *testing.T, dir string) {
	t.Helper()
	old := portofolioDir
	portofolioDir = dir
	t.Cleanup(func() { portofolioDir = old })
}

func TestGetPortofolioNewest(t *testing.T) {
	dir := t.TempDir()
	withPortofolioDir(t, dir)
	for name, body := range map[string]string{
		"2026-11-27.json": `{"date":"2026-11-27"}`,
		"2026-11-30.json": `{"date":"2026-11-30"}`,
	} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	rec := httptest.NewRecorder()
	GetPortofolio(rec, httptest.NewRequest(http.MethodGet, "/api/research/portofolio", nil))
	if rec.Code != 200 {
		t.Fatalf("status = %d, want 200", rec.Code)
	}
	var env struct {
		Success bool `json:"success"`
		Data    struct {
			Date string `json:"date"`
		} `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil {
		t.Fatal(err)
	}
	if !env.Success || env.Data.Date != "2026-11-30" {
		t.Errorf("got success=%v date=%q, want true 2026-11-30", env.Success, env.Data.Date)
	}
}

func TestGetPortofolioMissing(t *testing.T) {
	withPortofolioDir(t, t.TempDir())
	rec := httptest.NewRecorder()
	GetPortofolio(rec, httptest.NewRequest(http.MethodGet, "/api/research/portofolio", nil))
	if rec.Code != 404 {
		t.Fatalf("status = %d, want 404", rec.Code)
	}
	var env struct {
		Success bool `json:"success"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil {
		t.Fatal(err)
	}
	if env.Success {
		t.Error("success = true, want false")
	}
}
