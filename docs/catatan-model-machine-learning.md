# Review model machine learning IDX Stock Analyzer

Tanggal: 13 Des 2026  
Kode yang dibaca: `stock-api/research/ml.py`

## Kesimpulan singkat

Model machine learning kamu sudah dibuat dengan cara pengujian yang cukup
jujur. Model dilatih memakai data lama, lalu diuji pada tahun berikutnya.
Cara ini lebih baik daripada melatih dan menilai model pada data yang sama.

Hasilnya jelas:

- Model **tidak bisa menebak arah harga** dengan berguna.
- Model bisa menebak **besarnya gerak harga** dan risiko turun, tetapi
  hasilnya tidak lebih baik daripada ATR14, yaitu ukuran rata-rata gerak
  harga harian yang sudah dipakai app.
- Model sempat terlihat bisa menandai saham yang akan bergerak besar.
  Setelah definisi gerak besar diperbaiki, bukti itu melemah dan uji majunya
  dihentikan.

Jadi menurut saya model ini belum layak menjadi pemberi sinyal beli. Nilai
terbaiknya sekarang adalah sebagai alat riset dan pengingat bahwa data harga
saja belum cukup.

## Apa isi modelnya?

Model memakai **ridge regression**. Bayangkan model memberi bobot pada
beberapa tanda, lalu menjumlahkannya menjadi satu skor. Ridge membuat bobot
tidak menjadi terlalu ekstrem karena menghafal data lama.

Tanda yang dipakai hanya berasal dari harga, volume, dan IHSG:

- perubahan harga 1, 5, 20, dan 60 hari;
- besar gerak harga 5, 20, dan 60 hari;
- ATR, yaitu rata-rata gerak harga harian;
- RSI;
- jarak harga dari rata-rata 20, 50, dan 200 hari;
- volume dibanding rata-rata volume;
- nilai transaksi;
- gap pembukaan;
- lebar gerak harga hari itu;
- jarak dari harga tertinggi 52 minggu;
- perubahan, besar gerak, dan posisi IHSG terhadap rata-rata 50 hari.

Model hanya memakai saham likuid, yaitu rata-rata nilai transaksi 20 hari
minimal Rp2 miliar.

## Apa yang dicoba ditebak?

Model diuji untuk enam hal:

1. hasil saham 5 hari ke depan;
2. hasil saham 20 hari ke depan;
3. besar gerak harga 20 hari ke depan;
4. penurunan terburuk 20 hari ke depan;
5. apakah saham bergerak besar dalam 5 hari;
6. apakah saham bergerak besar dalam 20 hari.

Model juga dicoba menebak arah IHSG 20 hari ke depan.

## Cara mengujinya

Pengujian memakai cara **walk-forward**:

- latih model dengan data sebelum tahun uji;
- beri jarak pengaman supaya hasil masa depan tidak bocor ke data latihan;
- uji model pada tahun berikutnya;
- ulangi untuk tahun 2022 sampai tahun terakhir.

Ini bagian yang bagus. Model tidak dinilai dari data yang sudah dipakai untuk
melatihnya.

Hasil model juga dibandingkan dengan ATR14 saja. Ini penting: model rumit
hanya berguna bila mengalahkan cara sederhana.

## Hasilnya

### Arah harga

Model tidak berguna untuk memilih saham yang akan naik. Nilai IC arah sekitar
-0,02. IC 0 berarti tebakan tidak lebih baik daripada acak; angka negatif
kecil berarti urutan saham dari model sedikit berlawanan dengan hasil
sebenarnya.

Tebakan arah IHSG juga kalah dari cara sederhana "selalu tebak arah yang
paling sering terjadi" pada setiap tahun uji.

### Besar gerak dan risiko turun

Model bisa menebak besar gerak harga dan penurunan terburuk. Masalahnya,
ATR14 saja hasilnya sama baik atau lebih baik:

- besar gerak: model IC 0,63, ATR14 IC 0,68;
- penurunan terburuk: model dan ATR14 sama-sama IC 0,35.

Artinya model rumit tidak menambah informasi yang berguna untuk dua hal ini.
App sudah memakai ATR untuk stop, target, dan band proyeksi.

### Saham rawan gerak besar

Ini satu-satunya hasil yang sempat terlihat menjanjikan. Model menandai 10%
saham yang dianggap paling rawan bergerak besar dalam 20 hari, tanpa menebak
arahnya.

Dengan definisi lama, saham bertanda bergerak besar 14–22% dari waktu,
dibanding 7–10% untuk semua saham. Model juga mengalahkan ATR pada lima tahun
uji.

Tetapi definisi lama punya kelemahan. Saham yang sedang sangat tenang punya
ambang gerak besar yang rendah. Saat geraknya kembali normal, saham itu mudah
disebut bergerak besar. Jadi sebagian keberhasilan model hanya menemukan
saham yang sedang tenang, bukan saham yang benar-benar akan meledak.

Definisi kemudian diperbaiki memakai besar gerak normal saham selama 250
hari. Dengan definisi yang lebih adil, hasil historisnya jauh lebih lemah.
Pada freeze pertama, 0 dari 8 saham bertanda bergerak besar, dibanding 1,2%
semua saham. Uji maju dihentikan sebelum vonis penuh.

## Kelebihan model sekarang

- Pengujian tahun berikutnya sudah benar arahnya.
- Ada jarak pengaman antara data latihan dan data uji.
- Model dibandingkan dengan cara sederhana, bukan hanya dilaporkan sendiri.
- Daftar saham rawan gerak besar dibekukan sebelum hasilnya diketahui.
- Kelemahan definisi gerak besar ditemukan dan dicatat, bukan disembunyikan.
- Modelnya sederhana, sehingga lebih kecil peluang menghafal data lama
  dibanding model yang sangat rumit.

## Kekurangan model sekarang

- Hanya memakai harga, volume, dan IHSG. Informasi ini sudah diuji berkali-kali
  oleh Rapor dan sebagian besar tidak memberi keunggulan.
- Belum memakai data aliran dana asing atau broker.
- Belum memakai laporan keuangan yang benar-benar sudah terbit pada tanggal
  sinyal.
- Daftar saham hanya saham yang masih tercatat dan dipilih manual, sehingga
  ada bias saham yang bertahan.
- Aksi korporasi bisa membuat gerak harga palsu. Contoh yang sudah tercatat
  adalah FORU dan PACK.
- Model ridge hanya menjumlahkan tanda secara lurus. Ia tidak menangkap
  hubungan rumit, tetapi mengganti model belum tentu membantu bila datanya
  tetap sama.
- Hasil gerak besar tidak memberi tahu arah. Saham bisa bergerak besar ke
  bawah, jadi tanda itu tidak bisa langsung menjadi sinyal beli.
- Belum ada bukti bahwa hasil model menghasilkan uang setelah biaya, spread,
  dan aturan masuk-keluar yang jelas.

## Apa yang bisa diperbaiki?

### 1. Tambah data baru, bukan indikator baru

Perbaikan terbesar adalah data yang belum dipakai:

- aliran dana asing harian;
- aktivitas broker;
- perubahan kepemilikan;
- laporan keuangan dengan tanggal terbit sebenarnya;
- dividen dan aksi korporasi yang bersih;
- saham delisting agar data tidak hanya berisi saham yang bertahan.

Data baru harus dicatat sejak hari pertama diterima. Data masa lalu yang
diperbaiki belakangan tidak boleh diperlakukan seolah-olah sudah diketahui
pada tanggal sinyal.

### 2. Ubah target model

Jangan hanya menebak harga naik. Target yang lebih berguna:

- apakah saham mengalahkan rata-rata saham likuid pada tanggal yang sama;
- apakah hasil setelah biaya positif;
- apakah saham mencapai target sebelum stop;
- seberapa besar penurunan terburuk sebelum target tercapai;
- apakah saham layak masuk daftar pantau, bukan langsung dibeli.

Target harus sama dengan cara app akan memakai hasilnya.

### 3. Pisahkan risiko dari arah

Model lebih masuk akal dipakai untuk risiko:

- memperkirakan besar gerak;
- menentukan ukuran posisi;
- memberi peringatan saham sedang tidak biasa;
- menolak saham yang geraknya terlalu liar untuk rencana risiko.

Tetapi untuk tugas ini model harus mengalahkan ATR14. Kalau tidak, ATR14
lebih sederhana dan lebih mudah dijelaskan.

### 4. Perbaiki pengujian

- Bekukan daftar saham dan data pada setiap tanggal uji.
- Catat semua model dan parameter yang dicoba di registry sinyal.
- Uji hanya satu perubahan pada satu waktu.
- Pisahkan hasil menurut kondisi pasar.
- Laporkan hasil setelah biaya dan dengan aturan masuk-keluar.
- Gunakan uji maju dengan data baru sebagai penentu, bukan backtest.

### 5. Coba model lain hanya setelah data membaik

Model seperti gradient boosting bisa menangkap hubungan yang tidak lurus.
Tetapi model yang lebih rumit dengan data harga yang sama kemungkinan besar
hanya menghafal pola lama.

Urutan yang saya sarankan:

1. data aliran dana asing/broker;
2. target hasil bersih dibanding saham likuid tanggal sama;
3. model sederhana sebagai pembanding;
4. model lebih rumit hanya bila model sederhana menunjukkan tanda berguna;
5. uji maju sebelum dipakai di app.

## Keputusan yang saya sarankan

- Jangan hidupkan lagi penanda rawan gerak besar dengan aturan lama.
- Jangan pakai model sekarang sebagai sinyal beli.
- Simpan `ml.py` sebagai alat riset dan bukti percobaan.
- Fokus perbaikan berikutnya pada data aliran dana asing/broker dan target
  hasil bersih.
- Setiap percobaan model baru masuk registry sebelum hasilnya dilihat.

Model kamu bukan model yang buruk cara membuatnya. Masalah utamanya adalah
bahan datanya belum mengandung informasi yang cukup untuk menebak arah harga.

## Penggunaan machine learning dengan data yang sudah ada

Data yang sudah ada adalah harga, volume, IHSG, fundamental Yahoo, dividen,
dan daftar saham syariah. Dengan data ini, machine learning lebih cocok untuk
membantu analisa dan mengelola risiko, bukan menebak saham yang akan naik.

### 1. Memperkirakan besar gerak harga

Model dapat memperkirakan apakah saham biasanya bergerak kecil atau besar
setiap hari. Hasilnya dapat membantu menentukan stop, target, dan ukuran
posisi.

Syaratnya, model harus mengalahkan ATR14. Model sekarang belum bisa, jadi
ATR14 tetap pilihan yang lebih sederhana.

### 2. Menandai saham yang sedang tidak biasa

Model dapat menandai:

- volume yang melonjak jauh dari kebiasaan;
- harga yang bergerak jauh dari pola biasanya;
- likuiditas yang tiba-tiba turun;
- gerak harga yang tidak sejalan dengan IHSG.

Tanda ini bukan sinyal beli. Artinya hanya saham tersebut perlu diperiksa.

### 3. Mendeteksi data yang mencurigakan

Model atau aturan sederhana dapat menandai:

- harga melonjak karena aksi korporasi;
- data kosong;
- volume nol;
- harga yang tidak masuk akal;
- perubahan fundamental yang terlalu besar.

Penggunaan ini cocok dengan posisi produk sebagai alat analisa, integritas
data, dan manajemen risiko.

### 4. Mengelompokkan saham yang mirip

Saham dapat dikelompokkan berdasarkan karakternya, misalnya:

- saham defensif;
- saham sangat liar;
- saham likuid;
- saham yang sering bergerak bersama IHSG.

Pengelompokan ini membantu pengguna memahami karakter saham tanpa memberi
klaim saham mana yang akan naik.

### 5. Menilai risiko rencana

Model dapat memperkirakan:

- peluang stop tersentuh sebelum target;
- penurunan terburuk dalam 20 hari;
- besar gerak harga yang mungkin terjadi selama rencana berjalan.

Hasil model harus dibandingkan dengan cara sederhana memakai ATR. Model hanya
dipakai bila hasilnya lebih baik dan mudah dijelaskan.

### 6. Menyaring daftar pantau

Model dapat mengurutkan saham berdasarkan:

- likuiditas;
- kestabilan gerak harga;
- kualitas dan kesegaran data;
- status syariah.

Saham tidak boleh diurutkan berdasarkan “paling mungkin naik” sebelum urutan
itu terbukti dengan uji maju.

## Yang tidak disarankan dengan data sekarang

- Menebak harga besok.
- Memberi label beli atau jual dari model.
- Membuat skor saham terbaik.
- Mengganti model menjadi lebih rumit tanpa data baru.

## Kesimpulan penggunaan

Penggunaan machine learning yang paling masuk akal dengan data sekarang adalah
**peringatan risiko dan data tidak biasa**. Penggunaan ini berguna, jujur
terhadap bukti, dan tidak berpura-pura bisa menebak arah harga.

## Hasil feature gate 13 Des 2026

Review fitur terhadap usulan di catatan ini menghasilkan keputusan berikut:

1. **Deteksi data mencurigakan: bangun sekarang, tanpa machine learning.**
   Aturan sederhana R1–R7 lebih tepat. Mulai dari R4 dan R5, lalu R1/R3
   setelah K-15 diputuskan. Ini penting karena data rusak dapat meracuni uji
   maju.
2. **Data aliran dana asing/broker: uji murah dulu.** Cari sumber gratis yang
   sah, tulis kriteria sukses di registry, lalu catat data harian berhash
   sejak hari pertama. Model baru dibuat setelah ada minimal enam bulan log.
3. **Target model baru: parkir** sampai data aliran dana tersedia.
4. **Machine learning untuk besar gerak dan ukuran posisi: parkir.** ATR14
   tetap dipakai karena hasilnya lebih baik daripada model sekarang.
5. **Peluang stop sebelum target dan penurunan rencana: parkir.** Kalibrasi
   dan proyeksi yang ada sudah menjawab kebutuhan ini.
6. **Penanda saham tidak biasa: parkir.** Belum ada bukti kebutuhan dan
   berisiko terbaca sebagai sinyal beli.
7. **Pengelompokan saham mirip: parkir.** Belum ada bukti masalah yang
   diselesaikan.
8. **Penyaring daftar pantau: tidak dibuat.** Sudah ada di screener dan tidak
   memerlukan machine learning.
9. **Perbaikan pengujian: sebagian besar selesai.** Sisanya menjadi aturan
   proses.
10. **Model lebih rumit: parkir.** Data yang sama berisiko membuat model hanya
    menghafal pola lama.

Kesimpulan: pekerjaan berikutnya adalah deteksi data mencurigakan dengan
aturan sederhana. Data aliran dana asing/broker dijadwalkan sebagai uji murah.
Usulan machine learning lain diparkir sampai ada data atau bukti baru.
