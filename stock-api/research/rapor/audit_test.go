package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestSensitivityChecks(t *testing.T) {
	r := Result{dir: -1, netObs: []obs{{"2024-11-29", -1}, {"2024-12-02", -2}, {"2025-01-02", 1}}}
	got := sensitivity(r, map[string]bool{"2024-12-02": true, "2025-01-02": false})
	if got.EdgeCost08 != -0.133 {
		t.Errorf("cost 0.8 edge = %v, want -0.133", got.EdgeCost08)
	}
	if got.TestShift1Y != 0.1 {
		t.Errorf("shifted TEST = %v, want 0.1", got.TestShift1Y)
	}
	if got.IHSGAboveMA50 != 1.6 || got.IHSGBelowMA50 != -1.4 {
		t.Errorf("MA50 split = %+v", got)
	}
}

func TestInputFingerprintChangesWithInput(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "BBCA.json"), []byte(`{"close":1}`), 0o644); err != nil {
		t.Fatal(err)
	}
	a, n, err := inputFingerprint(dir, map[string]any{"idx": 1})
	if err != nil || n != 1 || len(a) != 64 {
		t.Fatalf("fingerprint = %q, %d, %v", a, n, err)
	}
	if err := os.WriteFile(filepath.Join(dir, "BBCA.json"), []byte(`{"close":2}`), 0o644); err != nil {
		t.Fatal(err)
	}
	b, _, err := inputFingerprint(dir, map[string]any{"idx": 1})
	if err != nil || a == b {
		t.Fatalf("changed input kept fingerprint %q (%v)", b, err)
	}
}

func TestEventTradeTrace(t *testing.T) {
	prices, idx, fx, fund := syntheticHistory(80)
	s := newSeries("TEST", prices, idx, 0, fund, fx)
	tr, ok := s.eventTrade("contoh", 10, 1.25)
	if !ok {
		t.Fatal("event trade not resolved")
	}
	if tr.EntryDate != s.date[11] || tr.ExitDate != s.date[30] || tr.ExcessPct != 1.25 {
		t.Errorf("trade trace = %+v", tr)
	}
}
