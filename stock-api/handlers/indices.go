package handlers

import (
	"strings"
	"time"
)

// Konstituen IDX30 & LQ45 periode 2 Nov 2026 – 29 Jan 2027 (Peng-00204/BEI.POP/10-2026).
// Dicek 2 Des 2026: daftar lengkap Katadata (27 Okt 2026) = daftar periode lalu + perubahan
// yang diumumkan (IDX30 +ISAT +PTBA −PGEO −UNVR; LQ45 +SMGR −SCMA).
// BEI evaluasi tiap 3 bulan (Feb/Mei/Agu/Nov) — EDIT manual saat periode baru,
// lalu rebuild. Sama seperti syariah.go.
// indexValidUntil = hari terakhir periode di atas; lewat dari ini daftar dianggap basi.
const indexValidUntil = "2027-01-29"

var idx30Set = setOf("AADI ADMR ADRO AMRT ANTM ASII BBCA BBNI BBRI BMRI BRPT BUMI CPIN DEWA EMTK GOTO ICBP INCO INDF INKP ISAT JPFA KLBF MBMA MDKA MEDC PGAS PTBA TLKM UNTR")

var lq45Set = setOf("AADI ADMR ADRO AKRA AMMN AMRT ANTM ASII BBCA BBNI BBRI BBTN BMRI BRPT BUMI CPIN CUAN DEWA EMTK ESSA EXCL GOTO HRTA ICBP INCO INDF INDY INKP ISAT ITMG JPFA KLBF MAPI MBMA MDKA MEDC NCKL PGAS PGEO PTBA SMGR TLKM UNTR UNVR WIFI")

func setOf(codes string) map[string]bool {
	m := map[string]bool{}
	for _, c := range strings.Fields(codes) {
		m[c] = true
	}
	return m
}

func isIDX30(symbol string) bool { return idx30Set[symbol] }
func isLQ45(symbol string) bool  { return lq45Set[symbol] }

// validIndex: "" (tanpa filter) atau nama indeks yang dikenal.
func validIndex(name string) bool { return name == "" || name == "idx30" || name == "lq45" }

// indexStale: periode konstituen sudah lewat — saatnya edit daftar di atas.
func indexStale(now time.Time) bool { return now.Format("2006-01-02") > indexValidUntil }
