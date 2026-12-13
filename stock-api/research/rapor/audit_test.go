package main

import (
	"testing"
)

func TestSensitivityChecks(t *testing.T) {
	// netObs is already direction-adjusted: a low-is-better indicator with
	// gross edge +2 must stay positive after costs.
	r := Result{Kind: "value", dir: -1, netObs: []obs{{"2024-11-29", 1}, {"2024-12-02", 2}, {"2025-01-02", -1}}}
	got := sensitivity(r, map[string]bool{"2024-12-02": true, "2025-01-02": false})
	if got.EdgeCost08 == nil || *got.EdgeCost08 != -0.133 {
		t.Errorf("cost 0.8 edge = %v, want -0.133", got.EdgeCost08)
	}
	if got.TestShift1Y == nil || *got.TestShift1Y != 0.1 || got.TestShiftN != 2 {
		t.Errorf("shifted TEST = %v, want 0.1", got.TestShift1Y)
	}
	if got.IHSGAboveMA50 == nil || *got.IHSGAboveMA50 != 1.6 || got.IHSGBelowMA50 == nil || *got.IHSGBelowMA50 != -1.4 {
		t.Errorf("MA50 split = %+v", got)
	}
}

func TestInputFingerprintChangesWithInput(t *testing.T) {
	ext := map[string]dateSeries{"^VIX": {dates: []string{"2026-12-11"}, close: []float64{20}}}
	a, err := inputFingerprint(map[string]any{"BBCA": 1}, ext, nil)
	if err != nil || len(a) != 64 {
		t.Fatalf("fingerprint = %q, %v", a, err)
	}
	ext["^VIX"] = dateSeries{dates: []string{"2026-12-11"}, close: []float64{21}}
	b, err := inputFingerprint(map[string]any{"BBCA": 1}, ext, nil)
	if err != nil || a == b {
		t.Fatalf("changed macro input kept fingerprint %q (%v)", b, err)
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
