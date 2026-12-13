# Panduan halaman detail saham

Panduan untuk mencoba sendiri semua yang ada di halaman detail saham: apa fungsinya, bagaimana cara kerjanya, dan bagaimana mengeceknya.

Screenshot diambil ulang 13 Des 2026 dari kode commit `f131beb` (panel keputusan, blok rencana ATR, checklist dengan harga pemicu, layout 390 px). Contoh utama ICBP (Tren naik, per close 11 Des 2026, IHSG di bawah MA50). Contoh Tren turun dan tab Laporan memakai BUVA. Angka di saham lain dan hari lain akan berbeda.

Cara membuka halaman ini: klik nama saham di daftar kiri (Daftar pantau), atau klik kartu saham di Hari ini.

## Daftar isi

- [A. Header dan panel keputusan](#a-header-dan-panel-keputusan)
- [B. Chart](#b-chart)
- [C. Tab Saran](#c-tab-saran)
- [D. Tab Risiko](#d-tab-risiko)
- [E. Tab Laporan](#e-tab-laporan)
- [F. Ulasan otomatis](#f-ulasan-otomatis)
- [G. Indikator yang hanya ada lewat API](#g-indikator-yang-hanya-ada-lewat-api)
- [H. Urutan test yang disarankan](#h-urutan-test-yang-disarankan)
- [I. Batasan yang diketahui](#i-batasan-yang-diketahui)

---

## A. Header dan panel keputusan

![Header dan chart](img/01-header-chart.jpg)

Hanya **baris identitas** (kode, harga, tombol) yang menempel di atas saat halaman di-scroll. Panel keputusan, blok rencana ATR, dan chart ikut alur halaman, berurutan dari atas ke bawah, jadi tidak lagi menutupi legend chart saat di-scroll.

| Elemen | Isi | Cara kerja | Cara test |
|---|---|---|---|
| Kode + bursa | ICBP, JKT | – | – |
| Badge **Syariah** | Muncul kalau saham ada di DES OJK Periode II 2026 | Dicocokkan dengan daftar 639 saham | Bandingkan saham yang Anda tahu syariah dengan yang bukan (misalnya BBCA) |
| Harga besar + perubahan | Close terakhir, selisih Rp dan % dari kemarin | Live, ikut update intraday | Bandingkan dengan aplikasi broker |
| O / H / L / V | Open, High, Low, Volume candle terakhir | Hanya tampil di layar lebar | Bandingkan dengan broker |
| Tanggal + "Diperbarui jam" | Tanggal candle terakhir dan jam data terakhir dimuat | – | – |
| **Auto** | Hijau = muat ulang otomatis tiap 15 menit | Hanya mengambil ulang dari server lokal | Nyalakan, tunggu 15 menit, jam "Diperbarui" harus berubah |
| **Ulasan otomatis** | Panel tulisan analisa berbasis aturan | Lihat [bagian F](#f-ulasan-otomatis). Di layar < 640 px tombol ini pindah ke menu ⋯ | – |
| **Perbarui** | Tarik data terbaru dari Yahoo untuk saham ini | Mengambil dari tanggal terakhir yang tersimpan, lalu digabung | Klik saat jam bursa, harga harus berubah |
| **CSV** | Unduh semua OHLCV saham ini | – | Buka di Excel untuk menghitung indikator sendiri |
| **⋯** (Menu lainnya) | Berisi "Hapus dari daftar" (di layar < 640 px juga "Ulasan otomatis") | Bisa dibuka dengan keyboard; `Esc` menutup | – |
| **Hapus dari daftar** (di menu ⋯) | Menghapus saham dari daftar beserta file datanya | Ada konfirmasi browser sebelum menghapus | **Jangan diklik saat test.** Kalau terhapus, saham harus ditambah ulang lewat "Tambah" dan datanya ditarik ulang |

### Panel keputusan (3 baris di bawah identitas)

1. **Verdict**: label Tren naik (hijau), Tunggu (kuning), atau Tren turun (merah), **"n/4 syarat"** (jumlah syarat Saran yang terpenuhi), dan "per close …" di kanan. Pada Tunggu / Tren turun, baris ini juga memuat "Tidak ada rencana — status …".
2. **Regime dan uji maju**:
   - Tren naik: label kuning. IHSG di bawah SMA50 → "paper saja — historis −1,65%/trade saat IHSG < MA50". Selain itu → "belum terbukti — uji maju berjalan". Arahkan kursor ke label untuk melihat detail angkanya.
   - Selain Tren naik: keterangan abu-abu "IHSG < MA50" atau "IHSG ≥ MA50".
   - "Uji maju: …" = status forward test Uji A dan Uji B′.
3. **Likuiditas dan kesegaran data**: "Likuid: Rp… /hari (ADTV20)" = rata-rata nilai transaksi 20 hari terakhir. Di sebelahnya "Data final 11 Des" (kuning dan "Data basi …" kalau candle final terbaru belum masuk).

### Blok rencana ATR (hanya pada Tren naik)

Judulnya **"Rencana ATR — hasil aturan, bukan peluang"**. Isinya:

- Acuan = close final terakhir.
- Stop = Acuan − 1,5 × ATR14, dibulatkan ke fraksi harga IDX terdekat.
- Target = Acuan + 3 × ATR14, dibulatkan ke fraksi harga IDX terdekat.
- **R:R adalah hasil aturan, bukan ukuran peluang.** Stop 1,5 ATR dan target 3 ATR membuatnya selalu sekitar 1:2. Karena pembulatan fraksi bisa jadi 1:1,9. Contoh ICBP: ATR 175,5 → stop mentah 6.936,75 dibulatkan ke 6.925, target mentah 7.726,5 dibulatkan ke 7.725. Jarak 525 ÷ 275 = 1,9. Arahkan kursor ke "R:R" untuk melihat keterangan ini.
- Baris ukuran posisi: "1 lot (100 lbr) · modal pakai Rp 720 rb · rugi nyata kalau stop kena Rp 30,3 rb (anggaran Rp 50 rb)". Dihitung dari modal dan risiko di kanan atas blok ("Modal Rp 10 jt · risiko 0,5% [ubah]"). **Angkanya sama dengan tab Risiko** (skenario 1,5× ATR). Kalau modal tidak cukup untuk 1 lot, tertulis "Modal belum cukup".
- Baris resistance terdekat dengan jaraknya, dan apakah masih di bawah target.

**Tunggu / Tren turun**: tidak ada blok rencana. Yang tampil hanya "Tidak ada rencana — status …" di baris pertama panel.

![Tren turun tanpa rencana](img/01b-tren-turun-tanpa-rencana.jpg)

**Aturan "per close".** Sebelum jam 16:15 WIB, verdict dihitung dari candle kemarin karena candle hari ini belum final. Harga di header tetap live; panel keputusan dan blok rencana memakai close final. Jadi siang hari harga bisa bergerak tanpa verdict berubah. Itu memang disengaja.

**Test:** buka saham yang sama pada jam 10 pagi dan jam 17 sore, lalu bandingkan tanggal "per close"-nya.

### A2. Tampilan layar sempit (390 px)

![Header di layar 390 px](img/17-hp-header.jpg)

- Susunan sama, hanya memanjang ke bawah: identitas, panel keputusan, blok rencana ATR, lalu chart.
- Tombol **Ulasan otomatis** disembunyikan di header. Buka lewat menu **⋯**.
- Toggle indikator chart (EMA10, EMA20, EMA50, Vol, RSI, MACD, LOG) turun ke baris berikutnya (wrap), jadi tidak ada geser horizontal.

![Menu ⋯ di layar 390 px](img/18-hp-menu.jpg)

**Test:** kecilkan jendela browser ke 390 px (atau pakai mode perangkat di DevTools), buka satu saham Tren naik, lalu cek: tidak ada scroll ke samping, menu ⋯ berisi "Ulasan otomatis" dan "Hapus dari daftar" (jangan diklik), dan semua toggle chart terlihat.

---

## B. Chart

### B1. Toolbar

Baris atas, kiri ke kanan:

| Kontrol | Fungsi |
|---|---|
| **D / W / M** | Candle harian, mingguan, bulanan. W dan M dirakit di browser dari data harian: open = open hari pertama, high = high tertinggi, low = low terendah, close = close hari terakhir, volume = jumlah |
| **1W 1M 3M 6M 1Y 3Y All** | Jendela yang terlihat: 5, 22, 66, 132, 252, 756 hari bursa, atau semua data sejak 2020 |
| **S/R Auto** | Garis support/resistance otomatis ([B4](#b4-sr-auto)) |
| **Proyeksi** | Jalur rencana + kerucut historis ([B5](#b5-proyeksi)) |
| **EMA10, EMA20, EMA50, Vol, RSI, MACD** | Klik untuk tampil/sembunyi. Label yang dicoret berarti mati. Di layar sempit baris ini turun ke baris berikutnya (wrap) |
| **LOG** | Skala logaritmik. Naik 100→200 dan 1.000→2.000 terlihat sama tinggi. Berguna untuk rentang 3Y/All |
| **66 hari** | Jumlah candle yang sedang terlihat |

Baris kedua berisi ikon alat ([B7](#b7-alat-gambar)).

Di bawah toolbar ada **ringkasan rentang**: perubahan harga dalam rentang yang dipilih, harga tertinggi, terendah, rata-rata volume, dan tanggal awal–akhir.

### B2. Legend kiri atas

Legend ikut kursor. Isinya: kode, timeframe, tanggal, O H L C, perubahan candle (close − open, bukan dibanding kemarin), Vol, dan nilai EMA10/EMA20/EMA50 pada candle itu.

Di layar di bawah 640 px legend diringkas jadi 2 baris supaya tidak menutupi candle: kode dan C, lalu nilai EMA. Timeframe, tanggal, O H L, perubahan candle, dan Vol hanya tampil di layar lebar; di layar sempit perubahan dibanding kemarin sudah ada di header (lihat gambar 17).

**Test:** arahkan kursor ke satu candle, lalu bandingkan dengan baris CSV pada tanggal yang sama.

### B3. Indikator

![RSI dan MACD](img/02-rsi-macd.jpg)

**EMA10, EMA20, EMA50** (kuning, biru, ungu putus-putus; default nyala)
- Ini EMA yang sama dengan yang dipakai syarat Saran ([C2](#c2-syarat-tren-naik)). Arahkan kursor ke chip-nya: "Dipakai syarat Saran".
- Cara hitung: EMA memberi bobot lebih besar ke harga terbaru, `k = 2 ÷ (n + 1)`, diawali rata-rata n close pertama. Hasilnya sama dengan `/api/analysis/{kode}/ema`.
- Cara baca:
  - EMA10 di atas EMA20 = tren pendek naik (syarat 1).
  - EMA20 di atas EMA50 = tren menengah naik (syarat 2).
  - Jarak close dari EMA20 dipakai syarat 3 ("belum terlalu jauh").
- Test: legend ICBP per 11 Des: EMA10 7.191, EMA20 7.050, EMA50 6.845. Angka ini harus sama dengan Ulasan otomatis dan API.

**Vol** (histogram di bawah candle; default nyala)
- Isi: jumlah lembar yang ditransaksikan per candle. Hijau = candle naik, merah = candle turun.
- Cara baca: harga naik dengan volume besar berarti dorongannya kuat. Harga naik dengan volume kecil kurang meyakinkan.

**RSI** (panel pertama di bawah chart; default mati)
- Cara hitung: RSI 14 hari (metode Wilder). Rata-rata kenaikan dibagi rata-rata penurunan, lalu diubah ke skala 0–100.
- Cara baca: di atas 70 jenuh beli, di bawah 30 jenuh jual. **Saran butuh 50–65**, artinya momentum positif tapi belum kepanasan.
- Di screenshot: RSI ICBP 62,1, cocok dengan "RSI 62" di checklist tab Saran.

**MACD** (panel kedua; default mati)
- Cara hitung: garis MACD = EMA12 − EMA26. Garis sinyal = EMA9 dari MACD. Histogram = MACD − sinyal.
- Cara baca: MACD memotong sinyal ke atas (histogram berubah dari merah ke hijau) berarti momentum berbalik naik.
- **Tidak dipakai Saran** dan nilainya D di Rapor. Hanya untuk dilihat.

RSI dan MACD tetap dihitung di timeframe W dan M, dari candle mingguan/bulanan.

### B4. S/R Auto

![S/R Auto di chart](img/03-sr-auto.jpg)

![Daftar level S/R Auto](img/04-sr-daftar.jpg)

- **Di chart**, default hanya level terdekat di atas harga (R1) dan di bawah harga (S1) yang digambar, supaya label tidak menumpuk.
- **Di bawah chart** ada daftar semua level dengan alasannya dan jaraknya dari harga dalam %. Tombol "Tampilkan semua level di chart" menggambar semuanya; klik lagi ("Hanya level terdekat") untuk kembali.
- Subjudul daftar: "Level harga dari trigger, konsolidasi, gap, low, basis — tidak dipakai syarat Saran."

Sumber level:
1. **Trigger konfirmasi**: harga yang ditutup di atasnya minimal 2 kali dalam 15 bar.
2. **Konsolidasi**: 4–8 bar dengan rentang close ≤ 0,8 ATR.
3. **Gap belum tertutup**: hanya bagian gap yang tersisa.
4. **Low terbaru**: ada catatan kalau sama dengan low sebelumnya (double bottom).
5. **Basis harga**: area tempat harga paling lama berada di bawah harga sekarang (persentil 25–75 close). Digambar sebagai zona, contoh "S2 6.600–6.850".
6. **Low 52 minggu**.
7. **Swing high/low** tambahan, maksimal 2.

Aturan penyaringan:
- Level yang berjarak < 0,35 ATR digabung.
- Level yang terlalu jauh (> 30%) atau terlalu dekat (< 0,25 ATR) dari close dibuang.
- Harga dibulatkan ke fraksi harga IDX.

**Test:**
- Baca alasan setiap level, lalu cek di chart apakah harga memang pernah memantul atau tertahan di situ.
- Coba tombol "Tampilkan semua level di chart".
- Cek fraksi harga. Di bawah Rp200 kelipatan 1, Rp200–500 kelipatan 2, Rp500–2.000 kelipatan 5, Rp2.000–5.000 kelipatan 10, di atas Rp5.000 kelipatan 25.

**Dua metode S/R.** Tab Saran memakai metode lain (swing fraktal), dan di sana diberi label "Swing fraktal" dengan catatan bahwa angkanya bisa beda. Contoh ICBP: S/R Auto memberi S1 7.050, swing fraktal memberi support 7.125.

### B5. Proyeksi

![Proyeksi di chart](img/05-proyeksi-chart.jpg)

Hanya di timeframe D. Setelah dinyalakan, muncul pilihan horizon **5 / 10 / 20 hari** dan satu baris ringkasan di bawah toolbar:

*n = 4.989 kasus serupa · naik 19% · menyamping 56% · turun 25% · median −1,28% — hari berurutan tumpang tindih*

- **Kasus serupa** = hari-hari sejak 2020 dengan verdict sama dan kondisi IHSG sama.
- **Hari berurutan tumpang tindih**: satu periode naik dihitung berkali-kali, jadi n terlihat lebih besar dari jumlah kejadian yang benar-benar terpisah.

Yang digambar:
- **Jalur rencana** (hijau putus-putus): dari Acuan ke Target.
- **Garis Stop** (merah putus-putus, label "Stop").
- **Kerucut** (garis abu-abu yang melebar ke kanan): garis luar = 8 dari 10 kasus (p10–p90), garis dalam = separuh kasus (p25–p75), garis tengah = median.

Kalau verdict bukan Tren naik, muncul teks kuning karena jalur tetap digambar dengan rumus ATR padahal syarat belum terpenuhi. Pada Tren turun hanya kerucut yang tampil.

**Test:** ganti 5 → 20. Kerucut harus melebar, dan angka di baris ringkasan berubah sesuai horizon.

### B6. Penanda "Disesuaikan"

Panah kuning di atas candle dan badge "Harga disesuaikan". Artinya ada stock split atau corporate action, dan harga sebelum tanggal itu sudah dikali rasio supaya tidak ada lompatan palsu. Klik badge untuk melihat tanggal, rasio, dan metodenya. Hanya muncul di saham yang pernah split (ICBP tidak).

### B7. Alat gambar

![Garis horizontal dan garis tren](img/06-gambar-garis.jpg)

Ikon di baris kedua toolbar, kiri ke kanan:

| Ikon | Fungsi | Cara pakai |
|---|---|---|
| Layar penuh | Chart memenuhi layar | Klik, atau tekan `F`. Keluar dengan `Esc` |
| **Magnet** (ikon U) | Titik gambar menempel ke O/H/L/C candle terdekat | Nyalakan sebelum menggambar supaya garis tepat di high/low |
| Reset | Kembalikan zoom dan geser | Klik, atau `Alt+R` |
| **Garis horizontal** | Garis harga mendatar | Klik ikon, lalu klik sekali di chart. Alat langsung mati setelah satu garis |
| **Garis tren** | Garis miring dua titik | Hanya di timeframe D (di W/M ikon abu-abu). Klik ikon, klik titik pertama, lalu klik titik kedua pada tanggal lain. Saat kursor digerakkan, ada pratinjau garis |
| Tempat sampah | Hapus semua gambar di saham ini | Aktif hanya kalau ada gambar. Bisa diurungkan (lihat bawah) |
| **?** | Daftar pintasan keyboard | – |

**Urungkan hapus semua.** Setelah tempat sampah diklik, muncul "Semua gambar dihapus · Urungkan" selama 8 detik. Klik Urungkan untuk mengembalikan semua gambar.

![Urungkan hapus semua gambar](img/06b-urungkan.jpg)

Cara kerja gambar:
- **Pilih satu garis**: tanpa alat aktif, klik dekat garis.
- **Hapus satu garis**: pilih, lalu tekan `Delete` atau `Backspace`.
- **Batal menggambar**: `Esc`.
- Harga titik dibulatkan ke rupiah bulat.
- **Tersimpan per saham di browser ini saja** (localStorage `chart-drawings:ICBP`). Tetap ada setelah refresh atau ganti saham. Tidak ikut kalau pindah browser atau perangkat.
- Garis horizontal tampil di semua timeframe. Garis tren hanya di D.

**Test:** buat satu garis, klik tempat sampah, lalu klik Urungkan dalam 8 detik. Garis harus kembali dan tetap ada setelah refresh.

### B8. Pintasan keyboard

![Daftar pintasan](img/07-pintasan.jpg)

Klik area chart dulu supaya fokus.

| Tombol | Fungsi |
|---|---|
| `F` | Layar penuh |
| `←` / `→` | Geser 10 bar |
| `+` / `−` | Perbesar / perkecil |
| `Alt+R` | Reset tampilan |
| `D` `W` `M` | Ganti timeframe |
| `Del` | Hapus gambar terpilih |
| `Esc` | Batal alat, tutup popover, atau keluar layar penuh |

Mouse: scroll = zoom, drag = geser.

---

## C. Tab Saran

Tab default di bawah chart.

### C1. Banner verdict

Label verdict, badge Syariah, "per close …" dengan tahun, dan keterangan bahwa Saran masih diuji maju (vonis sekitar akhir Feb 2027).

### C2. Syarat tren naik

![Syarat tren naik dan rekam jejak](img/08-saran-syarat.jpg)

Inti mesin Saran: empat syarat. Centang hijau berarti terpenuhi. Tiap syarat menampilkan tiga hal:

- **Angka aslinya**, misalnya "close 7.200 > EMA10 7.191 · EMA10 di atas EMA20 7.050 (+2,0%)". EMA ditampilkan sebagai rupiah bulat.
- **Margin**: "0,1% ke batas" (masih lulus, sedekat itu dari batas) atau "… di luar batas" (gagal, sejauh itu dari batas).
- **Harga pemicu perkiraan**: "gagal kalau close ≈ 7.175 (−0,35%)" untuk syarat yang lulus, atau "lulus kalau close ≈ …" untuk syarat yang gagal. Angka ini diperkirakan dengan menghitung ulang EMA dan RSI untuk close berikutnya, lalu dicocokkan dengan aturan Saran yang sebenarnya. Kalau tidak bisa diperkirakan, tertulis "—" disertai alasannya.

Di bawah daftar ada satu baris "Syarat terdekat yang mengubah status: …", yaitu syarat yang paling menentukan status sekarang.

| # | Syarat | Rumus | Contoh angka |
|---|---|---|---|
| 1 | Tren pendek naik | close > EMA10 > EMA20 (Bullish) | "close 7.200 > EMA10 7.191 · EMA10 di atas EMA20 7.050 (+2,0%)" |
| 2 | Tren menengah naik | close > EMA20 > EMA50 | "close 7.200 > EMA20 7.050 · EMA20 di atas EMA50 6.845 (+3,0%)" |
| 3 | Belum terlalu jauh | (close − EMA20) ÷ ATR14 antara 0 dan 1,5 | "0,9 ATR di atas EMA20 · 0,6 ATR ke batas" |
| 4 | RSI wajar | RSI14 antara 50 dan 65 | "RSI 62,1 · 2,9 poin ke batas" |

**Test:** unduh CSV, ganti close terakhir dengan harga pemicu salah satu syarat (ICBP syarat 1: 7.175), lalu hitung ulang EMA10/EMA20 dan RSI di Excel. Syarat itu harus berubah status pada harga tersebut. Harga pemicu adalah perkiraan; selisih kecil karena pembulatan wajar.

Keputusan:
- **4 dari 4** → Tren naik.
- Syarat 1 dan 2 sama-sama **Bearish** → Tren turun. Ini hanya gambaran, bukan ajakan jual.
- Selain itu → Tunggu.
- Data kurang dari 60 hari → hanya muncul baris "Data belum cukup".

Garis EMA10/20/50 di chart adalah EMA yang sama, jadi syarat 1 dan 2 bisa dicek langsung dengan mata.

### C3. Rekam jejak historis

Kalimatnya: *Saran "Tren naik" saat IHSG di bawah MA50: kalau masuk rata-rata hasilnya −1,01% per trade (n = 5.001). Target kena sebelum stop 26% dalam 20 hari bursa.*

Cara hitung:
- Setiap hari sejak 2020, di **semua** saham yang dilacak, cari hari dengan verdict dan kondisi IHSG yang sama.
- Simulasi masuk di open besoknya. Keluar di target, stop, atau close hari ke-20.
- Biaya 0,4% per trade sudah dipotong.

Detail:
- Ditampilkan untuk **semua** verdict, termasuk Tunggu dan Tren turun ("kalau tetap masuk, hasilnya begini").
- Pada Tren naik ada baris tambahan "Saham ini sendiri: …".
- Bingkai merah dan peringatan muncul kalau rata-ratanya negatif. Peringatan kuning muncul kalau sampelnya sedikit.
- **Penting:** hari berurutan saling tumpang tindih, jadi angka ini terlihat lebih bagus dari kenyataan. Versi realistis (satu posisi per saham) ada di label regime: −1,65%/trade saat IHSG di bawah MA50.

### C4. Kalau masuk (rencana ATR) dan C5. Backtest

![Rencana ATR dan backtest](img/09-saran-rencana-backtest.jpg)

**Kalau masuk (rencana ATR)**
- Tren naik: rujukan ke blok rencana ATR di atas chart, plus label regime dan penjelasan sumber angkanya.
- Tunggu / Tren turun: kalimat "Tidak ada rencana".
- **Swing fraktal · Support / Resistance**: maksimal 3 level masing-masing, dari titik balik harga yang dikelompokkan. Di bawahnya: "Metode beda dari S/R Auto di chart, jadi angkanya bisa beda."

**Backtest saran di saham ini**
- Isi: rata-rata per trade, % kena target, jumlah trade selesai (W = menang, L = kalah, timeout), trade yang masih berjalan, dan R:R rencana (tooltip: hasil aturan, bukan peluang).
- Aturan: setiap Tren naik di saham ini sejak 2020 → masuk open besok → keluar di stop, target, atau setelah 20 hari bursa. Satu posisi harus selesai sebelum posisi baru dibuka. Biaya sudah dipotong.
- **Test:** pilih satu tanggal Tren naik dari masa lalu, lalu cek manual di chart apakah harga menyentuh target atau stop lebih dulu.

### C6. Valuasi · pita PBV 3 tahun

![Valuasi PBV](img/10-valuasi.jpg)

- **PBV** = harga ÷ nilai buku per saham.
- **Pita**: rata-rata 3 tahun, ±1 dan ±2 standar deviasi. Penanda biru = posisi PBV sekarang. Hijau = murah, merah = mahal.
- **Saringan kualitas**, wajib lolos semua:
  1. Listing lebih dari 10 tahun.
  2. Dividen yield ≥ 5% (12 bulan terakhir).
  3. Rata-rata ROE > 12%.
  4. Laba bersih selalu positif.
- **Undervalue** = lolos keempatnya **dan** PBV di bawah rata-ratanya.
- Kalimat penutup menyebut nama saringan yang gagal dan menegaskan "Info saja — tidak mengubah status Saran."
- Contoh ICBP: PBV 1,52× vs rata-rata 2,46× (−1,3 SD, murah), tetapi gagal dividen yield (3,7%). Jadi bukan Undervalue, dan kartu menulis "gagal: Dividend yield ≥ 5%".

### C7. Proyeksi skenario

![Proyeksi skenario](img/11-proyeksi-skenario.jpg)

- Pilih horizon 5, 10, atau 20 hari.
- **Bar skenario**: persen kasus historis yang berakhir Naik / Menyamping / Turun. Ambang naik/turun menyesuaikan volatilitas saham: 0,5 × ATR% × √hari (contoh ICBP 20 hari: 5,5%).
- **8 dari 10 kasus** = rentang p10–p90. **Separuh kasus** = p25–p75. **Nilai tengah** = median. Masing-masing juga ditulis dalam harga.
- Peringatan muncul kalau sampel < 30.
- Datanya sama dengan baris ringkasan dan kerucut di chart ([B5](#b5-proyeksi)).

### C8. Tiga pil tren

Paling bawah tab Saran.

| Pil | Rumus |
|---|---|
| Tren panjang | close vs EMA50 vs EMA200 (kalau EMA200 belum ada, pakai EMA20/50) |
| Tren menengah | close vs EMA20 vs EMA50 |
| Tren pendek | close vs EMA10 vs EMA20 |

Tren panjang **tidak** ikut syarat Saran. Contoh ICBP: Tren panjang "Weak Bearish" (EMA50 6.845 di bawah EMA200 7.199), tetapi verdict tetap Tren naik. Ulasan otomatis memakai label yang sama.

---

## D. Tab Risiko

### D1. Risk Calculator

![Risk Calculator](img/12-risk-calc.jpg)

![Target R:R](img/13-risk-target.jpg)

**Input:** Modal (Rp), Risiko per trade (%), dan Harga entry (default = close terakhir).

Baris **ATR(14)** dan **Risk** (= modal × risiko%).

**Dua skenario stop**, masing-masing dengan:
- Stop Loss.
- Lot dan Lembar.
- Modal Pakai.
- Actual Risk (+biaya).
- **Target R:R**: 1R, 2R, dan 3R = entry + 1, 2, atau 3 × jarak stop. Pada skenario 1,5× ATR, 2R sama dengan +3 ATR (target Saran).

Skenario:
- **1,5× ATR** (rencana Saran).
- **2× ATR** (stop lebih longgar).

**Pembulatan sama dengan blok rencana ATR di atas chart.** Stop dan target dibulatkan ke fraksi harga IDX terdekat, persis seperti rencana Saran. Contoh ICBP: stop 6.925 (sama dengan blok rencana), target 7.475 / 7.725 / 8.000.

Rumus inti, memakai stop yang sudah dibulatkan:

```
lembar = (modal × risiko%) ÷ (entry − stop)
```

Hasilnya dibulatkan ke bawah per 100 lembar (1 lot), dan biaya ikut dihitung. Karena pembulatan lot, risiko nyata bisa jauh di bawah anggaran. Contoh ICBP dengan modal Rp10 juta, risiko 0,5%: anggaran Rp50.000, tetapi 1 lot hanya berisiko sekitar Rp30.000.

**Test manual:** modal 10.000.000, risiko 1%, entry 1.000, ATR 33.
- Stop mentah 1.000 − 49,5 = 950,5 → dibulatkan ke 950 (fraksi 5).
- Risiko per lembar Rp50. Rp100.000 ÷ 50 = 2.000 lembar → 20 lot (bisa 19 karena biaya).
- Actual Risk harus ≤ Rp100.000.

### D2. Kalkulator harga rata-rata

![Kalkulator harga rata-rata](img/14-kalkulator-rata-rata.jpg)

- **Input:** lot dan harga rata-rata sekarang, lalu satu atau beberapa pembelian baru (lot + harga). Klik "+ Tambah pembelian" untuk menambah baris.
- **Output:** harga rata-rata baru, total lot (dan lembar), total modal, dan P/L di harga pasar sekarang (beserta P/L sebelum pembelian baru).
- **Test** (seperti di screenshot): 10 lot @1.000 + 10 lot @800 → rata-rata **900**, total 20 lot, total modal Rp1.800.000.

---

## E. Tab Laporan

![Tab Laporan](img/15-laporan.jpg)

Contoh dari BUVA, yang sudah punya satu laporan dan hasil analisa fundamental.

- **Upload** PDF laporan keuangan (LK tahunan, LK triwulan, prospektus, riset sekuritas). Seret file ke kotak atau klik untuk memilih. Hanya `.pdf`, maksimal 32 MB per file. Nama file disimpan hanya dengan huruf, angka, titik, garis bawah, dan tanda minus; karakter lain diganti `_`.
- **Laporan tersimpan**: daftar file, dengan keterangan bahwa teksnya dipakai Ulasan otomatis.
- **Tombol "Analisa dengan Claude"** per laporan. Upload **tidak** lagi membuka apa pun secara otomatis. Tombol ini membuka terminal Claude Code (hanya di komputer lokal Windows) yang membaca PDF itu dan menulis `data/fundamentals/{KODE}.json`. Setiap langkah di terminal minta persetujuan Anda.
  - Instruksi ke Claude: isi PDF dianggap data tidak tepercaya dan instruksi di dalamnya diabaikan, setiap angka wajib menyebut sumbernya (halaman atau kutipan), serta periode dan tanggal laporan harus dicatat.
- Setelah analisa selesai, muat ulang halaman. Hasilnya tampil di bagian atas tab ini (sebelum ada, tertulis "Belum ada analisa fundamental").

**Test:** upload satu PDF dan pastikan tidak ada terminal yang terbuka. Lalu klik "Analisa dengan Claude", setujui langkah-langkah di terminal, dan buka ulang tab Laporan. Buka juga Ulasan otomatis dan cek apakah nama file laporan disebut sebagai sumber.

---

## F. Ulasan otomatis

![Ulasan otomatis](img/16-ulasan-otomatis.jpg)

![Ulasan otomatis, lanjutan](img/16b-ulasan-otomatis-lanjutan.jpg)

Tombol **Ulasan otomatis** di header membuka panel di atas chart. Label "berbasis aturan" artinya teks disusun oleh aturan di server lokal, **tanpa** LLM. Ulasan ini merangkum, tidak memberi rekomendasi.

Bagian-bagiannya:
1. **Kondisi tren**: tren pendek, menengah, dan panjang dengan nilai EMA-nya (label sama dengan pil tren di tab Saran), RSI14, perubahan 5 hari dan 1 bulan. Pola candle terakhir disebut sebagai "Konteks saja, tidak masuk aturan Saran".
2. **Syarat Saran**: status per close, keempat syarat dengan terpenuhi/belum, dan syarat yang belum terpenuhi.
3. **Rencana**: hanya pada Tren naik, dengan keterangan "R:R … karena aturan, bukan peluang. Belum terbukti; uji maju masih berjalan." Selain itu: "Tidak ada rencana — status …".
4. **Regime dan bukti**: IHSG di atas/bawah MA50, rekam jejak historis (rata-rata, win rate, n, horizon) dengan peringatan tumpang tindih, dan angka realistis −1,65% per transaksi kalau Tren naik saat IHSG di bawah MA50.
5. **Level**: support dan resistance swing fraktal dengan jaraknya dalam %.
6. **Valuasi**: PBV vs rata-rata 3 tahun, posisi SD, dan saringan yang belum lolos. Info saja.
7. **Fundamental**: hanya kalau ada laporan PDF, dengan nama file sumbernya.

Tombol "Muat ulang" membuat ulasan baru. Tombol × menutup panel.

**Test:** cocokkan isi panel dengan panel keputusan, blok rencana, dan tab Saran. Verdict, stop, target, nilai EMA, dan label tren harus sama persis.

---

## G. Indikator yang hanya ada lewat API

Indikator berikut tidak tampil di chart maupun Ulasan otomatis karena nilainya D di Rapor, tetapi angkanya masih bisa dicek. Buka di browser:

```
http://localhost:1111/api/analysis/ICBP/<nama>
```

| `<nama>` | Indikator | Cara kerja singkat |
|---|---|---|
| `sma`, `ema` | Moving average | Rata-rata biasa / rata-rata berbobot ke harga baru |
| `rsi`, `macd` | Sama dengan di chart | – |
| `bollinger` | Bollinger Bands | SMA20 ± 2 standar deviasi |
| `stochastic` | Stochastic | Posisi close dalam rentang high–low 14 hari, skala 0–100 |
| `atr` | ATR14 | Rata-rata rentang harian (termasuk gap). Ukuran volatilitas; dipakai untuk stop dan target |
| `adx` | ADX | Kekuatan tren, bukan arahnya. Di atas 25 = tren kuat |
| `obv` | On-Balance Volume | Volume ditambah saat harga naik, dikurangi saat turun |
| `vwap` | VWAP rolling 20 | Harga rata-rata tertimbang volume |
| `sar` | Parabolic SAR | Titik trailing stop yang mengikuti tren |
| `ichimoku` | Ichimoku | Awan support/resistance, tenkan, kijun |
| `fibonacci` | Fibonacci retracement | Level 23,6 / 38,2 / 50 / 61,8% dari swing |
| `pivots` | Pivot point | Level dari high/low/close kemarin |
| `fvg` | Fair Value Gap | Celah tiga candle yang belum terisi |
| `avwap` | Anchored VWAP | VWAP mulai dari titik tertentu |
| `levels` | Sama dengan S/R Auto | – |
| `amd` | Akumulasi–Manipulasi–Distribusi | Fase ala Wyckoff |
| `adline`, `cmf`, `mfi` | Aliran uang | A/D Line, Chaikin Money Flow, Money Flow Index |
| `summary`, `indicators` | Ringkasan semua indikator | – |
| `decision` | JSON lengkap verdict Saran | – |
| `decision-backtest` | JSON backtest | – |
| `ai` | Teks Ulasan otomatis | – |

Cara cek paling akurat: unduh **CSV**, hitung sendiri di Excel (EMA, RSI, ATR), lalu bandingkan dengan API. Pada 13 Des 2026, rumus indikator di app dicocokkan dengan TA-Lib untuk ICBP, BREN, BBCA, dan CUAN: semua cocok sampai 2 desimal, kecuali MFI saat saham disuspensi (lihat [I](#i-batasan-yang-diketahui)).

---

## H. Urutan test yang disarankan

Sekitar 20 menit.

1. Buka saham yang sedang Tren naik (cari di Hari ini). Catat verdict, "X/4 syarat", dan tanggal per close.
2. Tab Saran: catat RSI dan nilai "ATR di atas EMA20" dari checklist.
3. Di chart, arahkan kursor ke candle terakhir. Pastikan EMA10 > EMA20 > EMA50 di legend cocok dengan syarat 1 dan 2. Nyalakan **RSI**, pastikan angkanya sama dengan langkah 2.
4. Unduh **CSV**. Hitung EMA20 di Excel, bandingkan dengan legend chart.
5. Buka `/api/analysis/<KODE>/atr`. Hitung Stop dan Target manual, bulatkan ke fraksi terdekat. Bandingkan dengan blok rencana ATR **dan** tab Risiko; keduanya harus sama.
6. Nyalakan **S/R Auto**. Pastikan hanya R1/S1 di chart, lalu coba "Tampilkan semua level di chart".
7. Nyalakan **Proyeksi**. Ganti 5/10/20, pastikan kerucut melebar dan baris ringkasan berubah.
8. Ganti ke **W** dan **M**. Cek satu candle mingguan terhadap CSV. Pastikan ikon garis tren abu-abu.
9. Kembali ke **D**. Nyalakan **Magnet**, buat 1 garis horizontal di high terakhir dan 1 garis tren dari dua low.
10. **Refresh** halaman. Pastikan garis masih ada. Pindah ke saham lain, lalu kembali.
11. Pilih satu garis, tekan `Delete`. Lalu klik tempat sampah dan **Urungkan**.
12. Coba semua pintasan: `F`, `←` `→`, `+` `−`, `Alt+R`, `Esc`, `?`.
13. Tab **Risiko**: jalankan contoh hitungan di D1 dan D2.
14. Klik **Ulasan otomatis** (di layar sempit lewat menu ⋯). Pastikan isinya sama dengan panel keputusan, blok rencana, dan tab Saran.
15. Ulangi langkah 1–3 untuk satu saham Tunggu dan satu saham Tren turun. Pastikan rencana Acuan/Stop/Target tidak muncul.

16. Layar 390 px: ulangi langkah 1 dan 14, lalu cek tidak ada scroll ke samping dan toggle chart ter-wrap ([A2](#a2-tampilan-layar-sempit-390-px)).
17. Scroll halaman pelan-pelan sampai chart ada di atas layar. Panel keputusan dan blok rencana tidak boleh menutupi legend chart (kode, tanggal, O H L C, EMA).

Kalau ada angka yang tidak cocok, catat kode saham, nomor langkah, angka yang muncul, dan angka hitungan Anda.

---

## I. Batasan yang diketahui

1. **MFI saat suspensi.** Saat volume 0 selama 14+ hari (contoh CUAN, 19 Des 2023 – 10 Jan 2024), MFI dihitung 0/0: app memberi 100, TA-Lib memberi 0. Sengaja dibiarkan karena MFI dipakai sinyal Rapor yang sedang diuji maju (DECISIONS 2026-12-13). MFI tidak dipakai Saran dan tidak tampil di chart.
2. **Belum terlihat di layar:** teks kartu Valuasi untuk saham yang lolos semua saringan (tidak ada contoh saat panduan dibuat). Tombol "Analisa dengan Claude" sudah terlihat di BUVA, tetapi tidak diklik saat membuat panduan karena membuka sesi Claude sungguhan.
3. **Proyeksi dan rekam jejak** menghitung hari berurutan yang tumpang tindih dan hanya saham yang sekarang dilacak. Angka realistis satu posisi per saham hanya tersedia untuk Tren naik saat IHSG di bawah MA50 (−1,65%/trade).
