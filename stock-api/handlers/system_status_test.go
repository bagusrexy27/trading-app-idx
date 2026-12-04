package handlers

import (
	"reflect"
	"testing"
	"time"
)

const sampleLog = `===== Mon 11/30/2026 17:00:01.00
update ok
done 17:02:35.30
===== Tue 12/01/2026 17:00:01.00
update ok
===== Wed 12/02/2026 17:00:01.00
finished with failures: rapor
===== Thu 12/03/2026 17:00:01.00
finished with failures: rapor
===== Thu 12/03/2026 17:30:00.00
done 17:35:00.00
`

func TestSystemStatusDoneSessions(t *testing.T) {
	got := doneSessions(sampleLog)
	want := map[string]bool{"2026-11-30": true, "2026-12-03": true}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v want %v", got, want)
	}
}

func TestSystemStatusFailedSessions(t *testing.T) {
	done := doneSessions(sampleLog)
	sessions := []string{"2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"}
	at := func(s string) time.Time {
		x, _ := time.ParseInLocation("2006-01-02 15:04", s, wib)
		return x
	}
	// 12-04 17:30: today's job not due yet -> excluded.
	got := failedSessions(sessions, done, at("2026-12-04 17:30"))
	if want := []string{"2026-12-01", "2026-12-02"}; !reflect.DeepEqual(got, want) {
		t.Fatalf("before 18:00: got %v want %v", got, want)
	}
	// 12-04 18:00: today counts and has no done.
	got = failedSessions(sessions, done, at("2026-12-04 18:00"))
	if want := []string{"2026-12-01", "2026-12-02", "2026-12-04"}; !reflect.DeepEqual(got, want) {
		t.Fatalf("after 18:00: got %v want %v", got, want)
	}
}

func TestSystemStatusFinalSession(t *testing.T) {
	s := []string{"2026-12-03", "2026-12-04"}
	at := func(v string) time.Time {
		x, _ := time.ParseInLocation("2006-01-02 15:04", v, wib)
		return x
	}
	if got := finalSessionOf(s, at("2026-12-04 15:00")); got != "2026-12-03" {
		t.Fatalf("got %s", got)
	}
	if got := finalSessionOf(s, at("2026-12-04 16:15")); got != "2026-12-04" {
		t.Fatalf("got %s", got)
	}
}
