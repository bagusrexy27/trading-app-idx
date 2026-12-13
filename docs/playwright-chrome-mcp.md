# Panduan Playwright + Chrome MCP untuk IDX Stock Analyzer

Tanggal: 13 Des 2026

## Catatan penyesuaian (dicek terhadap kode, 13 Des 2026; diperbarui setelah batch 2)

Panduan di bawah dicatat apa adanya. Beberapa hal sudah berubah atau perlu disesuaikan saat dipakai:

- **Bug klik cepat garis tren sudah diperbaiki** di `9d47c2c`. Tes "klik kedua < 0,5 detik" ditulis sebagai tes biasa yang harus lulus, bukan `test.fixme`.
- **App belum punya URL per saham.** `/?saham=ICBP` di contoh tes tidak bekerja: view disimpan di `history.state`. Nama aksesibel baris daftar pantau berisi harga dan perubahan ("ICBP 7.200 −1,0%"), jadi `name: 'ICBP', exact: true` tidak cocok. Pola yang jalan (`openStock` di `stock-api/ui/e2e/detail-saham.e2e.js`): isi kotak cari "Cari saham di daftar pantau" di dalam `aside`, lalu klik tombol `aside` yang namanya cocok dengan `/^ICBP\b/`. Di 390 px klik dulu tombol "Daftar pantau".
- **Server tes terpisah sudah ada, fixture beku belum.** `stock-api/ui/e2e/start-server.mjs` menyalin `stock-api/data/` ke `%TEMP%/idx-e2e`, membangun exe, dan menjalankannya di port 1113 (dipanggil otomatis oleh `playwright.config.js`). Datanya salinan data terbaru, bukan fixture beku, jadi tes memilih saham per status saat jalan dan tidak mematok angka pasar.
- **Suite Playwright sudah ada:** `@playwright/test` 1.66 (1.49 macet di Node 24), `stock-api/ui/playwright.config.js`, tes di `stock-api/ui/e2e/*.e2e.js` (bukan `*.spec.js`, supaya Vitest tidak mengambilnya), tiga ukuran 1440/768/390, `channel: 'chrome'`. Jalankan dari `stock-api/ui`: `npm run build && node node_modules/@playwright/test/cli.js test`.
- **Butir 12 (nama file PDF berbahaya)** sudah dipatok di Go: `TestSafeReportName` dan `TestAnalyzeReportUnknownID` (`stock-api/handlers/reports_analyze_test.go`).
- **Hapus ada di menu ⋯** ("Menu lainnya" → "Hapus dari daftar"), dengan konfirmasi browser (`window.confirm`). Tes otomatis tidak boleh mengkliknya. Di bawah 640 px menu yang sama juga berisi "Ulasan otomatis".

## Kesimpulan

Pakai **Playwright untuk tes dan screenshot**, simpan **Chrome MCP untuk cek mata**.

Aturan praktis:

- Sesuatu yang akan diulang, dipatok, atau masuk panduan: Playwright.
- Sesuatu yang baru, aneh, atau perlu penilaian visual: Chrome MCP.
- Temuan penting dari Chrome MCP diubah jadi tes Playwright supaya tidak ditemukan dua kali.

Playwright jauh lebih murah token untuk pekerjaan berulang. Chrome MCP membayar token di setiap langkah: snapshot halaman, hasil klik, dan screenshot yang masuk sebagai gambar ke konteks model. Playwright berjalan lokal tanpa model; token hanya keluar saat menulis skrip pertama kali dan saat membaca ringkasan hasil atau kegagalan. Untuk pekerjaan sekali jalan melihat satu halaman, Chrome MCP lebih murah karena tidak ada biaya menulis skrip.

## Pembagian tugas

| Pekerjaan | Alat |
|---|---|
| Tes regresi perilaku UI | Playwright |
| Screenshot panduan | Playwright |
| Audit layar sempit beberapa ukuran | Playwright |
| Cek visual setelah perubahan | Chrome MCP |
| Menjelajahi keadaan yang belum terpikir | Chrome MCP |
| Melihat app dengan data dan sesi asli | Chrome MCP |
| Mematok bug yang pernah ditemukan | Playwright |

## Menyiapkan Playwright

Pasang sebagai dev dependency di folder UI:

```sh
cd stock-api/ui
npm install --save-dev @playwright/test
npx playwright install chromium
```

Struktur yang disarankan:

```text
stock-api/ui/
  playwright.config.js
  e2e/
    detail-saham.spec.js
    hari-ini.spec.js
    screenshot-panduan.spec.js
    fixtures/
      data-beku/
  test-results/        # jangan di-commit
```

Contoh konfigurasi dasar:

```js
// playwright.config.js
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  retries: 0,
  use: {
    baseURL: 'http://localhost:5173',
    viewport: { width: 1440, height: 900 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'sempit', use: { viewport: { width: 768, height: 1024 } } },
    { name: 'hp', use: { viewport: { width: 390, height: 844 } } },
  ],
});
```

Server Go dan UI harus sudah berjalan sebelum tes, atau nyalakan lewat `webServer` di konfigurasi kalau perintahnya sudah tetap. Jangan biarkan tes mengubah data harga harian atau file `stock-api/data/*.json`.

## Data beku untuk screenshot

Screenshot panduan tidak boleh berubah hanya karena harga harian berubah.

Pilihan urutan:

1. Data fixture khusus tes dengan tanggal dan harga tetap.
2. Saham contoh dengan cutoff tanggal tetap, misalnya ICBP per close 11 Des 2026 dan BUVA untuk Tren turun serta tab Laporan.
3. Masking bagian yang memang berubah, misalnya jam "Diperbarui", hanya kalau data beku tidak memungkinkan.

Diff gambar harus berarti tampilan berubah, bukan pasar bergerak.

## Tes perilaku yang dipatok dulu

Mulai dari perilaku yang pernah rusak atau yang menyangkut kejujuran produk:

1. Tren naik menampilkan Acuan, Stop, Target, label paper saja atau belum terbukti, dan cap per close.
2. Tunggu dan Tren turun tidak menampilkan rencana, hanya baris "Tidak ada rencana".
3. Cap per close tidak hilang dari kartu, header, dan tab Saran.
4. Ulasan otomatis tidak mengandung "Outlook & Rekomendasi" dan tidak menghitung suara indikator.
5. Chart memakai EMA10, EMA20, EMA50, bukan SMA20 dan SMA50.
6. S/R Auto default hanya menggambar R1 dan S1; tombol tampilkan semua bekerja.
7. Proyeksi menampilkan n kasus, median, dan peringatan tumpang tindih.
8. Stop dan target tab Risiko sama dengan header.
9. Hapus semua gambar menampilkan Urungkan dan garis kembali setelah diurungkan.
10. Upload PDF tidak membuka terminal. Tombol "Analisa dengan Claude" hanya muncul untuk laporan tersimpan. **Jangan klik tombol itu di tes otomatis**, karena membuka sesi Claude sungguhan.
11. Tab Laporan saham berdata fundamental tidak crash, contoh BUVA.
12. Nama file PDF berbahaya ditolak atau dibersihkan sebelum masuk perintah apa pun. Ini tes backend, bukan tes browser.

Contoh pola tes:

```js
import { test, expect } from '@playwright/test';

test('Tren turun tidak menampilkan rencana', async ({ page }) => {
  await page.goto('/?saham=BUVA');
  await expect(page.getByText('Tidak ada rencana')).toBeVisible();
  await expect(page.getByText(/^Acuan/)).toHaveCount(0);
});

test('Ulasan otomatis tanpa rekomendasi', async ({ page }) => {
  await page.goto('/?saham=ICBP');
  await page.getByRole('button', { name: 'Ulasan otomatis' }).click();
  await expect(page.getByText('Outlook & Rekomendasi')).toHaveCount(0);
  await expect(page.getByText(/karena aturan, bukan peluang/)).toBeVisible();
});
```

Sesuaikan URL dan selector dengan app. Utamakan selector berbasis peran dan teks yang dilihat pengguna. Tambahkan `data-testid` hanya untuk elemen yang tidak punya label stabil, misalnya canvas chart dan strip verdict.

## Chart dan canvas

Chart adalah canvas, jadi isinya tidak bisa diasertai seperti teks.

- Asertai label toolbar, legend, dan teks di sekitar chart dengan Playwright.
- Untuk garis EMA, S/R, dan proyeksi, pakai screenshot pembanding dengan data beku.
- Untuk alat gambar, simulasikan klik pada koordinat canvas yang tetap, lalu asertai tombol Urungkan dan keadaan localStorage.
- Bug klik cepat garis tren: tulis tes klik kedua kurang dari 0,5 detik setelah klik pertama. Tes itu boleh gagal sekarang dan menjadi penanda bug, tetapi jangan biarkan suite utama merah tanpa catatan. Tandai sebagai `test.fixme` sampai diperbaiki. *(Sudah diperbaiki di `9d47c2c` — lihat catatan penyesuaian di atas.)*

## Screenshot panduan

Satu skrip khusus membuat semua screenshot panduan:

```js
test('screenshot panduan detail saham', async ({ page }) => {
  await page.goto('/?saham=ICBP');
  await page.screenshot({ path: 'docs/panduan-detail-saham/img/header-icbp.png' });

  await page.getByRole('button', { name: 'S/R Auto' }).click();
  await page.screenshot({ path: 'docs/panduan-detail-saham/img/sr-auto.png' });
});
```

Aturan screenshot:

- Viewport dan zoom tetap.
- Data dan tanggal beku.
- Tunggu font, chart, dan animasi selesai sebelum memotret.
- Nama file stabil dan berurutan sesuai panduan.
- Screenshot dibuat dari kode final yang sudah ter-commit, lalu panduan dan PDF di-commit terpisah.
- Jangan memotret data pribadi, modal asli, atau laporan PDF pribadi.

## Audit layar sempit dan kontras

Untuk batch 2, jalankan halaman yang sama pada desktop, tablet, dan HP.

Periksa:

- Header ringkasan terbaca tanpa scroll menyamping.
- Strip verdict tidak terpotong.
- Toolbar chart bisa digeser atau dilipat tanpa menutupi candle.
- Tab Saran, Risiko, dan Laporan tetap bisa diklik.
- Teks status kecil tetap terbaca dan kontrasnya cukup.
- Tombol Hapus tidak mudah salah klik.

Playwright memotret ketiga ukuran. Penilaian "terasa sempit atau tidak" tetap lewat mata manusia atau Chrome MCP.

## Cara memakai Chrome MCP

Gunakan Chrome MCP setelah tes otomatis hijau, sebelum commit.

Checklist cek mata:

1. Buka satu Tren naik, satu Tunggu, dan satu Tren turun. Contoh yang sudah dipakai: BREN atau ICBP, BBCA, CUAN atau BUVA.
2. Periksa label regime, cap per close, dan status uji.
3. Buka Ulasan otomatis dan cocokkan dengan header serta tab Saran.
4. Nyalakan S/R Auto dan Proyeksi.
5. Buka tab Risiko dan Laporan.
6. Cari teks terpotong, angka tidak sepakat, dan elemen yang terlihat seperti rekomendasi padahal belum terbukti.
7. Catat temuan yang penting, lalu ubah jadi tes Playwright atau Vitest sebelum commit berikutnya.

Chrome MCP tidak dipakai untuk membuat ulang seluruh screenshot panduan. Itu mahal token dan hasilnya tidak deterministik.

## Alur kerja per batch

1. Sketsa dan kriteria sukses dipilih sebelum kode.
2. Baseline tes hijau: `go test ./...`, `npm test`, dan validasi yang relevan.
3. Kerjakan di branch, bukan langsung `main`.
4. Tes Playwright untuk perilaku baru dan regresi lama.
5. Screenshot Playwright untuk ukuran layar yang relevan.
6. Satu cek visual Chrome MCP.
7. Cek diff: aturan Saran, freeze, dan penilaian uji maju tidak tersentuh kecuali memang itu tugasnya. File data harian tidak ikut.
8. Commit kode dulu.
9. Buat ulang panduan dan PDF dari tampilan final, commit dokumen terpisah.
10. Push branch, merge fast-forward ke `main`, push `main`, hapus branch setelah memastikan tidak ada commit unik atau PR yang menempel.

## Yang jangan dilakukan

- Jangan mengklik "Analisa dengan Claude" di tes otomatis.
- Jangan memakai data harga live untuk screenshot panduan.
- Jangan menjadikan screenshot sebagai satu-satunya tes perilaku.
- Jangan menulis tes yang mengunci angka pasar hari ini.
- Jangan membiarkan tes mengubah data, menghapus saham, atau mengunggah PDF sungguhan ke folder data utama.
- Jangan memakai Chrome MCP untuk pekerjaan berulang yang sudah bisa diskripkan.

## Cara paling hemat token

Panduan ini sudah mengarah ke cara termurah, dengan syarat disiplin berikut:

- Jalankan Playwright headless dan baca hanya ringkasan hasil. Log lengkap hanya dibuka saat gagal.
- Screenshot dan trace hanya untuk kegagalan, bukan setiap run.
- Model tidak melihat screenshot yang lulus. Gambar hanya masuk konteks saat ada kegagalan atau cek visual terakhir.
- Jalankan subset tes yang relevan selama pengembangan. Suite penuh dan tiga ukuran layar hanya sebelum commit.
- Screenshot panduan hanya dibuat ulang untuk halaman yang berubah, bukan seluruh panduan setiap kali.
- Chrome MCP dipakai satu putaran cek mata sebelum commit, dengan screenshot seminimal mungkin. Jangan memakai Chrome MCP untuk navigasi berulang yang sudah bisa diskripkan.
- Pekerjaan mekanis memakai model yang lebih murah bila tersedia. Model besar disimpan untuk keputusan desain, keamanan, dan penafsiran kegagalan.
- Pertanyaan pilihan digabung dalam satu putaran, bukan ditanyakan satu per satu di tengah pekerjaan.

Yang membuat mahal bukan Playwright-nya, melainkan model yang membaca log panjang, melihat banyak gambar, dan mengulang navigasi yang sama. Hindari tiga hal itu.

## Kesimpulan akhir

Playwright adalah ingatan dan bukti. Chrome MCP adalah mata. App yang menjual integritas data dan manajemen risiko membutuhkan keduanya, dengan urutan itu.
