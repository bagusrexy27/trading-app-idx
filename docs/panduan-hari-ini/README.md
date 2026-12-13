# Panduan halaman Hari ini

Panduan untuk mencoba sendiri semua yang ada di halaman Hari ini: apa isinya, dari mana angkanya, dan bagaimana mengeceknya. Termasuk bar filter melayang dan tab Jangka panjang. Bagian L adalah catatan review hal-hal yang bisa terbaca sebagai sinyal beli, lengkap dengan status perubahan batch 3.

Screenshot diambil ulang 13 Des 2026 dari kode commit `48edfad` (batch 3); data per close 11 Des 2026, IHSG di bawah MA50 (5.194,49, −2,22%). Angka di hari lain akan berbeda. Panduan ini hanya menyatakan fakta. Tidak ada usulan perbaikan.

Cara membuka halaman ini: Hari ini adalah halaman pertama saat aplikasi dibuka (ikon "Hari ini" di rel kiri).

## Daftar isi

- [A. Area atas](#a-area-atas)
- [B. Kartu saham](#b-kartu-saham)
- [C. Kartu per baris](#c-kartu-per-baris)
- [D. Bar filter melayang dan popover](#d-bar-filter-melayang-dan-popover)
- [E. Urutan dan proyeksi](#e-urutan-dan-proyeksi)
- [F. Scroll tanpa akhir](#f-scroll-tanpa-akhir)
- [G. Jangka panjang](#g-jangka-panjang)
- [H. Layar 390 px](#h-layar-390-px)
- [I. Urutan test yang disarankan](#i-urutan-test-yang-disarankan)
- [J. Batasan yang diketahui](#j-batasan-yang-diketahui)
- [K. Cara mengambil ulang screenshot](#k-cara-mengambil-ulang-screenshot)
- [L. Catatan review: yang bisa terbaca sebagai sinyal beli](#l-catatan-review-yang-bisa-terbaca-sebagai-sinyal-beli)

---

## A. Area atas

![Ringkasan atas, layar lebar](img/01-ringkasan-atas.jpg)

| Elemen | Isi | Cara kerja | Cara test |
|---|---|---|---|
| Tab **Jangka pendek / Jangka panjang** | Dua daftar berbeda. Pendek = Saran untuk semua saham. Panjang = kandidat murah + sehat ([bagian G](#g-jangka-panjang)) | State tab ada di komponen, tidak di URL | Pindah tab, lalu kembali |
| **Kartu per baris** 1 2 3 4 | Jumlah kartu per baris. Hanya tampil di tab Jangka pendek | Lihat [bagian C](#c-kartu-per-baris) | – |
| Judul **Hari ini** + teks pengantar | "Saran per close 2026-12-11." Menjelaskan Tren naik = pola "tren naik belum pucuk" (tren pendek dan menengah naik, harga 0–1,5 ATR di atas EMA20, RSI 50–65). "Bukan peringkat kualitas saham: diurutkan menurut keramaian transaksi, atau selisih perkiraan naik − turun." | Tanggal = close final yang dipakai Saran (`Decision.AsOf`). Sebelum 16:15 WIB memakai candle kemarin | Buka sebelum dan sesudah 16:15 WIB, bandingkan tanggalnya |
| Banner merah **kondisi pasar** | "IHSG di bawah MA50 (pasar sedang turun). Saran Tren naik tetap ditampilkan, tapi secara historis masuk di kondisi ini rata-rata rugi −1,65%/trade bila satu posisi per saham (riset 9 Des 2026); rekam jejak di ringkasan bawah lebih ringan karena menghitung trade yang tumpang tindih." | Muncul bila `^JKSE` close di bawah SMA50. Angka −1,65% adalah konstanta `REALISTIC_DOWN` di `utils.js` (n = 3.440, per 9 Des 2026) dari studi `research/saransens`, bukan hasil hitung hari ini | Bandingkan IHSG di badge kanan atas dengan MA50 di chart `^JKSE` |
| Baris **Uji maju: Uji A berjalan · Uji B′ belum mulai** | Status uji maju. Satu-satunya pemberitahuan uji maju di halaman (banner kuning bertanggal sudah dihapus di batch 3) | `UjiStatus.jsx`, dari `/api/research/status`, diambil sekali per muat halaman (±1,5 detik; baris baru muncul setelah itu) | Bandingkan dengan Rapor → Status uji maju |
| Kotak **Hasil andaian bila tetap masuk saat status ini muncul, setelah biaya** | Catatan di bawah judul: "Trade tumpang tindih: satu saham bisa terhitung berkali-kali." Tiga baris: Tren naik, Tunggu, Tren turun. Tiap baris: rata-rata P&L per trade, "target tercapai pada N% kasus", n. Contoh: Tren naik −1,01%/trade · target tercapai pada 26% kasus · n = 5.001. Angka berwarna netral (tidak hijau atau merah) | Dari kalibrasi (`analysis/calibration.go`): Saran diputar ulang ke semua saham sejak 2020, rencana ATR dicatat untuk setiap status saham, biaya 0,4% sudah masuk. Dipilih menurut status saham dan kondisi pasar IHSG hari ini. Server mengirimnya sebagai `summary` (baris pertama per status saham setelah filter) | Ubah filter, lihat angka tetap atau berubah. Lihat [L3](#l3-hasil-andaian-tren-turun-positif-tren-naik-negatif) |
| Bar **Proyeksi 20 hari** | Naik 19% / Menyamping 56% / Turun 25% (Tren naik). Horizon ikut pilihan Proyeksi di popover (5, 10, 20) | Dari tabel kalibrasi: % kasus yang berakhir Bullish/Sideways/Bearish (gerak melewati 0,5 × ATR% × √h) pada horizon itu, per kondisi pasar dan status saham | Ganti horizon di popover, bar ikut berubah |
| **Saham yang sedang naik** (dulu "Lebar pasar") | "10 dari 127 saham tren menengah naik (8%) · 27 di atas MA50" + garis progres | Server menghitung `breadth{total, uptrend, above50}` dari baris yang lolos likuiditas minimum, sebelum filter lain | Hitung manual dari data beberapa saham (opsional) |
| Baris **"127 saham diperiksa, 127 sesuai penyaring"** | Jumlah saham dan jumlah yang sesuai penyaring. Di bawahnya satu kalimat urutan: "Diurutkan dari yang paling ramai diperdagangkan, bukan dari yang paling bagus." (urutan Likuiditas) atau "Diurutkan menurut selisih perkiraan naik − turun dari pola lama, bukan dari yang paling bagus." (urutan Selisih perkiraan) | `matched` dari server | Nyalakan filter, angka kedua turun. Ganti urutan, kalimat berubah |
| Badge **IHSG** (kanan atas) | 5.194,49, −117,86 (−2,22%), "~15m delay" | `/api/ihsg`, poll 60 detik | Bandingkan dengan sumber lain (tertunda 15 menit) |

![Baris Uji maju dan judul ringkasan](img/12-uji-status.jpg)

Gambar di atas: baris Uji maju dan judul kotak ringkasan di bawahnya.

Teks di akhir daftar: "Bukan ajakan beli/jual. Analisa probabilistik. Keputusan dan risikonya ada di tanganmu."

## B. Kartu saham

Satu kartu per saham. Isi kartu sama untuk semua status saham. Yang membedakan hanya badge status saham, titik syarat, dan blok rencana.

### B1. Tren naik (dengan rencana)

![Kartu Tren naik BREN](img/02-kartu-tren-naik.jpg)

### B2. Tunggu

![Kartu Tunggu BBCA](img/03-kartu-tunggu.jpg)

### B3. Tren turun

![Kartu Tren turun BRPT](img/04-kartu-tren-turun.jpg)

| Elemen | Isi | Cara kerja | Cara test |
|---|---|---|---|
| Logo, kode, tag **IDX30 / LQ45**, ikon syariah | Identitas | Logo dari `/api/logo/{symbol}` (FMP, cache). Tag dari set hardcoded `handlers/indices.go`. Syariah dari DES OJK Periode II 2026 | Bandingkan dengan daftar resmi |
| Harga + perubahan % | Harga terakhir, % dari kemarin | **Live** (ikut update 15 menit), berbeda dengan status saham yang memakai close final | Bandingkan dengan broker |
| Label harga saham | "Lolos saringan nilai · PBV 2,56x jauh di bawah rata-rata 3 tahun" (hijau). "PBV 1,24x · jauh di bawah rata-rata 3 tahun" atau "PBV 1,69x · di bawah rata-rata 3 tahun" (abu-abu). Untuk di atas rata-rata: "di atas" / "jauh di atas" | PBV hari ini dibanding **rata-rata PBV saham itu selama 3 tahun terakhir saham itu sendiri** (`analysis/valuation.go`). "Lolos saringan nilai" = lolos 4 saringan kualitas **dan** PBV di bawah rata-rata (chip hijau). Selain itu chip abu-abu "PBV". Info saja, tidak mengubah Saran. Lihat [L4](#l4-pbv-2729x-jauh-di-bawah-rata-rata-3-tahun-pada-bren) | Arahkan kursor ke chip untuk tooltip |
| "rata-rata transaksi Rp1,01 T per hari" | ADTV20 | Rata-rata nilai transaksi 20 hari | Bandingkan dengan broker |
| Sparkline | 60 close final terakhir | `spark` dari server | – |
| **Status saham** + 4 titik + "n/4 syarat" | Tren naik / Tunggu / Tren turun. Titik = 4 syarat Saran (tren pendek, tren menengah, jarak ke EMA20 0–1,5 ATR, RSI 50–65) | `analysis.Saran` lewat `decide()`. Tren naik = keempatnya terpenuhi. Tren turun = tren pendek dan menengah Bearish. Selain itu Tunggu | Buka detail saham, cocokkan checklist |
| Dari harga tertinggi 52 minggu | % dari high 52 minggu | `high52_pct` | Bandingkan dengan chart |
| RSI 14, Volume ×, Jarak EMA20 × ATR, Volatilitas %/hari (dua yang terakhir ada di baris MA) | Fakta pendukung | Dari `screen_facts.go` (candle final; Volume × = rasio ke rata-rata 20 hari) | Cocokkan RSI dengan tab Saran |
| Baris **MA** (teks) | "di atas MA20 · MA50, di bawah MA200 · MA50 turun · Jarak EMA20 0,3 ATR · Volatilitas 3,0%/hari" | Titik MA diganti teks di batch 3. Data `ma{above20, above50, has200, above200, slope50}` dari `screen_facts.go`. Lihat [L8](#l8-titik-ma-sekarang-teks) | Cocokkan dengan chart |
| **Blok rencana** (hanya Tren naik) | Acuan 2.820 · Stop 2.520 · Target 3.410 · R:R 1:2,0 + "per close 11 Des" | Acuan = close final. Stop = −1,5 ATR14, Target = +3 ATR14, dibulatkan ke fraksi IDX. R:R hasil aturan, bukan peluang | Hitung ulang dari ATR di detail saham |
| **Label kondisi pasar** pada rencana | IHSG di bawah MA50: "baru untuk dicoba tanpa uang asli — historis −1,65%/trade saat IHSG < MA50". Selain itu: "belum terbukti, sedang diuji dengan data baru". Tooltip memuat kedua angka | `regimeLabel` di `utils.js` | Bandingkan dengan banner merah |
| **Tunggu / Tren turun** | "Belum ada rencana karena statusnya Tunggu" (atau Tren turun) + "per close 11 Des" | Tidak ada acuan, stop, target | Pastikan tidak ada angka rencana |
| Klik kartu | Membuka halaman detail saham | – | Klik, pastikan kode cocok |

## C. Kartu per baris

![1 kartu per baris](img/05-kolom-1-per-baris.jpg)

![4 kartu per baris](img/05-kolom-4-per-baris.jpg)

| Elemen | Isi | Cara kerja | Cara test |
|---|---|---|---|
| **Kartu per baris** 1–4 | Jumlah kartu per baris di layar lebar. Bawaan 2 | Disimpan di `localStorage` kunci `hari-ini-cols`. Grid: 1 kolom di bawah 1024 px, 2 kolom dari 1024 px, 3 dari 1280 px, 4 hanya dari 1440 px (pilihan 4). Pilihan 3–4 melebarkan halaman sampai 1.600 px | Pilih 4, muat ulang, pilihan tetap |

Pilihan ini hanya tampil di tab Jangka pendek. Di Jangka panjang disembunyikan ([L6](#l6-kartu-per-baris-di-jangka-panjang)). Gambar kedua di atas diambil di layar 1440 px, jadi 4 kolom.

## D. Bar filter melayang dan popover

![Bar filter terbuka](img/06-filter-bar.jpg)

Awalnya berupa ikon bulat. Klik untuk membuka. `Esc`, klik di luar, atau tombol ciutkan menutupnya.

**Aturan keterjangkauan ikon (batch 3):** ikon hanya melayang di dasar layar bila akhir area ringkasan (semua yang ada di atas kartu) sudah berada di atas ikon. Selama akhir ringkasan masih lebih rendah dari ikon (layar pendek atau sempit, misalnya 390 px di posisi paling atas), ikon tidak melayang. Ia berada di aliran halaman, di akhir daftar, jadi tidak menutupi ringkasan. Daftar pendek atau kosong juga menaruh ikon di bawah isi. Pada gambar 1440 px di panduan ini ikon sudah melayang karena ringkasan selesai di atas dasar layar.

| Elemen | Isi | Cara kerja | Cara test |
|---|---|---|---|
| **Semua / Tren naik** | Semua status saham, atau hanya Tren naik | Mode `buy` memanggil `/api/advisor/screen?mode=buy` | Pilih Tren naik, hanya kartu Tren naik tersisa. Bila tak ada: "Belum ada saham tren naik yang lolos" |
| **Cari kode** | Pencarian kode saham | Dikirim ke server sebagai `q` | Ketik "BB" |
| **Filter** (+ titik) | Membuka popover. Titik biru = ada filter aktif (juga bila ada pencarian atau mode Tren naik) | – | Nyalakan satu filter, titik muncul |
| Muat ulang | Ambil ulang daftar | – | – |
| Ciutkan | Kembali ke ikon bulat | – | – |

![Popover Filter](img/07-filter-popover.jpg)

| Filter di popover | Pilihan | Cara kerja | Cara test |
|---|---|---|---|
| **Likuiditas** | Semua, ≥ Rp2 M/hari, ≥ Rp5 M/hari, ≥ Rp20 M/hari | `min_turnover` pada ADTV20. Juga menentukan baris yang dihitung di "Saham yang sedang naik" | Pilih ≥ Rp20 M, jumlah lolos turun |
| **Harga** | Semua, ≤500, ≤1.000, ≤2.000, ≤5.000 | `max_price` | Pilih ≤500, cek harga di kartu |
| **Indeks** | Semua, LQ45, IDX30 | `index=` dari set hardcoded; ada peringatan bila daftar basi | Pilih IDX30, tag di kartu IDX30 |
| **Tren** | Semua, Naik, Turun, Menyamping | `trend=` (tren menengah, bukan status saham) | Pilih Naik |
| **Syariah** | Saklar | `syariah=true` (DES OJK; ada peringatan bila basi) | Nyalakan |
| **Lolos saringan nilai** | Saklar (dulu "Undervalue"). Tooltip: PBV di bawah rata-rata 3 tahun + listing >10 th, dividend yield ≥5%, rata-rata ROE >12%, laba selalu positif | `undervalue=true` | Nyalakan |
| **Proyeksi** | 5 / 10 / 20 hari (bawaan 20) | Mengatur horizon bar Proyeksi di ringkasan dan urutan "Selisih perkiraan tertinggi" | Ganti, lihat bar berubah |
| **Urutkan** | Likuiditas (bawaan), Selisih perkiraan tertinggi. Tooltip: persen kemungkinan naik dikurangi persen kemungkinan turun pada horizon terpilih, dari pola lama; bukan anjuran beli | Lihat [bagian E](#e-urutan-dan-proyeksi) | – |
| **Hapus filter (n)** | Muncul bila ada filter aktif | Mengembalikan semua filter | – |

![Syariah dan Lolos saringan nilai aktif](img/09-filter-syariah-undervalue.jpg)

Contoh: Syariah + Lolos saringan nilai → "127 saham diperiksa, 13 sesuai penyaring". Ringkasan hanya menampilkan baris Tunggu dan Tren turun, karena tidak ada Tren naik di 13 saham itu. Ringkasan dihitung dari baris pertama per status saham **setelah filter**, jadi isinya berubah mengikuti filter.

Keadaan kosong: "Tidak ada saham yang lolos filter" (belum difoto).

## E. Urutan dan proyeksi

- **Likuiditas (bawaan):** diurutkan menurut nilai transaksi harian, terbesar dulu. Bukan skor, bukan peringkat kualitas. Status saham tidak ikut menentukan urutan. Kalimat di bawah baris jumlah saham: "Diurutkan dari yang paling ramai diperdagangkan, bukan dari yang paling bagus."
- **Selisih perkiraan tertinggi** (dulu "Proyeksi terbaik"): diurutkan menurut **Bullish% − Bearish%** pada horizon yang dipilih (5/10/20 hari), dari tabel kalibrasi menurut status saham dan kondisi pasar. Kalimat di bawah baris jumlah saham: "Diurutkan menurut selisih perkiraan naik − turun dari pola lama, bukan dari yang paling bagus."

![Urut selisih perkiraan, horizon 10 hari](img/08-urut-proyeksi.jpg)

Pada gambar di atas, kartu pertama adalah BRPT dengan status saham Tren turun 0/4. Lihat [L2](#l2-selisih-perkiraan-tertinggi-menaruh-tren-turun-di-urutan-pertama).

## F. Scroll tanpa akhir

![Kartu setelah beberapa kali scroll](img/10-infinite-scroll.jpg)

| Elemen | Isi | Cara kerja | Cara test |
|---|---|---|---|
| Halaman berisi 24 kartu | Halaman berikutnya diambil saat ujung daftar sekitar 2.400 px di bawah layar | Server memberi `offset` dan `limit`. Memori `screenMem` mengembalikan halaman pertama saat kembali dari detail saham | Scroll sampai bawah: 24, 48, … Pada contoh, 96 kartu setelah empat kali scroll |
| Filter dan urutan | Semua dikirim ke server, bukan disaring di browser | `matched` = jumlah setelah semua filter | Nyalakan filter lalu scroll, jumlah tidak melebihi `matched` |

## G. Jangka panjang

![Jangka panjang](img/11-jangka-panjang.jpg)

| Elemen | Isi | Cara kerja | Cara test |
|---|---|---|---|
| Panel status | "Belum terbukti · Uji maju mulai Jan 2027" | Status bukti dari file picks | Bandingkan dengan DECISIONS 2026-11-30 |
| Strategi vs pasar | Strategi 78,4% total (backtest), Pasar rata-rata 95,2%, Persentil 50, Kuartal menang 6/14 | Dari file `research/portofolio/picks/*.json`. Backtest, bukan hasil nyata. Pada contoh angka strategi **di bawah** rata-rata pasar | Bandingkan dengan `research/portofolio/` |
| Aturan | "pegang ±3 bulan, stop-loss 12,5% dari harga beli" | Aturan terkunci di DECISIONS 2026-11-30 | – |
| Judul daftar | "Kandidat murah dan sehat, 10 teratas menurut skor per 2026-11-30" | `GET /api/research/portofolio`. Skor = 50% murah + 50% sehat (persentil 0–100) | Hitung ulang dengan `python research/portofolio.py picks` |
| Kartu #1 LSIP (skor 80), #2 JPFA, #3 EMTK, #4 DEWA … | Bar Murah dan Sehat, lalu PER, PBV, EBITDA:EV, ROE, DER, Laporan | Harga dan sparkline dari data screen. Fundamental dari Yahoo (FY2022+) | Klik kartu membuka detail saham |
| **Kartu per baris** | Tidak tampil di tab ini. Grid memakai pilihan terakhir (bawaan 2) | Lihat [L6](#l6-kartu-per-baris-di-jangka-panjang) | – |

Bar filter melayang dan baris Uji maju **tidak** muncul di tab ini (banner kuning lama sudah dihapus). Bila file picks belum ada: "Daftar kandidat jangka panjang belum dibuat — jalankan `python research/portofolio.py picks` dari stock-api/".

## H. Layar 390 px

![Atas, 390 px](img/20-hp-atas.jpg)

![Kartu, 390 px](img/21-hp-kartu.jpg)

![Filter, 390 px](img/22-hp-filter.jpg)

- Satu kartu per baris, apa pun pilihan Kartu per baris.
- Teks pengantar, banner kondisi pasar, baris Uji maju, dan ringkasan memanjang ke bawah.
- Ikon filter bulat tidak melayang di posisi paling atas (gambar pertama: tidak ada ikon). Ia melayang setelah ringkasan lewat di atas ikon, dan sebelum itu berada di akhir daftar. Aturan di [bagian D](#d-bar-filter-melayang-dan-popover), catatan di [L5](#l5-ikon-filter-menutupi-isi).
- Bar filter yang terbuka memakai lebar layar dikurangi 2 rem. Tombol di dalamnya turun baris.
- **Test:** buka di lebar 390 px, pastikan tidak ada geser horizontal.

## I. Urutan test yang disarankan

Sekitar 20 menit.

1. Buka Hari ini. Catat tanggal "Saran per close", kondisi pasar (banner merah ada atau tidak), dan angka di Hasil andaian.
2. Baca tiga baris Hasil andaian, lalu baca [L3](#l3-hasil-andaian-tren-turun-positif-tren-naik-negatif).
3. Ambil satu kartu Tren naik, satu Tunggu, satu Tren turun. Cocokkan "n/4 syarat" dengan checklist di detail saham. Pastikan hanya Tren naik yang punya blok rencana.
4. Pada kartu Tren naik, hitung Stop dan Target dari ATR di detail saham. Baca label kondisi pasar.
5. Ganti Kartu per baris 1, 2, 3, 4. Muat ulang, pilihan tetap.
6. Buka bar filter. Coba "Tren naik", cari kode, lalu setiap filter di popover satu per satu. Catat angka "lolos filter" tiap kali.
7. Urutkan "Selisih perkiraan tertinggi" pada 5, 10, 20 hari. Lihat status saham kartu pertama.
8. Nyalakan Syariah + Lolos saringan nilai. Lihat ringkasan berubah.
9. Scroll sampai halaman berikutnya termuat. Klik satu kartu, kembali, pastikan halaman pertama kembali.
10. Pindah ke Jangka panjang. Cocokkan 10 kartu dengan `research/portofolio/picks/`.
11. Ulangi langkah 1 dan 6 di lebar 390 px.

Kalau ada yang tidak cocok, catat kode saham, nomor langkah, angka yang muncul, dan angka hitungan Anda.

## J. Batasan yang diketahui

1. **Hasil andaian dan proyeksi** menghitung trade yang tumpang tindih dan hanya saham yang sekarang dilacak. Satu-satunya angka satu posisi per saham adalah −1,65%/trade untuk Tren naik saat IHSG di bawah MA50.
2. **Belum terlihat di layar:** banner syariah/IDX30/LQ45 basi, banner sistem (K-17), keadaan kosong filter, dan keadaan kosong Jangka panjang. Teksnya dibaca dari kode.
3. Sinyal Tren naik di data contoh hanya 1 dari 127 (BREN).
4. Harga di kartu live, status saham memakai close final. Keduanya bisa berbeda tanggal.
5. Angka −1,65% dan label kondisi pasar adalah konstanta di kode, tidak dihitung ulang tiap hari.
6. Screenshot memakai salinan data di `%TEMP%/idx-e2e`, bukan folder `stock-api/data/`.

## K. Cara mengambil ulang screenshot

Spec: `stock-api/ui/e2e/screenshot-hari-ini.e2e.js`. Spec ini dilewati kecuali `SHOTS=1`. `PORTOFOLIO_DIR` sudah diatur oleh `e2e/start-server.mjs`. Jalankan hanya file spec ini, karena `e2e/hari-ini.e2e.js` memakai nama env `SHOTS` untuk hal lain (direktori). Jalankan dari `stock-api/ui/`:

```
npm run build
SHOTS=1 node node_modules/@playwright/test/cli.js test e2e/screenshot-hari-ini.e2e.js --project=desktop --project=hp
```

(PowerShell: set `$env:SHOTS='1'` dulu.) Gambar 12 menunggu baris "Uji maju" muncul (sampai 15 detik), lalu memotong baris itu bersama judul ringkasan. Server uji berjalan di :1113 dengan `DATA_DIR` terpisah. Jangan arahkan ke `stock-api/data/`.

---

## L. Catatan review: yang bisa terbaca sebagai sinyal beli

Bagian ini mencatat fakta: apa yang terlihat, mengapa bisa menyesatkan, dari mana asalnya. Tidak ada usulan. Setiap butir memuat satu baris "Status batch 3" yang menyatakan apa yang berubah. Teks "Yang terlihat" ditulis untuk UI batch 3.

### L1. Urutan bawaan: Tunggu 3/4 di atas, satu-satunya Tren naik jauh di bawah

![Kartu pertama](img/01-ringkasan-atas.jpg)

- **Yang terlihat:** kartu pertama adalah bank besar (BBCA 3/4, BBRI 0/4, dan seterusnya), hampir semuanya Tunggu. Satu-satunya Tren naik (BREN, 1 dari 127) ada jauh di bawah. Untuk melihatnya perlu klik "Tren naik".
- **Mengapa bisa menyesatkan:** posisi paling atas bisa terbaca sebagai pilihan teratas, dan chip hijau "Lolos saringan nilai" ikut tampil di kartu teratas.
- **Asal:** urutan bawaan = turnover (`handlers/advisor_screen.go`; `sortBy` = `turnover` di `AdvisorScreen.jsx`). Status saham tidak mempengaruhi urutan.
- **Status batch 3:** sebagian diubah. Di bawah baris "127 saham diperiksa, 127 sesuai penyaring" kini ada kalimat "Diurutkan dari yang paling ramai diperdagangkan, bukan dari yang paling bagus." Urutan bawaan sendiri tidak berubah.

### L2. Selisih perkiraan tertinggi menaruh Tren turun di urutan pertama

![Urut selisih perkiraan](img/08-urut-proyeksi.jpg)

- **Yang terlihat:** dengan Urutkan = Selisih perkiraan tertinggi, horizon 10 hari, kartu pertama BRPT dengan status saham Tren turun 0/4.
- **Mengapa bisa menyesatkan:** artinya hanya Bullish% − Bearish% tertinggi dari tabel kalibrasi, yang diambil per status saham dan kondisi pasar. Mengapa persisnya BRPT yang di atas: belum dicek di kode (hanya tercatat dari screenshot).
- **Asal:** `sort=proj&h=5|10|20` di server (`handlers/advisor_screen.go`, tabel di `analysis/calibration.go`).
- **Status batch 3:** diubah. Opsi "Proyeksi terbaik" diganti "Selisih perkiraan tertinggi" (dengan tooltip), dan kalimat di bawah baris jumlah saham menyebut "dari pola lama, bukan dari yang paling bagus". Urutannya sendiri tetap, jadi Tren turun masih bisa berada di urutan pertama.

### L3. Hasil andaian: Tren turun positif, Tren naik negatif

![Ringkasan hasil andaian](img/01-ringkasan-atas.jpg)

- **Yang terlihat:** Tren naik −1,01%/trade · target tercapai pada 26% kasus · n = 5.001. Tunggu −0,58% · 25% · n = 41.545. Tren turun +0,14% · 25% · n = 27.007. Kotak berjudul "Hasil andaian bila tetap masuk saat status ini muncul, setelah biaya", dengan catatan "Trade tumpang tindih: satu saham bisa terhitung berkali-kali." Angka berwarna netral.
- **Mengapa bisa menyesatkan:** angka berasal dari trade yang tumpang tindih. Isinya hasil **masuk di hari status itu muncul** dengan rencana ATR (stop −1,5, target +3, batas 20 bar, biaya 0,4%). Untuk Tren turun app tidak punya rencana, jadi angkanya hanya "bila tetap masuk". Studi satu posisi per saham memberi −1,65% untuk Tren naik di kondisi pasar turun, lebih buruk dari −1,01%. Banner merah menjelaskan selisih ini.
- **Asal:** `analysis/calibration.go` dan `handlers/calibration.go`, ditampilkan oleh `VerdictSummary` di `AdvisorScreen.jsx`.
- **Status batch 3:** diubah. Judul kotak, catatan tumpang tindih, kalimat "target tercapai pada N% kasus", dan warna netral untuk angka (tidak lagi hijau atau merah) sudah masuk. Tren turun tetap menunjukkan +0,14%.

### L4. "PBV 27,29x · jauh di bawah rata-rata 3 tahun" pada BREN

![Kartu BREN](img/02-kartu-tren-naik.jpg)

- **Yang terlihat:** kartu Tren naik BREN memuat chip abu-abu "PBV 27,29x · jauh di bawah rata-rata 3 tahun" dan "−71,4%" dari harga tertinggi 52 minggu.
- **Mengapa bisa menyesatkan:** PBV 27× terbaca mahal. "Di bawah rata-rata" berarti dibanding rata-rata PBV saham itu selama 3 tahun terakhir, bukan dibanding pasar atau sektor. Chip hijau hanya untuk "Lolos saringan nilai" (lolos 4 saringan).
- **Asal:** `ValuationChip` di `ValuationCard.jsx`. Zona dari `analysis/valuation.go`. Isi tooltip `valuationTitle`: belum dicek di kode.
- **Status batch 3:** diubah. Kata "murah" diganti "(jauh) di bawah rata-rata 3 tahun" atau "(jauh) di atas rata-rata 3 tahun", dan "Undervalue" menjadi "Lolos saringan nilai".

### L5. Ikon filter menutupi isi

![Atas layar lebar](img/01-ringkasan-atas.jpg)

![Atas hp](img/20-hp-atas.jpg)

- **Yang terlihat:** di layar lebar ikon bulat melayang di dasar layar dan menimpa sebagian kartu. Di hp (390 px) pada posisi paling atas ikon tidak ada (gambar kedua).
- **Mengapa bisa menyesatkan:** ikon menutupi angka yang sedang dibaca.
- **Asal:** `AdvisorScreen.jsx`, state `floating` dan penanda `summaryEnd`; komentar di kode menjelaskan aturannya.
- **Status batch 3:** diubah. Ikon hanya melayang setelah akhir area ringkasan berada di atas ikon. Sebelum itu ia berada di akhir halaman, sehingga tidak menutupi ringkasan. Aturan lengkap di [bagian D](#d-bar-filter-melayang-dan-popover). Saat melayang, ikon masih menimpa kartu.

### L6. Kartu per baris di Jangka panjang

- **Yang terlihat:** pilihan Kartu per baris 1–4 dulu ada di kedua tab.
- **Mengapa bisa menyesatkan:** di Jangka panjang pilihan itu hanya mengubah grid kartu peringkat. Pada 3–4 kartu per baris, peringkat 1–10 terbaca sebagai baris, bukan urutan.
- **Asal:** `ColsPicker` di `AdvisorScreen.jsx`; `LongTermList` menerima `grid={GRID[cols]}`.
- **Status batch 3:** diubah. Pilihan disembunyikan di Jangka panjang. Grid di tab itu tetap memakai pilihan terakhir.

### L7. Dua pemberitahuan Uji maju

![Baris Uji maju](img/12-uji-status.jpg)

- **Yang terlihat:** dulu banner kuning bertanggal tetap di atas judul dan baris abu-abu "Uji maju: Uji A berjalan · Uji B′ belum mulai". Kini hanya baris abu-abu itu.
- **Mengapa bisa menyesatkan:** dua teks untuk hal yang sama bisa tidak sinkron bila jadwal berubah.
- **Asal:** baris = `UjiStatus.jsx`, dipasang di `AdvisorScreen.jsx` di atas ringkasan.
- **Status batch 3:** diubah. Banner kuning dihapus. Satu baris hidup tersisa, di atas judul kotak ringkasan. Baris ini muncul ±1,5 detik setelah halaman dimuat.

### L8. Titik MA sekarang teks

- **Yang terlihat:** kartu kini memuat teks "di atas MA20 · MA50, di bawah MA200 · MA50 turun" (bukan tiga titik).
- **Mengapa bisa menyesatkan:** dulu arti titik terisi atau kosong harus ditebak dan bisa terbaca sebagai sinyal tambahan di luar 4 syarat Saran. Teks menyebut keadaannya langsung, tetapi tetap fakta tambahan di luar 4 syarat.
- **Asal:** `StockCard.jsx`; data `ma{above20, above50, has200, above200, slope50}` dari `screen_facts.go`.
- **Status batch 3:** diubah. Titik diganti teks.

### Yang belum diubah di batch 3

- **Header detail saham:** masih "Likuid: Rp…/hari". Belum diubah karena halaman detail di luar cakupan batch 3. Kartu Hari ini sudah memakai "rata-rata transaksi Rp… per hari".
- **Kartu Jangka panjang:** masih memuat bar persentil "Murah" dan "Sehat" (Murah 88, Sehat 72 pada LSIP). Belum diubah karena batch 3 hanya mengubah judul daftarnya.
- **Tata letak:** butir tata letak ditunda ke batch 4.
