# Saku Harian

Saku Harian adalah aplikasi Android berbahasa Indonesia untuk mencatat pemasukan dan pengeluaran, mengatur jatah belanja harian, dan merencanakan tagihan serta tabungan. Catatan disimpan di perangkat, tanpa akun dan tanpa koneksi ke bank atau e-wallet. Pencatatan tetap bisa dipakai tanpa internet.

**Versi 1.2.0** · Android 8.0 atau lebih baru · [Unduh APK resmi](https://github.com/Zeth025/Saku-Harian/releases/latest)

<img src="docs/images/saku-harian-ringkasan.png" alt="Tampilan Ringkasan aplikasi Saku Harian" width="340">

<img src="docs/images/saku-harian-ghibli.png" alt="Tampilan Ghibli dengan ilustrasi hutan dan Totoro" width="340">

## Yang baru di 1.2.0

- Tiga tampilan: **01 / INK**, **02 / MOSS**, dan **03 / PIXEL**. Ringkasan menampilkan Makanan dan Minuman sebagai kartu terpisah.
- Setelan pindah ke ujung kanan navbar bawah. Ikon tab aktif berubah dari outline ke solid dengan animasi singkat. Lonceng dan pintasan tinjauan dihapus tanpa menghapus catatan lama.
- Efek suara saat transaksi tersimpan serta saat Totoro atau celengan diketuk. Suara bisa dimatikan di Setelan.

## Perubahan di 1.1.0

- **Instalasi baru dimulai tanpa data contoh.** Pembaruan tidak menghapus catatan yang sudah ada.
- **Kategori transaksi dipilih manual.** Baris CSV tanpa kategori masuk ke **Belum dikategorikan**. Insight pengeluaran tetap tersedia.
- **Ghibli menggantikan Hifi.** Ketuk ilustrasi Totoro di Ghibli atau celengan di Web 3 untuk menjalankan animasi singkat. Animasi mengikuti preferensi Kurangi Gerakan.
- **Petunjuk geser dihapus.** Geser antarhalaman tetap tersedia dari tombol tab di navigasi bawah.

## Perlindungan data dan QRIS

- **Perlindungan data lokal.** Jika catatan tidak bisa dibaca, aplikasi memblokir perubahan biasa agar data lama tidak tertimpa. Bila data masih bisa diakses, pengguna dapat mengekspor salinan mentah untuk disimpan atau memulihkan cadangan JSON yang valid setelah mengonfirmasi penggantian data. File mentah bukan cadangan yang bisa langsung diimpor.
- **Pemindaian QRIS sementara tidak tersedia.** Pemindaian dari kamera, unggah gambar QR, dan tempel kode QR tidak ada di versi ini. Aplikasi tidak lagi meminta izin kamera. Catatan QRIS lama tetap tersimpan dan pencocokan lewat impor CSV tetap didukung.

## Fitur utama

- **Catat transaksi:** pemasukan dan pengeluaran, kategori bawaan atau kustom, keypad yang langsung memformat rupiah, serta opsi urungkan setelah menghapus transaksi.
- **Atur anggaran:** jatah dasar harian dihitung dari anggaran bulanan dibagi jumlah hari kalender dalam bulan tersebut. Pengeluaran hari ini langsung mengurangi jatah hari ini.
- **Rencanakan keuangan:** kelola jadwal tagihan dan pantau target tabungan.
- **Tinjau pengeluaran:** grafik bulanan dan insight perubahan pengeluaran yang bisa dibuka ke daftar transaksi terkait.
- **Kelola data dan tampilan:** impor dan ekspor CSV, cadangkan dan pulihkan data lewat JSON, serta pilih tampilan Ink, Moss, atau Pixel.

## Cara memperbarui

Jika sudah memakai APK resmi, cadangkan catatan sebagai JSON, lalu pilih **Setelan → Periksa pembaruan**. Pasang pembaruan di atas aplikasi lama; jangan uninstall aplikasi sebelumnya. APK debug hasil build sendiri menggunakan tanda tangan yang berbeda dan tidak bisa menimpa APK resmi.

## Build dan tes

Prasyarat: Node.js 20+, JDK 17, dan Android SDK API 35.

```sh
cd web
npm ci
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:e2e
cd ../android
bash gradlew :app:testDebugUnitTest :app:assembleDebug
```

`web/src/` berisi antarmuka dan logika aplikasi. Build web menghasilkan `android/app/src/main/assets/index.html`, yang dimuat oleh WebView di proyek `android/`. Tes browser menggunakan tiruan jembatan Android; tes ini tidak menggantikan uji pemasangan di perangkat. Lihat [komponen pihak ketiga](docs/THIRD_PARTY.md) untuk informasi lisensi.

## Kontributor

- [**Zeth025**](https://github.com/Zeth025) — pemilik dan kontributor proyek. [Lihat riwayat commit pada branch `main`.](https://github.com/Zeth025/Saku-Harian/commits/main/)
