package handlers

import (
	"testing"
	"time"
)

func TestSyariahListDESPeriodII2026(t *testing.T) {
	if n := len(syariahSet); n != 639 {
		t.Errorf("DES Periode II 2026 has 639 stocks, got %d", n)
	}
	for sym, want := range map[string]bool{"BRIS": true, "TLKM": true, "ADRO": true, "INCO": true, "ASII": false, "GOTO": false, "BBCA": false, "MEDC": false} {
		if isSyariah(sym) != want {
			t.Errorf("isSyariah(%s) = %v, want %v", sym, !want, want)
		}
	}
	if syariahStale(time.Date(2027, 5, 31, 12, 0, 0, 0, time.UTC)) || !syariahStale(time.Date(2027, 6, 1, 0, 0, 0, 0, time.UTC)) {
		t.Error("staleness boundary should be after 2027-05-31")
	}
}
