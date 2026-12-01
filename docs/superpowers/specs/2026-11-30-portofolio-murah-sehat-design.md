# Desain: Portofolio "Murah + Sehat" untuk modal kecil (riset + uji maju)

Tanggal: 2026-11-30 · Status: draf, menunggu persetujuan user

## 1. Maksud dan alasan

User ingin memutar modal kecil (Rp5–20 juta) supaya tumbuh menjadi penghasilan sampingan, dengan cara memilih saham yang **terbukti**, bukan berdasarkan perasaan.

Riset sejauh ini (Rapor 2026-11-20/23, `ml.py`, blindtest) menunjukkan:
- Sinyal teknikal harian tidak punya keunggulan setelah biaya. Semua teknikal mendapat nilai D, rank IC ≈ 0.
- Yang lolos di universe "saham sehat" hanya indikator **valuasi**: EBITDA÷EV mendapat A, PBV dan PER rendah mendapat B.
- Valuasi selama ini diuji di horizon pendek (≤ 60 hari), padahal faktor value biasanya bekerja dalam 3–12 bulan.

User ingin dasar ekonomi dan keuangan, dan **tidak bergantung pada IHSG**. Politik dan sentimen menggerakkan semua saham sekaligus. Karena itu hasil diukur relatif terhadap rata-rata saham likuid pada tanggal yang sama. Dengan cara ini, efek pasar saling membatalkan.

Keputusan user dalam percakapan:
- Modal Rp5–20 juta.
- Pendekatan B: semua Python.
- Data: Yahoo ditambah uji maju. Situs IDX hanya menyediakan laporan 2022–2026, sudah dicek di browser pada 2026-11-30, jadi tidak lebih panjang dari Yahoo.

## 2. Tujuan, bukan-tujuan, anti-tujuan

**Tujuan**
1. Satu aturan pemilihan saham "murah + sehat" yang **ditulis dan dikunci sebelum melihat hasil**.
2. Backtest portofolio realistis untuk modal kecil: lot 100 lembar, biaya, dividen, uang sisa. Hasilnya dibandingkan dengan rata-rata saham likuid dan portofolio acak.
3. Uji maju per kuartal: pilihan dibekukan ke file, dinilai setelah periodenya lewat, dengan kriteria lulus yang ditetapkan sekarang.
4. Output yang bisa langsung dipakai user: daftar saham beserta jumlah lot untuk modalnya, di setiap tanggal rebalance.

**Bukan tujuan (versi ini)**
- Tidak ada perubahan pada logika Saran. App hanya mendapat tampilan 2 kategori (§11), dan baru dibangun **setelah gerbang backtest lolos**.
- Tidak ada day trade atau scalping. Data kita harian, jadi keduanya tidak bisa diuji. Di-park (keputusan user 2026-11-30, dicatat di DECISIONS).
- Tidak memakai filter IHSG atau rezim pasar, sinyal teknikal untuk memilih saham, ML, atau RL.
- Tidak memakai data berbayar dan tidak mengunduh laporan IDX manual.
- Tidak mengubah Saran, Rapor, atau log uji maju yang sudah berjalan.

**Anti-tujuan** (proyek gagal kalau ini terjadi, walaupun kodenya jalan)
- Mengatur ulang bobot, ambang, atau N setelah melihat hasil backtest.
- Memilih varian sensitivitas yang kebetulan paling bagus sebagai aturan resmi.
- Menyajikan backtest 3,5 tahun sebagai bukti. Backtest hanya pemeriksaan awal; bukti datang dari uji maju.

## 3. Batasan

- Fundamental: endpoint Yahoo `fundamentals-timeseries`, **laporan tahunan saja**, FY2022 ke atas. Laporan dianggap publik **90 hari** setelah tutup buku, sama dengan Rapor (`research/rapor/fundamentals.go`).
- Harga: `stock-api/data/{SYM}.json` (OHLCV harian sejak 2020-01-01, 127 saham). Harga tidak ditarik ulang.
- Dividen: riwayat dividen tunai Yahoo per tanggal ex.
- Laporan dalam USD (mis. ADRO, AADI): harga dikonversi dengan `USDIDR=X` pada tanggal yang sama, sama dengan `series.px` di Rapor.
- Bias yang tetap berlaku dan harus ditulis di setiap output: survivorship (tidak ada saham delisting) dan 35 saham yang ditambahkan berdasarkan likuiditas hari ini (DECISIONS 2026-11-20). Kedua bias ini memengaruhi backtest, **tidak** memengaruhi uji maju.
- Python 3.13. numpy sudah terpasang. **pandas belum terpasang** (dicek 2026-11-30; `ml.py` juga butuh pandas), jadi langkah pertama rencana adalah `pip install pandas`. pytest tidak terpasang, jadi test memakai `unittest` dari stdlib.
- Yahoo saat ini memegang FY2022–FY2025. FY2022 kemungkinan hilang setelah FY2026 terbit (±April 2027). Karena itu cache fundamental yang dipakai backtest disalin sebagai snapshot ke `research/frozen/portofolio-fund-<tanggal>.json` supaya backtest tetap bisa diulang.
- Jalankan dari `stock-api/`. Scratch masuk `research/out/` (gitignored). File beku masuk `research/frozen/` (di-commit).

## 4. Pendekatan yang dipertimbangkan

| | Pendekatan | Untung | Rugi |
|---|---|---|---|
| A | Python ambil data → format cache Rapor; Go `research/portofolio` untuk simulasi + log | Rapor ikut dapat data; kode Go bisa dipakai app nanti | Dua bahasa, lebih banyak kerja |
| **B (dipilih user)** | **Semua Python**, satu skrip `research/portofolio.py` | Paling cepat dibuat dan diubah; pandas cocok untuk simulasi portofolio | Statistik dan pembekuan ditulis ulang (versi sederhana); kalau lulus, perlu ditulis ulang di Go untuk app |
| C | Semua Go | Satu bahasa dengan app | Simulasi portofolio lebih lambat dibuat |

Sumber data yang dipertimbangkan: Yahoo + uji maju (**dipilih**), laporan IDX manual (gugur karena situs hanya punya 2022+), data berbayar (tidak dipilih).

## 5. Aturan strategi (dikunci di desain ini)

Semua angka di bagian ini adalah **aturan resmi**. Varian lain hanya boleh muncul sebagai sensitivitas deskriptif (§7).

**Jadwal**
- Rebalance tiap kuartal.
- Sinyal dihitung dari close **hari bursa pertama** bulan Januari, April, Juli, dan Oktober.
- Eksekusi di **open hari bursa berikutnya**.
- Aturan 90 hari tetap ketat. Dengan sinyal di awal April, laporan tahunan baru sudah publik di semua tahun backtest. Dengan sinyal akhir Maret, laporan baru belum publik di 2024 (publik 03-30, sinyal 03-28) dan 2025 (publik 03-31, sinyal 03-27). Karena itu jadwal digeser ke awal bulan (keputusan saya, dari temuan reviewer).

**Universe pada tanggal sinyal d** (semua dihitung hanya dari data ≤ d)
1. Saham di `data/` dengan ≥ 120 bar sebelum d.
2. Median nilai transaksi harian 60 bar (close × volume) ≥ **Rp2 miliar**, sama dengan default screener.
3. Ada laporan tahunan publik (≤ d − 90 hari) dengan **laba bersih > 0** dan **ekuitas > 0**.
4. Non-keuangan: **DER ≤ 2**. Saham dianggap sektor keuangan bila Yahoo tidak punya `CurrentAssets` (keputusan saya; bank tidak melaporkannya).

**Skor** (persentil 0–1 di antara universe pada tanggal d; makin besar makin baik)
- **Murah** = rata-rata dari persentil yang tersedia:
  - earnings yield (laba ÷ kapitalisasi);
  - book yield (ekuitas ÷ kapitalisasi);
  - EBITDA ÷ EV (hanya non-keuangan).
- **Sehat** = rata-rata dari persentil yang tersedia:
  - ROE;
  - ROA;
  - Piotroski F-score (bila lengkap).
- **Skor akhir** = 0,5 × murah + 0,5 × sehat.
- Bobot sama sengaja dipilih: tidak dicocokkan dengan data. Ini adalah gaya umum "quality value" dari literatur.

**Portofolio**
- **Keluaran untuk user = daftar rekomendasi berperingkat** (10 besar beserta skor dan alasannya). Modal dan jumlah lot **tidak** diurus. User sendiri yang menentukan berapa yang dibeli (keputusan user 2026-11-30).
- **Yang diuji** adalah portofolio **5 saham teratas, bobot sama**, tanpa batasan lot dan tanpa batasan modal. Nilai awal dinormalkan ke indeks 100.
- Aturan buffer: saham yang sudah dipegang **tetap dipegang** selama masih di 10 besar (2N) dan lolos universe. Slot kosong diisi skor tertinggi yang belum dipegang. Tujuannya mengurangi biaya transaksi (keputusan user).
- Ukuran posisi: saham baru mendapat bobot = total nilai portofolio ÷ N, pecahan lembar boleh. Posisi yang dipertahankan tidak di-rebalance ulang bobotnya. Kas sisa tidak berbunga.
- Biaya: beli 0,15%, jual 0,25%, sama dengan `RoundTripCostPct` app.
- Dividen: dikreditkan sebagai kas pada tanggal ex, **neto 90%** (pajak final 10%).
- **Satu portofolio berjalan terus** (backtest dan uji maju): nilai, posisi, dan kas dibawa dari kuartal ke kuartal, tidak di-reset tiap kuartal.
- **Stop-loss 12,5%** (keputusan user, dari rentang 10–15% yang diminta):
  - batas dihitung dari harga beli dan dicek di harga penutupan;
  - kalau close ≤ harga beli × 0,875, saham dijual di open hari berikutnya, walaupun open itu sudah gap lebih rendah;
  - uangnya menjadi kas sampai rebalance berikutnya;
  - saham itu boleh dibeli lagi di rebalance kalau skornya masih masuk.
  - Hari terkunci ARB (high = low): penjualan dicoba lagi hari berikutnya.

## 6. Pembanding dan ukuran hasil

- **Pasar rata-rata** (pembanding utama): bobot sama di semua saham universe, langkah 1–2 di §5, tanpa filter lot. Rebalance di tanggal yang sama, tanpa biaya, **termasuk dividen neto 90%** (total return, sama dengan strategi). Tidak memakai IHSG.
- **Portofolio acak**: 1.000 portofolio N saham dari universe yang sama (lolos §5 langkah 1–2).
  - Tiap kuartal setiap portofolio acak mendapat **ranking acak baru**, lalu memakai aturan yang sama dengan strategi: buffer 2N terhadap ranking acak itu, stop-loss 12,5%, biaya, dan dividen. Dengan begitu turnover dan biayanya sebanding.
  - Setiap portofolio acak adalah **satu jalur berjalan** sepanjang periode yang dinilai (backtest penuh, atau gabungan kuartal uji maju), bukan undian terpisah per kuartal.
  - Strategi dilaporkan sebagai persentil di antara mereka. Seed tetap untuk reproduktibilitas.
- **Ukuran yang dilaporkan**:
  - kurva nilai (indeks, mulai 100);
  - total return, CAGR, drawdown maksimum;
  - excess per kuartal vs pasar rata-rata dan persen kuartal menang;
  - total biaya dibayar dan turnover;
  - daftar pegangan tiap kuartal.
- IHSG boleh ditampilkan sebagai konteks, tetapi **tidak** ikut vonis.

## 7. Backtest (pemeriksaan awal, bukan bukti)

- **Urutan wajib:** aturan §5–8 dicatat di `docs/DECISIONS.md` dan disetujui user **sebelum** `backtest` pertama dijalankan. Sebelum itu, aturan boleh diubah hanya bila data memaksanya (mis. deteksi sektor keuangan tidak jalan) atau untuk membuatnya lebih ketat. Setiap perubahan dicatat dengan tanggal dan alasan. Setelah backtest pertama jalan, aturan resmi tidak boleh diubah lagi.
- Periode dimulai dari sinyal pertama di mana ≥ 80% saham likuid punya laporan FY2022 publik (sekitar sinyal awal April 2023), sampai kuartal terakhir yang sudah selesai. Kira-kira 14 kuartal.
- **Gerbang (ditetapkan sebelum run):** kalau excess setelah biaya vs pasar rata-rata < 0 **dan** strategi di bawah median portofolio acak → GAGAL, proyek di-park dan dicatat di DECISIONS. Selain itu → lanjut ke uji maju.
- **Sensitivitas** (hanya deskriptif, tidak pernah mengubah aturan resmi):
  - N = 3 dan N = 8;
  - tanpa stop-loss;
  - hanya rebalance April (tahunan);
  - hanya skor murah;
  - hanya skor sehat.

## 8. Uji maju (bukti utama)

- `freeze` di setiap tanggal sinyal kuartalan, mulai **hari bursa pertama Januari 2027** (tanggal pasti ditentukan dari data). File ditulis ke `research/frozen/portofolio-<tanggal>.json` dan **menolak menimpa** file yang sudah ada.
- Uji maju adalah **satu portofolio kertas berjalan**. Mulai dari indeks 100 di freeze pertama. Setiap freeze berikutnya membaca keadaan portofolio (jumlah lembar per saham, harga beli, kas) dari freeze sebelumnya, memutar ulang stop-loss dan dividen sampai tanggal sinyal, lalu menerapkan buffer dan pembelian baru.
- Isi file beku:
  - tanggal sinyal dan sha256 skrip;
  - universe lengkap beserta skornya (10 besar = rekomendasi untuk user);
  - keadaan portofolio sebelum rebalance (posisi, harga beli, kas, nilai);
  - order rebalance (jual/beli) dan keadaan sesudahnya;
  - catatan bias.
- `validate <tanggal>`: hanya jalan setelah kuartal berikutnya selesai. Menghitung hasil satu kuartal itu dan hasil gabungan sejak freeze pertama: strategi vs pasar rata-rata vs jalur acak, dengan aturan §5–6. Eksekusi memakai open hari setelah sinyal, sama dengan backtest.
- **Kriteria lulus (ditetapkan sekarang, sebelum hasil):** setelah **4 kuartal** (freeze Jan, Apr, Jul, Okt 2027), gabungan hasilnya harus memenuhi **ketiga** syarat:
  1. return setelah biaya > pasar rata-rata;
  2. strategi ≥ median portofolio acak;
  3. ≥ 2 dari 4 kuartal menang vs pasar rata-rata.
- **Keputusan setelah 4 kuartal:**
  - Lulus → baru dibahas integrasi ke app (brainstorm terpisah).
  - Excess positif tapi syarat 2 atau 3 gagal → diperpanjang sampai 8 kuartal.
  - Excess ≤ 0 → GAGAL, di-park.
- **Aturan perpanjangan 8 kuartal:** dinilai dari **gabungan 8 kuartal** (jalur yang sama sejak freeze pertama). Syarat 1 dan 2 sama, syarat 3 menjadi **≥ 4 dari 8 kuartal** menang. Kalau masih tidak lulus semua → GAGAL, di-park. Tidak ada perpanjangan kedua.
- Kriteria ini ditulis juga di `docs/DECISIONS.md` sebelum freeze pertama.

## 9. Bentuk kode

- Skrip baru `stock-api/research/portofolio.py` dengan subperintah:
  - `fetch`: ambil fundamental tahunan, dividen, dan `USDIDR=X` dari Yahoo ke `research/out/portofolio/`, cache 7 hari, jeda sopan antar-permintaan;
  - `backtest`: §5–7, cetak ringkasan, tulis `research/out/portofolio/backtest-<tanggal>.json`;
  - `freeze [-date YYYY-MM-DD]`;
  - `validate <tanggal>`;
  - `picks`: 10 besar rekomendasi hari ini (skor murah, sehat, akhir, dan angka pendukungnya), tanpa membekukan.
- Fungsi inti (lookup laporan publik per tanggal, skor, ukuran lot, simulasi satu kuartal) dibuat murni supaya bisa dites.
- Test `stock-api/research/test_portofolio.py` (`python -m unittest`), minimal:
  - laporan tidak dipakai sebelum +90 hari;
  - stop-loss 12,5%: dicek di close, jual di open besok, ARB ditunda;
  - biaya dan dividen dihitung benar pada contoh kecil;
  - aturan buffer;
  - `freeze` menolak menimpa file.
- Dokumentasi: entri DECISIONS (aturan + kriteria lulus) dan satu baris perintah di bagian Research `CLAUDE.md`.

## 10. Diserahkan ke builder

- Struktur internal skrip, format JSON output, dan tampilan ringkasan di terminal.
- Cara menangani saham dengan data Yahoo tidak lengkap. Aturannya: lewati saham itu, jangan isi angka karangan, dan catat jumlahnya di output.
- Penentuan hari bursa terakhir per kuartal dari tanggal-tanggal di `data/`.
- Detail implementasi F-score. Boleh menyalin logika `fscore` dari `research/rapor/fundamentals.go` (semua 9 uji harus lengkap; kalau tidak, nilainya kosong).

## 11. Tampilan app: 2 kategori (keputusan user 2026-11-30: "2 kategori, sekarang")

Tampilan ini dibangun setelah gerbang backtest (§7) lolos. Kalau backtest GAGAL, bagian ini tidak dibangun dan hasilnya dilaporkan ke user.

- **Data:** `portofolio.py picks` menulis `stock-api/research/portofolio/picks/<tanggal>.json` (nama = tanggal data terakhir; file ini di-commit seperti JSON Rapor). Isinya:
  - 10 besar beserta skor dan angka pendukung (PER, PBV, EBITDA÷EV, ROE, DER, tahun laporan);
  - status bukti, yaitu ringkasan backtest dan status uji maju;
  - catatan bias.
- **Backend:** `GET /api/research/portofolio` menyajikan file terbaru apa adanya, dengan pola yang sama seperti `handlers/rapor.go`. Lokasinya bisa diganti lewat env, dan kalau belum ada file, endpoint mengembalikan 404 dengan pesan perintah yang harus dijalankan. Dockerfile ikut menyalin JSON-nya.
- **UI:** view Advisor Screener (`AdvisorScreen.jsx`) mendapat pemilih kategori di atas:
  - **Jangka pendek**: isi screener yang sekarang (Saran "Tren naik"), tidak diubah. Ditambah banner status: "Uji maju berjalan, vonis setelah freeze 30 Nov, 31 Des 2026, 30 Jan 2027."
  - **Jangka panjang**: komponen baru, berisi tabel 10 besar murah + sehat dengan aturan pegang 3 bulan dan stop-loss 12,5%. Banner jelas: "**Belum terbukti.** Uji maju mulai Jan 2027, vonis paling cepat Jan 2028. Backtest 2023–2026 bukan bukti."
  - Catatan kecil: "Day trade/scalping tidak tersedia: data hanya harian."
  - Teks UI dalam Bahasa Indonesia, deskriptif, bukan perintah (sama dengan `signalLabel`).
- **Penyegaran harian:** `research/forward_daily.cmd` menjalankan `python research/portofolio.py picks` setelah update-all.
- **Dokumentasi:** route, view, dan perintah baru dicatat di `CLAUDE.md`.

## 12. Keputusan yang sudah ditinjau user (2026-11-30)

- Modal dan lot tidak diurus; keluaran berupa rekomendasi berperingkat. Uji memakai 5 teratas dengan bobot sama.
- Stop-loss 12,5% (diminta user: 10–15%).
- Disetujui user apa adanya:
  - rebalance kuartalan dengan buffer 2N;
  - bobot 50/50 murah dan sehat;
  - likuiditas Rp2 miliar per hari dan DER ≤ 2;
  - kriteria lulus uji maju (3 syarat, perpanjangan 8 kuartal);
  - dividen neto 90%;
  - sektor keuangan dideteksi dari tidak adanya `CurrentAssets`;
  - gerbang backtest;
  - aturan dikunci sebelum backtest.
- N = 5 untuk portofolio yang diuji tetap keputusan saya. User tidak memilih jumlah, hanya meminta rekomendasi.
- Dari pemeriksaan reviewer:
  - sinyal di hari bursa pertama Jan/Apr/Jul/Okt, bukan akhir kuartal;
  - uji maju dan acak sebagai satu jalur berjalan, dengan ranking acak baru tiap kuartal;
  - pembanding pasar rata-rata ikut dividen;
  - aturan perpanjangan 8 kuartal;
  - aturan dicatat dan disetujui sebelum backtest pertama;
  - snapshot cache fundamental di-commit.
