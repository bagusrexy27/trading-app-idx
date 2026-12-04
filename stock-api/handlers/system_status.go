package handlers

import (
	"net/http"
	"os"
	"regexp"
	"sort"
	"strings"
	"time"

	"stock-api/storage"
)

// K-17: banner data for (a) a failed daily forward-test job, (b) stale stock data.
var forwardLog = storage.EnvOr("FORWARD_LOG", "research/out/forward_daily.log")

var logDateRe = regexp.MustCompile(`(\d{2})/(\d{2})/(\d{4})`)

// doneSessions returns the dates (YYYY-MM-DD) that have a run block containing a
// line starting with "done". A block starts at a "=====" line carrying the date.
func doneSessions(logText string) map[string]bool {
	out := map[string]bool{}
	cur := ""
	for _, line := range strings.Split(logText, "\n") {
		line = strings.TrimSpace(line)
		if strings.HasPrefix(line, "=====") {
			cur = ""
			// ponytail: assumes US-locale %date% (MM/DD/YYYY); a different Windows locale breaks this.
			if m := logDateRe.FindStringSubmatch(line); m != nil {
				cur = m[3] + "-" + m[1] + "-" + m[2]
			}
		} else if cur != "" && strings.HasPrefix(line, "done") {
			out[cur] = true
		}
	}
	return out
}

// failedSessions: among the last 5 sessions, those with no clean run. Today's
// session is skipped before 18:00 WIB (the job starts 17:00).
func failedSessions(sessions []string, done map[string]bool, now time.Time) []string {
	now = now.In(wib)
	today := now.Format("2006-01-02")
	if len(sessions) > 5 {
		sessions = sessions[len(sessions)-5:]
	}
	failed := []string{}
	for _, s := range sessions {
		if s == today && now.Hour() < 18 {
			continue
		}
		if !done[s] {
			failed = append(failed, s)
		}
	}
	return failed
}

// finalSessionOf: newest session whose 16:15 WIB close is <= now ("" if none).
func finalSessionOf(sessions []string, now time.Time) string {
	for i := len(sessions) - 1; i >= 0; i-- {
		closed, err := time.ParseInLocation("2006-01-02 15:04", sessions[i]+" 16:15", wib)
		if err == nil && !closed.After(now) {
			return sessions[i]
		}
	}
	return ""
}

// GET /api/system-status
func GetSystemStatus(w http.ResponseWriter, r *http.Request) {
	data := map[string]any{"job_checked": false, "job_failed": []string{}, "stale": []string{}, "session": ""}
	bars, _, err := jkseBars()
	if err != nil || len(bars) == 0 {
		respond(w, http.StatusOK, true, "ok", data)
		return
	}
	now := time.Now()
	dates := make([]string, len(bars))
	for i, b := range bars {
		dates[i] = b.Date
	}

	if txt, err := os.ReadFile(forwardLog); err == nil {
		data["job_checked"] = true
		data["job_failed"] = failedSessions(dates, doneSessions(string(txt)), now)
	}

	// BRD R6: stale = newest bar older than the last closed session. Not the
	// mtime finality check — that would flag every stock 16:15–17:00 daily
	// until the job's update-all; K-11 already hides non-final candles.
	if fs := finalSessionOf(dates, now); fs != "" {
		stale := []string{}
		if symbols, err := storage.List(); err == nil {
			for _, sym := range symbols {
				if d, err := storage.Load(sym); err != nil || d == nil || len(d.Prices) == 0 || d.Prices[len(d.Prices)-1].Date < fs {
					stale = append(stale, sym)
				}
			}
		}
		sort.Strings(stale)
		data["stale"], data["session"] = stale, fs
	}
	respond(w, http.StatusOK, true, "ok", data)
}
