# Saku Harian

Saku Harian adalah aplikasi Android berbahasa Indonesia untuk mencatat pemasukan dan pengeluaran, mengatur batas belanja harian, serta merencanakan tagihan dan tabungan. Data tersimpan lokal; aplikasi tidak membutuhkan akun atau koneksi ke bank dan e-wallet.

**Versi sumber: 1.0.0** · Android 8.0 atau lebih baru.

## Fitur

- Transaksi dengan kategori bawaan atau kustom, keypad rupiah, dan opsi urungkan penghapusan.
- Anggaran bulanan dan sisa jatah harian, jadwal tagihan, serta target nabung.
- Grafik bulanan dan insight kenaikan pengeluaran yang bisa dibuka ke daftar transaksi.
- Pemindaian QRIS untuk pencatatan, ekspor CSV, dan cadangan JSON.
- Tampilan Neo, Hifi, dan Web 3.

## Build dan tes

Butuh Node.js 20+, JDK 17, serta Android SDK API 35.

```sh
cd web
npm ci
npm test
npm run build
npx playwright install chromium
npm run test:e2e
cd ../android
./gradlew :app:assembleDebug
```

`web/src/` berisi antarmuka dan logika aplikasi. `android/` berisi pembungkus WebView dan integrasi Android. Lisensi dependensi dan aset ada di `docs/` dan folder aset Android.

Android menggunakan angka internal `versionCode` yang terpisah dari label versi. Jangan menurunkannya untuk pembaruan yang akan menimpa instalasi lama. APK debug dari repo ini tidak memakai kunci penandatanganan distribusi. Tidak ada APK rilis, kredensial, atau konfigurasi CI privat di snapshot ini.
