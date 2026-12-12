# Gerbang go-live dan jual — kunci kriteria, registry percobaan, penilai Gerbang 1 untuk murah+sehat

Tanggal: 2026-12-12. Status: desain, belum disetujui.

> **Keputusan yang belum diambil — wajib diputuskan sebelum dokumen ini disetujui** (ditambahkan 13 Des 2026 dari validasi silang dengan sesi Uji B/B′; tidak mengubah keputusan apa pun di bawah):
> 1. **Benchmark Saran untuk Gerbang 1 belum terdefinisi.** §5.3 hanya mendefinisikan pasar rata-rata untuk kandidat portofolio murah+sehat (rebalance kuartalan). Untuk Saran perlu definisi per jendela trade: universe, bobot, entry/exit di hari yang sama dengan trade, dan perlakuan dividen. Hasil trade Saran (`PlanOutcome`) tidak memuat dividen, sedangkan benchmark wajib termasuk dividen.
> 2. **Benchmark Uji B/B′ tanpa dividen, sedangkan benchmark Gerbang 1 termasuk dividen.** Uji B/B′ yang sudah terkunci (DECISIONS 2026-12-02/09/12; Baseline A Uji B = IHSG + 2,5%/tahun, pasar Uji B′ = rata-rata exit yang sama pada saham likuid, hanya harga) **tidak diubah**. Dokumen ini harus menyatakan bahwa keduanya lapis berbeda: lulus Uji B′ hanya mengatur tampilan app (K-25), bukan Gerbang 1.
> 3. **Nama "A" bentrok.** "Uji A" (Saran exit ATR, BRD §6.3) berbeda dengan "kandidat A" (portofolio murah+sehat) di dokumen ini. Ganti nama kandidatnya, mis. **"Kandidat Portofolio Murah+Sehat"**, di dokumen ini, entri DECISIONS, dan registry.
> 4. **Registry belum memuat P1–P3** yang sudah diuji dan diparkir 12 Des (pullback EMA20, lebar pasar ≥ 50%, Saran + lebar pasar, plus pembanding Saran polos; semua grade D, DECISIONS 2026-12-12). Tambahkan sebagai baris keluarga Rapor tersendiri beserta jumlah varian.

Urutan kunci: dokumen ini disetujui pemilik, baru entri DECISIONS ditulis. Tanggal entri = tanggal ditulis setelah persetujuan, dan harus sebelum 4 Jan 2027. Sebelum disetujui, entri tidak ditulis sama sekali, termasuk sebagai draf.

## 1. Maksud dan alasan

Pemilik ingin memakai app untuk trading pribadi dengan uang sungguhan, lalu mungkin menjualnya sebagai layanan berbayar. Sebelum itu perlu kriteria yang dikunci **sebelum** hasil terlihat, untuk menjawab: kapan sebuah sinyal layak dipakai dengan uang, dan kapan layak dijual.

Temuan yang membentuk desain ini:

- Saran: −0,52%/trade, satu posisi per saham (saransens 2026-12-09). Mendekati 0 hanya saat IHSG ≥ MA50.
- Rapor: tidak ada sinyal beli yang mengalahkan IHSG sebagai portofolio.
- Backtest murah+sehat (`research/out/portofolio/backtest-2026-12-01.json`, Apr 2023–Okt 2026):
  - Total return +78% vs pasar rata-rata +95%.
  - Persentil 50,2 vs portofolio acak.
  - Drawdown maks 23,6%.
  - 6 dari 14 kuartal menang.
  - Kesimpulan: tidak ada edge yang terbukti.

Keputusan pemilik (12 Des 2026):

1. Kriteria tiga gerbang dikunci apa adanya, termasuk drawdown absolut ≤ 10%. Drawdown relatif hanya dilaporkan sebagai informasi. Batas 10% boleh berubah hanya berdasarkan profil risiko pemilik, berlaku untuk semua kandidat, dan dicatat sebelum freeze. Tidak boleh berubah karena melihat hasil kandidat.
2. Posisi produk mulai sekarang: alat analisa, integritas data, dan manajemen risiko, **tanpa klaim sinyal**. Uji sinyal tetap berjalan di latar, tetapi bukan syarat produk. Lisensi data dan kepastian hukum tetap berlaku bila produk dijual.
3. Murah+sehat (kandidat A) tetap berjalan dengan aturan yang sudah terkunci (DECISIONS 2026-11-30, hash `rules_core_sha256`). Aturan tidak diutak-atik lagi. Varian dengan regime gate (pindah kas saat IHSG < MA50) adalah kandidat lain. Varian itu hanya boleh diuji bila didaftarkan terpisah dengan hash sendiri. Proyek ini tidak membangunnya.
4. Energi riset utama dialihkan ke pengumpulan data foreign flow/broker (proyek terpisah, laporan sumber dikerjakan subagent). Timing teknikal di atas murah+sehat (opsi B) ditolak.

## 2. Tujuan, non-tujuan, anti-tujuan

**Tujuan**
- Kriteria Gerbang 1–3 tercatat di `docs/DECISIONS.md` sebelum freeze portofolio pertama, Senin 4 Jan 2027.
- Registry semua percobaan sinyal, termasuk yang gagal atau dihentikan, ada di `docs/registry-sinyal.md`, juga sebelum 4 Jan 2027.
- Penilai Gerbang 1 untuk A di `research/porto/forward.py`: deterministik, dapat direproduksi dari freeze beku, dengan output JSON. Selesai sebelum validate pertama sekitar April 2027.

**Non-tujuan**
- UI atau panel Uji Maju untuk Gerbang 1.
- Penilai Gerbang 2 dan 3.
- Penilai Gerbang 1 untuk Saran (lihat §5.1). Penilai ini dibangun di proyek terpisah sebelum blok ke-12 Saran selesai, sekitar awal 2028.
- Varian regime gate untuk A.
- Pengumpul data foreign flow/broker.
- Pekerjaan pivot produk.

**Anti-tujuan**
- Penilai yang selesai April terbaca sebagai "gerbang bisa lulus April".
- Mengubah ambang, benchmark, atau definisi setelah hasil terlihat.
- Menyentuh `rules.py`, `sim.py`, `data.py`, atau `backtest.py` (`CORE_FILES`). Mengubahnya mengubah hash aturan A dan membuat uji maju "TIDAK SAH".
- Registry yang mengecilkan jumlah percobaan sebenarnya.

## 3. Kendala

- `forward.py` bukan bagian dari `CORE_FILES`, jadi penilai boleh ditambahkan di sana tanpa mengubah hash aturan.
- Kriteria vonis A yang sudah terkunci (4 kuartal, diperpanjang sampai 8) tidak berubah. Gerbang 1 adalah lapisan tambahan untuk go-live dan jual, bukan pengganti vonis itu.
- Data Yahoo boleh dipakai untuk fase pribadi, sesuai ketentuan pakai Yahoo dan tanpa redistribusi. Dokumen tidak menulis "boleh" secara pasti.
- Data yang tersedia: Yahoo hanya punya `^JKSE`, yaitu indeks harga tanpa dividen. IHSG total return tidak tersedia.

## 4. Pendekatan yang dipertimbangkan

1. **Dipilih: penilai di `forward.py` (Python), tanpa UI.** Memakai ulang `replay`, `sim.benchmark`, `sim.random_paths`, dan `_pooled` yang sudah ada. Paling sedikit kode baru, dan input sama persis dengan vonis A.
2. Penilai di Go (`handlers/research_status.go`) ditambah panel UI. Bisa memakai `blockBootstrapCI` yang sudah ada dan langsung terlihat di app. Ditolak untuk versi ini: lebih berat, dan logika portofolio harus diterjemahkan ulang dari Python sehingga ada risiko dua implementasi berbeda.
3. Spreadsheet manual. Ditolak karena tidak dapat direproduksi dari input beku.

## 5. Desain

### 5.1 Entri DECISIONS (sebelum 4 Jan 2027)

Satu entri bertanggal 2026-12-12 (atau tanggal dikunci) berisi teks lengkap kriteria. Isinya:

**Gerbang 1 — forward test tanpa uang (sinyal umum)**
- Minimal 50 trade selesai dan 12 blok waktu bulanan. Freeze bulanan, atau sinyal harian dalam portofolio bayangan dengan block bootstrap per bulan kalender.
- Rata-rata hasil mentah ≥ +0,5%/trade setelah biaya.
- Batas bawah CI 90% > 0 untuk **selisih terhadap benchmark tanggal sama**. CI mentah tetap dilaporkan.
- Lebih baik dari entry acak (> p90, dengan universe, tanggal, durasi, dan biaya yang dicocokkan).
- Lebih baik dari pasar rata-rata termasuk dividen.
- Profit factor ≥ 1,3.
- Drawdown portofolio bayangan ≤ 10%, dihitung mark-to-market harian.
- Hasil dilaporkan per regime. Ruang lingkup regime dinyatakan di awal.
- Hanya kohort setelah kriteria dikunci yang dihitung.
- Semua percobaan masuk registry.

**Gerbang 2 — uang kecil**
- Risiko 0,5%/trade.
- Minimal 30 trade live.
- Disiplin stop ≥ 90%, dengan definisi terukur.
- Nol pelanggaran batas risiko.
- Slippage dan biaya aktual dicatat per trade.
- Expectancy live setelah biaya nyata > 0 (cek eksekusi).
- Drawdown ≤ 10%.

**Gerbang 3 — jual**
- Gerbang 1 dan 2 lulus.
- Rekam jejak live 12 bulan sejak Gerbang 2 dimulai: aturan sama, semua sinyal dan trade tercatat, dapat diaudit ke laporan sekuritas, rekam jejak sinyal dibedakan dari trade pribadi.
- Kepastian hukum/izin OJK untuk model bisnisnya.
- Lisensi data komersial, dengan parallel run Yahoo vs feed berlisensi sebelum dijual.
- Disclosure risiko, larangan janji return, keamanan dan privasi, dukungan pengguna, kontinuitas layanan.

**Benchmark**
- Benchmark wajib = pasar rata-rata termasuk dividen (definisi di §5.3).
- `^JKSE` hanya konteks, berlabel "tanpa dividen". Tidak ikut vonis.

**Saran (Uji A/B/B′) ikut Gerbang 1** — keputusan pemilik 2026-12-12.
- Gerbang 1 sinyal umum berlaku untuk Saran mulai kohort 31 Des 2026, kohort pertama setelah kriteria dikunci. Kohort 30 Nov tidak dihitung untuk Gerbang 1.
- K-24…K-27 tetap hanya mengatur tampilan app. Gerbang 1 hanya mengatur izin memakai Saran dengan uang. Keduanya dua lapis terpisah. Lulus Uji A/B′ tidak membuka Gerbang 2. Lulus Gerbang 1 tidak mengubah tampilan app.

**Posisi produk** — keputusan 2 di §1.

**Aturan khusus kandidat A** — §5.3 dan §5.4.

Jadwal realistis dicatat apa adanya. Untuk sinyal umum, Gerbang 1 dinilai paling cepat sekitar 13 bulan setelah blok pertama. Untuk A, lihat §5.4.

### 5.2 Registry percobaan (`docs/registry-sinyal.md`, sebelum 4 Jan 2027)

Satu tabel. Satu baris per **keluarga** hipotesis, bukan per indikator. Kolom:

| Kolom | Isi |
|---|---|
| ID | R-01, R-02, … (tidak pernah dipakai ulang) |
| Hipotesis | satu kalimat |
| Keluarga dan jumlah varian | mis. "Rapor: 120 indikator × varian parameter ±30% × 2 universe" |
| Tanggal dikunci | tanggal aturan dikunci, dari entri DECISIONS |
| Periode data | periode yang dilihat, termasuk TRAIN/VALID/TEST bila ada |
| Universe | mis. `idx127_v1`, sehat top 40, likuid ADTV ≥ Rp2 M |
| Commit / hash aturan | commit git atau sha256 file beku |
| Jenis uji | backtest / forward / simulasi / deskriptif |
| Hasil | angka utama, setelah biaya |
| Status | berjalan / lulus / gagal / dihentikan / di-park |
| Keputusan lanjutan | apa yang terjadi karena hasil itu, plus rujukan entri DECISIONS |

Baris minimal yang wajib ada, diambil dari DECISIONS dan git log:
- Mesin keputusan lama, termasuk blind test 2025-11-28 K1–K6.
- Riset pola pandas (2026-11-02).
- `ml.py` dan penanda "rawan gerak besar" (dihentikan 2026-12-02).
- Keluarga Rapor (semua saham dan sehat, satu baris per universe, dengan jumlah varian).
- Saran — Uji A.
- Uji B dan Uji B′.
- Simulasi Purbaya.
- Desain gabungan murah+sehat + tren naik (2026-12-01), sesuai statusnya.
- Murah+sehat (backtest + uji maju).
- Studi ketahanan saransens (deskriptif).

Di atas tabel ada satu baris ringkasan: total keluarga dan total varian yang pernah diuji.

**Aturan menghitung varian** (keputusan desainer; dibuat konservatif supaya jumlah tidak pernah terlalu kecil): setiap konfigurasi yang **hasilnya pernah dilihat** dihitung satu varian. Ini termasuk:
- sensitivitas deskriptif (mis. murah+sehat N=3/8, saransens biaya 0,4/0,6/0,8 dan parameter ±30%);
- tetangga parameter ±30% di Rapor;
- run scratch (`-sehatn`);
- freeze yang dihentikan.

Bila sebuah angka tidak bisa direkonstruksi dari DECISIONS atau git, tulis batas bawahnya dengan tanda "≥" dan catatan. Percobaan baru wajib masuk registry **sebelum** hasilnya dilihat.

### 5.3 Definisi yang dikunci untuk A (sama dengan kode sekarang)

Definisi ini ditulis eksplisit di DECISIONS agar pembanding tidak bisa dipilih belakangan.

**Pasar rata-rata** (`sim.benchmark`)
- **Universe:** setiap tanggal sinyal = `eligible` di file freeze = `rules.liquid(prices, d)`. Artinya saham di `data/` dengan ≥ 120 bar dan median nilai transaksi 60 bar ≥ Rp2 miliar (langkah 1–2 universe A, tanpa filter fundamental).
- **Bobot:** sama.
- **Rebalance:** penuh di open hari eksekusi yang sama dengan strategi (hari bursa setelah tanggal sinyal kuartalan). Saham tanpa bar di hari eksekusi, atau terkunci ARA, tidak ikut.
- **Biaya dan stop:** tanpa biaya dan tanpa stop. Akibatnya benchmark lebih sulit dikalahkan; ini disengaja.
- **Dividen:** neto 90% (`DIV_NET`), dikreditkan ke pemegang pada close sebelum tanggal ex.
- **Turnover:** benchmark dilaporkan, tetapi tidak dikenai biaya.
- **Suspensi/delisting** (ditulis sesuai kode; `sim.py` tidak boleh diubah):
  - **Benchmark:** saham tanpa bar di hari eksekusi tidak ikut. Bila sedang dipegang, saham itu dijual pada close terakhir (`_mark`).
  - **Strategi dan jalur acak:** saham yang harus dijual tetapi tidak punya bar masuk `pending_sell`. Saham itu tetap dipegang dan dinilai pada close terakhir sampai muncul bar yang bisa dijual. Kalau bar tidak pernah muncul, saham itu tetap dipegang.
  - **Akibatnya:** perlakuan benchmark lebih menguntungkan, karena ia keluar di close terakhir. Perbedaan ini dicatat di DECISIONS dan dipatok dengan satu tes.

**Jalur acak** (`sim.random_paths`)
- 1.000 jalur, seed `SEED` = 20261130.
- Setiap kuartal, ranking acak dari universe `eligible` yang sama.
- Aturan sama persis dengan strategi: N = 5, buffer 10, stop 12,5%, biaya 0,15% + 0,25%, dividen neto 90%, jadwal dan hari eksekusi sama.
- Catatan jujur: jalur acak memilih dari saham likuid (langkah 1–2), sedangkan strategi memakai filter fundamental (langkah 1–3). Nol-hipotesisnya adalah "skor murah+sehat beserta filternya tidak lebih baik dari memilih acak saham likuid". Ini pembanding yang tepat untuk menilai strategi secara utuh.

### 5.4 Kapan A boleh dinyatakan lulus Gerbang 1

Blok A = kuartal, karena posisi tumpang tindih antarbulan. Satu tahun hanya menghasilkan 4 blok.

- **Jendela penilaian tetap = 8 kuartal pertama** sejak freeze pertama, sama dengan `at_q8` di `forward.py`. Kuartal sesudahnya tidak mengubah status Gerbang 1. Freeze kuartalan tetap dibuat sampai minimal kuartal ke-8 walaupun vonis A sudah LULUS di kuartal ke-4. Aturan A tidak menyebut freeze berhenti, dan biaya menjalankan freeze praktis nol. (Keputusan desainer.)
- **Urutan status** (keputusan desainer; yang pertama cocok menang):
  1. Vonis A berawalan "TIDAK SAH" (hash aturan berubah) → `tidak sah` (nilai status tambahan).
  2. Vonis A GAGAL, kapan pun → `tidak lulus`.
  3. Kuartal selesai < 8, termasuk saat PERPANJANG di kuartal 5–7 → `deskriptif — belum boleh vonis`.
  4. Selain itu, nilai syarat di bawah → `lulus` / `lulus terbatas — hanya teruji di regime naik` / `tidak lulus`.
- **Sebelum 8 kuartal selesai, status Gerbang 1 A = `deskriptif — belum boleh vonis`** (kecuali aturan 1–2 di atas berlaku). Ini berlaku untuk setiap validate, termasuk yang pertama di April 2027 dan saat vonis 4 kuartal A di Jan 2028.
- **Paling cepat dinilai setelah kuartal ke-8 selesai.** Freeze pertama 4 Jan 2027, kuartal ke-8 dimulai Okt 2028, jadi penilaian paling cepat sekitar Jan 2029.
- **Bila vonis A sendiri GAGAL (pada 4 atau 8 kuartal), Gerbang 1 = `tidak lulus`** dan penilaian berhenti.
- Gerbang 1 A **lulus** hanya bila semua syarat berikut terpenuhi pada rantai 8 kuartal:
  1. Batas bawah CI 90% rata-rata selisih kuartalan (strategi − pasar rata-rata) > 0. Dihitung dengan bootstrap 8 nilai kuartal, 20.000 resample, seed `SEED`, metode persentil.
  2. Nilai akhir strategi > p90 jalur acak.
  3. Drawdown maks absolut ≤ 10%, dari kurva harian `replay`.
  4. Regime: minimal 1 dari 8 kuartal adalah kuartal regime turun, yaitu ≥ 50% hari bursanya `^JKSE` close < SMA50. Bila tidak ada, status = `lulus terbatas — hanya teruji di regime naik`. Status ini **tidak** membuka Gerbang 2.
- Syarat berbasis trade untuk sinyal umum (≥ 50 trade, ≥ +0,5%/trade, profit factor ≥ 1,3) **tidak berlaku** untuk A dan hanya dilaporkan sebagai informasi. Alasannya: A menghasilkan sekitar 20 posisi-periode per tahun, dan memaksakan hitungan trade menyesatkan.
- Pernyataan power yang wajib tertulis di output: "8 blok kuartal: CI kasar; lulus praktis mensyaratkan hampir semua kuartal mengalahkan pasar rata-rata."

### 5.5 Penilai di `forward.py` (sebelum April 2027)

**Lokasi.** Fungsi baru `gerbang1(chain, px, dv, days, end, jkse, n_paths, seed)` di `forward.py`, dipanggil dari `validate`. Hasilnya disimpan di kunci baru `out["gerbang1"]`. Kunci lain di output `validate` tidak berubah, dan vonis A (`verdict`) tidak tersentuh.

**Isi `gerbang1`:**

| Kunci | Isi |
|---|---|
| `status` | `tidak sah` / `tidak lulus` / `deskriptif — belum boleh vonis` / `lulus` / `lulus terbatas — hanya teruji di regime naik` (urutan §5.4) |
| `alasan` | daftar syarat §5.4 yang gagal atau belum bisa dinilai |
| `quarters_done` | jumlah kuartal selesai |
| `excess_quarterly` | daftar selisih per kuartal |
| `excess_mean` | rata-rata selisih |
| `excess_ci90` | `[lo, hi]` |
| `random_pct` | persentil vs jalur acak |
| `random_p90` | nilai p90 jalur acak |
| `max_dd` | drawdown maks strategi (gerbang) |
| `bench_max_dd` | drawdown maks pasar rata-rata (info) |
| `dd_relative` | `max_dd` ÷ `bench_max_dd` (info) |
| `turnover` | turnover strategi |
| `costs` | biaya strategi |
| `bench_turnover` | turnover benchmark (info) |
| `regime_quarters` | per kuartal: % hari regime turun dan label naik/turun |
| `jkse_price_return` | return `^JKSE` di jendela yang sama, berlabel "tanpa dividen" (konteks) |
| `trade_info` | jumlah posisi-periode, rata-rata hasil per posisi setelah biaya, profit factor (info) |
| `power_note` | pernyataan power dari §5.4 |
| `seed`, `n_resample`, `n_paths` | parameter acak yang dipakai |

**Output.** JSON lewat output `validate` yang sudah ada, plus ringkasan teks di CLI `research/portofolio.py validate`.

**Tes** (`research/porto/test_forward.py`), dengan data sintetis yang hasilnya diketahui:
- Kurva dengan drawdown yang diketahui, misalnya 100 → 120 → 96 = 20%.
- Selisih kuartalan yang diketahui, misalnya semua +2% sehingga CI > 0, dan campuran ± sehingga CI memuat 0.
- Status `deskriptif` saat kuartal < 8.
- Status `tidak lulus` saat vonis A GAGAL.
- `lulus terbatas` saat tidak ada kuartal regime turun.
- Hasil identik bila dijalankan dua kali dengan seed sama.
- Urutan status: `tidak sah` mengalahkan `tidak lulus`, dan `tidak lulus` (vonis GAGAL) mengalahkan `deskriptif`.
- Perbedaan suspensi benchmark vs strategi (§5.3) dipatok dengan satu tes.
- `rules_core_sha256()` tidak berubah oleh perubahan ini.

## 6. Diserahkan ke builder

- Sumber `^JKSE` untuk penilai Python. `research/porto` belum punya data ini. Yang ada hanya `research/out/jkse.json`, hasil export blindtest Go. Pakai file itu, atau ambil dengan cara yang sama seperti data harga porto. Kalau tetap tidak tersedia: `regime_quarters` dan `jkse_price_return` = `null` dengan catatan, dan status maksimal `lulus terbatas`.
- Cara menghitung posisi-periode untuk `trade_info` dari `orders` (pasangan beli–jual; posisi terbuka dinilai pada close terakhir).
- Struktur kalimat persis di DECISIONS dan registry, asalkan isi §5.1–5.4 lengkap.
- Nomor K-xx baru bila entri juga dicatat di BRD §13.

## 7. Urutan dan tenggat

1. Entri DECISIONS + `docs/registry-sinyal.md`: sebelum freeze Senin 4 Jan 2027.
2. Penilai + tes: sebelum validate pertama sekitar April 2027.
