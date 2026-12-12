package main

import "testing"

// Real made_at stamps from research/forward/: a log is on time only when it
// was written before 09:00 WIB of the next weekday (the T+1 entry open).
func TestIsBackfill(t *testing.T) {
	cases := []struct {
		date, made string
		want       bool
	}{
		{"2026-11-20", "2026-11-23T11:47:29+07:00", true},  // Fri, written Mon after the open
		{"2026-12-01", "2026-12-02T17:02:05+07:00", true},  // Tue, written Wed evening
		{"2026-12-02", "2026-12-02T17:02:05+07:00", false}, // same day after the close
		{"2026-12-08", "2026-12-09T09:10:59+07:00", true},  // 10 minutes after the next open
		{"2026-12-08", "2026-12-09T08:59:59+07:00", false}, // just before the next open
		{"2026-12-09", "2026-12-12T22:21:57+07:00", true},  // Wed, written Sat
		{"2026-12-11", "2026-12-12T22:21:57+07:00", false}, // Fri, written Sat: before Mon open
		{"2026-12-11", "2026-12-14T09:00:00+07:00", true},  // Fri, written at Mon open
		{"2026-12-11", "garbage", true},
	}
	for _, c := range cases {
		if got := isBackfill(fwdLog{Date: c.date, MadeAt: c.made}); got != c.want {
			t.Errorf("isBackfill(%s, %s) = %v, want %v", c.date, c.made, got, c.want)
		}
	}
}

// Confirmation counts on-time logs only; a backfilled log's result is reported
// separately and can never decide (DECISIONS 2026-12-12).
func TestScoreForwardExcludesBackfill(t *testing.T) {
	rs := []Result{{Name: "T", Kind: "timing"}}
	logs := []fwdLog{
		{Date: "2026-12-02", MadeAt: "2026-12-02T17:02:05+07:00", Timing: map[string]bool{"T": true}}, // on time
		{Date: "2026-12-03", MadeAt: "2026-12-04T17:08:16+07:00", Timing: map[string]bool{"T": true}}, // backfill
	}
	m20 := map[string]float64{"2026-12-02": 2, "2026-12-03": 10} // mean 6
	scoreForward(rs, logs, nil, nil, m20)
	f := rs[0].Forward
	if f == nil || f.N != 1 || f.Excess != -4 || f.NBackfill != 1 || f.ExcessBackfill != 4 {
		t.Fatalf("forward = %+v", f)
	}
}
