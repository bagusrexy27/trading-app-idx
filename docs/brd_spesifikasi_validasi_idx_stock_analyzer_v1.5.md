# Business Requirements Document (BRD) & Spesifikasi Teknis Validasi

## IDX Stock Analyzer (v1.6 — Riset Berbasis Bukti, Integritas Data & Transparansi Eksekusi)

**Status:** Acuan Pengembangan Pribadi — Fase 0 selesai (2 Des 2026); ambang Uji B (2 Des) dan Uji B′ (9 Des) dikunci di `DECISIONS` **sebelum freeze 31 Des 2026**. Nama file tetap `…v1.5.md` agar rujukan lama tidak putus.

**Pemilik Produk & Pengguna Tunggal:** Bagus Rexy Wibowo

**Tanggal revisi:** 9 Desember 2026

**Cakupan:** *Engine* riset, integritas data (aksi korporasi, *sanity check*, dividen), *guardrail* eksekusi harian, metodologi validasi, gerbang kelulusan uji maju, *state* eksperimen, serta UX/UI (*Status Uji Maju* & *Harga Disesuaikan*).

> **Konvensi:** `[ASUMSI]` = nilai yang belum dikonfirmasi pemilik. `[KODE]` = nilai yang diambil dari implementasi yang berjalan dan menjadi sumber kebenaran. Jika BRD dan kode berbeda pada item `[KODE]`, **kode + `DECISIONS` yang berlaku**; BRD wajib diperbarui.

### Riwayat Perubahan

| Versi | Perubahan utama |
| :--- | :--- |
| v1.3 | Draf awal. |
| v1.4 | Hasil audit: glosarium, pra-registrasi, gerbang berbasis CI, arsitektur data *raw immutable*, *sanity check* per tier ARA/ARB, *state machine*, NFR terukur, KPI, MoSCoW. |
| v1.5 | Disesuaikan dengan kode & keputusan pemilik: (1) "freeze" = **kohort bulanan**; (2) dipisah menjadi **Uji A** (exit ATR, kriteria S1–S3 tetap) dan **Uji B** (exit +10%/−5%, kohort mulai 31 Des, dinilai berpasangan dengan A); (3) rubrik bertingkat dihapus → **status gerbang saja** dengan label app (*lulus / diperpanjang / gagal*); (4) *regime* = **peringatan (soft gate)**, tanpa histeresis; (5) Saran hanya dari close terakhir yang final; (6) jarak entri berbasis **EMA20 & ATR14 (k = 1,5)**; (7) penanda "rawan gerak besar" **dihentikan sebelum vonis**; (8) biaya uji 0,4% flat; (9) dividen neto 90%; (10) risiko per trade 0,5%, likuiditas ADTV20 ≥ Rp2 miliar; (11) notifikasi = banner app + popup Windows; (12) pra-registrasi memakai mekanisme yang sudah ada (`DECISIONS`, `research/frozen/*.json`, hash). |
| v1.5.1 | Verifikasi ke kode (2 Des 2026): portofolio N = 5 (bukan 10); notifikasi/data basi/job gagal = keputusan, belum dibangun; grade Rapor sudah ada dari backtest; Rapor sudah memakai BH q = 5% (K-18 ditutup); big-move "dihentikan sebelum vonis" (bukan `gagal`); Saran pindah ke close hari ini saat candle final, tidak menunggu *job* 17:00. Rincian di **Lampiran B**. |
| v1.6 | Review metodologi dengan skill `backtest-expert` (9 Des 2026): (1) **Uji B′** ditambahkan (§6.4b) — gerbang CI dihitung dari selisih terhadap semua saham likuid di tanggal yang sama, karena G2 Uji B (hasil mentah per kohort) praktis tidak bisa lulus (§4.3); (2) hasil **riset ketahanan Saran** dicatat di §1.3 (−0,52%/trade satu posisi per saham; backtest = ABANDON menurut kriteria skill); (3) §7.1: OOS Saran dinyatakan terkontaminasi; (4) status diperbarui: K-11 (§9.1), K-13 (§9.3), popup R6 (§8.3), arsip big-move (§6.6) sudah dibangun 4 Des; CI 90% Uji A tampil deskriptif di panel. |

---

## 0. Glosarium Baku

| Istilah | Definisi |
| :--- | :--- |
| **Freeze (kohort)** | Pada tanggal freeze (akhir bulan), daftar saham yang sedang bersinyal dibekukan bersama rencananya, lalu hasilnya dinilai setelah **20 bar** `[KODE]`. Satu freeze ±7 trade (pengamatan 30 Nov). |
| **Jadwal freeze** | Akhir bulan: 30 Nov 2026, 31 Des 2026, 30 Jan 2027, dst. `[KODE]` |
| **Trade selesai** | Sinyal dalam kohort yang sudah keluar lewat target, stop, atau *timeout* 20 bar. Hanya ini yang dihitung N. |
| **Diperpanjang** | Syarat vonis belum terpenuhi → ditambah satu freeze lagi per bulan, aturan tidak berubah `[KODE]`. |
| **Lock / pra-registrasi** | Aturan & ambang tercatat di `DECISIONS` dan file `research/frozen/<tanggal>.json`, dan (untuk portofolio) dijaga hash `APPROVED_CORE_SHA256` di `forward.py` `[KODE]`. Perubahan aturan = uji baru. |
| **Regime** | `up` jika close ^JKSE ≥ SMA50(close ^JKSE), `down` jika di bawahnya (§9.2) `[KODE]`. |
| **Data final** | Bar harian yang sudah lolos *sanity check* dan dipakai *job* harian (§8.6). |
| **Status app** | `belum mulai`, `berjalan`, `menunggu vonis`, `lulus`, `diperpanjang`, `gagal` (§11) `[KODE]`; tambahan `dihentikan` (dihentikan pemilik sebelum vonis, bukan `gagal`) — belum ada di kode. |

---

## 1. Latar Belakang & Tujuan Bisnis

### 1.1 Konteks Produk

**IDX Stock Analyzer** adalah aplikasi pribadi untuk membantu keputusan beli atau tahan saham BEI dengan prinsip: **setiap saran harus memiliki bukti terukur setelah biaya transaksi**.

1. **Alat Bantu Harian:** data harian sejak 2020 untuk 127 saham IDX (grafik diperbarui tiap 15 menit pada jam bursa dari Yahoo), grafik dengan 15+ indikator dan *support/resistance* otomatis, Saran (*Tren naik*, *Tunggu*, *Tren turun*), *screener*, kalkulator risiko, portofolio, badge IHSG, ringkasan pasar, kalender dividen, saham syariah, penanda IDX30/LQ45, *skill* "cek ombak", kamus, dan game tebak *candle*.
2. **Laboratorium Riset:** pengujian apakah saran dan indikator untung setelah biaya dan mengungguli *baseline*, dengan **Rapor Indikator** (grade A–F, 120+ indikator) dan **Uji Maju** berbasis freeze.

> Indikator grafik (15+) adalah alat visual; indikator Rapor (120+) adalah objek riset. Indikator tidak menjadi pemicu Saran kecuali lulus gerbang §6.

### 1.2 Pengguna & Masalah Utama

* **Pengguna tunggal:** pemilik produk, investor/trader ritel IDX dengan latar teknis.
* **Masalah:** sinyal teknikal tampak meyakinkan tetapi mayoritas tidak untung setelah biaya; tanpa disiplin validasi, keputusan rentan bias konfirmasi dan *overfitting*.
* **Risiko pengguna tunggal:** tidak ada *reviewer* → godaan mengubah aturan tinggi. Mitigasi: `DECISIONS` + frozen JSON + hash, dan larangan mengubah aturan selama uji berjalan.

### 1.3 Temuan & Batasan Saat Ini

* **Arah harga jangka pendek sulit ditebak.** Mayoritas indikator teknikal kalah setelah biaya; pendekatan valuasi lebih menjanjikan; kekuatan utama sistem adalah deteksi *regime* dan pengelolaan risiko.
* **Riset ketahanan Saran (9 Des 2026, `research/saransens`, deskriptif):** dengan satu posisi per saham (cara trader sungguhan), sinyal "Tren naik" + exit ATR menghasilkan **−0,52%/trade** setelah biaya (CI 90% −1,08 … +0,05; n 3.440, 2020–Des 2026, ADTV20 ≥ Rp2 M); IHSG ≥ MA50 ≈ 0 (−0,04%), < MA50 −1,65%; hanya 2 dari 7 tahun positif; semua varian parameter ±30% dan biaya 0,6–0,8% tetap negatif. Angka kalibrasi app lebih tinggi (+0,33% saat ≥ MA50) karena menghitung trade yang tumpang tindih. Menurut kriteria `backtest-expert` bukti backtest = **ABANDON**; ekspektasi realistis untuk Uji A/B/B′ adalah `gagal`. Vonis resmi tetap dari uji maju — aturan tidak diubah.
* **Status uji maju (per 9 Des 2026):**

| Uji | Isi | Status | Target vonis |
| :--- | :--- | :--- | :--- |
| **Uji A — Saran "Tren naik" (exit ATR)** | Entri §6.2, exit rencana ATR (`planOutcome`), kriteria S1–S3 di `research/frozen/2026-11-30.json` | `berjalan` — freeze 30 Nov sudah dibekukan | ±akhir Feb 2027 (freeze 30 Jan + 20 bar); `diperpanjang` per bulan bila S1 belum terpenuhi |
| **Uji B — Saran "Tren naik" (exit %)** | Sinyal identik dengan Uji A, exit +10% / −5% / 20 bar, dinilai berpasangan per sinyal | `belum mulai` — kohort pertama 31 Des 2026 | ±akhir Mei 2027 bila ±7 trade/kohort (5 kohort Des–Apr + 20 bar) |
| **Uji B′ — Saran "Tren naik" (exit %, vs pasar)** | Sinyal & exit = Uji B; gerbang CI dari selisih terhadap semua saham likuid di tanggal yang sama (§6.4b) | `belum mulai` — kohort pertama 31 Des 2026 | Sama dengan Uji B (G1′ N ≥ 30); maks 12 kohort |
| **Penanda "rawan gerak besar"** | Label "bergerak besar atau tidak" setelah 20 bar | **`dihentikan` sebelum vonis (2 Des 2026)** — baru 1 dari 3 freeze dinilai (0/8 pada freeze 2 Nov). Aturan terkunci memvonis dari gabungan 3 freeze, jadi ini **bukan** `gagal`; pemilik memutuskan berhenti. Freeze Des/Jan tidak dibuat | — |
| **Portofolio "murah + sehat"** | **5 posisi** (N = 5, bobot sama, buffer 10; user melihat daftar rekomendasi 10 besar), rebalance kuartalan, stop-loss 12,5%, dividen neto 90% `[KODE]`, aturan inti dikunci `APPROVED_CORE_SHA256` (`DECISIONS` 2026-11-30) | `belum mulai` — mulai Januari 2027 | Setelah 4 kuartal (±Jan 2028), atau `diperpanjang` hingga 8 kuartal |
| **Indikator Rapor** | Grade A–F sudah ada dari backtest 2020–2026; sinyal juga dicatat setiap hari bursa pukul 17:00 (log uji maju, tanpa freeze) | `berjalan` (mengumpulkan log) | Konfirmasi uji maju per indikator: ≥ 3 bulan **dan** ≥ 30 sinyal, arah sama dengan backtest (`DECISIONS` 2026-11-23) |

* **Batasan data & komersialisasi:** Yahoo memiliki jeda, tidak memuat saham *delisting* (bias *survivorship*), fundamental mulai 2022 dan bersifat *restated*. Universe 127 saham adalah **pilihan manual/campuran** (dibekukan sebagai `idx127_v1`). Hanya untuk pemakaian pribadi (izin OJK & lisensi data).
* **Pembaruan terakhir:** perbaikan otomatis data rusak akibat *split* sudah diterapkan (hanya menskalakan harga; contoh PACK 3280 → 272).

### 1.4 Tujuan *Improvement*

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
| KPI-3 | Saran yang menampilkan bukti + status uji | 100% | Uji UI |
| KPI-4 | Uji dengan ambang tercatat di `DECISIONS` sebelum freeze pertamanya | 100% | Tanggal entri `DECISIONS` < tanggal freeze pertama |
| KPI-5 | Hari bursa dengan *job* harian selesai (ada penanda selesai) | ≥ 99% `[ASUMSI]` | Penanda selesai per hari bursa |
| KPI-6 | Hasil per kohort Uji A vs Uji B | Dilaporkan tiap kohort (pemantauan) | Panel Status Uji Maju |

---

## 2. Ruang Lingkup & Prioritas

### 2.1 In-Scope (MoSCoW)

| Prioritas | Fase | Item |
| :--- | :--- | :--- |
| **Must** | 0 | Catat ambang Uji B di `DECISIONS` + frozen JSON sebelum 31 Des; catat penghentian penanda "rawan gerak besar" di `DECISIONS`; ~~pastikan fetcher tidak menyimpan `adjclose`~~ **selesai 2 Des: `grep -rni adjclose stock-api/fetcher/` kosong** (§8.5). |
| **Must** | 1 | Idempotensi koreksi *split* (§8.1), *sanity check* R1–R7 (§8.3), kalender bursa (§8.2), Saran hanya dari close final (§9.1), filter likuiditas Rp2 miliar (sudah ada), notifikasi kegagalan (§3.2). |
| **Should** | 2 | Panel Status Uji Maju dengan Uji A/B berdampingan (§10.1), badge & marker Harga Disesuaikan (§10.2), tampilan CI 90% (§4.3). |
| **Could** | 3+ | Laporan sensitivitas *slippage* berbasis fraksi (§4.1), koreksi *multiple testing* Rapor (§5.2), universe *point-in-time*, fundamental *as-first-reported*, metrik valuasi khusus bank. |

### 2.2 Out-of-Scope

* *Auto-trading* ke sekuritas.
* Layanan publik/berlangganan.
* Rekonstruksi saham *delisting* atau fundamental sebelum 2022. **Konsekuensi:** semua hasil *backtest* diberi label "Universe tanpa saham delisting — hasil kemungkinan *overstated*".
* Validasi Saran *Tunggu* dan *Tren turun* (tampil sebagai informasi, label "Belum divalidasi").
* Melanjutkan penanda "rawan gerak besar" (dihentikan sebelum vonis; desain ulang hanya sebagai uji baru dengan metrik *precision/recall/lift*).

---

## 3. Kebutuhan Fungsional & Non-Fungsional

### 3.1 Kebutuhan Fungsional (*Acceptance Criteria*)

#### FR-01 — Panel "Status Uji Maju"

```gherkin
Given sebuah uji dengan freeze aktif
Then  status app = "berjalan" dan tampil "bar sejak freeze terakhir x dari 20"
And   tampil jumlah trade selesai kumulatif vs syarat minimum (mis. 14/30)
And   tampil expectancy bersih sementara + CI 90% (informasi; gerbang mengikuti §6)
And   target vonis dihitung otomatis dari jadwal freeze + 20 bar, dan bergeser jika "diperpanjang"

Given Uji A dan Uji B
Then  keduanya tampil berdampingan dengan hasil berpasangan per kohort (B − A)

Given status = "gagal"
Then  uji hanya tampil di bagian lipat "Arsip Uji"
And   sinyalnya TIDAK muncul di Saran maupun Screener

Given uji apa pun
Then  tampil referensi lock: tanggal entri DECISIONS dan file frozen JSON / hash
```

#### FR-02 — Penanda "Harga Disesuaikan"

```gherkin
Given ticker X memiliki ≥ 1 aksi korporasi non-dividen yang sudah diterapkan
When  grafik X dibuka
Then  badge "Harga disesuaikan" tampil di samping ticker
And   popover memuat tiap aksi: tanggal, rasio, close mentah sebelum → sesudah, metode, catatan [KODE]
And   (Fase 1, setelah daftar aksi korporasi manual ada) tipe aksi, sumber, status verifikasi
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
And   status Uji A & Uji B tampil di samping Saran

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
| **Latensi** | Panel Status Uji Maju p95 < 300 ms (dibaca dari ringkasan yang sudah dihitung); metadata Harga Disesuaikan ikut *payload* grafik (< 5 KB); Screener 127 saham p95 < 1 s. `[ASUMSI]` |
| ***Job* gagal** | Hari bursa tanpa penanda selesai pada *job* harian. Penanda sudah ada (baris `done` di `research/out/forward_daily.log`); **deteksinya belum dibangun**. Contoh nyata: 30 Nov tidak ada *run*, 1 Des dan 24 Nov tanpa `done`. |
| **Data basi** | Setelah 16:15 WIB, bar terbaru saham lebih tua dari sesi ^JKSE terakhir. Logika finalitas sudah ada di `handlers/autoupdate.go`; **tampilannya belum dibangun**. |
| **Notifikasi** | (1) Banner di aplikasi untuk *job* gagal, data basi, dan anomali data; (2) popup Windows (`msg *`) dari *job* harian bila sebuah langkah gagal. Tidak ada layanan notifikasi eksternal. **Keputusan K-17, belum dibangun (Fase 1).** |
| ***Observability*** | Log per *run*: waktu mulai/selesai, langkah, jumlah ticker, baris masuk/keluar, anomali, status. |
| **Reprodusibilitas** | Setiap hasil uji/vonis dapat ditelusuri ke entri `DECISIONS`, frozen JSON, dan *commit* kode. |
| ***Backup*** | Snapshot harian folder data + `DECISIONS` + `research/frozen/`, retensi 30 hari `[ASUMSI]`. |
| **Zona waktu** | Tanggal bursa disimpan dalam WIB. |
| **Anti-Overclaim** | Angka kinerja selalu tampil bersama N; proyeksi berupa rentang; label batasan data selalu tampil. |

---

## 4. Teknis Analisa & Perhitungan Setelah Biaya IDX

### 4.1 Biaya Transaksi

* **Biaya uji (Uji A, Uji B, kalibrasi):** **0,4% per *round-trip*, flat** `[KODE]` (≈ 0,15% beli + 0,25% jual termasuk PPh final 0,1%).
* **Batasan yang diakui:** biaya flat tidak memodelkan *slippage* fraksi harga. Untuk saham harga rendah, 1 tick bisa ≥ 1% per sisi, sehingga hasil uji pada saham tersebut kemungkinan terlalu optimistis.
* **Laporan sensitivitas `[Could]`:** hitung ulang hasil dengan tambahan 1 tick per sisi (tidak memengaruhi gerbang; hanya informasi). Fraksi `[ASUMSI: verifikasi aturan BEI]`: Rp1 (< 200), Rp2 (200–< 500), Rp5 (500–< 2.000), Rp10 (2.000–< 5.000), Rp25 (≥ 5.000).
* **Lot:** 1 lot = 100 lembar; lot dibulatkan ke bawah (kalkulator risiko).

### 4.2 Return Bersih per Trade

$$C_{\text{in}} = P_{\text{beli}} \times Q \times (1 + f_{\text{beli}})$$

$$C_{\text{out}} = P_{\text{jual}} \times Q \times (1 - f_{\text{jual}}) + D_{\text{neto}}$$

$$r_i = \frac{C_{\text{out}} - C_{\text{in}}}{C_{\text{in}}}$$

* **Seri harga:** `close` Yahoo (sudah disesuaikan split, **tidak** disesuaikan dividen) + koreksi split aplikasi (§8.1). **`adjclose` dilarang** karena memuat dividen.
* **Dividen per jalur `[KODE]`:**

| Jalur | Perlakuan dividen |
| :--- | :--- |
| Saran / kalibrasi / Uji A / Uji B (`planOutcome`) | Tidak dihitung (hanya harga). Dengan horizon 20 bar dampaknya kecil; hasil sedikit konservatif. |
| Portofolio "murah + sehat" (`research/porto/sim.py`) | Dikreditkan pada tanggal ex ke pemegang di close sebelumnya, **neto 90%** (PPh final 10%, `DIV_NET`, `research/porto/rules.py`). Pembanding pasar juga neto 90%. |
| Rapor (`research/rapor/series.go`) | Dividen kotor. Dampak kecil karena Rapor mengukur selisih terhadap semua saham pada tanggal yang sama. |

### 4.3 Metrik Kinerja

$$\text{Expectancy} = \frac{1}{N}\sum_{i=1}^{N} r_i = (W \times \bar{r}_{\text{win}}) - (L \times |\bar{r}_{\text{loss}}|)$$

* **Expectancy per hari pegang:** $\sum r_i / \sum h_i$ ($h_i$ = jumlah bar trade ke-$i$), ditampilkan berdampingan agar horizon berbeda dapat dibandingkan.
* **Profit Factor bersih:** $\sum_{r_i>0} r_i \,/\, \sum_{r_i<0} |r_i|$.
* **CI 90%:** *block bootstrap* dengan **blok = kohort freeze** (trade dalam satu kohort masuk di tanggal yang sama sehingga hasilnya berkorelasi). Konsekuensi yang harus dipahami: dengan 3–5 kohort, CI akan sangat lebar; jumlah sampel independen ≈ jumlah kohort, bukan jumlah trade.
* **Kekuatan uji (v1.6):** hasil mentah satu kohort didominasi gerak pasar bulan itu (kohort 30 Nov: Tren naik −6,49% vs acak −6,52%). Sebaran rata-rata per bulan ±3% (riset `saransens`), sehingga dengan 12 kohort batas bawah CI 90% hasil mentah baru > 0 bila rata-rata ≥ ±+1,4%/trade — jauh di atas backtest terbaik (≈ 0). Karena itu G2 Uji B hampir pasti berakhir "tidak terbukti" apa pun mutu sinyalnya. Uji B′ (§6.4b) memakai selisih terhadap semua saham likuid di tanggal yang sama, yang menghapus gerak pasar.
* **Perbandingan berpasangan Uji B vs Uji A:** untuk tiap sinyal $j$, $d_j = r_j^{B} - r_j^{A}$; laporkan rata-rata $\bar{d}$ dan CI 90% (*block bootstrap* per kohort).
* **Streak rugi:** ditampilkan, **bukan gerbang**.

### 4.4 *Baseline*

1. **Baseline A — IHSG *total return*:** IHSG + *dividend yield* indeks 2,5%/tahun (K-16, dikunci), pada jendela yang sama.
2. **Baseline B — *random entry*:** 1.000 simulasi; universe sama; jumlah trade, tanggal masuk, dan durasi pegang dicocokkan; biaya sama. Unggul bila expectancy > persentil ke-90.
3. **Matched-window:** return tiap sinyal pada 5/10/20 hari dibandingkan dengan return saham dan IHSG pada jendela yang sama.
4. **Regime:** karena *regime* adalah peringatan (bukan gerbang), seluruh sinyal termasuk yang muncul saat *regime* `down` **ikut dihitung**; hasil wajib juga dilaporkan terpisah per *regime*.

---

## 5. Rapor Indikator

### 5.1 Penilaian

* Grade A–F Rapor **mengikuti definisi di kode Rapor** (`research/rapor/validate.go`), yaitu selisih hasil terhadap semua saham pada tanggal yang sama `[KODE]`. Grade **sudah diberikan** dari backtest 2020–2026 (laporan `research/rapor/*.json`):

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

### 5.2 Risiko *Multiple Testing* `[KODE]`

Dengan 120+ indikator, sekitar 5% akan tampak bagus murni karena kebetulan. Sudah ditangani: Rapor memakai koreksi **Benjamini–Hochberg q = 5%** (`qMax`, `research/rapor/validate.go:16`) atas semua uji, **dan** indikator wajib lolos log uji maju sebelum dipakai di app (`DECISIONS` 2026-12-01). K-18 ditutup.

---

## 6. Gerbang Kelulusan Uji Maju

### 6.1 Pra-Registrasi (mekanisme yang sudah ada)

* Setiap uji wajib memiliki: (a) entri di `DECISIONS` berisi aturan & ambang, (b) file `research/frozen/<tanggal>.json` per freeze, (c) untuk portofolio, hash `APPROVED_CORE_SHA256` di `forward.py` — freeze ditolak bila aturan inti berubah tanpa persetujuan baru di `DECISIONS` `[KODE]`.
* Entri `DECISIONS` untuk uji baru wajib dibuat **sebelum freeze pertamanya**.
* Mengubah aturan uji yang berjalan = uji baru; hasil lama tidak dicampur.

### 6.2 Aturan Sinyal "Tren naik" (bersama untuk Uji A & Uji B) `[KODE]`

| Komponen | Aturan |
| :--- | :--- |
| Tren pendek & menengah | Naik (definisi persis mengikuti `stock-api/analysis/saran.go`). |
| Jarak dari rata-rata | $0 \le \dfrac{\text{close} - \text{EMA20}}{\text{ATR14}} \le 1{,}5$ — EMA20 = rata-rata eksponensial 20 hari dari close; ATR14 = *Average True Range* 14 hari (Wilder); close di bawah EMA20 tidak lolos; ATR = 0 tidak lolos; nilai dari bar terakhir saham. Kode: `saran.go`, konstanta `saranMaxExtATR = 1.5` (baris 32), perhitungan baris 47–63. Dikunci `DECISIONS` 2026-11-23 (hasil riset 2026-11-20). |
| RSI | 50–65. |
| Likuiditas | ADTV20 ≥ Rp2 miliar (`avgTurnoverBn(d.Prices, 20)`, rata-rata close × volume 20 hari; `minTurnover = 2.0` di `research/blindtest/main.go:35`). |
| Universe | `idx127_v1`. |
| Waktu evaluasi | Sinyal dari bar harian final (§9.1). |

### 6.3 Uji A — Saran "Tren naik" dengan Exit ATR

* **Exit:** rencana ATR sesuai `planOutcome` (entri, penanganan *gap*, urutan stop-dulu, *timeout* 20 bar, biaya 0,4%) `[KODE]`.
* **Gerbang:** **S1–S3 di `research/frozen/2026-11-30.json`, tanpa tambahan** `[KODE]`. S1: gabungan freeze minimal 30 trade; bila kurang → `diperpanjang` satu freeze per bulan.
* **Jadwal:** freeze 30 Nov, 31 Des, 30 Jan; vonis ±akhir Feb 2027 bila S1 terpenuhi.
* **Catatan transparansi:** S1–S3 tidak mensyaratkan CI. Panel tetap **menampilkan** CI 90% Uji A sebagai informasi agar kekuatan bukti terlihat; CI tidak mengubah vonis Uji A.

### 6.4 Uji B — Saran "Tren naik" dengan Exit Persentase

* **Sinyal:** identik dengan Uji A (freeze yang sama), mulai **kohort 31 Des 2026**. Kohort 30 Nov **tidak** dihitung karena aturan exit B ditetapkan setelah kohort itu terlihat.
* **Exit:** jangkar = close hari sinyal; **stop = close × 0,95**, **target = close × 1,10**; entri, *gap*, urutan stop-dulu, *timeout* 20 bar, biaya 0,4%, dan universe sama dengan `planOutcome` `[KODE]`.
* **Penilaian:** berpasangan per sinyal terhadap Uji A (§4.3) **dan** gerbang mandiri berikut:

| # | Syarat | Ambang |
| :--- | :--- | :--- |
| G1 | Sampel | N trade selesai ≥ 30; bila kurang → `diperpanjang`. |
| G2 | Expectancy | Batas bawah CI 90% (*block bootstrap* per kohort) > 0 → memenuhi; *point estimate* > 0 tetapi batas bawah CI ≤ 0 → `diperpanjang`; *point estimate* ≤ 0 setelah N ≥ 30 → `gagal`. **Catatan:** dengan 5 kohort, *bootstrap* hanya punya 5 blok sehingga CI sangat kasar dan hampir pasti belum > 0; hasil yang paling mungkin adalah `diperpanjang` sampai mendekati batas 12 kohort (±Des 2027). |
| G3 | Baseline | Unggul atas Baseline A **dan** Baseline B (§4.4). |
| G4 | Risiko | MDD **baru menjadi gerbang setelah simulasi portofolio Uji B tersedia**; sebelum itu hanya ditampilkan. Streak rugi hanya ditampilkan. |
| G5 | Stabilitas | Tidak lebih dari 1 kohort dengan expectancy < −1% (K-21, dikunci). |
| G6 | Integritas | Tidak ada anomali data terbuka pada ticker/tanggal yang dipakai. |

* **Batas perpanjangan:** maksimal **12 kohort** total (K-19, dikunci); bila setelah itu G2 belum memenuhi → `gagal` dengan alasan "tidak terbukti".
* **Keputusan memakai exit B di aplikasi** (menggantikan exit A) hanya bila Uji B `lulus` **dan** rata-rata selisih berpasangan $\bar{d} > 0$ (K-20, dikunci).
* Semua ambang di atas **sudah dikunci di `DECISIONS` 2026-12-02**, sebelum freeze 31 Des 2026. Mengubahnya = uji baru.
* **Catatan v1.6:** G2 hampir tidak bisa dicapai dengan 12 kohort (§4.3). Uji B tetap berjalan dan dilaporkan apa adanya; Uji B′ ditambahkan sebagai uji terpisah.

### 6.4b Uji B′ — Saran "Tren naik" dengan Exit Persentase, Dinilai terhadap Pasar

Dikunci di `DECISIONS` 2026-12-09, sebelum kohort Uji B pertama terlihat.

* **Sinyal & exit:** identik dengan Uji B (freeze yang sama, kohort mulai 31 Des 2026; stop close × 0,95, target close × 1,10, timeout 20 bar, biaya 0,4%, `analysis.PlanOutcome`).
* **Ukuran utama:** per sinyal $e_j = r_j - \bar{r}^{\text{pasar}}_{k}$, dengan $\bar{r}^{\text{pasar}}_{k}$ = rata-rata hasil exit yang sama pada semua saham ADTV20 ≥ Rp2 miliar di tanggal freeze kohort $k$.

| # | Syarat | Ambang |
| :--- | :--- | :--- |
| G1′ | Sampel | N trade selesai ≥ 30; kurang → `diperpanjang`. |
| G2′ | Keunggulan vs pasar | Batas bawah CI 90% rata-rata $e$ (*block bootstrap*, blok = kohort, seed tetap) > 0 → memenuhi; rata-rata $e$ > 0 tetapi batas bawah ≤ 0 → `diperpanjang`; rata-rata $e$ ≤ 0 setelah N ≥ 30 → `gagal`. |
| G3′ | Untung absolut | Rata-rata hasil mentah setelah biaya > 0 (*point estimate*). |

* **LULUS** = G1′ + G2′ + G3′. Maksimal **12 kohort**; bila G2′ belum memenuhi → `gagal` ("tidak terbukti"). Hasil per *regime* dilaporkan terpisah (deskriptif). Trade yang belum selesai pada tanggal vonis tidak dihitung.
* Satu exit saja (tanpa varian ATR "A′") untuk membatasi jumlah uji. Mengubah ambang = uji baru.

### 6.5 Portofolio "murah + sehat"

* Aturan inti (**5 posisi** (N = 5) bobot sama, buffer 10, rebalance kuartalan, pegang ±3 bulan, stop-loss 12,5%, dividen neto 90%, pembanding pasar neto 90%; keluaran untuk user = daftar rekomendasi 10 besar) dikunci di `DECISIONS` 2026-11-30 + `APPROVED_CORE_SHA256` `[KODE]`.
* Vonis setelah 4 kuartal; `diperpanjang` hingga 8 kuartal bila belum memenuhi `[KODE]`.

### 6.6 Penanda "rawan gerak besar"

* **Status: `dihentikan` sebelum vonis (2 Des 2026).** Aturan yang dikunci (`DECISIONS` 2026-11-03) memvonis dari gabungan 3 freeze (Nov, Des, Jan) dan menyatakan satu freeze terlalu kecil untuk diputuskan. Baru freeze 2 Nov yang dinilai (0/8 vs 1,2% semua saham). Karena itu status yang jujur adalah **dihentikan oleh pemilik**, bukan `gagal`. Alasan berhenti: replay historis label vol250 lulus 23% vs daftar acak 25%, dan metrik lamanya tidak cocok untuk penanda volatilitas.
* Tidak pernah tampil di Saran/Screener. Freeze 2 Nov dan 30 Nov tetap disimpan sebagai arsip; freeze Des/Jan tidak dibuat.
* Sudah dicatat di `DECISIONS` 2026-12-02 dan kartunya ada di bagian "Arsip Uji" tab Status uji maju (4 Des).
* Desain ulang hanya sebagai uji baru dengan metrik *precision*, *recall*, dan *lift* terhadap *base rate*.

### 6.7 Tindakan setelah `gagal`

Status `gagal`, sinyal disembunyikan dari Saran & Screener, tetap tersimpan di Arsip. Tidak ada pengaktifan ulang langsung; satu-satunya jalan adalah uji baru dengan entri `DECISIONS` baru.

---

## 7. Metodologi Pembagian Data & *Look-Ahead Bias*

### 7.1 Harga & Teknikal (sejak 2020)

| Periode | Kegunaan | Aturan |
| :--- | :--- | :--- |
| *In-sample* 2020–2023 | Perumusan aturan & ambang. | Bebas *tuning*. |
| *Out-of-sample* 2024 – tanggal lock | Uji buta dengan parameter terkunci. | Dilarang *tuning*; bila diubah, OOS dinyatakan terkontaminasi. |
| *Forward test* setelah lock | Uji maju berbasis freeze. | Gerbang §6. |

> **Catatan v1.6 — OOS Saran terkontaminasi:** pola "Tren naik" (§6.2) disusun 20 Nov 2026 setelah seluruh periode, termasuk TEST Des 2025+, sudah dilihat berkali-kali. Angka OOS/TEST di riset 20 Nov karena itu bukan bukti di luar sampel; satu-satunya bukti bersih untuk Saran adalah uji maju (Uji A, B, B′).

### 7.2 Fundamental & Valuasi (sejak 2022)

| Periode | Kegunaan |
| :--- | :--- |
| *In-sample* 2022–2024 | Perancangan kriteria "murah + sehat". |
| *Out-of-sample* 2025 – Q3 2026 | Validasi tanpa mengubah formula (laporan Q4 2026 baru terbit ±Maret 2027). |
| *Forward test* mulai Januari 2027 | Eksekusi per freeze dengan aturan terkunci. |

### 7.3 Pencegahan *Look-Ahead* Fundamental

* Pakai tanggal publikasi bila tersedia; jika tidak, *lag* +60 hari (kuartalan) dan +90 hari (tahunan) `[ASUMSI]`; laporan terlambat dianggap belum tersedia.
* Fundamental Yahoo bersifat *restated* → label "risiko *look-ahead* residual". *Snapshot* fundamental per tanggal *fetch* disimpan mulai sekarang sebagai sumber *as-first-reported*.
* EPS, BVPS, dan jumlah saham disesuaikan dengan faktor split yang sama dengan harga.
* EV/EBITDA tidak dipakai untuk bank & lembaga keuangan `[ASUMSI: gunakan PBV & ROE]`.

### 7.4 Bias Universe

* Universe `idx127_v1` = pilihan manual/campuran; daftar & tanggal pembekuan dicatat di `DECISIONS`.
* Keanggotaan IDX30/LQ45/DES saat ini tidak boleh dipakai sebagai filter historis tanpa data *point-in-time*.
* Semua laporan *backtest* menampilkan label bias *survivorship*.

---

## 8. Integritas Data

### 8.1 Penyimpanan & Idempotensi Koreksi *Split*

Kondisi sekarang `[KODE]`: harga disimpan di `data/{SYMBOL}.json` (struct `StockPrice`: tanggal, open, high, low, close, volume), tanpa kolom `adjclose` atau dividen. Koreksi split aplikasi **menskalakan harga** di data tersimpan.

**Idempotensi yang sudah berjalan `[KODE]`** (`handlers/splits.go`, dijalankan di `doUpdate` dan *backfill*): koreksi hanya terpicu bila rasio close harian di luar pita 0,70–1,40. Setelah dikoreksi, lonjakan itu hilang, sehingga *run* ulang tidak menerapkan faktor lagi (dikunci `TestRepairSplitsIdempotent`). *Fetch* ulang yang membawa bar dengan skala Yahoo baru akan memunculkan lonjakan lagi, lalu terdeteksi dan memicu ambil ulang riwayat penuh. Setiap penerapan tercatat di field `adjustments` (tanggal, rasio, metode `yahoo|ratio`, close mentah sebelum/sesudah, catatan). Harga tidak dibulatkan. Persyaratan di bawah adalah **tambahan**; opsi (a) baru dibangun bila suite §8.7 menemukan kegagalan.

Persyaratan:

1. **Daftar aksi korporasi terpusat** (mis. `data/corporate_actions.json`): `ticker`, `type` (`split` / `reverse_split` / `rights` / `bonus` / `stock_dividend` / `cash_dividend`), `ex_date`, `ratio_old`, `ratio_new`, `exercise_price` (rights), `cash_amount` (dividen), `source`, `status` (`unverified` / `verified` / `rejected`), `id`.
2. **Idempotensi wajib dipenuhi dengan salah satu cara:**
   * **(a) Disarankan — turunan dari data mentah:** simpan hasil *fetch* apa adanya (mis. `data/raw/{SYMBOL}.json`, tidak pernah ditimpa oleh koreksi), lalu bangun ulang `data/{SYMBOL}.json` dari mentah × faktor setiap kali; atau
   * **(b) Koreksi di tempat dengan penanda:** setiap file menyimpan daftar penerapan (di kode sudah ada sebagai `adjustments`, bukan `applied_actions`); koreksi melewati aksi yang sudah tercatat.
3. **Fetch ulang dari Yahoo** tidak boleh mencampur bar yang sudah dikoreksi dengan bar baru yang belum dikoreksi (atau sebaliknya, bar yang sudah dikoreksi Yahoo lalu dikoreksi lagi oleh aplikasi). Verifikasi dengan uji §8.7.

### 8.2 Kalender Bursa

Tabel hari bursa (termasuk libur nasional & cuti bersama) dipakai untuk "hari bursa aktif", hitungan 20 bar, jadwal freeze, dan deteksi *missing candle*.

### 8.3 Aturan *Sanity Check*

| Rule | Logika | Aksi |
| :--- | :--- | :--- |
| **R1 — Batas harian** | $\lvert C_t/C_{t-1} - 1\rvert$ > batas ARA/ARB tier $C_{t-1}$ + 1 tick, tanpa aksi korporasi pada $t$, bukan hari pertama setelah IPO/suspensi. | Tahan indikator & sinyal ticker; catat anomali. |
| **R2 — Pola rasio** | $C_{t-1}/C_t$ atau kebalikannya ≈ bilangan bulat ≥ 2 (±3%). | Tandai `suspected_split`; verifikasi aksi korporasi. |
| **R3 — Fraksi harga** | Harga terbaru bukan kelipatan fraksi tier. | Catat anomali (untuk data historis yang disesuaikan split, beri toleransi). |
| **R4 — OHLC** | $L_t \le \min(O_t,C_t)$, $H_t \ge \max(O_t,C_t)$, harga > 0, volume ≥ 0. | Tolak bar. |
| **R5 — Missing / volume nol** | Hari bursa tanpa bar atau volume = 0. | Bedakan suspensi resmi vs glitch; tidak boleh *forward-fill* untuk sinyal. |
| **R6 — Data basi** | Setelah 16:15 WIB, bar terbaru < sesi ^JKSE terakhir (logika finalitas `[KODE]` di `handlers/autoupdate.go`). | Banner "Data tertunda" (`SystemBanner`, `/api/system-status`) + popup Windows `msg *` dari *job* harian — sudah dibangun 4 Des. |
| **R7 — Verifikasi ulang** | Bar harian T diambil ulang pada T+1 pagi `[ASUMSI]`; bila close beda > 0,5% atau volume beda > 5%. | Catat revisi; hitung ulang sinyal/log T yang terdampak. |

`[ASUMSI]` Batas ARA/ARB dan fraksi harga wajib diverifikasi ke aturan BEI terbaru dan disimpan sebagai konfigurasi berlaku-sejak (§13 K-15).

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

* **Tindakan wajib Fase 0:** pastikan fetcher Go tidak menyimpan `adjclose` (`grep -rni adjclose fetcher/` harus kosong). Bila ternyata menyimpan, dividen di Rapor dan portofolio terhitung dua kali.
* Perlakuan per jalur mengikuti tabel §4.2.
* **Inkonsistensi tercatat (tidak diubah sekarang):** (1) Rapor memakai dividen kotor; (2) Saran/Uji A/B tidak memakai dividen; (3) data dividen di kalender aplikasi **tidak ikut diskalakan** saat koreksi split — hanya tampilan, tetapi *yield* yang ditampilkan untuk saham pasca-split bisa salah (backlog Low).
* Label "(sebelum pajak)" di kalender dividen (`Dividends.jsx:202`) dipertahankan.

### 8.6 Data Intraday vs Final

* Data 15 menitan **hanya untuk grafik**; tidak memengaruhi Saran, freeze, Rapor, atau *backtest*.
* *Job* harian 17:00 memakai bar harian yang lolos R1–R6, lalu menulis penanda selesai.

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

### 9.1 Kebijakan Tampilan Saran

* Saran **hanya ditampilkan dari close final terakhir**: selama jam bursa yang tampil adalah Saran berdasarkan close hari bursa sebelumnya; begitu candle hari ini final, Saran diperbarui ke close hari ini.
* **Candle final** = tanggalnya sesi ^JKSE terakhir **dan** file saham ditulis setelah 16:15 WIB (aturan yang sama dengan auto-update, `handlers/autoupdate.go`). Pergantian Saran **tidak menunggu *job* harian 17:00**, karena *job* itu terbukti bisa tidak jalan atau macet (30 Nov, 1 Des); kalau terikat ke *job*, Saran akan tertahan di close kemarin.
* Label Saran menyebut tanggal close-nya (mis. "Saran dari close Selasa 1 Des").
* Grafik tetap diperbarui tiap 15 menit; label Saran tidak berubah sepanjang sesi.
* Status: **sudah dibangun 4 Des** — `finalPrices` di `decide()` (`handlers/valuation.go`), `Decision.AsOf` → label "Saran per close …" di tab Saran, papan Today, dan Screener.

### 9.2 *Regime* IHSG (Peringatan, *Soft Gate*) `[KODE]`

* Regime = close ^JKSE vs SMA50(close ^JKSE): ≥ → `up`, < → `down` (nilai sama = `up`). **Tanpa histeresis.**
* Tanggal mengikuti bar terakhir saham; bila IHSG tidak punya bar pada tanggal itu, dipakai bar IHSG terakhir sebelumnya.
* Regime `down` **tidak menyembunyikan** Saran: Tren naik tetap tampil dengan rencananya, plus satu baris peringatan berisi rata-rata hasil historis Tren naik pada regime tersebut (dari kalibrasi).
* ^JKSE gagal diambil atau < 51 bar → regime tidak diketahui, tanpa peringatan.
* Fungsi yang sama dipakai untuk tampilan dan tabel kalibrasi/proyeksi, sehingga peringatan selalu cocok dengan angka historisnya.
* Kode: `stock-api/analysis/calibration.go:155` (`IndexRegime`), `stock-api/analysis/saran.go:106` (`WarnRegime`), dipanggil di `decide()`, `stock-api/handlers/valuation.go:80`. Keputusan: `DECISIONS` 2026-11-23 (gate keras diganti peringatan).
* **Konsekuensi untuk validasi:** uji maju menghitung semua sinyal termasuk saat `down`; hasil per regime dilaporkan terpisah di panel (§4.4).
* **Catatan risiko:** tanpa histeresis, peringatan bisa muncul-hilang berulang saat IHSG bergerak di sekitar SMA50. Diterima sebagai keputusan; dipantau.

### 9.3 Ukuran Posisi

$$\text{Risiko per lembar} = (P_{\text{entry}} - P_{\text{stop}}) + \text{biaya per lembar}$$

$$\text{Lot} = \left\lfloor \frac{E \times \rho}{\text{Risiko per lembar} \times 100} \right\rfloor$$

* $\rho$ = **0,5%** dari ekuitas per trade (default). Dengan stop −5% (Uji B), nilai posisi ±9–10% ekuitas. Untuk Uji A, stop = 1,5 × ATR14, jadi jarak stop dan ukuran posisi berbeda per saham.
* Status: **sudah 0,5%** sejak 4 Des; risiko = jarak stop + biaya beli 0,15% + jual 0,25% (`ui/src/money.js`).
* **Risiko stres:** kerugian bila keluar setelah 2 hari ARB beruntun; lot diturunkan bila risiko stres > $2 \times E \times \rho$ `[ASUMSI]`.
* Nilai posisi ≤ 1% ADTV20 `[ASUMSI]`. Contoh: modal Rp100 juta → posisi ±Rp9 juta ≈ 0,5% transaksi harian saham Rp2 miliar.

### 9.4 Likuiditas

* ADTV20 ≥ **Rp2 miliar** `[KODE]` (Screener `min_turnover` default 2, cek-ombak, freeze blindtest).
* Sebaran per 30 Nov: ≥ Rp1 miliar = 119 saham, ≥ Rp2 miliar = 116, ≥ Rp5 miliar = 102, ≥ Rp10 miliar = 90.
* Batas perlu ditinjau ulang bila modal mencapai skala miliaran.

---

## 10. Spesifikasi UX/UI

### 10.1 Panel "Status Uji Maju"

* **Penempatan:** tab "Status uji maju" (sudah ada) + ringkasan di halaman Saran dan Riset.
* **Isi per uji:**

| Kolom | Isi |
| :--- | :--- |
| Nama uji | Uji A — Tren naik (exit ATR); Uji B — Tren naik (exit %); Portofolio murah + sehat; Rapor |
| Ringkasan aturan | Entri, exit, gerbang, referensi `DECISIONS` / frozen JSON |
| Status | `belum mulai` / `berjalan` / `menunggu vonis` / `lulus` / `diperpanjang` / `gagal` |
| Progres | "bar sejak freeze terakhir x dari 20"; trade selesai kumulatif vs 30 |
| Kinerja sementara | Expectancy bersih, CI 90%, win rate, streak rugi, hasil per kohort, hasil per regime |
| Uji A vs Uji B | Tabel berpasangan per kohort dan rata-rata selisih $\bar{d}$ beserta CI |
| Target vonis | Dihitung otomatis; bergeser bila `diperpanjang` |

* **Arsip Uji (lipat):** penanda "rawan gerak besar" (`dihentikan` sebelum vonis, 2 Des 2026) dan uji lain yang `gagal` atau `dihentikan`. Saat ini kartunya masih tampil di daftar utama (belum dipindah).

### 10.2 Penanda "Harga Disesuaikan"

* **Sudah dibangun `[KODE]`** (`ChartTab.jsx`, `ujiMaju.js`): badge "Harga disesuaikan (n)" dengan detail tanggal, rasio, close mentah sebelum → sesudah, arah (turun = kemungkinan split/right issue; naik = kemungkinan reverse split), metode, catatan; penanda harian di grafik.
* **Badge header:** "Harga disesuaikan" di samping ticker, hanya untuk saham dengan aksi korporasi non-dividen yang sudah diterapkan; varian "(belum terverifikasi)" bila ada aksi `unverified`.
* **Popover:** tipe aksi, ex-date, rasio, faktor, sumber, status, dan penjelasan bahwa harga historis, MA, dan *support/resistance* sudah dinormalisasi ke skala harga saat ini. **Catatan:** tipe aksi, sumber, dan status verifikasi **tidak bisa ditebak dari harga** (`DECISIONS` 2026-12-02); butuh daftar aksi korporasi yang diisi manual (§8.1 butir 1). Ini ruang lingkup baru, bukan perbaikan.
* **Marker sumbu waktu:** penanda kecil di bawah grafik pada tiap ex-date aksi korporasi; marker dividen dibedakan bentuk/warnanya.

---

## 11. Status Uji (*State*) & Transisi

```
belum mulai ──(freeze pertama)──▶ berjalan ──(freeze terakhir + 20 bar)──▶ menunggu vonis
menunggu vonis ──▶ lulus | diperpanjang | gagal
diperpanjang ──(+1 freeze/bulan, aturan sama)──▶ berjalan ──▶ menunggu vonis
diperpanjang ──(batas perpanjangan tercapai, syarat belum terpenuhi)──▶ gagal
gagal ──▶ (hanya melalui uji baru dengan entri DECISIONS baru)
```

| Status app | Arti | Saran tampil? |
| :--- | :--- | :--- |
| `belum mulai` | Aturan terkunci, freeze pertama belum terjadi | Sesuai keadaan sebelumnya |
| `berjalan` | Freeze sedang dikumpulkan/dinilai | Ya, dengan status uji di sampingnya |
| `menunggu vonis` | Semua freeze selesai, menunggu perhitungan | Ya |
| `lulus` | Seluruh gerbang terpenuhi | Ya |
| `diperpanjang` | N kurang **atau** bukti belum cukup kuat (Uji B: CI belum > 0) | Ya, dengan label "belum terbukti" |
| `gagal` | Gerbang gagal atau batas perpanjangan habis | **Tidak** (Arsip saja) |
| `dihentikan` | Pemilik menghentikan uji sebelum vonis (alasan tertulis di `DECISIONS`); bukan bukti gagal | **Tidak** (Arsip saja) |

* Setiap perubahan status dicatat (tanggal, status lama → baru, alasan, referensi freeze/`DECISIONS`).
* Perubahan status manual hanya untuk alasan integritas data, dengan alasan tertulis.

---

## 12. Rencana Implementasi & Jadwal

| Fase | Waktu | Lingkup | *Exit criteria* |
| :--- | :--- | :--- | :--- |
| **Fase 0 — Penguncian** | Sebelum 31 Des 2026 | Entri `DECISIONS` Uji B (exit, gerbang G1–G6, batas perpanjangan); parkir penanda "rawan gerak besar"; cek `adjclose` di fetcher; catat `idx127_v1`. | Entri `DECISIONS` Uji B bertanggal sebelum 31 Des. |
| **Fase 1 — Stabilisasi Data** | Desember 2026 – Januari 2027 | Idempotensi koreksi split (§8.1), R1–R7, kalender bursa, Saran dari close final, notifikasi banner + popup. | Uji §8.7 lulus; KPI-1, KPI-2 terpenuhi. |
| **Fase 2 — UI** | Januari 2027 | Panel Status Uji Maju (Uji A/B berdampingan), badge & marker Harga Disesuaikan, tampilan CI. | *Acceptance criteria* FR-01–FR-04 lulus. |
| **Fase 3 — Evaluasi** | Berjalan | Lihat jadwal. | Vonis tercatat dengan referensi freeze & `DECISIONS`. |

**Jadwal evaluasi:**

* **31 Des 2026:** freeze kedua Uji A sekaligus kohort pertama Uji B dan Uji B′. Penilaian Uji B/B′ (exit %, selisih vs pasar, *block bootstrap* per kohort, Baseline A/B) harus sudah dibangun sebelum kohort itu dinilai (±akhir Jan 2027).
* **Januari 2027:** mulai uji maju Portofolio "murah + sehat".
* **±Akhir Februari 2027:** vonis Uji A bila S1 terpenuhi (freeze 30 Jan + 20 bar); bila ±7 trade/freeze → total ±21 → `diperpanjang` per bulan.
* **±Akhir Mei 2027:** perkiraan Uji B mencapai N ≥ 30 (5 kohort). Karena CI dihitung per kohort, hasil paling mungkin adalah `diperpanjang` sampai kohort cukup banyak.
* **±Maret 2027 dst.:** konfirmasi uji maju Rapor mulai keluar per indikator yang memenuhi ≥ 3 bulan & ≥ 30 sinyal (grade backtest sudah ada sejak Nov 2026).
* **±Januari 2028:** vonis pertama Portofolio "murah + sehat".

---

## 13. Daftar Keputusan

### 13.1 Sudah Diputuskan (2 Des 2026)

| ID | Keputusan | Nilai |
| :--- | :--- | :--- |
| K-01 | Definisi freeze | Kohort bulanan akhir bulan, dinilai setelah 20 bar; `diperpanjang` per bulan bila N kurang `[KODE]` |
| K-02 | Jarak entri | $0 \le (\text{close} - \text{EMA20})/\text{ATR14} \le 1{,}5$ `[KODE]` |
| K-03 | Exit Uji B | Stop close × 0,95, target close × 1,10, *timeout* 20 bar, jangkar close hari sinyal |
| K-04 | *Dedup* | Melekat pada desain kohort (satu saham sekali per freeze) |
| K-05/K-06 | Gerbang | Uji A: S1–S3 tetap. Uji B: default v1.4 dengan streak hanya ditampilkan dan MDD menjadi gerbang setelah simulasi portofolio ada. Tanpa rubrik bertingkat |
| K-07 | Penanda "rawan gerak besar" | Dihentikan sebelum vonis (bukan `gagal`; baru 1 dari 3 freeze) |
| K-08 | Pajak dividen | PPh final 10% (neto 90%) `[KODE]` |
| K-09 | Seri harga | `close` Yahoo (disesuaikan split, tidak disesuaikan dividen); `adjclose` dilarang `[KODE]` |
| K-10 | Universe | Pilihan manual/campuran → `idx127_v1` |
| K-11 | Saran intraday | Hanya Saran dari close final terakhir |
| K-11b | Saat regime `down` | Saran tetap tampil + peringatan (soft gate) `[KODE]` |
| K-12 | Regime | Close ^JKSE vs SMA50, tanpa histeresis `[KODE]` |
| K-13 | Risiko per trade | 0,5% ekuitas |
| K-14 | Likuiditas | ADTV20 ≥ Rp2 miliar `[KODE]` |
| K-17 | Notifikasi | Banner app + popup Windows `msg *` (belum dibangun) |
| K-18 | *Multiple testing* Rapor | Sudah ada: BH q = 5% + wajib lolos log uji maju `[KODE]` |
| — | Status uji | Label app: `lulus` / `diperpanjang` / `gagal` (+ `belum mulai`, `berjalan`, `menunggu vonis`) |
| — | Uji B mulai | Kohort 31 Des 2026; kohort 30 Nov tidak dihitung |
| K-16 | *Yield* dividen untuk IHSG *total return* (Baseline A) | 2,5% per tahun |
| K-19 | Batas perpanjangan Uji B | Maksimal 12 kohort, lalu `gagal` ("tidak terbukti") bila G2 belum memenuhi |
| K-20 | Syarat mengganti exit A dengan exit B | Uji B `lulus` dan $\bar{d} > 0$ |
| K-23 | Uji B′ (9 Des 2026) | Exit Uji B; LULUS = N ≥ 30 + batas bawah CI 90% selisih vs pasar tanggal sama > 0 + rata-rata mentah > 0; maks 12 kohort |
| K-21 | G5 stabilitas Uji B | Maksimal 1 kohort dengan expectancy < −1% |

K-16, K-19, K-20, K-21 dikunci di `DECISIONS` 2026-12-02 (entri Uji B), sebelum kohort pertama.

### 13.2 Masih Terbuka

| ID | Keputusan | Default yang diusulkan |
| :--- | :--- | :--- |
| K-15 | Batas ARA/ARB & fraksi harga terkini | Verifikasi ke aturan BEI terbaru, simpan sebagai konfigurasi berlaku-sejak |
| K-22 | Cara idempotensi koreksi split | Pertahankan cara yang sudah berjalan (deteksi lonjakan + `adjustments`, §8.1) `[KODE]`; (a) data mentah hanya bila suite §8.7 menemukan kegagalan |

---

## Lampiran A — Daftar Periksa Sebelum Vonis

1. Aturan & ambang saat vonis sama dengan entri `DECISIONS` / frozen JSON saat lock (untuk portofolio: hash cocok).
2. Tidak ada anomali data terbuka pada ticker/tanggal yang dipakai trade.
3. Trade yang belum selesai pada tanggal vonis tidak dihitung dan tidak ditutup paksa.
4. N trade selesai ≥ syarat; bila kurang → `diperpanjang`.
5. CI dihitung dengan *block bootstrap* per kohort.
6. Baseline dihitung pada jendela yang sama.
7. Hasil per regime dilaporkan terpisah.
8. Keputusan dan alasannya dicatat di `DECISIONS`.

---

## Lampiran B — Catatan Verifikasi Kode (2 Des 2026)

BRD v1.5 dicocokkan dengan kode dan `DECISIONS`. Koreksi yang sudah diterapkan di dokumen ini:

| # | Bagian | Sebelumnya | Seharusnya | Bukti |
| :--- | :--- | :--- | :--- | :--- |
| 1 | §1.3, §6.5 | Portofolio "10 posisi" | **5 posisi** (N = 5); 10 = buffer & daftar rekomendasi | `DECISIONS` 2026-11-30 |
| 2 | §3.2, R6, K-17 | Notifikasi, data basi, *job* gagal bertanda `[KODE]` | Keputusan, **belum dibangun**; yang ada hanya penanda `done` di log dan logika finalitas auto-update | `research/forward_daily.cmd`, `handlers/autoupdate.go` |
| 3 | §1.3, §5.1, §12 | Grade Rapor baru keluar setelah ≥ 3 bulan & ≥ 30 sinyal (±Mar 2027) | Grade **sudah ada** dari backtest; 3 bulan/30 sinyal = syarat konfirmasi uji maju sebelum dipakai di app | `research/rapor/*.json`, `DECISIONS` 2026-11-23 |
| 4 | §5.2, K-18 | *Multiple testing* belum diputuskan, usul BH q = 10% | **Sudah ada**: BH q = 5% + wajib lolos log uji maju; K-18 ditutup | `research/rapor/validate.go:16`, `DECISIONS` 2026-12-01 |
| 5 | §1.3, §6.6, §10.1, K-07 | Big-move `gagal` | **`dihentikan` sebelum vonis**: aturan terkunci memvonis dari gabungan 3 freeze, baru 1 dinilai | `DECISIONS` 2026-11-03 |
| 6 | §9.1 | Saran diperbarui setelah *job* harian selesai | Saran berganti saat **candle final** (sesi ^JKSE terakhir + file ditulis setelah 16:15), tidak menunggu *job* | `research/out/forward_daily.log`: 30 Nov tanpa *run*, 1 Des & 24 Nov tanpa `done` |
| 7 | §8.1, K-22 | Idempotensi belum ada, usul data mentah | **Sudah ada** lewat deteksi lonjakan + `adjustments` (bukan `applied_actions`) | `handlers/splits.go`, `TestRepairSplitsIdempotent` |
| 8 | FR-02, §10.2 | Popover memuat tipe, sumber, status verifikasi | Yang ada: tanggal, rasio, close mentah, metode, catatan. Tipe/sumber/status butuh daftar aksi manual (ruang lingkup baru) | `ui/src/ujiMaju.js` (`describeAdjustment`) |
| 9 | §9.3 | "Stop −5%" untuk semua | −5% hanya Uji B; Uji A = 1,5 × ATR14. Default `RiskCalc` masih 2% | `analysis/saran.go`, `RiskCalc.jsx:12` |
| 10 | §2.1 Fase 0 | Cek `adjclose` di fetcher | **Selesai**: `grep -rni adjclose stock-api/fetcher/` kosong | — |

**Belum dikerjakan (perlu tindakan terpisah):**

* ~~Entri `DECISIONS` Fase 0: aturan & gerbang Uji B (G1–G6, 12 kohort, syarat ganti exit), `idx127_v1`, keputusan K-xx, penghentian big-move~~ — **selesai 2 Des 2026** (Decision log 2026-12-02). Sisa: K-15.
* Kode Fase 1: Saran dari candle final (§9.1), default risiko 0,5% (§9.3), banner + popup notifikasi (§3.2), status `dihentikan` + Arsip di tab Status uji maju (§10.1).
* Selidiki kenapa *job* 1 Des macet tanpa error.
