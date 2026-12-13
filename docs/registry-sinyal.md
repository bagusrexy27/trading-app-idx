# Registry percobaan sinyal

Daftar ini mencatat semua keluarga sinyal yang pernah diuji, termasuk yang
gagal, diparkir, atau dihentikan. Tujuannya sederhana: hasil yang terlihat
bagus tidak boleh dinilai seolah-olah hanya satu percobaan yang pernah
dilakukan.

## Aturan mencatat

- Percobaan baru ditulis **sebelum** hasil pertamanya dilihat.
- Aturan, tanggal mulai, data yang dipakai, dan syarat lulus tidak diubah
  diam-diam. Perubahan berarti percobaan baru.
- Hasil gagal dan percobaan yang dihentikan tetap dicatat.
- Backtest hanya penyaring. Sinyal baru hanya boleh dipakai setelah lulus
  uji maju memakai data baru, sesuai aturan yang dikunci sebelumnya.
- Log yang diisi belakangan boleh dilaporkan, tetapi tidak menjadi penentu
  konfirmasi Rapor.

## Ringkasan percobaan

| ID | Percobaan | Aturan dikunci / mulai | Data dan pembanding | Hasil | Status |
|---|---|---|---|---|---|
| RAPOR-127 | 127 indikator Rapor: sinyal, indikator nilai, dan kondisi pasar/makro | Keluarga awal 2020-11-20; tambahan dicatat terpisah di bawah | Semua saham dan saham sehat; masuk open hari berikutnya; biaya 0,4%; dibanding rata-rata saham likuid pada tanggal sama | Semua saham: 122 D, 4 F, 1 B (VIX > 25). Saham sehat: 122 D, 2 F, 3 B (PBV, earnings yield, VIX > 25) | Penyaring saja; belum ada yang terkonfirmasi uji maju |
| RAPOR-VARIAN | Varian parameter indikator Rapor | Selama pengembangan Rapor | Parameter tetangga sekitar ±30% | Dipakai memeriksa kestabilan, bukan memilih parameter terbaik | Dicatat sebagai percobaan tambahan; belum semua masuk keluarga koreksi statistik |
| RAPOR-SEHAT | Universe saham sehat dan versi definisinya | Definisi berjalan sejak 2026-11-23 | Saham transaksi besar, harga minimal Rp500, separuh paling tenang menurut gerak harian | PBV, earnings yield, dan VIX > 25 nilai B | Kandidat penyaring; data laporan keuangan pendek dan definisi universe pernah berubah |
| SARAN-A | Saran Tren naik, keluar dengan stop/target ATR | Freeze pertama 2026-11-30 | Freeze akhir bulan; masuk open hari berikutnya; maksimal 12 freeze | Historis −0,52%/trade setelah biaya; saat IHSG di bawah MA50 −1,65%/trade | Uji maju berjalan; belum terbukti |
| SARAN-B | Saran Tren naik, target +10%, stop −5%, batas 20 hari | Kohort pertama 2026-12-31 | Sinyal sama dengan Uji A | Belum ada hasil | Informasi saja; tidak mengubah app |
| SARAN-BP | Saran Tren naik, keluar +10%/−5%, dinilai dari selisih terhadap saham likuid tanggal sama | Kohort pertama 2026-12-31 | Sinyal sama dengan Uji A | Belum ada hasil | Menentukan pemakaian cara keluar persen di app |
| PORTO-MS | Kandidat Portofolio Murah+Sehat | Aturan dikunci 2026-11-30; mulai Jan 2027 | 5 saham, bobot sama, ganti tiap kuartal, stop 12,5%, dividen neto 90% | Backtest +78% vs pasar rata-rata +95%; persentil 50; penurunan terbesar 23,6% | Uji maju belum mulai; aturan tidak diubah |
| BIGMOVE | Penanda saham rawan gerak besar | Freeze pertama 2026-11-02 | Saham ditandai dibandingkan dengan semua saham | Freeze pertama 0 dari 8 bergerak besar, dibanding 1,2% semua saham | Dihentikan sebelum vonis pada 2026-12-02 |
| PURBAYA-A | Stoch RSI berbalik, ADX melemah, harga di bawah tengah Bollinger | 2026-12-01 | Rapor semua saham dan saham sehat | Nilai D di kedua universe | Diparkir |
| PURBAYA-B | RSI lewat 30, ADX melemah, harga di bawah tengah Bollinger | 2026-12-01 | Rapor semua saham dan saham sehat | Nilai D di kedua universe; jumlah sinyal kecil | Diparkir |
| PURBAYA-C | SMA5 memotong SMA20 naik | 2026-12-01 | Rapor semua saham dan saham sehat | Nilai D di kedua universe | Diparkir |
| PURBAYA-GABUNGAN | Aturan gabungan video Purbaya dengan peringatan arah turun | Aturan dikunci 2026-12-01 sebelum hasil | 2022–2025 sebagai penentu; 2026 hanya pemeriksaan | Rata-rata +0,07%/trade, persentil 91 terhadap masuk acak; syarat persentil 95 tidak tercapai | Tidak valid; tidak dipakai |
| P1 | Pullback ke EMA20 | Dipra-registrasi 2026-12-12 | Rapor semua saham dan saham sehat | Nilai D di kedua universe | Diparkir |
| P2 | Lebar pasar minimal 50% | Dipra-registrasi 2026-12-12 | Rapor semua saham dan saham sehat | Nilai D di kedua universe | Diparkir |
| P3 | Saran Tren naik saat lebar pasar minimal 50% | Dipra-registrasi 2026-12-12 | Rapor semua saham dan saham sehat | Nilai D di kedua universe; hasil semua saham positif tetapi tidak signifikan dan saham sehat negatif | Diparkir |
| TREN-V2 | Paket gabungan Tren Naik v2 | Diusulkan Des 2026 | Komponennya berasal dari indikator yang sudah nilai D/F | Tidak diuji sebagai paket | Diparkir; komponen baru harus diuji satu per satu |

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

Tambahkan baris baru sebelum menjalankan pengujian pertama. Isi minimal:

1. nama dan dugaan yang diuji;
2. aturan persisnya;
3. tanggal aturan dikunci;
4. data, universe, biaya, dan pembanding;
5. syarat lulus dan syarat berhenti;
6. hasil, termasuk bila gagal atau dihentikan;
7. keputusan berikutnya.
