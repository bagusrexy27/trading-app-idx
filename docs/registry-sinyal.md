# Registry percobaan sinyal

Daftar ini mencatat semua keluarga sinyal yang pernah diuji, termasuk yang
gagal, diparkir, atau dihentikan. Tujuannya sederhana: hasil yang terlihat
bagus tidak boleh dinilai seolah-olah hanya satu percobaan yang pernah
dilakukan.

**Ringkasan per 2026-12-13: 18 keluarga, ≥1.870 varian yang hasilnya pernah
dilihat.** Angka varian adalah batas bawah, bukan jumlah pasti. Hitungan
minimalnya: Rapor awal 120 indikator × 2 universe = 240; tambahan Purbaya
dan P1–P3 beserta pembanding 7 × 2 = 14; tetangga parameter sinyal ±60 × 2
= 120; tetangga indikator nilai 46 × 5 × 2 = 460; universe sehat ≥3 versi;
pemeriksaan `-sehatn` 30/50 = 2; saransens 3 biaya + 12 parameter = 15;
sensitivitas murah+sehat ≥6; sensitivitas audit Rapor 127 indikator × 4 angka × 2 universe ≈1.016; keluarga lain masing-masing minimal 1. Total rincian minimal sekitar 1.888, dibulatkan ke bawah menjadi ≥1.870.

## Aturan mencatat

- Percobaan baru ditulis **sebelum** hasil pertamanya dilihat.
- Setiap konfigurasi yang hasilnya pernah dilihat dihitung satu varian,
  termasuk sensitivitas, run scratch, dan freeze yang dihentikan.
- Bila jumlah varian tidak bisa direkonstruksi, tulis batas bawah dengan
  tanda "≥", bukan angka yang terlihat pasti.
- Aturan, tanggal mulai, data yang dipakai, dan syarat lulus tidak diubah
  diam-diam. Perubahan berarti percobaan baru.
- Hasil gagal dan percobaan yang dihentikan tetap dicatat.
- Backtest hanya penyaring. Sinyal baru hanya boleh dipakai setelah lulus
  uji maju memakai data baru, sesuai aturan yang dikunci sebelumnya.
- Log yang diisi belakangan boleh dilaporkan, tetapi tidak menjadi penentu
  konfirmasi Rapor.

## Tabel percobaan

| ID | Hipotesis | Keluarga dan jumlah varian | Tanggal dikunci | Periode data | Universe | Commit / hash aturan | Jenis uji | Hasil | Status | Keputusan lanjutan |
|---|---|---|---|---|---|---|---|---|---|---|
| R-01 | Skor gabungan mesin keputusan lama memilih saham yang akan naik | Mesin keputusan lama; ≥1 | Sebelum 2025-11-28 | Data sampai freeze 2025-11-28, lalu hasil sesudahnya | Saham yang dilacak saat itu | Freeze sha256 `b8b18a44…5311c3` | Uji buta K1–K6 | 3,5 dari 6 kriteria lulus; korelasi −0,03; hasil −0,03%/trade; ranking kemudian terbalik | Gagal | Tidak dipakai sebagai skor app; kode lama hanya untuk riset. DECISIONS 2026-11-02 dan 2026-11-23 |
| R-02 | Pola harga dari riset pandas memberi sinyal arah | Riset pola pandas; grid ≥12 | 2026-11-02 | 129 ribu keputusan 2020–Nov 2026; TRAIN 2020–2023, VALID 2024–Nov 2025, TEST Des 2025+ | Saham yang dilacak saat itu | Tidak tercatat | Backtest | Rank IC skor 0,00–0,02 dan negatif saat IHSG < MA50; yang konsisten di luar sampel hanya gate kondisi pasar, band proyeksi, dan pola pantulan oversold | Diparkir | Tidak dilanjutkan sebagai sinyal. DECISIONS 2026-11-23 |
| R-03 | Model ML dapat menebak arah saham/IHSG dan risiko jatuh | `ml.py probe`; ≥1 | 2026-11-03 | Walk-forward 2022–2026 | 90 saham likuid | Tidak tercatat | Backtest | IC arah −0,02; volatilitas dan penurunan bisa ditebak, tetapi ATR14 sama bagusnya | Diparkir | ML tidak dipakai untuk arah atau skor risiko. DECISIONS 2026-11-03 |
| R-04 | Penanda volatilitas menemukan saham yang akan bergerak besar | Big-move; 2 freeze | 2026-11-03 | Freeze 2026-11-02 dan 2026-11-30 | Saham yang dilacak | Freeze 30 Nov sha256 `aff4b7f3a6e8…` | Uji maju | Freeze pertama 0 dari 8 bergerak besar, dibanding 1,2% semua saham | Dihentikan | Berhenti sebelum vonis; desain ulang hanya sebagai uji baru. DECISIONS 2026-12-02 |
| R-05 | Indikator Rapor memberi keunggulan setelah biaya | Rapor semua saham: 120 indikator awal; tetangga parameter dan indikator nilai dihitung di ringkasan | 2026-11-20 | TRAIN 2020–2023, VALID 2024–Nov 2025, TEST Des 2025+ | `idx127_v1`, likuid ADTV20 ≥ Rp20 M untuk Rapor | Aturan sinyal awal `40e5ed8`; kode Rapor sudah ≥5 versi | Backtest + log uji maju | 120 indikator awal: 0 sinyal teknikal nilai B atau lebih; satu-satunya B adalah VIX > 25 (timing, lihat R-18). Laporan 2026-12-11 berisi 127 baris termasuk R-11/R-13: 122 D, 4 F, 1 B | Berjalan sebagai penyaring | Hanya nilai B atau lebih yang boleh dipertimbangkan; tetap harus lulus uji maju tepat waktu |
| R-06 | Indikator yang sama bekerja lebih baik pada saham sehat | Rapor saham sehat: 120 indikator awal; universe sehat ≥3 versi; `-sehatn` 30/50 | 2026-11-20; definisi diganti 2026-11-23 | TRAIN 2020–2023, VALID 2024–Nov 2025, TEST Des 2025+ | Sehat top 40 transaksi, harga ≥ Rp500, separuh paling tenang | Aturan sinyal awal `40e5ed8`; kode Rapor sudah ≥5 versi | Backtest + log uji maju | Laporan penuh 127 baris: 122 D, 2 F, 3 B (PBV, earnings yield, VIX > 25). Versi awal ATR ≤4%; PBV nilai A pada top 50 tidak dipakai | Berjalan sebagai penyaring | Kandidat saja; data fundamental pendek dan versi universe berubah |
| R-07 | Parameter Saran Tren naik yang dipilih dari riset 20 Nov memberi keunggulan | Pencarian parameter Saran; jumlah varian ≥1 dan tidak bisa direkonstruksi penuh | 2026-11-20 | Seluruh periode termasuk TEST sudah dilihat berkali-kali | Tidak tercatat | `analysis/saran.go` | Backtest pencarian | Pola terpilih +0,4/+1,2/+1,1%/trade TRAIN/VALID/TEST saat IHSG ≥ MA50, tetapi TEST terkontaminasi | Selesai | Parameter dikunci apa adanya; bukti bersih hanya dari Uji A/B/B′. DECISIONS 2026-11-23 |
| R-08 | Saran Tren naik dengan keluar ATR menghasilkan uang | Uji A; 1 aturan | Freeze pertama 2026-11-30 | Freeze akhir bulan, dinilai setelah 20 bar; maksimal 12 freeze | `idx127_v1`, ADTV20 ≥ Rp2 M | File freeze Uji A dan kriteria S1–S3 | Uji maju | 1 freeze tercatat; belum ada vonis | Berjalan | Lulus hanya bila S1–S3 terpenuhi; gagal berarti Tren naik disembunyikan. K-24 dan K-26 |
| R-09 | Saran Tren naik dengan target +10% dan stop −5% menghasilkan uang | Uji B; 1 aturan | 2026-12-02 | Kohort mulai 2026-12-31 | Sinyal Uji A | Aturan Uji B di DECISIONS | Uji maju | Belum mulai | Berjalan | Informasi saja; tidak mengubah app. K-25 |
| R-10 | Cara keluar +10%/−5% mengalahkan saham likuid pada tanggal sama | Uji B′; 1 aturan | 2026-12-09 | Kohort mulai 2026-12-31, maksimal 12 kohort | Sinyal Uji A; pembanding ADTV20 ≥ Rp2 M | Aturan G1′–G3′ di DECISIONS | Uji maju | Belum mulai | Berjalan | Lulus bila G1′+G2′+G3′; menentukan cara keluar persen di app |
| R-11 | Tiga sinyal Purbaya memberi keunggulan | Purbaya A/B/C; 3 sinyal × 2 universe | 2026-12-01 | Rapor 2020–2026 | Semua saham dan saham sehat | `research/rapor` | Backtest + log uji maju | Semua nilai D di kedua universe | Diparkir | Syarat minimal B di kedua universe tidak tercapai. DECISIONS 2026-12-01 |
| R-12 | Aturan gabungan video Purbaya menghasilkan uang | Simulasi gabungan; 1 aturan + pembanding acak | Aturan dikunci 2026-12-01 sebelum hasil | Utama 2022–2025; cek 2026 | Likuid median transaksi 60 bar ≥ Rp2 M | `research/purbaya` | Simulasi akun kertas | +0,07%/trade, persentil 91; syarat persentil 95 tidak tercapai | Gagal | Tidak dimasukkan ke engine. DECISIONS 2026-12-01 |
| R-13 | Pullback EMA20, lebar pasar ≥50%, dan gabungannya dengan Saran memberi keunggulan | P1/P2/P3 + pembanding Saran; 4 × 2 universe | Dipra-registrasi 2026-12-12 | TRAIN 2020–2023, VALID 2024–Nov 2025, TEST Des 2025+ | Semua saham dan saham sehat; lebar pasar memakai ADTV20 ≥ Rp2 M | `research/rapor/pra1212.go` | Backtest penyaring + log uji maju | Semua nilai D di kedua universe | Diparkir | Syarat minimal B di kedua universe tidak tercapai. DECISIONS 2026-12-12 |
| R-14 | Saham murah+sehat yang sedang Tren naik memberi keunggulan | Desain gabungan murah+sehat + tren naik; 0 varian dijalankan | Rancangan 2026-12-01 | Belum dijalankan; rancangan memakai daftar kuartalan murah+sehat | 10 kandidat murah+sehat terbaru yang likuid | Tidak ada | Rancangan | Belum dijalankan | Diparkir | Syarat di rancangan, belum dikunci di DECISIONS: n ≥ 40, rata-rata setelah biaya > 0, mengalahkan persentil 95 pembanding fundamental saja dan teknikal saja, serta mengalahkan median per tahun pembanding A di minimal 2 dari 2023 (Apr–Des), 2024, dan 2025; tahun dengan kurang dari 5 trade dihitung kalah. Hash file portofolio milik R-15, bukan baris ini |
| R-15 | Portofolio saham murah dan sehat mengalahkan pasar rata-rata | Murah+sehat; ≥6 sensitivitas | Aturan dikunci 2026-11-30; mulai Jan 2027 | Backtest kuartalan; uji maju mulai Jan 2027 | `idx127_v1`, layak murah+sehat; aturan 5 saham, bobot sama, buffer 10, stop 12,5%, dividen neto 90% | `APPROVED_CORE_SHA256 4c0a024c…`; dua file backtest beku 2026-11-30 dan 2026-12-01 perlu dijelaskan sebagai run ulang/perbaikan data sebelum vonis | Backtest + uji maju | Backtest sekitar +78% vs pasar rata-rata +95%, persentil sekitar 50, penurunan terbesar 23,6%; rujukan field ringkasan file beku harus ditambahkan sebelum angka dipakai untuk vonis | Berjalan | Aturan tidak diubah; vonis mengikuti gerbang yang dikunci |
| R-16 | Hasil Saran tetap bagus pada biaya dan parameter tetangga | Saransens; 3 biaya + 12 parameter | 2026-12-09 | 2020–Des 2026; TRAIN/VALID/TEST | Semua saham di `data/`, ADTV20 ≥ Rp2 M | `research/saransens` | Deskriptif | −0,52%/trade setelah biaya; IHSG ≥ MA50 −0,04%, < MA50 −1,65%; semua varian tetap negatif | Selesai | Tidak dipakai menyetel ulang parameter; label kondisi pasar memakai −1,65%. DECISIONS 2026-12-09 |
| R-17 | Paket gabungan Tren Naik v2 memperbaiki Saran | Paket sekitar 8 perubahan; 1 usulan | Diusulkan Des 2026 | Komponen berasal dari Rapor | Semua saham dan saham sehat | Tidak ada aturan beku | Usulan | Komponennya sudah nilai D/F | Diparkir | Tidak diuji sebagai paket; komponen baru diuji satu per satu |
| R-18 | VIX > 25 menandai masa hasil saham lebih baik dari rata-rata | Kondisi pasar dalam Rapor; termasuk keluarga R-05/R-06, dicatat terpisah karena satu-satunya B semua saham | 2026-11-20 | TRAIN 2020–2023, VALID 2024–Nov 2025, TEST Des 2025+ | Semua saham dan saham sehat | `research/rapor` | Backtest + log uji maju | Nilai B; uji maju selesai masih 0 | Berjalan sebagai konteks | Belum menjadi aturan beli; tunggu uji maju tepat waktu |

Hash file beku di tabel adalah sha256 dari blob git (LF), bukan file kerja Windows yang mungkin berubah menjadi CRLF.

## Catatan bukti

- Periode TEST Rapor mulai Des 2025 sudah pernah dilihat sebelum sebagian
  pilihan dikunci. Karena itu hasil backtest tidak diperlakukan sebagai
  bukti bersih.
- Daftar saham Rapor hanya memuat saham yang masih tercatat dan dipilih
  manual. Saham yang sudah delisting tidak ikut, sehingga hasil historis
  bisa terlihat lebih bagus daripada keadaan sebenarnya.
- Fundamental berasal dari Yahoo versi sekarang dengan jeda terbit tetap
  90 hari, bukan angka pertama yang diterbitkan perusahaan.
- Dividen Rapor dihitung kotor. Spread dan selisih harga eksekusi belum
  dihitung selain biaya bolak-balik 0,4%.
- Varian parameter, universe sehat, pemeriksaan sensitivitas, dan riset
  Python lama belum semuanya masuk satu keluarga koreksi statistik. Nilai q
  karena itu bisa terlihat lebih meyakinkan daripada bukti sebenarnya.

## Cara menambah percobaan

Tambahkan baris baru sebelum menjalankan pengujian pertama. Isi semua kolom
tabel: hipotesis, keluarga dan jumlah varian, tanggal dikunci, periode data,
universe, commit/hash aturan, jenis uji, hasil, status, serta keputusan
lanjutan dan rujukan DECISIONS. Tulis juga syarat lulus dan syarat berhenti
di kolom keputusan lanjutan bila belum ada tempat lain yang menguncinya.
