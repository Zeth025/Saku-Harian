# Komponen pihak ketiga — Android

- **Archivo**, oleh The Archivo Project Authors: font disertakan lokal sebagai `android/app/src/main/assets/archivo-latin.woff2`. Lisensi SIL Open Font License 1.1 terdapat di `ARCHIVO-LICENSE.txt` dan dalam APK di `assets/licenses/ARCHIVO-LICENSE.txt`. Tidak ada permintaan font ke Google Fonts dari APK.
- **esbuild**: alat build, lisensi MIT, bukan layanan runtime. **Playwright** (Apache 2.0) adalah alat pengujian browser dan tidak ikut dikemas dalam APK.

Ilustrasi dan maskot aplikasi dibuat khusus untuk Saku Harian. SVG dan ilustrasi celengan dikemas bersama aplikasi dan berjalan offline. Efek suara disintesis oleh Web Audio dari osilator dalam `web/src/ui/sound.js`; tidak ada file audio atau lisensi suara pihak ketiga. Permission INTERNET digunakan hanya oleh updater native ketika pengguna meminta pemeriksaan/unduhan pembaruan; WebView tidak diberi akses jaringan umum.
