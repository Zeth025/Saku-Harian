# Komponen pihak ketiga — Android

- **Archivo**, oleh The Archivo Project Authors: font disertakan lokal sebagai `android/app/src/main/assets/archivo-latin.woff2`. Lisensi SIL Open Font License 1.1 terdapat di `ARCHIVO-LICENSE.txt` dan dalam APK di `assets/licenses/ARCHIVO-LICENSE.txt`. Tidak ada permintaan font ke Google Fonts dari APK.
- **jsQR 1.4.0**: decoder QR; dibundel dan diperkecil bersama JavaScript pada `android/app/src/main/assets/index.html` oleh esbuild. Penguraian gambar dilakukan lokal di perangkat. Lisensi Apache 2.0 ada di `JSQR-LICENSE.txt` dan dalam APK di `assets/licenses/JSQR-LICENSE.txt`. Sumber dan copyright/kontributor: https://github.com/cozmo/jsQR.
- **esbuild**: alat build, lisensi MIT, bukan layanan runtime. **Playwright** (Apache 2.0) dan **qrcode** (MIT) adalah alat pengujian browser; keduanya tidak ikut dikemas dalam APK.

Ilustrasi Hifi dan Web 3 dibuat sebagai aset baru untuk desain ini dan dibundel bersama UI; tidak memerlukan CDN atau jaringan. Gambar Hifi untuk aksen Biru dan Mint adalah versi pewarnaan dari ilustrasi Hifi yang sama. Permission INTERNET digunakan hanya oleh updater native ketika pengguna meminta pemeriksaan/unduhan pembaruan; WebView tidak diberi akses jaringan umum.
