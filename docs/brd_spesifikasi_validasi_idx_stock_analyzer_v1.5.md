# Business Requirements Document (BRD) & Spesifikasi Teknis Validasi

## IDX Stock Analyzer (v1.8 — Riset Berbasis Bukti, Integritas Data & Transparansi Eksekusi)

**Pemilik Produk & Pengguna Tunggal:** Bagus Rexy Wibowo · **Tanggal revisi:** 12 Desember 2026 · Nama file tetap `…v1.5.md` agar rujukan lama tidak putus.

**Cakupan:** *engine* riset, integritas data (aksi korporasi, *sanity check*, dividen), *guardrail* eksekusi harian, metodologi validasi, gerbang kelulusan uji maju, *state* eksperimen, serta UX/UI (*Status Uji Maju* & *Harga Disesuaikan*).

> **Cara membaca dokumen ini**
> * **BRD = apa dan kenapa.** Teks aturan yang berlaku ada di `docs/DECISIONS.md` (dan file `research/frozen/*.json`); cara kerjanya ada di kode. Tabel aturan di BRD adalah **ringkasan** — bila berbeda, `DECISIONS` + kode yang berlaku dan BRD wajib diperbarui.
> * **Status implementasi hanya ada di Lampiran C.** Badan dokumen tidak memuat "sudah/belum dibangun".
> * `[ASUMSI]` = nilai yang belum dikonfirmasi pemilik (daftar lengkap di §13.2). `[KODE]` = nilai yang diambil dari implementasi yang berjalan.
> * Rujukan kode memakai nama fungsi/konstanta, bukan nomor baris.

---

## Ringkasan Status (per 12 Des 2026)

**Uji yang berjalan**

| Uji | Status | Berikutnya | Perkiraan vonis | Mengubah app? |
| :--- | :--- | :--- | :--- | :--- |
| Uji A — Tren naik, exit ATR (§6.3) | `berjalan` (1 freeze: 30 Nov) | Freeze 31 Des 2026 | ±akhir Feb 2027 bila S1 terpenuhi; maks 12 freeze | Ya — rencana ATR (§6.6) |
| Uji B — Tren naik, exit % (§6.4) | `belum mulai` | Kohort pertama 31 Des 2026 | ±akhir Mei 2027; maks 12 kohort | Tidak — informasi saja |
| Uji B′ — Tren naik, exit % vs pasar (§6.5) | `belum mulai` | Kohort pertama 31 Des 2026 | ±akhir Mei 2027; maks 12 kohort | Ya — exit +10% / −5% (§6.6) |
| Portofolio "murah + sehat" (§6.8) | `belum mulai` | Freeze pertama Jan 2027 | ±Jan 2028 (4 kuartal), maks 8 kuartal | Integrasi dibahas setelah lulus |
| Log uji maju Rapor (§5) | `berjalan` (log harian 17:00) | Konfirmasi per indikator mulai ±Mar 2027 | Per indikator: ≥ 3 bulan & ≥ 30 sinyal | Ya, per indikator yang terkonfirmasi |
| Penanda "rawan gerak besar" (§6.9) | `dihentikan` (2 Des 2026) | — | — | Tidak (Arsip) |

**Tenggat terdekat**

1. **Hari bursa terakhir Desember, setelah close final:** `go run ./research/blindtest analyze -cutoff 2026-12-31` (freeze ke-2 Uji A + kohort pertama Uji B/B′).
2. **±29 Des 2026:** 20 bar freeze 30 Nov selesai — `validate -cutoff 2026-11-30`.
3. **±akhir Jan 2027:** kohort 31 Des Uji B/B′ selesai 20 bar dan dinilai otomatis di panel. Sebelum itu putuskan K-28 (G6).
4. **29 Jan 2027:** IDX30/LQ45 basi (evaluasi BEI) dan freeze ke-3 Uji A (bar Jumat 29 Jan).

**Keputusan terbuka:** K-15 (batas ARA/ARB & fraksi), K-28 (G6 Uji B tanpa R1–R7), K-29 (label Tunggu/Tren turun bila Uji A gagal), dan nilai `[ASUMSI]` — lihat §13.2.

---

## 0. Glosarium Baku

| Istilah | Definisi |
| :--- | :--- |
| **Uji A / Uji B / Uji B′** | Tiga uji maju atas sinyal "Tren naik" yang sama: A = exit rencana ATR; B = exit +10% / −5%; B′ = exit B dinilai sebagai selisih terhadap pasar di tanggal yang sama (§6.3–§6.5). |
| **Freeze** | Pada akhir bulan, daftar semua saham likuid beserta sinyal dan rencananya dibekukan ke `research/frozen/<cutoff>.json`, lalu hasilnya dinilai setelah **20 bar** `[KODE]`. |
| **Kohort** | Sinyal "Tren naik" dari satu freeze. Satu kohort ±7 sinyal (pengamatan 30 Nov). Istilah ini dipakai untuk Uji B/B′; untuk Uji A dokumen lama memakai "freeze" — maknanya sama. |
| **Kohort selesai** | Kohort yang semua trade-nya sudah keluar. Gerbang Uji B/B′ hanya menilai kohort selesai; kohort yang masih punya trade terbuka ditampilkan "berjalan — belum dihitung" (`DECISIONS` 2026-12-12). |
| **Jadwal freeze** | `-cutoff` = akhir bulan kalender (30 Nov 2026, 31 Des 2026, 30 Jan 2027, …). Sinyal dibaca dari **hari bursa terakhir ≤ cutoff** (K-27): 31 Des 2026 → bar terakhir ≤ 31 Des (BEI biasanya libur 31 Des); 30 Jan 2027 (Sabtu) → bar Jumat 29 Jan. |
| **Trade selesai** | Sinyal yang sudah keluar lewat target, stop, atau *timeout* 20 bar. Trade yang belum selesai tidak dihitung dan tidak ditutup paksa. |
| **N** | **Uji A (S1):** jumlah **saran Tren naik** di gabungan freeze (bunyi file beku 30 Nov; kode `buysTotal`). **Uji B/B′ (G1/G1′):** jumlah **trade selesai** di kohort selesai. Keduanya berambang 30, tetapi tidak sama. |
| **Diperpanjang** | Syarat vonis belum terpenuhi → ditambah satu freeze lagi per bulan, aturan tidak berubah, sampai batas (12 freeze/kohort). |
| **Lock / pra-registrasi** | Aturan & ambang tercatat di `DECISIONS` dan file freeze sebelum data evaluasinya terlihat; untuk portofolio juga hash `APPROVED_CORE_SHA256` di `forward.py`. Mengubah aturan = uji baru. |
| **Regime** | `up` bila close ^JKSE ≥ SMA50(close ^JKSE), `down` bila di bawahnya (§9.2). |
| **ADTV20** | Rata-rata nilai transaksi 20 hari (close × volume), dalam miliar rupiah. Batas likuid = Rp2 miliar (K-14). |
| **EMA20 / ATR14** | Rata-rata eksponensial 20 hari dari close / *Average True Range* 14 hari (Wilder). Dasar jarak entri dan rencana ATR. |
| **Data final** | Bar harian yang sudah final (sesi ^JKSE terakhir dan file ditulis setelah 16:15 WIB) dan dipakai *job* harian (§8.6). |
| **Status app** | `belum mulai`, `berjalan`, `menunggu vonis`, `lulus`, `diperpanjang`, `gagal`, `dihentikan` (§11). |

---

## 1. Latar Belakang & Tujuan Bisnis

### 1.1 Konteks Produk

**IDX Stock Analyzer** adalah aplikasi pribadi untuk membantu keputusan beli atau tahan saham BEI dengan prinsip: **setiap saran harus memiliki bukti terukur setelah biaya transaksi**.

1. **Alat bantu harian:** data harian sejak 2020 untuk 127 saham IDX (diperbarui tiap 15 menit pada jam bursa dari Yahoo); grafik (candle, SMA, volume, RSI, MACD, *support/resistance* otomatis, proyeksi); Saran (*Tren naik*, *Tunggu*, *Tren turun*); *screener*; kalkulator risiko; portofolio; badge IHSG; ringkasan pasar; kalender dividen; saham syariah; penanda IDX30/LQ45; *skill* "cek ombak"; kamus; latihan rencana *trading*.
2. **Laboratorium riset:** pengujian apakah saran dan indikator untung setelah biaya dan mengungguli *baseline*, lewat **Rapor Indikator** (grade A–F, 120 indikator) dan **Uji Maju** berbasis freeze.

> Indikator grafik adalah alat visual; indikator Rapor adalah objek riset. Indikator tidak menjadi pemicu Saran kecuali lulus gerbang §6. Indikator grafik dengan grade D di Rapor (Fib, AVWAP, FVG) sudah dihapus dari grafik (`DECISIONS` 2026-12-09).

### 1.2 Pengguna & Masalah Utama

* **Pengguna tunggal:** pemilik produk, investor/trader ritel IDX dengan latar teknis.
* **Masalah:** sinyal teknikal tampak meyakinkan tetapi mayoritas tidak untung setelah biaya; tanpa disiplin validasi, keputusan rentan bias konfirmasi dan *overfitting*.
* **Risiko pengguna tunggal:** tidak ada *reviewer* → godaan mengubah aturan tinggi. Mitigasi: `DECISIONS` + file freeze + hash, dan larangan mengubah aturan selama uji berjalan.

### 1.3 Temuan & Batasan

* **Arah harga jangka pendek sulit ditebak.** Mayoritas indikator teknikal kalah setelah biaya; pendekatan valuasi lebih menjanjikan; kekuatan utama sistem adalah deteksi *regime* dan pengelolaan risiko.
* **Riset ketahanan Saran (9 Des 2026, `research/saransens`, deskriptif):** dengan satu posisi per saham, sinyal "Tren naik" + exit ATR menghasilkan **−0,52%/trade** setelah biaya (CI 90% −1,08 … +0,05; n 3.440, 2020–Des 2026, ADTV20 ≥ Rp2 M); IHSG ≥ MA50 ≈ 0 (−0,04%), < MA50 −1,65%; hanya 2 dari 7 tahun positif; semua varian parameter ±30% dan biaya 0,6–0,8% tetap negatif. Angka kalibrasi app lebih tinggi (+0,33% saat ≥ MA50) karena menghitung trade yang tumpang tindih. Menurut kriteria `backtest-expert` bukti backtest = **ABANDON**; ekspektasi realistis untuk Uji A/B/B′ adalah `gagal`. Vonis resmi tetap dari uji maju; aturan tidak diubah.
* **Batasan data & komersialisasi:** Yahoo memiliki jeda, tidak memuat saham *delisting* (bias *survivorship*), fundamental mulai 2022 dan bersifat *restated*. Universe 127 saham adalah pilihan manual/campuran (dibekukan sebagai `idx127_v1`). Hanya untuk pemakaian pribadi (izin OJK & lisensi data).

### 1.4 Tujuan

1. **Kejujuran bukti:** pisahkan tegas *backtest* historis, uji maju berjalan, dan status `lulus` / `diperpanjang` / `gagal`.
2. **Integritas data:** koreksi aksi korporasi dan *sanity check* akurat, *idempotent*, dan dapat diaudit.
3. ***Guardrail*** **harian:** peringatan *regime*, likuiditas, dan risiko posisi tampil sebelum keputusan.
4. **Kelulusan objektif:** ambang dikunci sebelum data evaluasi terlihat.
5. **Dua fitur UI:** panel **Status Uji Maju** dan penanda **Harga Disesuaikan**.

### 1.5 KPI Keberhasilan

| ID | KPI | Target | Cara ukur |
| :--- | :--- | :--- | :--- |
| KPI-1 | Faktor *split* salah terapkan / terapkan ganda | 0 kasus | Suite regresi §8.7 |
| KPI-2 | Anomali injeksi tertangkap sebelum masuk *engine* | 100% | Uji injeksi §8.7 |
| KPI-3 | Saran "Tren naik" yang menampilkan rekam jejak (N, win rate, rata-rata bersih) + status Uji A/B′ | 100% | Uji komponen UI (Vitest) atas Advisor/StockCard: tiap BUY punya blok bukti + status uji |
| KPI-4 | Uji dengan ambang tercatat di `DECISIONS` sebelum freeze pertamanya | 100% | Tanggal entri `DECISIONS` < tanggal freeze pertama |
| KPI-5 | Hari bursa dengan *job* harian selesai (ada baris `done`) | ≥ 99% `[ASUMSI]` | `/api/system-status` + `research/out/forward_daily.log` |

Pelaporan hasil per kohort (Uji A vs B vs B′) adalah kewajiban panel §10.1, bukan KPI.

---

## 2. Ruang Lingkup & Prioritas

### 2.1 In-Scope (MoSCoW)

| Prioritas | Fase | Item |
| :--- | :--- | :--- |
| **Must** | 0 | Ambang Uji B, Uji B′, hierarki uji dicatat di `DECISIONS` sebelum 31 Des; penghentian "rawan gerak besar" dicatat; fetcher tidak menyimpan `adjclose` (§8.5). |
| **Must** | 1 | Idempotensi koreksi *split* (§8.1), *sanity check* R1–R7 (§8.3), kalender bursa (§8.2), Saran hanya dari close final (§9.1), filter likuiditas Rp2 miliar (FR-06), notifikasi kegagalan (§3.2), penilaian Uji B/B′ sebelum kohort pertama dinilai (§12). |
| **Should** | 2 | Panel Status Uji Maju dengan Uji A/B/B′ berdampingan (§10.1), badge & marker Harga Disesuaikan (§10.2), tampilan CI 90% (§4.3), status uji di samping Saran (FR-03). |
| **Could** | 3+ | Laporan sensitivitas *slippage* berbasis fraksi (§4.1), universe *point-in-time*, fundamental *as-first-reported*, metrik valuasi khusus bank, risiko stres (FR-06). |

### 2.2 Out-of-Scope

* *Auto-trading* ke sekuritas.
* Layanan publik/berlangganan.
* Rekonstruksi saham *delisting* atau fundamental sebelum 2022. **Konsekuensi:** semua hasil *backtest* diberi label "Universe tanpa saham delisting — hasil kemungkinan *overstated*".
* Validasi Saran *Tunggu* dan *Tren turun* (tampil sebagai informasi, label "Belum divalidasi").
* Melanjutkan penanda "rawan gerak besar" (desain ulang hanya sebagai uji baru dengan metrik *precision/recall/lift*).

---

## 3. Kebutuhan Fungsional & Non-Fungsional

### 3.1 Kebutuhan Fungsional (*Acceptance Criteria*)

#### FR-01 — Panel "Status Uji Maju"

```gherkin
Given sebuah uji dengan freeze aktif
Then  status app = "berjalan" dan tampil "bar sejak freeze terakhir x dari 20"
And   tampil jumlah N kumulatif vs syarat minimum (mis. 14/30)
And   tampil expectancy bersih sementara + CI 90% (informasi; gerbang mengikuti §6)
And   target vonis dihitung otomatis dari jadwal freeze + 20 bar, dan bergeser jika "diperpanjang"

Given Uji A, Uji B, dan Uji B′
Then  ketiganya tampil berdampingan dengan hasil berpasangan per kohort (B − A) dan selisih vs pasar (B′)
And   Uji B diberi label "informasi — tidak mengubah app" (§6.6)
And   kohort yang belum selesai ditandai "berjalan — belum dihitung"

Given status = "gagal" atau "dihentikan"
Then  uji hanya tampil di bagian lipat "Arsip Uji"
And   bila uji itu berhak mengubah app (§6.6), sinyalnya TIDAK muncul di Saran maupun Screener

Given uji apa pun
Then  tampil referensi lock: tanggal entri DECISIONS dan file freeze / hash
```

#### FR-02 — Penanda "Harga Disesuaikan"

```gherkin
Given ticker X memiliki ≥ 1 aksi korporasi non-dividen yang sudah diterapkan
When  grafik X dibuka
Then  badge "Harga disesuaikan" tampil di samping ticker
And   popover memuat tiap aksi: tanggal, rasio, close mentah sebelum → sesudah, metode, catatan [KODE]
And   (setelah daftar aksi korporasi manual ada) tipe aksi, sumber, status verifikasi
And   marker tampil di sumbu waktu pada tiap ex-date tanpa menutupi candle
And   pada seri disesuaikan, |return(ex-date)| ≤ batas ARA/ARB tier (tidak ada gap semu)

Given ticker tanpa aksi korporasi non-dividen
Then  badge TIDAK tampil
```

#### FR-03 — Transparansi Bukti Saran & Peringatan *Regime*

```gherkin
Given Saran "Tren naik" ditampilkan
Then  tampil: N historis, win rate, rata-rata untung & rugi bersih, expectancy bersih
And   sumber angka dipisah: "Backtest/kalibrasi historis" vs "Uji maju"
And   proyeksi 5/10/20 hari tampil sebagai rentang (persentil), hanya bila N historis ≥ 30
And   status Uji A & Uji B′ tampil di samping Saran

Given regime = down
Then  Saran "Tren naik" TETAP tampil dengan rencananya
And   tampil satu baris peringatan berisi rata-rata hasil historis Tren naik pada regime down (dari kalibrasi)

Given ^JKSE gagal diambil atau < 51 bar
Then  regime = tidak diketahui, peringatan tidak tampil, dan ditandai "regime tidak tersedia"
```

#### FR-04 — *Guardrail* Rapor & Fokus Valuasi

```gherkin
Given indikator Rapor dengan grade gagal/parkir (definisi grade mengikuti kode Rapor)
Then  tidak dipakai sebagai pemicu/filter Saran dan Screener

Given halaman Rapor
Then  tampil catatan: teknikal umumnya kalah setelah biaya dibanding valuasi
And   tampil catatan cakupan fundamental mulai 2022, data restated, dan bias survivorship
And   tampil catatan bahwa Rapor menghitung dividen kotor (§8.5)
```

#### FR-05 — Audit, *Sanity Check* Data & Dividen

```gherkin
Given bar baru masuk dari Yahoo
Then  aturan R1–R7 (§8.3) dijalankan sebelum indikator dihitung
And   pelanggaran dicatat ke log anomali dan menahan indikator/sinyal ticker tersebut

Given ex-date dividen tunai
Then  penurunan harga tidak dicatat sebagai faktor split

Given koreksi split dijalankan ulang
Then  harga tersimpan identik dengan hasil run pertama (§8.1)
```

#### FR-06 — *Guardrail* Risiko & Likuiditas

```gherkin
Given Saran "Tren naik" atau kandidat portofolio
Then  tampil: harga stop, jarak stop (%), risiko per trade (Rp & % ekuitas, default 0,5%), lot disarankan (§9.3)
And   tampil "risiko stres" = kerugian bila keluar setelah 2 hari ARB beruntun

Given ADTV20 < Rp2 miliar
Then  saham dikecualikan dari Saran dan freeze (sesuai kode)
```

### 3.2 Kebutuhan Non-Fungsional

| Aspek | Target |
| :--- | :--- |
| **Idempotency** | *Job* 15 menitan, *job* harian 17:00, dan koreksi *split* aman dijalankan ulang tanpa data ganda atau faktor terkali dua (§8.1, diverifikasi §8.7). |
| **Latensi** | Panel Status Uji Maju p95 < 2 s `[ASUMSI]` (pengguna tunggal, data berubah sekali sehari); metadata Harga Disesuaikan ikut *payload* grafik (< 5 KB); Screener 127 saham p95 < 1 s. Angka terukur di Lampiran C. |
| ***Job* gagal** | Hari bursa tanpa baris `done` di `research/out/forward_daily.log` → banner di app. |
| **Data basi** | Setelah 16:15 WIB, bar terbaru saham lebih tua dari sesi ^JKSE terakhir (logika finalitas `handlers/autoupdate.go`) → banner "Data tertunda". |
| **Notifikasi** | (1) Banner di aplikasi untuk *job* gagal, data basi, dan anomali data; (2) popup Windows (`msg *`) dari *job* harian bila sebuah langkah gagal. Tidak ada layanan notifikasi eksternal (K-17). |
| ***Observability*** | Log per *run*: waktu mulai/selesai, langkah, jumlah ticker, baris masuk/keluar, anomali, status. |
| **Reprodusibilitas** | Setiap hasil uji/vonis dapat ditelusuri ke entri `DECISIONS`, file freeze, dan *commit* kode. |
| ***Backup*** | Snapshot harian folder data + `DECISIONS` + `research/frozen/`, retensi 30 hari `[ASUMSI]`. |
| **Zona waktu** | Tanggal bursa disimpan dalam WIB. |
| **Anti-overclaim** | Angka kinerja selalu tampil bersama N; proyeksi berupa rentang; label batasan data selalu tampil. |

---

## 4. Teknis Analisa & Perhitungan Setelah Biaya IDX

### 4.1 Biaya Transaksi

* **Biaya uji (Uji A, Uji B, Uji B′, kalibrasi):** **0,4% per *round-trip*, flat** `[KODE]` (≈ 0,15% beli + 0,25% jual termasuk PPh final 0,1%; `RoundTripCostPct`).
* **Batasan yang diakui:** biaya flat tidak memodelkan *slippage* fraksi harga. Untuk saham harga rendah, 1 tick bisa ≥ 1% per sisi, sehingga hasil uji pada saham tersebut kemungkinan terlalu optimistis.
* **Laporan sensitivitas `[Could]`:** hitung ulang hasil dengan tambahan 1 tick per sisi (informasi saja, tidak memengaruhi gerbang). Fraksi harga: lihat K-15.
* **Lot:** 1 lot = 100 lembar; lot dibulatkan ke bawah (kalkulator risiko).

### 4.2 Return Bersih per Trade

$$C_{\text{in}} = P_{\text{beli}} \times Q \times (1 + f_{\text{beli}})$$

$$C_{\text{out}} = P_{\text{jual}} \times Q \times (1 - f_{\text{jual}}) + D_{\text{neto}}$$

$$r_i = \frac{C_{\text{out}} - C_{\text{in}}}{C_{\text{in}}}$$

* **Seri harga:** `close` Yahoo (sudah disesuaikan split, **tidak** disesuaikan dividen) + koreksi split aplikasi (§8.1). **`adjclose` dilarang** karena memuat dividen (K-09).
* **Dividen per jalur `[KODE]`:**

| Jalur | Perlakuan dividen |
| :--- | :--- |
| Saran / kalibrasi / Uji A / B / B′ (`PlanOutcome`) | Tidak dihitung (hanya harga). Dengan horizon 20 bar dampaknya kecil; hasil sedikit konservatif. |
| Portofolio "murah + sehat" (`research/porto/sim.py`) | Dikreditkan pada tanggal ex ke pemegang di close sebelumnya, **neto 90%** (`DIV_NET`, `research/porto/rules.py`). Pembanding pasar juga neto 90%. |
| Rapor (`research/rapor/series.go`) | Dividen kotor. Dampak kecil karena Rapor mengukur selisih terhadap semua saham pada tanggal yang sama. |

### 4.3 Metrik Kinerja

$$\text{Expectancy} = \frac{1}{N}\sum_{i=1}^{N} r_i = (W \times \bar{r}_{\text{win}}) - (L \times |\bar{r}_{\text{loss}}|)$$

* **Expectancy per hari pegang:** $\sum r_i / \sum h_i$ ($h_i$ = jumlah bar trade ke-$i$), ditampilkan berdampingan agar horizon berbeda dapat dibandingkan.
* **Profit Factor bersih:** $\sum_{r_i>0} r_i \,/\, \sum_{r_i<0} |r_i|$.
* **CI 90%:** *block bootstrap* dengan **blok = kohort** (trade dalam satu kohort masuk di tanggal yang sama sehingga hasilnya berkorelasi). Dengan 3–5 kohort CI sangat lebar; jumlah sampel independen ≈ jumlah kohort, bukan jumlah trade.
* **Kekuatan uji:** hasil mentah satu kohort didominasi gerak pasar bulan itu (kohort 30 Nov: Tren naik −6,49% vs acak −6,52%). Sebaran rata-rata per bulan ±3% (riset `saransens`), sehingga dengan 12 kohort batas bawah CI 90% hasil mentah baru > 0 bila rata-rata ≥ ±+1,4%/trade — jauh di atas backtest terbaik (≈ 0). Karena itu G2 Uji B hampir pasti "tidak terbukti" apa pun mutu sinyalnya; Uji B′ memakai selisih terhadap semua saham likuid di tanggal yang sama, yang menghapus gerak pasar.
* **Perbandingan berpasangan Uji B vs Uji A:** untuk tiap sinyal $j$, $d_j = r_j^{B} - r_j^{A}$; laporkan rata-rata $\bar{d}$ dan CI 90% (*block bootstrap* per kohort).
* **Streak rugi:** ditampilkan, **bukan gerbang**.

### 4.4 *Baseline*

1. **Baseline A — IHSG *total return*:** IHSG + *dividend yield* indeks 2,5%/tahun (K-16), pada jendela yang sama dengan tiap trade.
2. **Baseline B — *random entry*:** 1.000 simulasi; universe sama; jumlah trade, tanggal masuk, dan durasi pegang dicocokkan; biaya sama. Unggul bila expectancy > persentil ke-90. *(Penilaian Uji B di kode mencocokkan universe, tanggal freeze, jumlah trade per kohort, dan exit yang sama — durasi pegang tidak dicocokkan langsung; lihat Lampiran C.2 #13.)*
3. **Matched-window:** return tiap sinyal pada 5/10/20 hari dibandingkan dengan return saham dan IHSG pada jendela yang sama.
4. **Regime:** karena *regime* adalah peringatan (bukan gerbang), seluruh sinyal termasuk yang muncul saat *regime* `down` **ikut dihitung**; hasil wajib juga dilaporkan terpisah per *regime*.

Rumus persis Baseline A/B untuk Uji B tercatat di `DECISIONS` 2026-12-12 (tafsiran penilaian).

---

## 5. Rapor Indikator

### 5.1 Penilaian

Grade A–F **mengikuti definisi di kode Rapor** (`research/rapor/validate.go`), yaitu selisih hasil terhadap semua saham pada tanggal yang sama `[KODE]`. Grade sudah diberikan dari backtest 2020–2026 (laporan `research/rapor/*.json`):

| Grade | Syarat `[KODE]` |
| :--- | :--- |
| F | Signifikan di in-sample, tetapi hasil TEST turun > 50% (indikasi *overfit*) |
| E | Sinyal beli signifikan lebih jelek dari pasar |
| D | Tidak signifikan (q Benjamini–Hochberg ≥ 5%) |
| C | Signifikan, edge setelah biaya ≤ 0 |
| B | Signifikan, edge setelah biaya > 0 |
| A | B + untung di ketiga periode, menang ≥ 5/7 tahun, mengalahkan p95 *random entry*, data cukup, stabil di parameter tetangga |

* **Konfirmasi uji maju** (bukan syarat grade): sebelum indikator dipakai di app, log uji maju wajib mencapai **≥ 3 bulan dan ≥ 30 sinyal** dengan arah sama seperti backtest (`DECISIONS` 2026-11-23). Sebelum itu: `berjalan` / "mengumpulkan data".
* Grade Rapor adalah **sistem terpisah** dari status gerbang Uji Maju (§6). Keduanya tidak boleh memakai label yang sama.

### 5.2 Risiko *Multiple Testing*

Dengan 120 indikator, sekitar 5% akan tampak bagus murni karena kebetulan. Ditangani dengan koreksi **Benjamini–Hochberg q = 5%** (konstanta `qMax` di `research/rapor/validate.go`) atas semua uji, **dan** kewajiban lolos log uji maju sebelum dipakai di app (`DECISIONS` 2026-12-01; K-18).

---

## 6. Gerbang Kelulusan Uji Maju

### 6.1 Pra-Registrasi

* Setiap uji wajib memiliki: (a) entri di `DECISIONS` berisi aturan & ambang, (b) file `research/frozen/<tanggal>.json` per freeze, (c) untuk portofolio, hash `APPROVED_CORE_SHA256` di `forward.py` — freeze ditolak bila aturan inti berubah tanpa persetujuan baru di `DECISIONS`.
* Entri `DECISIONS` untuk uji baru wajib dibuat **sebelum freeze pertamanya**. Tafsiran atas hal yang tidak diatur tegas juga dicatat sebelum data evaluasinya terlihat.
* Mengubah aturan uji yang berjalan = uji baru; hasil lama tidak dicampur.

### 6.2 Aturan Sinyal "Tren naik" (bersama untuk Uji A, B, dan B′) `[KODE]`

*Ringkasan — teks berlaku: `DECISIONS` 2026-11-23 (pola), 2026-12-02 (K-02, K-14); kode `analysis/saran.go`.*

| Komponen | Aturan |
| :--- | :--- |
| Tren pendek & menengah | Naik (EMA10/20 dan EMA20/50, definisi persis di `Saran`). |
| Jarak dari rata-rata | $0 \le \dfrac{\text{close} - \text{EMA20}}{\text{ATR14}} \le 1{,}5$ (`saranMaxExtATR`); close di bawah EMA20 atau ATR = 0 tidak lolos; nilai dari bar terakhir. |
| RSI14 | 50–65. |
| Likuiditas | ADTV20 ≥ Rp2 miliar (`minTurnover` di `research/blindtest`). |
| Universe | `idx127_v1`. |
| Waktu evaluasi | Sinyal dari bar harian final (§9.1). |

### 6.3 Uji A — Exit ATR

*Ringkasan — teks berlaku: `research/frozen/2026-11-30.json` (S1–S3), `DECISIONS` 2026-12-02 dan 2026-12-12 (K-26, K-27).*

* **Exit:** rencana ATR — stop −1,5 ATR, target +3 ATR, entri open besok, stop dicek lebih dulu, *timeout* 20 bar, biaya 0,4% (`PlanOutcome`).
* **Gerbang:** S1–S3 di file freeze 30 Nov, tanpa tambahan. S1: gabungan freeze berisi ≥ 30 **saran** Tren naik (lihat N di glosarium); bila kurang → `diperpanjang` satu freeze per bulan.
* **Batas perpanjangan (K-26):** maksimal **12 freeze** (30 Nov 2026 … Okt 2027); S1 belum terpenuhi → `gagal` ("tidak terbukti"). Ditambahkan pada uji yang sudah berjalan karena hanya aturan berhenti berdasarkan jumlah sampel, bukan hasil.
* **Jadwal:** freeze 30 Nov, 31 Des, 30 Jan (bar 29 Jan); vonis ±akhir Feb 2027 bila S1 terpenuhi.
* **Transparansi:** S1–S3 tidak mensyaratkan CI. Panel tetap menampilkan CI 90% dan hasil per *regime* sebagai informasi (`DECISIONS` 2026-12-09); keduanya tidak mengubah vonis.
* **Bila `gagal`:** lihat §6.6 (K-24).

### 6.4 Uji B — Exit Persentase (informasi saja)

*Ringkasan — teks berlaku: `DECISIONS` 2026-12-02 (aturan), 2026-12-12 (K-25, tafsiran penilaian).*

* **Sinyal:** sama dengan Uji A (freeze yang sama), mulai **kohort 31 Des 2026**. Kohort 30 Nov tidak dihitung karena exit B ditetapkan setelah kohort itu terlihat.
* **Exit:** jangkar = close hari sinyal; **stop = close × 0,95**, **target = close × 1,10**; entri, *gap*, urutan stop-dulu, *timeout* 20 bar, biaya 0,4%, universe sama dengan `PlanOutcome`.
* **Peran:** **tidak mengubah app** (K-25). Dihitung dan dilaporkan dengan G1–G6 apa adanya.

| # | Syarat | Ambang |
| :--- | :--- | :--- |
| G1 | Sampel | N trade selesai ≥ 30; kurang → `diperpanjang`. |
| G2 | Expectancy | Batas bawah CI 90% > 0 → memenuhi; rata-rata > 0 tetapi batas bawah ≤ 0 → `diperpanjang`; rata-rata ≤ 0 dengan N ≥ 30 → `gagal`. |
| G3 | Baseline | Unggul atas Baseline A **dan** Baseline B (§4.4). |
| G4 | Risiko | MDD baru menjadi gerbang setelah simulasi portofolio Uji B ada; sebelum itu hanya ditampilkan. Streak rugi hanya ditampilkan. |
| G5 | Stabilitas | Maks 1 kohort dengan expectancy < −1% (K-21). |
| G6 | Integritas | Tidak ada anomali data terbuka pada ticker/tanggal yang dipakai. Belum bisa dinilai sampai R1–R7 ada (K-28). |

* **Batas:** maksimal **12 kohort** (K-19); G2 belum memenuhi → `gagal` ("tidak terbukti").
* **Tafsiran yang dikunci 12 Des:** hanya kohort selesai yang dinilai; G3 gagal padahal G1 + G2 terpenuhi → `gagal`; G6 tidak menahan vonis.

### 6.5 Uji B′ — Exit Persentase, Dinilai terhadap Pasar

*Ringkasan — teks berlaku: `DECISIONS` 2026-12-09 (aturan), 2026-12-12 (K-25, tafsiran penilaian).*

* **Sinyal & exit:** identik dengan Uji B.
* **Ukuran utama:** per sinyal $e_j = r_j - \bar{r}^{\text{pasar}}_{k}$, dengan $\bar{r}^{\text{pasar}}_{k}$ = rata-rata hasil exit yang sama pada semua saham ADTV20 ≥ Rp2 miliar di tanggal freeze kohort $k$.
* **Peran:** Uji B′ `lulus` = syarat memakai exit +10% / −5% di app (§6.6).

| # | Syarat | Ambang |
| :--- | :--- | :--- |
| G1′ | Sampel | N trade selesai ≥ 30; kurang → `diperpanjang`. |
| G2′ | Keunggulan vs pasar | Batas bawah CI 90% rata-rata $e$ (*block bootstrap*, blok = kohort, seed tetap) > 0 → memenuhi; rata-rata $e$ > 0 tetapi batas bawah ≤ 0 → `diperpanjang`; rata-rata $e$ ≤ 0 dengan N ≥ 30 → `gagal`. |
| G3′ | Untung absolut | Rata-rata hasil mentah setelah biaya > 0 (*point estimate*). |

* **LULUS** = G1′ + G2′ + G3′. Maksimal **12 kohort**; G2′ belum memenuhi → `gagal` ("tidak terbukti"). Hasil per *regime* dilaporkan terpisah (deskriptif). Trade yang belum selesai pada tanggal vonis tidak dihitung.
* Satu exit saja (tanpa varian ATR) untuk membatasi jumlah uji.

### 6.6 Hierarki Uji & Dampak ke App (K-24, K-25)

Uji A, B, dan B′ menguji sinyal yang sama. Agar tidak ada tiga kesempatan lulus untuk satu sinyal, hanya **Uji A dan Uji B′** yang boleh mengubah app.

| Keadaan | Yang tampil di Saran & Screener |
| :--- | :--- |
| Uji A & B′ belum vonis | Tren naik + rencana ATR, dengan status uji di sampingnya |
| Uji A `lulus`, Uji B′ belum `lulus` | Tren naik + rencana ATR |
| Uji B′ `lulus`, Uji A `gagal` | Tren naik + rencana +10% / −5% |
| Uji A & B′ sama-sama `lulus` | Rencana +10% / −5% bila $\bar{d} > 0$, selain itu rencana ATR |
| Uji A `gagal`, Uji B′ belum vonis atau `gagal` | **Tren naik disembunyikan** (label, rencana, filter/mode Tren naik); kartu uji ke Arsip; fakta indikator (tren, RSI, MA, 4 cek) tetap tampil |

* K-24 adalah pelaksanaan kalimat yang sudah dibekukan di file freeze Uji A ("GAGAL → saran diganti fakta saja (tanpa label saran)"). Nasib label Tunggu/Tren turun masih terbuka (K-29).

### 6.7 Tindakan setelah `gagal`

Status `gagal`: sinyal disembunyikan dari Saran & Screener (untuk uji yang berhak mengubah app, §6.6) dan kartu tetap tersimpan di Arsip. Tidak ada pengaktifan ulang langsung; jalannya hanya uji baru dengan entri `DECISIONS` baru — atau, untuk Tren naik, Uji B′ yang sudah terdaftar `lulus` (§6.6).

### 6.8 Portofolio "murah + sehat"

*Ringkasan — teks berlaku: `DECISIONS` 2026-11-30 + `APPROVED_CORE_SHA256`.*

* Aturan inti: **5 posisi** bobot sama, buffer 10, rebalance kuartalan, pegang ±3 bulan, stop-loss 12,5%, dividen neto 90%, pembanding pasar neto 90%; keluaran untuk pengguna = daftar rekomendasi 10 besar.
* Vonis setelah 4 kuartal (freeze Jan, Apr, Jul, Okt 2027); `diperpanjang` hingga 8 kuartal bila belum memenuhi.

### 6.9 Penanda "rawan gerak besar"

* **`dihentikan` sebelum vonis (2 Des 2026), bukan `gagal`.** Aturan yang dikunci (`DECISIONS` 2026-11-03) memvonis dari gabungan 3 freeze; baru freeze 2 Nov yang dinilai (0/8 vs 1,2% semua saham). Alasan berhenti: replay historis label vol250 lulus 23% vs daftar acak 25%, dan metriknya tidak cocok untuk penanda volatilitas.
* Tidak pernah tampil di Saran/Screener. Freeze 2 Nov dan 30 Nov disimpan sebagai arsip; freeze Des/Jan tidak dibuat.
* Desain ulang hanya sebagai uji baru dengan metrik *precision*, *recall*, dan *lift* terhadap *base rate*.

---

## 7. Metodologi Pembagian Data & *Look-Ahead Bias*

### 7.1 Harga & Teknikal (sejak 2020)

| Periode | Kegunaan | Aturan |
| :--- | :--- | :--- |
| *In-sample* 2020–2023 | Perumusan aturan & ambang. | Bebas *tuning*. |
| *Out-of-sample* 2024 – tanggal lock | Uji buta dengan parameter terkunci. | Dilarang *tuning*; bila diubah, OOS dinyatakan terkontaminasi. |
| *Forward test* setelah lock | Uji maju berbasis freeze. | Gerbang §6. |

> **OOS Saran terkontaminasi:** pola "Tren naik" (§6.2) disusun 20 Nov 2026 setelah seluruh periode, termasuk TEST Des 2025+, dilihat berkali-kali. Angka OOS/TEST riset 20 Nov bukan bukti di luar sampel; satu-satunya bukti bersih untuk Saran adalah uji maju (Uji A, B, B′).

### 7.2 Fundamental & Valuasi (sejak 2022)

| Periode | Kegunaan |
| :--- | :--- |
| *In-sample* 2022–2024 | Perancangan kriteria "murah + sehat". |
| *Out-of-sample* 2025 – Q3 2026 | Validasi tanpa mengubah formula (laporan Q4 2026 baru terbit ±Maret 2027). |
| *Forward test* mulai Januari 2027 | Eksekusi per freeze dengan aturan terkunci. |

### 7.3 Pencegahan *Look-Ahead* Fundamental

* Pakai tanggal publikasi bila tersedia; jika tidak, *lag* +60 hari (kuartalan) dan +90 hari (tahunan) `[ASUMSI]`; laporan terlambat dianggap belum tersedia.
* Fundamental Yahoo bersifat *restated* → label "risiko *look-ahead* residual". *Snapshot* fundamental per tanggal *fetch* disimpan sebagai sumber *as-first-reported*.
* EPS, BVPS, dan jumlah saham disesuaikan dengan faktor split yang sama dengan harga.
* EV/EBITDA tidak dipakai untuk bank & lembaga keuangan; gunakan PBV & ROE `[ASUMSI]`.

### 7.4 Bias Universe

* Universe `idx127_v1` = 92 saham watchlist manual + 35 saham 2026-11-20 (`DECISIONS` 2026-12-02, K-10). Menambah/menghapus saham selama uji maju = `idx127_v2` dengan tanggal & kriteria.
* Keanggotaan IDX30/LQ45/DES saat ini tidak boleh dipakai sebagai filter historis tanpa data *point-in-time*.
* Semua laporan *backtest* menampilkan label bias *survivorship*.

---

## 8. Integritas Data

### 8.1 Penyimpanan & Idempotensi Koreksi *Split*

Harga disimpan di `data/{SYMBOL}.json` (struct `StockPrice`: tanggal, open, high, low, close, volume), tanpa kolom `adjclose` atau dividen `[KODE]`. Koreksi split aplikasi **menskalakan harga** di data tersimpan (`handlers/splits.go`, dijalankan di `doUpdate` dan *backfill*): koreksi hanya terpicu bila rasio close harian di luar pita 0,70–1,40; setelah dikoreksi, lonjakan itu hilang sehingga *run* ulang tidak menerapkan faktor lagi (`TestRepairSplitsIdempotent`). *Fetch* ulang yang membawa skala Yahoo baru memunculkan lonjakan lagi, lalu memicu ambil ulang riwayat penuh. Setiap penerapan tercatat di field `adjustments` (tanggal, rasio, metode `yahoo|ratio`, close mentah sebelum/sesudah, catatan). Harga tidak dibulatkan.

Persyaratan tambahan:

1. **Daftar aksi korporasi terpusat** (mis. `data/corporate_actions.json`): `ticker`, `type` (`split` / `reverse_split` / `rights` / `bonus` / `stock_dividend` / `cash_dividend`), `ex_date`, `ratio_old`, `ratio_new`, `exercise_price` (rights), `cash_amount` (dividen), `source`, `status` (`unverified` / `verified` / `rejected`), `id`.
2. **Idempotensi** dipenuhi dengan cara yang berjalan sekarang (deteksi lonjakan + `adjustments`, K-22). Alternatif — simpan *fetch* mentah di `data/raw/{SYMBOL}.json` lalu bangun ulang dari mentah × faktor — hanya bila suite §8.7 menemukan kegagalan.
3. **Fetch ulang** tidak boleh mencampur bar yang sudah dikoreksi dengan bar baru yang belum dikoreksi (atau mengoreksi ulang bar yang sudah dikoreksi Yahoo). Diverifikasi dengan uji §8.7.

### 8.2 Kalender Bursa

Tabel hari bursa (termasuk libur nasional & cuti bersama) dipakai untuk "hari bursa aktif", hitungan 20 bar, jadwal freeze ke depan, dan deteksi *missing candle*. Deteksi libur ke belakang memakai ^JKSE: hari tanpa bar ^JKSE = libur (`dropHolidayFillers`, auto-update, `/api/system-status`).

### 8.3 Aturan *Sanity Check*

| Rule | Logika | Aksi |
| :--- | :--- | :--- |
| **R1 — Batas harian** | $\lvert C_t/C_{t-1} - 1\rvert$ > batas ARA/ARB tier $C_{t-1}$ + 1 tick, tanpa aksi korporasi pada $t$, bukan hari pertama setelah IPO/suspensi. | Tahan indikator & sinyal ticker; catat anomali. |
| **R2 — Pola rasio** | $C_{t-1}/C_t$ atau kebalikannya ≈ bilangan bulat ≥ 2 (±3%). | Tandai `suspected_split`; verifikasi aksi korporasi. |
| **R3 — Fraksi harga** | Harga terbaru bukan kelipatan fraksi tier. | Catat anomali (data historis yang disesuaikan split diberi toleransi). |
| **R4 — OHLC** | $L_t \le \min(O_t,C_t)$, $H_t \ge \max(O_t,C_t)$, harga > 0, volume ≥ 0. | Tolak bar. |
| **R5 — Missing / volume nol** | Hari bursa tanpa bar atau volume = 0. | Bedakan suspensi resmi vs glitch; tidak boleh *forward-fill* untuk sinyal. |
| **R6 — Data basi** | Setelah 16:15 WIB, bar terbaru < sesi ^JKSE terakhir. | Banner "Data tertunda" (`SystemBanner`) + popup Windows dari *job* harian. |
| **R7 — Verifikasi ulang** | Bar T diambil ulang pada T+1 pagi `[ASUMSI]`; close beda > 0,5% atau volume beda > 5%. | Catat revisi; hitung ulang sinyal/log T yang terdampak. |

R1 dan R3 membutuhkan batas ARA/ARB dan fraksi harga terkini sebagai konfigurasi berlaku-sejak (K-15).

### 8.4 Faktor Aksi Korporasi

Faktor diterapkan pada harga **sebelum** ex-date; volume dibagi faktor yang sama.

| Tipe | Faktor harga |
| :--- | :--- |
| *Split* / *reverse split* | $\text{ratio\_old}/\text{ratio\_new}$ (split 1→5 = 0,2; *reverse* 10→1 = 10,0) |
| Saham bonus / dividen saham ($a$ lama dapat $b$ baru) | $a/(a+b)$ |
| *Rights issue* ($a$ lama berhak $b$ baru, harga pelaksanaan $E$) | $\text{TERP}/C_{\text{cum}}$, dengan $\text{TERP} = \dfrac{C_{\text{cum}} a + E b}{a+b}$ |
| Dividen tunai | Tidak ada faktor harga |

Karena `close` Yahoo umumnya sudah disesuaikan split, faktor aplikasi hanya diterapkan untuk aksi yang **belum/salah** disesuaikan Yahoo; setiap penerapan tercatat (§8.1).

### 8.5 Dividen

* Fetcher Go tidak boleh menyimpan `adjclose` (`grep -rni adjclose stock-api/fetcher/` harus kosong); bila menyimpan, dividen di Rapor dan portofolio terhitung dua kali.
* Perlakuan per jalur mengikuti tabel §4.2.
* **Inkonsistensi yang diterima:** (1) Rapor memakai dividen kotor; (2) Saran/Uji A/B/B′ tidak memakai dividen; (3) data dividen di kalender aplikasi tidak ikut diskalakan saat koreksi split, sehingga *yield* saham pasca-split bisa salah (backlog Low).
* Label "(sebelum pajak)" di kalender dividen (`Dividends.jsx`, baris estimasi payout) dipertahankan.

### 8.6 Data Intraday vs Final

* Data 15 menitan **hanya untuk grafik**; tidak memengaruhi Saran, freeze, Rapor, atau *backtest*.
* *Job* harian 17:00 memakai bar harian final yang lolos R1–R6, lalu menulis penanda selesai (`done`).

### 8.7 Pengujian Validitas & Regresi

| Uji | Kasus | Kriteria lulus |
| :--- | :--- | :--- |
| Kontinuitas | Semua ticker dengan aksi korporasi | Return pada ex-date ≤ batas ARA/ARB tier; nilai transaksi (harga × volume) tetap. |
| Rasio | Aksi dengan rasio resmi diketahui (mis. PACK) | Faktor sistem = faktor resmi (toleransi 0,1%). |
| Indikator | EMA20, SMA50, ATR14, RSI14 ±10 bar di sekitar ex-date | Tidak ada lonjakan indikator atau sinyal palsu. |
| Idempotensi | *Single split*, *multiple events*, ticker tanpa aksi | Koreksi dijalankan 3× → isi file identik (bandingkan hash). |
| Fetch ulang | Ticker yang sudah dikoreksi, lalu di-*fetch* ulang | Tidak ada bar terkoreksi dua kali atau tidak terkoreksi. |
| Injeksi anomali | Lonjakan > ARA, harga bukan fraksi, OHLC rusak, rasio 5× | 100% tertangkap. |

---

## 9. *Guardrail* Eksekusi & Manajemen Risiko

### 9.1 Kebijakan Tampilan Saran (K-11)

* Saran **hanya dari close final terakhir**: selama jam bursa yang tampil adalah Saran dari close hari bursa sebelumnya; begitu candle hari ini final, Saran berganti ke close hari ini.
* **Candle final** = tanggalnya sesi ^JKSE terakhir **dan** file saham ditulis setelah 16:15 WIB (`finalPrices`). Pergantian Saran **tidak menunggu *job* 17:00**, karena *job* itu bisa tidak jalan atau macet.
* Label Saran menyebut tanggal close-nya ("Saran per close …", dari `Decision.AsOf`).
* Grafik tetap diperbarui tiap 15 menit; label Saran tidak berubah sepanjang sesi.

### 9.2 *Regime* IHSG (Peringatan, *Soft Gate*) `[KODE]`

* Regime = close ^JKSE vs SMA50(close ^JKSE): ≥ → `up`, < → `down`. **Tanpa histeresis** (K-12).
* Tanggal mengikuti bar terakhir saham; bila IHSG tidak punya bar pada tanggal itu, dipakai bar IHSG terakhir sebelumnya.
* Regime `down` **tidak menyembunyikan** Saran: Tren naik tetap tampil dengan rencananya, plus satu baris peringatan berisi rata-rata hasil historis Tren naik pada regime itu (K-11b).
* ^JKSE gagal diambil atau < 51 bar → regime tidak diketahui, tanpa peringatan.
* Fungsi yang sama (`IndexRegime`, `WarnRegime`, dipanggil di `decide()`) dipakai untuk tampilan dan tabel kalibrasi/proyeksi, sehingga peringatan selalu cocok dengan angka historisnya.
* **Konsekuensi untuk validasi:** uji maju menghitung semua sinyal termasuk saat `down`; hasil per regime dilaporkan terpisah (§4.4).
* **Risiko yang diterima:** tanpa histeresis, peringatan bisa muncul-hilang saat IHSG bergerak di sekitar SMA50; dipantau.

### 9.3 Ukuran Posisi (K-13)

$$\text{Risiko per lembar} = (P_{\text{entry}} - P_{\text{stop}}) + \text{biaya per lembar}$$

$$\text{Lot} = \left\lfloor \frac{E \times \rho}{\text{Risiko per lembar} \times 100} \right\rfloor$$

* $\rho$ = **0,5%** dari ekuitas per trade (default); biaya = beli 0,15% + jual 0,25% (`money.js`). Dengan stop −5% (exit B), nilai posisi ±9–10% ekuitas; dengan exit ATR, jarak stop = 1,5 × ATR14 sehingga ukuran posisi berbeda per saham.
* **Risiko stres:** kerugian bila keluar setelah 2 hari ARB beruntun; lot diturunkan bila risiko stres > $2 \times E \times \rho$ `[ASUMSI]`.
* Nilai posisi ≤ 1% ADTV20 `[ASUMSI]`. Contoh: modal Rp100 juta → posisi ±Rp9 juta ≈ 0,5% transaksi harian saham Rp2 miliar.

### 9.4 Likuiditas (K-14)

* ADTV20 ≥ **Rp2 miliar** untuk Saran, Screener (`min_turnover` default 2), cek-ombak, dan freeze.
* Sebaran per 30 Nov: ≥ Rp1 miliar = 119 saham, ≥ Rp2 miliar = 116, ≥ Rp5 miliar = 102, ≥ Rp10 miliar = 90.
* Batas perlu ditinjau ulang bila modal mencapai skala miliaran.

---

## 10. Spesifikasi UX/UI

### 10.1 Panel "Status Uji Maju"

* **Penempatan:** tab "Status uji maju" di Rapor + ringkasan di halaman Saran.
* **Isi per uji:**

| Kolom | Isi |
| :--- | :--- |
| Nama uji | Uji A — Tren naik (exit ATR); Uji B — Tren naik (exit %, informasi); Uji B′ — Tren naik (exit %, vs pasar); Portofolio murah + sehat; Rapor |
| Peran | Apakah uji ini mengubah app (§6.6) |
| Ringkasan aturan | Entri, exit, gerbang, referensi `DECISIONS` / file freeze |
| Status | `belum mulai` / `berjalan` / `menunggu vonis` / `lulus` / `diperpanjang` / `gagal` / `dihentikan` |
| Progres | "bar sejak freeze terakhir x dari 20"; N kumulatif vs 30; kohort belum selesai ditandai "berjalan — belum dihitung" |
| Kinerja sementara | Expectancy bersih, CI 90%, win rate, streak rugi, hasil per kohort, hasil per regime — selalu dengan N dan label "sementara — belum vonis" |
| Uji A vs Uji B / B′ | Tabel berpasangan per kohort dan $\bar{d}$ beserta CI; untuk B′ juga $\bar{e}$ beserta CI |
| Gerbang | Tiap gerbang: lulus / gagal / menunggu (atau "belum bisa dinilai") + catatan |
| Target vonis | Dihitung otomatis; bergeser bila `diperpanjang` |

* **Arsip Uji (lipat):** uji yang `gagal` atau `dihentikan`, termasuk penanda "rawan gerak besar".

### 10.2 Penanda "Harga Disesuaikan"

* **Badge header:** "Harga disesuaikan (n)" di samping ticker, hanya untuk saham dengan aksi korporasi non-dividen yang sudah diterapkan; varian "(belum terverifikasi)" bila ada aksi `unverified`.
* **Popover:** tanggal, rasio, close mentah sebelum → sesudah, arah (turun = kemungkinan split/right issue; naik = kemungkinan reverse split), metode, catatan, dan penjelasan bahwa harga historis, MA, dan *support/resistance* sudah dinormalisasi ke skala harga saat ini. Tipe aksi, sumber, dan status verifikasi **tidak bisa ditebak dari harga**; butuh daftar aksi korporasi manual (§8.1 butir 1).
* **Marker sumbu waktu:** penanda kecil di bawah grafik pada tiap ex-date aksi korporasi; marker dividen dibedakan bentuk/warnanya.

---

## 11. Status Uji (*State*) & Transisi

```
belum mulai ──(freeze pertama)──▶ berjalan ──(freeze terakhir + 20 bar)──▶ menunggu vonis
menunggu vonis ──▶ lulus | diperpanjang | gagal
diperpanjang ──(+1 freeze/bulan, aturan sama)──▶ berjalan ──▶ menunggu vonis
diperpanjang ──(batas 12 freeze/kohort tercapai, syarat belum terpenuhi)──▶ gagal
berjalan | diperpanjang ──(keputusan pemilik, alasan di DECISIONS)──▶ dihentikan
gagal | dihentikan ──▶ (hanya melalui uji baru dengan entri DECISIONS baru)
```

| Status app | Arti | Sinyal tampil di Saran? |
| :--- | :--- | :--- |
| `belum mulai` | Aturan terkunci, freeze pertama belum terjadi | Sesuai keadaan sebelumnya |
| `berjalan` | Freeze sedang dikumpulkan/dinilai | Ya, dengan status uji di sampingnya |
| `menunggu vonis` | Semua freeze selesai, menunggu perhitungan | Ya |
| `lulus` | Seluruh gerbang terpenuhi | Ya |
| `diperpanjang` | N kurang **atau** bukti belum cukup kuat | Ya, dengan label "belum terbukti" |
| `gagal` | Gerbang gagal atau batas perpanjangan habis | Tidak, bila uji berhak mengubah app (§6.6); kartu ke Arsip |
| `dihentikan` | Pemilik menghentikan uji sebelum vonis; bukan bukti gagal | Tidak (Arsip) |

* Setiap perubahan status dicatat (tanggal, status lama → baru, alasan, referensi freeze/`DECISIONS`).
* Perubahan status manual hanya untuk alasan integritas data, dengan alasan tertulis.

---

## 12. Rencana Implementasi & Jadwal

| Fase | Waktu | Lingkup | *Exit criteria* |
| :--- | :--- | :--- | :--- |
| **Fase 0 — Penguncian** | Sebelum 31 Des 2026 | Entri `DECISIONS` Uji B, Uji B′, hierarki uji; penghentian "rawan gerak besar"; cek `adjclose`; `idx127_v1`. | Entri bertanggal sebelum 31 Des. |
| **Fase 1 — Stabilisasi data** | Des 2026 – Jan 2027 | Idempotensi koreksi split, R1–R7, kalender bursa, Saran dari close final, notifikasi, filter likuiditas, penilaian Uji B/B′. | Uji §8.7 lulus; KPI-1, KPI-2 terpenuhi. |
| **Fase 2 — UI** | Januari 2027 | Panel Status Uji Maju (Uji A/B/B′), status uji di samping Saran, badge & marker Harga Disesuaikan, tampilan CI. | *Acceptance criteria* FR-01–FR-04 lulus. |
| **Fase 3 — Evaluasi** | Berjalan | Lihat jadwal. | Vonis tercatat dengan referensi freeze & `DECISIONS`. |

**Jadwal evaluasi:**

* **31 Des 2026** (bar terakhir ≤ 31 Des): freeze ke-2 Uji A sekaligus kohort pertama Uji B dan Uji B′.
* **±akhir Jan 2027:** kohort 31 Des selesai 20 bar; Uji B/B′ dinilai otomatis di panel.
* **Januari 2027:** mulai uji maju Portofolio "murah + sehat".
* **±akhir Feb 2027:** vonis Uji A bila S1 terpenuhi (freeze 30 Jan, bar 29 Jan, + 20 bar); dengan ±7 saran/freeze → total ±21 → `diperpanjang` per bulan, maksimal sampai freeze ke-12 (Okt 2027).
* **±akhir Mei 2027:** perkiraan Uji B/B′ mencapai N ≥ 30 (5 kohort). Uji B paling mungkin `diperpanjang` sampai banyak kohort; Uji B′ lebih cepat bisa diputuskan karena gerak pasar dihapus.
* **±Maret 2027 dst.:** konfirmasi uji maju Rapor per indikator yang memenuhi ≥ 3 bulan & ≥ 30 sinyal.
* **±Januari 2028:** vonis pertama Portofolio "murah + sehat".

---

## 13. Daftar Keputusan

Teks lengkap dan alasan tiap keputusan ada di entri `DECISIONS` yang dirujuk; tabel ini hanya indeks.

### 13.1 Sudah Diputuskan

| ID | Keputusan | Entri `DECISIONS` |
| :--- | :--- | :--- |
| K-01 | Freeze = kohort bulanan akhir bulan, dinilai setelah 20 bar; kurang sampel → diperpanjang | 2026-12-02 |
| K-02 | Jarak entri $0 \le (\text{close} - \text{EMA20})/\text{ATR14} \le 1{,}5$ | 2026-12-02 |
| K-03 | Exit Uji B: stop close × 0,95, target close × 1,10, *timeout* 20 bar | 2026-12-02 |
| K-04 | *Dedup* melekat pada kohort (satu saham sekali per freeze) | 2026-12-02 |
| K-05/K-06 | Gerbang: Uji A = S1–S3 tetap; Uji B = G1–G6; label status app tanpa rubrik bertingkat | 2026-12-02 |
| K-07 | "Rawan gerak besar" dihentikan sebelum vonis | 2026-12-02 |
| K-08 | Dividen neto 90% (PPh final 10%) di portofolio | 2026-12-02 |
| K-09 | Seri harga = `close` Yahoo + koreksi split app; `adjclose` dilarang | 2026-12-02 |
| K-10 | Universe `idx127_v1` | 2026-12-02 |
| K-11 | Saran hanya dari close final terakhir | 2026-12-02 |
| K-11b | Regime `down` = peringatan, Saran tetap tampil | 2026-11-23, 2026-12-02 |
| K-12 | Regime = close ^JKSE vs SMA50, tanpa histeresis | 2026-12-02 |
| K-13 | Risiko per trade 0,5% ekuitas | 2026-12-02 |
| K-14 | Likuiditas ADTV20 ≥ Rp2 miliar | 2026-12-02 |
| K-16 | *Yield* dividen IHSG untuk Baseline A = 2,5%/tahun | 2026-12-02 |
| K-17 | Notifikasi = banner app + popup Windows `msg *` | 2026-12-02 |
| K-18 | *Multiple testing* Rapor: BH q = 5% + wajib lolos log uji maju | 2026-12-01, 2026-12-02 |
| K-19 | Uji B maksimal 12 kohort | 2026-12-02 |
| K-20 | ~~Ganti exit bila Uji B lulus + $\bar{d} > 0$~~ — diganti K-25 | 2026-12-02 → 2026-12-12 |
| K-21 | G5 Uji B: maks 1 kohort dengan expectancy < −1% | 2026-12-02 |
| K-22 | Idempotensi split = deteksi lonjakan + `adjustments` | 2026-12-02 |
| K-23 | Uji B′ (gerbang G1′–G3′, maks 12 kohort) | 2026-12-09 |
| K-24 | Uji A `gagal` → Tren naik disembunyikan, fakta tetap | 2026-12-12 |
| K-25 | Hanya Uji A & Uji B′ yang mengubah app; Uji B informasi | 2026-12-12 |
| K-26 | Uji A maksimal 12 freeze | 2026-12-12 |
| K-27 | Freeze = `-cutoff` akhir bulan, sinyal dari hari bursa terakhir ≤ cutoff | 2026-12-12 |
| — | Tafsiran penilaian Uji B/B′ (kohort selesai, G3 → gagal, Baseline A/B, seed) | 2026-12-12 |

### 13.2 Masih Terbuka

| ID | Keputusan | Default yang diusulkan |
| :--- | :--- | :--- |
| K-15 | Batas ARA/ARB & fraksi harga terkini | Verifikasi ke aturan BEI terbaru, simpan sebagai konfigurasi berlaku-sejak (dibutuhkan R1, R3, laporan *slippage*). Fraksi awal `[ASUMSI]`: Rp1 (< 200), Rp2 (200–< 500), Rp5 (500–< 2.000), Rp10 (2.000–< 5.000), Rp25 (≥ 5.000) |
| K-28 | G6 Uji B tanpa R1–R7 | Bangun R1 + R4 sebelum ±akhir Jan 2027, atau persempit G6 ke rule yang aktif saat vonis |
| K-29 | Label Tunggu/Tren turun saat Uji A `gagal` | Ikut hilang (bunyi harfiah "saran diganti fakta saja") atau tetap tampil |
| A-1 | KPI-5 *job* harian selesai | ≥ 99% hari bursa |
| A-2 | Latensi panel Status Uji Maju | p95 < 2 s |
| A-3 | *Backup* | Snapshot harian data + `DECISIONS` + `research/frozen/`, retensi 30 hari |
| A-4 | *Lag* fundamental tanpa tanggal publikasi | +60 hari (kuartalan), +90 hari (tahunan) |
| A-5 | Metrik valuasi bank | PBV & ROE, tanpa EV/EBITDA |
| A-6 | R7 verifikasi ulang | Ambil ulang T+1 pagi; ambang close 0,5%, volume 5% |
| A-7 | Risiko stres | Turunkan lot bila kerugian 2× ARB > 2 × risiko per trade |
| A-8 | Ukuran posisi vs likuiditas | Nilai posisi ≤ 1% ADTV20 |

---

## Lampiran A — Daftar Periksa Sebelum Vonis

1. Aturan & ambang saat vonis sama dengan entri `DECISIONS` / file freeze saat lock (untuk portofolio: hash cocok).
2. Tidak ada anomali data terbuka pada ticker/tanggal yang dipakai trade (selama R1–R7 belum ada: catat "belum bisa dinilai").
3. Trade yang belum selesai pada tanggal vonis tidak dihitung dan tidak ditutup paksa; Uji B/B′ hanya menilai kohort selesai.
4. N ≥ syarat (lihat definisi N di glosarium); bila kurang → `diperpanjang`.
5. CI dihitung dengan *block bootstrap* per kohort.
6. Baseline dihitung pada jendela yang sama.
7. Hasil per regime dilaporkan terpisah.
8. Keputusan dan alasannya dicatat di `DECISIONS`.

---

## Lampiran B — Catatan Verifikasi Kode 2 Des 2026 (diarsipkan)

Isi lampiran ini (10 koreksi v1.5 → v1.5.1) sudah tergabung ke badan dokumen dan statusnya dilanjutkan di Lampiran C. Teks aslinya tersedia di riwayat git file ini (versi v1.6, commit `b18807b`).

---

## Lampiran C — Status Implementasi (satu-satunya tempat status)

Diperbarui setiap ada yang dibangun. Diverifikasi ke kode pada **12 Des 2026** (grep/curl).

### C.1 Sudah ada di kode

| Requirement | Bagian | Bukti di kode | Sejak |
| :--- | :--- | :--- | :--- |
| Idempotensi koreksi split + `adjustments` | §8.1 | `handlers/splits.go`, `TestRepairSplitsIdempotent` | Nov 2026 |
| Fetcher tanpa `adjclose` | §8.5 | `grep -rni adjclose stock-api/fetcher/` kosong | 2 Des |
| Saran dari close final + label "Saran per close …" | §9.1 | `finalPrices`, `Decision.AsOf` | 4 Des |
| Risiko per trade 0,5% + biaya | §9.3 | `RiskCalc.jsx`, `money.js` | 4 Des |
| Banner *job* gagal & data basi (R6) + popup Windows | §3.2, §8.3 | `/api/system-status`, `SystemBanner`, `forward_daily.cmd` | 4 Des |
| Status `dihentikan` + Arsip Uji | §10.1, §11 | `research_status.go`, `UjiMaju.jsx` | 4 Des |
| Panel Uji A + CI 90% & per regime (deskriptif) | FR-01, §6.3 | `saranStatus`, `saranDescriptive` | 9 Des |
| Badge & marker Harga disesuaikan (tanggal, rasio, close mentah, arah, metode) | FR-02, §10.2 | `ChartTab.jsx`, `describeAdjustment` | 2 Des |
| Peringatan regime pada Tren naik | FR-03 | `WarnRegime` di `decide()` | 23 Nov |
| Filter likuiditas di Screener & freeze | FR-06 | `min_turnover`, `minTurnover` | Nov 2026 |
| Deteksi libur dari ^JKSE | §8.2 | `dropHolidayFillers`, auto-update | Nov 2026 |
| Penilaian Uji B & Uji B′ + kartunya | §6.4, §6.5, FR-01 | `handlers/research_uji_b.go`, `UjiMaju.jsx` | 12 Des |
| Uji A batas 12 freeze | §6.3 | `saranMaxFreezes` | 12 Des |
| Freeze di hari libur dinilai dari bar `cutoff` | K-27 | `saranStatus` (`TestSaranCutoffOnHoliday`) | 12 Des |

### C.2 Belum ada di kode

Perlu *feature gate* sebelum dibangun; urutan bukan prioritas.

| # | Requirement | Bagian | Kondisi sekarang |
| :--- | :--- | :--- | :--- |
| 1 | *Sanity check* R1–R5, R7 + log anomali + banner anomali | §8.3, FR-05, KPI-2, G6 | Belum ada (grep "anomal" kosong). R1/R3 butuh K-15. Lihat K-28. |
| 2 | ADTV20 < Rp2 M dikecualikan dari Saran di semua jalur | FR-06 | `decide()` / `/decision` per saham tidak memeriksa turnover. |
| 3 | Label "Universe tanpa saham delisting — hasil kemungkinan *overstated*" | §2.2, §7.4 | Tidak ditemukan di UI. |
| 4 | Label "Belum divalidasi" untuk Tunggu/Tren turun | §2.2 | Tidak ada. |
| 5 | Catatan Rapor: dividen kotor, fundamental mulai 2022, bias *survivorship* | FR-04 | Tidak ditemukan di `Rapor.jsx`. |
| 6 | Status Uji A & B′ di samping Saran | FR-03, KPI-3 | Advisor/StockPanel tidak memanggil status uji. |
| 7 | Risiko stres (keluar setelah 2× ARB) | FR-06, §9.3 | Tidak ada di `RiskCalc`/`money.js`. |
| 8 | Tabel kalender bursa ke depan | §8.2 | Hanya deteksi libur ke belakang. |
| 9 | *Backup* harian, retensi 30 hari | §3.2 | Tidak ada; data hanya di git. |
| 10 | Popover tipe aksi/sumber/status verifikasi + daftar aksi korporasi | FR-02, §8.1, §10.2 | Butuh `data/corporate_actions.json` manual (Open `DECISIONS` 2026-12-02). |
| 11 | Suite regresi §8.7 (kontinuitas, rasio, indikator, fetch ulang, injeksi) | §8.7, KPI-1, KPI-2 | Hanya idempotensi split yang diuji. |
| 12 | Tampilan Saran saat Uji A `gagal` / Uji B′ `lulus` | §6.6 | Belum dibangun (dibutuhkan paling cepat ±akhir Feb 2027). |
| 13 | Baseline B dengan durasi pegang dicocokkan | §4.4, G3 Uji B | Penilaian Uji B mencocokkan tanggal, jumlah trade, dan exit, bukan durasi. Uji B hanya informasi (K-25); wajib dicocokkan untuk penilai Gerbang 1 Saran nanti. |

### C.3 Pengukuran

| Ukuran | Target | Terukur 12 Des 2026 |
| :--- | :--- | :--- |
| `GET /api/research/status` | p95 < 2 s `[ASUMSI]` | 1,3–1,6 s (3 panggilan; sebelumnya 3,5–4,0 s saat cache dingin) |
| `GET /api/advisor/screen` | p95 < 1 s | 0,32 s |

---

## Lampiran D — Riwayat Perubahan

| Versi | Perubahan utama |
| :--- | :--- |
| v1.3 | Draf awal. |
| v1.4 | Hasil audit: glosarium, pra-registrasi, gerbang berbasis CI, arsitektur data *raw immutable*, *sanity check* per tier ARA/ARB, *state machine*, NFR terukur, KPI, MoSCoW. |
| v1.5 | Disesuaikan dengan kode & keputusan pemilik: freeze = kohort bulanan; Uji A (exit ATR, S1–S3) dan Uji B (exit +10%/−5%, mulai 31 Des) dipisah; rubrik bertingkat dihapus → label status app; regime = peringatan tanpa histeresis; Saran dari close final; jarak entri EMA20 & ATR14 (k = 1,5); "rawan gerak besar" dihentikan; biaya 0,4% flat; dividen neto 90%; risiko 0,5%, ADTV20 ≥ Rp2 M; notifikasi banner + popup; pra-registrasi lewat `DECISIONS` + file freeze + hash. |
| v1.5.1 | Verifikasi ke kode (2 Des 2026): portofolio N = 5; grade Rapor sudah ada dari backtest; BH q = 5% (K-18 ditutup); big-move `dihentikan`; Saran berganti saat candle final. |
| v1.6 | Review metodologi `backtest-expert` (9 Des 2026): Uji B′ ditambahkan; riset ketahanan Saran (−0,52%/trade, ABANDON); OOS Saran dinyatakan terkontaminasi; status K-11, K-13, R6, arsip big-move. |
| v1.7 | Audit dokumen vs kode (12 Des 2026): hierarki uji (K-24, K-25), Uji A maks 12 freeze (K-26), tanggal freeze = hari bursa terakhir ≤ akhir bulan (K-27); status basi dibetulkan; Uji B′ masuk FR-01/§10.1/§12; Lampiran C status. |
| v1.8 | Restrukturisasi (12 Des 2026): **Ringkasan Status** di awal; status implementasi hanya di Lampiran C (badan dokumen tanpa "sudah/belum dibangun"); tabel aturan §6 diberi label "ringkasan — teks berlaku: `DECISIONS`"; §13 menjadi indeks ke `DECISIONS` tanpa mengulang angka; rujukan kode memakai nama fungsi; glosarium ditambah (Uji A/B/B′, kohort, kohort selesai, N, ADTV20, EMA20/ATR14) dan **definisi N dibetulkan** (S1 Uji A = jumlah saran, G1 Uji B/B′ = trade selesai); §6 dinomori ulang (6.4b → 6.5, hierarki → 6.6 sebelum "tindakan setelah gagal"); semua `[ASUMSI]` dikumpulkan di §13.2 (A-1…A-8); KPI-3 diberi cara ukur, KPI-6 dipindah jadi kewajiban panel; target latensi panel dilonggarkan ke < 2 s `[ASUMSI]` (diukur 1,3–1,6 s) — satu-satunya perubahan nilai, dan itu asumsi, bukan aturan uji; "koreksi *multiple testing*" dihapus dari Could (sudah ada); Lampiran B diarsipkan; riwayat perubahan dipindah ke Lampiran D. Isi aturan tidak berubah — dicek ulang 13 Des terhadap v1.6 (commit `b18807b`): empat perubahan isi yang tidak disengaja dikembalikan (Baseline B "durasi pegang dicocokkan", cakupan FR-06, G4 "MDD ditampilkan", tabel fraksi K-15) dan kalimat "trade belum selesai tidak dihitung" dipulihkan di §6.5. |
